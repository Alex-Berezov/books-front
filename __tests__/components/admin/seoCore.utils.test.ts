import { describe, expect, it } from 'vitest';
import {
  coreStateLabel,
  filterSections,
  frequencyLabel,
  isPickReady,
  isUnused,
  type OlderServer,
  pickRequest,
  providersLabel,
  sectionEmptyText,
  sectionUsage,
  seoErrorText,
  SEO_NO_FILTERS,
  usageLabel,
  volumeSourceLabel,
} from '@/components/admin/books/SeoTab/seoCore.utils';
import { ApiError } from '@/types/api';
import type { SeoCoreSection, SeoKeyword } from '@/types/api-schema';

const kw = (phrase: string, volume: number | null, tier: SeoKeyword['tier']): SeoKeyword => ({
  id: phrase,
  phrase,
  target: 'summary',
  entity: null,
  intent: 'read',
  origin: 'template',
  volume,
  volumeCheckedAt: null,
  tier,
  excludeReason: null,
  gscImpressions: null,
  gscClicks: null,
  gscPosition: null,
  editorLocked: false,
  noPage: false,
  usage: null,
});

describe('frequencyLabel', () => {
  it('never shows an estimate as a number and keeps the group next to a number', () => {
    expect(frequencyLabel(kw('a', 120, 'high'))).toBe('120 · high');
    expect(frequencyLabel(kw('a', 120, null))).toBe('120');
    expect(frequencyLabel(kw('a', null, 'mid'))).toBe('mid (estimate)');
    expect(frequencyLabel(kw('a', null, null))).toBe('—');
  });
});

// F09-4, решение `F09 | F09-4` Q1: источник частоты последней сборки и источники следующей.
describe('volume sources', () => {
  it('the last build: DataForSEO or the estimate; GSC is not a volume source', () => {
    expect(volumeSourceLabel({ volumeSource: null })).toBe('none (no build yet)');
    expect(volumeSourceLabel({ volumeSource: 'dataforseo' })).toBe('DataForSEO');
    expect(volumeSourceLabel({ volumeSource: 'estimate' })).toBe('estimate (model)');
    // неизвестное значение показывается как есть (`gsc` больше не источник частоты, Q1)
    expect(volumeSourceLabel({ volumeSource: 'something-new' })).toBe('something-new');
  });

  it.each([
    [{ volume: 'estimate', gsc: false }, 'Volume: estimate (model); GSC: off'],
    [{ volume: 'dataforseo', gsc: false }, 'Volume: DataForSEO; GSC: off'],
    [{ volume: 'estimate', gsc: true }, 'Volume: estimate (model); GSC: on'],
    [{ volume: 'dataforseo', gsc: true }, 'Volume: DataForSEO; GSC: on'],
  ] as const)('the next build with %j: %s', (providers, text) => {
    expect(providersLabel({ providers })).toBe(text);
  });

  it('an older server without providers: «unknown», not a crash (L-011)', () => {
    expect(providersLabel({} as Parameters<typeof providersLabel>[0])).toBe('unknown');
  });

  // Ревью круг 5: источник, которого фронт ещё не знает, — своим кодом, не «undefined».
  it('a volume source the front does not know is shown by its code', () => {
    const providers = { volume: 'something-new', gsc: false } as unknown as Parameters<
      typeof providersLabel
    >[0]['providers'];
    expect(providersLabel({ providers })).toBe('Volume: something-new; GSC: off');
  });
});

describe('coreStateLabel', () => {
  it('tells «not built», a template seed and a build apart', () => {
    expect(coreStateLabel({ builtAt: null, volumeSource: null })).toBe('Not built');
    expect(coreStateLabel({ builtAt: '2026-11-30T10:00:00Z', volumeSource: null })).toContain(
      'Templates only'
    );
    expect(
      coreStateLabel({ builtAt: '2026-11-30T10:00:00Z', volumeSource: 'dataforseo' })
    ).toContain('Built');
  });
});

