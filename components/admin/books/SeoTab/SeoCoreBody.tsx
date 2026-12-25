'use client';

import type { FC } from 'react';
import { Button } from '@/components/admin/common/Button';
import { NativeSelect } from '@/components/admin/common/NativeFields';
import { Checkbox } from '@/components/common/Checkbox';
import type { SeoTargetFilter, SeoTierFilter } from './seoCore.utils';
import type { useSeoTab } from './useSeoTab';
import type { SeoCore } from '@/types/api-schema';
import { SeoAddForm } from './SeoAddForm';
import { SeoBulkBar } from './SeoBulkBar';
import { SEO_TARGETS, SEO_TARGET_LABELS, SEO_TIERS } from './seoCore.utils';
import { SeoSection } from './SeoSection';
import styles from './SeoTab.module.scss';

interface SeoCoreBodyProps {
  tab: ReturnType<typeof useSeoTab>;
  data: SeoCore;
  isAdmin: boolean;
  versionId: string;
}

/**
 * The keywords of the loaded core under the FAQ section of the «SEO» tab: a failed re-read, the
 * refusal of an action, filters, manual add, bulk move and the sections.
 */
export const SeoCoreBody: FC<SeoCoreBodyProps> = ({ tab, data, isAdmin, versionId }) => (
  <>
    {tab.core.error && !tab.core.isFetching && (
      <div className={styles.error} role="alert">
        <p>Could not reload the SEO core, the lists may be stale: {tab.core.error.message}</p>
        <Button type="button" variant="secondary" size="sm" onClick={tab.retryLoad}>
          Retry
        </Button>
      </div>
    )}

    {tab.actionError && (
      <p className={styles.error} role="alert">
        {tab.actionError}
      </p>
    )}

    <div className={styles.filters}>
      <label className={styles.field}>
        <span className={styles.label}>Section</span>
        <NativeSelect
          value={tab.filters.target}
          onChange={(e) =>
            tab.setFilters({ ...tab.filters, target: e.target.value as SeoTargetFilter })
          }
        >
          <option value="all">All sections</option>
          {SEO_TARGETS.map((t) => (
            <option key={t} value={t}>
              {SEO_TARGET_LABELS[t]}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className={styles.field}>
        <span className={styles.label}>Frequency group</span>
        <NativeSelect
          value={tab.filters.tier}
          onChange={(e) =>
            tab.setFilters({ ...tab.filters, tier: e.target.value as SeoTierFilter })
          }
        >
          <option value="all">All groups</option>
          {SEO_TIERS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
          <option value="none">no group</option>
        </NativeSelect>
      </label>
      <Checkbox
        size="sm"
        className={styles.check}
        checked={tab.filters.unused}
        onChange={(e) => tab.setFilters({ ...tab.filters, unused: e.target.checked })}
        label="Not used in text"
      />
    </div>

    <SeoAddForm versionId={versionId} busy={tab.busy} onAdd={tab.addKeyword} />
    <SeoBulkBar
      versionId={versionId}
      count={tab.selected.size}
      tooMany={tab.tooManySelected}
      busy={tab.busy}
      onApply={tab.moveSelected}
    />

    {data.total === 0 && (
      <p className={styles.hint}>
        The core is empty: {isAdmin ? 'build it or add a keyword' : 'add a keyword'}.
      </p>
    )}

    {tab.sections.map((section) => (
      <SeoSection
        key={section.target}
        section={section}
        usage={tab.usage.get(section.target) ?? null}
        emptyText={tab.emptyText.get(section.target) ?? 'No keywords.'}
        selected={tab.selected}
        busy={tab.busy}
        onToggle={tab.toggle}
        onToggleAll={tab.toggleMany}
        versionId={versionId}
        onMove={tab.moveOne}
        action={tab.rowAction}
        onAction={tab.setRowAction}
      />
    ))}
  </>
);
