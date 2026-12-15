'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Button, type ButtonVariant } from '@/components/admin/common/Button';
import { ConfirmDialog } from '@/components/admin/shared';
import type { UseEstimate } from './RunStart';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { ContentDraftStatus, LlmOperation } from '@/types/api-schema';
import styles from './ContentDraft.module.scss';
import { OperationProgress, type ResumeAction } from './OperationProgress';
import { StepRunStartDialog } from './StepRunStartDialog';

/** A run of named steps without proposals to accept: the SEO core build (F09-3), the meta run (F09-6). */
export interface StepRun<S> {
  id: string;
  status: ContentDraftStatus;
  operation: LlmOperation;
  steps: S[];
}

/** Start, «Continue» and «Discard run» of such a run (`useSeoCoreWriteActions`, `useSeoMetaWriteActions`). */
export interface StepRunActions {
  start: {
    mutate: (vars: { limitUsd?: string }) => void;
    reset: () => void;
    isPending: boolean;
    error: unknown;
  };
  resume: ResumeAction & { reset: () => void };
  discard: {
    mutate: (id: string) => void;
    reset: () => void;
    isPending: boolean;
    error: unknown;
  };
}

export interface StepRunPanelProps<S extends { name: string }, R extends StepRun<S>, E> {
  versionId: string;
  lang: SupportedLang;
  /** The latest run of the version; `null` — none, `undefined` — loading. */
  run: R | null | undefined;
  /** The run could not be read: the panel names it with a retry instead of a grey button. */
  loadError: unknown;
  onRetry: () => void;
  actions: StepRunActions;
  useEstimate: UseEstimate<E>;
  /** The button, the section and the start dialog: «Build SEO core», «Generate meta from core». */
  label: string;
  /** `data-testid` of the panel; its step list is `<testId>-steps`. */
  testId: string;
  startVariant?: ButtonVariant;
  /** The discard button and its dialog title. */
  discardLabel: string;
  /** «Could not load the … run». */
  loadErrorText: string;
  /** Text of the start dialog with a fresh estimate (and what a new start replaces). */
  estimateText: (estimate: E) => string;
  /** The run in one line: the step it is on with a pause, the result, the failure. */
  resultText: (run: R) => string;
  /** A step; `paused` — the run is building and its operation is paused («Continue» is offered). */
  stepText: (step: S, paused: boolean) => string;
  /** The discard dialog: what stays after the stop (a step may have written already). */
  discardText: (run: R) => string;
  refusalText: (error: unknown) => string;
  /** The run or its status changed on screen (not the first read): e.g. re-read what it wrote. */
  onRunChange?: (run: R) => void;
  /** Another start of the same panel is in flight: the main button waits for it. */
  busy?: boolean;
  /** What the run produced (the meta proposal), under the steps. */
  children?: ReactNode;
}

/**
 * Frame of a step run of the SEO tab (F09-3 build, F09-6 meta; folder rule «a fourth run goes here,
 * not into a copy»): the start button with the estimate, the steps, a pause with «Continue»,
 * «Discard run» with a confirmation bound to that run, the result. Refusals of the start, the
 * discard and «Continue» are dropped once the run or its status changes — they are not about it.
 */
