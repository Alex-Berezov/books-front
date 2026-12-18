import type { BookFormData } from './BookForm.types';
import type { BookVersionDetail } from '@/types/api-schema';

/**
 * Слаг языковой версии. У версии, которой свой слаг ещё не задали (`null`), её действующий
 * публичный адрес - слаг книги (`getOverview` на бэкенде падает на `Book.slug`), поэтому поле
 * показывает его: сохранение не меняет адрес побочным эффектом, сменить слаг на свой для языка
 * редактор может только явно.
 */
export const versionSlugOf = (version: BookVersionDetail): string =>
  version.slug || version.bookSlug || '';

/** Значения формы по загруженной версии: начальные и после перечитывания. */
export const versionFormValues = (initialData: BookVersionDetail): BookFormData => ({
  bookSlug: versionSlugOf(initialData),
  author: initialData.author,
  coverImageUrl: initialData.coverImageUrl || '',
  description: initialData.description || '',
  isFree: initialData.isFree,
  language: initialData.language,
  referralUrl: initialData.referralUrl || '',
  primaryCategoryId: initialData.primaryCategoryId || '',
  firstPublishedYear: initialData.firstPublishedYear ?? '',
  editionPublishedYear: initialData.editionPublishedYear ?? '',
  seoMetaTitle: initialData.seo?.metaTitle || '',
  seoMetaDescription: initialData.seo?.metaDescription || '',
  seoCanonicalUrl: initialData.seo?.canonicalUrl || '',
  seoRobots: initialData.seo?.robots || 'index, follow',
  seoOgTitle: initialData.seo?.ogTitle || '',
  seoOgDescription: initialData.seo?.ogDescription || '',
  seoOgImageUrl: initialData.seo?.ogImageUrl || '',
  seoTwitterCard: (initialData.seo?.twitterCard as 'summary' | 'summary_large_image') || 'summary',
  title: initialData.title,
  type: initialData.type,
  originalLanguage: initialData.originalLanguage || '',
  copyrightStatus: initialData.copyrightStatus || '',
  authorPageUrl: initialData.authorPageUrl || '',
  authorId: initialData.authorId || '',
  characters: initialData.characters || [],
  quotes: initialData.quotes || [],
  faq: initialData.faq || [],
  themes: initialData.themes || [],
  originalTitle: initialData.originalTitle || '',
  alternativeTitles: initialData.alternativeTitles || [],
  shortDescription: initialData.shortDescription || '',
  summaryShort: initialData.summaryShort || '',
  symbols: initialData.symbols || [],
  coverAlt: initialData.coverAlt || '',
  seoOgImageAlt: initialData.seo?.ogImageAlt || '',
});
