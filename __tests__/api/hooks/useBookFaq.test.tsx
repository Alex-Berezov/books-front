import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  faqQueryKeys,
  useBookFaq,
  useCreateBookFaqItem,
  useDeleteBookFaqItem,
  useFaqWriteActions,
  useMarkBookFaqItemRead,
  useReorderBookFaq,
  useUpdateBookFaqItem,
} from '@/api/hooks/useBookFaq';
import { seoCoreQueryKeys } from '@/api/hooks/useSeoCore';
import { ApiError } from '@/types/api';

/**
 * F09-7: правка пар не оптимистична — после каждой правки (и после отказа) перечитываются список
 * пар и ядро SEO: бэкенд пересчитывает покрытие `main_faq` парами `read`. Ход «Write FAQ»: старт
 * перечитывает только ход, отмена — ещё список и ядро. Настоящие хуки, подменены только ручки.
 */

type FaqApi = typeof import('@/api/endpoints/admin/bookFaq');
type SeoCoreApi = typeof import('@/api/endpoints/admin/seoCore');

const endpoints = vi.hoisted(() => ({
  list: vi.fn<FaqApi['getBookFaq']>(),
  create: vi.fn<FaqApi['createBookFaqItem']>(),
  update: vi.fn<FaqApi['updateBookFaqItem']>(),
  remove: vi.fn<FaqApi['deleteBookFaqItem']>(),
  reorder: vi.fn<FaqApi['reorderBookFaq']>(),
  read: vi.fn<FaqApi['markBookFaqItemRead']>(),
  start: vi.fn<SeoCoreApi['startFaqWrite']>(),
  discard: vi.fn<typeof import('@/api/endpoints/admin/content-draft').discardContentDraftRun>(),
}));

vi.mock('@/api/endpoints/admin/bookFaq', () => ({
  getBookFaq: endpoints.list,
  createBookFaqItem: endpoints.create,
  updateBookFaqItem: endpoints.update,
  deleteBookFaqItem: endpoints.remove,
  reorderBookFaq: endpoints.reorder,
  markBookFaqItemRead: endpoints.read,
}));

vi.mock('@/api/endpoints/admin/seoCore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  startFaqWrite: endpoints.start,
}));

vi.mock('@/api/endpoints/admin/content-draft', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  discardContentDraftRun: endpoints.discard,
}));

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

const useAll = () => ({
  create: useCreateBookFaqItem('v1'),
  update: useUpdateBookFaqItem('v1'),
  remove: useDeleteBookFaqItem('v1'),
  reorder: useReorderBookFaq('v1'),
  read: useMarkBookFaqItemRead('v1'),
  run: useFaqWriteActions('v1'),
});

const LIST = { queryKey: faqQueryKeys.list('v1') };
const CORE = { queryKey: seoCoreQueryKeys.core('v1') };
const RUN = { queryKey: faqQueryKeys.run('v1') };

describe('faqQueryKeys', () => {
  it('list, run and estimate are separate keys of one version; no key is a prefix of another', () => {
    expect(faqQueryKeys.list('v1')).toEqual(['book-faq', 'list', 'v1']);
    expect(faqQueryKeys.run('v1')).toEqual(['book-faq', 'run', 'v1']);
    expect(faqQueryKeys.estimate('v1')).toEqual(['book-faq', 'estimate', 'v1']);
    expect(faqQueryKeys.list('v2')).not.toEqual(faqQueryKeys.list('v1'));
  });
});

describe('useBookFaq', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
  });

  it('reads the list of the version under faqQueryKeys.list', async () => {
    endpoints.list.mockResolvedValue([]);
    const { result } = renderHook(() => useBookFaq('v1'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(endpoints.list).toHaveBeenCalledWith('v1');
    expect(client.getQueryData(faqQueryKeys.list('v1'))).toEqual([]);
  });

  it('«Mark as read» re-reads the list and the SEO core', async () => {
    endpoints.read.mockResolvedValue({} as Awaited<ReturnType<FaqApi['markBookFaqItemRead']>>);
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(useAll, { wrapper });
    await act(() => result.current.read.mutateAsync('i1'));
    expect(endpoints.read).toHaveBeenCalledWith('i1');
    expect(invalidate).toHaveBeenCalledWith(LIST);
    expect(invalidate).toHaveBeenCalledWith(CORE);
  });

  it('add, edit, delete and reorder re-read the list and the core, a refusal too', async () => {
    const item = {} as Awaited<ReturnType<FaqApi['createBookFaqItem']>>;
    endpoints.create.mockRejectedValue(new ApiError({ message: 'full', statusCode: 409 }));
    endpoints.update.mockResolvedValue(item);
    endpoints.remove.mockResolvedValue(undefined);
    endpoints.reorder.mockResolvedValue([]);
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(useAll, { wrapper });

    const calls: [string, () => Promise<unknown>][] = [
      ['create', () => result.current.create.mutateAsync({ question: 'Q', answer: 'A' })],
      ['update', () => result.current.update.mutateAsync({ id: 'i1', data: { answer: 'B' } })],
      ['remove', () => result.current.remove.mutateAsync('i1')],
      ['reorder', () => result.current.reorder.mutateAsync(['i2', 'i1'])],
    ];
    for (const [name, call] of calls) {
      invalidate.mockClear();
      await act(() => call().catch(() => undefined));
      expect(invalidate, name).toHaveBeenCalledWith(LIST);
      expect(invalidate, name).toHaveBeenCalledWith(CORE);
    }
    expect(endpoints.create).toHaveBeenCalledWith('v1', { question: 'Q', answer: 'A' });
    expect(endpoints.update).toHaveBeenCalledWith('i1', { answer: 'B' });
    expect(endpoints.remove).toHaveBeenCalledWith('i1');
    expect(endpoints.reorder).toHaveBeenCalledWith('v1', { ids: ['i2', 'i1'] });
  });

  it('the run: a start re-reads only the run; a cancel — the run, the list and the core', async () => {
    endpoints.start.mockResolvedValue({} as Awaited<ReturnType<SeoCoreApi['startFaqWrite']>>);
    endpoints.discard.mockResolvedValue({} as Awaited<ReturnType<typeof endpoints.discard>>);
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(useAll, { wrapper });

    await act(() => result.current.run.start.mutateAsync({}));
    expect(endpoints.start).toHaveBeenCalledWith('v1', {});
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith(RUN);

    invalidate.mockClear();
    await act(() => result.current.run.discard.mutateAsync('d1'));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith(CORE));
    expect(endpoints.discard).toHaveBeenCalledWith('d1');
    expect(invalidate).toHaveBeenCalledWith(RUN);
    expect(invalidate).toHaveBeenCalledWith(LIST);
  });
});
