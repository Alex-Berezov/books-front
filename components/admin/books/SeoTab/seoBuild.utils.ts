import {
  DRAFT_FAILURES,
  failureReason,
} from '@/components/admin/books/ContentDraft/contentDraft.utils';
import { formatMoney } from '@/components/admin/llm-settings/LlmSettings/llmSettings.utils';
import type {
  SeoCoreWrite,
  SeoCoreWriteEstimate,
  SeoCoreWriteStep,
  SeoCoreWriteStepName,
} from '@/types/api-schema';

/**
 * Texts of the «Build SEO core» run (F09-3, `product.md` §3, §5): the estimate before the start,
 * the steps while it is built, the result after.
 */

export const SEO_BUILD_STEP_LABELS: Record<SeoCoreWriteStepName, string> = {
  seed: 'Template seed',
  expand: 'Expansion by the model',
  clean: 'Cleaning',
  volume: 'Frequency',
  classify: 'Classification',
  write: 'Write',
};

/** What the count of a done step counts. */
const STEP_UNITS: Record<SeoCoreWriteStepName, string> = {
  seed: 'template queries',
  expand: 'queries of the model',
  clean: 'queries sent to the classification',
  volume: '',
  classify: 'queries classified',
  write: 'queries written',
};

/**
 * Own refusals of the SEO core run over the shared ones of the dossier runs (`DRAFT_FAILURES`,
 * `failureReason`): one table of the shared codes, the run adds only its own.
 */
const SEO_BUILD_FAILURES: Readonly<Record<string, string>> = {
  ...DRAFT_FAILURES,
  SEO_WRITE_INVALID_RESPONSE: 'the model answered out of form twice',
  SEO_WRITE_STEP_UNKNOWN: 'the stored run data is broken',
  STEP_ERROR: 'a step failed',
};

/** Estimate in the start dialog: what the model gets and the upper cost; no DataForSEO key yet. */
export const seoBuildEstimateText = (estimate: SeoCoreWriteEstimate): string =>
  `Up to ${estimate.queries} queries in ${estimate.batches} classification ${
    estimate.batches === 1 ? 'call' : 'calls'
  }, up to ${formatMoney(estimate.stageUsd)} (LLM; DataForSEO: $0 — no key, the model estimates the frequency group). ` +
  'Unpinned keywords are placed again; pinned ones keep their section.';

/** The step a building run is on: its place, name and the classification batches. */
export const seoBuildProgressText = (run: SeoCoreWrite): string => {
  const index = run.steps.findIndex((s) => s.status === 'pending');
  if (index === -1) return 'Building: finishing';
  const step = run.steps[index];
  const batches =
    step.name === 'classify' && run.batches > 0
      ? `, batch ${Math.min(run.batchesDone + 1, run.batches)} of ${run.batches}`
      : '';
  const paused = run.operation.status === 'paused' ? ' — paused' : '';
  return `Building: step ${index + 1} of ${run.steps.length} — ${SEO_BUILD_STEP_LABELS[step.name]}${batches}${paused}.`;
};

/** A step in the list of the run: its result in words, with what is counted. */
export const seoBuildStepText = (step: SeoCoreWriteStep): string => {
  const label = SEO_BUILD_STEP_LABELS[step.name];
  if (step.status === 'pending') return `${label}: waiting`;
  if (step.status === 'skipped') return `${label}: estimate by the model (no DataForSEO key)`;
  return step.count === null
    ? `${label}: done`
    : `${label}: ${step.count} ${STEP_UNITS[step.name]}`;
};

export const seoBuildResultText = (run: SeoCoreWrite): string => {
  if (run.status === 'ready') {
    // Числа нет (битые данные хода) — не «0», а итог без количества (ревью круг 2).
    const written = run.steps.find((s) => s.name === 'write')?.count;
    return written == null
      ? `Built, spent ${formatMoney(run.costUsd)}.`
      : `Built: ${written} queries written or placed again, spent ${formatMoney(run.costUsd)}.`;
  }
  if (run.status === 'failed') {
    return `The build failed: ${failureReason(run.failedReason, SEO_BUILD_FAILURES)}. Spent ${formatMoney(run.costUsd)}.`;
  }
  return seoBuildProgressText(run);
};
