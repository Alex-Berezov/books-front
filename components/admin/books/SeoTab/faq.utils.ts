import {
  DRAFT_FAILURES,
  failureReason,
  refusalCode,
  refusalText,
  STEP_FAILURES,
} from '@/components/admin/books/ContentDraft/contentDraft.utils';
import { formatMoney } from '@/components/admin/llm-settings/LlmSettings/llmSettings.utils';
import { errorText } from '@/lib/admin/request-errors';
import { ApiError } from '@/types/api';
import type { FaqDraft } from './SeoTab.types';
import type {
  BookFaqItem,
  CreateBookFaqItemRequest,
  FaqDropReason,
  FaqItemStatus,
  FaqWrite,
  FaqWriteDrop,
  FaqWriteEstimate,
  FaqWriteStep,
  FaqWriteStepName,
  UpdateBookFaqItemRequest,
} from '@/types/api-schema';
import { SEO_TARGET_LABELS } from './seoCore.utils';
import { buildingRunText, pendingStepText } from './stepRun.utils';

/**
 * Texts and helpers of the FAQ section of the «SEO» tab (F09-7, `product.md` §9, `tech.md` §8): the
 * editor's items and the «Write FAQ» run (admin only).
 */

/** Section title, as the core names it. */
export const FAQ_SECTION_TITLE = SEO_TARGET_LABELS.main_faq;
const FAQ_SECTION = `"${FAQ_SECTION_TITLE}"`;

/**
 * Items per version: a hand copy of `FAQ_ITEMS_MAX` in `books/src/shared/constants/faq.ts` (the
 * server does not send it). A 13th manual item answers 409.
 */
export const FAQ_ITEMS_MAX = 12;

/**
 * The 400 of a new order whose ids are not the current set (a run wrote or replaced items
 * meanwhile): a hand copy of the message in `books/src/modules/book-faq/book-faq.service.ts`
 * (`reorder`; the refusal carries no code of its own).
 */
const FAQ_ORDER_STALE_MESSAGE = 'ids must list every FAQ item of the version exactly once';

export const FAQ_STATUS_LABELS: Record<FaqItemStatus, string> = {
  draft: 'draft — not on the site',
  read: 'read — on the site',
};

export const FAQ_ORIGIN_LABELS: Record<BookFaqItem['origin'], string> = {
  llm: 'model',
  editor: 'editor',
};

/** `SEO_FAQ_NO_KEYWORDS` (`faq-write.constants.ts`): the `main_faq` section of the core is empty. */
export const SEO_FAQ_NO_KEYWORDS_TEXT = `The ${FAQ_SECTION} section is empty: add keywords to it or build the SEO core.`;

/** `SEO_FAQ_NO_SOURCE` (decision `F09 | F09-7a` Q7): answers rest on the summary or the analysis. */
export const SEO_FAQ_NO_SOURCE_TEXT =
  'The version has neither a summary nor an analysis: answers rest only on them, write one first.';

/**
 * `SEO_FAQ_RUN_BUILDING` (`books/src/shared/constants/faq.ts`, decision `F09 | F09-7b` круг 3): an edit or
 * a «Mark as read» of a model draft while «Write FAQ» runs — its last step replaces such items.
 */
export const SEO_FAQ_RUN_BUILDING_TEXT =
  'Write FAQ is running: its last step replaces the model draft items, so this change was not saved. Try again after the run ends; a paused run ends with Continue or Discard.';

/** Refusal of the estimate or the start: the two own codes in words, the rest — shared. */
export const faqRefusalText = (error: unknown): string => {
  const code = refusalCode(error);
  if (code === 'SEO_FAQ_NO_KEYWORDS') return SEO_FAQ_NO_KEYWORDS_TEXT;
  if (code === 'SEO_FAQ_NO_SOURCE') return SEO_FAQ_NO_SOURCE_TEXT;
  return refusalText(error);
};

/** Own failures of the FAQ run over the shared ones of the runs. */
const FAQ_FAILURES: Readonly<Record<string, string>> = {
  ...DRAFT_FAILURES,
  SEO_FAQ_INVALID_RESPONSE: 'the model answered out of form twice',
  SEO_FAQ_STEP_UNKNOWN: 'the stored run data is broken',
  // Страховка бэкенда от гонки оценки и старта: раздел или опора опустели после старта.
  SEO_FAQ_NO_KEYWORDS: `the ${FAQ_SECTION} section became empty after the start`,
  SEO_FAQ_NO_SOURCE: 'the summary and the analysis of the version are gone',
  ...STEP_FAILURES,
};

