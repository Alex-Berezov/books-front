import { describe, expect, it } from 'vitest';
import {
  coreStateLabel,
  filterSections,
  frequencyLabel,
  isPickReady,
  pickRequest,
  providersLabel,
  seoErrorText,
  SEO_NO_FILTERS,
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
    expect(filterSections(sections, { target: 'world', tier: 'all' })).toHaveLength(1);
    const low = filterSections(sections, { target: 'all', tier: 'low' });
    expect(low[0]?.keywords.map((k) => k.phrase)).toEqual(['c']);
    const none = filterSections(sections, { target: 'all', tier: 'none' });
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
    const low = filterSections(server, { target: 'all', tier: 'low' });
    expect(low[0]?.keywords.map((k) => k.phrase)).toEqual(['ёлка', 'елка']);
  });

  it('keeps a number without a group under «no group», not only under «All groups»', () => {
    const odd: SeoCoreSection[] = [{ target: 'summary', keywords: [kw('n', 40, null)] }];
    const none = filterSections(odd, { target: 'all', tier: 'none' });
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
