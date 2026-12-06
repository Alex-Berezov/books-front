import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FaqBlock } from '@/components/common/FaqBlock/FaqBlock';
import { getDictionary } from '@/lib/i18n/dictionaries';
import { SUPPORTED_LANGS } from '@/lib/i18n/lang';

vi.mock('@/lib/i18n/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

// 🔴 LEGACY-419: ответ FAQ из админки `</script><img onerror=…>` закрывал блок JSON-LD в серверной
// разметке, и дальше браузер исполнял обычный HTML у анонимного читателя. В тексте блока `<` быть не должно:
// ровно этот текст сервер кладёт между `<script>` и `</script>`.
describe('FaqBlock JSON-LD', () => {
  const HOSTILE = '</script><img src=x onerror=alert(1)>';

  const ldJson = (): string => {
    const { container } = render(<FaqBlock items={[{ question: 'Q?', answer: HOSTILE }]} />);
    const script = container.querySelector('script[type="application/ld+json"]');
    expect(script).not.toBeNull();
    return script?.innerHTML ?? '';
  };

  it('admin text cannot close the ld+json script', () => {
    expect(ldJson()).not.toContain('<');
  });

  it('the ld+json body still parses back to the admin text', () => {
    expect(JSON.parse(ldJson()).mainEntity[0].acceptedAnswer.text).toBe(HOSTILE);
  });
});

// F08-5b: видимый ответ может прийти разметкой (ссылки перелинковки анализа); JSON-LD - из строки.
describe('FaqBlock: answerNode', () => {
  it('с answerNode рисуется элемент, JSON-LD остаётся из строки answer', () => {
    const { container } = render(
      <FaqBlock
        items={[
          {
            question: 'Q?',
            answer: 'Hamlet waits',
            answerNode: <strong data-node="linked">Hamlet waits</strong>,
          },
        ]}
      />
    );
    expect(container.querySelector('[data-node="linked"]')?.textContent).toBe('Hamlet waits');
    const ld = container.querySelector('script[type="application/ld+json"]')?.innerHTML ?? '';
    expect(ld).toContain('Hamlet waits');
    expect(ld).not.toContain('data-node');
  });

  it('без answerNode рисуется строка', () => {
    const { container } = render(<FaqBlock items={[{ question: 'Q?', answer: 'plain answer' }]} />);
    expect(container.textContent).toContain('plain answer');
    expect(container.querySelector('[data-node]')).toBeNull();
  });
});

// F09-7b (решение арбитра `F09 | F09-7b` круг 1, В1): пара со спойлером свёрнута целиком - в заголовке
// только пометка, вопрос и ответ внутри; обычная пара - как прежде, вопрос в заголовке.
describe('FaqBlock: isSpoiler', () => {
  it('спойлер прячет вопрос под пометку, обычная пара не меняется', () => {
    const { container } = render(
      <FaqBlock
        showJsonLd={false}
        items={[
          { question: 'Plain?', answer: 'Plain answer.' },
          { question: 'Ending?', answer: 'Spoiled.', isSpoiler: true },
        ]}
      />
    );

    const [plain, spoiler] = [...container.querySelectorAll('details')];
    expect(plain.querySelector('summary')?.textContent).toBe('Plain?');
    expect(spoiler.querySelector('summary')?.textContent).toBe(
      'common.faqSpoiler — common.faqSpoilerShow'
    );
    expect(spoiler.open).toBe(false);
    expect(spoiler.textContent).toContain('Ending?');
    expect(spoiler.textContent).toContain('Spoiled.');
  });
});

// F09-7b: подписи блока «Вопросы о книге» есть на всех пяти языках и переведены, а не скопированы с en.
describe('FaqBlock: подписи «Вопросов о книге» на пяти языках', () => {
  it.each(SUPPORTED_LANGS.filter((lang) => lang !== 'en'))('%s', (lang) => {
    const en = getDictionary('en');
    const dict = getDictionary(lang);
    for (const [value, base] of [
      [dict.book.editorialFaqTitle, en.book.editorialFaqTitle],
      [dict.common.faqSpoilerShow, en.common.faqSpoilerShow],
    ]) {
      expect(value.trim()).not.toBe('');
      expect(value).not.toBe(base);
    }
  });

  // «Spoiler» в es/fr/pt законно совпадает с en - проверяется только, что пометка не пуста.
  it.each(SUPPORTED_LANGS)('%s: the spoiler mark is not empty', (lang) => {
    expect(getDictionary(lang).common.faqSpoiler.trim()).not.toBe('');
  });
});
