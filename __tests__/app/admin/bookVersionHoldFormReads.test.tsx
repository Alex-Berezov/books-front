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
  version: undefined as unknown,
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn<() => void>() }) }));
vi.mock('notistack', () => ({ useSnackbar: () => ({ enqueueSnackbar: vi.fn<() => void>() }) }));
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
  useUpsertVersionSeo: () => ({ mutateAsync: mocks.upsertSeo, isPending: false }),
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
