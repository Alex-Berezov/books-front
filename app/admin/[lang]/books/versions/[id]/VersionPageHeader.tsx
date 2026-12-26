'use client';

import type { FC } from 'react';
import { ArrowLeft, Eye, Languages, Plus, Save, Download } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { BookVersionSwitcher } from '@/components/admin/books';
import { Button } from '@/components/admin/common/Button';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { BookVersionDetail } from '@/types/api-schema';
import { PREVIEW_SOURCE_EDITOR, PREVIEW_SOURCE_PARAM } from './preview/preview.constants';
import styles from './VersionPageHeader.module.scss';

interface VersionPageHeaderProps {
  version: BookVersionDetail;
  versionId: string;
  lang: SupportedLang;
  formId: string;
  isAdmin: boolean;
  isSubmitting: boolean;
  /**
   * Запись, её перечитывание или импорт ещё идут: импорт сейчас снял бы снимок формы (`T242`).
   * Шире `isSubmitting` - тот гаснет до конца перечитывания после записи.
   */
  importLocked: boolean;
  onImportClick: () => void;
}

/** Шапка страницы версии: заголовок, действия (импорт, превью, перевод, сохранение), переключатель версий. */
export const VersionPageHeader: FC<VersionPageHeaderProps> = ({
  version,
  versionId,
  lang,
  formId,
  isAdmin,
  isSubmitting,
  importLocked,
  onImportClick,
}) => {
  const router = useRouter();
  return (
    <div className={styles.header}>
      <div className={styles.topRow}>
        <div className={styles.titleGroup}>
          <Button
            variant="ghost"
            ariaLabel="Back to Books List"
            className={styles.backArrow}
            onClick={() => router.push(`/admin/${lang}/books`)}
          >
            <ArrowLeft size={24} />
          </Button>
          <div>
            <h1 className={styles.pageTitle}>Edit Book Version</h1>
            <p className={styles.versionMeta}>
              {version.title} • {version.language.toUpperCase()} • {version.status}
            </p>
          </div>
        </div>
        <div className={styles.actionsGroup}>
          <Button
            variant="secondary"
            leftIcon={<Download size={16} />}
            disabled={importLocked}
            onClick={() => onImportClick()}
          >
            Import JSON
          </Button>
          <Button
            variant="secondary"
            leftIcon={<Plus size={16} />}
            onClick={() =>
              router.push(
                `/admin/${lang}/books/new?bookId=${version.bookId}&title=${encodeURIComponent(version.title)}&author=${encodeURIComponent(version.author)}`
              )
            }
          >
            Add Another Version
          </Button>
          {/* Preview shows the text reader: an audio or referral version has no text to show. */}
          {version.type === 'text' && (
            <Button
              variant="secondary"
              leftIcon={<Eye size={16} />}
              onClick={() =>
                // A new tab keeps the editor open next to the preview: fix, switch back, look again.
                // No `noopener` on purpose: only a tab with an opener can be closed by the
                // preview's back arrow in every browser; without one it would load a second
                // editor of this version. The page is our own admin, same origin, and the
                // preview never touches `window.opener`.
                window.open(
                  `/admin/${lang}/books/versions/${versionId}/preview?${PREVIEW_SOURCE_PARAM}=${PREVIEW_SOURCE_EDITOR}`,
                  '_blank'
                )
              }
            >
              Preview
            </Button>
          )}
          {isAdmin && (
            <Button
              variant="secondary"
              leftIcon={<Languages size={16} />}
              onClick={() =>
                router.push(`/admin/${lang}/books/versions/${versionId}/translation-compare`)
              }
            >
              Compare Models
            </Button>
          )}
          {isAdmin && (
            <Button
              variant="secondary"
              leftIcon={<Languages size={16} />}
              onClick={() => router.push(`/admin/${lang}/books/versions/${versionId}/translation`)}
            >
              Translation
            </Button>
          )}
          <Button
            type="submit"
            size="md"
            form={formId}
            leftIcon={<Save size={16} />}
            loading={isSubmitting}
          >
            Update Version
          </Button>
        </div>
      </div>
      <div className={styles.versionSwitcherRow}>
        <BookVersionSwitcher bookId={version.bookId} currentVersionId={versionId} lang={lang} />
      </div>
    </div>
  );
};