/** Why an item of the model was not written (`FaqDropReason`, `faq-write.data.ts`). */
export const FAQ_DROP_REASON_TEXTS: Record<FaqDropReason, string> = {
  NO_SUPPORT: 'no support in the summary or the analysis',
  CHAPTER_OUTSIDE: 'the chapter it rests on is not in the summary',
  BLOCK_UNKNOWN: 'the analysis block it rests on does not exist',
  QUOTE_NOT_VERBATIM: 'the quote is not in the text word for word',
  FACT_UNSUPPORTED: 'a fact outside the text and outside checked sources',
  NO_KEYWORDS: `covers no query of ${FAQ_SECTION}`,
  EMPTY: 'empty question or answer',
  TOO_LONG: 'question or answer too long',
  TOO_MANY_SENTENCES: 'answer longer than four sentences',
  WRONG_LANGUAGE: 'not in the language of the version',
  DUPLICATE: 'the same question is already there',
  REVIEW_DOUBT: 'the reviewer model doubted it',
  LIMIT_FULL: `no room: the version already has ${FAQ_ITEMS_MAX} items`,
};

/** A dropped item in one line; a reason the front does not know yet — as is. */
export const faqDropText = (drop: FaqWriteDrop): string =>
  `${drop.question} — ${(FAQ_DROP_REASON_TEXTS as Partial<Record<string, string>>)[drop.reason] ?? drop.reason}`;

export const FAQ_STEP_LABELS: Record<FaqWriteStepName, string> = {
  write: `Questions and answers (${FAQ_SECTION_TITLE})`,
  review: 'Review',
  save: 'Save as draft',
};

/** Notes of a step (`faq-write.data.ts`): nothing passed or no room left. */
const STEP_NOTES: Readonly<Record<string, string>> = {
  none_passed: 'no item passed the checks',
  limit_full: `no room: the version already has ${FAQ_ITEMS_MAX} items`,
};

const noteText = (note: string | null, fallback: string): string =>
  note === null ? fallback : (STEP_NOTES[note] ?? FAQ_FAILURES[note] ?? note);

/** A step of the run; `paused` — the waiting step points to «Continue». */
export const faqStepText = (step: FaqWriteStep, paused = false): string => {
  const label = FAQ_STEP_LABELS[step.name] ?? step.name;
  if (step.status === 'pending') return pendingStepText(label, paused);
  if (step.status === 'skipped')
    return `${label}: skipped — ${noteText(step.note, 'nothing to check')}`;
  if (step.status === 'failed') {
    return `${label}: failed — ${noteText(step.note, 'the model answered out of form twice')}`;
  }
  return step.note === null ? `${label}: done` : `${label}: done — ${noteText(step.note, '')}`;
};

export const faqEstimateText = (estimate: FaqWriteEstimate): string =>
  `Queries for the model: ${estimate.keywords} from ${FAQ_SECTION}; support: ${estimate.summaryChapters} summary ${estimate.summaryChapters === 1 ? 'chapter' : 'chapters'}, ` +
  `${estimate.analysisBlocks} analysis ${estimate.analysisBlocks === 1 ? 'block' : 'blocks'}; ` +
  `${estimate.calls} model ${estimate.calls === 1 ? 'call' : 'calls'}, up to ${formatMoney(estimate.stageUsd)}. ` +
  'Items are written as draft: they go to the site only after Mark as read. Draft items of the previous run are replaced; read and manual items stay.';

/** The run in one line: the step it is on (with a pause), the result, the failure. */
export const faqResultText = (run: FaqWrite): string => {
  if (run.status === 'ready') {
    const written = run.written ?? 0;
    const dropped = run.dropped.length > 0 ? `, ${run.dropped.length} dropped` : '';
    return `Written ${written} draft ${written === 1 ? 'item' : 'items'}${dropped}, spent ${formatMoney(run.costUsd)}.`;
  }
  if (run.status === 'failed') {
    return `The FAQ run failed: ${failureReason(run.failedReason, FAQ_FAILURES)}. Spent ${formatMoney(run.costUsd)}.`;
  }
  return buildingRunText(run, 'Writing', FAQ_STEP_LABELS);
};

/** The cancel dialog: the run writes items only at its last step. */
export const faqDiscardText = (run: FaqWrite): string =>
  run.steps.some((s) => s.name === 'save' && s.status === 'done')
    ? 'The FAQ run stops. The draft items it has already written stay in the list. The money spent is not returned.'
    : 'The FAQ run stops. The list keeps its current items: a run writes them only at its last step. The money spent is not returned.';

/**
 * Refusal of an edit of an item: the 409 of a full list and the 400 of a stale order in words, the
 * rest — the server text.
 */
export const faqItemErrorText = (error: unknown): string => {
  if (refusalCode(error) === 'SEO_FAQ_RUN_BUILDING') return SEO_FAQ_RUN_BUILDING_TEXT;
  if (error instanceof ApiError && error.statusCode === 409) {
    return `The version already has ${FAQ_ITEMS_MAX} FAQ items: delete one first.`;
  }
  if (
    error instanceof ApiError &&
    error.statusCode === 400 &&
    error.message === FAQ_ORDER_STALE_MESSAGE
  ) {
    return 'The list changed, reload and try again.';
  }
  return errorText(error, 'Request failed');
};

