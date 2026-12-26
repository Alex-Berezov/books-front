import { useEffect, useMemo, useRef } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type Resolver } from 'react-hook-form';
import type { BookFormData } from './BookForm.types';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { BookVersionDetail } from '@/types/api-schema';
import { buildBookVersionSchema, requiredContentFieldsFor } from './bookVersionSchema';
import { versionHoldsPrefill, writePrefill, type BookFormPrefill } from './seoPrefill';
import { OG_SOURCE, sameValue, withOgFollowing } from './typedAfterSave';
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
  /** Версия из ответа перечитывания после записи/импорта: снимки и флаг живут, пока она не легла. */
  settledVersion?: BookVersionDetail;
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
    settledVersion,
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

  const { reset, watch, setValue, getValues, getFieldState } = form;

  /** The proposal is being put into the form: the OG sync below stays off (decision `F09 | F09-6`). */
  const prefilling = useRef(false);
  /** The proposal object already put into the form: a new «Use in form» brings a new object. */
  const applied = useRef<BookFormPrefill | null>(null);

  const { saving, markSaveStart, markSaveEnd, takeTyped, dropSnapshots } = useSaveSnapshots(
    getValues,
    !!holdReads
  );
  const held = !!holdReads || saving;

  /** Импорт записал поля сам: версия после него побеждает набранное (`T236`); флаг живёт до её `reset`. */
  const imported = useRef(false);
  useEffect(() => {
    if (importing) {
      dropSnapshots();
      imported.current = true;
    }
  }, [importing, dropSnapshots]);

  /**
   * The version object last put into the form: a repeated run of the effect (Strict Mode, a new
   * proposal over the same version) does not reset the form. Starts at the version the default
   * values came from: a form mounted while the version is re-read (held) knows its fields.
   */
  const resetFor = useRef<BookVersionDetail | null>(initialData ?? null);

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
      // Набранное считается только против той же версии (переключатель языков без перемонтирования).
      const previous =
        resetFor.current && resetFor.current.id === initialData.id
          ? versionFormValues(resetFor.current)
          : null;
      resetFor.current = initialData;
      const typed = getValues();
      const fresh = versionFormValues(initialData);
      const taken = withOgFollowing(
        takeTyped(typed, fresh, previous),
        (key) => getFieldState(key).isDirty
      );
      // Страница сняла предложение меты: его значения - не набранное редактором.
      const dropped = prefill == null ? applied.current : null;
      if (dropped) applied.current = null;
      const keep = (imported.current ? [] : taken).filter(
        (key) =>
          !(
            dropped &&
            key in dropped &&
            sameValue(typed[key], dropped[key as keyof BookFormPrefill])
          )
      );
      imported.current = false;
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
    const landed = settledVersion === undefined || settledVersion === initialData;
    if (!held && landed) dropSnapshots();
    // Импорт идёт под `held` и перечитывает версию внутри себя: после него флаг не живёт (`T242`).
    if (!held && landed && resetFor.current === initialData) imported.current = false;
  }, [
    initialData,
    reset,
    prefill,
    setValue,
    getValues,
    getFieldState,
    onPrefillCleared,
    held,
    settledVersion,
    takeTyped,
    dropSnapshots,
  ]);

  // Поля OG заполняются из источников по таблице `OG_SOURCE` (она же решает, что набрано, а что записано синхронизацией)
  useEffect(() => {
    const subscription = watch((value, { name }) => {
      if (prefilling.current) return;
      for (const [ogField, source] of Object.entries(OG_SOURCE)) {
        if (name === source) {
          setValue(ogField as keyof BookFormData, value[source] || '', {
            shouldValidate: false,
            shouldDirty: false,
          });
        }
      }
    });

    return () => subscription.unsubscribe();
  }, [watch, setValue]);

  return { ...form, keptSlug, markSaveStart, markSaveEnd };
};
