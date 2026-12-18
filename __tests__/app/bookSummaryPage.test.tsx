import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { degradedCounters, resetDegradedCounters } from '@/lib/seo/degraded';
import { buildLangUrl } from '@/lib/seo/urls';
import { ApiError } from '@/types/api';

/**
 * Страница пересказа `/{lang}/book/{slug}/summary` (решение владельца 17.10.2026): серверный
 * рендер и индексация, версия - языка страницы, hreflang - только языки с пересказом, разбор
 * и анализ (`analysis`, `themes`) на странице не выводятся.
 */

const mocks = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  permanentRedirect: vi.fn(() => {
    throw new Error('NEXT_PERMANENT_REDIRECT');
  }),
  redirect: vi.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
  pathname: '/en/book/hamlet/summary',
  getBookOverview: vi.fn(),
  getPublicBookSummary: vi.fn(),
  getPublicSummarySections: vi.fn(),
  getPublicBookWorld: vi.fn(),
  resolveSeo: vi.fn(),
  resolveRetiredSlug: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  notFound: mocks.notFound,
  permanentRedirect: mocks.permanentRedirect,
  redirect: mocks.redirect,
  usePathname: () => mocks.pathname,
  useRouter: () => ({ back: vi.fn(), replace: vi.fn(), push: vi.fn() }),
}));

vi.mock('@/api/endpoints/public', async () => {
  const actual =
    await vi.importActual<typeof import('@/api/endpoints/public')>('@/api/endpoints/public');
  return {
    ...actual,
    getBookOverview: mocks.getBookOverview,
    getPublicBookSummary: mocks.getPublicBookSummary,
    getPublicSummarySections: mocks.getPublicSummarySections,
    getPublicBookWorld: mocks.getPublicBookWorld,
    resolveSeo: mocks.resolveSeo,
  };
});

vi.mock('@/lib/seo/retired-slug', () => ({
  resolveRetiredSlug: mocks.resolveRetiredSlug,
}));

// Блоки «того же автора» и «похожие пересказы» - отдельный асинхронный компонент со своим запросом,
// его поведение посажено в `relatedBooksSummary.test.tsx`.
vi.mock('@/app/[lang]/book/[slug]/RelatedBooksSection', () => ({
  RelatedBooksSection: () => null,
}));

const UPDATED_AT = '2026-10-12T10:00:00.000Z';

const version = (language: string, slug: string, summaries: number, extra = {}) => ({
  id: `v-${language}`,
  type: 'text',
  language,
  slug,
  title: language === 'ru' ? 'Гамлет' : 'Hamlet',
  author: 'William Shakespeare',
  isFree: true,
  translators: [],
  _count: { chapters: 3, audioChapters: 0, summaries },
  ...extra,
});

const makeBook = (over: Record<string, unknown> = {}) => ({
  id: 'b1',
  slug: 'hamlet',
  title: 'Hamlet',
  author: 'William Shakespeare',
  authorSlug: 'william-shakespeare',
  firstPublishedYear: 1603,
  primaryCategory: { name: 'Drama' },
  versionIds: { text: 'v-en', audio: null },
  versions: [
    version('en', 'hamlet', 1, {
      characters: [{ name: 'Hamlet' }],
      faq: [{ question: 'Who dies?', answer: 'Almost everyone.' }],
    }),
    version('fr', 'hamlet-fr', 1),
    version('ru', 'gamlet', 0),
  ],
  ...over,
});

const SUMMARY = {
  id: 's1',
  summary:
    '<h2>Act I</h2><p>The ghost appears to Hamlet.</p><h2>Act II</h2><p>Hamlet feigns madness.</p>',
  analysis: '<p>ANALYSIS-TEXT</p>',
  themes: '<p>THEMES-TEXT</p>',
  updatedAt: UPDATED_AT,
};

const loadPage = () => import('@/app/[lang]/book/[slug]/summary/page');

const renderPage = async (lang = 'en', slug = 'hamlet') => {
  const { default: Page } = await loadPage();
  const el = await Page({ params: Promise.resolve({ lang, slug }) });
  return render(el);
};

const metadataFor = async (lang = 'en', slug = 'hamlet') => {
  const { generateMetadata } = await loadPage();
  return generateMetadata({ params: Promise.resolve({ lang, slug }) });
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.notFound.mockImplementation(() => {
    throw new Error('NEXT_NOT_FOUND');
  });
  mocks.redirect.mockImplementation(() => {
    throw new Error('NEXT_REDIRECT');
  });
  mocks.permanentRedirect.mockImplementation(() => {
    throw new Error('NEXT_PERMANENT_REDIRECT');
  });
  mocks.pathname = '/en/book/hamlet/summary';
  mocks.resolveRetiredSlug.mockResolvedValue(null);
  mocks.getBookOverview.mockResolvedValue(makeBook());
  mocks.getPublicBookSummary.mockResolvedValue(SUMMARY);
  mocks.resolveSeo.mockResolvedValue({ meta: { robots: 'index, follow' } });
});

