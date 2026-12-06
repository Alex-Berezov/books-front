import type { SupportedLang } from '@/lib/i18n/lang';
import type { SeoKeyword, SeoMetaProposal, SeoTarget } from '@/types/api-schema';

/** Section picked for a move or an add; `entityKey` — only for `world_entity`. */
export interface SeoPick {
  target: SeoTarget;
  entityKey: string;
}

/**
 * Row action open on the tab — one at a time across all sections: a move/restore (the row's own
 * section, opened unset) or an exclusion straight away (`excluded`).
 */
export interface SeoRowAction {
  id: string;
  target: SeoTarget;
}

/** SeoTab component props (F09-2). */
export interface SeoTabProps {
  /** Book version ID */
  versionId: string;
  /**
   * The tab is for editors (`admin`, `content_manager`): the endpoints answer 403 to the rest, so
   * others see a stub and send no requests. `null` — the session is still loading.
   */
  isEditor: boolean | null;
  /**
   * «Build SEO core» (F09-3) — admin only, like the other runs (decision `F09 | F09-3` Q1): a
   * content manager edits the core but does not see the run and sends no run requests.
   */
  isAdmin: boolean;
  lang: SupportedLang;
  /**
   * «Use in form» of the «Generate meta from core» proposal (F09-6, admin only): the page puts it
   * into the version form on Overview without saving. Absent — the meta panel is not shown.
   */
  onUseMetaProposal?: (proposal: SeoMetaProposal) => void;
}

/** What the FAQ panel hands each item row (F09-7b): its state and the item actions. */
export interface FaqItemActions {
  busy: boolean;
  /** «Write FAQ» is on the way and its save step is ahead: it replaces the model drafts. */
  runReplacesDrafts: boolean;
  onMove: (index: number, by: -1 | 1) => void;
  onMarkRead: (id: string) => void;
  onDelete: (id: string) => void;
  /** `initialKeywordIds` — the choice the edit started from: unchanged, it is not sent. */
  onSave: (id: string, value: FaqDraft, initialKeywordIds: string[], done: () => void) => void;
}

/** The add form and the edit of an item. */
export interface FaqDraft {
  question: string;
  answer: string;
  isSpoiler: boolean;
  /** Ids of the `main_faq` keywords the item covers; an empty choice is allowed. */
  keywordIds: string[];
}

/** A keyword of the `main_faq` section an item may cover: its id and phrase. */
export type FaqKeyword = Pick<SeoKeyword, 'id' | 'phrase'>;
