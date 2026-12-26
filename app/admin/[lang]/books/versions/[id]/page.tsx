'use client';

import { useState } from 'react';
import type { FC } from 'react';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import {
  BookForm,
  BookVersionTabs,
  ListenContentTab,
  ReadContentTab,
  RightsTab,
  SummaryTab,
  AnalysisTab,
  ImportModal,
} from '@/components/admin/books';
import { Button } from '@/components/admin/common/Button';
import { Spinner } from '@/components/admin/shared';
import { UserRole } from '@/lib/auth/constants';
import { sessionEditorState } from '@/lib/auth/session-editor';
import type { SupportedLang } from '@/lib/i18n/lang';
import styles from './page.module.scss';
import { useBookVersionLogic } from './useBookVersionLogic';
import { VersionPageHeader } from './VersionPageHeader';
import { VersionSidebar } from './VersionSidebar';

// Вкладка «World» (F08-1) — своим чанком: в бандл страницы версии не входит (бюджет бандла).
const WorldTab = dynamic(
  () => import('@/components/admin/books/WorldTab').then((m) => m.WorldTab),
  { ssr: false, loading: () => <Spinner size="lg" /> }
);

// Вкладка «SEO» (F09-2) — своим чанком, как «World».
const SeoTab = dynamic(() => import('@/components/admin/books/SeoTab').then((m) => m.SeoTab), {
  ssr: false,
  loading: () => <Spinner size="lg" />,
});

/**
 * Book version edit page
 *
 * Loads existing version and allows editing its data
 */
const EditBookVersionPage: FC = () => {
  const { lang, id: versionId } = useParams<{ lang: SupportedLang; id: string }>();

  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  const {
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
  } = useBookVersionLogic(versionId);

  // Сравнение моделей и перевод тратят деньги - только `admin` (F05, U6); ручки отказывают остальным.
  const { data: session, status: sessionStatus } = useSession();
  const isAdmin =
    sessionStatus === 'authenticated' &&
    !session?.error &&
    (session?.user?.roles ?? []).includes(UserRole.ADMIN);
  // Вкладка World — только редакторам (`admin`, `content_manager`): юрист видел бы публичный
  // список как весь мир, а действия отвечали бы 403. Сессия ещё грузится — `null`.
  const isEditor = sessionEditorState({ status: sessionStatus, data: session });

  // Loading state
  if (isLoading) {
    return (
      <div className={styles.loadingContainer}>
        <Spinner size="lg" />
      </div>
    );
  }

  // Error state
  if (error || !version) {
    return (
      <div className={styles.errorContainer}>
        <h1 className={styles.errorTitle}>Error</h1>
        <p className={styles.errorMessage}>
          Failed to load book version. {error?.message || 'Version not found.'}
        </p>
        <Button variant="secondary" onClick={() => router.push(`/admin/${lang}/books`)}>
          Back to Books List
        </Button>
      </div>
    );
  }

  const FORM_ID = 'book-version-form';
  const isPublished = version.status === 'published';

  return (
    <div className={styles.pageContainer}>
      <VersionPageHeader
        version={version}
        versionId={versionId}
        lang={lang}
        formId={FORM_ID}
        isAdmin={isAdmin}
        isSubmitting={isSubmitting}
        importLocked={holdFormReads}
        onImportClick={() => setIsImportModalOpen(true)}
      />

      <ImportModal
        isOpen={isImportModalOpen}
        onCancel={() => setIsImportModalOpen(false)}
        onImport={handleImportJson}
        isLoading={!!isImporting}
      />

      <div className={styles.contentLayout}>
        <div className={styles.mainContent}>
          <BookVersionTabs
            activeTab={activeTab}
            listenContent={<ListenContentTab versionId={versionId} />}
            onTabChange={setActiveTab}
            overviewContent={
              <BookForm
                id={FORM_ID}
                initialData={version}
                isSubmitting={isSubmitting}
                holdReads={holdFormReads}
                settledVersion={settledVersion}
                importing={isImporting}
                lang={lang}
                onSubmit={handleSubmit}
                prefill={formPrefill}
                onPrefillCleared={clearFormPrefill}
              />
            }
            rightsContent={<RightsTab versionId={versionId} bookId={version.bookId} lang={lang} />}
            readContent={<ReadContentTab versionId={versionId} />}
            summaryContent={
              <SummaryTab
                versionId={versionId}
                isAdmin={isAdmin}
                lang={lang}
                published={isPublished}
              />
            }
            analysisContent={
              <AnalysisTab
                versionId={versionId}
                version={version}
                isAdmin={isAdmin}
                lang={lang}
                published={isPublished}
              />
            }
            worldContent={
              <WorldTab
                versionId={versionId}
                version={version}
                isAdmin={isAdmin}
                isEditor={isEditor}
                lang={lang}
              />
            }
            seoContent={
              <SeoTab
                versionId={versionId}
                isEditor={isEditor}
                isAdmin={isAdmin}
                lang={lang}
                onUseMetaProposal={applySeoMetaProposal}
              />
            }
          />
        </div>

        <VersionSidebar
          version={version}
          versionId={versionId}
          publishBlockedReason={publishBlockedReason}
          onPublishSuccess={handlePublishSuccess}
          onUnpublishSuccess={handleUnpublishSuccess}
          onCategoriesChange={handleCategoriesChange}
          onTagsChange={handleTagsChange}
        />
      </div>
    </div>
  );
};

export default EditBookVersionPage;
