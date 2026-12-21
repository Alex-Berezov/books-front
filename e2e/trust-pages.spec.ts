import { test, expect, type Page } from '@playwright/test';
import { getDictionary } from '@/lib/i18n/dictionaries';
import { SUPPORTED_LANGS } from '@/lib/i18n/lang';
import { countGoogle } from './google';
import { breakpoints } from '@/styles/tokens';

/**
 * Страницы доверия в настоящем браузере (`F01-4`, `product.md` §2-5, §9): переход из подвала,
 * заголовок каждой страницы, письмо с темой на «Контактах», разметка организации на `/about`.
 * Ответ о регионе подставляется: без Cloudflare страна неизвестна, и плашка закрыла бы подвал.
 */

test.beforeEach(async ({ page }) => {
  await page.route('**/api/consent-region', (route) =>
    route.fulfill({
      json: { consentRequired: false },
      headers: { 'cache-control': 'private, no-store' },
    })
  );
  // Без плашки GA грузится (сборка e2e идёт с тестовым ID): в сеть раннер не ходит.
  await countGoogle(page);
});

test.describe('Trust pages', () => {
  test('footer group "About the project" leads to the three pages', async ({ page }) => {
    await page.goto('/en/catalog');
    const group = page.getByRole('navigation', { name: 'About the project' });

    for (const [name, path, heading] of [
      ['About Us', '/en/about', 'About Bibliaris'],
      ['Editorial Policy', '/en/editorial-policy', 'Editorial Policy'],
      ['Contact', '/en/contact', 'Contact'],
    ] as const) {
      await group.getByRole('link', { name, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await page.goBack();
    }
  });

  test('legal notice opens from the footer legal group and from the contact page (F01-6)', async ({
    page,
  }) => {
    await page.goto('/en/catalog');
    await page
      .getByRole('navigation', { name: 'Legal' })
      .getByRole('link', { name: 'Legal Notice', exact: true })
      .click();
    await expect(page).toHaveURL(/\/en\/legal-notice$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Legal Notice' })).toBeVisible();

    await page.goto('/ru/contact');
    await page.getByRole('link', { name: '«Сведения об операторе»' }).click();
    await expect(page).toHaveURL(/\/ru\/legal-notice$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Сведения об операторе' })
    ).toBeVisible();
  });

  test('contact page: corrections letter has a subject, other blocks write to the address', async ({
    page,
  }) => {
    await page.goto('/ru/contact');
    const mailtos = await page
      .locator('a[href^="mailto:"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')));

    expect(mailtos).toHaveLength(4);
    expect(mailtos.filter((href) => href?.includes('?subject='))).toEqual([
      `mailto:support@bibliaris.com?subject=${encodeURIComponent('Ошибка в тексте книги или пересказе')}`,
    ]);
  });

  for (const path of ['/en', '/en/about']) {
    test(`${path} carries Organization and WebSite markup`, async ({ page }) => {
      await page.goto(path);
      const types = await page
        .locator('script[type="application/ld+json"]')
        .evaluateAll((nodes) => nodes.map((node) => JSON.parse(node.textContent ?? '{}')['@type']));

      expect(types).toEqual(expect.arrayContaining(['Organization', 'WebSite']));
    });
  }
});

/**
 * Приёмка F01 (`product.md` §14 п. 1-2, пачка F01-7): восемь страниц на пяти языках. Английский
 * на чужом языке ищется сверкой с отрисованной `/en/<page>`, а не с модулем `en`: модули
 * `content/legal` под `server-only` (решение арбитра 14.10.2026, `decisions-log.md`, `F01 | F01-7`).
 * Порог 40 символов и сравнение целых блоков — как в `__tests__/content/legal/parity.test.ts`.
 */
const TRUST_PAGES = [
  'about',
  'contact',
  'editorial-policy',
  'cookies',
  'privacy',
  'terms',
  'legal-notice',
  'deletion',
] as const;

const MIN_UNTRANSLATED_LENGTH = 40;

const longTextBlocks = async (page: Page): Promise<Set<string>> => {
  const texts = await page
    .locator('#main-content')
    .locator('h1, h2, h3, p, li, th, td')
    .allTextContents();
  return new Set(
    texts
      .map((text) => text.replace(/\s+/g, ' ').trim())
      .filter((text) => text.length > MIN_UNTRANSLATED_LENGTH)
  );
};

const footerHrefs = (page: Page, group: string) =>
  page
    .getByRole('navigation', { name: group, exact: true })
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));

test.describe('Trust pages in five languages (F01-7)', () => {
  for (const slug of TRUST_PAGES) {
    for (const lang of SUPPORTED_LANGS) {
      test(`/${lang}/${slug}: 200, one h1, footer links, no English blocks`, async ({ page }) => {
        // Английский образец берётся отдельным заходом на `/en`, а не первым языком цикла:
        // проверка не зависит от порядка `SUPPORTED_LANGS`.
        let english = new Set<string>();
        if (lang !== 'en') {
          await page.goto(`/en/${slug}`);
          english = await longTextBlocks(page);
          expect(english.size, `/en/${slug} has no text blocks to compare with`).toBeGreaterThan(0);
        }

        const response = await page.goto(`/${lang}/${slug}`);
        expect(response?.status()).toBe(200);
        await expect(page.locator('h1')).toHaveCount(1);

        const { footer } = getDictionary(lang);
        expect(await footerHrefs(page, footer.groupAbout)).toEqual([
          `/${lang}/about`,
          `/${lang}/editorial-policy`,
          `/${lang}/contact`,
        ]);
        expect(await footerHrefs(page, footer.groupLegal)).toEqual([
          `/${lang}/privacy`,
          `/${lang}/terms`,
          `/${lang}/cookies`,
          `/${lang}/legal-notice`,
        ]);
        await expect(page.locator(`footer a[href="/${lang}/deletion"]`)).toHaveCount(0);

        const blocks = await longTextBlocks(page);
        expect([...blocks].filter((text) => english.has(text))).toEqual([]);
      });
    }
  }
});

