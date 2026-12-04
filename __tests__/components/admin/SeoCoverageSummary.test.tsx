import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  seoMainMissingText,
  seoMainUsedText,
  seoWarningText,
  showsSeoCoverage,
} from '@/components/admin/books/ContentDraft/seoCoverage.utils';
import {
  SeoCoverageSummary,
  SeoEntityCoverageList,
} from '@/components/admin/books/ContentDraft/SeoCoverageSummary';
import type { SeoCoverage, SeoCoverageWarning } from '@/types/api-schema';

/**
 * F09-6: сводка покрытия у хода (`product.md` §7) — «SEO core: none» без поля `seoCoverage`,
 * главные ключи и предупреждения сервера; переспам фронт не считает (решение `F09 | F09-6` Q7).
 */

const coverage = (over: Partial<SeoCoverage> = {}): SeoCoverage => ({
  primaryUsed: 2,
  primaryTotal: 5,
  // Ключ с дословными 7 вхождениями: предупреждения о нём сервер не прислал — фронт его не выдумывает.
  keywords: [
    { id: 'k1', phrase: 'natasha rostova', primary: true, found: true, exact: 7 },
    { id: 'k2', phrase: 'war and peace summary', primary: true, found: false, exact: 0 },
  ],
  warnings: [],
  ...over,
});

const text = () => screen.getByTestId('seo-coverage').textContent ?? '';

describe('SeoCoverageSummary', () => {
  it('no seoCoverage field: «SEO core: none», not «0 of 0»', () => {
    render(<SeoCoverageSummary coverage={undefined} />);
    expect(text()).toBe('SEO core: none');
    expect(text()).not.toContain('0 of 0');
  });

  it('main keys used: N of M from the server numbers', () => {
    render(<SeoCoverageSummary coverage={coverage()} />);
    expect(text()).toContain('Main keys used: 2 of 5');
  });

  it('warnings come from the server only; the front counts no overuse of its own', () => {
    const { rerender } = render(<SeoCoverageSummary coverage={coverage()} />);
    // exact 7 у ключа, но warnings пуст: предупреждения нет (имя сущности на своей странице).
    expect(text()).not.toMatch(/Overuse|Density/);
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);

    rerender(
      <SeoCoverageSummary
        coverage={coverage({
          warnings: [
            { kind: 'overuse', phrase: 'war and peace', exact: 4, page: null, share: null },
            { kind: 'density', phrase: null, exact: null, page: 0, share: 0.042 },
            {
              kind: 'primary_missing',
              phrase: 'war and peace summary',
              exact: null,
              page: null,
              share: null,
            },
          ],
        })}
      />
    );
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Overuse: «war and peace» repeated verbatim 4 times on a page (more than twice)',
      'Density: the words of the keywords are 4.2% of the main page (over 3%)',
      'Main key not in text: «war and peace summary»',
    ]);
  });

  // Поля предупреждения могут прийти пустыми, а вид — новым (бэкенд новее фронта): текст без «null» и «NaN».
  it('warnings with empty fields and an unknown kind read in words', () => {
    expect(
      seoWarningText({ kind: 'overuse', phrase: null, exact: null, page: 3, share: null })
    ).toBe('Overuse: a keyword repeated verbatim more than two times on page 3 (more than twice)');
    expect(
      seoWarningText({ kind: 'density', phrase: null, exact: null, page: null, share: null })
    ).toBe('Density: the words of the keywords are over 3% of a page (over 3%)');
    expect(
      seoWarningText({
        kind: 'stuffing' as SeoCoverageWarning['kind'],
        phrase: 'x',
        exact: null,
        page: null,
        share: null,
      })
    ).toBe('Warning: stuffing');
  });

  it('«SEO core: none» only for a ready run without the field; building, failed, discarded — nothing', () => {
    expect(showsSeoCoverage({ status: 'ready' })).toBe(true);
    // Упавший ход мог не дойти до проверки текста, отброшенный — быть старше поля: «нет ключей»
    // там было бы утверждением без оснований.
    expect(showsSeoCoverage({ status: 'building' })).toBe(false);
    expect(showsSeoCoverage({ status: 'failed' })).toBe(false);
    expect(showsSeoCoverage({ status: 'discarded' })).toBe(false);
    expect(showsSeoCoverage(null)).toBe(false);
    // Покрытие пришло — сводка видна при любом статусе.
    expect(showsSeoCoverage({ status: 'building', seoCoverage: coverage() })).toBe(true);
    expect(showsSeoCoverage({ status: 'failed', seoCoverage: coverage() })).toBe(true);
  });

  it('the counter reads like the SEO tab: «Main keys used», «Main keys not in text»', () => {
    expect(seoMainUsedText(1, 2)).toBe('Main keys used: 1 of 2');
    expect(seoMainMissingText(1)).toBe('Main keys not in text: 1');
  });
});

describe('SeoEntityCoverageList (World run)', () => {
  it('one summary per entity page, with its own warnings', () => {
    render(
      <SeoEntityCoverageList
        coverage={[
          { entityKey: 'natasha', ...coverage({ primaryUsed: 3, primaryTotal: 3 }) },
          {
            entityKey: 'pierre',
            ...coverage({
              primaryUsed: 0,
              primaryTotal: 2,
              warnings: [
                {
                  kind: 'primary_missing',
                  phrase: 'pierre bezukhov',
                  exact: null,
                  page: null,
                  share: null,
                },
              ],
            }),
          },
        ]}
      />
    );
    expect(screen.getByTestId('seo-coverage-natasha').textContent).toBe(
      'natasha: Main keys used: 3 of 3'
    );
    expect(screen.getByTestId('seo-coverage-pierre').textContent).toBe(
      'pierre: Main keys used: 0 of 2Main key not in text: «pierre bezukhov»'
    );
  });

  it('titles a page by the entity name from the run; an unknown key stays the key', () => {
    render(
      <SeoEntityCoverageList
        coverage={[
          { entityKey: 'natasha', ...coverage({ primaryUsed: 3, primaryTotal: 3 }) },
          { entityKey: 'ghost', ...coverage({ primaryUsed: 1, primaryTotal: 1 }) },
        ]}
        nameOf={(key) => (key === 'natasha' ? 'Natasha Rostova' : key)}
      />
    );
    expect(screen.getByTestId('seo-coverage-natasha').textContent).toBe(
      'Natasha Rostova: Main keys used: 3 of 3'
    );
    expect(screen.getByTestId('seo-coverage-ghost').textContent).toBe(
      'ghost: Main keys used: 1 of 1'
    );
  });

  it('no field (or an empty list): «SEO core: none»', () => {
    const { rerender } = render(<SeoEntityCoverageList coverage={undefined} />);
    expect(text()).toBe('SEO core: none');
    rerender(<SeoEntityCoverageList coverage={[]} />);
    expect(text()).toBe('SEO core: none');
  });
});
