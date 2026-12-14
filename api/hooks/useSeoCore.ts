/**
 * React Query hooks for the SEO core tab (F09-2). No optimistic updates: every edit waits for
 * the answer and re-reads the whole core (races of moves and bulk actions).
 *
 * The «Build SEO core» run (F09-3, admin only) goes in the background: the latest run is re-read
 * every few seconds while it is built with an active operation; the panel re-reads the core when
 * the run becomes ready (`SeoCoreBuildPanel`).
 */

import {
  type QueryClient,
  type QueryKey,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { discardContentDraftRun } from '@/api/endpoints/admin/content-draft';
import { resumeLlmOperation } from '@/api/endpoints/admin/llm';
import {
  addSeoKeyword,
  bulkUpdateSeoKeywords,
  downloadSeoCoreCsv,
  getSeoCore,
  getSeoCoreWrite,
  getSeoCoreWriteEstimate,
  getSeoMetaWrite,
  getSeoMetaWriteEstimate,
  startSeoCoreWrite,
  startSeoMetaWrite,
  updateSeoKeyword,
} from '@/api/endpoints/admin/seoCore';
import type {
  AddSeoKeywordRequest,
  BulkSeoKeywordsRequest,
  LlmOperation,
  UpdateSeoKeywordRequest,
} from '@/types/api-schema';
import { CONTENT_DRAFT_LOCAL_CODES, draftRunRefetchInterval } from './draftKeys';

export const seoCoreQueryKeys = {
  all: ['seo-core'] as const,
  core: (versionId: string) => [...seoCoreQueryKeys.all, versionId] as const,
  run: (versionId: string) => [...seoCoreQueryKeys.all, 'run', versionId] as const,
  estimate: (versionId: string) => [...seoCoreQueryKeys.all, 'estimate', versionId] as const,
  metaRun: (versionId: string) => [...seoCoreQueryKeys.all, 'meta-run', versionId] as const,
  metaEstimate: (versionId: string) =>
    [...seoCoreQueryKeys.all, 'meta-estimate', versionId] as const,
  metaOnlyEstimate: (versionId: string) =>
    [...seoCoreQueryKeys.metaEstimate(versionId), 'meta-only'] as const,
};

/**
 * Re-read a step run of the SEO tab (the core build, the meta run) while it is built with an active
 * operation — the shared rule of the runs (`draftRunRefetchInterval`); such runs have no
 * regenerations, their items are empty.
 */
export const seoRunRefetchInterval = (
  state: { draft: { status: string; operation: Pick<LlmOperation, 'status'> } | null } | undefined,
  failed = false
): number | false =>
  draftRunRefetchInterval(state?.draft ? { ...state.draft, items: [] } : null, failed);

/**
 * Start, «Continue» of a paused operation and the cancel of a step run of the SEO tab: each re-reads
 * the run; `afterDiscard` — what else a cancel re-reads (a step may have written already). Shared
 * with the «Write FAQ» run (`useBookFaq.ts`).
 */
export const useSeoRunActions = (
  runKey: QueryKey,
  startRun: (data: { limitUsd?: string }) => Promise<unknown>,
  afterDiscard?: (queryClient: QueryClient) => Promise<unknown>
) => {
  const queryClient = useQueryClient();
  const reread = () => queryClient.invalidateQueries({ queryKey: runKey });
  const start = useMutation({
    mutationFn: startRun,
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
    onSettled: () => Promise.all([reread(), afterDiscard?.(queryClient)]),
  });
  return { start, resume, discard };
};

/** The autostart of a translation makes the build by itself (`F09-8`): «no run» is asked again. */
const NO_CORE_RUN_REFETCH_MS = 30_000;

export const seoCoreRunRefetchInterval = (
  state: Parameters<typeof seoRunRefetchInterval>[0],
  failed = false
): number | false =>
  state?.draft === null && !failed ? NO_CORE_RUN_REFETCH_MS : seoRunRefetchInterval(state, failed);

export const useSeoCoreWrite = (versionId: string, enabled: boolean) =>
  useQuery({
    queryKey: seoCoreQueryKeys.run(versionId),
    queryFn: () => getSeoCoreWrite(versionId),
    enabled,
    staleTime: 0,
    refetchInterval: (query) =>
      seoCoreRunRefetchInterval(query.state.data, query.state.status === 'error'),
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

/** Start, «Continue» and the cancel of the core build. */
export const useSeoCoreWriteActions = (versionId: string) =>
  useSeoRunActions(
    seoCoreQueryKeys.run(versionId),
    (data) => startSeoCoreWrite(versionId, data),
    // Отмена могла прийти, когда шаг записи уже закоммитил ядро: перечитываются и ход, и ядро
    // (отброшенный ход из ответа «последний ход» уходит, панель смену статуса не увидит).
    (queryClient) => invalidateSeoCore(queryClient, versionId)
  );

/** «Generate meta from core» (F09-6, admin only): the latest run, re-read while it is built. */
export const useSeoMetaWrite = (versionId: string, enabled: boolean) =>
  useQuery({
    queryKey: seoCoreQueryKeys.metaRun(versionId),
    queryFn: () => getSeoMetaWrite(versionId),
    enabled,
    refetchInterval: (query) =>
      seoRunRefetchInterval(query.state.data, query.state.status === 'error'),
  });

/** The meta estimate goes only while the start dialog is open; 409 is answered on the spot. */
export const useSeoMetaWriteEstimate = (versionId: string, enabled: boolean) =>
  useQuery({
    queryKey: seoCoreQueryKeys.metaEstimate(versionId),
    queryFn: () => getSeoMetaWriteEstimate(versionId),
    enabled,
    retry: false,
    staleTime: 0,
    meta: CONTENT_DRAFT_LOCAL_CODES,
  });

/** The estimate of a meta-only run (F09-9 7b): only while its start dialog is open. */
export const useSeoMetaOnlyEstimate = (versionId: string, enabled: boolean) =>
  useQuery({
    queryKey: seoCoreQueryKeys.metaOnlyEstimate(versionId),
    queryFn: () => getSeoMetaWriteEstimate(versionId, true),
    enabled,
    retry: false,
    staleTime: 0,
    meta: CONTENT_DRAFT_LOCAL_CODES,
  });

/**
 * The start of a meta-only run (F09-9 7b, decision `F09 | F09-9 п.7b` 5а): the same run on the
 * screen, re-read after the start.
 */
export const useSeoMetaOnlyStart = (versionId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { limitUsd?: string }) =>
      startSeoMetaWrite(versionId, { ...data, metaOnly: true }),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: seoCoreQueryKeys.metaRun(versionId) }),
    meta: CONTENT_DRAFT_LOCAL_CODES,
  });
};

/**
 * Start, «Continue» and the cancel of the meta run. The run writes neither the version nor the core,
 * so nothing else is re-read.
 */
export const useSeoMetaWriteActions = (versionId: string) =>
  useSeoRunActions(seoCoreQueryKeys.metaRun(versionId), (data) =>
    startSeoMetaWrite(versionId, data)
  );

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
