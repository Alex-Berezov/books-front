import { test, expect } from '@playwright/test';
import { getDictionary } from '@/lib/i18n/dictionaries';

/**
 * «Вопросы о книге» в настоящем браузере (`F09-7b`, `product.md` §9). Идёт против бэкенда
 * с засеянной базой: пары кладёт `books/prisma/seed-faq.ts` на английскую версию сидовой книги -
 * две прочитанные (вторая со спойлером) и одна `draft`, которой на сайте быть не должно.
 *
 * ⚠️ Тексты пар живут в сиде бэкенда. Переименуешь там - поправь здесь.
 */

const BOOK_PATH = '/en/book/harry-potter';
const READ_QUESTION = 'Who is the main character of the book?';
const SPOILER_QUESTION = 'Who is trying to steal the Philosopher’s Stone?';
const SPOILER_ANSWER = 'Professor Quirrell, who carries Voldemort with him';
const DRAFT_QUESTION = 'Where does Harry go to school?';

test.describe('Book page: «Questions about the book» (F09-7b, §9)', () => {
  test('read pairs are in the server HTML, the draft is not, no FAQPage', async ({ request }) => {
    const raw = await request.get(BOOK_PATH);
    expect(raw.status()).toBe(200);
    const html = await raw.text();
    expect(html).toContain(READ_QUESTION);
    expect(html).toContain(SPOILER_QUESTION);
    expect(html).not.toContain(DRAFT_QUESTION);
    expect(html).not.toContain('"FAQPage"');
  });

  test('the spoiler pair is folded whole until opened', async ({ page }) => {
    const dict = getDictionary('en');
    await page.goto(BOOK_PATH);

    const block = page.locator('section', {
      has: page.getByRole('heading', { level: 2, name: dict.book.editorialFaqTitle }),
    });
    await expect(block).toBeVisible();
    await expect(block.getByText(READ_QUESTION)).toBeVisible();
    await expect(block.getByText(DRAFT_QUESTION)).toHaveCount(0);

    // Решение арбитра `F09 | F09-7b` круг 1, В1: свёрнута вся пара - видна только пометка.
    const spoilerQuestion = block.getByText(SPOILER_QUESTION);
    await expect(spoilerQuestion).toBeHidden();
    // `<summary>` своей пары (по её вопросу внутри `<details>`), а не первой спойлерной:
    // `getByText('Spoiler', { exact: true })` элемента не находит - пометка делит текст
    // с вложенной подсказкой (`FaqBlock.tsx`).
    const spoilerSummary = block
      .locator('details', { has: page.getByText(SPOILER_QUESTION) })
      .locator('summary');
    await expect(spoilerSummary).toContainText(dict.common.faqSpoiler);
    await spoilerSummary.click();
    await expect(spoilerQuestion).toBeVisible();
    await expect(block.getByText(SPOILER_ANSWER)).toBeVisible();
  });
});
