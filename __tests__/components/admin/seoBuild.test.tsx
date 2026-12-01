import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  seoCoreQueryKeys,
  seoCoreWriteRefetchInterval,
  useSeoCoreWrite,
  useSeoCoreWriteActions,
} from '@/api/hooks/useSeoCore';
import {
  seoBuildEstimateText,
  seoBuildProgressText,
  seoBuildResultText,
  seoBuildStepText,
} from '@/components/admin/books/SeoTab/seoBuild.utils';
import { SeoCoreBuildPanel } from '@/components/admin/books/SeoTab/SeoCoreBuildPanel';
import type { SeoCoreWrite } from '@/types/api-schema';

const endpoints = vi.hoisted(() => ({
  estimate: vi.fn(),
  start: vi.fn(),
  discard: vi.fn(),
  read: vi.fn(),
  resume: vi.fn(),
}));

vi.mock('@/api/endpoints/admin/llm', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resumeLlmOperation: endpoints.resume,
}));

vi.mock('@/api/endpoints/admin/seoCore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSeoCoreWriteEstimate: endpoints.estimate,
  getSeoCoreWrite: endpoints.read,
  startSeoCoreWrite: endpoints.start,
}));

vi.mock('@/api/endpoints/admin/content-draft', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  discardContentDraftRun: endpoints.discard,
}));

/**
 * F09-3: ход «Build SEO core» на вкладке — оценка до старта, шаги, итог цены; опрос, пока ход
 * строится с идущей операцией; ход стал готовым — ядро перечитывается (ход пишет его сам).
 */

const run = (over: Partial<SeoCoreWrite> = {}): SeoCoreWrite => ({
  id: 'd1',
  bookVersionId: 'v1',
  status: 'building',
  language: 'ru',
  failedReason: null,
  operation: {
    id: 'op1',
    kind: 'draft',
    status: 'active',
    pauseReason: null,
  } as SeoCoreWrite['operation'],
  steps: [
    { name: 'seed', status: 'done', count: 12 },
    { name: 'expand', status: 'done', count: 280 },
    { name: 'clean', status: 'done', count: 250 },
    { name: 'volume', status: 'skipped', count: null },
    { name: 'classify', status: 'pending', count: null },
    { name: 'write', status: 'pending', count: null },
  ],
  batches: 3,
  batchesDone: 1,
  costUsd: '0.01230000',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  ...over,
});

describe('seoBuild texts', () => {
  it('the estimate names the queries, the calls, the upper cost and DataForSEO at $0', () => {
    const text = seoBuildEstimateText({
      queries: 350,
      batches: 4,
      stageUsd: '0.04000000',
      suggestedLimitUsd: '0.06000000',
    });
    expect(text).toContain('Up to 350 queries in 4 classification calls');
    expect(text).toContain('DataForSEO: $0');
  });

  it('progress: the step, its place and the classification batch', () => {
    expect(seoBuildProgressText(run())).toBe(
      'Building: step 5 of 6 — Classification, batch 2 of 3.'
    );
    expect(
      seoBuildProgressText(run({ operation: { ...run().operation, status: 'paused' } }))
    ).toContain('— paused');
  });

  it('result: written and spent; a failure with its reason in words', () => {
    const done = run({
      status: 'ready',
      steps: run().steps.map((s) =>
        s.name === 'write' ? { ...s, status: 'done', count: 262 } : s
      ),
    });
    expect(seoBuildResultText(done)).toMatch(/^Built: 262 queries written or placed again, spent /);
    expect(
      seoBuildResultText(run({ status: 'failed', failedReason: 'SEO_WRITE_INVALID_RESPONSE' }))
    ).toContain('the model answered out of form twice');
    // общая таблица отказов ходов: код соседей словами, неизвестный — как есть, пусто — «unknown reason»
    expect(
      seoBuildResultText(run({ status: 'failed', failedReason: 'DRAFT_CANCELLED' }))
    ).toContain('its operation was cancelled');
    expect(seoBuildResultText(run({ status: 'failed', failedReason: null }))).toContain(
      'unknown reason'
    );
    expect(seoBuildStepText({ name: 'clean', status: 'done', count: 212 })).toBe(
      'Cleaning: 212 queries sent to the classification'
    );
    expect(seoBuildStepText({ name: 'volume', status: 'skipped', count: null })).toBe(
      'Frequency: estimate by the model (no DataForSEO key)'
    );
  });

  it('polls only while the run is built with an active operation', () => {
    expect(seoCoreWriteRefetchInterval({ draft: run() })).toBe(4_000);
    expect(
      seoCoreWriteRefetchInterval({
        draft: run({ operation: { ...run().operation, status: 'paused' } }),
      })
    ).toBe(false);
    expect(seoCoreWriteRefetchInterval({ draft: run({ status: 'ready' }) })).toBe(false);
    expect(seoCoreWriteRefetchInterval({ draft: null })).toBe(false);
    expect(seoCoreWriteRefetchInterval({ draft: run() }, true)).toBe(false);
  });
});

