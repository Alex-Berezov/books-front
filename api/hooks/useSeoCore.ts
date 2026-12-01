/**
 * React Query hooks for the SEO core tab (F09-2). No optimistic updates: every edit waits for
 * the answer and re-reads the whole core (races of moves and bulk actions).
 */

import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addSeoKeyword,
  bulkUpdateSeoKeywords,
  downloadSeoCoreCsv,
  getSeoCore,
  seedSeoCore,
  updateSeoKeyword,
} from '@/api/endpoints/admin/seoCore';
import type {
  AddSeoKeywordRequest,
  BulkSeoKeywordsRequest,
  UpdateSeoKeywordRequest,
} from '@/types/api-schema';

export const seoCoreQueryKeys = {
  all: ['seo-core'] as const,
  core: (versionId: string) => [...seoCoreQueryKeys.all, versionId] as const,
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

/**
 * The seed answers the whole core: it goes straight into the cache, a refusal re-reads it. A read
 * in flight is cancelled first — it started before the seed and would overwrite the fresh core.
 */
export const useSeedSeoCore = (versionId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => seedSeoCore(versionId),
    onSuccess: async (core) => {
      await queryClient.cancelQueries({ queryKey: seoCoreQueryKeys.core(versionId) });
      queryClient.setQueryData(seoCoreQueryKeys.core(versionId), core);
    },
    onError: () => invalidateSeoCore(queryClient, versionId),
  });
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
