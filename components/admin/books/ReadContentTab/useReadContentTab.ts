import { useEffect, useRef, useState } from 'react';
import { onlineManager } from '@tanstack/react-query';
import { useSnackbar } from 'notistack';
import { useChapters, useCreateChapter, useDeleteChapter, useUpdateChapter } from '@/api/hooks';
import { isRecordChanged } from '@/lib/admin/expected-row';
import { refetchFresh } from '@/lib/admin/refetch-fresh';
import { isServerFailure } from '@/lib/admin/request-errors';
import { toUserMessage } from '@/lib/errors';
import { useFreshListGuard } from '@/lib/hooks/useFreshListGuard';
import type { ChapterFormData } from './ChapterModal.types';
import type { ReadContentTabProps } from './ReadContentTab.types';
import type { Chapter } from '@/types/api-schema';
import type { SnackbarKey } from 'notistack';

const RELOAD_FAILED_MESSAGE = 'The chapter could not be reloaded. Try again in a moment.';
const CHAPTER_GONE_MESSAGE = 'This chapter no longer exists.';
const CHAPTER_CHANGED_MESSAGE =
  'The chapter has changed since you opened it, so this save was not applied. Copy your text, close the dialog and open the chapter again to compare.';
const STALE_SAVE_MESSAGE = 'The chapter save was not applied: the chapter had changed.';
/** A three-step instruction: the default 4 seconds are too short to read it. */
const CHAPTER_CHANGED_DURATION_MS = 20_000;

