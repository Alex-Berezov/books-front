'use client';

import type { FC } from 'react';
import {
  useAnalysisWrite,
  useAnalysisWriteActions,
  useAnalysisWriteEstimate,
  useAnalysisWriteProposal,
  useBookAnalysis,
  useShownAnalysisProposals,
} from '@/api/hooks';
import {
  AcceptAll,
  AcceptAllOutcome,
  AutoTextReadMark,
  SeoCoverageSummary,
  showsSeoCoverage,
  READ_ALL_LABEL,
  useAcceptAll,
  useMarkEpoch,
  useReadConfirm,
  useWrittenBlocks,
  WriteRunPanel,
} from '@/components/admin/books/ContentDraft';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { AnalysisAcceptAllSkipped, AnalysisWriteItem } from '@/types/api-schema';
import {
  isPending,
  progressText,
  reasonText,
  refusalText,
  skippedText,
  sortItems,
  startLossText,
  writeEstimateText,
} from './analysisWrite.utils';
import { AnalysisWriteCore, type AnalysisCoreState } from './AnalysisWriteCore';
import { AnalysisWriteItemCard } from './AnalysisWriteItemCard';
import { AnalysisWriteSteps } from './AnalysisWriteSteps';
import draftStyles from '@/components/admin/books/ContentDraft/ContentDraft.module.scss';

export interface AnalysisWriteProps {
  versionId: string;
  lang: SupportedLang;
  /** Ход записал блоки анализа (или мог): вкладка перечитывает анализ — форму и ядро. */
  onBlocksWritten: () => void;
  /** Ядро сохранённого анализа, как его знает вкладка: плашка — единственный текст о ядре у admin. */
  core: AnalysisCoreState;
  /**
   * Идёт «Save analysis»: запись формы целиком (А4) легла бы поверх «Accept», «Accept all»
   * и записи «Regenerate» — они ждут её конца (обратная сторона запрета Save, Б1).
   */
  saving: boolean;
  /** Версия опубликована: принятый блок сразу на сайте — «Accept» только с «прочитано» (T196). */
  published?: boolean;
}

/**
 * Ход анализа «Write Analysis» (F07 `product.md` §5, только `admin`): старт с оценкой и лимитом,
 * ход по шагам («Step N of M: <шаг>», пауза с причиной и «Continue», отказ с причиной),
 * «Discard run» на паузе и после отказа, плашка ядра по живому `hasCore`, выброшенное у шагов,
 * блоки с отметками проверки, «Accept all» с пропущенными пунктами.
 */
