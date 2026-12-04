import {
  DRAFT_FAILURES,
  failureReason,
  refusalCode,
  refusalText,
  STEP_FAILURES,
} from '@/components/admin/books/ContentDraft/contentDraft.utils';
import { formatMoney } from '@/components/admin/llm-settings/LlmSettings/llmSettings.utils';
import { operationPauseText } from '@/components/admin/translation-run/translationRun.utils';
import type {
  SeoMetaProposal,
  SeoMetaWrite,
  SeoMetaWriteEstimate,
  SeoMetaWriteStep,
  SeoMetaWriteStepName,
} from '@/types/api-schema';
import { SEO_TARGET_LABELS } from './seoCore.utils';

/**
 * Texts of the «Generate meta from core» run (F09-6, `tech.md` §7): the estimate before the start,
 * the steps, the proposal. The run writes nothing to the version: the editor takes the proposal
 * into the version form and saves it (decision `F09 | F09-6` Q2).
 */

/** Sections of the core named as their titles on the tab (`SEO_TARGET_LABELS`), not as codes. */
const META_SECTION = `"${SEO_TARGET_LABELS.main_meta}"`;
const DESCRIPTION_SECTION = `"${SEO_TARGET_LABELS.main_description}"`;

export const SEO_META_STEP_LABELS: Record<SeoMetaWriteStepName, string> = {
  meta: `Meta title and description (${SEO_TARGET_LABELS.main_meta})`,
  description: `Version description (${SEO_TARGET_LABELS.main_description})`,
};

/** `SEO_META_NO_KEYWORDS_NOTE` of the backend (`seo-meta-write.data.ts`): the section is empty. */
const NO_KEYWORDS_NOTE = 'no_keywords';
const NO_KEYWORDS_TEXT = 'no keywords in the section';
/**
 * `SEO_META_NO_SOURCE_NOTE` (`seo-meta-write.data.ts`, decision `F09 | F09-6` Q13): the version has
 * neither a description nor a summary — the description step is skipped, the model is not called.
 */
const NO_SOURCE_NOTE = 'no_source';
const NO_SOURCE_TEXT = 'the version has no description and no summary to write from';

/** Why a step was skipped, in words; an unknown note as is. */
const skippedNoteText = (note: string | null): string => {
  if (note === NO_KEYWORDS_NOTE) return NO_KEYWORDS_TEXT;
  if (note === NO_SOURCE_NOTE) return NO_SOURCE_TEXT;
  return note ?? 'no reason';
};

/** `SEO_META_NO_KEYWORDS` (`seo-meta-write.constants.ts`): both sections of the core are empty. */
export const SEO_META_NO_KEYWORDS_TEXT = `The ${META_SECTION} and ${DESCRIPTION_SECTION} sections are empty: add keywords to them or build the SEO core.`;

/**
 * `SEO_META_NOTHING_TO_WRITE` (`seo-meta-write.constants.ts`, decision `F09 | F09-6` Q16): the meta
 * section is empty and the description has nothing to be written from.
 */
export const SEO_META_NOTHING_TO_WRITE_TEXT = `The ${META_SECTION} section is empty and the version has no description or summary to write the description from: add keywords to ${META_SECTION} or write the description or the summary first.`;

/** Own failures of the meta run over the shared ones of the runs. */
const SEO_META_FAILURES: Readonly<Record<string, string>> = {
  ...DRAFT_FAILURES,
  SEO_META_INVALID_RESPONSE: 'the model answered out of form or over the length limits',
  SEO_META_STEP_UNKNOWN: 'the stored run data is broken',
  // Оба шага пропущены (ключи ушли из разделов после старта или описанию не на что опереться):
  // предлагать нечего, но это не ошибка модели (`seo-meta-write.handler.ts`).
  SEO_META_NO_KEYWORDS:
    'both steps were skipped — the sections have no keywords left or the version has nothing to write the description from',
  ...STEP_FAILURES,
};

/** Refusal of the estimate or the start: the empty core is named in words, the rest — shared. */
export const seoMetaRefusalText = (error: unknown): string => {
  const code = refusalCode(error);
  if (code === 'SEO_META_NO_KEYWORDS') return SEO_META_NO_KEYWORDS_TEXT;
  if (code === 'SEO_META_NOTHING_TO_WRITE') return SEO_META_NOTHING_TO_WRITE_TEXT;
  return refusalText(error);
};

export const seoMetaEstimateText = (estimate: SeoMetaWriteEstimate): string =>
  // Ключи, которые уйдут модели (до 5 главных и 20 прочих на раздел), а не все строки раздела.
  `Keywords for the model: ${estimate.metaKeywords} from ${META_SECTION}, ${estimate.descriptionKeywords} from ${DESCRIPTION_SECTION}; ` +
  `${estimate.calls} model ${estimate.calls === 1 ? 'call' : 'calls'}, up to ${formatMoney(estimate.stageUsd)}. ` +
  'Nothing is written to the version: you take the proposal into the form and save it there.';

