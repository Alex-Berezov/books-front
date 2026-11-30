/**
 * SEO-ядро версии (F09-1) — `admin/versions/:id/seo-core[...]` и `admin/seo-keywords/:id`.
 * Зеркало `books/src/modules/seo-core/dto/*.ts` (решения арбитра `F09 | F09-1`): поля статуса
 * нет — решение редактора держит `editorLocked`; исключение — раздел `excluded` с причиной.
 * Вкладка «SEO» — пачка `F09-2`.
 */

import type { ISODate } from './common';

/** Раздел ядра в порядке `product.md` §1. */
export type SeoTarget =
  | 'main_meta'
  | 'main_description'
  | 'main_faq'
  | 'summary'
  | 'analysis'
  | 'world'
  | 'world_entity'
  | 'excluded';

export type SeoIntent =
  | 'read'
  | 'plot'
  | 'meaning'
  | 'character'
  | 'quote'
  | 'question'
  | 'find'
  | 'offtopic';

export type SeoKeywordOrigin = 'template' | 'llm' | 'dataforseo' | 'gsc' | 'manual';

export type SeoVolumeTier = 'high' | 'mid' | 'low';

export interface SeoKeywordEntity {
  id: string;
  key: string;
  name: string;
}

export interface SeoKeyword {
  id: string;
  phrase: string;
  /** `world_entity` с удалённой сущностью приходит как `world`. */
  target: SeoTarget;
  entity: SeoKeywordEntity | null;
  intent: SeoIntent;
  origin: SeoKeywordOrigin;
  volume: number | null;
  volumeCheckedAt: ISODate | null;
  /** `null` — нет ни числа, ни оценки. */
  tier: SeoVolumeTier | null;
  excludeReason: string | null;
  gscImpressions: number | null;
  gscClicks: number | null;
  gscPosition: number | null;
  editorLocked: boolean;
}

export interface SeoCoreSection {
  target: SeoTarget;
  keywords: SeoKeyword[];
}

export interface SeoCore {
  versionId: string;
  builtAt: ISODate | null;
  volumeSource: string | null;
  lastCostUsd: number | null;
  gscSyncedAt: ISODate | null;
  total: number;
  /** Все восемь разделов, в порядке `product.md` §1. */
  sections: SeoCoreSection[];
}

/** Тело переноса, исключения и возврата; общее у `PATCH` и групповой ручки. */
export interface UpdateSeoKeywordRequest {
  target: SeoTarget;
  /** Ключ сущности этой версии — только для `world_entity`. */
  entityKey?: string;
  /** Только для `excluded`; по умолчанию `editor`. */
  excludeReason?: string;
}

export interface AddSeoKeywordRequest extends UpdateSeoKeywordRequest {
  phrase: string;
}

export interface BulkSeoKeywordsRequest extends UpdateSeoKeywordRequest {
  ids: string[];
}

export interface SeoBulkResult {
  updated: number;
}