describe('SeoCoreBuildPanel', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  it('a run that becomes ready re-reads the core; the first render does not', async () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { rerender } = render(
      <SeoCoreBuildPanel
        versionId="v1"
        lang="en"
        loadError={null}
        onRetry={() => undefined}
        run={run()}
      />,
      {
        wrapper,
      }
    );
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: seoCoreQueryKeys.core('v1') });
    rerender(
      <SeoCoreBuildPanel
        versionId="v1"
        lang="en"
        loadError={null}
        onRetry={() => undefined}
        run={run({ status: 'ready' })}
      />
    );
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: seoCoreQueryKeys.core('v1') })
    );
    expect(screen.getByRole('status').textContent).toMatch(/^Built/);
  });

  it('a ready run seen first (a reload) does not re-read the core', () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    render(
      <SeoCoreBuildPanel
        versionId="v1"
        lang="en"
        loadError={null}
        onRetry={() => undefined}
        run={run({ status: 'ready' })}
      />,
      {
        wrapper,
      }
    );
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe('SeoCoreBuildPanel actions', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    endpoints.estimate.mockReset().mockResolvedValue({
      queries: 350,
      batches: 4,
      stageUsd: '0.04000000',
      suggestedLimitUsd: '0.06000000',
    });
    endpoints.start.mockReset().mockResolvedValue(run());
    endpoints.discard.mockReset().mockResolvedValue(run({ status: 'discarded' }));
  });

  it('Start goes only after the estimate in the dialog, once, and re-reads the run', async () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    render(
      <SeoCoreBuildPanel
        versionId="v1"
        lang="en"
        run={null}
        loadError={null}
        onRetry={() => undefined}
      />,
      { wrapper }
    );
    fireEvent.click(button('Build SEO core'));
    expect(await screen.findByText(/Up to 350 queries in 4 classification calls/)).toBeTruthy();
    fireEvent.click(button('Start'));
    await waitFor(() => expect(endpoints.start).toHaveBeenCalledTimes(1));
    expect(endpoints.start).toHaveBeenCalledWith('v1', {});
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: seoCoreQueryKeys.run('v1') })
    );
  });

  it('Discard run asks first and then discards this run', async () => {
    render(
      <SeoCoreBuildPanel
        versionId="v1"
        lang="en"
        run={run()}
        loadError={null}
        onRetry={() => undefined}
      />,
      { wrapper }
    );
    fireEvent.click(button('Discard run'));
    expect(endpoints.discard).not.toHaveBeenCalled();
    const confirm = screen.getAllByRole('button', { name: 'Discard run' }).at(-1)!;
    fireEvent.click(confirm);
    await waitFor(() => expect(endpoints.discard).toHaveBeenCalledTimes(1));
    expect(endpoints.discard).toHaveBeenCalledWith('d1');
  });

  it('a run that could not be read is named with a retry, the button is not grey', () => {
    const retry = vi.fn();
    render(
      <SeoCoreBuildPanel
        versionId="v1"
        lang="en"
        run={undefined}
        loadError={new Error('boom')}
        onRetry={retry}
      />,
      { wrapper }
    );
    expect(screen.getByRole('alert').textContent).toContain('Could not load the SEO core run');
    fireEvent.click(button('Retry'));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(button('Build SEO core').disabled).toBe(false);
  });

  it('while the run is loading the button waits', () => {
    render(
      <SeoCoreBuildPanel
        versionId="v1"
        lang="en"
        run={undefined}
        loadError={null}
        onRetry={() => undefined}
      />,
      { wrapper }
    );
    expect(button('Build SEO core').disabled).toBe(true);
  });
});

