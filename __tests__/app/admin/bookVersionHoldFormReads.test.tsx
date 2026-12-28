import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useBookVersionLogic } from '@/app/admin/[lang]/books/versions/[id]/useBookVersionLogic';
import type { BookFormData } from '@/components/admin/books';
import type { BookVersionDetail } from '@/types/api-schema';

/**
 * `T236`: страница держит перечитывание формы, пока идёт запись или запрос версии, и говорит
 * форме, дошла ли запись (`false` - форма оставляет набранное).
 */

const mocks = vi.hoisted(() => ({
  updateVersion: vi.fn<(vars: unknown) => Promise<unknown>>(),
  refetch: vi.fn<() => Promise<{ data: unknown }>>(),
  upsertSeo: vi.fn<(vars: unknown) => Promise<unknown>>(),
  fetching: false,
  pending: false,
  seoPending: false,
  version: undefined as unknown,
  enqueueSnackbar: vi.fn<(message: string, options?: unknown) => void>(),
  getBook: vi.fn<() => Promise<unknown>>(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn<() => void>() }) }));
vi.mock('notistack', () => ({ useSnackbar: () => ({ enqueueSnackbar: mocks.enqueueSnackbar }) }));
vi.mock('@/api/endpoints/admin/books', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getBook: mocks.getBook,
}));
vi.mock('@/api/hooks', () => ({
  useAudioChapters: () => ({ data: undefined }),
  useBookVersion: () => ({
    data: mocks.version,
    error: null,
    isLoading: false,
    isFetching: mocks.fetching,
    refetch: mocks.refetch,
  }),
  useCreateBookVersion: () => ({ mutateAsync: vi.fn<() => Promise<unknown>>(), isPending: false }),
  useUpdateBookVersion: () => ({ mutateAsync: mocks.updateVersion, isPending: mocks.pending }),
  useUpsertVersionSeo: () => ({ mutateAsync: mocks.upsertSeo, isPending: mocks.seoPending }),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

const version = {
  id: 'v1',
  bookId: 'b1',
  bookSlug: 'war-and-peace',
  slug: 'war-and-peace',
  language: 'en',
  title: 'War and Peace',
  author: 'Leo Tolstoy',
  type: 'text',
  isFree: true,
  status: 'draft',
} as BookVersionDetail;

const formData = { bookSlug: 'war-and-peace', title: 'War and Peace' } as BookFormData;

describe('страница версии: удержание перечитывания формы (T236)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.version = version;
    mocks.fetching = false;
    mocks.pending = false;
    mocks.seoPending = false;
    mocks.getBook.mockResolvedValue({ id: 'b1', versions: [] });
    mocks.refetch.mockResolvedValue({ data: version });
  });

  it('запрос версии идёт - перечитывание формы держится', () => {
    mocks.fetching = true;
    const { result } = renderHook(() => useBookVersionLogic('v1'), { wrapper });
    expect(result.current.holdFormReads).toBe(true);
  });

  it('запись идёт - перечитывание формы держится', () => {
    mocks.pending = true;
    const { result } = renderHook(() => useBookVersionLogic('v1'), { wrapper });
    expect(result.current.holdFormReads).toBe(true);
  });

  it('идёт запись SEO - перечитывание формы держится (T242)', () => {
    mocks.seoPending = true;
    const { result } = renderHook(() => useBookVersionLogic('v1'), { wrapper });
    expect(result.current.holdFormReads).toBe(true);
    expect(result.current.isSubmitting).toBe(true);
  });

  it('идёт импорт JSON - перечитывание формы держится, isImporting виден форме (T242)', async () => {
    let finish: () => void = () => undefined;
    const reread = { ...version, title: 'Re-read' } as BookVersionDetail;
    mocks.refetch.mockImplementation(
      () => new Promise((resolve) => (finish = () => resolve({ data: reread })))
    );
    const { result } = renderHook(() => useBookVersionLogic('v1'), { wrapper });

    let importing: Promise<void> = Promise.resolve();
    await act(async () => {
      importing = result.current.handleImportJson('{}');
    });
    // Импорт дошёл до перечитывания версии и ждёт его: удержание формы стоит.
    expect(mocks.getBook).toHaveBeenCalledWith('b1');
    expect(mocks.refetch).toHaveBeenCalledTimes(1);
    expect(result.current.isImporting).toBe(true);
    expect(result.current.holdFormReads).toBe(true);
    expect(result.current.settledVersion).toBeUndefined();

    await act(async () => {
      finish();
      await importing;
    });
    expect(result.current.isImporting).toBe(false);
    // Форма ждёт именно версию из ответа перечитывания (T242, `qa-круг-2-snapshot-race`).
    expect(result.current.settledVersion).toBe(reread);
  });

  it.each([
    ['идёт перечитывание версии', 'fetching'],
    ['идёт запись версии', 'pending'],
    ['идёт запись SEO', 'seoPending'],
  ] as const)(
    'импорт из модалки, пока %s, - отказ ошибкой без запросов: модалка держит JSON (T242)',
    async (_case, flag) => {
      mocks[flag] = true;
      const { result } = renderHook(() => useBookVersionLogic('v1'), { wrapper });

      await act(async () => {
        await expect(result.current.handleImportJson('{}')).rejects.toThrow(
          'Wait until the version is saved and reloaded, then import again'
        );
      });

      expect(mocks.getBook).not.toHaveBeenCalled();
      expect(mocks.refetch).not.toHaveBeenCalled();
      expect(mocks.enqueueSnackbar).not.toHaveBeenCalled();
      expect(result.current.isImporting).toBe(false);
    }
  );

  it('запись прошла - форме отдаётся версия из перечитывания, до него её нет (T242)', async () => {
    let finish: () => void = () => undefined;
    const reread = { ...version, title: 'Saved' } as BookVersionDetail;
    mocks.updateVersion.mockResolvedValue({});
    mocks.refetch.mockImplementation(
      () => new Promise((resolve) => (finish = () => resolve({ data: reread })))
    );
    const { result } = renderHook(() => useBookVersionLogic('v1'), { wrapper });

    let saving: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      saving = result.current.handleSubmit(formData);
    });
    expect(result.current.settledVersion).toBeUndefined();
    await act(async () => {
      finish();
      await saving;
    });
    expect(result.current.settledVersion).toBe(reread);
  });

  it('сборщик запроса бросил - false, а не обрыв формы (T242)', async () => {
    const { result } = renderHook(() => useBookVersionLogic('v1'), { wrapper });
    const broken = {} as BookFormData;
    Object.defineProperty(broken, 'title', {
      get() {
        throw new Error('broken field');
      },
      enumerable: true,
    });

    let saved: boolean | undefined;
    await act(async () => {
      saved = await result.current.handleSubmit(broken);
    });

    expect(saved).toBe(false);
    expect(mocks.updateVersion).not.toHaveBeenCalled();
    expect(mocks.upsertSeo).not.toHaveBeenCalled();
    expect(result.current.holdFormReads).toBe(false);
    expect(mocks.enqueueSnackbar).toHaveBeenCalledWith(
      'Failed to prepare book version update: broken field',
      { variant: 'error' }
    );
  });

  it('отказ мутации - без второго тоста: его показывает onError мутации (T242)', async () => {
    mocks.updateVersion.mockRejectedValueOnce(new Error('500'));
    const { result } = renderHook(() => useBookVersionLogic('v1'), { wrapper });

    await act(async () => {
      await result.current.handleSubmit(formData);
    });

    expect(mocks.enqueueSnackbar).not.toHaveBeenCalled();
  });

  it('ни записи, ни запроса - форма перечитывается сразу', () => {
    const { result } = renderHook(() => useBookVersionLogic('v1'), { wrapper });
    expect(result.current.holdFormReads).toBe(false);
  });

  it('запись дошла - true, упала - false', async () => {
    const { result } = renderHook(() => useBookVersionLogic('v1'), { wrapper });

    mocks.updateVersion.mockResolvedValueOnce({});
    let saved: boolean | undefined;
    await act(async () => {
      saved = await result.current.handleSubmit(formData);
    });
    expect(saved).toBe(true);

    mocks.updateVersion.mockRejectedValueOnce(new Error('500'));
    await act(async () => {
      saved = await result.current.handleSubmit(formData);
    });
    expect(saved).toBe(false);
  });

  it('версия записалась, SEO упало - false: форма оставит набранную мету', async () => {
    mocks.updateVersion.mockResolvedValueOnce({});
    mocks.upsertSeo.mockRejectedValueOnce(new Error('400'));
    const { result } = renderHook(() => useBookVersionLogic('v1'), { wrapper });

    let saved: boolean | undefined;
    await act(async () => {
      saved = await result.current.handleSubmit({ ...formData, seoMetaTitle: 'Unsaved meta' });
    });

    expect(mocks.upsertSeo).toHaveBeenCalledTimes(1);
    expect(saved).toBe(false);
  });
});
