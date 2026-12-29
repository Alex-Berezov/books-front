import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { isPlainChapter, readerParagraphs } from '@/components/common/ReaderView/readerParagraphs';
import {
  buildReaderWorldIndex,
  markWorldNames,
} from '@/components/common/ReaderView/readerWorldMarks';
import { unmarkWorldNames } from '@/components/common/ReaderView/readerWorldUnmark';
import { sanitizeRichHtml } from '@/lib/utils/rich-html';
import type { ReaderWorldName } from '@/components/common/ReaderView';

/**
 * Подчёркивание имён в читалке (`F08-14`, решения арбитра `F08 | F08-14` Р1, Р4): первое упоминание
 * героя со страницей в каждом абзаце, заголовки и ссылки - нет, цитаты - да; текст главы и номера
 * абзацев (`?p=K`) не меняются, снятие возвращает прежний DOM.
 */
const anna: ReaderWorldName = {
  key: 'anna',
  name: 'Анна',
  type: 'character',
  hasCore: true,
  forms: ['Анна', 'Анны'],
};
const vronsky: ReaderWorldName = {
  key: 'vronsky',
  name: 'Вронский',
  type: 'character',
  hasCore: false,
  forms: ['Вронский'],
};
const moscow: ReaderWorldName = {
  key: 'moscow',
  name: 'Москва',
  type: 'place',
  hasCore: false,
  forms: ['Москва'],
};

const container = (html: string) => {
  const div = document.createElement('div');
  div.innerHTML = sanitizeRichHtml(html);
  div.dataset.source = html;
  return div;
};
// Признак простой главы - по исходному тексту, как в читалке (`useReaderWorld`), а не по DOM.
const markNames = (div: HTMLElement) =>
  markWorldNames(div, index, 'w', isPlainChapter(div.dataset.source ?? ''));
const marks = (div: Element) =>
  [...div.querySelectorAll('[data-world-key]')].map((el) => [
    el.getAttribute('data-world-key'),
    el.textContent,
  ]);
const index = buildReaderWorldIndex([anna, vronsky, moscow]);

describe('markWorldNames: character names in the reader (F08-14)', () => {
  it('marks the first mention of a hero in every paragraph, not every mention', () => {
    const div = container('<p>Анна вошла. Анна села.</p><p>Глаза Анны.</p>');
    expect(markNames(div)).toBe(2);
    expect(marks(div)).toEqual([
      ['anna', 'Анна'],
      ['anna', 'Анны'],
    ]);
    // Строчный span с ролью кнопки, а не button: текст книги в нём выделяется и копируется.
    const [mark] = div.querySelectorAll('[data-world-key]');
    expect(mark.tagName).toBe('SPAN');
    expect(mark.getAttribute('role')).toBe('button');
    expect(mark.getAttribute('tabindex')).toBe('0');
    expect(mark.className).toBe('w');
  });

  it('one Tab stop per chapter: the first name has 0, all others -1, again after a re-mark (T235)', () => {
    const stops = (el: Element) =>
      [...el.querySelectorAll('[data-world-key]')].map((mark) => mark.getAttribute('tabindex'));
    const div = container('<p>Анна вошла.</p><p>Анна села.</p><p>Глаза Анны.</p>');
    markNames(div);
    expect(stops(div)).toEqual(['0', '-1', '-1']);
    markNames(div);
    expect(stops(div)).toEqual(['0', '-1', '-1']);
    const plain = container('Анна вошла.\n\nАнна села.');
    markNames(plain);
    expect(stops(plain)).toEqual(['0', '-1']);
  });

  it('only a character with a page: no page, a place - no mark', () => {
    const div = container('<p>Вронский уехал в Москва-сити, Анна осталась.</p>');
    markNames(div);
    expect(marks(div)).toEqual([['anna', 'Анна']]);
  });

  it('skips headings and links, keeps quotes and blockquote', () => {
    const div = container(
      '<h2>Анна</h2><p><a href="/x">Анна</a></p><p>«Анна, иди сюда», - сказал он.</p><blockquote>Письмо Анны</blockquote>'
    );
    markNames(div);
    expect(marks(div)).toEqual([
      ['anna', 'Анна'],
      ['anna', 'Анны'],
    ]);
    expect(div.querySelector('h2 [data-world-key], a [data-world-key]')).toBeNull();
  });

  it('skips code, pre and other headings', () => {
    const div = container(
      '<h1>Анна</h1><h4>Анна</h4><p><code>Анна</code></p><pre>Анна</pre><p>Анна</p>'
    );
    markNames(div);
    expect(marks(div)).toEqual([['anna', 'Анна']]);
  });

  it('paragraph numbers and text do not move, unmark restores the chapter DOM byte for byte', () => {
    const fixture = JSON.parse(
      readFileSync(join(__dirname, '../../../fixtures/reader-paragraphs.json'), 'utf8')
    ) as { html: string; paragraphs: string[] };
    const html = `${fixture.html}<p>Анна и <em>Анны</em> тень</p>loose Анна <b>text</b>`;
    const div = container(html);
    const before = div.innerHTML;
    const paragraphs = readerParagraphs(div).map((p) => p.text);
    expect(markNames(div)).toBe(2);
    expect(readerParagraphs(div).map((p) => p.text)).toEqual(paragraphs);
    unmarkWorldNames(div);
    expect(div.innerHTML).toBe(before);
    expect(div.childNodes.length).toBe(container(html).childNodes.length);
  });

  it('a plain chapter: every blank-line paragraph has its own first mention', () => {
    const div = container('Анна вошла. Анна села.\n\nГлаза Анны.\r\n \r\nАнна ушла.');
    const before = div.innerHTML;
    expect(markNames(div)).toBe(3);
    expect(marks(div)).toEqual([
      ['anna', 'Анна'],
      ['anna', 'Анны'],
      ['anna', 'Анна'],
    ]);
    unmarkWorldNames(div);
    expect(div.innerHTML).toBe(before);
  });

  it('a second mark on the same container does not double the marks', () => {
    const div = container('<p>Анна.</p>');
    markNames(div);
    markNames(div);
    expect(div.querySelectorAll('[data-world-key]')).toHaveLength(1);
    expect(div.querySelector('[data-world-key] [data-world-key]')).toBeNull();
  });
});

describe('markWorldNames: the plain flag comes from the source text', () => {
  it('the same DOM is split into paragraphs only when the chapter is plain', () => {
    const text = 'Анна вошла.\n\nАнна ушла.';
    const asPlain = document.createElement('div');
    asPlain.textContent = text;
    expect(markWorldNames(asPlain, index, 'w', true)).toBe(2);
    const asHtml = document.createElement('div');
    asHtml.textContent = text;
    // Исходник с тегами, которые очистка убрала: DOM выглядит простым, но простой главой не является.
    expect(markWorldNames(asHtml, index, 'w', false)).toBe(1);
  });
});
