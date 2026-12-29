/**
 * Подчёркивание имён героев в тексте главы (`F08-14`, `product.md` §12а). Модуль грузится лениво
 * (`useReaderWorld`): поиск имён тяжёлый, а читателю без мира книги он не нужен.
 *
 * Правила (решения арбитра `F08 | F08-14` Р1, Р4): индекс и свёртка - только `buildLinkIndex`
 * перелинковки; подчёркивается первое упоминание героя в каждом абзаце того же разбиения, что
 * `?p=K` (`readerParagraphs`); заголовки, ссылки, код не трогаются, цитаты и прямая речь - да;
 * предела на главу нет. Plain-глава (текст без тегов) - один текстовый узел: её абзацы - куски между
 * пустыми строками, как `plainRanges` бэкенда (`books/src/modules/translation/chapter-blocks.ts`).
 * Исключённые главы у формы читателю не отдаются - тёзка в своей главе может подчеркнуться как
 * другой герой (известное ограничение, Р4).
 *
 * HTML главы от сервера не меняется: на клиенте, после отрисовки, текстовый узел делится на текст
 * и строчный `span` с ролью кнопки (не `button`: текст книги в нём выделяется, копируется и переносится). Строчный элемент не сдвигает номера абзацев (`readerParagraphs` считает его
 * частью блока), снятие (`unmarkWorldNames`) возвращает прежние узлы.
 */

import { buildLinkIndex, createLinkSession, linkText } from '@/lib/book-world/link-entities';
import type {
  LinkIndex,
  LinkIndexEntity,
  LinkSegment,
  LinkSession,
} from '@/lib/book-world/link-entities';
import { readerParagraphs } from './readerParagraphs';
import { WORLD_KEY_ATTR, unmarkWorldNames } from './readerWorldUnmark';

/** Внутри этих тегов имя не подчёркивается: заголовки, уже стоящая ссылка, код. */
const NO_MARK_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'a', 'code', 'pre']);

/** Разрыв абзаца plain-текста: пустая строка, переводы строк любые (`plainRanges` бэкенда). */
const PLAIN_BREAK = /(\r?\n[ \t]*\r?\n)/;

const indexes = new WeakMap<readonly LinkIndexEntity[], LinkIndex>();

/**
 * Индекс поиска мира читалки: цели - только герои со страницей (их отобрал сервер, `hasCore`).
 * Один на список имён: смена главы и настройки не собирает регэксп всех форм заново.
 */
export function buildReaderWorldIndex(names: readonly LinkIndexEntity[]): LinkIndex {
  const cached = indexes.get(names);
  if (cached) return cached;
  const index = buildLinkIndex(names, (key) => key);
  indexes.set(names, index);
  return index;
}

/** Своя сессия на абзац: «первое упоминание героя» - в пределах абзаца, без потолка страницы. */
const paragraphSession = (index: LinkIndex): LinkSession =>
  createLinkSession(index, { limit: Number.POSITIVE_INFINITY, keepQuoted: true });

function insideNoMark(node: Node, stop: Node): boolean {
  for (let el = node.parentElement; el && el !== stop; el = el.parentElement) {
    if (NO_MARK_TAGS.has(el.tagName.toLowerCase())) return true;
  }
  return false;
}

/** Текстовые узлы абзаца по порядку документа. */
function textNodesOf(nodes: readonly Node[]): Text[] {
  const out: Text[] = [];
  const visit = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out.push(node as Text);
      return;
    }
    node.childNodes.forEach(visit);
  };
  nodes.forEach(visit);
  return out;
}

/** Сегменты plain-текста: каждый кусок между пустыми строками - свой абзац и своя сессия. */
function plainSegments(text: string, index: LinkIndex): LinkSegment[] {
  return text
    .split(PLAIN_BREAK)
    .flatMap((piece, i): LinkSegment[] =>
      i % 2 === 1 || piece === ''
        ? [{ kind: 'text', text: piece }]
        : linkText(piece, paragraphSession(index))
    );
}

/** Заменить текстовый узел сегментами: имя - строчный `span` с ролью кнопки, остальное - текст. */
function replaceWithMarks(node: Text, segments: readonly LinkSegment[], className: string): number {
  let marked = 0;
  const fragment = document.createDocumentFragment();
  for (const seg of segments) {
    if (seg.kind !== 'entity') {
      if (seg.text !== '') fragment.appendChild(document.createTextNode(seg.text));
      continue;
    }
    const mark = document.createElement('span');
    mark.className = className;
    mark.setAttribute(WORLD_KEY_ATTR, seg.key);
    mark.setAttribute('role', 'button');
    // Одна остановка Tab на всю главу (roving tabindex, `T235`): `0` получает первое имя в конце
    // `markWorldNames`, дальше по именам - стрелки (`useReaderWorld`).
    mark.setAttribute('tabindex', '-1');
    mark.setAttribute('aria-haspopup', 'dialog');
    mark.textContent = seg.text;
    fragment.appendChild(mark);
    marked += 1;
  }
  node.parentNode?.replaceChild(fragment, node);
  return marked;
}

/**
 * Подчеркнуть имена в контейнере главы (элемент, который отдаёт `RichTextContent`). Повторный вызов
 * сначала снимает прежние подчёркивания: один и тот же контейнер не размечается дважды.
 * `className` - класс кнопки имени. `plain` - признак простой главы по исходному тексту от сервера
 * (`isPlainChapter(content)`), а не по DOM: очистка и разбор HTML меняют разметку. Возвращает число
 * подчёркнутых имён.
 */
export function markWorldNames(
  container: Element,
  index: LinkIndex,
  className: string,
  plain: boolean
): number {
  unmarkWorldNames(container);
  if (!index.names) return 0;
  let marked = 0;
  for (const paragraph of readerParagraphs(container)) {
    const session = paragraphSession(index);
    for (const node of textNodesOf(paragraph.nodes)) {
      const text = node.nodeValue ?? '';
      if (text.trim() === '' || insideNoMark(node, container)) continue;
      const segments = plain ? plainSegments(text, index) : linkText(text, session);
      if (!segments.some((seg) => seg.kind === 'entity')) continue;
      marked += replaceWithMarks(node, segments, className);
    }
  }
  container.querySelector(`[${WORLD_KEY_ATTR}]`)?.setAttribute('tabindex', '0');
  return marked;
}