export const useReadContentTab = (props: ReadContentTabProps) => {
  const { versionId } = props;
  const { enqueueSnackbar, closeSnackbar } = useSnackbar();

  // State for modals
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingChapter, setEditingChapter] = useState<Chapter | undefined>(undefined);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deletingChapterId, setDeletingChapterId] = useState<string | null>(null);

  // A late Edit answer must not replace what the user opened after the click
  const openIntent = useRef(0);
  // The 409 notice lives 20 s: the next save or another version must take it off screen
  const changedNoticeKey = useRef<SnackbarKey | null>(null);
  // A 409 that lands after the tab left the version must not raise the notice over another one
  const noticeEpoch = useRef(0);
  useEffect(
    () => () => {
      openIntent.current += 1;
    },
    [versionId]
  );
  useEffect(
    () => () => {
      noticeEpoch.current += 1;
      if (changedNoticeKey.current == null) return;
      closeSnackbar(changedNoticeKey.current);
      changedNoticeKey.current = null;
    },
    [versionId, closeSnackbar]
  );

  // API Hooks
  const { data, error, isLoading, isFetching, refetch } = useChapters(versionId);
  // A new chapter dialog opens only over a fresh list (LEGACY-441)
  const canOpenNew = useFreshListGuard({ isFetching, error, refetch });
  const chapters = data?.items;
  const createChapterMutation = useCreateChapter();
  const updateChapterMutation = useUpdateChapter();
  const deleteChapterMutation = useDeleteChapter();

  const dropChangedNotice = () => {
    if (changedNoticeKey.current == null) return;
    closeSnackbar(changedNoticeKey.current);
    changedNoticeKey.current = null;
  };

  /**
   * Open modal for creating new chapter
   */
  const handleAddChapter = () => {
    if (!canOpenNew()) return;
    openIntent.current += 1;
    setEditingChapter(undefined);
    setIsModalOpen(true);
  };

  /**
   * Open modal for editing existing chapter. The chapter is taken from a list read right now,
   * not from the cache (up to 5 minutes old): a save sends `title` and `content` whole, so an
   * old copy would silently overwrite text written by someone else (LEGACY-501).
   */
  const handleEditChapter = async (chapterId: string) => {
    if (isFetching) return;
    const intent = ++openIntent.current;
    // Offline react-query pauses the request instead of failing it: the click would just hang.
    if (!onlineManager.isOnline()) {
      enqueueSnackbar(RELOAD_FAILED_MESSAGE, { variant: 'warning' });
      return;
    }
    const outcome = await refetchFresh(refetch, {
      stillCurrent: () => openIntent.current === intent,
    });
    if (!outcome) return;
    if (!outcome.fresh) {
      enqueueSnackbar(RELOAD_FAILED_MESSAGE, { variant: 'warning' });
      return;
    }
    const chapter = outcome.result.data?.items.find((c) => c.id === chapterId);
    if (!chapter) {
      enqueueSnackbar(CHAPTER_GONE_MESSAGE, { variant: 'warning' });
      return;
    }
    setEditingChapter(chapter);
    setIsModalOpen(true);
  };

  /**
   * Close editor modal
   */
  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingChapter(undefined);
  };

  /**
   * Save chapter (create or update)
   */
  const handleSaveChapter = async (data: ChapterFormData) => {
    dropChangedNotice();
    const epoch = noticeEpoch.current;
    try {
      if (editingChapter) {
        await updateChapterMutation.mutateAsync({
          chapterId: editingChapter.id,
          versionId,
          data: {
            title: data.title,
            content: data.content,
            number: data.number,
            // From the opened copy, not from the refreshed list (LEGACY-501)
            expectedUpdatedAt: editingChapter.updatedAt,
          },
        });
        enqueueSnackbar('Chapter updated successfully', { variant: 'success' });
      } else {
        await createChapterMutation.mutateAsync({
          versionId,
          data: {
            title: data.title,
            content: data.content,
            number: data.number,
          },
        });
        enqueueSnackbar('Chapter created successfully', { variant: 'success' });
      }
      handleCloseModal();
    } catch (error) {
      console.error('Failed to save chapter:', error);
      if (isRecordChanged(error)) {
        // Answered after the tab left the version: say so briefly, without the instruction
        if (epoch !== noticeEpoch.current) {
          enqueueSnackbar(STALE_SAVE_MESSAGE, { variant: 'error' });
          return;
        }
        // Overlapping saves: close the earlier notice before its key is overwritten
        dropChangedNotice();
        changedNoticeKey.current = enqueueSnackbar(CHAPTER_CHANGED_MESSAGE, {
          variant: 'error',
          autoHideDuration: CHAPTER_CHANGED_DURATION_MS,
        });
        return;
      }
      enqueueSnackbar(toUserMessage(error), { variant: 'error' });
    }
  };

  /**
   * Open delete confirmation
   */
  const handleDeleteChapter = (chapterId: string) => {
    openIntent.current += 1;
    setDeletingChapterId(chapterId);
    setIsDeleteModalOpen(true);
  };

  /**
   * Close delete confirmation
   */
  const handleCloseDeleteModal = () => {
    setIsDeleteModalOpen(false);
    setDeletingChapterId(null);
  };

  /**
   * Confirm deletion
   */
  const handleConfirmDelete = async () => {
    if (!deletingChapterId) return;

    try {
      await deleteChapterMutation.mutateAsync({
        chapterId: deletingChapterId,
        versionId,
      });
      enqueueSnackbar('Chapter deleted successfully', { variant: 'success' });
      handleCloseDeleteModal();
    } catch (error) {
      console.error('Failed to delete chapter:', error);
      // A 5xx is already shown by the global MutationCache toast
      if (!isServerFailure(error)) enqueueSnackbar(toUserMessage(error), { variant: 'error' });
    }
  };

  // Calculate next chapter number
  const nextChapterNumber =
    chapters && chapters.length > 0 ? Math.max(...chapters.map((c) => c.number)) + 1 : 1;

  return {
    chapters: chapters || [],
    isLoading,
    hasData: data !== undefined,
    isRefreshing: isFetching,
    error,
    // Modal state
    isModalOpen,
    editingChapter,
    isDeleteModalOpen,
    deletingChapterId,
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
    isSubmitting: createChapterMutation.isPending || updateChapterMutation.isPending,
    isDeleting: deleteChapterMutation.isPending,
  };
};
