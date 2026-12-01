import type { SeoTarget } from '@/types/api-schema';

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
}
