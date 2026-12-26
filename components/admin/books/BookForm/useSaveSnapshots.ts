import { useCallback, useRef, useState } from 'react';
import type { BookFormData } from './BookForm.types';
import { typedSince } from './typedAfterSave';

interface Snapshots {
  /** Форма на первой записи серии (записи внахлёст или запись во время перечитывания). */
  first: BookFormData;
  /** Форма на последней записи серии. */
  last: BookFormData;
  /** Последняя запись серии не дошла: в форме остаётся всё, что не совпало с сервером. */
  failed: boolean;
}

/**
 * Снимки формы на «Update Version» (`T236`). Запись идёт - перечитанная версия в форму не ложится;
 * кончилась - один `reset`, и поля, набранные после нажатия (или всё набранное, если запись
 * упала), возвращаются. Снимки привязаны к серии записей: когда она кончилась и перечитывание
 * легло (или не пришло вовсе), они снимаются и чужому перечитыванию не достаются.
 */
export const useSaveSnapshots = (getValues: () => BookFormData, holdReads: boolean) => {
  const snapshots = useRef<Snapshots | null>(null);
  const inFlight = useRef(0);
  const [saving, setSaving] = useState(false);

  /** Перед отправкой: запомнить, что ушло на сервер. Копия глубокая - массивы формы живые. */
  const markSaveStart = useCallback(() => {
    const sent = structuredClone(getValues());
    const series = snapshots.current && (inFlight.current > 0 || holdReads);
    snapshots.current = {
      first: series && snapshots.current ? snapshots.current.first : sent,
      last: sent,
      failed: false,
    };
    inFlight.current += 1;
    setSaving(true);
  }, [getValues, holdReads]);

  /** После ответа страницы: `saved === false` - запись не дошла целиком. */
  const markSaveEnd = useCallback((saved: boolean) => {
    if (snapshots.current) snapshots.current.failed = !saved;
    inFlight.current -= 1;
    if (inFlight.current === 0) setSaving(false);
  }, []);

  /**
   * Поля формы `typed`, которые надо вернуть поверх перечитанной версии `fresh`; снимки снимаются.
   * Записи не было (категории, теги, публикация, форма смонтирована заново посреди записи):
   * набранное - то, что отличается от версии `previous`, с которой форма открылась или легла
   * в прошлый раз (`T242`).
   */
  const takeTyped = useCallback(
    (
      typed: BookFormData,
      fresh: BookFormData,
      previous: BookFormData | null
    ): (keyof BookFormData)[] => {
      const taken = snapshots.current;
      snapshots.current = null;
      if (!taken) return previous ? typedSince(typed, [previous]) : [];
      return taken.failed
        ? typedSince(typed, [fresh])
        : typedSince(typed, [taken.first, taken.last]);
    },
    []
  );

  /** Серия кончилась без перечитывания или идёт импорт: снимки больше никому не нужны. */
  const dropSnapshots = useCallback(() => {
    snapshots.current = null;
  }, []);

  return { saving, markSaveStart, markSaveEnd, takeTyped, dropSnapshots };
};
