'use client';

import type { FC } from 'react';
import { memo } from 'react';
import { seoMainMissingText, seoMainUsedText } from '@/components/admin/books/ContentDraft';
import { Button } from '@/components/admin/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import type { SeoSectionUsage } from './seoCore.utils';
import type { SeoRowAction } from './SeoTab.types';
import type {
  SeoCoreSection,
  SeoKeyword,
  SeoPlacementRequest,
  SeoTarget,
} from '@/types/api-schema';
import {
  frequencyLabel,
  SEO_INTENT_LABELS,
  SEO_ORIGIN_LABELS,
  SEO_TARGET_LABELS,
  seoLabel,
  usageLabel,
} from './seoCore.utils';
import { SeoRowMove } from './SeoRowMove';
import styles from './SeoTab.module.scss';

interface SeoSectionProps {
  versionId: string;
  section: SeoCoreSection;
  /**
   * Main keywords of the whole section in its text (`sectionUsage` on the unfiltered core): a filter
   * thins the list, not the counter. `null` — the section has no checked text.
   */
  usage: SeoSectionUsage | null;
  /** What an empty list says (`sectionEmptyText`): no keywords, or no checked text under a filter. */
  emptyText: string;
  selected: ReadonlySet<string>;
  busy: boolean;
  onToggle: (id: string) => void;
  onToggleAll: (keywords: readonly SeoKeyword[], on: boolean) => void;
  onMove: (id: string, data: SeoPlacementRequest) => Promise<boolean>;
  /** The one row action open on the tab (any section). */
  action: SeoRowAction | null;
  onAction: (action: SeoRowAction | null) => void;
}

/**
 * One row of a section. Memoised: a core holds up to 5000 keywords, and a tick must re-render
 * the ticked row, not every row of the tab.
 */
const SeoRow = memo(function SeoRow({
  versionId,
  keyword: k,
  target,
  checked,
  actionTarget,
  busy,
  onToggle,
  onAction,
  onMove,
}: {
  versionId: string;
  keyword: SeoKeyword;
  target: SeoTarget;
  checked: boolean;
  /** Section the open row action started with; `null` — no action open on this row. */
  actionTarget: SeoTarget | null;
  busy: boolean;
  onToggle: (id: string) => void;
  onAction: SeoSectionProps['onAction'];
  onMove: SeoSectionProps['onMove'];
}) {
  return (
    <tr data-testid={`seo-row-${k.id}`}>
      <td>
        <Checkbox
          size="sm"
          className={styles.check}
          checked={checked}
          onChange={() => onToggle(k.id)}
          ariaLabel={`Select ${k.phrase}`}
        />
      </td>
      <td>
        {k.phrase}
        {k.editorLocked && (
          <span className={styles.badge} title="Pinned by an editor">
            pinned
          </span>
        )}
        {k.noPage && (
          <span
            className={styles.badge}
            title="No public page on the site: no world entity or it is hidden"
          >
            no page
          </span>
        )}
      </td>
      <td>{frequencyLabel(k)}</td>
      <td>{usageLabel(k)}</td>
      <td>{seoLabel(SEO_INTENT_LABELS, k.intent)}</td>
      <td>{seoLabel(SEO_ORIGIN_LABELS, k.origin)}</td>
      <td>
        {target === 'excluded'
          ? (k.excludeReason ?? '—')
          : k.entity
            ? `${k.entity.name} (${k.entity.key})`
            : '—'}
      </td>
      <td>
        {k.gscImpressions === null
          ? '—'
          : `${k.gscImpressions} / ${k.gscClicks ?? '—'} / ${k.gscPosition ?? '—'}`}
      </td>
      <td>
        {actionTarget !== null ? (
          <SeoRowMove
            versionId={versionId}
            keyword={k}
            own={target}
            start={actionTarget}
            busy={busy}
            onMove={onMove}
            onClose={() => onAction(null)}
          />
        ) : (
          <span className={styles.rowActions}>
            <Button
              type="button"
              variant="link"
              size="sm"
              disabled={busy}
              onClick={() => onAction({ id: k.id, target })}
              ariaLabel={`${target === 'excluded' ? 'Restore' : 'Move'} ${k.phrase}`}
            >
              {target === 'excluded' ? 'Restore…' : 'Move…'}
            </Button>
            {target !== 'excluded' && (
              <Button
                type="button"
                variant="link"
                size="sm"
                disabled={busy}
                onClick={() => onAction({ id: k.id, target: 'excluded' })}
                ariaLabel={`Exclude ${k.phrase}`}
              >
                Exclude…
              </Button>
            )}
          </span>
        )}
      </td>
    </tr>
  );
});

/** One section list of the core. */
export const SeoSection: FC<SeoSectionProps> = ({
  versionId,
  section,
  usage,
  emptyText,
  selected,
  busy,
  onToggle,
  onToggleAll,
  onMove,
  action,
  onAction,
}) => {
  const { keywords, target } = section;
  const allOn = keywords.length > 0 && keywords.every((k) => selected.has(k.id));
  const label = seoLabel(SEO_TARGET_LABELS, target);

  return (
    <section className={styles.section} data-testid={`seo-section-${target}`}>
      <h3 className={styles.sectionTitle}>
        {label} ({keywords.length})
      </h3>
      {usage && (
        <p className={styles.hint} data-testid={`seo-usage-${target}`}>
          {seoMainUsedText(usage.used, usage.total)}
          {/* Решение `F09 | F09-6` Q1: главные ключи, которых нет в принятом тексте раздела;
              слова те же, что в сводке хода (`seoCoverage.utils`). */}
          {usage.missing > 0 && `. ${seoMainMissingText(usage.missing)}`}
        </p>
      )}
      {keywords.length === 0 ? (
        <p className={styles.hint}>{emptyText}</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>
                  <Checkbox
                    size="sm"
                    className={styles.check}
                    checked={allOn}
                    onChange={(e) => onToggleAll(keywords, e.target.checked)}
                    ariaLabel={`Select all: ${label}`}
                  />
                </th>
                <th>Phrase</th>
                <th>Frequency</th>
                <th>Usage</th>
                <th>Intent</th>
                <th>Origin</th>
                <th>{target === 'excluded' ? 'Reason' : 'Entity'}</th>
                <th>GSC, 28 days (impr / clicks / pos)</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {keywords.map((k) => (
                <SeoRow
                  key={k.id}
                  versionId={versionId}
                  keyword={k}
                  target={target}
                  checked={selected.has(k.id)}
                  actionTarget={action?.id === k.id ? action.target : null}
                  busy={busy}
                  onToggle={onToggle}
                  onAction={onAction}
                  onMove={onMove}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
