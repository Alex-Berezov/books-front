import {
  DRAFT_FAILURES,
  failureReason,
  refusalCode,
  refusalText,
  refusalTextOfCode,
  STEP_FAILURES,
} from '@/components/admin/books/ContentDraft/contentDraft.utils';
import { formatMoney } from '@/components/admin/llm-settings/LlmSettings/llmSettings.utils';
import { operationPauseText } from '@/components/admin/translation-run/translationRun.utils';
import type { OlderServer } from './seoCore.utils';
import type {
  SeoCoreWrite,
  SeoCoreWriteEstimate,
  SeoCoreWriteStep,
  SeoCoreWriteStepName,
  SeoProviders,
} from '@/types/api-schema';

/**
 * Texts of the «Build SEO core» run (F09-3, `product.md` §3, §5): the estimate before the start,
 * the steps while it is built, the result after.
 */

export const SEO_BUILD_STEP_LABELS: Record<SeoCoreWriteStepName, string> = {
  seed: 'Template seed',
  // Модель, затем GSC и подсказки DataForSEO, если они включены (F09-4, ревью круг 6).
  expand: 'Expansion (model, GSC, DataForSEO)',
  clean: 'Cleaning',
  volume: 'Frequency',
  classify: 'Classification',
  write: 'Write',
};

/** What the count of a done step counts. */
const STEP_UNITS: Record<SeoCoreWriteStepName, string> = {
  seed: 'template queries',
  expand: 'queries found',
  clean: 'queries sent to the classification',
  volume: 'queries measured by DataForSEO',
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
  ...STEP_FAILURES,
};

/** Start refusals of the build over the shared ones (`REFUSALS` of the content drafts). */
const SEO_BUILD_REFUSALS: Readonly<Record<string, string>> = {
  LLM_STAGE_DISABLED: 'A stage of the SEO core is switched off on the LLM settings screen.',
  LLM_TASK_PAIR_BUSY: 'Another task of this version keeps the queue busy: start the build later.',
};

/**
 * A refused start of the build before the sections of a translation (`F09-8`): the autostart stores
 * the start refusal as `failedReason`, the same codes the Start button answers with.
 */
const startRefusalText = (
  run: Pick<SeoCoreWrite, 'failedReason' | 'steps'>
): string | undefined => {
  const reason = run.failedReason;
  if (reason === null) return undefined;
  // A start that kept failing without a code of its own: no step was made.
  if (reason === 'STEP_ERROR' || reason.startsWith('HTTP_')) {
    return run.steps.every((s) => s.status === 'pending')
      ? 'An error stopped it before the first step (see the server log).'
      : undefined;
  }
  if (SEO_BUILD_FAILURES[reason]) return undefined;
  return SEO_BUILD_REFUSALS[reason] ?? refusalTextOfCode(reason);
};

/** A refusal of the Start button: the own table first, then the shared one. */
export const seoBuildRefusalText = (error: unknown): string =>
  SEO_BUILD_REFUSALS[refusalCode(error) ?? ''] ?? refusalText(error);

/**
 * DataForSEO ceiling of one build (U6): a hand copy of `SEO_PROVIDER_CEILING_USD` in
 * `books/src/modules/seo-core/providers/dataforseo.client.ts` — the server does not send it.
 */
const SEO_PROVIDER_CEILING_TEXT = '$0.30';

/** A hand copy of `SEO_VOLUME_RECHECK_MS` in `books/src/modules/seo-core/seo-core.limits.ts`. */
const SEO_VOLUME_RECENT_TEXT = 'measured less than 90 days ago';

/**
 * Notes of a step (`F09-4`), hand copies of the backend codes (`seo-core-write.constants.ts`,
 * `provider-http.ts`): why a provider part was skipped or measured partly (a done step) or why
 * the run stopped (a waiting step; the server clears it once the step is done). A step may carry
 * several notes, comma-separated; `volume_region_failed:<country>` names the region without data.
 */
const SEO_STEP_NOTES: Readonly<Record<string, string>> = {
  suggestions_ceiling: `DataForSEO suggestions skipped: the ${SEO_PROVIDER_CEILING_TEXT} ceiling is kept for the volume`,
  volume_partial: `the rest did not fit the ${SEO_PROVIDER_CEILING_TEXT} ceiling and keeps its previous volume or the estimate of the model`,
  volume_none_fit: `no query fit the ${SEO_PROVIDER_CEILING_TEXT} ceiling, nothing was asked; the queries keep their previous volume or the estimate of the model`,
  volume_recent: `DataForSEO was not asked: ${SEO_VOLUME_RECENT_TEXT}; the queries keep their previous volume or the estimate of the model`,
  volume_no_region: 'DataForSEO has no region for this language',
  volume_region_failed: 'DataForSEO has no data for',
  volume_provider_failed:
    'DataForSEO refused the rest (see the server log); the measured part is kept',
};

/**
 * A provider refusal: which provider (the volume step asks only DataForSEO, the expansion GSC
 * and DataForSEO) and a hint that is not only about keys — limits and availability fail the same
 * way. «Continue» is offered only while the run is paused on it (the button is shown then).
 */
const providerFailedText = (
  step: SeoCoreWriteStepName,
  paused: boolean,
  provider: string | undefined
): string => {
  // The server names the provider (`SEO_PROVIDER_FAILED:<GSC|DataForSEO>`, review round 5); an older
  // server sends the bare code.
  const who = provider ?? (step === 'volume' ? 'DataForSEO' : 'GSC or DataForSEO');
  const refused = `${who} refused (keys, limits or availability — see the server log)`;
  return paused ? `${refused}, Continue repeats the step` : refused;
};

