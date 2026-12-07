'use client';

import type { FC } from 'react';
import { Modal } from '@/components/admin/common/Modal';
import type { ReadContentTabProps } from './ReadContentTab.types';
import { ChapterModal } from './ChapterModal';
import { ReadContentEmptyState } from './ReadContentEmptyState';
import { ReadContentHeader } from './ReadContentHeader';
import { ReadContentList } from './ReadContentList';
import styles from './ReadContentTab.module.scss';
import { useReadContentTab } from './useReadContentTab';

/**
 * Tab for managing book text content
 *
 * Allows:
 * - View chapters list
 * - Create new chapters
 * - Edit existing chapters
 * - Delete chapters
 * - Sort chapters via drag-and-drop
 */
export const ReadContentTab: FC<ReadContentTabProps> = (props) => {
  const {
    chapters,
    isLoading,
    hasData,
    isRefreshing,
    error,
    // Modal state
    isModalOpen,
    editingChapter,
    isDeleteModalOpen,
    nextChapterNumber,
    // Handlers
    handleAddChapter,
    handleEditChapter,
    handleDeleteChapter,
    handleCloseModal,
    handleSaveChapter,
    handleCloseDeleteModal,
    handleConfirmDelete,
    // Loading states
    isSubmitting,
    isDeleting,
  } = useReadContentTab(props);

  const errorText = error ? `Failed to load chapters: ${error.message}` : null;

  // Loading state
  if (isLoading) {
    return (
      <div className={styles.container}>
        <p>Loading chapters...</p>
      </div>
    );
  }

  // Full-screen error only when there is nothing to show: a failed refetch keeps the list
  // and an open dialog with its typed input (LEGACY-440)
  if (error && !hasData) {
    return (
      <div className={styles.container}>
        <p className={styles.errorText}>{errorText}</p>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      {error && <p className={styles.errorText}>{errorText}</p>}
      {chapters.length === 0 ? (
        <>
          <ReadContentHeader
            count={0}
            onAddChapter={handleAddChapter}
            isAddLoading={isRefreshing}
          />
          <ReadContentEmptyState onAddChapter={handleAddChapter} isAddLoading={isRefreshing} />
        </>
      ) : (
        <>
          <ReadContentHeader
            count={chapters.length}
            onAddChapter={handleAddChapter}
            isAddLoading={isRefreshing}
          />
          <ReadContentList
            chapters={chapters}
            isEditLoading={isRefreshing}
            onEditChapter={handleEditChapter}
            onDeleteChapter={handleDeleteChapter}
          />
        </>
      )}

      {/* Create/Edit Modal */}
      <ChapterModal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        onSubmit={handleSaveChapter}
        initialData={editingChapter}
        isSubmitting={isSubmitting}
        nextChapterNumber={nextChapterNumber}
      />

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={isDeleteModalOpen}
        title="Delete Chapter"
        confirmText="Delete"
        cancelText="Cancel"
        confirmVariant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={handleCloseDeleteModal}
        isLoading={isDeleting}
      >
        <p>Are you sure you want to delete this chapter?</p>
        <p className={styles.warningText}>This action cannot be undone.</p>
      </Modal>
    </div>
  );
};
