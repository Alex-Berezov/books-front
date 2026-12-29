import { test, expect } from '@playwright/test';
import { layoutMaxWidthMd } from './layoutTokens';

/**
 * Приёмка «Мира книги» в настоящем браузере (`F08-3b`, `batches.md` F08-3 «Посадка», `product.md`
 * §3-§5, §16). Идёт против бэкенда с засеянной базой: книги приёмки заводит
 * `books/prisma/seed-world.ts` - служебные, с главами 1-3, `en` и `ru`:
 *
 * - `world-acceptance` - герои `anna-lark` (полный, `en` и `ru`), `tom-reed` (минимальный),
 *   `mira-vale` (`isIndexable=false`); 404 - `ned-fox` (скрыт), `sam-holt` (не прочитан),
 *   `lou-grey` (без ядра). У `en` есть аудиоглава 1, у главы 2 аудио нет;
 * - `anna-lark--tom-reed` (в `world-acceptance`) - пара героев `F08-8c`, только `en`, `isListed=true`:
 *   «коротко», четыре строки сравнения (Work, At the bridge, At the end, Who leads), общие главы 1-3,
 *   связи, различия, одна цитата Анны о Томе (глава 3), вывод, один вопрос; на `ru` пары нет - 404;
 * - `brass-compass` (предмет, связь с `anna-lark`), `high-water` (понятие), `night-crossing` (событие,
 *   сцены в главах 2 и 3, герой `anna-lark`) в `world-acceptance` - `F08-13c`, только `en`;
 * - `world-acceptance-noindex` - редакторский `noindex` книги: мир есть, но закрыт от индекса;
 * - `world-acceptance-hidden` - сущность скрыта: `/wiki` - 404;
 * - приёмка фичи (`F08-15`, `product.md` §19, решения арбитра `F08 | F08-15` В1-В7): у `anna-lark`
 *   принятая иллюстрация и на `ru` все блоки (на `ru` есть и `tom-reed` - связь и сосед); у `world-acceptance`
 *   пересказ `en` (имя Анны в заголовке и дважды в абзаце, Тома - впервые в цитате; Lou Grey, Sam Holt, Ned Fox -
 *   текстом); `world-acceptance-nochapters` - версия без глав, герой с текстом ядра - 404 (§3);
 *   `world-acceptance-long` - 25 глав с номерами 1-4 и 6-26, герой `kit-moss` во всех, кроме 13.
 *
 * ⚠️ Слаги и тексты живут в сиде бэкенда (образ `ghcr.io/alex-berezov/books:latest`). Переименуешь
 * там - поправь здесь. Спека не пропускается, когда сида в образе ещё нет: красный прогон - сигнал,
 * что образ без `F08-3a`.
 */

const SLUG = {
  book: 'world-acceptance',
  noindex: 'world-acceptance-noindex',
  hidden: 'world-acceptance-hidden',
  noChapters: 'world-acceptance-nochapters',
  long: 'world-acceptance-long',
} as const;

const wikiUrl = (lang: string, slug: string) => `/${lang}/book/${slug}/wiki`;
const entityUrl = (lang: string, slug: string, key: string) => `${wikiUrl(lang, slug)}/${key}`;

const hreflangs = (page: import('@playwright/test').Page) =>
  page
    .locator('link[rel="alternate"][hreflang]')
    .evaluateAll((links) => links.map((l) => l.getAttribute('hreflang') ?? '').sort());

const robots = (page: import('@playwright/test').Page) =>
  page
    .locator('meta[name="robots"]')
    .evaluateAll((metas) => metas.map((m) => m.getAttribute('content') ?? ''));

/** Горизонтальная прокрутка страницы в пикселях: больше нуля - страница шире экрана. */
const horizontalOverflow = (page: import('@playwright/test').Page) =>
  page.evaluate(() =>
    Math.max(
      document.documentElement.scrollWidth - document.documentElement.clientWidth,
      document.body.scrollWidth - document.documentElement.clientWidth
    )
  );

