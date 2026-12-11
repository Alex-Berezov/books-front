import { errorText } from '@/lib/admin/request-errors';
import type { SeoPick } from './SeoTab.types';
import type {
  SeoCore,
  SeoCoreSection,
  SeoIntent,
  SeoKeyword,
  SeoKeywordOrigin,
  SeoPlacementRequest,
  SeoTarget,
  SeoVolumeTier,
} from '@/types/api-schema';

/** Section titles in the order of `product.md` §1 (admin labels are English, like the other tabs). */
export const SEO_TARGET_LABELS: Record<SeoTarget, string> = {
  main_meta: 'Main — meta',
  main_description: 'Main — description',
  main_faq: 'Main — FAQ',
  summary: 'Summary',
  analysis: 'Analysis',
  world: 'World',
  world_entity: 'World — entity',
  excluded: 'Excluded',
};

export const SEO_TARGETS = Object.keys(SEO_TARGET_LABELS) as SeoTarget[];

/**
 * Label of an enum value; a value the backend added before the front knows it is shown as is,
 * not as an empty cell or «undefined».
 */
export const seoLabel = <K extends string>(labels: Record<K, string>, value: K): string =>
  (labels as Partial<Record<string, string>>)[value] ?? value;

/** Frequency groups `high` → `low`, as the filter offers them. */
export const SEO_TIERS: readonly SeoVolumeTier[] = ['high', 'mid', 'low'];

/** Intent words of `product.md` §2. */
export const SEO_INTENT_LABELS: Record<SeoIntent, string> = {
  read: 'read',
  plot: 'plot',
  meaning: 'meaning',
  character: 'character',
  quote: 'quote',
  question: 'question',
  find: 'find the book',
  offtopic: 'off-topic',
};

/** «Откуда» of `product.md` §2: template, model, DataForSEO, GSC, manual. */
export const SEO_ORIGIN_LABELS: Record<SeoKeywordOrigin, string> = {
  template: 'template',
  llm: 'model',
  dataforseo: 'DataForSEO',
  gsc: 'GSC',
  manual: 'manual',
};

/**
 * Limits of the backend DTO (`books/src/modules/seo-core/seo-core.limits.ts`,
 * `SEO_CORE_LIMITS`): a longer value is refused with 400 as a whole.
 */
export const SEO_LIMITS = { phrase: 200, excludeReason: 64, bulkIds: 500 } as const;

/**
 * A response of a server older than the front (L-011): a field the front already reads may be
 * absent. Named in the type, so neither the texts nor their tests cast a response to read it.
 */
export type OlderServer<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

/** A keyword row as an older server sends it: сервер старше фронта — поля usage нет до выката F09-6. */
type UsageRow = OlderServer<Pick<SeoKeyword, 'usage'>, 'usage'>;

/** Number and estimate never mix: an estimate is always marked, never shown as a number. */
export const frequencyLabel = (keyword: SeoKeyword): string => {
  if (keyword.volume !== null) {
    return keyword.tier === null ? String(keyword.volume) : `${keyword.volume} · ${keyword.tier}`;
  }
  if (keyword.tier !== null) return `${keyword.tier} (estimate)`;
  return '—';
};

/**
 * «Usage» column (`F09-6`, `product.md` §7; decision `F09 | F09-5 круг 2` A): found or not, exact
 * occurrences, a main keyword. `null` — the section has no checked text; absent — an older server.
 * Overuse is not counted here: the run summary takes the warnings of the server (decision
 * `F09 | F09-6` Q7).
 */
export const usageLabel = (keyword: UsageRow): string => {
  const { usage } = keyword;
  if (usage == null) return '—';
  return `${usage.found ? 'found' : 'not found'}, exact ${usage.exact}${usage.primary ? ', main' : ''}`;
};