/**
 * A step that failed (decision `F09 | F09-6` Q12): the model answered out of form twice, the run went
 * on with the other step; its field of the proposal stays empty.
 */
const STEP_FAILED_TEXT = 'failed — the model answered out of form or over the length limits';

/** Why a step failed: `SEO_META_INVALID_RESPONSE` in words, another code as is. */
const failedNoteText = (note: string | null): string =>
  note === null || note === 'SEO_META_INVALID_RESPONSE' ? STEP_FAILED_TEXT : `failed — ${note}`;

/**
 * A step of the run: an empty section is skipped and named so, a failed step says why. `paused` —
 * the run is building and its operation is paused: the waiting step points to «Continue».
 */
export const seoMetaStepText = (step: SeoMetaWriteStep, paused = false): string => {
  const label = SEO_META_STEP_LABELS[step.name] ?? step.name;
  if (step.status === 'pending') {
    return paused
      ? `${label}: waiting — the run is paused, Continue resumes it`
      : `${label}: waiting`;
  }
  if (step.status === 'skipped') {
    return `${label}: skipped — ${skippedNoteText(step.note)}`;
  }
  if (step.status === 'failed') return `${label}: ${failedNoteText(step.note)}`;
  return `${label}: done`;
};

/** The run in one line: the step it is on (with a pause), the result, the failure. */
export const seoMetaResultText = (run: SeoMetaWrite): string => {
  if (run.status === 'ready') {
    // Q12: ход готов и с упавшим шагом — предложение частичное, это сказано прямо.
    return run.steps.some((s) => s.status === 'failed')
      ? `Generated partly (a step failed), spent ${formatMoney(run.costUsd)}.`
      : `Generated, spent ${formatMoney(run.costUsd)}.`;
  }
  if (run.status === 'failed') {
    return `The meta run failed: ${failureReason(run.failedReason, SEO_META_FAILURES)}. Spent ${formatMoney(run.costUsd)}.`;
  }
  const index = run.steps.findIndex((s) => s.status === 'pending');
  const paused =
    run.operation.status === 'paused'
      ? ` — paused: ${operationPauseText(run.operation.pauseReason)}`
      : '';
  if (index === -1) return `Generating: finishing${paused}.`;
  const step = run.steps[index];
  return `Generating: step ${index + 1} of ${run.steps.length} — ${SEO_META_STEP_LABELS[step.name] ?? step.name}${paused}.`;
};

/** Why a field of the proposal is empty: its step skipped (empty section), failed or not done. */
export const seoMetaMissingText = (run: SeoMetaWrite, step: SeoMetaWriteStepName): string => {
  const s = run.steps.find((x) => x.name === step);
  if (s?.status === 'skipped') {
    return s.note === NO_KEYWORDS_NOTE || s.note === NO_SOURCE_NOTE
      ? skippedNoteText(s.note)
      : 'skipped';
  }
  if (s?.status === 'failed') return 'the step failed, nothing to take';
  return 'not generated';
};

/** A proposal has something to take into the form. */
export const hasSeoMetaProposal = (proposal: SeoMetaProposal): boolean =>
  proposal.metaTitle !== null || proposal.metaDescription !== null || proposal.description !== null;

/**
 * The saved part of the proposal is shown once the run is over — ready or failed (decision
 * `F09 | F09-6` Q12): a failed run may still hold the part of a step that was done.
 */
export const showsSeoMetaProposal = (run: SeoMetaWrite): boolean =>
  run.status === 'ready' || (run.status === 'failed' && hasSeoMetaProposal(run.proposal));

/**
 * The hint at «Use in form»: what the form gets. The version description is replaced as a whole;
 * a field the proposal has no text for keeps its value; OG and Twitter fields are never touched
 * (decision `F09 | F09-6` Q2). The proposal is not checked against the text of the book (Q15).
 */
export const seoMetaUseHint = (proposal: SeoMetaProposal): string =>
  'Opens Overview with these values in the form; nothing is saved until you press Update Version.' +
  ' OG and Twitter fields keep their values.' +
  ' Check the facts: the proposal is not checked against the text of the book.' +
  (proposal.description !== null
    ? ' The version description in the form is replaced with the proposed one.'
    : '') +
  (proposal.metaTitle === null || proposal.metaDescription === null || proposal.description === null
    ? ' Fields without a proposed text keep their values.'
    : '');

/** The cancel dialog: the run writes nothing; parts already generated go with the run. */
export const seoMetaDiscardText = (run: SeoMetaWrite): string =>
  run.steps.some((s) => s.status === 'done')
    ? 'The meta run stops. Nothing was written to the version; the parts already generated are dropped with the run. The money spent is not returned.'
    : 'The meta run stops. Nothing was written to the version. The money spent is not returned.';
