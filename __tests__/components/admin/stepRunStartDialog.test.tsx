import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { StepRunStartDialog } from '@/components/admin/books/ContentDraft/StepRunStartDialog';

// Окно старта хода берёт только свежую оценку: при повторном открытии прежняя цена не видна и
// «Start» недоступен, пока оценка перечитывается или упала (хвост F09-3, ревью круг 7).
describe('StepRunStartDialog', () => {
  const view = (state: { data?: { usd: string }; isFetching: boolean; isError: boolean }) =>
    render(
      <StepRunStartDialog
        versionId="v1"
        isOpen
        title="Generate meta from core"
        useEstimate={() => ({ error: null, data: undefined, ...state })}
        estimateText={(e: { usd: string }) => `Up to ${e.usd}`}
        refusalText={() => 'Refused'}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );

  it('a cached estimate being re-read: no old price, Start disabled', () => {
    view({ data: { usd: '$0.01' }, isFetching: true, isError: false });
    expect(screen.queryByText('Up to $0.01')).toBeNull();
    expect(screen.getByRole('button', { name: /Start/ })).toBeDisabled();
  });

  it('a failed re-read: the refusal, no old price, Start disabled', () => {
    view({ data: { usd: '$0.01' }, isFetching: false, isError: true });
    expect(screen.getByText('Refused')).toBeInTheDocument();
    expect(screen.queryByText('Up to $0.01')).toBeNull();
    expect(screen.getByRole('button', { name: /Start/ })).toBeDisabled();
  });

  it('a fresh estimate: its price, Start enabled', () => {
    view({ data: { usd: '$0.01' }, isFetching: false, isError: false });
    expect(screen.getByText('Up to $0.01')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start/ })).toBeEnabled();
  });
});
