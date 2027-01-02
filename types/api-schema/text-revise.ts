/**
 * Ход «Revise» пересказа и анализа (фича F10, пачка F10-1): правка сохранённого текста по замечанию
 * редактора и невзятым ключам ядра SEO. Старт, оценка и состояние строки — `admin` и `content_manager`,
 * решения («Accept», «Discard», «Discard run») — общими ручками `content-drafts/:id/...`, «Accept» —
 * только `admin`. Источник формы — `books/src/modules/translation/dto/text-revise-response.dto.ts`
 * (ответы) и `text-revise-request.dto.ts` (тела).
 */

import type { SupportedLang } from './common';
import type { ContentDraftStatus } from './content-draft';
import type { LlmMoney, LlmOperation } from './llm';
import type { SeoCoverage } from './seo-core';

/** Блок анализа, который правит ход: цели шагов 1–4 (`STEP_TARGETS`), без внешнего шага 5. */
export type TextReviseAnalysisBlock =
  | 'facts.settingPlace'
  | 'facts.settingTime'
  | 'facts.narrator'
  | 'facts.structure'
  | 'characters'
  | 'keyQuotes'
  | 'style'
  | 'mainIdea'
  | 'themes'
  | 'symbols'
  | 'titleMeaning'
  | 'endingMeaning'
  | 'misreadings'
  | 'discussionQuestions'
  | 'faq';

/** Цель в теле старта и в теле оценки. */
export type TextReviseTargetRequest =
  | { kind: 'summary'; part: 'brief' | 'full' }
  | { kind: 'summary'; part: 'section'; number: number }
  | { kind: 'analysis'; block: TextReviseAnalysisBlock };

/** Цель в ответе: лишние для вида поля — `null`. */
export interface TextReviseTarget {
  kind: 'summary' | 'analysis';
  part: 'brief' | 'full' | 'section' | null;
  number: number | null;
  block: TextReviseAnalysisBlock | null;
}

/** Тело `POST /admin/versions/:id/revisions`: 1–20 целей. */
export interface StartTextReviseRequest {
  targets: TextReviseTargetRequest[];
  /** Замечание редактора, до 2000 знаков; без него раздел пересказа править нечем. */
  remark?: string;
  /**
   * Общий лимит всего запроса: цель получает долю по своей оценке (сумма не больше `limitUsd`);
   * пусто — оценка цели × 1,5, то есть `suggestedLimitUsd` оценки; меньше `stageUsd` — 400
   * `DRAFT_LIMIT_TOO_LOW` (решение `F10 | F10-1 круг 1` Q1).
   */
  limitUsd?: LlmMoney;
}

/** Тело `POST /admin/versions/:id/revisions/estimate`: те же цели и замечание, что у старта, без лимита. */
export interface TextReviseEstimateRequest {
  targets: TextReviseTargetRequest[];
  remark?: string;
}

export interface TextReviseTargetEstimate {
  target: TextReviseTarget;
  /** Оценка сверху: (автор + проверка) × 2. */
  usd: LlmMoney;
  /** Сколько ключей получит правка. */
  keywords: number;
}

/** Ответ оценки. */
export interface TextReviseEstimate {
  targets: TextReviseTargetEstimate[];
  stageUsd: LlmMoney;
  /** Лимит по умолчанию всех операций вместе: оценка × 1,5. */
  suggestedLimitUsd: LlmMoney;
}

export type TextReviseRemarkCode =
  | 'FACT_UNSUPPORTED'
  | 'STYLE_POOR'
  | 'NAME_MISMATCH'
  | 'REVISE_LENGTH'
  | 'REVISE_LOST_ELEMENT'
  | 'REVISE_TOO_WIDE'
  | 'REVISE_OVERSPAM'
  | 'LENGTH_OUT'
  | 'STRUCTURE_BROKEN';

export interface TextReviseRemark {
  code: TextReviseRemarkCode;
  /** Короткий кусок текста. */
  where: string;
  /** Что не так, по-английски. */
  note: string;
  by: 'code' | 'model';
}

export interface TextReviseReview {
  kind: 'answered' | 'not_independent' | 'too_long' | 'invalid' | 'no_provider' | 'unavailable';
  model: string | null;
}

/**
 * `ok` — проверка без замечаний; `flags` — предложение без проверки (проверяющая не ответила),
 * замечаний у предложения нет; `failed` — «не удалось».
 */
export type TextReviseVerdict = 'ok' | 'flags' | 'failed';

export type TextReviseOutcome =
  'building' | 'proposed' | 'accepted' | 'discarded' | 'failed' | 'stale';

/**
 * Цель строки правки без покрытия ключей — ответ общих ручек решений `content-drafts/:id/*`
 * (решение арбитра `F10 | F10-1` В11); покрытие до и после — в `TextReviseItem` ручки состояния.
 */
export interface TextReviseRunItem {
  /** Номер цели в строке: адрес «Accept» и «Discard». */
  index: number;
  target: TextReviseTarget;
  /** Массовый ход цели (F10-4); у одиночной правки всегда `null`. */
  runId: string | null;
  operationId: string;
  operationStatus: LlmOperation['status'] | null;
  pauseReason: LlmOperation['pauseReason'] | null;
  /** Отпечаток сохранённого текста на старте. */
  basePrint: string;
  /** Сохранённый текст на старте: пересказ — HTML, анализ — JSON блока строкой. */
  before: string;
  /** Правка в той же форме; `null` — ещё нет. */
  after: string | null;
  /** Отпечаток предложения — `expectedPrint` для «Accept»; `null` — предложения нет. */
  print: string | null;
  remark: string | null;
  /** Ключи раздела, которых в тексте не было на старте; `null` — не выдавались. */
  keywords: { primary: string[]; secondary: string[] } | null;
  remarks: TextReviseRemark[];
  review: TextReviseReview | null;
  verdict: TextReviseVerdict | null;
  authorModel: string | null;
  attempt: 1 | 2;
  outcome: TextReviseOutcome;
  /** `failed`: код отказа (`STYLE_POOR`, `REVISE_*`, `LENGTH_OUT`, `DRAFT_TOO_LONG`, …). */
  failedReason: string | null;
}

/** Цель с покрытием ключей раздела до и после: ответ старта и ручки состояния. */
export interface TextReviseItem extends TextReviseRunItem {
  coverageBefore: SeoCoverage | null;
  coverageAfter: SeoCoverage | null;
}

interface TextReviseRow {
  id: string;
  bookVersionId: string;
  /** `ready`, пока строка открыта (цели строятся внутри); `discarded` после «Discard run». */
  status: ContentDraftStatus;
  language: SupportedLang;
  createdAt: string;
  updatedAt: string;
}

/** Ответ общих ручек «Accept», «Discard» и «Discard run» (`content-drafts/:id/*`): цели без покрытия. */
export interface TextReviseRun extends TextReviseRow {
  items: TextReviseRunItem[];
}

/** Ответ старта (202) и состояния `GET /admin/versions/:id/revisions/:draftId`: цели с покрытием. */
export interface TextRevise extends TextReviseRow {
  items: TextReviseItem[];
}

/** Причина 400 `TEXT_REVISE_NOTHING_TO_DO`. */
export type TextReviseNothingReason = 'no_keys_for_target' | 'no_seo_core' | 'all_keys_taken';
