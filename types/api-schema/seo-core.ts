/**
 * SEO-ядро версии (F09-1) — `admin/versions/:bookVersionId/seo-core[...]` и `admin/seo-keywords/:keywordId`.
 * Зеркало `books/src/modules/seo-core/dto/*.ts` (решения арбитра `F09 | F09-1`): поля статуса
 * нет — решение редактора держит `editorLocked`; исключение — раздел `excluded` с причиной.
 * Вкладка «SEO» — пачка `F09-2`. Ход «Build SEO core» (`F09-3`) —
 * `admin/versions/:id/drafts/seo_core_write[/estimate]`, зеркало
 * `books/src/modules/translation/dto/seo-core-write-response.dto.ts`; типы хода — здесь же,
 * второго файла нет (решение арбитра `F09 | F09-3` Q9). F09-6: `usage` строки ядра, сводка покрытия
 * у ходов (`books/src/modules/seo-core/dto/seo-coverage-response.dto.ts`) и ход «Generate meta from
 * core» — `admin/versions/:id/drafts/seo_meta_write[/estimate]`, зеркало
 * `books/src/modules/translation/dto/seo-meta-write-response.dto.ts`.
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

/**
 * Использование запроса в принятом тексте его раздела (`F09-5`; колонка «Usage», `F09-6`): найден
 * или нет, дословных вхождений, один из первых пяти ключей раздела.
 */
export interface SeoKeywordUsage {
  found: boolean;
  exact: number;
  primary: boolean;
  checkedAt: ISODate;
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
  /**
   * `null` — у раздела нет проверенного текста (`world`, `excluded` или текст ещё
   * не написан; у `main_faq` текст — прочитанные пары FAQ, F09-7a; у `main_meta` — сохранённые
   * meta title и meta description версии, F09-9, пустые — `found: false`).
   */
  usage: SeoKeywordUsage | null;
}

export interface SeoCoreSection {
  target: SeoTarget;
  keywords: SeoKeyword[];
}

/**
 * Источники ядра сейчас (`F09-4`): по факту ключей на сервере и языку версии, без значений ключей.
 */
export interface SeoProviders {
  /**
   * `dataforseo` — частоту меряет DataForSEO; `estimate` — группу частоты оценивает модель: ключа
   * нет или у языка версии нет региона DataForSEO (`ru`, `F09-9`).
   */
  volume: 'dataforseo' | 'estimate';
  /** Ключ и свойство Search Console заданы. */
  gsc: boolean;
}

export interface SeoCore {
  versionId: string;
  builtAt: ISODate | null;
  /** Чем мерили частоту в последней сборке: `dataforseo` | `estimate`. */
  volumeSource: string | null;
  /** Траты последней сборки, USD: модель и DataForSEO вместе. */
  lastCostUsd: number | null;
  providers: SeoProviders;
  gscSyncedAt: ISODate | null;
  total: number;
  /** Все восемь разделов, в порядке `product.md` §1. */
  sections: SeoCoreSection[];
}

/**
 * Место запроса в теле ручек ядра (`SeoPlacementDto` бэкенда, `F09-6`): раздел, сущность мира,
 * причина исключения. Общее у правки, добавления и группового переноса.
 */
export interface SeoPlacementRequest {
  target: SeoTarget;
  /** Ключ сущности этой версии — только для `world_entity`. */
  entityKey?: string;
  /** Только для `excluded`; по умолчанию `editor`. */
  excludeReason?: string;
}

/** Тело `PATCH seo-keywords/:keywordId`: перенос, исключение или возврат одного запроса. */
export type UpdateSeoKeywordRequest = SeoPlacementRequest;

export interface AddSeoKeywordRequest extends SeoPlacementRequest {
  phrase: string;
}

export interface BulkSeoKeywordsRequest extends SeoPlacementRequest {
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
  /** DataForSEO сверху (подсказки и частота во всех регионах), не выше потолка $0.30; без ключа и при замере моложе 90 дней — 0. */
  providerUsd: LlmMoney;
  suggestedLimitUsd: LlmMoney;
}

export type SeoCoreWriteStepName = 'seed' | 'expand' | 'clean' | 'volume' | 'classify' | 'write';