describe('страница пересказа: содержимое', () => {
  it('рисует пересказ версии языка страницы на сервере, без анализа и тем', async () => {
    const { container } = await renderPage();

    expect(mocks.getPublicBookSummary).toHaveBeenCalledWith('v-en');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Hamlet: Summary');
    expect(container.textContent).toContain('The ghost appears to Hamlet.');
    expect(container.textContent).not.toContain('ANALYSIS-TEXT');
    expect(container.textContent).not.toContain('THEMES-TEXT');
  });

  it('предупреждение о спойлерах и время чтения - в шапке и в сведениях о книге', async () => {
    const { container } = await renderPage();

    expect(screen.getByRole('note').textContent).toContain('Spoiler warning');
    expect(container.querySelector('header')?.textContent).toContain('1 min read');
    expect(container.querySelector('aside')?.textContent).toContain(
      'Summary reading time1 min read'
    );
  });

  it.each([
    ['es', 'Actualizado el 12 de octubre de 2026'],
    ['fr', 'Mis à jour le 12 octobre 2026'],
    ['pt', 'Atualizado em 12 de outubro de 2026'],
    ['ru', 'Обновлено 12 октября 2026 г.'],
  ])('%s: подпись редакции с датой на языке страницы', async (lang, expected) => {
    mocks.pathname = `/${lang}/book/hamlet/summary`;
    mocks.getBookOverview.mockResolvedValue(makeBook({ versions: [version(lang, 'hamlet', 1)] }));
    const { container } = await renderPage(lang);

    expect(
      container.querySelector('a[href$="/editorial-policy#who"]')?.parentElement?.textContent
    ).toContain(expected);
  });

  it('название книги с </script> не разрывает разметку', async () => {
    mocks.getBookOverview.mockResolvedValue(
      makeBook({
        versions: [
          version('en', 'hamlet', 1, { title: 'Hamlet</script><script>alert(1)</script>' }),
        ],
      })
    );
    const { container } = await renderPage();

    const scripts = [...container.querySelectorAll('script')];
    expect(scripts.every((el) => el.getAttribute('type') === 'application/ld+json')).toBe(true);
    expect(scripts.some((el) => el.innerHTML.includes('</script>'))).toBe(false);
  });

  it('подпись редакции с датой изменения и разметка Article на новом адресе', async () => {
    const { container } = await renderPage();

    const link = screen.getByRole('link', { name: 'Bibliaris Editorial Team' });
    expect(link.getAttribute('href')).toBe('/en/editorial-policy#who');
    expect(link.parentElement?.textContent).toBe(
      'Bibliaris Editorial Team · Updated October 12, 2026'
    );

    const scripts = [...container.querySelectorAll('script[type="application/ld+json"]')].map(
      (s) => JSON.parse(s.textContent ?? '{}') as Record<string, unknown>
    );
    const article = scripts.find((ld) => ld['@type'] === 'Article');
    expect(article?.url).toBe(buildLangUrl('en', '/book/hamlet/summary'));
    expect(article?.dateModified).toBe(UPDATED_AT);
    expect(scripts.some((ld) => ld['@type'] === 'BreadcrumbList')).toBe(true);
    // FAQ стоит блоком без разметки FAQPage: её нет ни здесь, ни на странице книги (U5).
    expect(scripts.some((ld) => ld['@type'] === 'FAQPage')).toBe(false);
    expect(container.textContent).toContain('Who dies?');
  });

  it('битая дата - ни даты в подписи, ни разметки Article', async () => {
    mocks.getPublicBookSummary.mockResolvedValue({ ...SUMMARY, updatedAt: 'не-дата' });
    const { container } = await renderPage();

    expect(container.textContent).not.toContain('Invalid Date');
    expect(container.innerHTML).not.toContain('"Article"');
  });

  it('оглавление по разделам h2 с якорями в тексте', async () => {
    const { container } = await renderPage();

    const toc = screen.getByRole('navigation', { name: 'Contents' });
    const hrefs = [...toc.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['#part-act-i', '#part-act-ii']);
    expect(container.querySelector('h2#part-act-i')?.textContent).toBe('Act I');
  });

  it('один раздел - оглавления нет', async () => {
    mocks.getPublicBookSummary.mockResolvedValue({
      ...SUMMARY,
      summary: '<h2>Story</h2><p>Short tale.</p>',
    });
    await renderPage();

    expect(screen.queryByRole('navigation', { name: 'Contents' })).toBeNull();
  });

  it('навигация по книге - только существующие разделы, пересказ активен', async () => {
    await renderPage();

    const nav = screen.getByRole('navigation', { name: 'Book sections' });
    const labels = [...nav.querySelectorAll('li')].map((li) => li.textContent);
    expect(labels).toEqual(['Book', 'Read', 'Summary']);
    expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe('Summary');
  });

  it('«узнать больше» - только материалы, которые у книги есть', async () => {
    await renderPage();

    const hrefs = [
      ...document.querySelectorAll('section[aria-labelledby="summary-explore"] a'),
    ].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/en/book/hamlet', '/en/book/hamlet#characters']);
  });
  // F03-2: пересказ ссылается на анализ - в навигации и в «узнать больше» (`product.md` F03 §22).
  it('анализ на языке страницы - пункт навигации и ссылка в «узнать больше»', async () => {
    mocks.getBookOverview.mockResolvedValue(
      makeBook({
        versions: [
          version('en', 'hamlet', 1, {
            _count: { chapters: 3, audioChapters: 0, summaries: 1, analyses: 1 },
          }),
        ],
      })
    );
    await renderPage();

    const nav = screen.getByRole('navigation', { name: 'Book sections' });
    expect(within(nav).getByRole('link', { name: 'Analysis' })).toHaveAttribute(
      'href',
      '/en/book/hamlet/analysis'
    );
    const hrefs = [
      ...document.querySelectorAll('section[aria-labelledby="summary-explore"] a'),
    ].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/en/book/hamlet', '/en/book/hamlet/analysis']);
    // Подпись ссылки - серверная строка анализа (`lib/i18n/analysisStrings.ts`, F03-2s).
    expect(
      document.querySelector('section[aria-labelledby="summary-explore"] a[href$="/analysis"]')
        ?.textContent
    ).toBe('Analysis and interpretation');
  });

  it('блок «читать или слушать» и «узнать больше» - по тому, что у книги есть', async () => {
    mocks.getBookOverview.mockResolvedValue(
      makeBook({
        versionIds: { text: 'v-en', audio: 'v-en' },
        versions: [
          version('en', 'hamlet', 1, {
            symbols: [{ title: 'Skull', description: 'Mortality' }],
            quotes: [{ text: 'To be' }],
          }),
        ],
      })
    );
    const { container } = await renderPage();

    const continueHrefs = [
      ...container.querySelectorAll('section[aria-labelledby="summary-continue"] a'),
    ].map((a) => a.getAttribute('href'));
    expect(continueHrefs).toEqual(['/en/book/hamlet/read', '/en/book/hamlet/listen']);
    const exploreHrefs = [
      ...container.querySelectorAll('section[aria-labelledby="summary-explore"] a'),
    ].map((a) => a.getAttribute('href'));
    expect(exploreHrefs).toEqual([
      '/en/book/hamlet',
      '/en/book/hamlet#symbols',
      '/en/book/hamlet#quotes',
    ]);
    const nav = screen.getByRole('navigation', { name: 'Book sections' });
    expect([...nav.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      'Book',
      'Read',
      'Listen',
      'Summary',
    ]);
  });

  it('h1 из редактора понижен до h2: заголовок первого уровня один, раздел в оглавлении', async () => {
    mocks.getPublicBookSummary.mockResolvedValue({
      ...SUMMARY,
      summary: '<h1>Prologue</h1><p>Night.</p><h2>Act I</h2><p>The ghost.</p>',
    });
    const { container } = await renderPage();

    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(container.querySelector('h2#part-prologue')?.textContent).toBe('Prologue');
    const toc = screen.getByRole('navigation', { name: 'Contents' });
    expect([...toc.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['Prologue', 'Act I']);
  });

  // F04-2 (`tech.md` §6): без очень краткого страница та же, что до F04. Снимок снят на коде
  // до блока «Очень кратко» - сдвиг разметки старой страницы краснеет здесь.
  it('без очень краткого HTML страницы прежний - и без полей в ответе, и с пустым brief', async () => {
    const { container, unmount } = await renderPage();
    const before = container.innerHTML;
    expect(before).toMatchSnapshot();
    unmount();

    mocks.getPublicBookSummary.mockResolvedValue({ ...SUMMARY, brief: null, briefHasText: false });
    const { container: empty } = await renderPage();
    expect(empty.innerHTML).toBe(before);
  });
});

// F04-2: блок «Очень кратко» вверху страницы (`product.md` F04 §4, §5а).
const BRIEF = '<p>A prince avenges his father and dies.</p>';

describe('страница пересказа: блок «Очень кратко»', () => {
  const withBrief = (brief: string | null, briefHasText: boolean) =>
    mocks.getPublicBookSummary.mockResolvedValue({ ...SUMMARY, brief, briefHasText });

  it('блок с якорем, своим временем чтения и h2 «Full summary» над полным текстом', async () => {
    withBrief(BRIEF, true);
    const { container } = await renderPage();

    const block = container.querySelector('section#brief');
    expect(block?.querySelector('h2')?.textContent).toBe('In brief');
    expect(block?.textContent).toContain('A prince avenges his father and dies.');
    expect(block?.textContent).toContain('1 min read');
    expect(container.querySelectorAll('#brief')).toHaveLength(1);

    const headings = [...container.querySelectorAll('article h2')].map((h) => h.textContent);
    expect(headings).toEqual(['In brief', 'Full summary', 'Act I', 'Act II']);
    // Блок - после предупреждения о спойлерах и подписи редакции.
    const spoiler = screen.getByRole('note');
    expect(spoiler.compareDocumentPosition(block!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each([
    ['es', 'En pocas palabras', 'Resumen completo'],
    ['fr', 'En bref', 'Résumé complet'],
    ['pt', 'Em poucas palavras', 'Resumo completo'],
    ['ru', 'Очень кратко', 'Полный пересказ'],
  ])('%s: подписи блоков на языке страницы', async (lang, briefTitle, fullTitle) => {
    mocks.pathname = `/${lang}/book/hamlet/summary`;
    mocks.getBookOverview.mockResolvedValue(makeBook({ versions: [version(lang, 'hamlet', 1)] }));
    withBrief(BRIEF, true);
    const { container } = await renderPage(lang);

    const headings = [...container.querySelectorAll('article h2')].map((h) => h.textContent);
    expect(headings.slice(0, 2)).toEqual([briefTitle, fullTitle]);
  });

  it('время чтения блока - по очень краткому, в шапке - по полному', async () => {
    withBrief(`<p>${'word '.repeat(920)}</p>`, true);
    const { container } = await renderPage();

    expect(container.querySelector('section#brief')?.textContent).toContain('4 min read');
    expect(container.querySelector('header')?.textContent).toContain('1 min read');
  });

  it.each([
    ['одни теги при briefHasText', '<p>&nbsp;</p>', true],
    ['briefHasText=false', BRIEF, false],
  ])('%s - ни блока, ни h2 «Full summary»', async (_name, brief, hasText) => {
    withBrief(brief, hasText);
    const { container } = await renderPage();

    expect(container.querySelector('#brief')).toBeNull();
    expect(container.textContent).not.toContain('Full summary');
    expect(container.textContent).not.toContain('In brief');
  });

  it('h1 и h2 очень краткого - без якорей и не в оглавлении, h1 на странице один', async () => {
    withBrief('<h2>Setup</h2><p>Ghost.</p><h1>Ending</h1><p>All die.</p>', true);
    const { container } = await renderPage();

    expect(container.querySelectorAll('h1')).toHaveLength(1);
    const blockHeadings = [...container.querySelectorAll('section#brief h2')];
    expect(blockHeadings.map((h) => h.textContent)).toEqual(['In brief', 'Setup', 'Ending']);
    expect(blockHeadings.slice(1).every((h) => !h.id)).toBe(true);
    const toc = screen.getByRole('navigation', { name: 'Contents' });
    expect([...toc.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
      '#part-act-i',
      '#part-act-ii',
    ]);
  });

  // §2 п.6: бэкенд сдвигает `updatedAt` строки пересказа и на правке одного очень краткого -
  // страница берёт дату из ответа и при блоке.
  it('дата «Обновлено» - из ответа и при очень кратком', async () => {
    mocks.getPublicBookSummary.mockResolvedValue({
      ...SUMMARY,
      brief: BRIEF,
      briefHasText: true,
      updatedAt: '2026-10-20T08:00:00.000Z',
    });
    await renderPage();

    const link = screen.getByRole('link', { name: 'Bibliaris Editorial Team' });
    expect(link.parentElement?.textContent).toBe(
      'Bibliaris Editorial Team · Updated October 20, 2026'
    );
  });
});

// F04-3: оглавление «Краткое содержание по главам» над полным пересказом (`product.md` F04 §4 п.4-5).
describe('страница пересказа: оглавление разделов', () => {
  const NO_CALL = 'no-call';
  const SECTIONS = [
    { id: 's-1', number: 1, title: 'Part one', readerChapter: 1, updatedAt: UPDATED_AT },
    { id: 's-2', number: 2, title: 'Part two', readerChapter: null, updatedAt: UPDATED_AT },
  ];
  const withSections = (count: number | undefined) =>
    mocks.getBookOverview.mockResolvedValue(
      makeBook({
        versions: [
          version('en', 'hamlet', 1, {
            _count: { chapters: 3, audioChapters: 0, summaries: 1, summarySections: count },
          }),
        ],
      })
    );

  it('ссылки на разделы с номерами по порядку и h2 «Full summary» без очень краткого', async () => {
    withSections(2);
    mocks.getPublicSummarySections.mockResolvedValue({ sections: SECTIONS });

    const { container } = await renderPage();

    expect(mocks.getPublicSummarySections).toHaveBeenCalledWith('v-en');
    const toc = screen.getByRole('navigation', { name: 'Chapter-by-chapter summary' });
    const items = [...toc.querySelectorAll('li')];
    expect(items.map((li) => li.getAttribute('value'))).toEqual(['1', '2']);
    expect(
      [...toc.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])
    ).toEqual([
      ['Part one', '/en/book/hamlet/summary/1'],
      ['Part two', '/en/book/hamlet/summary/2'],
    ]);
    const headings = [...container.querySelectorAll('article h2')].map((h) => h.textContent);
    expect(headings.slice(0, 2)).toEqual(['Chapter-by-chapter summary', 'Full summary']);
  });

  // Пункт без целого номера или названия дал бы ссылку `/summary/undefined` на индексируемой странице.
  it('пункты не той формы отбрасываются, остальные - ссылками', async () => {
    withSections(3);
    mocks.getPublicSummarySections.mockResolvedValue({
      sections: [
        SECTIONS[0],
        { id: 'x', title: 'No number' },
        { id: 'y', number: 3 },
        { id: 'z', number: 0, title: 'Zero' },
        { id: 'w', number: -2, title: 'Negative' },
        { id: 'd', number: 1, title: 'Duplicate of 1' },
      ],
    });

    await renderPage();

    const toc = screen.getByRole('navigation', { name: 'Chapter-by-chapter summary' });
    expect([...toc.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
      '/en/book/hamlet/summary/1',
    ]);
  });

  it('один раздел - оглавление тоже есть', async () => {
    withSections(1);
    mocks.getPublicSummarySections.mockResolvedValue({ sections: SECTIONS.slice(0, 1) });

    await renderPage();

    const toc = screen.getByRole('navigation', { name: 'Chapter-by-chapter summary' });
    expect(toc.querySelectorAll('a')).toHaveLength(1);
  });

  it.each([
    ['счётчик 0 - без запроса', 0, NO_CALL],
    ['счётчика нет (до выката бэкенда) - без запроса', undefined, NO_CALL],
    ['пустой список (претензия) - без оглавления', 2, { sections: [] }],
    ['отказ списка - без оглавления, страница открыта', 2, new Error('down')],
    ['ответ без поля sections - без оглавления, страница открыта', 2, {}],
    ['пустое тело - без оглавления, страница открыта', 2, null],
  ])('%s', async (_name, count, answer) => {
    withSections(count);
    if (answer instanceof Error) mocks.getPublicSummarySections.mockRejectedValue(answer);
    else mocks.getPublicSummarySections.mockResolvedValue(answer);

    const { container } = await renderPage();

    if (answer === NO_CALL) expect(mocks.getPublicSummarySections).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain('Chapter-by-chapter summary');
    expect(container.textContent).not.toContain('Full summary');
    expect(container.textContent).toContain('The ghost appears to Hamlet.');
  });
});

describe('страница пересказа: 404 и отказы', () => {
  it('язык без пересказа - 404, пересказ другого языка не подставляется', async () => {
    mocks.pathname = '/ru/book/gamlet/summary';
    mocks.getBookOverview.mockResolvedValue(makeBook({ slug: 'gamlet' }));

    await expect(renderPage('ru', 'gamlet')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mocks.getPublicBookSummary).not.toHaveBeenCalled();
  });

  it('пересказа нет в ответе - 404', async () => {
    mocks.getPublicBookSummary.mockResolvedValue(null);

    await expect(renderPage()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('пересказ без видимого текста - 404', async () => {
    mocks.getPublicBookSummary.mockResolvedValue({ ...SUMMARY, summary: '<p>&nbsp;</p>' });

    await expect(renderPage()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('сбой ручки пересказа - наверх (5xx), а не 404', async () => {
    mocks.getPublicBookSummary.mockRejectedValue(
      new ApiError({ message: 'Too many requests', statusCode: 429 })
    );

    await expect(renderPage()).rejects.toThrow('Too many requests');
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  // 🔴 Неизвестное - не «нет пересказа»: иначе сужение белого списка на бэкенде похоронило бы
  // весь раздел под кэшируемым 404 при зелёных тестах.
  it('нет поля versions - отказ, а не 404', async () => {
    mocks.getBookOverview.mockResolvedValue(makeBook({ versions: undefined }));

    await expect(renderPage()).rejects.toThrow(/carries no versions array/);
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it('нет счётчика пересказов у версии языка - отказ, а не 404', async () => {
    mocks.getBookOverview.mockResolvedValue(
      makeBook({ versions: [{ ...version('en', 'hamlet', 1), _count: undefined }] })
    );

    await expect(renderPage()).rejects.toThrow(/carries no summary count/);
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it('книги нет - 404, переименованная - 308 на пересказ преемника', async () => {
    mocks.getBookOverview.mockRejectedValue(
      new ApiError({ message: 'Not found', statusCode: 404 })
    );
    await expect(renderPage('en', 'never')).rejects.toThrow('NEXT_NOT_FOUND');

    mocks.resolveRetiredSlug.mockResolvedValue('hamlet-new');
    await expect(renderPage('en', 'hamlet-old')).rejects.toThrow('NEXT_PERMANENT_REDIRECT');
    expect(mocks.permanentRedirect).toHaveBeenCalledWith('/en/book/hamlet-new/summary');
  });

  it('неканонический слаг - 307 на канонический адрес пересказа', async () => {
    await expect(renderPage('en', 'hamlet-other')).rejects.toThrow('NEXT_REDIRECT');
    expect(mocks.redirect).toHaveBeenCalledWith('/en/book/hamlet/summary');
  });
  it('ручка пересказа ответила 404 - страница 404', async () => {
    mocks.getPublicBookSummary.mockRejectedValue(
      new ApiError({ message: 'Not found', statusCode: 404 })
    );

    await expect(renderPage()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('в ответе нет поля summary - отказ, а не 404', async () => {
    mocks.getPublicBookSummary.mockResolvedValue({ id: 's1', updatedAt: UPDATED_AT });

    await expect(renderPage()).rejects.toThrow(/carries no summary text/);
    expect(mocks.notFound).not.toHaveBeenCalled();
  });
});

describe('страница пересказа: метаданные', () => {
  it('свой title, описание из текста, canonical на себя, hreflang только языков с пересказом', async () => {
    const meta = await metadataFor();

    expect(meta.title).toBe('Hamlet Summary | Bibliaris');
    expect(meta.description).toBe('The ghost appears to Hamlet. Hamlet feigns madness.');
    expect(meta.robots).toBeUndefined();
    expect(meta.alternates?.canonical).toBe(buildLangUrl('en', '/book/hamlet/summary'));
    expect(meta.alternates?.languages).toEqual({
      en: buildLangUrl('en', '/book/hamlet/summary'),
      fr: buildLangUrl('fr', '/book/hamlet-fr/summary'),
      'x-default': buildLangUrl('en', '/book/hamlet/summary'),
    });
  });

  it('есть очень краткий - описание, og и twitter из него, без тегов, до 160 знаков', async () => {
    mocks.getPublicBookSummary.mockResolvedValue({
      ...SUMMARY,
      brief: `<h2>Plot</h2><p>${'Hamlet avenges his father. '.repeat(10)}</p>`,
      briefHasText: true,
    });
    const meta = await metadataFor();

    expect(meta.description).toMatch(/^Hamlet avenges his father\./);
    expect(String(meta.description).length).toBeLessThanOrEqual(160);
    expect(meta.description).not.toContain('Plot');
    expect(meta.openGraph?.description).toBe(meta.description);
    expect(meta.twitter?.description).toBe(meta.description);
  });

  it('очень краткий из одних заголовков - блок есть, описание из полного', async () => {
    mocks.getPublicBookSummary.mockResolvedValue({
      ...SUMMARY,
      brief: '<h2>Setup</h2>',
      briefHasText: true,
    });

    expect((await metadataFor()).description).toBe(
      'The ghost appears to Hamlet. Hamlet feigns madness.'
    );
  });

  it('очень краткий без видимого текста - описание из полного', async () => {
    mocks.getPublicBookSummary.mockResolvedValue({
      ...SUMMARY,
      brief: '<p>&nbsp;</p>',
      briefHasText: true,
    });

    expect((await metadataFor()).description).toBe(
      'The ghost appears to Hamlet. Hamlet feigns madness.'
    );
  });

  // Правило поля Robots - общая `robotsHasNoindex` (F04-3), как у бэкенда: токен, а не подстрока.
  it.each(['noindex, follow', 'none', 'googlebot: noindex'])(
    'книга закрыта редактором (%s) - пересказ тоже noindex и без hreflang',
    async (robots) => {
      mocks.resolveSeo.mockResolvedValue({ meta: { robots } });
      const meta = await metadataFor();

      expect(meta.robots).toEqual({ index: false, follow: true });
      expect(meta.alternates?.languages).toBeUndefined();
    }
  );

  it('max-image-preview:none пересказ не закрывает', async () => {
    mocks.resolveSeo.mockResolvedValue({ meta: { robots: 'index, max-image-preview:none' } });
    expect((await metadataFor()).robots).toBeUndefined();
  });

  it('пересказа нет - noindex', async () => {
    mocks.getPublicBookSummary.mockResolvedValue(null);

    expect((await metadataFor()).robots).toEqual({ index: false, follow: true });
  });

  it('сбой API - наверх (5xx), noindex не угадывается', async () => {
    mocks.getBookOverview.mockRejectedValue(
      new ApiError({ message: 'Too many requests', statusCode: 429 })
    );

    await expect(metadataFor()).rejects.toThrow('Too many requests');
  });
  it('книги нет (404 API) - noindex, без 5xx', async () => {
    mocks.getBookOverview.mockRejectedValue(
      new ApiError({ message: 'Not found', statusCode: 404 })
    );

    expect((await metadataFor()).robots).toEqual({ index: false, follow: true });
  });

  it('openGraph: статья, свой адрес, обложка с подписью версии', async () => {
    mocks.getBookOverview.mockResolvedValue(
      makeBook({
        coverUrl: 'https://media.example.com/c.jpg',
        versions: [version('en', 'hamlet', 1, { coverAlt: 'Hamlet cover' })],
      })
    );
    const meta = await metadataFor();

    expect(meta.openGraph).toMatchObject({
      type: 'article',
      url: buildLangUrl('en', '/book/hamlet/summary'),
      images: [{ url: 'https://media.example.com/c.jpg', alt: 'Hamlet cover' }],
    });
  });
});

// F08-3b: пункт «Мир книги» в навигации пересказа (`summaryBookContext`) - по счётчику мира версии.
describe('страница пересказа: пункт «Мир книги»', () => {
  it('есть публичные сущности - пункт ведёт на /wiki', async () => {
    mocks.getBookOverview.mockResolvedValue(
      makeBook({
        versions: [
          version('en', 'hamlet', 1, {
            _count: { chapters: 3, audioChapters: 0, summaries: 1, worldEntities: 3 },
          }),
        ],
      })
    );
    await renderPage();
    const nav = screen.getByRole('navigation', { name: 'Book sections' });
    expect(within(nav).getByRole('link', { name: 'Book world' })).toHaveAttribute(
      'href',
      '/en/book/hamlet/wiki'
    );
  });

  it('счётчика мира нет - пункта нет', async () => {
    await renderPage();
    const nav = screen.getByRole('navigation', { name: 'Book sections' });
    expect(within(nav).queryByRole('link', { name: 'Book world' })).toBeNull();
  });
});

// F08-5: перелинковка пересказа - первое упоминание героя со страницей ссылкой, блок «Герои книги».
describe('страница пересказа: перелинковка мира (F08-5)', () => {
  const worldEntity = (key: string, name: string, forms: string[], extra = {}) => ({
    key,
    type: 'character',
    name,
    role: 'main',
    short: null,
    hasCore: true,
    isIndexable: true,
    mentionFirst: 1,
    updatedAt: UPDATED_AT,
    forms,
    ...extra,
  });
  const withWorld = () =>
    mocks.getBookOverview.mockResolvedValue(
      makeBook({
        versions: [
          version('en', 'hamlet', 1, {
            _count: { chapters: 3, audioChapters: 0, summaries: 1, worldEntities: 2 },
          }),
        ],
      })
    );

  beforeEach(() => {
    withWorld();
    mocks.getPublicBookWorld.mockReset();
    mocks.getPublicBookWorld.mockResolvedValue({
      language: 'en',
      alternates: [],
      entities: [
        worldEntity('hamlet', 'Hamlet', ['Hamlet']),
        worldEntity('ghost', 'Ghost', ['Ghost'], { role: null, hasCore: false }),
      ],
    });
  });

  it('первое упоминание - ссылка на страницу героя, второе остаётся текстом', async () => {
    await renderPage();
    const article = screen.getByRole('article');
    const links = within(article).getAllByRole('link', { name: 'Hamlet' });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', '/en/book/hamlet/wiki/hamlet');
    expect(article.textContent).toContain('Hamlet feigns madness.');
  });

  it('герой без ядра ссылкой не становится', async () => {
    // С заглавной: строчное «ghost» ссылкой не стало бы и у героя со страницей (Q11).
    mocks.getPublicBookSummary.mockResolvedValue({
      ...SUMMARY,
      summary: '<h2>Act I</h2><p>The Ghost appears to Hamlet.</p>',
    });
    await renderPage();
    expect(screen.getByRole('article').textContent).toContain('The Ghost appears');
    expect(within(screen.getByRole('article')).queryByRole('link', { name: 'Ghost' })).toBeNull();
  });

  it('блок «Герои книги» ведёт на страницу героя', async () => {
    await renderPage();
    const block = screen
      .getByRole('heading', { name: 'Characters in this book' })
      .closest('section')!;
    expect(within(block).getByRole('link', { name: 'Hamlet' })).toHaveAttribute(
      'href',
      '/en/book/hamlet/wiki/hamlet'
    );
  });

  it('сбой списка мира: страница остаётся, ссылок и блока нет', async () => {
    resetDegradedCounters();
    mocks.getPublicBookWorld.mockRejectedValue(new ApiError({ message: 'boom', statusCode: 500 }));
    await renderPage();
    expect(within(screen.getByRole('article')).queryByRole('link', { name: 'Hamlet' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Characters in this book' })).toBeNull();
    // Выпавший блок посчитан в журнале деградаций, а не только в логе ошибок.
    expect(degradedCounters()['book-world-links:bundle-unreadable:dropped-block']).toBe(1);
    // Счётчик страниц `/wiki` не задет: у блока ссылок свой (T228).
    expect(Object.keys(degradedCounters()).filter((k) => k.startsWith('book-world:'))).toEqual([]);
  });

  it.each([404, 451])('список мира %i - тихо: без ссылок, без счёта деградаций', async (code) => {
    resetDegradedCounters();
    mocks.getPublicBookWorld.mockRejectedValue(new ApiError({ message: 'x', statusCode: code }));
    await renderPage();
    expect(within(screen.getByRole('article')).queryByRole('link', { name: 'Hamlet' })).toBeNull();
    expect(degradedCounters()['book-world-links:bundle-unreadable:dropped-block']).toBeUndefined();
  });

  it('ответ списка мира без entities - не «мира нет», а деградация в журнале', async () => {
    resetDegradedCounters();
    mocks.getPublicBookWorld.mockResolvedValue({ language: 'en', alternates: [] });
    await renderPage();
    expect(within(screen.getByRole('article')).queryByRole('link', { name: 'Hamlet' })).toBeNull();
    expect(degradedCounters()['book-world-links:bundle-unreadable:dropped-block']).toBe(1);
  });

  it('список мира запрашивается, не дожидаясь пересказа', async () => {
    let worldFirst = false;
    mocks.getPublicBookSummary.mockImplementation(async () => {
      worldFirst = mocks.getPublicBookWorld.mock.calls.length > 0;
      return SUMMARY;
    });
    await renderPage();
    expect(worldFirst).toBe(true);
  });

  it('снимок до и после: статья с миром без ссылок мира равна статье без мира', async () => {
    const first = await renderPage();
    const withLinks = first.container.querySelector('article')!.innerHTML;
    first.unmount();
    mocks.getBookOverview.mockResolvedValue(makeBook());
    const plain = (await renderPage()).container.querySelector('article')!.innerHTML;

    // Текст пересказа на месте: заголовок с якорем и имя героя.
    expect(plain).toMatch(/<h2 id="part-[^"]+">Act I<\/h2>/);
    expect(plain).toContain('The ghost appears to Hamlet.');
    expect(withLinks).toContain('<a href="/en/book/hamlet/wiki/hamlet"');
    const stripped = withLinks.replace(
      /<a href="\/en\/book\/[^"]+\/wiki\/[^"]+"[^>]*>([^<]*)<\/a>/g,
      '$1'
    );
    expect(stripped).toBe(plain);
  });

  it('у версии нет мира по счётчику - список не запрашивается', async () => {
    mocks.getBookOverview.mockResolvedValue(makeBook());
    await renderPage();
    expect(mocks.getPublicBookWorld).not.toHaveBeenCalled();
  });
});