describe('SeoCoreBuildPanel: round 2 of the review', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const panel = (r: SeoCoreWrite | null) => (
    <SeoCoreBuildPanel
      versionId="v1"
      lang="en"
      run={r}
      loadError={null}
      onRetry={() => undefined}
    />
  );

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    endpoints.discard.mockReset().mockResolvedValue(run({ status: 'discarded' }));
    endpoints.resume.mockReset().mockResolvedValue({});
    endpoints.read.mockReset().mockResolvedValue({ draft: null });
  });

  // Окно «Discard run» открыто, а ход успел стать готовым: окно закрывается, отмены нет.
  it('a run that became ready closes the open Discard dialog; nothing is discarded', () => {
    const { rerender } = render(panel(run()), { wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Discard run' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    rerender(panel(run({ status: 'ready' })));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(endpoints.discard).not.toHaveBeenCalled();
  });

  // Решение `F09 | F09-3 круг 3`: окно открыли у хода A, он стал готовым, затем пошёл ход B —
  // окно у B само не открывается, отмены нет.
  it('the Discard dialog of a finished run does not reopen for the next run', () => {
    const { rerender } = render(panel(run()), { wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Discard run' }));
    rerender(panel(run({ status: 'ready' })));
    rerender(panel(run({ id: 'd2' })));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(endpoints.discard).not.toHaveBeenCalled();
  });

  it.each(['ready', 'failed', 'discarded'] as const)(
    'a run that turned %s re-reads the core',
    async (status) => {
      const invalidate = vi.spyOn(client, 'invalidateQueries');
      const { rerender } = render(panel(run()), { wrapper });
      rerender(panel(run({ status })));
      await waitFor(() =>
        expect(invalidate).toHaveBeenCalledWith({ queryKey: seoCoreQueryKeys.core('v1') })
      );
    }
  );

  it('«Continue» of a paused run resumes its operation', async () => {
    render(
      panel(
        run({
          operation: { ...run().operation, status: 'paused', pauseReason: 'STEP_FAILED' },
        })
      ),
      { wrapper }
    );
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(endpoints.resume).toHaveBeenCalledTimes(1));
    expect(endpoints.resume).toHaveBeenCalledWith('op1', undefined);
  });

  it('a ready run without a written count says «Built» without a number', () => {
    const noCount = run({
      status: 'ready',
      steps: run().steps.filter((x) => x.name !== 'write'),
    });
    expect(seoBuildResultText(noCount)).toMatch(/^Built, spent /);
  });
});

describe('useSeoCoreWrite and its actions (real hooks)', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    endpoints.read.mockReset().mockResolvedValue({ draft: null });
    endpoints.discard.mockReset().mockResolvedValue(run({ status: 'discarded' }));
  });

  it('no request for a non-admin (enabled false), one for an admin', async () => {
    renderHook(() => useSeoCoreWrite('v1', false), { wrapper });
    await new Promise((r) => setTimeout(r, 0));
    expect(endpoints.read).not.toHaveBeenCalled();
    const { result } = renderHook(() => useSeoCoreWrite('v1', true), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual({ draft: null }));
    expect(endpoints.read).toHaveBeenCalledTimes(1);
  });

  it('discard re-reads both the run and the core', async () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(() => useSeoCoreWriteActions('v1'), { wrapper });
    await act(() => result.current.discard.mutateAsync('d1'));
    expect(endpoints.discard).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: seoCoreQueryKeys.run('v1') });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: seoCoreQueryKeys.core('v1') });
  });
});
