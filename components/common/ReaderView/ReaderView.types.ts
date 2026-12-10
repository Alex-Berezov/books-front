import type { ReactNode } from 'react';
import type { FontSize, LineHeightIndex, Theme } from './ReaderView.constants';
import type { LinkIndexEntity } from '@/lib/book-world/link-entities';

/**
 * One chapter as the reader shows it. The public `reader-bootstrap` chapter and
 * the admin `ChapterDetail` both fit: the admin list leaves title and content
 * optional, so the view treats them as optional too.
 */
export interface ReaderViewChapter {
  id: string;
  title?: string;
  content?: string;
  /** Номер главы в версии: «Что известно к главе N» (`F08-14`). У админского предпросмотра его может не быть. */
  number?: number;
}

/**
 * Имя, которое читалка подчёркивает (`F08-14`, `product.md` §12а): ключ, имя и формы строки мира.
 * Владельцев формы считают по всем строкам, поэтому сюда идут и сущности без страницы
 * (`hasCore: false`) - подчёркивается только строка со страницей.
 */
export type ReaderWorldName = LinkIndexEntity;

/** Нажатое имя: что показать в карточке героя и как её закрыть. */
export interface ReaderWorldPick {
  entityKey: string;
  /** Номер главы на экране: карточка «Что известно к главе N». */
  chapterNumber: number;
  onClose: () => void;
}

/**
 * Мир книги для вида читалки: имена для подчёркивания и карточка по нажатию. Данные карточки
 * грузит вызывающий: вид сам в API не ходит (предпросмотр черновика показывает ту же читалку).
 */
export interface ReaderWorldNames {
  names: readonly ReaderWorldName[];
  renderCard: (pick: ReaderWorldPick) => ReactNode;
}

/**
 * Абзац главы из ссылки «Читать сцену» (`?chapter=N&p=K`, `F08-10a`): `n` - номер абзаца с 1
 * по правилу `readerParagraphs`. Применяется один раз на объект, когда на экране эта глава.
 */
export interface ReaderLinkedParagraph {
  chapterId: string;
  n: number;
}

/** Как читатель настроил текст: тема, размер шрифта, межстрочный интервал, подчёркивание имён. */
export interface ReaderDisplay {
  theme: Theme;
  fontSize: FontSize;
  lineHeightIndex: LineHeightIndex;
  /** Подчёркивать имена героев мира книги (`F08-14`); по умолчанию включено. */
  worldNames: boolean;
  setTheme: (theme: Theme) => void;
  setFontSize: (size: FontSize) => void;
  setLineHeightIndex: (index: LineHeightIndex) => void;
  setWorldNames: (enabled: boolean) => void;
}

export interface ReaderViewProps {
  /** Book title in the header. */
  title?: string;
  /** Chapters in reading order. */
  chapters: ReaderViewChapter[];
  /** Index of the chapter on screen. The caller owns it: the public reader restores and saves it. */
  currentChapterIndex: number;
  /** Called on prev/next and on a pick from the table of contents. */
  onChapterChange: (index: number) => void;
  /** The header's back arrow. */
  onBack: () => void;
  /** Optional strip between the header and the text, e.g. the admin draft notice. */
  notice?: ReactNode;
  /** Абзац из ссылки: прокрутить к нему и подсветить; неверный номер - глава остаётся в начале. */
  linkedParagraph?: ReaderLinkedParagraph | null;
  /**
   * Мир книги (`F08-14`): имена героев со страницей подчёркиваются, нажатие - карточка героя.
   * Нет - читалка без подчёркиваний (админский предпросмотр, книга без мира на языке страницы).
   */
  world?: ReaderWorldNames | null;
  /**
   * Настройки текста, которые держит вызывающий (`useReaderDisplay`): нужны, когда вид под ним
   * пересоздаётся, а тема и шрифт должны остаться. Нет - вид держит их сам.
   */
  display?: ReaderDisplay;
}
