import { useEffect, useMemo, useRef } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type Resolver } from 'react-hook-form';
import type { BookFormData } from './BookForm.types';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { BookVersionDetail } from '@/types/api-schema';
import { buildBookVersionSchema, requiredContentFieldsFor } from './bookVersionSchema';
import { versionHoldsPrefill, writePrefill, type BookFormPrefill } from './seoPrefill';

interface UseBookFormProps {
  lang: SupportedLang;
  initialData?: BookVersionDetail;
  initialTitle?: string;
  initialAuthor?: string;
  /** Proposal values put over the loaded version (F09-6); not saved by the form itself. */
  prefill?: BookFormPrefill | null;
  /** The form was reset over an applied proposal: the owner of `prefill` drops it. */
  onPrefillCleared?: () => void;
}

/**
 * Слаг языковой версии. У версии, которой свой слаг ещё не задали (`null`), её действующий
 * публичный адрес - слаг книги (`getOverview` на бэкенде падает на `Book.slug`), поэтому поле
 * показывает его: сохранение не меняет адрес побочным эффектом, сменить слаг на свой для языка
 * редактор может только явно.
 */
export const versionSlugOf = (version: BookVersionDetail): string =>
  version.slug || version.bookSlug || '';

export const useBookForm = (props: UseBookFormProps) => {
  const { lang, initialData, initialTitle, initialAuthor, prefill, onPrefillCleared } = props;

  // Черновик сохраняется с любым наполнением; у версии, которая уже выходила наружу, нельзя
  // стереть заполненные описание и обложку. Разбор случаев — в `requiredContentFieldsFor`.
  // Слаг, с которым форма открылась: его же получают схема и проверка занятости в поле слага.
  const keptSlug = initialData ? versionSlugOf(initialData) : undefined;
  const schema = useMemo(
    () => buildBookVersionSchema(requiredContentFieldsFor(initialData), keptSlug),
    [initialData, keptSlug]
  );

  const form = useForm<BookFormData>({
    resolver: zodResolver(schema) as unknown as Resolver<BookFormData>,
    defaultValues: initialData
      ? {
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
          seoTwitterCard:
            (initialData.seo?.twitterCard as 'summary' | 'summary_large_image') || 'summary',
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
        }
      : {
          bookSlug: '',
          author: initialAuthor || '',
          coverImageUrl: '',
          description: '',
          isFree: true,
          language: lang,
          referralUrl: '',
          primaryCategoryId: '',
          firstPublishedYear: '',
          editionPublishedYear: '',
          seoMetaTitle: '',
          seoMetaDescription: '',
          seoCanonicalUrl: '',
          seoRobots: 'index, follow',
          seoOgTitle: '',
          seoOgDescription: '',
          seoOgImageUrl: '',
          seoTwitterCard: 'summary',
          title: initialTitle || '',
          type: 'text' as const,
          originalLanguage: '',
          copyrightStatus: '',
          authorPageUrl: '',
          authorId: '',
          characters: [],
          quotes: [],
          faq: [],
          themes: [],
          originalTitle: '',
          alternativeTitles: [],
          shortDescription: '',
          summaryShort: '',
          symbols: [],
          coverAlt: '',
          seoOgImageAlt: '',
        },
  });

  const { reset, watch, setValue, getValues } = form;

  /** The proposal is being put into the form: the OG sync below stays off (decision `F09 | F09-6`). */
  const prefilling = useRef(false);
  /** The proposal object already put into the form: a new «Use in form» brings a new object. */
  const applied = useRef<BookFormPrefill | null>(null);

  /**
   * The version object last put into the form: a repeated run of the effect (Strict Mode, a new
   * proposal over the same version) does not reset the form — the applied proposal would be lost.
   */
  const resetFor = useRef<BookVersionDetail | null>(null);

  // Update form when initialData changes
  useEffect(() => {
    // Поля предложения получают `values`; синхронизация OG в это время молчит.
    const put = (p: BookFormPrefill, values: BookFormPrefill) => {
      prefilling.current = true;
      try {
        writePrefill(setValue, p, values);
      } finally {
        prefilling.current = false;
      }
    };
    if (initialData && resetFor.current !== initialData) {
      // Перечитанная версия стирает применённое предложение (`reset`); пока версия его не хранит,
      // в поля возвращается то, что в них было (правка редактора), а не текст модели.
      const wipesApplied =
        resetFor.current !== null && prefill != null && applied.current === prefill;
      const [seoMetaTitle, seoMetaDescription, description] = getValues([
        'seoMetaTitle',
        'seoMetaDescription',
        'description',
      ]);
      resetFor.current = initialData;
      reset({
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
        seoTwitterCard:
          (initialData.seo?.twitterCard as 'summary' | 'summary_large_image') || 'summary',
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
      if (wipesApplied && prefill) {
        // Версия уже хранит предложение — страница его сбрасывает; перечитана до записи (мета ещё
        // летит, сменились категории или теги) — поля предложения возвращаются в форму.
        if (versionHoldsPrefill(initialData, prefill)) onPrefillCleared?.();
        else put(prefill, { seoMetaTitle, seoMetaDescription, description });
      }
    }
    // Предложение «Generate meta from core» ложится поверх загруженной версии (решение
    // `F09 | F09-6` Q2) один раз на объект предложения, пока версию не перечитали до записи; импорт
    // JSON и сохранение снимают предложение со страницы сами (`useBookVersionLogic`).
    if (prefill && applied.current !== prefill) {
      applied.current = prefill;
      put(prefill, prefill);
    }
  }, [initialData, reset, prefill, setValue, getValues, onPrefillCleared]);

  // Auto-fill OG and Twitter fields when entering Meta Title, Meta Description, and Cover Image/Alt
  useEffect(() => {
    const subscription = watch((value, { name }) => {
      if (prefilling.current) return;
      // Auto-fill on Meta Title input
      if (name === 'seoMetaTitle') {
        const newTitle = value.seoMetaTitle || '';
        // Always sync OG Title with Meta Title
        setValue('seoOgTitle', newTitle, { shouldValidate: false, shouldDirty: false });
      }

      // Auto-fill on Meta Description input
      if (name === 'seoMetaDescription') {
        const newDescription = value.seoMetaDescription || '';
        // Always sync OG Description with Meta Description
        setValue('seoOgDescription', newDescription, { shouldValidate: false, shouldDirty: false });
      }

      // Auto-fill on Cover Image URL
      if (name === 'coverImageUrl') {
        const newCoverImage = value.coverImageUrl || '';
        // Always sync OG Image URL with Cover Image URL
        setValue('seoOgImageUrl', newCoverImage, { shouldValidate: false, shouldDirty: false });
      }

      // Auto-fill on Cover Image Alt Text
      if (name === 'coverAlt') {
        const newCoverAlt = value.coverAlt || '';
        // Always sync OG Image Alt with Cover Alt
        setValue('seoOgImageAlt', newCoverAlt, { shouldValidate: false, shouldDirty: false });
      }
    });

    return () => subscription.unsubscribe();
  }, [watch, setValue]);

  return { ...form, keptSlug };
};