const noteText = (note: string, step: SeoCoreWriteStepName, paused: boolean): string => {
  const [code, place] = note.split(':');
  if (code === 'SEO_PROVIDER_FAILED') return providerFailedText(step, paused, place || undefined);
  const text = SEO_STEP_NOTES[code];
  if (!text) return note;
  if (code !== 'volume_region_failed') return text;
  return `${text} ${place || 'one region'}, the volume comes from the other region`;
};

/**
 * Money of a field the server may not send yet (`F09-4` fields while the backend is older than the
 * front, L-011): an absent sum reads as no spend, not as a crash of the tab.
 */
const isZero = (money: string | undefined): boolean => money === undefined || Number(money) === 0;

/**
 * Estimate in the start dialog: what the model gets and the upper cost of the LLM and of DataForSEO
 * (`F09-4`); without a DataForSEO key or a DataForSEO region for the language of the version (ru,
 * `F09-9`) the model estimates the frequency group. `volumeProvider` is `providers.volume` of the core
 * for the language of the version: `dataforseo` with $0 means a measure younger than 90 days (`F09-8`).
 */
export const seoBuildEstimateText = (
  estimate: OlderServer<SeoCoreWriteEstimate, 'providerUsd'>,
  volumeProvider?: SeoProviders['volume']
): string => {
  const { providerUsd } = estimate;
  const measured = providerUsd !== undefined && !isZero(providerUsd);
  const free =
    volumeProvider === 'dataforseo'
      ? `$0 — ${SEO_VOLUME_RECENT_TEXT}`
      : '$0 — no key or no DataForSEO region for this language, the model estimates the frequency group';
  const provider = measured
    ? `DataForSEO: up to ${formatMoney(providerUsd)}, never above ${SEO_PROVIDER_CEILING_TEXT}`
    : `DataForSEO: ${free}`;
  return (
    `Up to ${estimate.queries} queries in ${estimate.batches} classification ${
      estimate.batches === 1 ? 'call' : 'calls'
    }, up to ${formatMoney(estimate.stageUsd)} (LLM; ${provider}). ` +
    `Unpinned keywords are placed again; pinned ones keep their section${
      measured ? ' and get the volume' : ''
    }.`
  );
};

/** Spent by the run: the LLM and, when it was paid, DataForSEO. */
const spentText = (run: OlderServer<SeoCoreWrite, 'providerCostUsd'>): string => {
  const { providerCostUsd } = run;
  return providerCostUsd === undefined || isZero(providerCostUsd)
    ? formatMoney(run.costUsd)
    : `${formatMoney(run.costUsd)} (LLM) + ${formatMoney(providerCostUsd)} (DataForSEO)`;
};

/** The step a building run is on: its place, name and the classification batches. */
export const seoBuildProgressText = (run: OlderServer<SeoCoreWrite, 'providerCostUsd'>): string => {
  const index = run.steps.findIndex((s) => s.status === 'pending');
  if (index === -1) return 'Building: finishing';
  const step = run.steps[index];
  const batches =
    step.name === 'classify' && run.batches > 0
      ? `, batch ${Math.min(run.batchesDone + 1, run.batches)} of ${run.batches}`
      : '';
  // Пауза с причиной, как у соседних ходов (`operationStatusText`; хвост F09-3).
  const paused =
    run.operation.status === 'paused'
      ? ` — paused: ${operationPauseText(run.operation.pauseReason)}`
      : '';
  return `Building: step ${index + 1} of ${run.steps.length} — ${SEO_BUILD_STEP_LABELS[step.name]}${batches}${paused}.`;
};

/**
 * A step in the list of the run: its result in words, with what is counted. `paused` — the run is
 * building and its operation is paused: only then a refusal note points to «Continue».
 */
export const seoBuildStepText = (step: SeoCoreWriteStep, paused = true): string => {
  const label = SEO_BUILD_STEP_LABELS[step.name];
  const note = step.note
    ? ` — ${step.note
        .split(',')
        // Отказ позднего куска (W2) — причина неполного замера: про потолок тогда не пишем.
        .filter((n) => !(n === 'volume_partial' && step.note?.includes('volume_provider_failed')))
        .map((n) => noteText(n, step.name, paused))
        .join('; ')}`
    : '';
  if (step.status === 'pending') return `${label}: waiting${note}`;
  // Пропуск с пометкой — у языка нет региона DataForSEO (ru, `F09 | F09-9` 12.12.2026), а не нет ключа.
  if (step.status === 'skipped') {
    return note
      ? `${label}: estimate by the model${note}`
      : `${label}: estimate by the model (no DataForSEO key)`;
  }
  return step.count === null
    ? `${label}: done${note}`
    : `${label}: ${step.count} ${STEP_UNITS[step.name]}${note}`;
};

export const seoBuildResultText = (run: OlderServer<SeoCoreWrite, 'providerCostUsd'>): string => {
  if (run.status === 'ready') {
    // Числа нет (битые данные хода) — не «0», а итог без количества (ревью круг 2).
    const written = run.steps.find((s) => s.name === 'write')?.count;
    return written == null
      ? `Built, spent ${spentText(run)}.`
      : `Built: ${written} queries written or placed again, spent ${spentText(run)}.`;
  }
  if (run.status === 'failed') {
    const refusal = startRefusalText(run);
    if (refusal) return `The build did not start. ${refusal}`;
    return `The build failed: ${failureReason(run.failedReason, SEO_BUILD_FAILURES)}. Spent ${spentText(run)}.`;
  }
  return seoBuildProgressText(run);
};
