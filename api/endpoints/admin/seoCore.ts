/**
 * SEO core endpoints (F09-1 backend, F09-2 tab): the keyword lists of a book version, the
 * «Build SEO core» run (F09-3, admin only), the «Generate meta from core» run (F09-6, admin only)
 * and the «Write FAQ» run (F09-7, admin only). Backend: `books/src/modules/seo-core/seo-core.controller.ts`,
 * the run — `books/src/modules/translation/content-draft/content-draft.controller.ts`.
 */

import { downloadAuthFile, httpGetAuth, httpPatchAuth, httpPostAuth } from '@/lib/http-client';
import type {
  AddSeoKeywordRequest,
  BulkSeoKeywordsRequest,
  FaqWrite,
  FaqWriteEstimate,
  FaqWriteState,
  SeoBulkResult,
  SeoCore,
  SeoCoreWrite,
  SeoCoreWriteEstimate,
  SeoCoreWriteState,
  SeoKeyword,
  SeoMetaWrite,
  SeoMetaWriteEstimate,
  SeoMetaWriteState,
  StartSeoMetaWriteRequest,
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

/**
 * Upper cost estimate of «Generate meta from core»; both sections empty — 409 `SEO_META_NO_KEYWORDS`.
 * `metaOnly` — the meta step only (F09-9 7b, decision `F09 | F09-9 п.7b` 5а).
 */
export const getSeoMetaWriteEstimate = async (
  versionId: string,
  metaOnly = false
): Promise<SeoMetaWriteEstimate> =>
  httpGetAuth<SeoMetaWriteEstimate>(
    `/admin/versions/${encodeURIComponent(versionId)}/drafts/seo_meta_write/estimate${metaOnly ? '?metaOnly=true' : ''}`
  );

/** The latest meta run that is not discarded; `draft: null` — none. */
export const getSeoMetaWrite = async (versionId: string): Promise<SeoMetaWriteState> =>
  httpGetAuth<SeoMetaWriteState>(
    `/admin/versions/${encodeURIComponent(versionId)}/drafts/seo_meta_write`
  );

/**
 * Starts the meta run in the background (202): it writes nothing to the version, the editor takes
 * the proposal into the version form. Both sections empty — 409 `SEO_META_NO_KEYWORDS`. `metaOnly` —
 * the meta step only, from the saved version description (e.g. after audio appeared, owner rule D9).
 */
export const startSeoMetaWrite = async (
  versionId: string,
  data: StartSeoMetaWriteRequest
): Promise<SeoMetaWrite> =>
  httpPostAuth<SeoMetaWrite>(
    `/admin/versions/${encodeURIComponent(versionId)}/drafts/seo_meta_write`,
    data
  );

/**
 * Upper cost estimate of «Write FAQ»; an empty `main_faq` section — 409 `SEO_FAQ_NO_KEYWORDS`, no
 * summary and no analysis — 409 `SEO_FAQ_NO_SOURCE`.
 */
export const getFaqWriteEstimate = async (versionId: string): Promise<FaqWriteEstimate> =>
  httpGetAuth<FaqWriteEstimate>(
    `/admin/versions/${encodeURIComponent(versionId)}/drafts/faq_write/estimate`
  );

/** The latest FAQ run that is not discarded; `draft: null` — none. */
export const getFaqWrite = async (versionId: string): Promise<FaqWriteState> =>
  httpGetAuth<FaqWriteState>(`/admin/versions/${encodeURIComponent(versionId)}/drafts/faq_write`);

/**
 * Starts the FAQ run in the background (202): it writes `draft` items itself, replacing the `draft`
 * items of the previous run; `read` and manual items stay. Refusals — as the estimate, plus
 * `DRAFT_IN_PROGRESS`.
 */
export const startFaqWrite = async (
  versionId: string,
  data: { limitUsd?: string }
): Promise<FaqWrite> =>
  httpPostAuth<FaqWrite>(`/admin/versions/${encodeURIComponent(versionId)}/drafts/faq_write`, data);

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
