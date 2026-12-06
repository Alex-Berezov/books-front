import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import BookExtraDetails from '@/app/[lang]/book/[slug]/BookExtraDetails';
import type { BookOverview } from '@/types/api-schema';

/**
 * F09-7b, решение арбитра `F09 | F09-7b`: на странице книги один блок вопросов. Есть «Вопросы
 * о книге» (страница передаёт `hasEditorialFaq`) - ручные пары версии (Json `faq`) не показываются;
 * нет - показываются. Разметки FAQPage нет ни в одном случае (U5).
 */

const version = {
  id: 'v1',
  characters: [],
  symbols: [],
  quotes: [],
  faq: [{ question: 'Old manual question?', answer: 'Old manual answer.' }],
} as unknown as BookOverview['versions'][0];

const faqPageScripts = (container: HTMLElement) =>
  [...container.querySelectorAll('script[type="application/ld+json"]')].filter((s) =>
    (s.textContent ?? '').includes('FAQPage')
  );

describe('BookExtraDetails: ручные пары версии при «Вопросах о книге»', () => {
  it('«Вопросов о книге» нет - ручные пары на месте, без разметки FAQPage', () => {
    const { container } = render(<BookExtraDetails activeVersion={version} />);

    expect(container.textContent).toContain('Old manual question?');
    expect(faqPageScripts(container)).toHaveLength(0);
  });

  it('«Вопросы о книге» есть - ручных пар нет (один блок вопросов на странице)', () => {
    const { container } = render(<BookExtraDetails activeVersion={version} hasEditorialFaq />);

    expect(container.textContent).not.toContain('Old manual question?');
    expect(faqPageScripts(container)).toHaveLength(0);
  });
});
