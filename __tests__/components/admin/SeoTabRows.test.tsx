import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SeoTab } from '@/components/admin/books/SeoTab';
import type { SeoCore, SeoKeyword } from '@/types/api-schema';

/**
 * F09-2: ядро держит до 5000 запросов — галочка перерисовывает свою строку, а не всю вкладку.
 * Счётчик перерисовок строки — вызовы `frequencyLabel` (одна на строку за отрисовку).
 */

const spy = vi.hoisted(() => ({ frequency: vi.fn() }));

vi.mock('@/components/admin/books/SeoTab/seoCore.utils', async (importOriginal) => {
  const real =
    await importOriginal<typeof import('@/components/admin/books/SeoTab/seoCore.utils')>();
  return {
    ...real,
    frequencyLabel: (keyword: SeoKeyword) => {
      spy.frequency(keyword.id);
      return real.frequencyLabel(keyword);
    },
  };
});

const kw = (id: string): SeoKeyword => ({
  id,
  phrase: `phrase ${id}`,
  target: 'summary',
  entity: null,
  intent: 'read',
  origin: 'template',
  volume: null,
  volumeCheckedAt: null,
  tier: null,
  excludeReason: null,
  gscImpressions: null,
  gscClicks: null,
  gscPosition: null,
  editorLocked: false,
  noPage: false,
  usage: null,
});

const core: SeoCore = {
  versionId: 'v1',
  builtAt: null,
  volumeSource: null,
  lastCostUsd: null,
  providers: { volume: 'estimate', gsc: false },
  gscSyncedAt: null,
  total: 4,
  sections: [{ target: 'summary', keywords: [kw('a'), kw('b'), kw('c'), kw('d')] }],
};

const mutation = { mutateAsync: vi.fn(), isPending: false };

vi.mock('@/api/hooks/useSeoCore', () => ({
  useSeoCore: () => ({
    data: core,
    isLoading: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
  }),
  useSeoCoreWrite: () => ({ data: undefined }),
  useAddSeoKeyword: () => mutation,
  useUpdateSeoKeyword: () => mutation,
  useBulkUpdateSeoKeywords: () => mutation,
  useDownloadSeoCoreCsv: () => mutation,
}));

// Раздел «Main — FAQ» (F09-7) к строкам ядра не относится: своя спека `faqPanel.test.tsx`.
vi.mock('@/components/admin/books/SeoTab/FaqPanel', () => ({ FaqPanel: () => null }));

vi.mock('@/api/hooks/useBookWorld', () => ({
  useBookWorld: () => ({ data: { entities: [] }, isLoading: false, error: null, refetch: vi.fn() }),
}));

describe('SeoTab rows', () => {
  beforeEach(() => spy.frequency.mockReset());

  it('re-renders only the ticked row, not every row of the tab', () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(spy.frequency).toHaveBeenCalledTimes(4);
    spy.frequency.mockReset();
    fireEvent.click(screen.getByLabelText('Select phrase b'));
    expect(spy.frequency).toHaveBeenCalledTimes(1);
    expect(spy.frequency).toHaveBeenCalledWith('b');
  });
});
