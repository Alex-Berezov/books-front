'use client';

import { type FC, useState } from 'react';
import {
  useBookFaq,
  useCreateBookFaqItem,
  useDeleteBookFaqItem,
  useFaqWrite,
  useMarkBookFaqItemRead,
  useReorderBookFaq,
  useUpdateBookFaqItem,
} from '@/api/hooks';
import { Button } from '@/components/admin/common/Button';
import { Spinner } from '@/components/admin/shared';
import type { FaqItemActions, FaqDraft, FaqKeyword } from './SeoTab.types';
import type { SupportedLang } from '@/lib/i18n/lang';
import {
  FAQ_ITEMS_MAX,
  FAQ_SECTION_TITLE,
  faqCreateRequest,
  faqItemErrorText,
  faqRunReplacesDrafts,
  faqUpdateRequest,
  movedFaqIds,
} from './faq.utils';
import { FaqAddForm } from './FaqAddForm';
import { FaqItemRow } from './FaqItemRow';
import panel from './FaqPanel.module.scss';
import { FaqRunPanel } from './FaqRunPanel';
import styles from './SeoTab.module.scss';

export interface FaqPanelProps {
  versionId: string;
  lang: SupportedLang;
  /** «Write FAQ» is admin only; the list is edited by admins and content managers. */
  isAdmin: boolean;
  /**
   * Keywords of the `main_faq` section of the version, from the core the tab has already loaded;
   * `null` while the core is not there.
   */
  keywords: readonly FaqKeyword[] | null;
}

/**
 * Section «Main — FAQ» of the SEO tab (F09-7, `product.md` §9): the «Write FAQ» run for admins
 * (`StepRunPanel`), the items of the version for editors — edit, delete, order, «Mark as read» of
 * a draft, a manual item (at most 12), the `main_faq` keywords an item covers. Only `read` items go
 * to the site.
 */
export const FaqPanel: FC<FaqPanelProps> = ({ versionId, lang, isAdmin, keywords }) => {
  const list = useBookFaq(versionId);
  const create = useCreateBookFaqItem(versionId);
  const update = useUpdateBookFaqItem(versionId);
  const remove = useDeleteBookFaqItem(versionId);
  const reorder = useReorderBookFaq(versionId);
  const markRead = useMarkBookFaqItemRead(versionId);
  // Тот же запрос, что у панели хода (один ключ): черновики ждут конца хода — его шаг save их заменит.
  const run = useFaqWrite(versionId, isAdmin);
  const runReplacesDrafts = isAdmin && faqRunReplacesDrafts(run.data?.draft);
  const [actionError, setActionError] = useState<string | null>(null);

  const busy =
    create.isPending ||
    update.isPending ||
    remove.isPending ||
    reorder.isPending ||
    markRead.isPending;
  const items = list.data ?? [];
  const onError = (error: unknown) => setActionError(faqItemErrorText(error));
  const begin = () => setActionError(null);

  const actions: FaqItemActions = {
    busy,
    runReplacesDrafts,
    onMove: (index, by) => {
      begin();
      reorder.mutate(movedFaqIds(items, index, by), { onError });
    },
    onMarkRead: (id) => {
      begin();
      markRead.mutate(id, { onError });
    },
    onDelete: (id) => {
      begin();
      remove.mutate(id, { onError });
    },
    onSave: (id, value, initialKeywordIds, done) => {
      begin();
      update.mutate(
        { id, data: faqUpdateRequest(value, initialKeywordIds, keywords) },
        { onError, onSuccess: done }
      );
    },
  };

  const onAdd = (value: FaqDraft, done: () => void) => {
    begin();
    create.mutate(faqCreateRequest(value, keywords), { onError, onSuccess: done });
  };

  // The list on its load states: no data yet — a refusal with «Retry» or a spinner; data — the list.
  const listBody = () => {
    if (!list.data) {
      if (list.error && !list.isFetching) {
        return (
          <div className={styles.error} role="alert">
            <p>Could not load the FAQ items: {list.error.message}</p>
            <Button type="button" variant="secondary" size="sm" onClick={() => void list.refetch()}>
              Retry
            </Button>
          </div>
        );
      }
      return <Spinner size="sm" />;
    }
    return (
      <>
        {/* A failed background re-read keeps the list and goes as a line above it, as the core does. */}
        {list.error && !list.isFetching && (
          <div className={styles.error} role="alert">
            <p>Could not reload the FAQ items, the list may be stale: {list.error.message}</p>
            <Button type="button" variant="secondary" size="sm" onClick={() => void list.refetch()}>
              Retry
            </Button>
          </div>
        )}
        {items.length === 0 ? (
          <p className={styles.hint}>
            No items yet: {isAdmin ? 'write them with Write FAQ or add one' : 'add one'}.
          </p>
        ) : (
          <ol className={panel.list} data-testid="seo-faq-list">
            {items.map((item, index) => (
              <FaqItemRow
                key={item.id}
                item={item}
                index={index}
                count={items.length}
                keywords={keywords}
                actions={actions}
              />
            ))}
          </ol>
        )}
        <FaqAddForm
          full={items.length >= FAQ_ITEMS_MAX}
          busy={busy}
          keywords={keywords}
          onAdd={onAdd}
        />
      </>
    );
  };

  return (
    <section className={styles.section} aria-label={FAQ_SECTION_TITLE} data-testid="seo-faq">
      <h3 className={styles.sectionTitle}>
        {FAQ_SECTION_TITLE}
        {list.data && ` (${items.length} of ${FAQ_ITEMS_MAX})`}
      </h3>
      <p className={styles.hint}>
        Questions about the book under the description on the book page. Only read items are shown
        on the site.
      </p>

      {isAdmin && <FaqRunPanel versionId={versionId} lang={lang} />}

      {actionError && (
        <p className={styles.error} role="alert">
          {actionError}
        </p>
      )}

      {listBody()}
    </section>
  );
};
