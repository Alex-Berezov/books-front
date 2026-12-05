/**
 * Блок «Вопросы о книге» (F09-7): пары `FaqItem` версии.
 * Админка — `admin/versions/:bookVersionId/faq[/order]` и `admin/faq-items/:id[/read]`, зеркало
 * `books/src/modules/book-faq/dto/*.ts` (решение арбитра `F09 | F09-7a` Q4). Публичная выдача — поле
 * `editorialFaq` версии в обзоре книги (`VersionPreview`, только `read`, без служебных полей; Q1).
 * Ход «Write FAQ» — `admin/versions/:id/drafts/faq_write[/estimate]`, зеркало
 * `books/src/modules/translation/dto/faq-write-response.dto.ts`.
 */

import type { ISODate } from './common';
import type { ContentDraftStatus } from './content-draft';
import type { LlmMoney, LlmOperation } from './llm';

export type FaqItemStatus = 'draft' | 'read';

export type FaqItemOrigin = 'llm' | 'editor';

/** Пара FAQ в админке: все статусы, порядок `position, id`. */
export interface BookFaqItem {
  id: string;
  position: number;
  question: string;
  /** Простой текст, без HTML. */
  answer: string;
  isSpoiler: boolean;
  status: FaqItemStatus;
  origin: FaqItemOrigin;
  /** id строк ядра раздела `main_faq`, которые закрывает пара. */
  keywordIds: string[];
  createdAt: ISODate;
  updatedAt: ISODate;
}

/** Ручная пара: сразу `read`, в конец списка; больше 12 пар на версию — 409. */
export interface CreateBookFaqItemRequest {
  question: string;
  answer: string;
  isSpoiler?: boolean;
  keywordIds?: string[];
}

/** Правка пары: статус и происхождение не меняются. */
export interface UpdateBookFaqItemRequest {
  question?: string;
  answer?: string;
  isSpoiler?: boolean;
  keywordIds?: string[];
}

/** Новый порядок: полный набор id пар версии. */
export interface ReorderBookFaqRequest {
  ids: string[];
}

/** Пара в публичном обзоре книги (`VersionPreview.editorialFaq`). */
export interface EditorialFaqItem {
  question: string;
  answer: string;
  isSpoiler: boolean;
}

/** Оценка хода «Write FAQ»: ключи `main_faq`, опора, вызовы писателя и проверяющей. */
export interface FaqWriteEstimate {
  /** Запросов раздела `main_faq`, которые уйдут модели (по частоте, не все строки раздела). */
  keywords: number;
  summaryChapters: number;
  analysisBlocks: number;
  /** Вызовов модели: писатель (`faq_write`) и проверяющая (`faq_review`). */
  calls: number;
  stageUsd: LlmMoney;
  suggestedLimitUsd: LlmMoney;
}

export type FaqWriteStepName = 'write' | 'review' | 'save';

export interface FaqWriteStep {
  name: FaqWriteStepName;
  status: 'pending' | 'done' | 'skipped' | 'failed';
  /**
   * Пометка шага: `none_passed` — ни одна пара не прошла проверки (или на записи не сохранила ключ
   * `main_faq` версии); `limit_full` — места до 12 пар нет.
   */
  note: string | null;
}

/** Причина, по которой пара не записана (проверки кода и проверяющей модели). */
export type FaqDropReason =
  | 'NO_SUPPORT'
  | 'CHAPTER_OUTSIDE'
  | 'BLOCK_UNKNOWN'
  | 'QUOTE_NOT_VERBATIM'
  | 'FACT_UNSUPPORTED'
  | 'NO_KEYWORDS'
  | 'EMPTY'
  | 'TOO_LONG'
  | 'TOO_MANY_SENTENCES'
  | 'WRONG_LANGUAGE'
  | 'DUPLICATE'
  | 'REVIEW_DOUBT'
  | 'LIMIT_FULL';

export interface FaqWriteDrop {
  question: string;
  reason: FaqDropReason;
}

/** Ход «Write FAQ»: шаги, сколько пар записано в `draft`, что отброшено, траты. */
export interface FaqWrite {
  id: string;
  bookVersionId: string;
  status: ContentDraftStatus;
  language: string;
  /** `SEO_FAQ_INVALID_RESPONSE`, `SEO_FAQ_STEP_UNKNOWN`, `STEP_ERROR` и общие причины ходов. */
  failedReason: string | null;
  operation: LlmOperation;
  steps: FaqWriteStep[];
  /** Записано пар `draft`; `null` — ещё не записано. */
  written: number | null;
  dropped: FaqWriteDrop[];
  costUsd: LlmMoney;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface FaqWriteState {
  draft: FaqWrite | null;
}
