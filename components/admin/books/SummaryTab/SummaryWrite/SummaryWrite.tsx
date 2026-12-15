'use client';

import { useState, type FC } from 'react';
import { useSummaryWrite, useSummaryWriteActions, useSummaryWriteEstimate } from '@/api/hooks';
import {
  AutoTextReadMark,
  SeoCoverageSummary,
  showsSeoCoverage,
  useMarkEpoch,
  useReadConfirm,
  WriteRunPanel,
} from '@/components/admin/books/ContentDraft';
import {
  afterMark,
  type MarkEpoch,
} from '@/components/admin/books/ContentDraft/contentDraft.utils';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { SummaryWriteItem } from '@/types/api-schema';
import styles from './SummaryWrite.module.scss';
import {
  blockingSectionOf,
  fieldsOf,
  fullWaitsFor,
  isPending,
  itemsToReloadAfterAcceptAll,
  progressText,
  reasonText,
  refusalText,
  sortItems,
  startLossText,
  writeEstimateText,
  type SummaryWriteField,
} from './summaryWrite.utils';
import { SummaryWriteAcceptAll } from './SummaryWriteAcceptAll';
import { SummaryWriteItemCard } from './SummaryWriteItemCard';
import { useWrittenFields } from './useWrittenFields';
import draftStyles from '@/components/admin/books/ContentDraft/ContentDraft.module.scss';

export interface SummaryWriteProps {
  versionId: string;
  lang: SupportedLang;
  /** Версия опубликована: принятый текст сразу на сайте — «Accept» только с «прочитано» (T196). */
  published?: boolean;
  /** Ход записал полный или «Очень кратко»: форма вкладки берёт эти поля с сервера. */
  onFieldsWritten: (fields: SummaryWriteField[]) => void;
}

/**
 * Ход пересказа «Write Summary» (F06 `product.md` §5, только `admin`): старт с оценкой и лимитом,
 * ход фоном («Writing: sections N of M», пауза с причиной и «Continue», отказ с причиной),
 * «Discard run» на паузе и после отказа, тексты хода с отметками проверки, «Accept all».
 */
export const SummaryWrite: FC<SummaryWriteProps> = ({
  versionId,
  lang,
  published = false,
  onFieldsWritten,
}) => {
  const { data, isError, refetch } = useSummaryWrite(versionId, true);
  const actions = useSummaryWriteActions(versionId);
  // Отказ «Accept all» — со своим ходом: у нового хода или после «Accept» и «Discard run» его нет.
  // Тексты хода на момент нажатия: перечитанный после отказа ход уже не держит текст, на котором встали.
  const [acceptAllError, setAcceptAllError] = useState<{
    runId: string;
    error: unknown;
    /** Счётчик «Mark as read» на момент нажатия (T218). */
    pressedAt: MarkEpoch;
    items: SummaryWriteItem[];
  } | null>(null);

  // Отказ «не отмечено» на нажатие до последней «Mark as read» устарел (T218).
  const markEpoch = useMarkEpoch(versionId, 'summary_write');

  const run = data?.draft ?? null;
  const ready = run?.status === 'ready';
  const items = run ? sortItems(run.items) : [];
  // «Accept all» берёт предложения и ждущие разделы; перегенерируемые сервер пропускает.
  const acceptable = items.filter((i) => isPending(i) && !i.regenerating);
  const shown = acceptable.map(({ index, print }) => ({ index, print }));
  const readAll = useReadConfirm(JSON.stringify(shown));
  const waitsFor = ready ? fullWaitsFor(items) : null;
  // Отказ «не отмечено» на нажатие до последней отметки — строкой «нажмите ещё раз» (T218).
  const allFailure =
    acceptAllError && acceptAllError.runId === run?.id
      ? {
          ...acceptAllError,
          error: afterMark(acceptAllError.error, acceptAllError.pressedAt, markEpoch),
        }
      : null;

  useWrittenFields(versionId, data?.draft, actions.refreshFields, onFieldsWritten);
  const acceptAll = async () => {
    if (!run) return;
    const before = acceptable;
    const pressedAt = markEpoch;
    const reload = (items: SummaryWriteItem[]) => {
      const fields = fieldsOf(items);
      if (fields.length > 0) onFieldsWritten(fields);
    };
    setAcceptAllError(null);
    try {
      await actions.acceptAll.mutateAsync({
        id: run.id,
        ...(published ? { readConfirmed: readAll.checked, items: shown } : {}),
      });
      reload(before);
    } catch (error) {
      setAcceptAllError({ runId: run.id, error, pressedAt, items: run.items });
      reload(itemsToReloadAfterAcceptAll(error, before, run.items));
    }
  };

  return (
    <WriteRunPanel
      versionId={versionId}
      lang={lang}
      label="Write Summary"
      noun="summary"
      run={data === undefined ? undefined : run}
      isError={isError}
      refetch={refetch}
      actions={actions}
      start={{
        buildingHint:
          'The summary of this version is being written: Write Summary is available when it ends.',
        rebuiltHint: 'The dossier is being rebuilt. Press Write Summary again when it is ready.',
        useEstimate: useSummaryWriteEstimate,
        estimateText: writeEstimateText,
        loss: startLossText(run),
      }}
      progressText={progressText}
      reasonText={reasonText}
      refusalText={refusalText}
      discardMessage="Discard this summary run? Its operation and regenerations stop, texts not in the fields are lost, the money spent is not returned. The fields are not touched."
      onDiscarded={(id) => setAcceptAllError((e) => (e?.runId === id ? null : e))}
    >
      <AutoTextReadMark
        versionId={versionId}
        lang={lang}
        kind="summary_write"
        published={published}
        run={data === undefined ? undefined : run}
      />

      {run && showsSeoCoverage(run) && <SeoCoverageSummary coverage={run.seoCoverage} />}

      {waitsFor !== null && (
        <p className={styles.hint}>
          Full and very short summaries wait for section {waitsFor}: regenerate it. A section
          written by hand does not finish this run: that takes a new paid Write Summary, which
          discards the proposals not accepted here.
        </p>
      )}

      {/* Отказ «Accept all» остаётся на экране и тогда, когда после него принимать уже нечего. */}
      {run && ready && (acceptable.length > 0 || allFailure !== null) && (
        <SummaryWriteAcceptAll
          run={run}
          pending={actions.acceptAll.isPending}
          disabled={isError || acceptable.length === 0}
          readConfirm={published ? readAll : null}
          error={allFailure?.error ?? null}
          itemsAtFailure={allFailure?.items ?? run.items}
          onAcceptAll={() => void acceptAll()}
        />
      )}

      {run && items.length > 0 && (
        <div className={draftStyles.items}>
          {items.map((item) => (
            <SummaryWriteItemCard
              key={`${run.id}:${item.index}`}
              runId={run.id}
              lang={lang}
              item={item}
              ready={ready}
              published={published}
              disabled={actions.acceptAll.isPending || isError}
              blockedBy={blockingSectionOf(run.items, item)}
              actions={actions}
              onFieldsWritten={onFieldsWritten}
              onDecided={() => setAcceptAllError(null)}
              markEpoch={markEpoch}
            />
          ))}
        </div>
      )}
    </WriteRunPanel>
  );
};
