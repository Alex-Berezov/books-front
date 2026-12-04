import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useBookSummarySectionMutations,
  useUpsertBookSummary,
  useUpsertBookSummaryBrief,
} from '@/api/hooks/useBookSummary';
import { seoCoreQueryKeys } from '@/api/hooks/useSeoCore';

/**
 * F09-6: каждая ручная запись пересказа пересчитывает на бэкенде отметки `usage` ядра (F09-5,
 * `refreshQuietly(…, 'summary')`) — колонка «Usage» вкладки «SEO» перечитывает ядро версии.
 */

const api = vi.hoisted(() => ({
  getBookSummary: vi.fn(),
  upsertBookSummary: vi.fn(),
  upsertBookSummaryBrief: vi.fn(),
  getBookSummarySections: vi.fn(),
  getBookSummarySection: vi.fn(),
  createBookSummarySection: vi.fn(),
  updateBookSummarySection: vi.fn(),
  deleteBookSummarySection: vi.fn(),
  reorderBookSummarySections: vi.fn(),
}));
vi.mock('@/api/endpoints/admin/bookSummaries', () => api);

const section = {
  id: 'sec1',
  number: 1,
  title: 'One',
  readerChapter: null,
  updatedAt: '2026-12-04T10:00:00.000Z',
};
const list = { sections: [section] };

const setup = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { invalidate, wrapper };
};

const coreReread = (invalidate: ReturnType<typeof setup>['invalidate']) =>
  invalidate.mock.calls.filter(
    ([arg]) => JSON.stringify(arg) === JSON.stringify({ queryKey: seoCoreQueryKeys.core('v1') })
  ).length;

describe('manual summary writes re-read the SEO core (F09-6)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.upsertBookSummary.mockResolvedValue({ id: 's1' });
    api.upsertBookSummaryBrief.mockResolvedValue({ id: 's1' });
    api.createBookSummarySection.mockResolvedValue({ section, sections: list.sections });
    api.updateBookSummarySection.mockResolvedValue({ section });
    api.deleteBookSummarySection.mockResolvedValue(list);
    api.reorderBookSummarySections.mockResolvedValue(list);
  });

  it('Save Summary and the brief', async () => {
    const { invalidate, wrapper } = setup();
    const upsert = renderHook(() => useUpsertBookSummary(), { wrapper });
    await act(() => upsert.result.current.mutateAsync({ versionId: 'v1', data: {} as never }));
    expect(coreReread(invalidate)).toBe(1);
    const brief = renderHook(() => useUpsertBookSummaryBrief(), { wrapper });
    await act(() => brief.result.current.mutateAsync({ versionId: 'v1', brief: '<p>B.</p>' }));
    expect(coreReread(invalidate)).toBe(2);
  });

  it('create, update, delete and reorder of a section', async () => {
    const { invalidate, wrapper } = setup();
    const { result } = renderHook(() => useBookSummarySectionMutations('v1'), { wrapper });
    await act(() => result.current.create.mutateAsync({} as never));
    await act(() => result.current.update.mutateAsync({ sectionId: 'sec1', data: {} as never }));
    await act(() => result.current.remove.mutateAsync({} as never));
    await act(() => result.current.reorder.mutateAsync({} as never));
    expect(coreReread(invalidate)).toBe(4);
  });
});
