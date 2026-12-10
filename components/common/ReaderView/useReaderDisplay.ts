import { useState } from 'react';
import type { FontSize, LineHeightIndex, Theme } from './ReaderView.constants';
import type { ReaderDisplay } from './ReaderView.types';
import { DEFAULT_LINE_HEIGHT_INDEX } from './ReaderView.constants';

/**
 * Настройки текста читалки.
 *
 * По умолчанию их держит сам `ReaderView`. Вызывающий может держать их выше и передать пропом
 * `display`, если вид под ним пересоздаётся. Так устроена публичная читалка: её сессия живёт
 * под ключом версии (`LEGACY-519`), а настройки текста к версии не относятся и смену версии
 * переживают (решение арбитра `T206 | LEGACY-519`).
 */
export const useReaderDisplay = (): ReaderDisplay => {
  const [theme, setTheme] = useState<Theme>('light');
  const [fontSize, setFontSize] = useState<FontSize>('md');
  const [lineHeightIndex, setLineHeightIndex] =
    useState<LineHeightIndex>(DEFAULT_LINE_HEIGHT_INDEX);
  const [worldNames, setWorldNames] = useState(true);
  return {
    theme,
    fontSize,
    lineHeightIndex,
    worldNames,
    setTheme,
    setFontSize,
    setLineHeightIndex,
    setWorldNames,
  };
};
