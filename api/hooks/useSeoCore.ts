/**
 * React Query hooks for the SEO core tab (F09-2). No optimistic updates: every edit waits for
 * the answer and re-reads the whole core (races of moves and bulk actions).
 *
 * The «Build SEO core» run (F09-3, admin only) goes in the background: the latest run is re-read
 * every few seconds while it is built with an active operation; the panel re-reads the core when
 * the run becomes ready (`SeoCoreBuildPanel`).
 */

import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { discardContentDraftRun } from '@/api/endpoints/admin/content-draft';
import { resumeLlmOperation } from '@/api/endpoints/admin/llm';
import {
  addSeoKeyword,
  bulkUpdateSeoKeywords,
  downloadSeoCoreCsv,
  getSeoCore,
  getSeoCoreWrite,
  getSeoCoreWriteEstimate,
  startSeoCoreWrite,
  updateSeoKeyword,
} from '@/api/endpoints/admin/seoCore';
import type {
  AddSeoKeywordRequest,
  BulkSeoKeywordsRequest,
  SeoCoreWriteState,
  UpdateSeoKeywordRequest,
} from '@/types/api-schema';
import { CONTENT_DRAFT_LOCAL_CODES, draftRunRefetchInterval } from './draftKeys';

export const seoCoreQueryKeys = {
  all: ['seo-core'] as const,
  core: (versionId: string) => [...seoCoreQueryKeys.all, versionId] as const,
  run: (versionId: string) => [...seoCoreQueryKeys.all, 'run', versionId] as const,
  estimate: (versionId: string) => [...seoCoreQueryKeys.all, 'estimate', versionId] as const,
};

/**
 * Re-read while the run is built with an active operation — the shared rule of the runs
 * (`draftRunRefetchInterval`); the SEO core run has no regenerations, its items are empty.
 */
export const seoCoreWriteRefetchInterval = (
  state: SeoCoreWriteState | undefined,
  failed = false
): number | false =>
  draftRunRefetchInterval(state?.draft ? { ...state.draft, items: [] } : null, failed);

export const useSeoCoreWrite = (versionId: string, enabled: boolean) =>
  useQuery({
    queryKey: seoCoreQueryKeys.run(versionId),
    queryFn: () => getSeoCoreWrite(versionId),
    enabled,
    refetchInterval: (query) =>
      seoCoreWriteRefetchInterval(query.state.data, query.state.status === 'error'),
  });

/** The estimate goes only while the start dialog is open. */
export const useSeoCoreWriteEstimate = (versionId: string, enabled: boolean) =>
  useQuery({
    queryKey: seoCoreQueryKeys.estimate(versionId),
    queryFn: () => getSeoCoreWriteEstimate(versionId),
    enabled,
    retry: false,
    staleTime: 0,
    meta: CONTENT_DRAFT_LOCAL_CODES,
  });

/** Start, «Continue» of a paused operation and the cancel of the run: each re-reads the run. */
export const useSeoCoreWriteActions = (versionId: string) => {
  const queryClient = useQueryClient();
  const reread = () => queryClient.invalidateQueries({ queryKey: seoCoreQueryKeys.run(versionId) });
  const start = useMutation({
    mutationFn: (data: { limitUsd?: string }) => startSeoCoreWrite(versionId, data),
    onSettled: reread,
    meta: CONTENT_DRAFT_LOCAL_CODES,
  });
  const resume = useMutation({
    mutationFn: ({ id, limitUsd }: { id: string; limitUsd?: string }) =>
      resumeLlmOperation(id, limitUsd),
    meta: CONTENT_DRAFT_LOCAL_CODES,
    onSettled: reread,
  });
  const discard = useMutation({
    mutationFn: (id: string) => discardContentDraftRun(id),
    // Отмена могла прийти, когда шаг записи уже закоммитил ядро: перечитываются и ход, и ядро
    // (отброшенный ход из ответа «последний ход» уходит, панель смену статуса не увидит).
    onSettled: () => Promise.all([reread(), invalidateSeoCore(queryClient, versionId)]),
  });
  return { start, resume, discard };
};

export const useSeoCore = (versionId: string) =>
  useQuery({
    queryKey: seoCoreQueryKeys.core(versionId),
    queryFn: () => getSeoCore(versionId),
    staleTime: 30 * 1000,
  });

/**
 * The core shows world entities (name, `world_entity`): a write, an import or a delete of the
 * world re-reads it too — the server answers a deleted entity's keyword as `world`.
 */
export const invalidateSeoCore = (queryClient: QueryClient, versionId: string) =>
  queryClient.invalidateQueries({ queryKey: seoCoreQueryKeys.core(versionId) });

/** Every mutation re-reads the core, success or not: a refusal may mean the core moved on. */
const useInvalidateCore = (versionId: string) => {
  const queryClient = useQueryClient();
  return () => invalidateSeoCore(queryClient, versionId);
};

export const useAddSeoKeyword = (versionId: string) => {
  const invalidate = useInvalidateCore(versionId);
  return useMutation({
    mutationFn: (data: AddSeoKeywordRequest) => addSeoKeyword(versionId, data),
    onSettled: invalidate,
  });
};

export const useUpdateSeoKeyword = (versionId: string) => {
  const invalidate = useInvalidateCore(versionId);
  return useMutation({
    mutationFn: (vars: { id: string; data: UpdateSeoKeywordRequest }) =>
      updateSeoKeyword(vars.id, vars.data),
    onSettled: invalidate,
  });
};

export const useBulkUpdateSeoKeywords = (versionId: string) => {
  const invalidate = useInvalidateCore(versionId);
  return useMutation({
    mutationFn: (data: BulkSeoKeywordsRequest) => bulkUpdateSeoKeywords(versionId, data),
    onSettled: invalidate,
  });
};

export const useDownloadSeoCoreCsv = (versionId: string) =>
  useMutation({ mutationFn: () => downloadSeoCoreCsv(versionId) });
