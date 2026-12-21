// @vitest-environment node
import { readFileSync } from 'node:fs';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import * as islands from '@/app/[lang]/book/[slug]/BookClientIslands';
import BookExtraDetails from '@/app/[lang]/book/[slug]/BookExtraDetails';
import { getDictionary } from '@/lib/i18n/dictionaries';
import type { BookOverview } from '@/types/api-schema';

vi.mock('next/navigation', () => ({ usePathname: () => '/en/book/hamlet' }));

/**
 * `T253`. Разделы «Символы», «Персонажи» и «Цитаты» страницы книги обязаны быть в HTML сервера:
 * иначе якоря `#symbols`, `#characters`, `#quotes` по прямой ссылке не докручивают (раздела ещё
 * нет, когда браузер ищет цель), а поисковик не видит текст. Остров с `ssr: false` отдавал пустоту.
 * Окружение `node` - ровно серверный рендер.
 */
const version = {
  id: 'v1',
  characters: [{ name: 'Hamlet', description: 'Prince' }],
  symbols: [{ title: 'Skull', description: 'Mortality' }],
  quotes: [{ text: 'To be' }],
  faq: [],
} as unknown as BookOverview['versions'][0];

describe('разделы страницы книги на сервере', () => {
  it('серверный рендер содержит три якоря и их тексты', () => {
    const html = renderToString(<BookExtraDetails activeVersion={version} />);

    expect(html).toContain('id="symbols"');
    expect(html).toContain('id="characters"');
    expect(html).toContain('id="quotes"');
    expect(html).toContain('Mortality');
    expect(html).toContain('Prince');
    expect(html).toContain('To be');
    const { book } = getDictionary('en');
    for (const title of [book.symbols, book.mainCharacters, book.quotes]) {
      expect(html).toContain(title);
    }
  });

  it('разделы не вернулись в клиентские острова без серверного рендера', () => {
    expect(Object.keys(islands)).not.toContain('BookExtraDetails');
  });

  it('страница берёт блок прямым импортом, а не ленивой загрузкой без сервера', () => {
    const page = readFileSync('app/[lang]/book/[slug]/page.tsx', 'utf8');

    expect(page).toMatch(/^import BookExtraDetails\b.* from '\.\/BookExtraDetails';\r?$/m);
    expect(page).not.toMatch(/ssr:\s*false/);
  });
});