test.describe('Book world: general page (F08-3b, §4)', () => {
  test('en: h1, public heroes as cards with links, hidden ones absent', async ({ page }) => {
    await page.goto(wikiUrl('en', SLUG.book));

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'World Acceptance: characters, places and world of the book'
    );
    for (const name of ['Anna Lark', 'Tom Reed', 'Mira Vale']) {
      await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
    }
    for (const name of ['Ned Fox', 'Sam Holt', 'Lou Grey']) {
      await expect(page.getByText(name)).toHaveCount(0);
    }
    await expect(page.getByRole('link', { name: 'Anna Lark', exact: true })).toHaveAttribute(
      'href',
      entityUrl('en', SLUG.book, 'anna-lark')
    );
    await expect(page.getByRole('link', { name: 'Bibliaris Editorial Team' })).toHaveAttribute(
      'href',
      '/en/editorial-policy#world'
    );
  });

  test('ru: h1 by the Russian formula, only the heroes that exist in ru', async ({ page }) => {
    await page.goto(wikiUrl('ru', SLUG.book));

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      '«Приёмка мира книги»: мир книги — герои, места и понятия'
    );
    await expect(page.getByRole('link', { name: 'Анна Ларк', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Том Рид', exact: true })).toBeVisible();
    await expect(page.getByText('Tom Reed')).toHaveCount(0);
  });

  test('the page is indexable and its hreflang lists exactly the two languages', async ({
    page,
  }) => {
    await page.goto(wikiUrl('en', SLUG.book));
    expect((await robots(page)).join(',')).not.toContain('noindex');
    expect(await hreflangs(page)).toEqual(['en', 'ru', 'x-default']);
  });

  // Вход в мир проверяется со страницы книги: серверная ссылка с развёрнутой подписью ведёт на
  // общую страницу (у книг сида нет анализа; пересказ `en` - только у `world-acceptance`, `F08-15`).
  test('the book page links to the book world', async ({ page }) => {
    await page.goto(`/en/book/${SLUG.book}`);
    await expect(
      page.getByRole('link', { name: 'Explore the world of World Acceptance', exact: true })
    ).toHaveAttribute('href', wikiUrl('en', SLUG.book));
  });

  test('text is in the server HTML', async ({ request }) => {
    const html = await (await request.get(wikiUrl('en', SLUG.book))).text();
    expect(html).toContain('A young mapmaker who leads the crossing.');
  });

  test('a book whose only entity is hidden answers 404', async ({ page }) => {
    const response = await page.goto(wikiUrl('en', SLUG.hidden));
    expect(response?.status()).toBe(404);
  });

  test('the editorial noindex of the book closes the world: noindex, follow, no hreflang', async ({
    page,
  }) => {
    const response = await page.goto(wikiUrl('en', SLUG.noindex));
    expect(response?.status()).toBe(200);
    const content = (await robots(page)).join(',');
    expect(content).toContain('noindex');
    expect(content).toContain('follow');
    expect(await hreflangs(page)).toEqual([]);
  });
});

test.describe('Book world: hero page (F08-3b, §5)', () => {
  test('full hero: h1, blocks in order, TOC equals the h2 list', async ({ page }) => {
    await page.goto(entityUrl('en', SLUG.book, 'anna-lark'));

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Anna Lark in World Acceptance: character analysis'
    );
    // Порядок §5 точным списком: у полного героя сида есть все блоки (`seed-world.ts`). Только
    // содержимое страницы: у подвала сайта свой скрытый h2 «Footer navigation» (`Footer.tsx`).
    const h2 = (
      await page.locator('main').getByRole('heading', { level: 2 }).allTextContents()
    ).filter((title) => title !== 'Bibliaris Editorial Team');
    expect(h2).toEqual([
      'About the character',
      'In brief',
      'Presence across the chapters',
      'Appearance',
      'Character',
      'Character path',
      'Key scenes',
      'Relationships',
      'Quotes',
      'The character in criticism',
      'Prototypes',
      'On screen and stage',
      'Sources',
      'Questions about Anna Lark',
      'Next',
    ]);
    const toc = await page
      .locator('nav[aria-labelledby="world-toc-title"] a')
      .evaluateAll((links) => links.map((a) => a.textContent));
    expect(toc).toEqual(h2);
  });

  test('scenes: "Read the scene" on both, "Listen" only where an audio chapter exists', async ({
    page,
  }) => {
    await page.goto(entityUrl('en', SLUG.book, 'anna-lark'));

    const scenes = page.locator('#scenes');
    await expect(scenes.getByRole('link', { name: 'Read the scene' })).toHaveCount(2);
    await expect(scenes.getByRole('link', { name: 'Listen' })).toHaveCount(1);
    // «Слушать» ведёт в плеер на аудиоглаву с тем же номером (решение `F08 | F08-3` Q6).
    await expect(
      scenes.locator('li', { hasText: 'The map' }).getByRole('link', { name: 'Listen' })
    ).toHaveAttribute('href', `/en/book/${SLUG.book}/listen?chapter=1`);
    await expect(
      scenes.locator('li', { hasText: 'The bridge' }).getByRole('link', { name: 'Listen' })
    ).toHaveCount(0);
    // Абзац сцены считает бэкенд из присутствия (`books/prisma/seed-world.ts`, `MENTIONS_EN`): у
    // героя в главе 1 это абзац 1 (`F08-10a`).
    await expect(scenes.getByRole('link', { name: 'Read the scene' }).first()).toHaveAttribute(
      'href',
      `/en/book/${SLUG.book}/read?chapter=1&p=1`
    );
  });

  // Читалка снимает `?chapter` и `&p` с адреса, как только открыла главу (`useLinkedChapter`),
  // поэтому ждём адрес уже без параметров, а главу и абзац проверяем по содержимому
  // (`books/prisma/seed-world.ts`: «Chapter 1», абзац 1 главы 1 - первая форма имени героя).
  test('a scene link opens that chapter in the reader on the scene paragraph', async ({ page }) => {
    await page.goto(entityUrl('en', SLUG.book, 'anna-lark'));
    await page.locator('#scenes').getByRole('link', { name: 'Read the scene' }).first().click();
    await expect(page).toHaveURL(new RegExp(`/en/book/${SLUG.book}/read$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Chapter 1');
    await expect(page.locator('[class*="linkedParagraph"]')).toHaveText(
      'Anna Lark opened the old map at dawn.'
    );
  });

  test('"Listen" opens the player on the audio chapter of the scene', async ({ page }) => {
    await page.goto(entityUrl('en', SLUG.book, 'anna-lark'));
    await page
      .locator('#scenes li', { hasText: 'The map' })
      .getByRole('link', { name: 'Listen' })
      .click();
    await expect(page).toHaveURL(new RegExp(`/en/book/${SLUG.book}/listen$`));
    await expect(page.getByText('Chapter 1', { exact: true })).toBeVisible();
  });

  test('the spoiler tag is only on the stage from the last third', async ({ page }) => {
    await page.goto(entityUrl('en', SLUG.book, 'anna-lark'));
    const tags = page.locator('#path').getByText('Spoiler', { exact: true });
    await expect(tags).toHaveCount(1);
    await expect(page.locator('#path li', { hasText: 'The end' }).getByText('Spoiler')).toHaveCount(
      1
    );
  });

  test('presence strip: a cell per chapter and the "Chapters: 1–3" caption', async ({ page }) => {
    await page.goto(entityUrl('en', SLUG.book, 'anna-lark'));
    await expect(page.locator('#presence ol > li')).toHaveCount(3);
    await expect(page.locator('#presence')).toContainText('Chapters: 1–3');
  });

  test('hreflang equals the two languages of the page; a ru page exists', async ({ page }) => {
    await page.goto(entityUrl('en', SLUG.book, 'anna-lark'));
    expect(await hreflangs(page)).toEqual(['en', 'ru', 'x-default']);

    const ru = await page.goto(entityUrl('ru', SLUG.book, 'anna-lark'));
    expect(ru?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Анна Ларк в книге «Приёмка мира книги»: характеристика героя'
    );
  });

  test('minimal hero: blocks without data have neither heading nor TOC item', async ({ page }) => {
    await page.goto(entityUrl('en', SLUG.book, 'tom-reed'));

    const h2 = await page.locator('main').getByRole('heading', { level: 2 }).allTextContents();
    // «Коротко» - часть ядра (§3): без него страницы нет, и пустой список не засчитывается за успех.
    expect(h2).toContain('In brief');
    for (const absent of ['Appearance', 'Sources', 'On screen and stage', 'Prototypes']) {
      expect(h2).not.toContain(absent);
    }
    await expect(page.locator('#faq')).toHaveCount(0);
  });

  test('isIndexable=false: the page is open but noindex, follow and without hreflang', async ({
    page,
  }) => {
    const response = await page.goto(entityUrl('en', SLUG.book, 'mira-vale'));
    expect(response?.status()).toBe(200);
    const content = (await robots(page)).join(',');
    expect(content).toContain('noindex');
    expect(await hreflangs(page)).toEqual([]);
  });

  for (const key of ['ned-fox', 'sam-holt', 'lou-grey', 'nobody-here']) {
    test(`no page for "${key}": 404`, async ({ page }) => {
      const response = await page.goto(entityUrl('en', SLUG.book, key));
      expect(response?.status()).toBe(404);
    });
  }

  test('a key outside the format answers 404', async ({ page }) => {
    const response = await page.goto(entityUrl('en', SLUG.book, 'Bad_Key'));
    expect(response?.status()).toBe(404);
  });

  test('a page of a book with the editorial noindex is noindex, follow', async ({ page }) => {
    const response = await page.goto(entityUrl('en', SLUG.noindex, 'anna-lark'));
    expect(response?.status()).toBe(200);
    expect((await robots(page)).join(',')).toContain('noindex');
    expect(await hreflangs(page)).toEqual([]);
  });
});

const PAIR = 'anna-lark--tom-reed';

test.describe('Book world: pair page (F08-8c, §6)', () => {
  test('h1, blocks in order, TOC equals the h2 list', async ({ page }) => {
    const response = await page.goto(entityUrl('en', SLUG.book, PAIR));
    expect(response?.status()).toBe(200);

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Anna Lark and Tom Reed: character comparison'
    );
    const h2 = (
      await page.locator('main').getByRole('heading', { level: 2 }).allTextContents()
    ).filter((title) => title !== 'Bibliaris Editorial Team');
    expect(h2).toEqual([
      'In brief',
      'Comparison',
      'Chapters they share',
      'What connects them',
      'What sets them apart',
      'Quotes about each other',
      'Conclusion',
      'Questions about Anna Lark and Tom Reed',
      'The characters',
    ]);
    const toc = await page
      .locator('nav[aria-labelledby="world-toc-title"] a')
      .evaluateAll((links) => links.map((a) => a.textContent));
    expect(toc).toEqual(h2);
  });

  test('comparison table: a row per feature, both heroes as columns, chapters open the reader', async ({
    page,
  }) => {
    await page.goto(entityUrl('en', SLUG.book, PAIR));
    const table = page.locator('#compare table');
    await expect(table.getByRole('columnheader')).toHaveText(['Feature', 'Anna Lark', 'Tom Reed']);
    await expect(table.locator('tbody tr')).toHaveCount(4);
    await expect(table.getByRole('rowheader', { name: 'Work' })).toBeVisible();
    await expect(table.getByRole('link', { name: 'Chapter 1' }).first()).toHaveAttribute(
      'href',
      `/en/book/${SLUG.book}/read?chapter=1`
    );
  });

  test('shared chapters, quote about each other and links to both heroes', async ({ page }) => {
    await page.goto(entityUrl('en', SLUG.book, PAIR));
    await expect(page.locator('#shared-chapters')).toContainText('Chapters: 1–3');
    await expect(page.locator('#quotes')).toContainText('Anna Lark → Tom Reed');
    const next = page.locator('#next');
    await expect(next.getByRole('link', { name: 'Anna Lark', exact: true })).toHaveAttribute(
      'href',
      entityUrl('en', SLUG.book, 'anna-lark')
    );
    await expect(next.getByRole('link', { name: 'Tom Reed', exact: true })).toHaveAttribute(
      'href',
      entityUrl('en', SLUG.book, 'tom-reed')
    );
  });

  test('text is in the server HTML and the page is indexable', async ({ page, request }) => {
    const html = await (await request.get(entityUrl('en', SLUG.book, PAIR))).text();
    expect(html).toContain('Service text: the crossing binds them.');
    await page.goto(entityUrl('en', SLUG.book, PAIR));
    expect((await robots(page)).join(',')).not.toContain('noindex');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      new RegExp(`/en/book/${SLUG.book}/wiki/${PAIR}$`)
    );
  });

  test('the hero page links to the pair from its own row in the relationships', async ({
    page,
  }) => {
    await page.goto(entityUrl('en', SLUG.book, 'anna-lark'));
    const link = page.locator('#relations').getByRole('link', { name: /^Compare / });
    await expect(link).toHaveCount(1);
    await expect(link).toHaveText('Compare Anna Lark and Tom Reed');
    await expect(link).toHaveAttribute('href', entityUrl('en', SLUG.book, PAIR));
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/wiki/${PAIR}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Anna Lark and Tom Reed: character comparison'
    );
  });

  test('the partner page links to the same pair (key in alphabetical order)', async ({ page }) => {
    await page.goto(entityUrl('en', SLUG.book, 'tom-reed'));
    // Публичная пара героя - своей строкой «Отношений», ровно одна, с теми же именами в порядке ключа.
    const links = page.locator('#relations').getByRole('link', { name: /^Compare / });
    await expect(links).toHaveCount(1);
    await expect(links).toHaveText('Compare Anna Lark and Tom Reed');
    await expect(links).toHaveAttribute('href', entityUrl('en', SLUG.book, PAIR));
  });

  test('the pair is not among the heroes of the general page and the book page', async ({
    page,
  }) => {
    await page.goto(wikiUrl('en', SLUG.book));
    await expect(page.locator('#characters a[href$="--tom-reed"]')).toHaveCount(0);
    await expect(page.locator(`a[href$="/wiki/${PAIR}"]`)).toHaveCount(0);
    await page.goto(`/en/book/${SLUG.book}`);
    await expect(page.locator(`a[href$="/wiki/${PAIR}"]`)).toHaveCount(0);
  });

  test('no ru page: the pair exists only in en', async ({ page }) => {
    const response = await page.goto(entityUrl('ru', SLUG.book, PAIR));
    expect(response?.status()).toBe(404);
  });

  // Итог адреса, а не ветка: 404 отдаёт бэкенд или страница (`canonicalPairMembers`); ветку фронта
  // держит `__tests__/app/bookWorldPairPage.test.tsx` (неканонический ключ при ответе ручки).
  test('the key not in alphabetical order answers 404', async ({ page }) => {
    const response = await page.goto(entityUrl('en', SLUG.book, 'tom-reed--anna-lark'));
    expect(response?.status()).toBe(404);
  });
});

test.describe('Book world: phone width (F08-3b, §1 п.8)', () => {
  test.use({ viewport: { width: 375, height: 800 } });

  test('pair page: the table is stacked, each cell is labelled with its hero', async ({ page }) => {
    await page.goto(entityUrl('en', SLUG.book, PAIR));
    const cell = page.locator('#compare tbody tr').first().locator('td').first();
    await expect(cell).toBeVisible();
    expect(await cell.evaluate((td) => getComputedStyle(td).display)).toBe('block');
    expect(await cell.getAttribute('data-label')).toBe('Anna Lark');
    // Шапка таблицы на узком экране скрыта приёмом sr-only: глазу её нет (не больше 1×1 px) - подпись
    // героя в самой ячейке; для чтения с экрана она остаётся - заголовки столбцов в дереве доступности.
    // Способ скрытия (clip, clip-path) не утверждается: проверяется итог. `toBeInViewport` этого не видит.
    const thead = page.locator('#compare thead');
    const box = await thead.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.width ?? Infinity).toBeLessThanOrEqual(1);
    expect(box?.height ?? Infinity).toBeLessThanOrEqual(1);
    const table = page.locator('#compare table');
    for (const name of ['Anna Lark', 'Tom Reed']) {
      await expect(table.getByRole('columnheader', { name, exact: true })).toHaveCount(1);
    }
  });

  for (const [name, url] of [
    ['general page', wikiUrl('en', SLUG.book)],
    ['hero page', entityUrl('en', SLUG.book, 'anna-lark')],
    ['pair page', entityUrl('en', SLUG.book, PAIR)],
    ['place page', entityUrl('en', SLUG.book, 'salt-quay')],
    ['real place page with a map', entityUrl('en', SLUG.book, 'london')],
  ] as const) {
    test(`${name}: no horizontal scroll`, async ({ page }) => {
      await page.goto(url);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });
  }
});

test.describe('Book world: places at phone width (F08-12c-2, decision F08 | F08-12c R2)', () => {
  test.use({ viewport: { width: 375, height: 800 } });

  test('place page: h1, location and scenes are visible', async ({ page }) => {
    await page.goto(entityUrl('en', SLUG.book, 'salt-quay'));
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Salt Quay');
    const brief = page.locator('#in-brief');
    await expect(
      brief.getByText('Below the bridge, on the near bank', { exact: true })
    ).toBeVisible();
    await expect(page.getByText('The empty quay', { exact: true })).toHaveCount(1);
  });

  test('general page: the place is listed with a link to its page', async ({ page }) => {
    await page.goto(wikiUrl('en', SLUG.book));
    const link = page.getByRole('link', { name: 'Salt Quay', exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', entityUrl('en', SLUG.book, 'salt-quay'));
  });
});

// Внутренняя ширина контейнера страницы мира (без padding) - с ней сверяются ширины разделов.
const containerWidth = (page: import('@playwright/test').Page) =>
  page.locator('[class*="wikiPage"] > [class*="container"]').evaluate((el) => {
    const css = getComputedStyle(el);
    return Math.round(el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight));
  });

// T255: правой колонки у «Мира книги» нет, как у анализа (T249) - разделы шириной с контейнер,
// при переходе с анализа ширина не прыгает; карта держит свой предел `$layout-max-width-md`.
test.describe('Book world: content width on desktop (T255)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('general page: sections take the container width, the map stays within its cap', async ({
    page,
  }) => {
    await page.goto(wikiUrl('en', SLUG.book));
    const container = await containerWidth(page);
    expect(container).toBeGreaterThan(layoutMaxWidthMd());
    const places = await page.locator('#places').boundingBox();
    expect(places, '#places').not.toBeNull();
    expect(Math.round(places!.width)).toBe(container);
    const map = await page
      .locator('#places')
      .getByRole('img', { name: /^Literary map: places of the book/ })
      .boundingBox();
    expect(map, 'literary map').not.toBeNull();
    expect(map!.width).toBeLessThanOrEqual(layoutMaxWidthMd());
  });

  test('entity page: the main block takes the container width', async ({ page }) => {
    await page.goto(entityUrl('en', SLUG.book, 'anna-lark'));
    const container = await containerWidth(page);
    expect(container).toBeGreaterThan(layoutMaxWidthMd());
    const first = await page.locator('[class*="wikiPage"] section[id]').first().boundingBox();
    expect(first, 'first section').not.toBeNull();
    expect(Math.round(first!.width)).toBe(container);
  });
});

// T255 (е): узкий десктоп - контейнер уже предела карты, разделы всё равно шириной с контейнер.
test.describe('Book world: content width at 1024px (T255)', () => {
  test.use({ viewport: { width: 1024, height: 900 } });

  test('general page and entity page: sections take the container width', async ({ page }) => {
    await page.goto(wikiUrl('en', SLUG.book));
    const container = await containerWidth(page);
    const places = await page.locator('#places').boundingBox();
    expect(places, '#places').not.toBeNull();
    expect(Math.round(places!.width)).toBe(container);

    await page.goto(entityUrl('en', SLUG.book, 'anna-lark'));
    const first = await page.locator('[class*="wikiPage"] section[id]').first().boundingBox();
    expect(first, 'first section').not.toBeNull();
    expect(Math.round(first!.width)).toBe(await containerWidth(page));
  });
});

// Литературная карта (F08-12d, решение `F08 | F08-12d` Р5): реальное место сида `london` с точкой
// Wikidata; тайлы бэкенд контейнера CI берёт подставным транспортом (`WORLD_MAP_TILE_STUB=png`),
// в живой OSM прогон не ходит. Карты нет - тест красный: блок обязан быть в серверном HTML.
test.describe('Book world: literary map at phone width (F08-12d)', () => {
  test.use({ viewport: { width: 375, height: 800 } });

  test('general page: the map is in the places section, fits the screen and credits OSM', async ({
    page,
  }) => {
    await page.goto(wikiUrl('en', SLUG.book));
    const places = page.locator('#places');
    await expect(places.getByRole('heading', { level: 3, name: 'Literary map' })).toBeVisible();
    const map = places.getByRole('img', { name: /^Literary map: places of the book/ });
    await expect(map).toBeVisible();
    const box = await map.boundingBox();
    expect(box?.width ?? Infinity).toBeLessThanOrEqual(375);
    expect(box?.height ?? 0).toBeGreaterThan(0);
    // Мозаика - не меньше 2×2 тайлов (сетка min(4, 2^z) × min(3, 2^z) при z >= 1), а не один тайл.
    await expect(map.locator('img').nth(3)).toBeVisible();
    await expect(map.locator('svg [data-point="london"]')).toHaveCount(1);
    await expect(map.locator('svg [data-point="salt-quay"]')).toHaveCount(0);
    for (const src of await map
      .locator('img')
      .evaluateAll((imgs) => imgs.map((i) => i.getAttribute('src') ?? ''))) {
      expect(src).not.toContain('openstreetmap.org');
    }
    await expect(places.getByRole('link', { name: '© OpenStreetMap contributors' })).toBeVisible();
    const legend = places.locator('ol').first();
    await expect(legend.getByRole('link', { name: 'London', exact: true })).toHaveAttribute(
      'href',
      entityUrl('en', SLUG.book, 'london')
    );
    await expect(legend.getByRole('link', { name: 'Wikidata' })).toHaveAttribute(
      'href',
      'https://www.wikidata.org/wiki/Q84'
    );
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  test('real place page: the small map follows In brief, fictional place has none', async ({
    page,
  }) => {
    await page.goto(entityUrl('en', SLUG.book, 'london'));
    const block = page.locator('#map');
    await expect(block.getByRole('img', { name: 'London on the map' })).toBeVisible();
    await expect(block.getByRole('img', { name: 'London on the map' }).locator('img')).toHaveCount(
      4
    );
    await expect(block.getByRole('link', { name: '© OpenStreetMap contributors' })).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

    await page.goto(entityUrl('en', SLUG.book, 'salt-quay'));
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Salt Quay');
    await expect(page.locator('#map')).toHaveCount(0);
  });
});

// Предмет, понятие и событие (F08-13c, решения `F08 | F08-13c` Q1-Q9): сид бэкенда `brass-compass`,
// `high-water`, `night-crossing` в `world-acceptance`; страницы и разделы `/wiki` на 375 px. Посетитель
// без входа: острова спойлеров раскрыты (§10).
test.describe('Book world: objects, terms and events at phone width (F08-13c)', () => {
  test.use({ viewport: { width: 375, height: 800 } });

  test('object page: h1, In brief, connections to the hero', async ({ page }) => {
    await page.goto(entityUrl('en', SLUG.book, 'brass-compass'));
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Brass Compass');
    await expect(
      page.locator('#in-brief').getByText('The compass Anna Lark carries across the river.')
    ).toBeVisible();
    await expect(
      page.locator('#connections').getByRole('link', { name: 'Anna Lark', exact: true })
    ).toHaveAttribute('href', entityUrl('en', SLUG.book, 'anna-lark'));
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  test('term page: h1 and In brief, no connections block without links', async ({ page }) => {
    await page.goto(entityUrl('en', SLUG.book, 'high-water'));
    await expect(page.getByRole('heading', { level: 1 })).toContainText('High Water');
    await expect(
      page.locator('#in-brief').getByText('The yearly flood the town waits for.')
    ).toBeVisible();
    await expect(page.locator('#connections')).toHaveCount(0);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  test('event page: In brief, significance, both scenes, connections and chapters from scenes', async ({
    page,
  }) => {
    await page.goto(entityUrl('en', SLUG.book, 'night-crossing'));
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Night Crossing');
    await expect(
      page.locator('#in-brief').getByText('Anna Lark leads the town over the bridge.')
    ).toBeVisible();
    await expect(
      page.locator('#significance').getByText('the crossing ends with the map closed for good', {
        exact: false,
      })
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'How it happens' })).toBeVisible();
    await expect(page.getByText('The bridge', { exact: true })).toBeVisible();
    await expect(page.getByText('The last map', { exact: true })).toBeVisible();
    await expect(
      page.locator('#connections').getByRole('link', { name: 'Anna Lark', exact: true })
    ).toHaveAttribute('href', entityUrl('en', SLUG.book, 'anna-lark'));
    // Названия события в тексте нет: главы - из сцен (R2 `F08 | F08-13a`).
    await expect(page.locator('#presence')).toContainText('Chapters: 2–3');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  test('general page: objects, glossary and events sections link to their pages', async ({
    page,
  }) => {
    await page.goto(wikiUrl('en', SLUG.book));
    for (const [section, name, key, short] of [
      [
        '#objects',
        'Brass Compass',
        'brass-compass',
        'The compass Anna Lark carries across the river.',
      ],
      ['#glossary', 'High Water', 'high-water', 'The yearly flood the town waits for.'],
      ['#events', 'Night Crossing', 'night-crossing', 'Anna Lark leads the town over the bridge.'],
    ] as const) {
      const block = page.locator(section);
      const link = block.getByRole('link', { name, exact: true });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', entityUrl('en', SLUG.book, key));
      await expect(block).toContainText(short);
    }
    // Глава карточки события - первая глава сцен; сцены (исход) в список не выходят (Q6).
    const events = page.locator('#events');
    await expect(events.getByRole('link', { name: 'Chapter 2', exact: true })).toBeVisible();
    await expect(events).not.toContainText('The last map');
    await expect(
      page.locator('#glossary').getByRole('link', { name: 'Chapter 1', exact: true })
    ).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });
});

/** Ссылка на страницу сущности: адрес кончается `/wiki/{key}` (якорь и параметры не ставятся). */
const entityLinks = (page: import('@playwright/test').Page, key: string) =>
  page.locator(`a[href$="/wiki/${key}"]`);

/** Карта мира языка (`lib/sitemap/world.ts`): у сида один файл на язык. */
const worldSitemap = async (
  request: import('@playwright/test').APIRequestContext,
  lang: string
) => {
  const response = await request.get(`/sitemaps/sitemap-world-${lang}-1.xml`);
  expect(response.status()).toBe(200);
  return response.text();
};

/** Номера глав, на которые ведут закрашенные клетки полосы присутствия. */
const presenceChapters = (page: import('@playwright/test').Page) =>
  page
    .locator('#presence ol a')
    .evaluateAll((links) =>
      links.map((a) =>
        Number(new URL(a.getAttribute('href') ?? '', 'http://x').searchParams.get('chapter'))
      )
    );

/** Апстрим прогона - свой бэкенд с засеянной базой (`ci.yml`, как `backend-proxy.spec.ts`). */
const API_BASE_URL = process.env.E2E_API_BASE_URL ?? 'http://127.0.0.1:5000/api';

/**
 * Исходный текст глав версии `en` книги - из ручки глав, а не из читалки: в тексте читалки есть
 * строки интерфейса, и цитата могла бы «найтись» в них. Без своей нормализации (решение `F08 | F08-15` В7).
 */
const chapterSources = async (
  request: import('@playwright/test').APIRequestContext,
  slug: string
): Promise<Map<number, string>> => {
  const overview = await request.get(`${API_BASE_URL}/en/books/${slug}/overview`);
  expect(overview.status()).toBe(200);
  const { versions } = (await overview.json()) as { versions: { id: string; language: string }[] };
  const en = versions.find((v) => v.language === 'en');
  expect(en, `${slug}: нет версии en`).toBeTruthy();
  const response = await request.get(`${API_BASE_URL}/versions/${en!.id}/chapters`);
  expect(response.status()).toBe(200);
  const { items } = (await response.json()) as { items: { number: number; content: string }[] };
  expect(items.length).toBeGreaterThan(0);
  return new Map(items.map((c) => [c.number, c.content]));
};

test.describe('Book world: acceptance of the feature (F08-15, §19)', () => {
  // п.1 на `ru`: все блоки §5, включая отношения и соседа в «Дальше» (ru-герой `tom-reed`, В7).
  test('п.1 ru full hero: blocks in order, TOC equals the h2 list', async ({ page }) => {
    await page.goto(entityUrl('ru', SLUG.book, 'anna-lark'));
    const h2 = (
      await page.locator('main').getByRole('heading', { level: 2 }).allTextContents()
    ).filter((title) => title !== 'Редакция Bibliaris');
    expect(h2).toEqual([
      'О герое',
      'Коротко',
      'Присутствие по главам',
      'Внешность',
      'Характер',
      'Путь героя',
      'Ключевые сцены',
      'Отношения',
      'Цитаты',
      'Образ в критике',
      'Прототипы',
      'В экранизациях',
      'Источники',
      'Частые вопросы: Анна Ларк',
      'Дальше',
    ]);
    const toc = await page
      .locator('nav[aria-labelledby="world-toc-title"] a')
      .evaluateAll((links) => links.map((a) => a.textContent));
    expect(toc).toEqual(h2);

    // Сосед и связь ведут на ru-страницу героя (в «Отношениях» он дважды: связь и «чаще всего в одних
    // главах с»), сцена - в ru-читалку на свою главу.
    const tomRu = entityUrl('ru', SLUG.book, 'tom-reed');
    await expect(
      page.locator('#relations').getByRole('link', { name: 'Том Рид' }).first()
    ).toHaveAttribute('href', tomRu);
    await expect(page.locator('#next').getByRole('link', { name: 'Том Рид' })).toHaveAttribute(
      'href',
      tomRu
    );
    await expect(
      page.locator('#scenes').getByRole('link', { name: 'Читать сцену' }).first()
    ).toHaveAttribute('href', new RegExp(`^/ru/book/${SLUG.book}/read\\?chapter=1(&|$)`));
  });

  test('п.1 the infobox shows the accepted illustration', async ({ page }) => {
    await page.goto(entityUrl('en', SLUG.book, 'anna-lark'));
    await expect(
      page.locator('main img[alt="Anna Lark, illustration for the book “World Acceptance”"]')
    ).toHaveAttribute('src', /world-acceptance\/anna-lark\.png/);
    // Минимальный герой без картинки - иначе находка выше могла бы быть картинкой любого героя.
    await page.goto(entityUrl('en', SLUG.book, 'tom-reed'));
    await expect(page.locator('main img[alt*="illustration for the book"]')).toHaveCount(0);
  });

  // п.2-3: героя без страницы нет в карте и ни одна страница не ставит на него ссылку - ни общая,
  // ни страница героя, ни пересказ; имя в пересказе остаётся текстом.
  for (const [key, name] of [
    ['lou-grey', 'Lou Grey'],
    ['sam-holt', 'Sam Holt'],
    ['ned-fox', 'Ned Fox'],
  ] as const) {
    test(`п.2-3 "${key}" has no page: not in the sitemap, no link from any page`, async ({
      page,
      request,
    }) => {
      for (const path of [
        `/en/book/${SLUG.book}`,
        wikiUrl('en', SLUG.book),
        entityUrl('en', SLUG.book, 'anna-lark'),
        `/en/book/${SLUG.book}/summary`,
      ]) {
        const response = await page.goto(path);
        expect(response?.status(), path).toBe(200);
        await expect(entityLinks(page, key), path).toHaveCount(0);
      }
      await expect(page.locator('main').getByText(name)).toBeVisible();
      // Тот же селектор на пересказе находит героя со страницей - иначе ноль выше ничего не значит.
      await expect(entityLinks(page, 'tom-reed').first()).toBeAttached();

      const xml = await worldSitemap(request, 'en');
      expect(xml).toContain(`${entityUrl('en', SLUG.book, 'anna-lark')}</loc>`);
      expect(xml).not.toContain(`${entityUrl('en', SLUG.book, key)}</loc>`);
    });
  }

  test('п.2 the reader underlines the hero with a page and not the hero without one', async ({
    page,
  }) => {
    await page.goto(`/en/book/${SLUG.book}/read?chapter=1`);
    await expect(page.locator('[data-world-key="anna-lark"]').first()).toBeAttached();
    await expect(page.getByText('Lou Grey sang in the yard.')).toBeVisible();
    await expect(page.locator('[data-world-key="lou-grey"]')).toHaveCount(0);
  });

  test('T235 one Tab stop on the names of a chapter, the rest are reached by arrows', async ({
    page,
  }) => {
    await page.goto(`/en/book/${SLUG.book}/read?chapter=1`);
    await expect(page.locator('[data-world-key="anna-lark"]').first()).toBeAttached();
    const names = page.locator('[data-world-key]');
    await expect(page.locator('[data-world-key][tabindex="0"]')).toHaveCount(1);
    // Сид главы 1: Anna стоит в двух абзацах - имён не меньше двух.
    await expect.poll(() => names.count()).toBeGreaterThan(1);
    await names.first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(names.nth(1)).toBeFocused();
    await expect(names.nth(1)).toHaveAttribute('tabindex', '0');
    await expect(names.first()).toHaveAttribute('tabindex', '-1');
  });

  test('п.4 isIndexable=false: noindex, follow, out of the sitemap, still linked', async ({
    page,
    request,
  }) => {
    await page.goto(entityUrl('en', SLUG.book, 'mira-vale'));
    const content = (await robots(page)).join(',');
    expect(content).toContain('noindex');
    expect(content).toContain('follow');
    expect(content).not.toContain('nofollow');

    const xml = await worldSitemap(request, 'en');
    expect(xml).not.toContain(`${entityUrl('en', SLUG.book, 'mira-vale')}</loc>`);
    await page.goto(wikiUrl('en', SLUG.book));
    await expect(entityLinks(page, 'mira-vale').first()).toBeAttached();
  });

  test('п.5 two languages: hreflang equals the sitemap entry, the switcher offers EN and RU', async ({
    page,
    request,
  }) => {
    const url = entityUrl('en', SLUG.book, 'anna-lark');
    await page.goto(url);
    const onPage = await page
      .locator('link[rel="alternate"][hreflang]')
      .evaluateAll((links) =>
        links.map((link) => [
          link.getAttribute('hreflang') ?? '',
          new URL(link.getAttribute('href') ?? '', 'http://x').pathname,
        ])
      );
    expect(onPage.map(([hreflang]) => hreflang).sort()).toEqual(['en', 'ru', 'x-default']);

    const xml = await worldSitemap(request, 'en');
    const entry = xml
      .split('<url>')
      .find((block) => new RegExp(`<loc>[^<]*${url}</loc>`).test(block));
    expect(entry, `${url} нет в карте сайта`).toBeTruthy();
    const inSitemap = [...entry!.matchAll(/hreflang="([^"]+)"[^>]*href="([^"]+)"/g)].map((m) => [
      m[1],
      new URL(m[2], 'http://x').pathname,
    ]);
    expect(inSitemap.length, 'в записи карты нет hreflang').toBeGreaterThan(0);
    expect([...inSitemap].sort()).toEqual([...onPage].sort());

    // Клик до гидрации переключателя пропадает: повторяем, пока список не откроется. Кнопка -
    // переключатель, поэтому открытый список (`aria-expanded`) повторным кликом не трогаем.
    const options = page.locator('header [role="listbox"] [role="option"]');
    const switcher = page.locator('header button[aria-haspopup="listbox"]').first();
    await expect(async () => {
      if ((await switcher.getAttribute('aria-expanded')) !== 'true') {
        await switcher.click({ timeout: 1000 });
      }
      await expect(options.first()).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    expect((await options.allInnerTexts()).map((text) => text.trim()).sort()).toEqual(['EN', 'RU']);
  });

  test('п.6 no public entity: no "Book world" link on the book page', async ({ page }) => {
    await page.goto(`/en/book/${SLUG.hidden}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('a[href$="/wiki"]')).toHaveCount(0);
    // Тот же селектор на книге с миром ссылку находит - иначе ноль выше ничего не значит.
    await page.goto(`/en/book/${SLUG.book}`);
    await expect(page.locator('a[href$="/wiki"]').first()).toBeAttached();
  });

  // Версия без глав (решение арбитра `F08 | F08-15` В1): без глав нет присутствия, значит нет ядра
  // (§3) - ни общей страницы, ни страницы героя, ни кнопки, ни строки в карте. Что герой в этой книге
  // есть (видим и прочитан, ядра нет только из-за глав), держит `books/test/seed-dataset.e2e-spec.ts` (F08-15).
  test('version without chapters: no world, no hero page, no link, not in the sitemap', async ({
    page,
    request,
  }) => {
    expect((await page.goto(wikiUrl('en', SLUG.noChapters)))?.status()).toBe(404);
    expect((await page.goto(entityUrl('en', SLUG.noChapters, 'anna-lark')))?.status()).toBe(404);
    expect((await page.goto(`/en/book/${SLUG.noChapters}`))?.status()).toBe(200);
    // Только ссылки мира этой книги: внешняя ссылка на Википедию тоже несёт `/wiki/`.
    await expect(page.locator(`a[href*="/book/${SLUG.noChapters}/wiki"]`)).toHaveCount(0);
    expect(await worldSitemap(request, 'en')).not.toContain(`/book/${SLUG.noChapters}/`);
  });

  // п.7: присутствие сверяется с текстом глав, а не с литералами сида (их держит
  // `books/test/seed-dataset.e2e-spec.ts`): клетка закрашена ровно в главах, где стоит имя.
  // Формы имени у этих героев сида - только полное имя (`aliases` пусты), поэтому поиск полного имени
  // и есть поиск по формам.
  test('п.7 presence equals a search of the name in the chapter text, three heroes', async ({
    page,
    request,
  }) => {
    const texts = await chapterSources(request, SLUG.book);
    expect([...texts.keys()]).toEqual([1, 2, 3]);
    for (const [key, name] of [
      ['anna-lark', 'Anna Lark'],
      ['tom-reed', 'Tom Reed'],
      ['mira-vale', 'Mira Vale'],
    ] as const) {
      const expected = [...texts].filter(([, text]) => text.includes(name)).map(([n]) => n);
      expect(expected.length, name).toBeGreaterThan(0);
      await page.goto(entityUrl('en', SLUG.book, key));
      expect(await presenceChapters(page), key).toEqual(expected);
    }
  });

  // п.8: ссылки ставятся при показе по списку страниц мира: первое упоминание - ссылка, второе,
  // в цитате и в заголовке - нет; герой без страницы в том же тексте - без ссылки (В4).
  test('п.8 summary: first mention links, the second, the quote and the heading do not', async ({
    page,
  }) => {
    await page.goto(`/en/book/${SLUG.book}/summary`);
    const heading = page.getByRole('heading', { name: 'Anna Lark and the old map' });
    await expect(heading).toBeVisible();
    await expect(heading.locator('a')).toHaveCount(0);

    const paragraph = page.locator('main p', { hasText: 'opens the old map at dawn' });
    await expect(paragraph.locator('a')).toHaveCount(1);
    await expect(paragraph.getByRole('link', { name: 'Anna Lark', exact: true })).toHaveAttribute(
      'href',
      entityUrl('en', SLUG.book, 'anna-lark')
    );
    await expect(paragraph).toContainText('by noon Anna Lark knows');

    // Цитата - первое упоминание Тома (сид): ссылка на него встаёт только в абзаце после неё.
    const quote = page.locator('main blockquote', {
      hasText: 'Tom Reed said the lamp would hold.',
    });
    await expect(quote).toBeVisible();
    await expect(quote.locator('a')).toHaveCount(0);

    await expect(
      page.locator('main p', { hasText: 'Tom Reed watches from the door' }).getByRole('link', {
        name: 'Tom Reed',
        exact: true,
      })
    ).toHaveAttribute('href', entityUrl('en', SLUG.book, 'tom-reed'));
    for (const text of ['Lou Grey sings in the yard', 'Ned Fox keeps the keys']) {
      await expect(page.locator('main p', { hasText: text }).locator('a'), text).toHaveCount(0);
    }
  });

  // п.11: текст всех блоков - в ответе сервера, без JS; этап последней трети - под спойлер-островом,
  // но тоже в HTML (§1 п.6).
  test('п.11 text of every block of the full hero is in the server HTML', async ({ request }) => {
    // Сверка по тексту без тегов: «глава N» внутри текста - ссылка (перелинковка F08-5).
    const html = (
      await (await request.get(entityUrl('en', SLUG.book, 'anna-lark'))).text()
    ).replace(/<[^>]*>/g, '');
    for (const text of [
      'A young mapmaker who leads the crossing.',
      'Tall, with ink on her fingers.',
      'Steady and curious; keeps her word.',
      'She reads the signs of the flood.',
      'She closes the map.',
      'The map in chapter 1.',
      'Friend and fellow traveller',
      'Anna Lark closed the map for the last time.',
      'What it shows.',
      'Service text: critics read her as a figure of foresight.',
      'Service text: no known prototype.',
      'Service text: the crossing happens at night.',
      'Service source',
      'The mapmaker who leads the crossing.',
    ]) {
      expect(html, text).toContain(text);
    }
  });

  for (const [key, text] of [
    [PAIR, 'The mapmaker and the lamplighter who cross the river together.'],
    ['salt-quay', 'The harbour where the boats wait for the river.'],
    ['brass-compass', 'The compass Anna Lark carries across the river.'],
    ['high-water', 'The yearly flood the town waits for.'],
    ['night-crossing', 'Anna Lark leads the town over the bridge.'],
  ] as const) {
    test(`п.11 "${key}": "In brief" is in the server HTML`, async ({ request }) => {
      const response = await request.get(entityUrl('en', SLUG.book, key));
      expect(response.status()).toBe(200);
      expect(await response.text()).toContain(text);
    });
  }

  // п.13: не больше 12 цитат, каждая стоит дословно в тексте своей главы (глава - по ссылке цитаты).
  test('п.13 quotes: at most 12, each found word for word in its chapter', async ({
    page,
    request,
  }) => {
    await page.goto(entityUrl('en', SLUG.book, 'anna-lark'));
    // Кавычки “…” ставит сама карточка (`QuotesBlock`) - снимается ровно эта пара, текст цитаты
    // сравнивается с исходником главы как есть.
    const quotes = await page.locator('#quotes blockquote').evaluateAll((cards) =>
      cards.map((card) => ({
        text: (card.querySelector('p')?.textContent ?? '').replace(/^“(.*)”$/s, '$1'),
        chapter: Number(
          new URL(
            card.querySelector('a[href*="chapter="]')?.getAttribute('href') ?? '',
            'http://x'
          ).searchParams.get('chapter')
        ),
      }))
    );
    expect(quotes.length).toBeGreaterThanOrEqual(3);
    expect(quotes.length).toBeLessThanOrEqual(12);
    const sources = await chapterSources(request, SLUG.book);
    for (const quote of quotes) {
      expect(sources.get(quote.chapter) ?? '', quote.text).toContain(quote.text);
    }
  });

  // Номер главы не равен её месту (главы 1-4, 6-26): подпись, клетки и карточка читалки идут по номеру
  // (`F08 | F08-14` Р5 п.10).
  test('long book: presence caption and cells follow chapter numbers, not positions', async ({
    page,
  }) => {
    await page.goto(entityUrl('en', SLUG.long, 'kit-moss'));
    await expect(page.locator('#presence ol > li')).toHaveCount(25);
    await expect(page.locator('#presence')).toContainText('Chapters: 1–4, 6–12, 14–26');
    const chapters = await presenceChapters(page);
    expect(chapters).toHaveLength(24);
    expect(chapters).not.toContain(5);
    expect(chapters).not.toContain(13);
    expect(chapters).toContain(6);
  });

  test('long book: the reader card names the chapter by its number', async ({ page }) => {
    await page.goto(`/en/book/${SLUG.long}/read?chapter=6`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Chapter 6');
    // Карточка вешается после гидрации: клик по ещё не живой разметке повторяется; открытую карточку
    // (она закрывает имя) повторным кликом не трогаем.
    const dialog = page.getByRole('dialog');
    await expect(async () => {
      if (!(await dialog.isVisible())) {
        await page.locator('[data-world-key="kit-moss"]').first().click({ timeout: 1000 });
      }
      await expect(dialog).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await expect(dialog).toContainText('What we know up to chapter 6');
  });
});

test.describe('Book world: acceptance at phone width (F08-15, §19 п.10)', () => {
  test.use({ viewport: { width: 375, height: 800 } });

  test('the presence strip wraps into several rows without horizontal scroll', async ({ page }) => {
    await page.goto(entityUrl('en', SLUG.long, 'kit-moss'));
    await expect(page.locator('#presence ol > li')).toHaveCount(25);
    const tops = await page
      .locator('#presence ol > li')
      .evaluateAll((cells) => [
        ...new Set(cells.map((c) => Math.round(c.getBoundingClientRect().top))),
      ]);
    expect(tops.length).toBeGreaterThan(1);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  // Предмет, понятие и событие на 375 px (§19 п.10) проверяет блок F08-13c выше - тем же
  // `horizontalOverflow` вместе с h1 и содержимым (решение арбитра `F08 | F08-15` Г3).
});
