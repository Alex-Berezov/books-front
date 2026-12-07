'use client';

import type { FC } from 'react';
import { useSeoCoreWrite } from '@/api/hooks';
import { Button } from '@/components/admin/common/Button';
import { Spinner } from '@/components/admin/shared';
import type { SeoTabProps } from './SeoTab.types';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { SeoKeyword, SeoMetaProposal } from '@/types/api-schema';
import { FaqPanel } from './FaqPanel';
import {
  coreStateLabel,
  SEO_TARGET_LABELS,
  seoLabel,
  providersLabel,
  volumeSourceLabel,
} from './seoCore.utils';
import { SeoCoreBody } from './SeoCoreBody';
import { SeoCoreBuildPanel } from './SeoCoreBuildPanel';
import { SeoMetaPanel } from './SeoMetaPanel';
import styles from './SeoTab.module.scss';
import { useSeoTab } from './useSeoTab';

/** The core has no data yet: a spinner while it loads, a refusal with «Retry» once it failed. */
const CoreMissing: FC<{ error: Error | null; onRetry: () => void }> = ({ error, onRetry }) => {
  if (!error) return <Spinner size="lg" />;
  return (
    <div className={styles.error} role="alert">
      <p>Could not load the SEO core: {error.message}</p>
      <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
};

/**
 * Tab «SEO» (F09-2, `books-app-docs/features/F09-seo-core/product.md` §5): the semantic core of
 * the version by sections, move / exclude / restore, bulk actions, manual add, CSV export; the
 * «Build SEO core» run for admins (F09-3); the «Usage» column of the keywords in the accepted text
 * with the «Not used in text» filter and «Generate meta from core» for admins (F09-6); the section
 * «Main — FAQ» with the items of the version and «Write FAQ» for admins (F09-7).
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

const NO_KEYWORDS: readonly SeoKeyword[] = [];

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

  const data = core.data;
  const counts = data ? data.sections.filter((s) => s.keywords.length > 0) : [];
  // `null` — ядра нет (грузится или отказ): поле ключей FAQ говорит это, а не «раздел пуст».
  const faqKeywords = data
    ? (data.sections.find((s) => s.target === 'main_faq')?.keywords ?? NO_KEYWORDS)
    : null;

  // Раздел FAQ стоит на одном месте дерева при любом состоянии ядра: перечитывание ядра (его
  // зовёт каждая правка пары) не размонтирует панель с её отказом, формами и запросами в пути.
  // Без данных ядра — заглушка над FAQ; отказ фонового перечитывания с данными — строкой ниже.
  return (
    <div className={styles.container}>
      {!data ? (
        <CoreMissing error={core.isFetching ? null : core.error} onRetry={tab.retryLoad} />
      ) : (
        <>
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
            {volumeSourceLabel(data)}. Sources available: {providersLabel(data)}. Keywords:{' '}
            {data.total}
            {counts.length > 0 &&
              ` (${counts.map((s) => `${seoLabel(SEO_TARGET_LABELS, s.target)}: ${s.keywords.length}`).join('; ')})`}
            .
          </p>

          {isAdmin && (
            <SeoCoreBuildPanel
              versionId={versionId}
              lang={lang}
              // Прежний бэкенд `providers` не шлёт (L-011).
              volumeProvider={(data.providers as typeof data.providers | undefined)?.volume}
              run={run}
              loadError={build.isError ? build.error : null}
              onRetry={() => void build.refetch()}
            />
          )}

          {isAdmin && onUseMetaProposal && (
            <SeoMetaPanel versionId={versionId} lang={lang} onUse={onUseMetaProposal} />
          )}
        </>
      )}

      <FaqPanel versionId={versionId} lang={lang} isAdmin={isAdmin} keywords={faqKeywords} />

      {data && <SeoCoreBody tab={tab} data={data} isAdmin={isAdmin} versionId={versionId} />}
    </div>
  );
};
