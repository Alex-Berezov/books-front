import { describe, expect, it } from 'vitest';
import { readerWorldOf } from '@/app/[lang]/book/[slug]/read/readerWorld';
import type { BookWorldListEntity } from '@/types/api-schema';

const row = (over: Partial<BookWorldListEntity>): BookWorldListEntity => ({
  key: 'k',
  type: 'character',
  name: 'Имя',
  role: null,
  short: 'Коротко.',
  hasCore: true,
  isIndexable: true,
  mentionFirst: 1,
  updatedAt: '2026-11-29T00:00:00.000Z',
  forms: ['Имя'],
  ...over,
});

/** Мир книги для читалки (`F08-14`): в клиент - только поля подчёркивания и карточки. */
describe('readerWorldOf', () => {
  it('keeps pages only for characters, drops pairs, strips editor marks', () => {
    const world = readerWorldOf('ru', 'v1', 'anna-karenina', [
      row({ key: 'anna', name: 'Анна', forms: ['Анна'] }),
      row({ key: 'anna-vronsky', type: 'pair', name: 'Анна и Вронский' }),
      row({ key: 'moscow', type: 'place', name: 'Москва' }),
      row({ key: 'kitty', name: 'Кити', hasCore: false }),
      row({
        key: 'levin',
        name: 'Левин',
        editor: { isListed: false } as BookWorldListEntity['editor'],
      }),
    ]);
    expect(world?.versionId).toBe('v1');
    // Подписи карточки - те же, что на странице героя.
    expect(world?.labels).toEqual({ short: 'Коротко', arc: 'Путь героя' });
    expect(world?.entities.map((e) => [e.key, e.hasCore, e.short, e.href])).toEqual([
      ['anna', true, 'Коротко.', '/ru/book/anna-karenina/wiki/anna'],
      ['moscow', false, null, null],
      ['kitty', false, null, null],
      ['levin', false, null, null],
    ]);
    expect(world?.entities[0]).toEqual({
      key: 'anna',
      name: 'Анна',
      type: 'character',
      hasCore: true,
      forms: ['Анна'],
      short: 'Коротко.',
      href: '/ru/book/anna-karenina/wiki/anna',
    });
  });

  it('labels follow the page language', () => {
    expect(readerWorldOf('en', 'v1', 's', [row({})])?.labels).toEqual({
      short: 'In brief',
      arc: 'Character path',
    });
  });

  it('no character with a page - no world for the reader', () => {
    expect(
      readerWorldOf('ru', 'v1', 'slug', [row({ type: 'place' }), row({ hasCore: false })])
    ).toBeNull();
    expect(readerWorldOf('ru', 'v1', 'slug', [])).toBeNull();
  });
});
