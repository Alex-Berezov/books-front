import type { ReactNode } from 'react';
import { type Query, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DRAFT_RUN_REFETCH_MS } from '@/api/hooks/draftKeys';
import { seoCoreQueryKeys, useSeoMetaWrite, useSeoMetaWriteEstimate } from '@/api/hooks/useSeoCore';
import type { SeoMetaWrite, SeoMetaWriteEstimate } from '@/types/api-schema';

/**
 * F09-6: запросы хода «Generate meta from core» — ключи `metaRun`/`metaEstimate` (их сбрасывают
 * действия хода), опрос хода, пока он строится с идущей операцией, и оценка без повторов и без
 * кэша: открытие окна старта всегда перечитывает цену. Настоящие хуки, подменены только ручки.
 */

type SeoCoreApi = typeof import('@/api/endpoints/admin/seoCore');

const endpoints = vi.hoisted(() => ({
  read: vi.fn<SeoCoreApi['getSeoMetaWrite']>(),
  estimate: vi.fn<SeoCoreApi['getSeoMetaWriteEstimate']>(),
}));

vi.mock('@/api/endpoints/admin/seoCore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSeoMetaWrite: endpoints.read,
  getSeoMetaWriteEstimate: endpoints.estimate,
}));

const AT = '2026-12-04T10:00:00.000Z';

const run = (
  status: SeoMetaWrite['status'],
  operation: SeoMetaWrite['operation']['status']
): SeoMetaWrite => ({
  id: 'm1',
  bookVersionId: 'v1',
  status,
  language: 'en',
  failedReason: null,
  operation: {
    id: 'op1',
    kind: 'draft',
    status: operation,
    pauseReason: null,
    bookVersionId: 'v1',
    limitUsd: '0.10000000',
    reservedUsd: '0.00000000',
    spentUsd: '0.00000000',
    createdAt: AT,
    updatedAt: AT,
  },
  steps: [
    { name: 'meta', status: 'pending', note: null },
    { name: 'description', status: 'pending', note: null },
  ],
  proposal: { metaTitle: null, metaDescription: null, description: null },
  costUsd: '0.00000000',
  createdAt: AT,
  updatedAt: AT,
});

const estimate: SeoMetaWriteEstimate = {
  metaKeywords: 2,
  descriptionKeywords: 1,
  calls: 2,
  stageUsd: '0.02000000',
  suggestedLimitUsd: '0.03000000',
};

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

/** Options the hook gave to its query (the observer of the rendered hook). */
const optionsOf = (queryKey: readonly unknown[]) => {
  const query = client.getQueryCache().find({ queryKey, exact: true });
  expect(query).toBeDefined();
  const observer = (query as Query).observers[0];
  expect(observer).toBeDefined();
  return { query: query as Query, options: observer.options };
};

describe('useSeoMetaWrite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client = new QueryClient();
  });

  it('reads the run of the version under metaRun, only when enabled', async () => {
    endpoints.read.mockResolvedValue({ draft: null });
    const off = renderHook(() => useSeoMetaWrite('v1', false), { wrapper });
    expect(endpoints.read).not.toHaveBeenCalled();
    off.unmount();
    const { result } = renderHook(() => useSeoMetaWrite('v1', true), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(endpoints.read).toHaveBeenCalledTimes(1);
    expect(endpoints.read).toHaveBeenCalledWith('v1');
    expect(client.getQueryData(seoCoreQueryKeys.metaRun('v1'))).toEqual({ draft: null });
  });

  it('polls a run being built with an active operation; a paused, ready or missing run — no', async () => {
    endpoints.read.mockResolvedValue({ draft: run('building', 'active') });
    renderHook(() => useSeoMetaWrite('v1', true), { wrapper });
    await waitFor(() => expect(endpoints.read).toHaveBeenCalledTimes(1));
    const { query, options } = optionsOf(seoCoreQueryKeys.metaRun('v1'));
    await waitFor(() => expect(query.state.status).toBe('success'));
    const interval = options.refetchInterval as (q: Query) => number | false;
    expect(interval(query)).toBe(DRAFT_RUN_REFETCH_MS);
    for (const draft of [run('building', 'paused'), run('ready', 'active'), null]) {
      client.setQueryData(seoCoreQueryKeys.metaRun('v1'), { draft });
      expect(interval(query)).toBe(false);
    }
  });
});

describe('useSeoMetaWriteEstimate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client = new QueryClient();
  });

  it('asks only while the dialog is open, under metaEstimate, without retries or cache', async () => {
    endpoints.estimate.mockResolvedValue(estimate);
    const closed = renderHook(() => useSeoMetaWriteEstimate('v1', false), { wrapper });
    expect(endpoints.estimate).not.toHaveBeenCalled();
    closed.unmount();
    const { result } = renderHook(() => useSeoMetaWriteEstimate('v1', true), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual(estimate));
    expect(endpoints.estimate).toHaveBeenCalledTimes(1);
    expect(endpoints.estimate).toHaveBeenCalledWith('v1');
    const { options } = optionsOf(seoCoreQueryKeys.metaEstimate('v1'));
    expect(options.retry).toBe(false);
    expect(options.staleTime).toBe(0);
  });

  it('a refusal of the estimate is not retried', async () => {
    endpoints.estimate.mockRejectedValue(new Error('409'));
    const { result } = renderHook(() => useSeoMetaWriteEstimate('v1', true), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(endpoints.estimate).toHaveBeenCalledTimes(1);
  });
});
