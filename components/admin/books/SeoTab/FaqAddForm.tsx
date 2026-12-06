'use client';

import { type FC, type FormEvent, useState } from 'react';
import { Button } from '@/components/admin/common/Button';
import type { FaqDraft, FaqKeyword } from './SeoTab.types';
import { EMPTY_FAQ_DRAFT, FAQ_ITEMS_MAX, filledFaqDraft } from './faq.utils';
import { FaqFields } from './FaqFields';
import panel from './FaqPanel.module.scss';
import styles from './SeoTab.module.scss';

interface FaqAddFormProps {
  full: boolean;
  busy: boolean;
  keywords: readonly FaqKeyword[] | null;
  onAdd: (value: FaqDraft, done: () => void) => void;
}

/** A manual item: `read` at once, at the end of the list; off at {@link FAQ_ITEMS_MAX} items. */
export const FaqAddForm: FC<FaqAddFormProps> = ({ full, busy, keywords, onAdd }) => {
  const [value, setValue] = useState<FaqDraft>(EMPTY_FAQ_DRAFT);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onAdd(value, () => setValue(EMPTY_FAQ_DRAFT));
  };
  return (
    <form className={panel.form} onSubmit={submit} aria-label="Add an FAQ item">
      <FaqFields
        value={value}
        onChange={setValue}
        idPrefix="seo-faq-new"
        keywords={keywords}
        disabled={busy}
      />
      <div className={styles.rowActions}>
        <Button type="submit" size="sm" disabled={full || busy || !filledFaqDraft(value)}>
          Add item
        </Button>
        <span className={styles.hint}>
          {full
            ? `The version already has ${FAQ_ITEMS_MAX} items: delete one to add another.`
            : 'A manual item is marked read at once: it goes to the end of the list and is shown on the book page.'}
        </span>
      </div>
    </form>
  );
};
