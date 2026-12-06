'use client';

import { type FC, useState } from 'react';
import { Button } from '@/components/admin/common/Button';
import { ConfirmDialog } from '@/components/admin/shared';
import type { FaqItemActions, FaqDraft, FaqKeyword } from './SeoTab.types';
import type { BookFaqItem } from '@/types/api-schema';
import {
  FAQ_DRAFT_LOCKED_TEXT,
  FAQ_ORIGIN_LABELS,
  FAQ_STATUS_LABELS,
  faqDeleteText,
  filledFaqDraft,
  faqKeywordPhrases,
  isReplacedByRun,
} from './faq.utils';
import { FaqFields } from './FaqFields';
import panel from './FaqPanel.module.scss';
import styles from './SeoTab.module.scss';

interface FaqItemRowProps {
  item: BookFaqItem;
  index: number;
  count: number;
  keywords: readonly FaqKeyword[] | null;
  actions: FaqItemActions;
}

/**
 * An item of the list: status, origin, keywords, order, edit, «Mark as read» of a draft, delete
 * after a confirmation. A draft is not edited while «Write FAQ» runs.
 */
export const FaqItemRow: FC<FaqItemRowProps> = ({ item, index, count, keywords, actions }) => {
  const [editing, setEditing] = useState<{ value: FaqDraft; initial: string[] } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { busy } = actions;
  const n = index + 1;
  const phrases = faqKeywordPhrases(item.keywordIds, keywords ?? []);
  const locked = actions.runReplacesDrafts && isReplacedByRun(item);
  const lockedHint = locked && (
    <span className={styles.hint} data-testid="seo-faq-locked">
      {FAQ_DRAFT_LOCKED_TEXT}
    </span>
  );

  const startEdit = () =>
    setEditing({
      value: {
        question: item.question,
        answer: item.answer,
        isSpoiler: item.isSpoiler,
        keywordIds: item.keywordIds,
      },
      initial: item.keywordIds,
    });

  if (editing) {
    return (
      <li
        className={`${panel.item} ${item.status === 'draft' ? panel.draft : ''}`}
        data-testid={`seo-faq-item-${item.id}`}
      >
        <form
          className={panel.form}
          onSubmit={(e) => {
            e.preventDefault();
            actions.onSave(item.id, editing.value, editing.initial, () => setEditing(null));
          }}
        >
          <FaqFields
            value={editing.value}
            onChange={(value) => setEditing({ ...editing, value })}
            idPrefix={`seo-faq-${item.id}`}
            keywords={keywords}
            disabled={busy}
          />
          <div className={styles.rowActions}>
            <Button
              type="submit"
              size="sm"
              disabled={busy || locked || !filledFaqDraft(editing.value)}
            >
              Save
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
          {lockedHint}
        </form>
      </li>
    );
  }

  return (
    <li
      className={`${panel.item} ${item.status === 'draft' ? panel.draft : ''}`}
      data-testid={`seo-faq-item-${item.id}`}
    >
      <span className={panel.question}>
        {n}. {item.question}
        <span className={styles.badge} data-testid="seo-faq-status">
          {FAQ_STATUS_LABELS[item.status] ?? item.status}
        </span>
        <span className={styles.badge}>{FAQ_ORIGIN_LABELS[item.origin] ?? item.origin}</span>
        {item.isSpoiler && <span className={styles.badge}>Spoiler</span>}
      </span>
      <span className={panel.answer}>{item.answer}</span>
      {phrases.length > 0 && (
        <span className={panel.itemKeywords} data-testid="seo-faq-keywords">
          Keywords: {phrases.join(', ')}
        </span>
      )}
      <div className={styles.rowActions}>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy || index === 0}
          ariaLabel={`Move item ${n} up`}
          onClick={() => actions.onMove(index, -1)}
        >
          Up
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy || index === count - 1}
          ariaLabel={`Move item ${n} down`}
          onClick={() => actions.onMove(index, 1)}
        >
          Down
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy || locked}
          onClick={startEdit}
        >
          Edit
        </Button>
        {item.status === 'draft' && (
          <Button
            type="button"
            size="sm"
            disabled={busy || locked}
            ariaLabel={`Mark item ${n} as read`}
            onClick={() => actions.onMarkRead(item.id)}
          >
            Mark as read
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy}
          ariaLabel={`Delete item ${n}`}
          onClick={() => setDeleting(true)}
        >
          Delete
        </Button>
      </div>
      {lockedHint}
      <ConfirmDialog
        isOpen={deleting}
        title={`Delete item ${n}`}
        message={faqDeleteText(item)}
        confirmLabel="Delete"
        isDestructive
        onConfirm={() => {
          setDeleting(false);
          actions.onDelete(item.id);
        }}
        onCancel={() => setDeleting(false)}
      />
    </li>
  );
};
