'use client';

import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { logError } from '@/lib/utils/log-error';
import type { ReaderDisplay, ReaderWorldNames } from './ReaderView.types';
import { isPlainChapter } from './readerParagraphs';
import { WORLD_KEY_ATTR, unmarkWorldNames } from './readerWorldUnmark';

interface ReaderWorldState {
  /** Настройка «Подчёркивать имена героев»; `undefined` - мира нет, переключателя нет. */
  enabled: boolean | undefined;
  setEnabled: (on: boolean) => void;
  /** Карточка нажатого имени или `null`. */
  card: ReactNode;
}

interface ReaderWorldChapter {
  id?: string;
  content?: string;
  number?: number;
}

/**
 * Мир книги в читалке (`F08-14`, `product.md` §12а): подчёркивания имён героев в главе на экране,
 * настройка «включено» и карточка по нажатию на имя.
 *
 * Настройка по умолчанию включена и, как тема и шрифт, между заходами не сохраняется (решение
 * арбитра `F08 | F08-14` Р2). Поиск имён грузится лениво и только когда есть что подчёркивать:
 * бюджет бандла читалки. Выключено, мира нет или глава сменилась - прежние подчёркивания снимаются,
 * HTML главы от сервера остаётся тем же. Без номера главы карточке не к чему считать «к главе N» -
 * подчёркиваний нет. Нажатие ловит один обработчик на контейнере главы, с клавиатуры - Enter и
 * пробел на имени (`span role=button`, в обходе Tab). Закрытие карточки возвращает фокус на имя,
 * а если его уже нет в тексте - на контейнер главы.
 */
export function useReaderWorld(
  bodyRef: RefObject<HTMLElement | null>,
  chapter: ReaderWorldChapter | undefined,
  world: ReaderWorldNames | null | undefined,
  className: string,
  /** Настройка «подчёркивать имена»: держит `useReaderDisplay` вместе с темой и шрифтом. */
  display: Pick<ReaderDisplay, 'worldNames' | 'setWorldNames'>
): ReaderWorldState {
  const { worldNames: enabled, setWorldNames: setEnabled } = display;
  const [pick, setPick] = useState<{ key: string; trigger: HTMLElement } | null>(null);
  const chapterId = chapter?.id;
  const content = chapter?.content;
  const chapterNumber = chapter?.number;
  const names = world && chapterNumber !== undefined ? world.names : null;

  useEffect(() => {
    // Глава сменилась - карточка прежней главы закрывается: её «к главе N» уже не та.
    setPick(null);
  }, [chapterId]);

  useEffect(() => {
    const host = bodyRef.current;
    const body = host?.firstElementChild;
    if (!host || !body) return;
    if (!enabled || !names || !content) {
      unmarkWorldNames(body);
      return;
    }
    let cancelled = false;
    import('./readerWorldMarks')
      .then(({ buildReaderWorldIndex, markWorldNames }) => {
        if (cancelled || !body.isConnected) return;
        markWorldNames(body, buildReaderWorldIndex(names), className, isPlainChapter(content));
      })
      // Модуль не догрузился (старая вкладка после выката) - глава остаётся без подчёркиваний.
      .catch((error: unknown) => logError('Reader world names module failed to load:', error));
    const pickFrom = (event: Event): boolean => {
      const target = event.target instanceof Element ? event.target : null;
      const mark = target?.closest<HTMLElement>(`[${WORLD_KEY_ATTR}]`);
      const key = mark?.getAttribute(WORLD_KEY_ATTR);
      if (!mark || !key) return false;
      setPick({ key, trigger: mark });
      return true;
    };
    const onClick = (event: MouseEvent) => {
      // Двойной клик и протяжка, кончившаяся на имени, - это выделение текста, а не нажатие.
      if (event.detail > 1 || window.getSelection()?.isCollapsed === false) return;
      pickFrom(event);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      // Пробел на имени не листает главу: он открывает карточку, как у кнопки.
      if ((event.key === 'Enter' || event.key === ' ') && pickFrom(event)) event.preventDefault();
    };
    // Обработчик - на тот контейнер, что на экране сейчас: тело главы монтируется заново, когда
    // глав не было и они пришли, и прежний узел обработчик бы унёс.
    host.addEventListener('click', onClick);
    host.addEventListener('keydown', onKeyDown);
    return () => {
      cancelled = true;
      host.removeEventListener('click', onClick);
      host.removeEventListener('keydown', onKeyDown);
      unmarkWorldNames(body);
    };
  }, [bodyRef, chapterId, content, names, enabled, className]);

  const close = () => {
    if (pick?.trigger.isConnected) pick.trigger.focus();
    else bodyRef.current?.focus();
    setPick(null);
  };

  const card =
    pick && world && chapterNumber !== undefined
      ? world.renderCard({ entityKey: pick.key, chapterNumber, onClose: close })
      : null;

  return { enabled: names ? enabled : undefined, setEnabled, card };
}