export const StepRunPanel = <S extends { name: string }, R extends StepRun<S>, E>({
  versionId,
  lang,
  run,
  loadError,
  onRetry,
  actions,
  useEstimate,
  label,
  testId,
  startVariant,
  discardLabel,
  loadErrorText,
  estimateText,
  resultText,
  stepText,
  discardText,
  refusalText,
  onRunChange,
  busy = false,
  children,
}: StepRunPanelProps<S, R, E>) => {
  const [confirming, setConfirming] = useState(false);
  /**
   * Ход, который просят отменить: окно привязано к нему, а не флагом к любому ходу — ход, ставший
   * готовым при открытом окне, и следующий запущенный ход окно не наследуют (решение `F09 | F09-3 круг 3`).
   */
  const [discardingId, setDiscardingId] = useState<string | null>(null);
  const { start, resume, discard } = actions;

  // Сменился ход или его статус (и статус операции: «Continue» из другой вкладки) — старые отказы
  // старта, отмены и «Continue» больше не про него (ревью F09-3 круг 2, решение `F09 | F09-4 круг 1` R2).
  const seen = useRef<string | null>(null);
  const changed = useRef(onRunChange);
  changed.current = onRunChange;
  const { reset: resetStart } = start;
  const { reset: resetDiscard } = discard;
  const { reset: resetResume } = resume;
  useEffect(() => {
    if (run === undefined) return;
    // «Хода нет» — тоже увиденное состояние: ход мог появиться сразу готовым (автосборка, F09-8).
    const mark = run ? `${run.id}:${run.status}:${run.operation.status}` : 'none';
    const before = seen.current;
    seen.current = mark;
    if (!run || before === null || before === mark) return;
    // Ход после «хода нет» отказ старта не снимает: он мог прийти вместе с этим ходом (его завёл автозапуск).
    if (before !== 'none') resetStart();
    resetDiscard();
    resetResume();
    changed.current?.(run);
  }, [run, resetStart, resetDiscard, resetResume]);

  const building = run?.status === 'building';
  // Ход на паузе: только тогда пометка шага зовёт к «Continue» (одно условие на кнопку и список).
  const paused = building && run.operation.status === 'paused';
  const discardOpen = building && run.id === discardingId;
  const confirmDiscard = () => {
    setDiscardingId(null);
    if (discardOpen) discard.mutate(run.id);
  };
  const openStart = () => {
    // Отказ прошлого старта не про это окно (хвост F09-3).
    resetStart();
    setConfirming(true);
  };
  const confirmStart = () => {
    setConfirming(false);
    start.mutate({});
  };
  const loading = run === undefined && !loadError;

  return (
    <section className={styles.block} aria-label={label} data-testid={testId}>
      <div className={styles.stepActions}>
        <Button
          type="button"
          variant={startVariant}
          disabled={building || start.isPending || busy || loading}
          onClick={openStart}
        >
          {label}
        </Button>
        {building && run && (
          <Button
            type="button"
            variant="secondary"
            loading={discard.isPending}
            disabled={discard.isPending}
            onClick={() => setDiscardingId(run.id)}
          >
            {discardLabel}
          </Button>
        )}
      </div>

      {loadError ? (
        <div className={styles.stepError} role="alert">
          <p>
            {loadErrorText}: {refusalText(loadError)}
          </p>
          <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : null}
      {start.error ? (
        <p className={styles.stepError} role="alert">
          {refusalText(start.error)}
        </p>
      ) : null}
      {discard.error ? (
        <p className={styles.stepError} role="alert">
          {refusalText(discard.error)}
        </p>
      ) : null}

      {run && building && (
        <OperationProgress
          operation={run.operation}
          text={resultText(run)}
          lang={lang}
          resume={resume}
          limitLabel="New limit of the run"
          resumeLabel="Continue"
          refusalText={refusalText}
        />
      )}
      {run && !building && (
        <p className={styles.hint} role="status">
          {resultText(run)}
        </p>
      )}
      {run && (
        <ol className={styles.stepList} data-testid={`${testId}-steps`}>
          {run.steps.map((step) => (
            <li key={step.name}>{stepText(step, paused)}</li>
          ))}
        </ol>
      )}
      {children}

      <StepRunStartDialog
        versionId={versionId}
        isOpen={confirming}
        title={label}
        useEstimate={useEstimate}
        estimateText={estimateText}
        refusalText={refusalText}
        onConfirm={confirmStart}
        onCancel={() => setConfirming(false)}
      />
      {/* Только у той идущей сборки, у которой окно открыли (ревью круги 2–3). */}
      <ConfirmDialog
        isOpen={discardOpen}
        title={discardLabel}
        message={building ? discardText(run) : ''}
        confirmLabel={discardLabel}
        onConfirm={confirmDiscard}
        onCancel={() => setDiscardingId(null)}
      />
    </section>
  );
};