describe('filterSections', () => {
  const sections: SeoCoreSection[] = [
    { target: 'summary', keywords: [kw('a', 9, 'high'), kw('b', null, null), kw('c', 1, 'low')] },
    { target: 'world', keywords: [kw('d', 3, 'low')] },
  ];

  it('filters by section and by group, keeping every section with no filter', () => {
    expect(filterSections(sections, SEO_NO_FILTERS)).toHaveLength(2);
    expect(filterSections(sections, { target: 'world', tier: 'all', unused: false })).toHaveLength(
      1
    );
    const low = filterSections(sections, { target: 'all', tier: 'low', unused: false });
    expect(low[0]?.keywords.map((k) => k.phrase)).toEqual(['c']);
    const none = filterSections(sections, { target: 'all', tier: 'none', unused: false });
    expect(none[0]?.keywords.map((k) => k.phrase)).toEqual(['b']);
  });

  it('keeps the server order of a section as is: the tab never re-sorts', () => {
    // Сервер упорядочил по своей локали (`compareKeywords`); вкладка порядок не трогает.
    const server: SeoCoreSection[] = [
      {
        target: 'summary',
        keywords: [kw('ёлка', 5, 'low'), kw('елка', 5, 'low'), kw('x', 9, 'high')],
      },
    ];
    const all = filterSections(server, SEO_NO_FILTERS);
    expect(all[0]?.keywords.map((k) => k.phrase)).toEqual(['ёлка', 'елка', 'x']);
    const low = filterSections(server, { target: 'all', tier: 'low', unused: false });
    expect(low[0]?.keywords.map((k) => k.phrase)).toEqual(['ёлка', 'елка']);
  });

  it('keeps a number without a group under «no group», not only under «All groups»', () => {
    const odd: SeoCoreSection[] = [{ target: 'summary', keywords: [kw('n', 40, null)] }];
    const none = filterSections(odd, { target: 'all', tier: 'none', unused: false });
    expect(none[0]?.keywords.map((k) => k.phrase)).toEqual(['n']);
  });
});

describe('seoErrorText', () => {
  it('keeps the server reason of a 409 as is: a duplicate and a full core differ', () => {
    const full = new ApiError({ message: 'The SEO core of the version is full', statusCode: 409 });
    expect(seoErrorText(full)).toBe('The SEO core of the version is full');
  });

  it('joins the validation lines of a 400', () => {
    const error = new ApiError({
      message: 'x',
      statusCode: 400,
      data: { message: ['phrase: too long', 'target: invalid'] },
    });
    expect(seoErrorText(error)).toBe('phrase: too long\ntarget: invalid');
  });
});

describe('pickRequest and isPickReady', () => {
  it('sends the entity only for a hero page and the reason only for an exclusion', () => {
    expect(pickRequest({ target: 'world_entity', entityKey: 'pierre' }, 'piracy')).toEqual({
      target: 'world_entity',
      entityKey: 'pierre',
    });
    expect(pickRequest({ target: 'excluded', entityKey: 'pierre' }, '  piracy ')).toEqual({
      target: 'excluded',
      excludeReason: 'piracy',
    });
    expect(pickRequest({ target: 'excluded', entityKey: '' }, '   ')).toEqual({
      target: 'excluded',
    });
    expect(pickRequest({ target: 'summary', entityKey: 'pierre' }, 'x')).toEqual({
      target: 'summary',
    });
  });

  it('wants an entity for a hero page, and another one than the current', () => {
    expect(isPickReady({ target: 'world_entity', entityKey: '' })).toBe(false);
    expect(isPickReady({ target: 'world_entity', entityKey: 'pierre' }, 'pierre')).toBe(false);
    expect(isPickReady({ target: 'world_entity', entityKey: 'natasha' }, 'pierre')).toBe(true);
    expect(isPickReady({ target: 'summary', entityKey: '' })).toBe(true);
  });
});

