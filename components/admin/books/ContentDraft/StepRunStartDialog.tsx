'use client';

import { ConfirmDialog } from '@/components/admin/shared';
import type { UseEstimate } from './RunStart';

interface StepRunStartDialogProps<E> {
  versionId: string;
  isOpen: boolean;
  /** The dialog title: the start button of the run. */
  title: string;
  useEstimate: UseEstimate<E>;
  estimateText: (estimate: E) => string;
  refusalText: (error: unknown) => string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * The start dialog of a step run (`StepRunPanel`) with a fresh estimate: the estimate is asked only
 * while the dialog is open, and Start waits for it.
 */
export const StepRunStartDialog = <E,>({
  versionId,
  isOpen,
  title,
  useEstimate,
  estimateText,
  refusalText,
  onConfirm,
  onCancel,
}: StepRunStartDialogProps<E>) => {
  const estimate = useEstimate(versionId, isOpen);
  // Открытие окна заново перечитывает оценку: пока она идёт или упала, прежняя не показывается и
  // старт не доступен — иначе окно обещало бы цену прошлого открытия (хвост F09-3, ревью круг 3).
  const fresh = estimate.data && !estimate.isFetching && !estimate.isError ? estimate.data : null;
  const body = estimate.isFetching
    ? 'Estimating the cost…'
    : estimate.isError
      ? refusalText(estimate.error)
      : fresh
        ? estimateText(fresh)
        : 'Estimating the cost…';

  return (
    <ConfirmDialog
      isOpen={isOpen}
      title={title}
      message={body}
      confirmLabel="Start"
      isLoading={estimate.isFetching}
      isConfirmDisabled={!fresh}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
};
