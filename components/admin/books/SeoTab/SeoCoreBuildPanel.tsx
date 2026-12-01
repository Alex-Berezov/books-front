'use client';

import { type FC, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateSeoCore, useSeoCoreWriteActions, useSeoCoreWriteEstimate } from '@/api/hooks';
import { refusalText } from '@/components/admin/books/ContentDraft/contentDraft.utils';
import { OperationProgress } from '@/components/admin/books/ContentDraft/OperationProgress';
import { Button } from '@/components/admin/common/Button';
import { ConfirmDialog } from '@/components/admin/shared';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { SeoCoreWrite } from '@/types/api-schema';
import { seoBuildEstimateText, seoBuildResultText, seoBuildStepText } from './seoBuild.utils';
import styles from './SeoTab.module.scss';

export interface SeoCoreBuildPanelProps {
  versionId: string;
  lang: SupportedLang;
  /** The latest run of the version (`useSeoCoreWrite`); `null` — none, `undefined` — loading. */
  run: SeoCoreWrite | null | undefined;
  /** The run could not be read: the panel names it with a retry instead of a grey button. */
  loadError: unknown;
  onRetry: () => void;
}

/**
 * «Build SEO core» (F09-3, `product.md` §3, §5; decision `F09 | F09-3` Q9 — its own narrow panel,
 * the dossier runs' `RunStart`/`WriteRunPanel` stay as they are): the button with the estimate,
 * the steps of the run, a pause with «Continue», «Discard run» with a confirmation like the other
 * runs, the result with its cost. Refusals — the shared table of the runs (`refusalText`). A run
 * that becomes ready re-reads the core: the run writes it itself, without proposals.
 */
export const SeoCoreBuildPanel: FC<SeoCoreBuildPanelProps> = ({
  versionId,
  lang,
  run,
  loadError,
  onRetry,
}) => {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  /**
   * Ход, который просят отменить: окно привязано к нему, а не флагом к любому ходу — ход, ставший
   * готовым при открытом окне, и следующий запущенный ход окно не наследуют (решение `F09 | F09-3 круг 3`).
   */
  const [discardingId, setDiscardingId] = useState<string | null>(null);
  const estimate = useSeoCoreWriteEstimate(versionId, confirming);
  const { start, resume, discard } = useSeoCoreWriteActions(versionId);

  // Ход стал готовым (или упал после записи) на глазах у редактора — ядро перечитывается; сменился
  // ход или его статус — старые отказы старта и отмены больше не про него (ревью F09-3 круг 2).
  const seen = useRef<string | null>(null);
  const { reset: resetStart } = start;
  const { reset: resetDiscard } = discard;
  useEffect(() => {
    if (!run) return;
    const mark = `${run.id}:${run.status}`;
    const before = seen.current;
    seen.current = mark;
    if (before === null || before === mark) return;
    resetStart();
    resetDiscard();
    if (run.status !== 'building') void invalidateSeoCore(queryClient, versionId);
  }, [run, queryClient, versionId, resetStart, resetDiscard]);

  const building = run?.status === 'building';
  const discardOpen = building && run.id === discardingId;
  const confirmDiscard = () => {
    setDiscardingId(null);
    if (discardOpen) discard.mutate(run.id);
  };
  const loading = run === undefined && !loadError;
  const body = estimate.data
    ? seoBuildEstimateText(estimate.data)
    : estimate.isError
      ? refusalText(estimate.error)
      : 'Estimating the cost…';

  return (
    <section className={styles.build} aria-label="Build SEO core" data-testid="seo-build">
      <div className={styles.actions}>
        <Button
          type="button"
          disabled={building || start.isPending || loading}
          onClick={() => setConfirming(true)}
        >
          Build SEO core
        </Button>
        {building && run && (
          <Button
            type="button"
            variant="secondary"
            loading={discard.isPending}
            disabled={discard.isPending}
            onClick={() => setDiscardingId(run.id)}
          >
            Discard run
          </Button>
        )}
      </div>

      {loadError ? (
        <div className={styles.error} role="alert">
          <p>Could not load the SEO core run: {refusalText(loadError)}</p>
          <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : null}
      {start.error ? (
        <p className={styles.error} role="alert">
          {refusalText(start.error)}
        </p>
      ) : null}
      {discard.error ? (
        <p className={styles.error} role="alert">
          {refusalText(discard.error)}
        </p>
      ) : null}

      {run && building && (
        <OperationProgress
          operation={run.operation}
          text={seoBuildResultText(run)}
          lang={lang}
          resume={resume}
          limitLabel="New limit of the run"
          resumeLabel="Continue"
          refusalText={refusalText}
        />
      )}
      {run && !building && (
        <p className={styles.summary} role="status">
          {seoBuildResultText(run)}
        </p>
      )}
      {run && (
        <ol className={styles.steps} data-testid="seo-build-steps">
          {run.steps.map((step) => (
            <li key={step.name}>{seoBuildStepText(step)}</li>
          ))}
        </ol>
      )}

      <ConfirmDialog
        isOpen={confirming}
        title="Build SEO core"
        message={body}
        confirmLabel="Start"
        isLoading={estimate.isFetching}
        isConfirmDisabled={!estimate.data}
        onConfirm={() => {
          setConfirming(false);
          start.mutate({});
        }}
        onCancel={() => setConfirming(false)}
      />
      {/* Только у той идущей сборки, у которой окно открыли (ревью круги 2–3). */}
      <ConfirmDialog
        isOpen={discardOpen}
        title="Discard run"
        message="The build stops. The SEO core keeps its current keywords: a run writes them only at its last step. The money spent is not returned."
        confirmLabel="Discard run"
        onConfirm={confirmDiscard}
        onCancel={() => setDiscardingId(null)}
      />
    </section>
  );
};
