'use client';

import type { FC } from 'react';
import { useSeoCoreWrite } from '@/api/hooks';
import { Button } from '@/components/admin/common/Button';
import { Spinner } from '@/components/admin/shared';
import type { SeoTargetFilter, SeoTierFilter } from './seoCore.utils';
import type { SeoTabProps } from './SeoTab.types';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { SeoMetaProposal } from '@/types/api-schema';
import { SeoAddForm } from './SeoAddForm';
import { SeoBulkBar } from './SeoBulkBar';
import {
  coreStateLabel,
  SEO_TARGETS,
  SEO_TARGET_LABELS,
  SEO_TIERS,
  seoLabel,
  providersLabel,
  volumeSourceLabel,
} from './seoCore.utils';
import { SeoCoreBuildPanel } from './SeoCoreBuildPanel';
import { SeoMetaPanel } from './SeoMetaPanel';
import { SeoSection } from './SeoSection';
import styles from './SeoTab.module.scss';
import { useSeoTab } from './useSeoTab';

/**
 * Tab «SEO» (F09-2, `books-app-docs/features/F09-seo-core/product.md` §5): the semantic core of
 * the version by sections, move / exclude / restore, bulk actions, manual add, CSV export; the
 * «Build SEO core» run for admins (F09-3); the «Usage» column of the keywords in the accepted text
 * with the «Not used in text» filter and «Generate meta from core» for admins (F09-6).
 */
export const SeoTab: FC<SeoTabProps> = ({
  isEditor,
  isAdmin,
  lang,
  versionId,
  onUseMetaProposal,
}) => {
  if (isEditor === null) {
    return (
      <div className={styles.container}>
        <Spinner size="lg" />
      </div>
    );
  }
  if (!isEditor) {
    return (
      <div className={styles.container}>
        <p className={styles.hint}>
          Editors only: the SEO core is edited by admins and content managers.
        </p>
      </div>
    );
  }
  return (
    <SeoTabContent
      versionId={versionId}
      isAdmin={isAdmin}
      lang={lang}
      onUseMetaProposal={onUseMetaProposal}
    />
  );
};

const SeoTabContent: FC<{
  versionId: string;
  isAdmin: boolean;
  lang: SupportedLang;
  onUseMetaProposal?: (proposal: SeoMetaProposal) => void;
}> = ({ versionId, isAdmin, lang, onUseMetaProposal }) => {
  const tab = useSeoTab(versionId);
  const { core } = tab;
  const build = useSeoCoreWrite(versionId, isAdmin);
  // Отказ чтения хода — не «загрузка»: панель называет его и даёт повтор (ревью F09-3 круг 1).
  const run = isAdmin ? (build.data ? build.data.draft : undefined) : null;

  // Полная заглушка — только без данных: отказ фонового перечитывания после правки не гасит
  // таблицу, выбор и фильтры, а идёт строкой над ней.
  if (!core.data) {
    return (
      <div className={styles.container}>
        {!core.error || core.isFetching ? (
          <Spinner size="lg" />
        ) : (
          <div className={styles.error} role="alert">
            <p>Could not load the SEO core: {core.error.message}</p>
            <Button type="button" variant="secondary" size="sm" onClick={tab.retryLoad}>
              Retry
            </Button>
          </div>
        )}
      </div>
    );
  }

  const data = core.data;
  const counts = data.sections.filter((s) => s.keywords.length > 0);

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h2 className={styles.title}>SEO core</h2>
        <div className={styles.actions}>
          <Button
            type="button"
            variant="secondary"
            disabled={tab.busy || data.total === 0}
            onClick={() => void tab.exportCsv()}
          >
            Export CSV
          </Button>
        </div>
      </div>

      <p className={styles.summary} data-testid="seo-summary">
        State: {coreStateLabel(data, run?.status === 'building')}. Frequency source:{' '}
        {volumeSourceLabel(data)}. Next build: {providersLabel(data)}. Keywords: {data.total}
        {counts.length > 0 &&
          ` (${counts.map((s) => `${seoLabel(SEO_TARGET_LABELS, s.target)}: ${s.keywords.length}`).join('; ')})`}
        .
      </p>

      {isAdmin && (
        <SeoCoreBuildPanel
          versionId={versionId}
          lang={lang}
          run={run}
          loadError={build.isError ? build.error : null}
          onRetry={() => void build.refetch()}
        />
      )}

      {isAdmin && onUseMetaProposal && (
        <SeoMetaPanel versionId={versionId} lang={lang} onUse={onUseMetaProposal} />
      )}

      {core.error && !core.isFetching && (
        <div className={styles.error} role="alert">
          <p>Could not reload the SEO core, the lists may be stale: {core.error.message}</p>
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
          <select
            className={styles.input}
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
          </select>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Frequency group</span>
          <select
            className={styles.input}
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
          </select>
        </label>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={tab.filters.unused}
            onChange={(e) => tab.setFilters({ ...tab.filters, unused: e.target.checked })}
          />
          Not used in text
        </label>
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
    </div>
  );
};
