'use client';

import { useState, type FC } from 'react';
import {
  DraftItemCard,
  ItemCheck,
  useDraftItemAction,
  useReadConfirm,
} from '@/components/admin/books/ContentDraft';
import {
  AUTO_TEXT_NOT_READ,
  afterMark,
  refusalCode,
  type MarkEpoch,
} from '@/components/admin/books/ContentDraft/contentDraft.utils';
import { ConfirmDialog } from '@/components/admin/shared';
import type { SummaryWriteActions } from '@/api/hooks';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { SummaryChapterChangeBody, SummaryWriteItem } from '@/types/api-schema';
import { ItemError } from './ItemError';
import { ItemStatus } from './ItemStatus';
import {
  chapterChangeOf,
  chapterChangeText,
  fieldsOf,
  isPending,
  itemTitle,
  mayHaveWritten,
  refusalText,
  type SummaryWriteField,
} from './summaryWrite.utils';

export interface SummaryWriteItemCardProps {
  runId: string;
  lang: SupportedLang;
  item: SummaryWriteItem;
  /** Ход готов: тексты можно принимать, отбрасывать и перегенерировать (иначе сервер ответит 409). */
  ready: boolean;
  /** Версия опубликована: «Accept» — только с отметкой «прочитано» (T196). */
  published: boolean;
  /** Действия закрыты: идёт «Accept all» или ход не перечитывается. */
  disabled: boolean;
  /** Раздел, которого ждёт раздел `waiting` (первый перед ним без текста). */
  blockedBy: number;
  actions: Pick<SummaryWriteActions, 'accept' | 'discardItem' | 'regenerate' | 'resume'>;
  /** Полный или «Очень кратко» мог измениться на сервере: форма берёт это поле. */
  onFieldsWritten: (fields: SummaryWriteField[]) => void;
  /** «Accept» или «Discard» этого текста лёг: прежний отказ «Accept all» больше не про этот ход. */
  onDecided: () => void;
  /**
   * Счётчик «Mark as read» панели: удержанный отказ «не отмечено», полученный до отметки,
   * с ним снимается (T218).
   */
  markEpoch: MarkEpoch;
}

/** Отказы, которые не снимает перечитанный ход (T196). */
const HELD_REFUSALS = ['SUMMARY_PROPOSAL_CHANGED', 'AUTO_TEXT_READ_REQUIRED', AUTO_TEXT_NOT_READ];

/**
 * Текст хода «Write Summary» (F06 `product.md` §4-§5): отметка проверки, судьба текста,
 * предложение с «Accept» / «Discard», «Regenerate» с замечанием. 409 «Accept» разбирается
 * на месте: свежие данные поля, подтверждение смены глав раздела, раздел, которого ждёт ждущий.
 */
export const SummaryWriteItemCard: FC<SummaryWriteItemCardProps> = ({
  runId,
  lang,
  item,
  ready,
  published,
  disabled,
  blockedBy,
  actions,
  onFieldsWritten,
  onDecided,
  markEpoch,
}) => {
  // Отказ — к тому тексту, на который ответил: новый текст или его судьба отказ снимают.
  const { busy, error: failure, act } = useDraftItemAction(`${item.outcome}|${item.html}`);
  // Отказы T196 приходят к перечитанному ходу: держатся до следующего действия или ухода раздела
  // из предложений (T218).
  const [held, setHeld] = useState<{ error: unknown; epoch: MarkEpoch } | null>(null);
  const setHeldRefusal = (error: unknown) =>
    setHeld(error === null ? null : { error, epoch: markEpoch });
  // Раздел ушёл из предложений (принят или отброшен, в том числе в другой вкладке):
  // удержанный отказ не про новый текст (T218).
  const heldRefusal = held && isPending(item) ? afterMark(held.error, held.epoch, markEpoch) : null;
  // Сброс при рендере намеренно (не эффект): иначе снятый отказ был бы виден ещё кадр.
  if (held && !isPending(item)) setHeld(null);
  const run: typeof act = (action, onError) => {
    setHeldRefusal(null);
    return act(action, onError);
  };
  const error = failure ?? (isPending(item) ? heldRefusal : null);
  const readConfirm = useReadConfirm(item.print);
  const [chapterChange, setChapterChange] = useState<SummaryChapterChangeBody | null>(null);

  const id = `summary-write-item-${item.index}`;
  const vars = { id: runId, index: item.index };
  // Полный и «Очень кратко» — поля формы; разделы перечитывает свой список.
  const fields = fieldsOf([item]);
  const fieldsWritten = () => {
    if (fields.length > 0) onFieldsWritten(fields);
  };

  const accept = async (confirm: boolean) => {
    const ok = await run(
      () =>
        actions.accept.mutateAsync({
          ...vars,
          ...(confirm ? { confirmChapterChange: true } : {}),
          ...(published ? { expectedPrint: item.print, readConfirmed: readConfirm.checked } : {}),
        }),
      (e) => {
        const body = chapterChangeOf(e);
        if (body && !confirm) {
          setChapterChange(body);
          return true;
        }
        if (HELD_REFUSALS.includes(refusalCode(e) ?? '')) {
          setHeldRefusal(e);
          return true;
        }
        // Сервер мог записать (сеть, 5xx) или поле изменили: форма берёт его, правку не затирая.
        if (mayHaveWritten(e)) fieldsWritten();
        return false;
      }
    );
    if (!ok) return;
    onDecided();
    fieldsWritten();
  };

  const discard = async () => {
    if (await run(() => actions.discardItem.mutateAsync(vars))) onDecided();
  };

  return (
    <DraftItemCard
      id={id}
      title={itemTitle(item)}
      item={item}
      lang={lang}
      ready={ready}
      disabled={disabled}
      busy={busy}
      check={<ItemCheck verdict={item.verdict} remarks={item.remarks} review={item.review} />}
      status={
        <>
          <ItemStatus item={item} ready={ready} blockedBy={blockedBy} />
          {error !== null && <ItemError item={item} error={error} blockedBy={blockedBy} />}
        </>
      }
      resume={actions.resume}
      refusalText={refusalText}
      pending={isPending(item)}
      readConfirm={published ? readConfirm : null}
      onAccept={() => void accept(false)}
      onDiscard={() => void discard()}
      regenerate={{
        hint: 'The result comes as a proposal unless the field is empty on an unpublished version.',
        onRegenerate: (remark) =>
          run(() => actions.regenerate.mutateAsync(remark ? { ...vars, remark } : vars)),
      }}
    >
      <ConfirmDialog
        isOpen={chapterChange !== null}
        title={`Change the chapters of section ${chapterChange?.number ?? ''}`}
        message={chapterChange ? chapterChangeText(chapterChange) : ''}
        confirmLabel="Accept"
        onConfirm={() => {
          setChapterChange(null);
          void accept(true);
        }}
        onCancel={() => setChapterChange(null)}
      />
    </DraftItemCard>
  );
};
