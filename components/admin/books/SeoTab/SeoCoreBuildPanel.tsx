'use client';

import { type FC, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateSeoCore, useSeoCoreWriteActions, useSeoCoreWriteEstimate } from '@/api/hooks';
import { StepRunPanel } from '@/components/admin/books/ContentDraft';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { SeoCoreWrite, SeoProviders } from '@/types/api-schema';
import {
  seoBuildEstimateText,
  seoBuildRefusalText,
  seoBuildResultText,
  seoBuildStepText,
} from './seoBuild.utils';

export interface SeoCoreBuildPanelProps {
  versionId: string;
  lang: SupportedLang;
  /** `providers.volume` of the core: why the estimate has no DataForSEO share (F09-8). */
  volumeProvider?: SeoProviders['volume'];
  /** The latest run of the version (`useSeoCoreWrite`); `null` — none, `undefined` — loading. */
  run: SeoCoreWrite | null | undefined;
  /** The run could not be read: the panel names it with a retry instead of a grey button. */
  loadError: unknown;
  onRetry: () => void;
}

/**
 * Шаг записи уже закоммитил ядро, а ход ещё `building` (закрытие хода идёт следом): отмена
 * записанное не откатывает — окно говорит это, а не «ядро останется прежним» (хвост F09-3).
 */
const discardText = (run: SeoCoreWrite): string =>
  run.steps.some((s) => s.name === 'write' && s.status === 'done')
    ? 'The build stops. The keywords it has already written stay in the SEO core. The money spent is not returned.'
    : 'The build stops. The SEO core keeps its current keywords: a run writes them only at its last step. The money spent is not returned.';

/**
 * «Build SEO core» (F09-3, `product.md` §3, §5; decision `F09 | F09-3` Q9) on the shared step-run
 * frame (`StepRunPanel`): the button with the estimate, the steps, a pause with «Continue»,
 * «Discard run», the result with its cost. A run that becomes ready re-reads the core: the run
 * writes it itself, without proposals.
 */
export const SeoCoreBuildPanel: FC<SeoCoreBuildPanelProps> = ({
  versionId,
  lang,
  volumeProvider,
  run,
  loadError,
  onRetry,
}) => {
  const queryClient = useQueryClient();
  const actions = useSeoCoreWriteActions(versionId);
  // Ход стал готовым (или упал после записи) на глазах у редактора — ядро перечитывается.
  const onRunChange = useCallback(
    (changed: SeoCoreWrite) => {
      if (changed.status !== 'building') void invalidateSeoCore(queryClient, versionId);
    },
    [queryClient, versionId]
  );

  return (
    <StepRunPanel
      versionId={versionId}
      lang={lang}
      run={run}
      loadError={loadError}
      onRetry={onRetry}
      actions={actions}
      useEstimate={useSeoCoreWriteEstimate}
      label="Build SEO core"
      testId="seo-build"
      discardLabel="Discard run"
      loadErrorText="Could not load the SEO core run"
      estimateText={(estimate) => seoBuildEstimateText(estimate, volumeProvider)}
      resultText={seoBuildResultText}
      stepText={seoBuildStepText}
      discardText={discardText}
      refusalText={seoBuildRefusalText}
      onRunChange={onRunChange}
    />
  );
};