export interface SeoCoreWriteStep {
  name: SeoCoreWriteStepName;
  /** `skipped` — частота: провайдера нет, группу даёт разметка моделью. */
  status: 'pending' | 'done' | 'skipped';
  count: number | null;
  /**
   * Пометки шага (`F09-4`), через запятую: `suggestions_ceiling` — подсказки DataForSEO пропущены
   * потолком; `volume_none_fit` — ни одна фраза не влезла в потолок, ничего не спрошено;
   * `volume_recent` — частоту мерили меньше 90 дней назад, DataForSEO не спрошен (`F09-8`);
   * `volume_no_region` — у языка нет региона DataForSEO (ru), не спрошен, частота — оценка модели (`F09-9`);
   * `volume_partial` — часть фраз не спрашивали (потолок $0.30 или отказ позднего куска);
   * `volume_region_failed:<страна>` — регион без данных, частота по другому; `volume_provider_failed`
   * — DataForSEO отказал на позднем куске, замеренное сохранено; `SEO_PROVIDER_FAILED:<GSC|DataForSEO>`
   * — отказ этого провайдера, шаг не прошёл (снимается после удачного шага).
   */
  note: string | null;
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
  /** Траты хода на DataForSEO (`F09-4`): вне лимита LLM, под потолком $0.30. */
  providerCostUsd: LlmMoney;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface SeoCoreWriteState {
  draft: SeoCoreWrite | null;
}

/** Покрытие одного ключа раздела в тексте хода (`F09-5`, `product.md` §7). */
export interface SeoKeywordCoverage {
  id: string;
  phrase: string;
  /** Один из первых пяти ключей раздела. */
  primary: boolean;
  found: boolean;
  /** Дословных вхождений (больше всего на одной странице). */
  exact: number;
}

/**
 * `overuse` — ключ дословно больше двух раз на странице; `density` — слова ключей больше 3% страницы;
 * `primary_missing` — главного ключа нет в тексте.
 */
export type SeoCoverageWarningKind = 'overuse' | 'density' | 'primary_missing';

/**
 * Предупреждение покрытия: не блокирует «прочитано». Поля по виду: `overuse` — `phrase` и `exact`;
 * `density` — `page` и `share`; `primary_missing` — `phrase`; остальные `null`.
 */
export interface SeoCoverageWarning {
  kind: SeoCoverageWarningKind;
  phrase: string | null;
  exact: number | null;
  /** Номер страницы, 0 — главная. */
  page: number | null;
  /** Доля слов, 0..1. */
  share: number | null;
}

/** Сводка покрытия и переспама у хода (`F09-6`, `product.md` §7): поля `seoCoverage` ходов. */
export interface SeoCoverage {
  primaryUsed: number;
  primaryTotal: number;
  keywords: SeoKeywordCoverage[];
  warnings: SeoCoverageWarning[];
}

/**
 * Сводка страницы одной сущности мира (ход мира, решение `F09 | F09-6` Q7): поля сводки и ключ
 * сущности в одном объекте, без обёртки (`SeoEntityCoverageResponseDto`).
 */
export interface SeoEntityCoverage extends SeoCoverage {
  entityKey: string;
}

/** Оценка хода «Generate meta from core» до старта. */
export interface SeoMetaWriteEstimate {
  /** Ключей раздела `main_meta`, которые уйдут модели (до 5 главных и 20 прочих), не все строки раздела. */
  metaKeywords: number;
  /** Ключей раздела `main_description`, которые уйдут модели (до 5 главных и 20 прочих); 0 — у описания нет опоры (Q13). */
  descriptionKeywords: number;
  /** Вызовов модели: по одному на непустой раздел. */
  calls: number;
  stageUsd: LlmMoney;
  suggestedLimitUsd: LlmMoney;
}

/**
 * Тело старта хода (`StartSeoMetaWriteDto`): лимит и флаг «только мета» — шаг `description` пропущен
 * с `meta_only`, мета по сохранённому описанию (`F09-9` п.7b, решение `F09 | F09-9 п.7b` 5а).
 */
export interface StartSeoMetaWriteRequest {
  limitUsd?: string;
  metaOnly?: boolean;
}

/** Шаги хода по порядку: с `F09-9` п.7b сначала описание, мета — по нему. */
export type SeoMetaWriteStepName = 'description' | 'meta';

export interface SeoMetaWriteStep {
  name: SeoMetaWriteStepName;
  /**
   * `skipped` — раздел ядра пуст или описанию не на что опереться (`note`), предложения для него
   * нет; `failed` — модель дважды ответила вне
   * формы, ход идёт дальше, поле шага в предложении `null` (решение `F09 | F09-6` Q12).
   */
  status: 'pending' | 'done' | 'skipped' | 'failed';
  /**
   * `no_keywords` — пропущен: раздел `main_meta` или `main_description` пуст;
   * `no_source` — пропущен шаг описания: у версии нет ни описания, ни пересказа, модель не звалась
   * (решение `F09 | F09-6` Q13); `SEO_META_INVALID_RESPONSE` — шаг упал.
   */
  note: string | null;
}

/**
 * Предложение хода: редактор принимает его в форму версии и сохраняет сам (решение `F09 | F09-6`
 * Q2); ход в версию ничего не пишет. `null` — шаг пропущен или ещё не сделан.
 */
export interface SeoMetaProposal {
  /** Не длиннее 60 знаков. */
  metaTitle: string | null;
  /** Не длиннее 155 знаков. */
  metaDescription: string | null;
  /** Описание версии простым текстом, абзацы через пустую строку. */
  description: string | null;
}

/** Ход «Generate meta from core»: шаги, предложение, траты. */
export interface SeoMetaWrite {
  id: string;
  bookVersionId: string;
  status: ContentDraftStatus;
  language: string;
  /**
   * Причина отказа хода: `SEO_META_NO_KEYWORDS` — все шаги пропущены (ключи ушли из разделов после
   * старта или описанию не на что опереться), `SEO_META_INVALID_RESPONSE` — ни один шаг не сделан,
   * `SEO_META_STEP_UNKNOWN`, `STEP_ERROR` и общие причины ходов.
   */
  failedReason: string | null;
  operation: LlmOperation;
  steps: SeoMetaWriteStep[];
  proposal: SeoMetaProposal;
  costUsd: LlmMoney;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface SeoMetaWriteState {
  draft: SeoMetaWrite | null;
}