export const AnalysisWrite: FC<AnalysisWriteProps> = ({
  versionId,
  lang,
  onBlocksWritten,
  core,
  saving,
  published = false,
}) => {
  const { data, isError, refetch } = useAnalysisWrite(versionId, true);
  // Тот же запрос, что у формы вкладки (общий ключ): сохранённые источники для «Verify facts».
  const analysis = useBookAnalysis(versionId);
  const actions = useAnalysisWriteActions(versionId);

  const run = data?.draft ?? null;
  const ready = run?.status === 'ready';
  const items = run ? sortItems(run.items) : [];
  // «Accept all» берёт предложения; перегенерируемые сервер не пробует.
  const acceptable = items.filter((i) => isPending(i) && !i.regenerating);
  // Опубликованная версия принимает только показанное; не всё на экране — «Accept all» закрыт (T196).
  const shown = useShownAnalysisProposals(
    run?.id ?? '',
    published && ready ? acceptable.map((i) => i.index) : []
  );
  const readAll = useReadConfirm(JSON.stringify(shown));
  // Отказ «не отмечено» на нажатие до последней «Mark as read» устарел (T218).
  const markEpoch = useMarkEpoch(versionId, 'analysis_write');
  // Опубликованная версия: сколько предложений ещё не на экране — «Accept all» закрыт (T218).
  const notShown = published ? acceptable.length - shown.length : 0;
  const acceptAll = useAcceptAll<AnalysisAcceptAllSkipped, AnalysisWriteItem>({
    kind: 'analysis_write',
    versionId,
    run,
    acceptAll: actions.acceptAll,
    starting: actions.start.isPending,
    // Записанное до отказа тоже в анализе: форма и ядро перечитываются в любом исходе.
    onSettled: onBlocksWritten,
    markEpoch,
  });
  const allResult = acceptAll.own;
  const saved = { sources: analysis.data?.sources, failed: analysis.isError };
  // Источники, проверенные этим ходом и ещё не принятые: предложение `sources`.
  const runSourcesItem =
    items.find((i) => i.target === 'sources' && isPending(i) && !i.regenerating) ?? null;
  // Один запрос на ход: карточки шага 5 получают список готовым, фоновое перечитывание (сброс
  // предложений после «Accept») прежний список не прячет.
  const runSourcesQuery = useAnalysisWriteProposal(
    run?.id ?? '',
    runSourcesItem?.index ?? -1,
    ready && runSourcesItem !== null
  );
  const runSources =
    ready && runSourcesItem !== null
      ? {
          sources: runSourcesQuery.data?.sources ?? null,
          loading: runSourcesQuery.data === undefined && runSourcesQuery.isFetching,
          failed: runSourcesQuery.data === undefined && runSourcesQuery.isError,
        }
      : null;

  useWrittenBlocks(versionId, data?.draft, onBlocksWritten);

  return (
    <WriteRunPanel
      versionId={versionId}
      lang={lang}
      label="Write Analysis"
      noun="analysis"
      run={data === undefined ? undefined : run}
      isError={isError}
      refetch={refetch}
      actions={actions}
      start={{
        buildingHint:
          'The analysis of this version is being written: Write Analysis is available when it ends.',
        rebuiltHint: 'The dossier is being rebuilt. Press Write Analysis again when it is ready.',
        useEstimate: useAnalysisWriteEstimate,
        estimateText: writeEstimateText,
        loss: startLossText(run),
      }}
      progressText={progressText}
      reasonText={reasonText}
      refusalText={refusalText}
      discardMessage="Discard this analysis run? Its operation and regenerations stop, proposals not accepted are lost, the money spent is not returned. The analysis is not touched."
      onDiscarded={acceptAll.clearOf}
      beforeProgress={<AnalysisWriteCore core={core} />}
    >
      <AutoTextReadMark
        versionId={versionId}
        lang={lang}
        kind="analysis_write"
        published={published}
        run={data === undefined ? undefined : run}
      />

      {run && showsSeoCoverage(run) && <SeoCoverageSummary coverage={run.seoCoverage} />}

      {acceptAll.stopped && (
        <AcceptAllOutcome
          error={acceptAll.stopped.error}
          skipped={acceptAll.stopped.skipped}
          items={acceptAll.stopped.items}
          actionable={false}
          refusalText={refusalText}
          skippedText={skippedText}
        />
      )}

      {run && <AnalysisWriteSteps run={run} />}

      {/* Итог «Accept all» остаётся на экране и тогда, когда принимать уже нечего. */}
      {run && ready && (acceptable.length > 0 || allResult !== null) && (
        <AcceptAll
          pending={actions.acceptAll.isPending}
          disabled={isError || saving || acceptable.length === 0 || notShown > 0}
          readConfirm={
            published
              ? {
                  ...readAll,
                  label: READ_ALL_LABEL,
                }
              : null
          }
          hint={
            notShown > 0
              ? `Accept all opens when every proposal is shown: ${notShown} of ${acceptable.length} not shown yet (still loading, or failed: Retry on its card).`
              : null
          }
          error={allResult?.error ?? null}
          skipped={allResult?.skipped ?? []}
          items={allResult?.items ?? run.items}
          refusalText={refusalText}
          skippedText={skippedText}
          onAcceptAll={() =>
            void acceptAll.accept(
              published ? { readConfirmed: readAll.checked, items: shown } : undefined
            )
          }
        />
      )}

      {run && items.length > 0 && (
        <div className={draftStyles.items}>
          {items.map((item) => (
            <AnalysisWriteItemCard
              key={`${run.id}:${item.index}`}
              runId={run.id}
              lang={lang}
              item={item}
              ready={ready}
              published={published}
              disabled={actions.acceptAll.isPending || isError || saving}
              runSources={runSources}
              saved={saved}
              actions={actions}
              onBlocksWritten={onBlocksWritten}
              onDecided={acceptAll.clear}
              markEpoch={markEpoch}
            />
          ))}
        </div>
      )}
    </WriteRunPanel>
  );
};
