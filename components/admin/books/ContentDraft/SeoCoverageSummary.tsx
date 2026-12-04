import type { FC } from 'react';
import type { SeoCoverage, SeoEntityCoverage } from '@/types/api-schema';
import styles from './ContentDraft.module.scss';
import { SEO_CORE_NONE_TEXT, seoMainUsedText, seoWarningText } from './seoCoverage.utils';

/** Main keys used and the warnings of one text: no warnings — only the count. */
const CoverageLines: FC<{ coverage: SeoCoverage; title?: string }> = ({ coverage, title }) => (
  <>
    <p className={styles.hint}>
      {title ? `${title}: ` : ''}
      {seoMainUsedText(coverage.primaryUsed, coverage.primaryTotal)}
    </p>
    {coverage.warnings.length > 0 && (
      <ul className={styles.list}>
        {coverage.warnings.map((w, i) => (
          <li key={`${w.kind}:${w.phrase ?? ''}:${w.page ?? ''}:${i}`}>{seoWarningText(w)}</li>
        ))}
      </ul>
    )}
  </>
);

export interface SeoCoverageSummaryProps {
  /** `seoCoverage` of the run; absent — the run had no keywords of the SEO core. */
  coverage: SeoCoverage | undefined;
}

/**
 * SEO coverage of a Summary or Analysis run (`F09-6`, `product.md` §7): main keys used and the
 * warnings of the server. Warnings only — they never block «read». The run is re-read after
 * «Discard run» and polling, so the summary follows it without its own request.
 */
export const SeoCoverageSummary: FC<SeoCoverageSummaryProps> = ({ coverage }) => (
  <section className={styles.block} aria-label="SEO coverage" data-testid="seo-coverage">
    {coverage ? (
      <CoverageLines coverage={coverage} />
    ) : (
      <p className={styles.hint}>{SEO_CORE_NONE_TEXT}</p>
    )}
  </section>
);

export interface SeoEntityCoverageListProps {
  /** `seoCoverage` of a World run: one summary per entity page; absent — no page had keywords. */
  coverage: SeoEntityCoverage[] | undefined;
  /** Name of an entity by its key from the data of the run; unknown — the key itself. */
  nameOf?: (entityKey: string) => string;
}

/** SEO coverage of a World run by entity pages (decision `F09 | F09-6` Q7), titled by the entity name. */
export const SeoEntityCoverageList: FC<SeoEntityCoverageListProps> = ({
  coverage,
  nameOf = (entityKey) => entityKey,
}) => (
  <section className={styles.block} aria-label="SEO coverage" data-testid="seo-coverage">
    {coverage && coverage.length > 0 ? (
      coverage.map((entity) => (
        <div key={entity.entityKey} data-testid={`seo-coverage-${entity.entityKey}`}>
          <CoverageLines coverage={entity} title={nameOf(entity.entityKey)} />
        </div>
      ))
    ) : (
      <p className={styles.hint}>{SEO_CORE_NONE_TEXT}</p>
    )}
  </section>
);
