import { useEffect, useMemo, useRef } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type Resolver } from 'react-hook-form';
import type { BookFormData } from './BookForm.types';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { BookVersionDetail } from '@/types/api-schema';
import { buildBookVersionSchema, requiredContentFieldsFor } from './bookVersionSchema';
import { versionHoldsPrefill, writePrefill, type BookFormPrefill } from './seoPrefill';
import { useSaveSnapshots } from './useSaveSnapshots';
import { versionFormValues, versionSlugOf } from './versionFormValues';

interface UseBookFormProps {
  lang: SupportedLang;
  initialData?: BookVersionDetail;
  initialTitle?: string;
  initialAuthor?: string;
  /** Proposal values put over the loaded version (F09-6); not saved by the form itself. */
  prefill?: BookFormPrefill | null;
  /** The form was reset over an applied proposal: the owner of `prefill` drops it. */
  onPrefillCleared?: () => void;
  /**
   * Идёт запись версии, её перечитывание или импорт: перечитанная версия в форму не ложится,
   * иначе поля, набранные после нажатия «Update Version», стираются. После - один `reset`,
   * набранное возвращается.
   */
  holdReads?: boolean;
  /** Идёт импорт JSON: он пишет поля сам, снимок записи ему не нужен. */
  importing?: boolean;
}

export const useBookForm = (props: UseBookFormProps) => {
  const {
    lang,
    initialData,
    initialTitle,
    initialAuthor,
    prefill,
    onPrefillCleared,
    holdReads,
    importing,
  } = props;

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
      ? versionFormValues(initialData)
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

  const { saving, markSaveStart, markSaveEnd, takeTyped, dropSnapshots } = useSaveSnapshots(
    getValues,
    !!holdReads
  );
  const held = !!holdReads || saving;

  useEffect(() => {
    if (importing) dropSnapshots();
  }, [importing, dropSnapshots]);

  /**
   * The version object last put into the form: a repeated run of the effect (Strict Mode, a new
   * proposal over the same version) does not reset the form — the applied proposal would be lost.
   * Starts at the version the default values came from: a form mounted while the version is being
   * re-read (held) still knows what is in its fields.
   */
  const resetFor = useRef<BookVersionDetail | null>(initialData ?? null);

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
    if (initialData && resetFor.current !== initialData && !held) {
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
      const typed = getValues();
      const fresh = versionFormValues(initialData);
      const keep = takeTyped(typed, fresh);
      reset(fresh);
      if (keep.length > 0) {
        // Поля, набранные после записи, возвращаются; синхронизация OG в это время молчит.
        prefilling.current = true;
        try {
          for (const key of keep) {
            setValue(key, typed[key] as never, { shouldDirty: true, shouldValidate: true });
          }
        } finally {
          prefilling.current = false;
        }
      }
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
    // Серия записей кончилась, а версия не перечитана (запись упала до инвалидации, ответ равен
    // прежнему): снимки не достаются следующему, чужому перечитыванию.
    if (!held) dropSnapshots();
  }, [
    initialData,
    reset,
    prefill,
    setValue,
    getValues,
    onPrefillCleared,
    held,
    takeTyped,
    dropSnapshots,
  ]);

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

  return { ...form, keptSlug, markSaveStart, markSaveEnd };
};
