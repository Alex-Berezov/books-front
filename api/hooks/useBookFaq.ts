/**
 * React Query hooks of the FAQ items of a version (F09-7, `product.md` §9): the list on the «SEO»
 * tab, section «Main — FAQ» (admin and content manager), and the «Write FAQ» run (admin only).
 *
 * No optimistic updates: every edit of an item waits for the answer and re-reads the list and the
 * SEO core — the backend recounts the coverage of `main_faq` by the `read` items. The run writes
 * `draft` items itself: once it is over (`FaqPanel`, `onRunChange`) and after a cancel the list and
 * the core are re-read too.
 */

import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createBookFaqItem,
  deleteBookFaqItem,
  getBookFaq,
  markBookFaqItemRead,
  reorderBookFaq,
  updateBookFaqItem,
} from '@/api/endpoints/admin/bookFaq';
import { getFaqWrite, getFaqWriteEstimate, startFaqWrite } from '@/api/endpoints/admin/seoCore';
import type { CreateBookFaqItemRequest, UpdateBookFaqItemRequest } from '@/types/api-schema';
import { CONTENT_DRAFT_LOCAL_CODES } from './draftKeys';
import { seoCoreQueryKeys, seoRunRefetchInterval, useSeoRunActions } from './useSeoCore';

export const faqQueryKeys = {
  all: ['book-faq'] as const,
  list: (versionId: string) => [...faqQueryKeys.all, 'list', versionId] as const,
  run: (versionId: string) => [...faqQueryKeys.all, 'run', versionId] as const,
  estimate: (versionId: string) => [...faqQueryKeys.all, 'estimate', versionId] as const,
};

/** The items changed: the list and the core (coverage of `main_faq`) are re-read. */
export const invalidateBookFaq = (queryClient: QueryClient, versionId: string) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: faqQueryKeys.list(versionId) }),
    queryClient.invalidateQueries({ queryKey: seoCoreQueryKeys.core(versionId) }),
  ]);

export const useBookFaq = (versionId: string) =>
  useQuery({
    queryKey: faqQueryKeys.list(versionId),
    queryFn: () => getBookFaq(versionId),
    staleTime: 30 * 1000,
  });

/** Every edit re-reads, success or not: a refusal may mean the list moved on (a run wrote it). */
const useInvalidateFaq = (versionId: string) => {
  const queryClient = useQueryClient();
  return () => invalidateBookFaq(queryClient, versionId);
};

export const useCreateBookFaqItem = (versionId: string) => {
  const invalidate = useInvalidateFaq(versionId);
  return useMutation({
    mutationFn: (data: CreateBookFaqItemRequest) => createBookFaqItem(versionId, data),
    onSettled: invalidate,
  });
};

export const useUpdateBookFaqItem = (versionId: string) => {
  const invalidate = useInvalidateFaq(versionId);
  return useMutation({
    mutationFn: (vars: { id: string; data: UpdateBookFaqItemRequest }) =>
      updateBookFaqItem(vars.id, vars.data),
    onSettled: invalidate,
  });
};

export const useDeleteBookFaqItem = (versionId: string) => {
  const invalidate = useInvalidateFaq(versionId);
  return useMutation({
    mutationFn: (id: string) => deleteBookFaqItem(id),
    onSettled: invalidate,
  });
};

/** `ids` — the full set of item ids of the version in the new order. */
export const useReorderBookFaq = (versionId: string) => {
  const invalidate = useInvalidateFaq(versionId);
  return useMutation({
    mutationFn: (ids: string[]) => reorderBookFaq(versionId, { ids }),
    onSettled: invalidate,
  });
};

export const useMarkBookFaqItemRead = (versionId: string) => {
  const invalidate = useInvalidateFaq(versionId);
  return useMutation({
    mutationFn: (id: string) => markBookFaqItemRead(id),
    onSettled: invalidate,
  });
};

/** «Write FAQ» (admin only): the latest run, re-read while it is built with an active operation. */
export const useFaqWrite = (versionId: string, enabled: boolean) =>
  useQuery({
    queryKey: faqQueryKeys.run(versionId),
    queryFn: () => getFaqWrite(versionId),
    enabled,
    refetchInterval: (query) =>
      seoRunRefetchInterval(query.state.data, query.state.status === 'error'),
  });

/** The estimate goes only while the start dialog is open; 409 is answered on the spot. */
export const useFaqWriteEstimate = (versionId: string, enabled: boolean) =>
  useQuery({
    queryKey: faqQueryKeys.estimate(versionId),
    queryFn: () => getFaqWriteEstimate(versionId),
    enabled,
    retry: false,
    staleTime: 0,
    meta: CONTENT_DRAFT_LOCAL_CODES,
  });

/**
 * Start, «Continue» and the cancel of the FAQ run. A cancel may come after the save step wrote the
 * items: it re-reads the list and the core as well.
 */
export const useFaqWriteActions = (versionId: string) =>
  useSeoRunActions(
    faqQueryKeys.run(versionId),
    (data) => startFaqWrite(versionId, data),
    (queryClient) => invalidateBookFaq(queryClient, versionId)
  );
