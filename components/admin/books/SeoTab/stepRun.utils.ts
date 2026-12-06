import { operationPauseText } from '@/components/admin/translation-run/translationRun.utils';
import type { LlmOperation } from '@/types/api-schema';

/**
 * Texts shared by the step runs of the «SEO» tab that write by named steps (the meta run F09-6,
 * the FAQ run F09-7): a waiting step and the line of a run still being built.
 */

/** A waiting step; `paused` — the run is paused and the step points to «Continue». */
export const pendingStepText = (label: string, paused: boolean): string =>
  paused ? `${label}: waiting — the run is paused, Continue resumes it` : `${label}: waiting`;

interface BuildingRun {
  steps: readonly { name: string; status: string }[];
  operation: Pick<LlmOperation, 'status' | 'pauseReason'>;
}

/**
 * A building run in one line: `<verb>: step i of n — <label>` (or `<verb>: finishing` once no step
 * waits), with the pause reason when the operation is paused.
 */
export const buildingRunText = (
  run: BuildingRun,
  verb: string,
  labels: Readonly<Partial<Record<string, string>>>
): string => {
  const index = run.steps.findIndex((s) => s.status === 'pending');
  const paused =
    run.operation.status === 'paused'
      ? ` — paused: ${operationPauseText(run.operation.pauseReason)}`
      : '';
  if (index === -1) return `${verb}: finishing${paused}.`;
  const step = run.steps[index];
  return `${verb}: step ${index + 1} of ${run.steps.length} — ${labels[step.name] ?? step.name}${paused}.`;
};
