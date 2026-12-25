'use client';

import type { FC } from 'react';
import { NativeTextArea } from '@/components/admin/common/NativeFields';
import { Checkbox } from '@/components/common/Checkbox';
import { Input } from '@/components/common/Input';
import { FAQ_ANSWER_MAX_LENGTH, FAQ_QUESTION_MAX_LENGTH } from '@/lib/constants/faq';
import type { FaqDraft, FaqKeyword } from './SeoTab.types';
import { FAQ_SECTION_TITLE } from './faq.utils';
import panel from './FaqPanel.module.scss';
import styles from './SeoTab.module.scss';

interface FaqFieldsProps {
  value: FaqDraft;
  onChange: (value: FaqDraft) => void;
  idPrefix: string;
  /**
   * Keywords of the `main_faq` section of the version, already loaded by the tab; `null` — the core
   * is not loaded (yet or after a refusal), which is not the same as an empty section.
   */
  keywords: readonly FaqKeyword[] | null;
  /** A request is in flight: the fields wait for its answer. */
  disabled: boolean;
}

/**
 * Question, answer (plain text), the spoiler mark and the keywords of «Main — FAQ» the item covers:
 * the add form and the edit of an item.
 */
export const FaqFields: FC<FaqFieldsProps> = ({
  value,
  onChange,
  idPrefix,
  keywords,
  disabled,
}) => {
  const toggleKeyword = (id: string, on: boolean) =>
    onChange({
      ...value,
      keywordIds: on ? [...value.keywordIds, id] : value.keywordIds.filter((k) => k !== id),
    });

  // `null` — the core is not loaded, `[]` — the section is empty: two different lines, not one.
  const keywordChoice = () => {
    if (keywords === null) {
      return <span className={styles.hint}>Keywords load with the SEO core.</span>;
    }
    if (keywords.length === 0) {
      return <span className={styles.hint}>The section has no keywords.</span>;
    }
    return keywords.map((keyword) => (
      <Checkbox
        key={keyword.id}
        size="sm"
        className={styles.check}
        disabled={disabled}
        checked={value.keywordIds.includes(keyword.id)}
        onChange={(e) => toggleKeyword(keyword.id, e.target.checked)}
        label={keyword.phrase}
      />
    ));
  };

  return (
    <>
      <label className={styles.field} htmlFor={`${idPrefix}-question`}>
        <span className={styles.label}>Question</span>
        <Input
          size="sm"
          id={`${idPrefix}-question`}
          value={value.question}
          maxLength={FAQ_QUESTION_MAX_LENGTH}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, question: e.target.value })}
        />
      </label>
      <label className={styles.field} htmlFor={`${idPrefix}-answer`}>
        <span className={styles.label}>Answer (plain text, 1–4 sentences)</span>
        <NativeTextArea
          id={`${idPrefix}-answer`}
          rows={3}
          value={value.answer}
          maxLength={FAQ_ANSWER_MAX_LENGTH}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, answer: e.target.value })}
        />
      </label>
      <Checkbox
        size="sm"
        className={styles.check}
        checked={value.isSpoiler}
        disabled={disabled}
        onChange={(e) => onChange({ ...value, isSpoiler: e.target.checked })}
        label="Spoiler: shown folded on the site"
      />
      <fieldset className={panel.keywords} disabled={disabled}>
        <legend className={`${styles.label} ${panel.keywordsLegend}`}>
          Keywords it covers ({FAQ_SECTION_TITLE})
        </legend>
        {keywordChoice()}
      </fieldset>
    </>
  );
};
