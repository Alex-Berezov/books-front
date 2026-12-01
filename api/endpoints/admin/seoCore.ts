/**
 * SEO core endpoints (F09-1 backend, F09-2 tab): the keyword lists of a book version.
 * Backend: `books/src/modules/seo-core/seo-core.controller.ts`.
 */

import { downloadAuthFile, httpGetAuth, httpPatchAuth, httpPostAuth } from '@/lib/http-client';
import type {
  AddSeoKeywordRequest,
  BulkSeoKeywordsRequest,
  SeoBulkResult,
  SeoCore,
  SeoKeyword,
  UpdateSeoKeywordRequest,
} from '@/types/api-schema';

export const getSeoCore = async (versionId: string): Promise<SeoCore> =>
  httpGetAuth<SeoCore>(`/admin/versions/${encodeURIComponent(versionId)}/seo-core`);

/** Template seed: templates + code rules, synchronous, answers with the whole core. */
export const seedSeoCore = async (versionId: string): Promise<SeoCore> =>
  httpPostAuth<SeoCore>(`/admin/versions/${encodeURIComponent(versionId)}/seo-core/seed`, {});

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
