/**
 * SEO-ядро версии (F09-1) — `admin/versions/:id/seo-core[...]` и `admin/seo-keywords/:id`.
 * Зеркало `books/src/modules/seo-core/dto/*.ts` (решения арбитра `F09 | F09-1`): поля статуса
 * нет — решение редактора держит `editorLocked`; исключение — раздел `excluded` с причиной.
 * Вкладка «SEO» — пачка `F09-2`. Ход «Build SEO core» (`F09-3`) —
 * `admin/versions/:id/drafts/seo_core_write[/estimate]`, зеркало
 * `books/src/modules/translation/dto/seo-core-write-response.dto.ts`; типы хода — здесь же,
 * второго файла нет (решение арбитра `F09 | F09-3` Q9).
 */

import type { ISODate } from './common';
import type { ContentDraftStatus } from './content-draft';
import type { LlmMoney, LlmOperation } from './llm';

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
  /** Запрос про героя без публичной страницы (`F09-3`): сущности нет или она скрыта; раздел `world`. */
  noPage: boolean;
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

/** Оценка хода «Build SEO core» до старта. */
export interface SeoCoreWriteEstimate {
  /** Сколько запросов уйдёт в разметку сверху: затравка, до 300 от модели, незакреплённые строки. */
  queries: number;
  /** Вызовов разметки (пакеты по 100). */
  batches: number;
  stageUsd: LlmMoney;
  suggestedLimitUsd: LlmMoney;
}

export type SeoCoreWriteStepName = 'seed' | 'expand' | 'clean' | 'volume' | 'classify' | 'write';

export interface SeoCoreWriteStep {
  name: SeoCoreWriteStepName;
  /** `skipped` — частота: провайдера нет, группу даёт разметка моделью. */
  status: 'pending' | 'done' | 'skipped';
  count: number | null;
}

/** Ход «Build SEO core»: шаги, пакеты разметки, траты; ядро — `GET .../seo-core`. */
export interface SeoCoreWrite {
  id: string;
  bookVersionId: string;
  status: ContentDraftStatus;
  language: string;
  failedReason: string | null;
  operation: LlmOperation;
  steps: SeoCoreWriteStep[];
  batches: number;
  batchesDone: number;
  costUsd: LlmMoney;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface SeoCoreWriteState {
  draft: SeoCoreWrite | null;
}
