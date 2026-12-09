import { useEffect, useRef, useState } from 'react';
import { onlineManager } from '@tanstack/react-query';
import { useSnackbar } from 'notistack';
import {
  useAllAudioChapters,
  useCreateAudioChapter,
  useDeleteAudioChapter,
  useUpdateAudioChapter,
} from '@/api/hooks';
import { isRecordChanged } from '@/lib/admin/expected-row';
import { refetchFresh } from '@/lib/admin/refetch-fresh';
import { toUserMessage } from '@/lib/errors';
import { useFreshListGuard } from '@/lib/hooks/useFreshListGuard';
import type { AudioChapterFormData } from './AudioChapterModal.types';
import type { ListenContentTabProps } from './ListenContentTab.types';
import type { AudioChapter } from '@/types/api-schema';

const RELOAD_FAILED_MESSAGE = 'The audio chapter could not be reloaded. Try again in a moment.';
const CHAPTER_GONE_MESSAGE = 'This audio chapter no longer exists.';
const CHAPTER_CHANGED_MESSAGE =
  'The audio chapter has changed since you opened it, so this save was not applied. Copy your text, close the dialog and open the chapter again to compare.';
/** A three-step instruction: the default 4 seconds are too short to read it. */
const CHAPTER_CHANGED_DURATION_MS = 20_000;

export const useListenContentTab = (props: ListenContentTabProps) => {
  const { versionId } = props;
  const { enqueueSnackbar } = useSnackbar();

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingChapter, setEditingChapter] = useState<AudioChapter | undefined>(undefined);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deletingChapterId, setDeletingChapterId] = useState<string | null>(null);

  // A late Edit answer must not replace what the user opened after the click
  const openIntent = useRef(0);
  useEffect(
    () => () => {
      openIntent.current += 1;
    },
    [versionId]
  );

  // API hooks — useAllAudioChapters walks every page and returns the whole list
  const { data, error, isLoading, isFetching, refetch } = useAllAudioChapters(versionId);
  // A new chapter dialog opens only over a fresh list (LEGACY-441)
  const canOpenNew = useFreshListGuard({ isFetching, error, refetch });
  const audioChapters = data ?? [];

  const createMutation = useCreateAudioChapter();
  const updateMutation = useUpdateAudioChapter();
  const deleteMutation = useDeleteAudioChapter();

  const handleAddAudioChapter = () => {
    if (!canOpenNew()) return;
    openIntent.current += 1;
    setEditingChapter(undefined);
    setIsModalOpen(true);
  };

  /**
   * The chapter is taken from a list read right now, not from the cache: a save sends
   * `description` and `transcript` whole, so an old copy would silently overwrite what
   * someone else wrote (LEGACY-515).
   */
  const handleEditAudioChapter = async (chapterId: string) => {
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
    const chapter = outcome.result.data?.find((c) => c.id === chapterId);
    if (!chapter) {
      enqueueSnackbar(CHAPTER_GONE_MESSAGE, { variant: 'warning' });
      return;
    }
    setEditingChapter(chapter);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingChapter(undefined);
  };

  const handleSaveAudioChapter = async (formData: AudioChapterFormData) => {
    try {
      if (editingChapter) {
        await updateMutation.mutateAsync({
          audioChapterId: editingChapter.id,
          bookVersionId: versionId,
          data: {
            number: formData.number,
            title: formData.title,
            audioUrl: formData.audioUrl,
            mediaId: formData.mediaId ?? null,
            duration: formData.duration,
            description: formData.description ?? null,
            transcript: formData.transcript ?? null,
            // From the opened copy, not from the refreshed list (LEGACY-515)
            expectedUpdatedAt: editingChapter.updatedAt,
          },
        });
        enqueueSnackbar('Audio chapter updated', { variant: 'success' });
      } else {
        await createMutation.mutateAsync({
          bookVersionId: versionId,
          data: {
            number: formData.number,
            title: formData.title,
            audioUrl: formData.audioUrl,
            mediaId: formData.mediaId ?? null,
            duration: formData.duration,
            description: formData.description ?? null,
            transcript: formData.transcript ?? null,
          },
        });
        enqueueSnackbar('Audio chapter created', { variant: 'success' });
      }
      handleCloseModal();
    } catch (err) {
      console.error('Failed to save audio chapter:', err);
      if (isRecordChanged(err)) {
        enqueueSnackbar(CHAPTER_CHANGED_MESSAGE, {
          variant: 'error',
          autoHideDuration: CHAPTER_CHANGED_DURATION_MS,
        });
        return;
      }
      enqueueSnackbar(toUserMessage(err), { variant: 'error' });
    }
  };

  const handleDeleteAudioChapter = (chapterId: string) => {
    openIntent.current += 1;
    setDeletingChapterId(chapterId);
    setIsDeleteModalOpen(true);
  };

  const handleCloseDeleteModal = () => {
    setIsDeleteModalOpen(false);
    setDeletingChapterId(null);
  };

  const handleConfirmDelete = async () => {
    if (!deletingChapterId) return;
    try {
      await deleteMutation.mutateAsync({
        audioChapterId: deletingChapterId,
        bookVersionId: versionId,
      });
      enqueueSnackbar('Audio chapter deleted', { variant: 'success' });
      handleCloseDeleteModal();
    } catch (err) {
      console.error('Failed to delete audio chapter:', err);
      enqueueSnackbar(toUserMessage(err), { variant: 'error' });
    }
  };

  // Empty-state upload entry point simply opens the create modal — the
  // AudioPicker inside handles the actual file upload.
  const handleUploadAudio = () => {
    handleAddAudioChapter();
  };

  const nextChapterNumber =
    audioChapters.length > 0 ? Math.max(...audioChapters.map((c) => c.number)) + 1 : 1;

  const totalDurationSeconds = audioChapters.reduce((sum, c) => sum + (c.duration ?? 0), 0);

  return {
    audioChapters,
    isLoading,
    hasData: data !== undefined,
    isRefreshing: isFetching,
    error: (error as Error | null) ?? null,
    // Modal state
    isModalOpen,
    editingChapter,
    isDeleteModalOpen,
    nextChapterNumber,
    totalDurationSeconds,
    // Handlers
    handleAddAudioChapter,
    handleEditAudioChapter,
    handleDeleteAudioChapter,
    handleCloseModal,
    handleSaveAudioChapter,
    handleCloseDeleteModal,
    handleConfirmDelete,
    handleUploadAudio,
    // Loading states
    isSubmitting: createMutation.isPending || updateMutation.isPending,
    isDeleting: deleteMutation.isPending,
  };
};
