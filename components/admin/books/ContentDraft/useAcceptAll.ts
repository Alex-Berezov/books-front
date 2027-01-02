import { useEffect, useRef, useState } from 'react';
import type { AcceptAllItemsRequest, ContentDraftAcceptAll } from '@/types/api-schema';
import {
  AUTO_TEXT_NOT_READ,
  contentDraftKindOf,
  afterMark,
  refusalCode,
  skippedOfError,
  type ContentDraftKind,
  type MarkEpoch,
} from './contentDraft.utils';

/**
 * Ходы, у которых «Accept all» называет пропущенные пункты (`skipped`): анализ и мир; у ходов SEO
 * и FAQ предложений нет, правки «Revise» принимаются только по одной (F10-1, 409 `TEXT_REVISE_ONE_BY_ONE`).
 */
export type AcceptAllKind = Exclude<
  ContentDraftKind,
  'summary_write' | 'seo_core_write' | 'seo_meta_write' | 'faq_write' | 'text_revise'
>;

/** Код 409 хода, который обрывает проход «Accept all»: ход не готов (новый ход, отказ, сброс). */
const NOT_READY: Record<AcceptAllKind, string> = {
  analysis_write: 'ANALYSIS_WRITE_NOT_READY',
  world_write: 'WORLD_WRITE_NOT_READY',
};

/** 409 о подтверждении и отметке «прочитано» опубликованной версии: тоже обрывают проход (T196). */
const AUTO_TEXT_STOPS = ['AUTO_TEXT_READ_REQUIRED', AUTO_TEXT_NOT_READ];

/** Ход, как его видит «Accept all». */
interface AcceptAllRun<I> {
  id: string;
  status: string;
  items: I[];
}

/** Итог последнего «Accept all» — своего хода. */
export interface AcceptAllResult<S, I, R extends AcceptAllRun<I> = AcceptAllRun<I>> {
  runId: string;
  /** Ход на момент нажатия: перечитанным может прийти другой, а имена пропущенных — из этого. */
  run: R;
  error: unknown;
  /** Счётчик «Mark as read» на момент нажатия (T218). */
  pressedAt: MarkEpoch;
  skipped: S[];
  items: I[];
}

export interface AcceptAllOptions<I, R extends AcceptAllRun<I>> {
  /** Вид хода: по нему код обрыва и разбор ответа общей ручки. */
  kind: AcceptAllKind;
  versionId: string;
  run: R | null;
  acceptAll: {
    mutateAsync: (vars: { id: string } & AcceptAllItemsRequest) => Promise<ContentDraftAcceptAll>;
  };
  /** Идёт старт с этой панели: прежний итог снимается. */
  starting: boolean;
  /** Проход окончен в любом исходе: записанное до отказа тоже легло (анализ перечитывает форму). */
  onSettled?: () => void;
  /** Счётчик «Mark as read» (`useMarkEpoch`): отказ «не отмечено» до отметки скрыт. */
  markEpoch?: MarkEpoch;
}

/**
 * «Accept all» хода анализа или мира и его итог — одно правило у обоих ходов. Обрыв (409 «не готов»)
 * означает, что ход уже не `ready`, а перечитанным может прийти другой ход или ничего: такой итог
 * отдаётся отдельно (`stopped`), иначе редактор не увидел бы ни отказа, ни причин пропуска (T174, п.1).
 */
export const useAcceptAll = <S, I, R extends AcceptAllRun<I> = AcceptAllRun<I>>({
  kind,
  versionId,
  run,
  acceptAll,
  starting,
  onSettled,
  markEpoch = null,
}: AcceptAllOptions<I, R>) => {
  const [result, setResult] = useState<AcceptAllResult<S, I, R> | null>(null);
  const notReady = NOT_READY[kind];
  const runId = run?.id;
  const status = run?.status;
  // Снимается своим стартом, а не видом хода: обрыв чаще всего и есть чужой новый ход `building`.
  useEffect(() => {
    if (starting) setResult(null);
  }, [starting]);
  const versionRef = useRef(versionId);
  versionRef.current = versionId;
  useEffect(() => setResult(null), [versionId]);
  // Чужой готовый ход: обрыв уже не про него и не должен вернуться, когда тот ход отбросят.
  useEffect(() => {
    if (result && status === 'ready' && result.runId !== runId) setResult(null);
  }, [result, status, runId]);

  // Отказ «не отмечено» на нажатие до последней отметки — своей строкой «нажмите ещё раз» (T218).
  const live = result && { ...result, error: afterMark(result.error, result.pressedAt, markEpoch) };
  const own = live && live.runId === runId ? live : null;
  // У готового хода итог показывает свой блок; над чужим готовым ходом обрыв уже не про него.
  const stopped = live && refusalCode(live.error) === notReady && status !== 'ready' ? live : null;

  /** `confirm` — показанные предложения с «прочитано» (опубликованная версия, T196). */
  const accept = async (confirm: AcceptAllItemsRequest = {}) => {
    if (!run) return;
    setResult(null);
    const calledFor = versionId;
    // Ответ, пришедший после смены версии, про прежнюю версию: на новую его не кладём.
    const pressedOn = run;
    const pressedAt = markEpoch;
    const settle = (next: AcceptAllResult<S, I, R>) => {
      if (versionRef.current === calledFor) setResult(next);
    };
    try {
      const res = await acceptAll.mutateAsync({ id: run.id, ...confirm });
      // Ручка общая у всех ходов: ответ своего вида несёт `skipped` и блоки хода.
      const answer =
        contentDraftKindOf(res) === kind ? (res as unknown as { skipped: S[]; items: I[] }) : null;
      settle({
        runId: run.id,
        run: pressedOn,
        pressedAt,
        error: null,
        skipped: answer?.skipped ?? [],
        items: answer?.items ?? run.items,
      });
    } catch (error) {
      settle({
        runId: run.id,
        run: pressedOn,
        pressedAt,
        error,
        skipped: skippedOfError<S>(error, notReady, ...AUTO_TEXT_STOPS),
        items: run.items,
      });
    }
    onSettled?.();
  };

  return {
    own,
    stopped,
    accept,
    clear: () => setResult(null),
    // Сброшен ход `id`: снимается только его итог — к ответу сброса на экране может быть другой ход.
    clearOf: (id: string) => setResult((r) => (r?.runId === id ? null : r)),
  };
};
