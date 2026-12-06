'use client';

import type { FC, ReactNode } from 'react';
import { useTranslation } from '@/lib/i18n/useTranslation';
import { serializeJsonLd } from '@/lib/utils/json-ld';
import styles from './FaqBlock.module.scss';

export interface FaqItem {
  question: string;
  answer: string;
  /**
   * Видимый ответ разметкой - ссылки перелинковки анализа (F08-5b, решение арбитра). JSON-LD всегда из
   * строки `answer`.
   */
  answerNode?: ReactNode;
  /**
   * Пара со спойлером концовки свёрнута целиком: видна только пометка, вопрос и ответ - по клику
   * («Вопросы о книге», решение арбитра `F09 | F09-7b` круг 1, В1). Нет поля - обычная пара.
   */
  isSpoiler?: boolean;
}

export interface FaqBlockProps {
  items: FaqItem[];
  title?: string;
  showJsonLd?: boolean;
  className?: string;
  icon?: ReactNode;
  /** `id` секции - якорь раздела (FAQ страницы анализа и его пункт оглавления, F03-3). */
  id?: string;
}

export const FaqBlock: FC<FaqBlockProps> = ({
  items,
  title,
  showJsonLd = true,
  className = '',
  icon,
  id,
}) => {
  const { t } = useTranslation();

  if (!items || items.length === 0) return null;

  return (
    <section id={id} className={`${styles.faqBlock} ${className}`.trim()}>
      {showJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd({
              '@context': 'https://schema.org',
              '@type': 'FAQPage',
              mainEntity: items.map((item) => ({
                '@type': 'Question',
                name: item.question,
                acceptedAnswer: { '@type': 'Answer', text: item.answer },
              })),
            }),
          }}
        />
      )}
      <h2 className={styles.title}>
        {icon && <span className={styles.icon}>{icon}</span>}
        {title ?? t('common.faqTitle')}
      </h2>
      <div className={styles.items}>
        {items.map((item, index) => (
          <details key={index} className={styles.item}>
            <summary className={styles.question}>
              {item.isSpoiler ? (
                <span className={styles.spoilerMark}>
                  {t('common.faqSpoiler')}
                  {/* Подсказка гаснет у раскрытой пары: вопрос уже на экране. */}
                  <span className={styles.spoilerHint}> — {t('common.faqSpoilerShow')}</span>
                </span>
              ) : (
                item.question
              )}
            </summary>
            {item.isSpoiler ? <p className={styles.spoilerQuestion}>{item.question}</p> : null}
            <div className={styles.answer}>{item.answerNode ?? item.answer}</div>
          </details>
        ))}
      </div>
    </section>
  );
};
