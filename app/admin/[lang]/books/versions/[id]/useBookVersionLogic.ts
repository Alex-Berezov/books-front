'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSnackbar } from 'notistack';
import { getBook } from '@/api/endpoints/admin/books';
import {
  useAudioChapters,
  useBookVersion,
  useUpdateBookVersion,
  useUpsertVersionSeo,
  useCreateBookVersion,
} from '@/api/hooks';
import {
  buildImportVersionPayload,
  buildUpdateVersionRequest,
  buildVersionSeoPayload,
  seoProposalPrefill,
  versionSlugOf,
} from '@/components/admin/books';
import {
  LINKABLE_VERSION_TABS,
  VERSION_TAB_PARAM,
} from '@/components/admin/books/BookVersionTabs/versionTab.constants';
import type { BookFormData, BookFormPrefill, TabType } from '@/components/admin/books';
import type { ApiError } from '@/types/api';
import type {
  UpdateBookVersionRequest,
  CreateBookVersionRequest,
  SeoMetaProposal,
} from '@/types/api-schema';

export const useBookVersionLogic = (versionId: string) => {
  const router = useRouter();
  const { enqueueSnackbar } = useSnackbar();

  // Active tab state
  const [activeTab, setActiveTab] = useState<TabType>('overview');
  // Ссылка «Open the Summary tab» из запуска перевода (F06-5b) ведёт сюда с `?tab=summary`.
  // Читается после монтирования: сервер рисует Overview, разметка не расходится при гидрации.
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get(VERSION_TAB_PARAM);
    const linked = LINKABLE_VERSION_TABS.find((t) => t === tab);
    if (linked) setActiveTab(linked);
  }, []);
  const [isImporting, setIsImporting] = useState(false);
  /**
   * «Use in form» of the «Generate meta from core» proposal (F09-6, decision `F09 | F09-6` Q2): the
   * values wait here, in the page, while the form on Overview is unmounted; nothing is saved until
   * the editor presses «Update Version». A successful save drops them.
   */
  const [formPrefill, setFormPrefill] = useState<BookFormPrefill | null>(null);
  const applySeoMetaProposal = (proposal: SeoMetaProposal) => {
    setFormPrefill(seoProposalPrefill(proposal));
    setActiveTab('overview');
  };
  /** The form was reset over the applied proposal (a re-read of the version): it is gone. */
  const clearFormPrefill = useCallback(() => setFormPrefill(null), []);

  // Load version data
  const { data: version, error, isLoading, isFetching, refetch } = useBookVersion(versionId);
  /** Версия из ответа последнего перечитывания после записи или импорта: форма ждёт именно её (`T242`). */
  const [settledVersion, setSettledVersion] = useState<typeof version>(undefined);

  // For audio versions, fetch chapters to validate publish-readiness.
  const isAudioVersion = version?.type === 'audio';
  const { data: audioChaptersData } = useAudioChapters(versionId, undefined, {
    enabled: isAudioVersion,
  });
  const audioChaptersCount = audioChaptersData?.items.length ?? 0;

  // Publish is blocked when an audio version has no audio chapters yet.
  const publishBlockedReason =
    isAudioVersion && audioChaptersCount === 0
      ? 'Add at least one audio chapter before publishing this audio version.'
      : null;

  // Mutation for creating new language versions
  const createVersionMutation = useCreateBookVersion();

  // Mutation for updating version
  const updateMutation = useUpdateBookVersion({
    onSuccess: () => {
      enqueueSnackbar('Book version updated successfully', { variant: 'success' });
    },
    onError: (error) => {
      enqueueSnackbar(`Failed to update book version: ${error.message}`, { variant: 'error' });
    },
  });

  // Mutation for updating SEO
  const seoMutation = useUpsertVersionSeo({
    onSuccess: () => {
      enqueueSnackbar('SEO metadata updated successfully', { variant: 'success' });
    },
    onError: (error: ApiError) => {
      enqueueSnackbar(`Failed to update SEO: ${error.message}`, { variant: 'error' });
    },
  });

  const isSubmitting = updateMutation.isPending || seoMutation.isPending || isImporting;
  // Пока идёт запись или перечитывание, перечитанная версия не ложится в форму (`T236`).
  const holdFormReads = isSubmitting || isFetching;

  /**
   * Successful publish handler
   */
  const handlePublishSuccess = () => {
    enqueueSnackbar('Version published successfully', { variant: 'success' });
  };

  /**
   * Successful unpublish handler
   */
  const handleUnpublishSuccess = () => {
    enqueueSnackbar('Version unpublished successfully', { variant: 'success' });
  };

  /**
   * Categories change handler
   */
  const handleCategoriesChange = () => {
    refetch();
  };

  /**
   * Tags change handler
   */
  const handleTagsChange = () => {
    refetch();
  };

  /**
   * Import book data for 5 languages from ChatGPT JSON
   */
  const handleImportJson = async (jsonDataString: string) => {
    if (!version) return;
    // Кнопка выключена на время записи и перечитывания, но открытая раньше модалка - нет (`T242`).
    // Отказ бросается: модалка остаётся открытой с вставленным JSON и показывает текст.
    if (holdFormReads) {
      throw new Error('Wait until the version is saved and reloaded, then import again');
    }
    setIsImporting(true);
    setSettledVersion(undefined);

    try {
      const data = JSON.parse(jsonDataString);
      const bookId = version.bookId;

      // Extract global details
      const globalData = {
        originalTitle: data.originalTitle || null,
        firstPublishedYear: data.firstPublishedYear ? Number(data.firstPublishedYear) : null,
        editionPublishedYear: data.editionPublishedYear ? Number(data.editionPublishedYear) : null,
        originalLanguage: data.originalLanguage || null,
      };

      // We need to fetch the existing versions of this book first to see what languages are already created
      // We can query the main book container endpoint or check version switcher data
      const bookContainer = await getBook(bookId);
      const existingVersions = bookContainer.versions || [];

      // We iterate over the translations (up to 5 languages: en, ru, es, pt, fr)
      const targetLanguages = ['en', 'ru', 'es', 'pt', 'fr'];
      const translations = data.translations || {};

      for (const langKey of targetLanguages) {
        const trans = translations[langKey];
        if (!trans) continue;

        // Check if version with this language already exists
        interface ExistingVersionItem {
          id: string;
          language?: string;
        }
        const matchedVersion = existingVersions.find(
          (v: ExistingVersionItem) => v.language === langKey
        );

        const versionPayload = {
          ...buildImportVersionPayload(trans, version),
          type: version.type,
          isFree: version.isFree,
          primaryCategoryId: version.primaryCategoryId || null,
          ...globalData,
        };

        let currentVersionId = '';

        if (matchedVersion) {
          // UPDATE existing version
          currentVersionId = matchedVersion.id;
          await updateMutation.mutateAsync({
            versionId: currentVersionId,
            data: versionPayload as UpdateBookVersionRequest,
          });
        } else {
          // CREATE new language version
          const createPayload = {
            language: langKey,
            ...versionPayload,
          };
          const newVersion = await createVersionMutation.mutateAsync({
            bookId,
            data: createPayload as CreateBookVersionRequest,
          });
          currentVersionId = newVersion.id;
        }

        // Upsert SEO fields for this language version if available in translations
        const seoData: Record<string, string> = {};
        if (trans.metaTitle) seoData.metaTitle = trans.metaTitle;
        if (trans.metaDescription) seoData.metaDescription = trans.metaDescription;
        if (trans.ogTitle) seoData.ogTitle = trans.ogTitle;
        if (trans.ogDescription) seoData.ogDescription = trans.ogDescription;
        if (trans.ogImageAlt) seoData.ogImageAlt = trans.ogImageAlt;

        if (Object.keys(seoData).length > 0) {
          await seoMutation.mutateAsync({
            versionId: currentVersionId,
            data: seoData,
          });
        }
      }

      enqueueSnackbar('Book data imported successfully across all languages', {
        variant: 'success',
      });
      // Импорт записал мету и описание сам: прежнее предложение меты больше не ложится в форму.
      setFormPrefill(null);
      setSettledVersion((await refetch()).data);
    } catch (err) {
      console.error('Import error:', err);
      const message = err instanceof Error ? err.message : 'Failed to parse or save imported JSON';
      enqueueSnackbar(message, { variant: 'error' });
      throw err;
    } finally {
      setIsImporting(false);
    }
  };

  /**
   * Form submission handler
   */
  const handleSubmit = async (formData: BookFormData): Promise<boolean> => {
    // Предложение, которое было в форме при отправке: «Use in form» нового хода, нажатая, пока
    // запись идёт, своё предложение не теряет (ревью круг 7).
    const submitted = formPrefill;
    setSettledVersion(undefined);

    // Сборщики запроса внутри `try`: исключение в них - это `false`, а не обрыв формы (`T242`).
    let built = false;
    try {
      // Слаг принадлежит этой языковой версии и уходит в её же запрос (`slug` в
      // `buildUpdateVersionRequest`). `Book.slug` общий на все языки, отсюда его не трогаем:
      // иначе слаг, сгенерированный в одном языке, становился слагом всех остальных.
      const seoData = buildVersionSeoPayload(formData);
      const requestData = buildUpdateVersionRequest(formData);
      // Слаг, которого редактор не менял, не отправляется. У версии без своего слага поле
      // показывает адрес книги; записать его в версию значит упереться в чужую версию того же
      // языка с тем же слагом и не сохранить даже правку описания.
      if (version && formData.bookSlug === versionSlugOf(version)) {
        delete requestData.slug;
      }
      built = true;

      await updateMutation.mutateAsync({
        versionId,
        data: requestData,
      });

      // If SEO data exists, send it separately
      if (Object.keys(seoData).length > 0) {
        await seoMutation.mutateAsync({
          versionId,
          data: seoData,
        });
      }

      // Force refetch to get fresh data from backend
      const refetchResult = await refetch();
      setSettledVersion(refetchResult.data);
      // Предложение меты сохранено вместе с формой — дальше форма показывает сохранённое.
      setFormPrefill((prev) => (prev === submitted ? null : prev));

      // ⚠️ WARNING: Check if backend returned all SEO fields
      const sentFields = Object.keys(seoData);
      const receivedFields = Object.keys(refetchResult.data?.seo || {});
      const missingFields = sentFields.filter((field) => !receivedFields.includes(field));

      if (missingFields.length > 0) {
        console.warn(
          '⚠️ BACKEND ISSUE: Some SEO fields were not saved!',
          '\nSent fields:',
          sentFields,
          '\nReceived fields:',
          receivedFields,
          '\nMissing fields:',
          missingFields
        );
        enqueueSnackbar(
          `Warning: Backend did not save all SEO fields (${missingFields.length} missing)`,
          { variant: 'warning' }
        );
      }
      return true;
    } catch (error) {
      console.error('❌ Error during submit:', error);
      // Отказ мутации уже показан её `onError`; запрос, который не собрался, - нет.
      if (!built) {
        const message = error instanceof Error ? error.message : 'unknown error';
        enqueueSnackbar(`Failed to prepare book version update: ${message}`, { variant: 'error' });
      }
      // Форма оставляет набранное поверх перечитанной версии (`useSaveSnapshots`).
      return false;
    }
  };

  return {
    version,
    error,
    isLoading,
    activeTab,
    setActiveTab,
    formPrefill,
    clearFormPrefill,
    applySeoMetaProposal,
    isSubmitting,
    holdFormReads,
    settledVersion,
    publishBlockedReason,
    handleSubmit,
    handlePublishSuccess,
    handleUnpublishSuccess,
    handleCategoriesChange,
    handleTagsChange,
    handleImportJson,
    isImporting,
    router,
  };
};