// T248: отступ под липкую шапку задан переменными, а не измеряется: выросшая шапка снова увела бы
// заголовок под неё. Высота строки меню зависит от шрифта системы, поэтому сверяется не число,
// а что цель ниже шапки и не дальше двух строк от неё.
test.describe('Sticky header offset', () => {
  const MAX_GAP_BELOW_HEADER = 40;
  const gapBelowHeader = async (page: Page, target: string) => {
    const header = await page.locator('header').first().boundingBox();
    const box = await page.locator(target).boundingBox();
    return Math.round((box?.y ?? -1000) - ((header?.y ?? 0) + (header?.height ?? 0)));
  };
  const expectBelowHeader = async (page: Page, target: string) => {
    await expect(page.locator(target)).toBeInViewport();
    await expect.poll(() => gapBelowHeader(page, target)).toBeGreaterThanOrEqual(0);
    expect(await gapBelowHeader(page, target)).toBeLessThanOrEqual(MAX_GAP_BELOW_HEADER);
  };

  for (const width of [375, breakpoints.sm, breakpoints.md - 1, breakpoints.md, 1280]) {
    for (const lang of SUPPORTED_LANGS) {
      test(`${lang}, ${width}px: a table-of-contents target lands below the header`, async ({
        page,
      }) => {
        // Пункт «Аудиокниги» появляется, когда в каталоге есть книга со звуком: она подставляется,
        // с ним меню самое длинное.
        await page.route(/\/books\/cards\?.*limit=48/, (route) =>
          route.fulfill({
            json: { items: [{ hasAudio: true }] },
            headers: {
              'access-control-allow-origin': route.request().headers().origin ?? '*',
              'access-control-allow-credentials': 'true',
            },
          })
        );
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/${lang}/privacy`);
        if (width >= breakpoints.sm) {
          const audiobooks = page.locator(`header nav a[href="/${lang}/audiobooks"]`);
          await expect(audiobooks).toBeVisible();
          // Меню в один ряд и целиком в окне (T254, T255 (д)): центры всех видимых пунктов на одной
          // высоте - пункт с текстом, сломанным внутри ссылки, выше соседей по верху, но не по центру
          // (`align-items: center`); последний пункт не уходит за правый край.
          const navRow = () =>
            page.locator('header nav a').evaluateAll((els) =>
              els
                .map((el) => el.getBoundingClientRect())
                .filter((r) => r.width > 0 && r.height > 0)
                .map((r) => ({ center: r.y + r.height / 2, right: Math.floor(r.x + r.width) }))
            );
          await expect
            .poll(async () => {
              const row = await navRow();
              return row.length > 1 && row.every((it) => Math.abs(it.center - row[0].center) <= 2);
            })
            .toBe(true);
          const row = await navRow();
          const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
          expect(row[row.length - 1].right).toBeLessThanOrEqual(clientWidth);
        }
        const links = page.locator('main a[href^="#"]');
        expect(await links.count()).toBeGreaterThan(1);
        const link = links.nth(1);
        const id = (await link.getAttribute('href'))?.slice(1) ?? '';
        await link.click();
        await expectBelowHeader(page, `[id="${id}"]`);
      });
    }
  }

  test('typing in the header search and tabbing through the header keep the scroll position', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/en/privacy');
    const scrollY = () => page.evaluate(() => Math.round(window.scrollY));
    await page.evaluate(() => window.scrollTo(0, 1500));
    await expect.poll(scrollY).toBe(1500);

    await page.locator('header input').first().click();
    await page.keyboard.type('dickens', { delay: 30 });
    expect(await scrollY()).toBe(1500);

    for (let step = 0; step < 4; step += 1) await page.keyboard.press('Tab');
    expect(
      await page.evaluate(() => !!document.activeElement?.closest('header')),
      'фокус ещё в шапке'
    ).toBe(true);
    expect(await scrollY()).toBe(1500);
  });

  test('the skip link, pressed from the keyboard, leads to the content below the header', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/en/privacy');
    await page.keyboard.press('Tab');
    const skipLink = page.locator('a.skip-link');
    await expect(skipLink).toBeFocused();
    await expect(skipLink).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#main-content$/);
    await expectBelowHeader(page, '#main-content');
  });

  test('the start of the page, opened by its anchor from a scrolled page, is below the header', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/en/privacy');
    await page.evaluate(() => window.scrollTo(0, 1500));
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(1500);
    await page.evaluate(() => {
      window.location.hash = 'main-content';
    });
    await expectBelowHeader(page, '#main-content');
  });
});