/** Ids in the order after moving the item at `index` one place up (`-1`) or down (`1`). */
export const movedFaqIds = (
  items: readonly Pick<BookFaqItem, 'id'>[],
  index: number,
  by: -1 | 1
) => {
  const ids = items.map((i) => i.id);
  const to = index + by;
  if (index < 0 || index >= ids.length || to < 0 || to >= ids.length) return ids;
  [ids[index], ids[to]] = [ids[to], ids[index]];
  return ids;
};

export const EMPTY_FAQ_DRAFT: FaqDraft = {
  question: '',
  answer: '',
  isSpoiler: false,
  keywordIds: [],
};

/** A draft is sent only with a question and an answer: the same `trim()` as the request bodies below. */
export const filledFaqDraft = (value: FaqDraft): boolean =>
  value.question.trim() !== '' && value.answer.trim() !== '';

/**
 * `main_faq` keywords the editor may send: the current list of the section (`null` — the core is not
 * loaded, nothing is known) — plus, at an edit, the ids the item already has. A ticked keyword that
 * left the section after a re-read of the core would answer 400 (`checkKeywords`,
 * `books/src/modules/book-faq/book-faq.service.ts`); an id the item already has is dropped there
 * quietly.
 */
const allowedKeywordIds = (
  keywordIds: readonly string[],
  keywords: readonly { id: string }[] | null,
  kept: readonly string[] = []
): string[] => {
  const allowed = new Set([...(keywords ?? []).map((k) => k.id), ...kept]);
  return keywordIds.filter((id) => allowed.has(id));
};

/**
 * A new item from the add form: trimmed texts and the chosen `main_faq` keywords still in the
 * section.
 */
export const faqCreateRequest = (
  value: FaqDraft,
  keywords: readonly { id: string }[] | null
): CreateBookFaqItemRequest => ({
  question: value.question.trim(),
  answer: value.answer.trim(),
  isSpoiler: value.isSpoiler,
  keywordIds: allowedKeywordIds(value.keywordIds, keywords),
});

const sameIds = (a: readonly string[], b: readonly string[]): boolean => {
  const set = new Set(a);
  return set.size === new Set(b).size && b.every((id) => set.has(id));
};

/**
 * The edit of an item. `keywordIds` goes only when the editor changed the choice: an untouched
 * choice keeps on the server what is there — the keywords a run gave the item, ids that left the
 * section meanwhile (decision `F09 | F09-7b` В3).
 */
export const faqUpdateRequest = (
  value: FaqDraft,
  initialKeywordIds: readonly string[],
  keywords: readonly { id: string }[] | null
): UpdateBookFaqItemRequest => {
  // Новый ключ, ушедший из раздела после перечитывания ядра, не уходит: иначе 400 на всю правку.
  const keywordIds = allowedKeywordIds(value.keywordIds, keywords, initialKeywordIds);
  return {
    question: value.question.trim(),
    answer: value.answer.trim(),
    isSpoiler: value.isSpoiler,
    ...(sameIds(keywordIds, initialKeywordIds) ? {} : { keywordIds }),
  };
};

/**
 * A run whose `save` step is still ahead replaces the model draft items (`origin: 'llm'`,
 * `status: 'draft'`; `LLM_DRAFT` in `books/src/modules/book-faq/book-faq.write.ts`): the server
 * refuses their edit and «Mark as read» (409 `SEO_FAQ_RUN_BUILDING`). Shown on such an item, also
 * under an edit form already open — the text typed there will not be saved.
 */
export const FAQ_DRAFT_LOCKED_TEXT =
  'Write FAQ is running: its last step replaces this model draft, so an edit or Mark as read now would not be saved.';

/** The run will still replace the model drafts: it is building and its `save` step has not written yet. */
export const faqRunReplacesDrafts = (
  run: Pick<FaqWrite, 'status' | 'written'> | null | undefined
) => run?.status === 'building' && run.written === null;

/** An item the run on the way replaces: a model draft (the same pair as `LLM_DRAFT` on the server). */
export const isReplacedByRun = (item: Pick<BookFaqItem, 'origin' | 'status'>) =>
  item.origin === 'llm' && item.status === 'draft';

/** The delete dialog: a `read` item leaves the book page, a draft only the list. */
export const faqDeleteText = (item: Pick<BookFaqItem, 'question' | 'status'>): string =>
  item.status === 'read'
    ? `«${item.question}» is shown on the book page: once deleted, it disappears from the site.`
    : `«${item.question}» is a draft and is not on the site: it is removed from the list.`;

/** Phrases of the keywords an item covers; an id no longer in the section is left out. */
export const faqKeywordPhrases = (
  keywordIds: readonly string[],
  keywords: readonly { id: string; phrase: string }[]
): string[] => {
  const phrases = new Map(keywords.map((k) => [k.id, k.phrase]));
  return keywordIds.flatMap((id) => {
    const phrase = phrases.get(id);
    return phrase === undefined ? [] : [phrase];
  });
};
