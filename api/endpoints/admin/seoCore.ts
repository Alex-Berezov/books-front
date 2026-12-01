/**
 * SEO core endpoints (F09-1 backend, F09-2 tab): the keyword lists of a book version, and the
 * «Build SEO core» run (F09-3, admin only). Backend: `books/src/modules/seo-core/seo-core.controller.ts`,
 * the run — `books/src/modules/translation/content-draft/content-draft.controller.ts`.
 */

import { downloadAuthFile, httpGetAuth, httpPatchAuth, httpPostAuth } from '@/lib/http-client';
import type {
  AddSeoKeywordRequest,
  BulkSeoKeywordsRequest,
  SeoBulkResult,
  SeoCore,
  SeoCoreWrite,
  SeoCoreWriteEstimate,
  SeoCoreWriteState,
  SeoKeyword,
  UpdateSeoKeywordRequest,
} from '@/types/api-schema';

export const getSeoCore = async (versionId: string): Promise<SeoCore> =>
  httpGetAuth<SeoCore>(`/admin/versions/${encodeURIComponent(versionId)}/seo-core`);

/** Upper cost estimate of «Build SEO core» before the start. */
export const getSeoCoreWriteEstimate = async (versionId: string): Promise<SeoCoreWriteEstimate> =>
  httpGetAuth<SeoCoreWriteEstimate>(
    `/admin/versions/${encodeURIComponent(versionId)}/drafts/seo_core_write/estimate`
  );

/** The latest run that is not discarded; `draft: null` — none. */
export const getSeoCoreWrite = async (versionId: string): Promise<SeoCoreWriteState> =>
  httpGetAuth<SeoCoreWriteState>(
    `/admin/versions/${encodeURIComponent(versionId)}/drafts/seo_core_write`
  );

/** Starts the run in the background (202); a run being built answers 409 `DRAFT_IN_PROGRESS`. */
export const startSeoCoreWrite = async (
  versionId: string,
  data: { limitUsd?: string }
): Promise<SeoCoreWrite> =>
  httpPostAuth<SeoCoreWrite>(
    `/admin/versions/${encodeURIComponent(versionId)}/drafts/seo_core_write`,
    data
  );

/** Manual add: pinned (`editorLocked`), a phrase already in the core answers 409. */
export const addSeoKeyword = async (
  versionId: string,
  data: AddSeoKeywordRequest
): Promise<SeoKeyword> =>
  httpPostAuth<SeoKeyword>(
    `/admin/versions/${encodeURIComponent(versionId)}/seo-core/keywords`,
    data
  );

/** Move, exclude (`target: excluded`) or restore (a move): pins the keyword. */
export const updateSeoKeyword = async (
  keywordId: string,
  data: UpdateSeoKeywordRequest
): Promise<SeoKeyword> =>
  httpPatchAuth<SeoKeyword>(`/admin/seo-keywords/${encodeURIComponent(keywordId)}`, data);

export const bulkUpdateSeoKeywords = async (
  versionId: string,
  data: BulkSeoKeywordsRequest
): Promise<SeoBulkResult> =>
  httpPostAuth<SeoBulkResult>(
    `/admin/versions/${encodeURIComponent(versionId)}/seo-core/keywords/bulk`,
    data
  );

/** CSV export: the endpoint needs the bearer token, so the bytes are fetched and saved locally. */
export const downloadSeoCoreCsv = (versionId: string): Promise<void> =>
  downloadAuthFile(
    `/admin/versions/${encodeURIComponent(versionId)}/seo-core/export.csv`,
    `seo-core-${versionId}.csv`
  );
