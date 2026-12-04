import { splitParagraphs } from '@/lib/book-analysis/format';
import type { BookFormData } from './BookForm.types';
import type { BookVersionDetail, SeoMetaProposal } from '@/types/api-schema';
import type { UseFormSetValue } from 'react-hook-form';

/**
 * Values the «Generate meta from core» proposal puts into the version form (F09-6, decision
 * `F09 | F09-6` Q2): only the meta title, the meta description and the version description
 * (`BookVersion.description` — the form field `description`, sent as `description` of
 * `PATCH versions/:id`). Short description, short summary, slug, canonical, robots, OG and Twitter
 * are never touched. An absent key — the step was skipped: the field keeps its value.
 */
export type BookFormPrefill = Partial<
  Pick<BookFormData, 'seoMetaTitle' | 'seoMetaDescription' | 'description'>
>;

// Quotes stay as they are: the text goes into an element, not an attribute, and the backend
// (`@RichHtml`, sanitize-html) stores them unescaped — `versionHoldsPrefill` compares with that.
const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * The description of the proposal is plain text with paragraphs split by an empty line
 * (`splitParagraphs`, as the analysis blocks); the field is rich HTML (`AdminRichTextEditor`,
 * `@RichHtml` on the backend): each paragraph becomes `<p>`, a single line break inside it —
 * a space, the text is escaped.
 */
export const plainTextToHtml = (text: string): string =>
  splitParagraphs(text)
    .map((p) => `<p>${escapeHtml(p.replace(/\s*\r?\n\s*/g, ' '))}</p>`)
    .join('');

/** The proposal as form values: a `null` part (step skipped) is left out. */
export const seoProposalPrefill = (proposal: SeoMetaProposal): BookFormPrefill => ({
  ...(proposal.metaTitle !== null ? { seoMetaTitle: proposal.metaTitle } : {}),
  ...(proposal.metaDescription !== null ? { seoMetaDescription: proposal.metaDescription } : {}),
  ...(proposal.description !== null ? { description: plainTextToHtml(proposal.description) } : {}),
});

/**
 * Writes `values` into the fields the proposal puts into the form (only those, Q2), dirty. A re-read
 * version passes the values the form held, so hand edits are not replaced by the raw proposal.
 */
export const writePrefill = (
  setValue: UseFormSetValue<BookFormData>,
  prefill: BookFormPrefill,
  values: BookFormPrefill
): void => {
  const options = { shouldDirty: true, shouldValidate: false };
  if (prefill.seoMetaTitle !== undefined)
    setValue('seoMetaTitle', values.seoMetaTitle ?? '', options);
  if (prefill.seoMetaDescription !== undefined) {
    setValue('seoMetaDescription', values.seoMetaDescription ?? '', options);
  }
  if (prefill.description !== undefined) setValue('description', values.description ?? '', options);
};

/**
 * The version already holds every value of the proposal (it was written): a re-read of such a
 * version ends the proposal. A version re-read before the write (the meta save still in flight,
 * a category or a tag changed on Overview) does not: the form puts the proposal back over it.
 */
export const versionHoldsPrefill = (
  version: BookVersionDetail,
  prefill: BookFormPrefill
): boolean =>
  (prefill.seoMetaTitle === undefined || prefill.seoMetaTitle === (version.seo?.metaTitle ?? '')) &&
  (prefill.seoMetaDescription === undefined ||
    prefill.seoMetaDescription === (version.seo?.metaDescription ?? '')) &&
  (prefill.description === undefined || prefill.description === (version.description ?? ''));
