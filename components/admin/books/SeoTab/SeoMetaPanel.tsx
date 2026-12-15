'use client';

import { type FC, useEffect, useState } from 'react';
import {
  useSeoMetaOnlyEstimate,
  useSeoMetaOnlyStart,
  useSeoMetaWrite,
  useSeoMetaWriteActions,
  useSeoMetaWriteEstimate,
} from '@/api/hooks';
import { StepRunPanel, StepRunStartDialog } from '@/components/admin/books/ContentDraft';
import { Button } from '@/components/admin/common/Button';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { SeoMetaProposal, SeoMetaWrite, SeoMetaWriteEstimate } from '@/types/api-schema';
import {
  hasSeoMetaProposal,
  seoMetaDiscardText,
  seoMetaEstimateText,
  seoMetaMissingText,
  seoMetaOnlyEstimateText,
  seoMetaOnlyRefusalText,
  seoMetaRefusalText,
  seoMetaResultText,
  seoMetaStepText,
  seoMetaUseHint,
  showsSeoMetaProposal,
} from './seoMeta.utils';
import styles from './SeoTab.module.scss';

export interface SeoMetaPanelProps {
  versionId: string;
  lang: SupportedLang;
  /**
   * «Use in form»: the proposal goes into the version form on Overview, not saved (decision
   * `F09 | F09-6` Q2). The panel itself sends no save request.
   */
  onUse: (proposal: SeoMetaProposal) => void;
}

/** One field of the proposal: the text with its length, or why it is empty. */
const ProposalField: FC<{
  label: string;
  value: string | null;
  missing: string;
  testId: string;
}> = ({ label, value, missing, testId }) => (
  <div className={styles.field} data-testid={testId}>
    <span className={styles.label}>{label}</span>
    {value === null ? (
      <span className={styles.hint}>— {missing}</span>
    ) : (
      <span className={styles.proposal}>
        {value} <span className={styles.hint}>({value.length} characters)</span>
      </span>
    )}
  </div>
);

const Proposal: FC<{ run: SeoMetaWrite; onUse: () => void }> = ({ run, onUse }) => (
  <div className={styles.build} data-testid="seo-meta-proposal">
    <ProposalField
      label="Meta title"
      value={run.proposal.metaTitle}
      missing={seoMetaMissingText(run, 'meta')}
      testId="seo-meta-title"
    />
    <ProposalField
      label="Meta description"
      value={run.proposal.metaDescription}
      missing={seoMetaMissingText(run, 'meta')}
      testId="seo-meta-description"
    />
    <ProposalField
      label="Description"
      value={run.proposal.description}
      missing={seoMetaMissingText(run, 'description')}
      testId="seo-meta-version-description"
    />
    <div className={styles.actions}>
      <Button
        type="button"
        variant="secondary"
        disabled={!hasSeoMetaProposal(run.proposal)}
        onClick={onUse}
      >
        Use in form
      </Button>
      <span className={styles.hint} data-testid="seo-meta-use-hint">
        {seoMetaUseHint(run.proposal)}
      </span>
    </div>
  </div>
);

/**
 * «Regenerate meta only» (F09-9 7b, decision `F09 | F09-9 п.7b` 5а; owner rule D9): the version got
 * audio — only the meta title and description are written again, from the saved description. The
 * same run on the screen: a new start replaces the shown proposal (the dialog says so, like the main
 * one); disabled while the run loads, is built or any start is sent. Its start is owned by the panel
 * (`SeoMetaPanel`): the main button of the frame waits for it too, and its refusal is cleared by the
 * frame when the run or its status changes (`onRunChange` of `StepRunPanel`) — no second copy of that rule.
 */
const MetaOnlyStart: FC<{
  versionId: string;
  run: SeoMetaWrite | null | undefined;
  start: ReturnType<typeof useSeoMetaOnlyStart>;
  mainPending: boolean;
  loss: string;
}> = ({ versionId, run, start, mainPending, loss }) => {
  const [confirming, setConfirming] = useState(false);
  const label = 'Regenerate meta only';
  const disabled =
    run === undefined || run?.status === 'building' || start.isPending || mainPending;
  return (
    <div className={styles.actions} data-testid="seo-meta-only">
      <Button
        type="button"
        variant="secondary"
        disabled={disabled}
        onClick={() => {
          start.reset();
          setConfirming(true);
        }}
      >
        {label}
      </Button>
      {start.error ? (
        <span className={styles.hint} role="alert">
          {seoMetaOnlyRefusalText(start.error)}
        </span>
      ) : null}
      <StepRunStartDialog
        versionId={versionId}
        isOpen={confirming}
        title={label}
        useEstimate={useSeoMetaOnlyEstimate}
        estimateText={(estimate) => `${seoMetaOnlyEstimateText(estimate)}${loss}`}
        refusalText={seoMetaOnlyRefusalText}
        onConfirm={() => {
          setConfirming(false);
          start.mutate({});
        }}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
};

/**
 * «Generate meta from core» (F09-6, `tech.md` §7; admin only, like the build panel) on the shared
 * step-run frame (`StepRunPanel`): the button with the estimate, the steps, a pause with
 * «Continue», «Discard run», the saved part of the proposal with «Use in form» — for a ready and
 * for a failed run (decision `F09 | F09-6` Q12). The run writes neither the version nor the core.
 */
export const SeoMetaPanel: FC<SeoMetaPanelProps> = ({ versionId, lang, onUse }) => {
  const meta = useSeoMetaWrite(versionId, true);
  const run = meta.data ? meta.data.draft : undefined;
  const actions = useSeoMetaWriteActions(versionId);
  const metaOnly = useSeoMetaOnlyStart(versionId);
  const { reset: resetMetaOnly } = metaOnly;
  // Ход пропал: рамка на «хода нет» `onRunChange` не зовёт, а отказ «только меты» уже не про ход.
  useEffect(() => {
    if (run === null) resetMetaOnly();
  }, [run, resetMetaOnly]);
  // Новый старт заменяет сохранённое предложение — окно говорит это.
  const loss =
    run && run.status !== 'building' && hasSeoMetaProposal(run.proposal)
      ? ' The current proposal is replaced.'
      : '';
  const estimateText = (estimate: SeoMetaWriteEstimate) =>
    `${seoMetaEstimateText(estimate)}${loss}`;

  return (
    <StepRunPanel
      versionId={versionId}
      lang={lang}
      run={run}
      loadError={meta.isError ? meta.error : null}
      onRetry={() => void meta.refetch()}
      actions={actions}
      useEstimate={useSeoMetaWriteEstimate}
      label="Generate meta from core"
      testId="seo-meta"
      startVariant="secondary"
      discardLabel="Discard meta run"
      loadErrorText="Could not load the meta run"
      estimateText={estimateText}
      resultText={seoMetaResultText}
      stepText={seoMetaStepText}
      discardText={seoMetaDiscardText}
      refusalText={seoMetaRefusalText}
      busy={metaOnly.isPending}
      onRunChange={resetMetaOnly}
    >
      <MetaOnlyStart
        versionId={versionId}
        run={run}
        start={metaOnly}
        mainPending={actions.start.isPending}
        loss={loss}
      />
      {run && showsSeoMetaProposal(run) && <Proposal run={run} onUse={() => onUse(run.proposal)} />}
    </StepRunPanel>
  );
};