/** Main keywords of a section in its text: used of all, and the main ones the text misses. */
export interface SeoSectionUsage {
  used: number;
  total: number;
  /** Main keywords not in the text (decision `F09 | F09-6` Q1). */
  missing: number;
}

/**
 * Main keywords of a section (`usage.primary`), counted on the whole section — never on a filtered
 * list. Every row without `usage` (no checked text, or an older server without the field) or no main
 * keyword among the checked ones — no counter (`null`), never «0 of 0».
 */
export const sectionUsage = (section: {
  keywords: readonly UsageRow[];
}): SeoSectionUsage | null => {
  const main = section.keywords.filter((k) => k.usage?.primary === true);
  if (main.length === 0) return null;
  const used = main.filter((k) => k.usage?.found === true).length;
  return { used, total: main.length, missing: main.length - used };
};

/**
 * Sections whose rows are checked against a text — a hand copy of `USAGE_TARGETS`
 * (`books/src/modules/seo-core/seo-usage.service.ts`); world and excluded rows have no text of their
 * own. `main_faq` is checked against the read FAQ pairs of the version (decision `F09 | F09-7a` Q10),
 * `main_meta` against the saved meta title and description of the version (`F09-9`, card item 9).
 */
const USAGE_TARGETS: readonly SeoTarget[] = [
  'summary',
  'analysis',
  'world_entity',
  'main_meta',
  'main_description',
  'main_faq',
];

/**
 * The empty list of a section under «Not used in text», counted on the unfiltered section: a
 * section never checked against a text says so; one whose text is not there yet waits for it;
 * unused rows hidden by the tier filter are not «all used»; only then every checked keyword is in
 * the text. Without the filter — «No keywords.».
 */
export const sectionEmptyText = (
  section: { target: SeoTarget; keywords: readonly UsageRow[] },
  filters: Pick<SeoFilters, 'unused'>
): string => {
  if (!filters.unused || section.keywords.length === 0) return 'No keywords.';
  if (!USAGE_TARGETS.includes(section.target)) return 'Not checked against a text.';
  if (section.keywords.every((k) => k.usage == null)) return 'No checked text yet.';
  if (section.keywords.some(isUnused)) return 'No unused keywords under these filters.';
  return 'Every checked keyword is in the text.';
};

/**
 * State of the core for the header (`tech.md` §2, `product.md` §5): a run being built — «Building»;
 * a build (F09-3) sets `volumeSource`. `builtAt` without `volumeSource` is a core seeded by the
 * template seed of F09-1 (the route is gone since F09-3, such cores may still exist).
 */
export const coreStateLabel = (
  core: Pick<SeoCore, 'builtAt' | 'volumeSource'>,
  building = false
): string => {
  // Ход «Build SEO core» идёт (F09-3, `product.md` §5): «собирается» главнее прошлой сборки.
  if (building) return 'Building';
  if (!core.builtAt) return 'Not built';
  const at = new Date(core.builtAt).toLocaleString();
  if (!core.volumeSource) return `Templates only (${at}), no build yet`;
  return `Built ${at}`;
};

/**
 * Sources of `SeoCore.volumeSource` (`tech.md` §2) in the words of `product.md` §5. GSC does not
 * measure the volume (decision `F09 | F09-4` Q1): its numbers are the GSC column.
 */
const VOLUME_SOURCE_LABELS: Record<string, string> = {
  dataforseo: 'DataForSEO',
  estimate: 'estimate (model)',
};

/** Frequency source of the header: none until a build; an unknown value is shown as is. */
export const volumeSourceLabel = (core: Pick<SeoCore, 'volumeSource'>): string => {
  if (!core.volumeSource) return 'none (no build yet)';
  return VOLUME_SOURCE_LABELS[core.volumeSource] ?? core.volumeSource;
};

/**
 * Sources available now (`F09-4`): the next build may skip DataForSEO if the volume
 * was measured recently (`F09-8`). A server older than the front
 * does not send `providers` (L-011): the label says so instead of crashing the tab.
 */
