/**
 * FAQ items of a book version (F09-7, block «Questions about the book»): the editor's list on the
 * «SEO» tab, section «Main — FAQ». Admin and content manager. Backend:
 * `books/src/modules/book-faq/book-faq.controller.ts` (`@Controller('admin')`).
 */

import {
  httpDeleteAuth,
  httpGetAuth,
  httpPatchAuth,
  httpPostAuth,
  httpPutAuth,
} from '@/lib/http-client';
import type {
  BookFaqItem,
  CreateBookFaqItemRequest,
  ReorderBookFaqRequest,
  UpdateBookFaqItemRequest,
} from '@/types/api-schema';

/** Every status, in display order (`position, id`). */
export const getBookFaq = async (versionId: string): Promise<BookFaqItem[]> =>
  httpGetAuth<BookFaqItem[]>(`/admin/versions/${encodeURIComponent(versionId)}/faq`);

/** Manual item: `read` at once, at the end of the list; a 13th item answers 409. */
export const createBookFaqItem = async (
  versionId: string,
  data: CreateBookFaqItemRequest
): Promise<BookFaqItem> =>
  httpPostAuth<BookFaqItem>(`/admin/versions/${encodeURIComponent(versionId)}/faq`, data);

/** New order: the full set of item ids of the version; answers the reordered list. */
export const reorderBookFaq = async (
  versionId: string,
  data: ReorderBookFaqRequest
): Promise<BookFaqItem[]> =>
  httpPutAuth<BookFaqItem[]>(`/admin/versions/${encodeURIComponent(versionId)}/faq/order`, data);

/** Edit of an item: status and origin stay. */
export const updateBookFaqItem = async (
  itemId: string,
  data: UpdateBookFaqItemRequest
): Promise<BookFaqItem> =>
  httpPatchAuth<BookFaqItem>(`/admin/faq-items/${encodeURIComponent(itemId)}`, data);

/** 204 without a body (`T104l`: an explicit `<void>`). */
export const deleteBookFaqItem = async (itemId: string): Promise<void> =>
  httpDeleteAuth<void>(`/admin/faq-items/${encodeURIComponent(itemId)}`);

/** «Mark as read» (idempotent): only a `read` item goes to the site. */
export const markBookFaqItemRead = async (itemId: string): Promise<BookFaqItem> =>
  httpPostAuth<BookFaqItem>(`/admin/faq-items/${encodeURIComponent(itemId)}/read`);