// F09-6: использование в тексте раздела — подпись колонки, счётчик главных, фильтр «не использован».
describe('usage (F09-6)', () => {
  const withUsage = (phrase: string, usage: SeoKeyword['usage']): SeoKeyword => ({
    ...kw(phrase, null, null),
    usage,
  });
  const at = '2026-12-04T10:00:00.000Z';

  it('the column: «—» without a checked text, otherwise found, exact and main', () => {
    expect(usageLabel(withUsage('a', null))).toBe('—');
    expect(
      usageLabel(withUsage('a', { found: false, exact: 0, primary: true, checkedAt: at }))
    ).toBe('not found, exact 0, main');
    expect(
      usageLabel(withUsage('a', { found: true, exact: 4, primary: false, checkedAt: at }))
    ).toBe('found, exact 4');
  });

  it('sectionUsage counts main keys only; no checked row — no counter', () => {
    const section = {
      keywords: [
        withUsage('a', { found: true, exact: 1, primary: true, checkedAt: at }),
        withUsage('b', { found: false, exact: 0, primary: true, checkedAt: at }),
        withUsage('c', { found: true, exact: 1, primary: false, checkedAt: at }),
        withUsage('d', null),
      ],
    };
    expect(sectionUsage(section)).toEqual({ used: 1, total: 2, missing: 1 });
    expect(sectionUsage({ keywords: [withUsage('x', null)] })).toBeNull();
    expect(sectionUsage({ keywords: [] })).toBeNull();
  });

  // Бэкенд выкатывается позже фронта (L-011): строка ядра старого сервера приходит без поля
  // `usage` — колонка, счётчик раздела и фильтр не падают и не врут «0 of 0».
  it('an older server without the usage field: «—», no counter, not «unused»', () => {
    const older = (phrase: string): OlderServer<SeoKeyword, 'usage'> => {
      const row: OlderServer<SeoKeyword, 'usage'> = { ...kw(phrase, null, null) };
      delete row.usage;
      return row;
    };
    expect('usage' in older('a')).toBe(false);
    expect(usageLabel(older('a'))).toBe('—');
    expect(isUnused(older('a'))).toBe(false);
    expect(sectionUsage({ keywords: [older('a'), older('b')] })).toBeNull();
    // Проверенные строки есть, а главных среди них нет — тоже без счётчика, не «0 of 0».
    expect(
      sectionUsage({
        keywords: [
          older('a'),
          withUsage('c', { found: true, exact: 1, primary: false, checkedAt: at }),
        ],
      })
    ).toBeNull();
  });

  // Под фильтром «Not used in text» раздел без проверенного текста не «без ключей».
  it('the empty list of a section: no checked text, every checked keyword used, no keywords', () => {
    const on = { unused: true };
    const off = { unused: false };
    const unchecked = {
      target: 'summary' as const,
      keywords: [withUsage('a', null), withUsage('b', null)],
    };
    const found = { found: true, exact: 1, primary: true, checkedAt: at };
    const checked = { target: 'summary' as const, keywords: [withUsage('a', found)] };
    expect(sectionEmptyText(unchecked, on)).toBe('No checked text yet.');
    expect(sectionEmptyText(unchecked, off)).toBe('No keywords.');
    // Текст проверен, всё найдено — пустой список значит «нет неиспользованных», а не «нет ключей».
    expect(sectionEmptyText(checked, on)).toBe('Every checked keyword is in the text.');
    expect(sectionEmptyText(checked, off)).toBe('No keywords.');
    expect(sectionEmptyText({ target: 'summary', keywords: [] }, on)).toBe('No keywords.');
    // Неиспользованный ключ есть, но его спрятал фильтр частоты — это не «всё использовано».
    const hidden = {
      target: 'summary' as const,
      keywords: [withUsage('a', found), withUsage('b', { ...found, found: false, exact: 0 })],
    };
    expect(sectionEmptyText(hidden, on)).toBe('No unused keywords under these filters.');
    // Разделы без своего текста (мир, исключённые) не проверяются вовсе.
    for (const target of ['world', 'excluded'] as const) {
      expect(sectionEmptyText({ target, keywords: [withUsage('a', null)] }, on)).toBe(
        'Not checked against a text.'
      );
    }
  });

  // F09-7a (решение `F09 | F09-7a` Q10): раздел FAQ сверяется с прочитанными парами — как у бэкенда.
  // F09-9 п.9: раздел меты — с сохранёнными title и description версии.
  it.each(['main_faq', 'main_meta'] as const)(
    'the %s section is checked against a text (hand copy of USAGE_TARGETS)',
    (target) => {
      const unchecked = { target, keywords: [withUsage('a', null)] };
      expect(sectionEmptyText(unchecked, { unused: true })).toBe('No checked text yet.');
    }
  );

  it('the «Not used in text» filter keeps checked rows that were not found', () => {
    const sections: SeoCoreSection[] = [
      {
        target: 'summary',
        keywords: [
          withUsage('found', { found: true, exact: 1, primary: true, checkedAt: at }),
          withUsage('missing', { found: false, exact: 0, primary: false, checkedAt: at }),
          withUsage('unchecked', null),
        ],
      },
    ];
    const shown = filterSections(sections, { ...SEO_NO_FILTERS, unused: true });
    expect(shown[0].keywords.map((k) => k.phrase)).toEqual(['missing']);
    expect(filterSections(sections, SEO_NO_FILTERS)[0].keywords).toHaveLength(3);
  });
});