export const providersLabel = (core: Pick<SeoCore, 'providers'>): string => {
  const providers = core.providers as SeoCore['providers'] | undefined;
  if (!providers) return 'unknown';
  // A source the front does not know yet (newer backend) is shown by its code, not as «undefined».
  const volume = VOLUME_SOURCE_LABELS[providers.volume] ?? providers.volume;
  return `Volume: ${volume}; GSC: ${providers.gsc ? 'on' : 'off'}`;
};

export type SeoTierFilter = SeoVolumeTier | 'none' | 'all';
export type SeoTargetFilter = SeoTarget | 'all';

export interface SeoFilters {
  target: SeoTargetFilter;
  tier: SeoTierFilter;
  /** «Not used in text» (`F09-6`): only rows checked against a text and not found in it. */
  unused: boolean;
}

export const SEO_NO_FILTERS: SeoFilters = { target: 'all', tier: 'all', unused: false };

/** A row checked against the text of its section and not found there. */
export const isUnused = (keyword: UsageRow): boolean =>
  keyword.usage != null && !keyword.usage.found;

/**
 * Sections to show: the section filter hides the others, the tier filter thins the lists. The
 * order is the server one (`compareKeywords`, `seo-core.service.ts`) and is never re-sorted here:
 * a browser locale would order equal phrases unlike the server and the CSV.
 */
export const filterSections = (
  sections: readonly SeoCoreSection[],
  filters: SeoFilters
): SeoCoreSection[] =>
  sections
    .filter((s) => filters.target === 'all' || s.target === filters.target)
    .map((s) => ({
      target: s.target,
      keywords: s.keywords.filter((k) => {
        // Строка без проверенного текста не «не использована»: проверять её не с чем.
        if (filters.unused && !isUnused(k)) return false;
        if (filters.tier === 'all') return true;
        // «Без группы» — по одной группе: число без группы тоже сюда, иначе оно видно
        // только без фильтра.
        if (filters.tier === 'none') return k.tier === null;
        return k.tier === filters.tier;
      }),
    }));

/**
 * Keyword ids shown on the tab: a selection never outlives its rows nor hides behind a filter —
 * a bulk action touches only what the editor sees.
 */
export const visibleIds = (sections: readonly SeoCoreSection[]): Set<string> =>
  new Set(sections.flatMap((s) => s.keywords.map((k) => k.id)));

/**
 * Refusal text of a SEO endpoint — the server text as is: the 409 of a manual add is either
 * a duplicate phrase or a full core (`seo-core.service.ts`), and the server names which.
 */
export const seoErrorText = (error: unknown): string => errorText(error, 'Request failed');

/**
 * Placeholder of a pick before a section is chosen: the bar, the add form and the row move keep
 * their own «chosen» flag and never send it unchosen.
 */
export const SEO_DEFAULT_PICK: SeoPick = { target: 'main_meta', entityKey: '' };

/** A phrase the server takes: a letter or a digit (`@Matches` of `add-seo-keyword.dto.ts`). */
export const hasPhraseText = (phrase: string): boolean => /[\p{L}\p{N}]/u.test(phrase);

/**
 * A pick is complete: a world_entity needs the entity key of the version; `current` — the entity
 * of a row already on a hero page, which a move must change.
 */
export const isPickReady = (pick: SeoPick, current?: string): boolean =>
  pick.target !== 'world_entity' || (pick.entityKey !== '' && pick.entityKey !== current);

/** Body of a move: entity only for `world_entity`, reason only for `excluded` (empty — `editor`). */
export const pickRequest = (pick: SeoPick, reason = ''): SeoPlacementRequest => {
  const excludeReason = reason.trim();
  return {
    target: pick.target,
    ...(pick.target === 'world_entity' ? { entityKey: pick.entityKey } : {}),
    ...(pick.target === 'excluded' && excludeReason ? { excludeReason } : {}),
  };
};
