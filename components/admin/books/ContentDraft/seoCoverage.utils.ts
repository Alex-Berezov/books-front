import type { SeoCoverageWarning } from '@/types/api-schema';

/**
 * Texts of the SEO coverage summary of a run (`F09-6`, `product.md` §7): the warnings come from the
 * server as they are (decision `F09 | F09-6` Q7) — the front never counts overuse itself, so an
 * entity name on its own page (`tech.md` §6) is never flagged here.
 */

/** The run had no keywords of the SEO core (decision `F09 | F09-5 круг 2` B). */
export const SEO_CORE_NONE_TEXT = 'SEO core: none';

/**
 * The summary is shown as soon as the coverage is there, and «SEO core: none» only for a ready run
 * without it: a building run has not checked its text yet, a failed run may have stopped before
 * the check, a discarded or older run may predate the field — «none» would claim «no keys» there.
 */
export const showsSeoCoverage = (run: { status: string; seoCoverage?: unknown } | null): boolean =>
  run !== null && (run.seoCoverage !== undefined || run.status === 'ready');

/**
 * Main keys of one text — the same words on the SEO tab (a section) and in the summary of a run
 * (`product.md` §8, decision `F09 | F09-6` Q1).
 */
export const seoMainUsedText = (used: number, total: number): string =>
  `Main keys used: ${used} of ${total}`;

/** Main keys the text misses, counted (the SEO tab, decision `F09 | F09-6` Q1). */
export const seoMainMissingText = (missing: number): string => `Main keys not in text: ${missing}`;

/** Page of a warning: 0 — the main page of the section. */
const pageText = (page: number | null): string =>
  page === null ? 'a page' : page === 0 ? 'the main page' : `page ${page}`;

/** Share 0..1 in percent with one decimal: «3.4%». */
const shareText = (share: number | null): string =>
  share === null ? 'over 3%' : `${Math.round(share * 1000) / 10}%`;

/** A warning in words; a kind the front does not know yet (newer backend) — by its code. */
export const seoWarningText = (warning: SeoCoverageWarning): string => {
  const phrase = warning.phrase === null ? 'a keyword' : `«${warning.phrase}»`;
  switch (warning.kind) {
    case 'overuse':
      return `Overuse: ${phrase} repeated verbatim ${warning.exact ?? 'more than two'} times on ${pageText(warning.page)} (more than twice)`;
    case 'density':
      return `Density: the words of the keywords are ${shareText(warning.share)} of ${pageText(warning.page)} (over 3%)`;
    case 'primary_missing':
      return `Main key not in text: ${phrase}`;
    default:
      return `Warning: ${String(warning.kind)}`;
  }
};
