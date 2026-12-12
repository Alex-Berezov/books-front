import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  seoCoreQueryKeys,
  seoCoreRunRefetchInterval,
  seoRunRefetchInterval,
  useSeoCoreWrite,
  useSeoCoreWriteActions,
} from '@/api/hooks/useSeoCore';
import { refusalText } from '@/components/admin/books/ContentDraft/contentDraft.utils';
import {
  seoBuildEstimateText,
  seoBuildProgressText,
  seoBuildRefusalText,
  seoBuildResultText,
  seoBuildStepText,
} from '@/components/admin/books/SeoTab/seoBuild.utils';
import { SeoCoreBuildPanel } from '@/components/admin/books/SeoTab/SeoCoreBuildPanel';
import { ApiError } from '@/types/api';
import type { SeoCoreWrite } from '@/types/api-schema';

type SeoCoreApi = typeof import('@/api/endpoints/admin/seoCore');

// Моки с типами настоящих вызовов: ответ не той формы ловит tsc (хвост F09-3).
const endpoints = vi.hoisted(() => ({
  estimate: vi.fn<SeoCoreApi['getSeoCoreWriteEstimate']>(),
  start: vi.fn<SeoCoreApi['startSeoCoreWrite']>(),
  discard: vi.fn<typeof import('@/api/endpoints/admin/content-draft').discardContentDraftRun>(),
  read: vi.fn<SeoCoreApi['getSeoCoreWrite']>(),
  resume: vi.fn<typeof import('@/api/endpoints/admin/llm').resumeLlmOperation>(),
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
    bookVersionId: 'v1',
    limitUsd: '0.10000000',
    reservedUsd: '0.00000000',
    spentUsd: '0.01230000',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
  steps: [
    { name: 'seed', status: 'done', count: 12, note: null },
    { name: 'expand', status: 'done', count: 280, note: null },
    { name: 'clean', status: 'done', count: 250, note: null },
    { name: 'volume', status: 'skipped', count: null, note: null },
    { name: 'classify', status: 'pending', count: null, note: null },
    { name: 'write', status: 'pending', count: null, note: null },
  ],
  batches: 3,
  batchesDone: 1,
  costUsd: '0.01230000',
  providerCostUsd: '0.00000000',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  ...over,
});

describe('seoBuild texts', () => {
  // V2 (решение `F09 | F09-4 круг 2`): регион без данных назван, пометки через запятую.
  it('a failed region and a partial measure read as two notes', () => {
    expect(
      seoBuildStepText({
        name: 'volume',
        status: 'done',
        count: 40,
        note: 'volume_partial,volume_region_failed:Portugal,volume_provider_failed',
      })
    ).toBe(
      'Frequency: 40 queries measured by DataForSEO — DataForSEO has no data for Portugal, the volume comes from the other region; DataForSEO refused the rest (see the server log); the measured part is kept'
    );
  });

  // L-011: фронт уехал раньше бэкенда — нет новых полей, вкладка не падает.
  it('an older server without the F09-4 fields: no DataForSEO share, no crash', () => {
    // Фикстуры старого ответа — типом «старый сервер» самих текстов, без приведения (шаг 6 F09-6).
    const estimate: Parameters<typeof seoBuildEstimateText>[0] = {
      queries: 10,
      batches: 1,
      stageUsd: '0.01000000',
      suggestedLimitUsd: '0.01500000',
    };
    expect(seoBuildEstimateText(estimate)).toBe(
      'Up to 10 queries in 1 classification call, up to $0.01 (LLM; DataForSEO: $0 — no key or no DataForSEO region for this language, the model estimates the frequency group). ' +
        'Unpinned keywords are placed again; pinned ones keep their section.'
    );
    const old: Parameters<typeof seoBuildResultText>[0] = {
      ...run({ status: 'ready' }),
      providerCostUsd: undefined,
    };
    expect(seoBuildResultText(old)).toBe('Built, spent $0.0123.');
  });

  it('the estimate names the queries, the calls, the upper cost and DataForSEO at $0', () => {
    const text = seoBuildEstimateText({
      queries: 350,
      batches: 4,
      stageUsd: '0.04000000',
      providerUsd: '0.00000000',
      suggestedLimitUsd: '0.06000000',
    });
    expect(text).toContain('Up to 350 queries in 4 classification calls');
    expect(text).toContain('DataForSEO: $0');
  });

  // F09-8 (решение `F09 | F09-8` Q4): ключ есть, а замер свежий — $0 не подписывается «no key».
  it('a recent measure: $0 is not «no key», the step note says why DataForSEO was not asked', () => {
    const estimate = {
      queries: 350,
      batches: 4,
      stageUsd: '0.04000000',
      providerUsd: '0.00000000',
      suggestedLimitUsd: '0.06000000',
    };
    expect(seoBuildEstimateText(estimate, 'dataforseo')).toContain(
      'DataForSEO: $0 — measured less than 90 days ago'
    );
    expect(seoBuildEstimateText(estimate, 'estimate')).toContain(
      'DataForSEO: $0 — no key or no DataForSEO region for this language'
    );
    // ru: у языка нет региона DataForSEO (`F09 | F09-9` 12.12.2026) — пропуск с причиной, не «нет ключа».
    expect(
      seoBuildStepText({ name: 'volume', status: 'skipped', count: null, note: 'volume_no_region' })
    ).toBe('Frequency: estimate by the model — DataForSEO has no region for this language');
    expect(seoBuildStepText({ name: 'volume', status: 'skipped', count: null, note: null })).toBe(
      'Frequency: estimate by the model (no DataForSEO key)'
    );
    expect(
      seoBuildStepText({ name: 'volume', status: 'done', count: 0, note: 'volume_recent' })
    ).toBe(
      'Frequency: 0 queries measured by DataForSEO — DataForSEO was not asked: measured less than 90 days ago; the queries keep their previous volume or the estimate of the model'
    );
  });

  // F09-8 (решение `F09 | F09-8` Q2): отказ старта автосборки виден только здесь — словами, не кодом.
  it.each([
    ['LLM_CEILING_REACHED', 'The spending ceiling is reached: raise it in LLM settings.'],
    ['LLM_MODELS_UNAVAILABLE', 'The OpenRouter model list is unavailable. Try later.'],
    [
      'LLM_TASK_PAIR_BUSY',
      'Another task of this version keeps the queue busy: start the build later.',
    ],
    ['STEP_ERROR', 'An error stopped it before the first step (see the server log).'],
    ['HTTP_503', 'An error stopped it before the first step (see the server log).'],
    ['LLM_STAGE_DISABLED', 'A stage of the SEO core is switched off on the LLM settings screen.'],
    ['LLM_NO_PRICE', 'A model has no fixed price and its stage has no price cap (LLM settings).'],
  ])('a refused autostart of the build reads in words: %s', (failedReason, text) => {
    const steps = run().steps.map((s) => ({ ...s, status: 'pending' as const, count: null }));
    expect(seoBuildResultText(run({ status: 'failed', failedReason, steps }))).toBe(
      `The build did not start. ${text}`
    );
  });

  it('a run that stopped after a step keeps its failure and its cost; an own failure is not a refusal', () => {
    const failed = (failedReason: string | null) =>
      seoBuildResultText(run({ status: 'failed', failedReason }));
    const steps = run().steps.map((s, i) => (i === 0 ? { ...s, status: 'done' as const } : s));
    expect(
      seoBuildResultText(run({ status: 'failed', failedReason: 'STEP_ERROR', steps }))
    ).toContain('The build failed: a step failed. Spent');
    expect(failed('SEO_WRITE_INVALID_RESPONSE')).toContain('The build failed: the model answered');
    expect(failed(null)).toContain('The build failed');
  });

  it('a refusal without an own text goes to the shared table', () => {
    const error = new ApiError({
      message: 'Conflict',
      statusCode: 409,
      data: { code: 'LLM_CEILING_REACHED' },
    });
    expect(seoBuildRefusalText(error)).toBe(refusalText(error));
    expect(seoBuildRefusalText(new Error('x'))).toBe(refusalText(new Error('x')));
  });

  it('the Start button names the switched off stage of the SEO core, not of the translation', () => {
    const error = new ApiError({
      message: 'Conflict',
      statusCode: 409,
      data: { code: 'LLM_STAGE_DISABLED' },
    });
    expect(seoBuildRefusalText(error)).toBe(
      'A stage of the SEO core is switched off on the LLM settings screen.'
    );
  });

  it('«no run» is asked again every 30 s: the autostart makes the build by itself', () => {
    expect(seoCoreRunRefetchInterval({ draft: null })).toBe(30_000);
    expect(seoCoreRunRefetchInterval({ draft: null }, true)).toBe(false);
    expect(seoCoreRunRefetchInterval({ draft: run() })).toBe(4_000);
    expect(seoCoreRunRefetchInterval({ draft: run({ status: 'ready' }) })).toBe(false);
  });

  // F09-4: с ключом DataForSEO оценка называет его долю и потолок, итог — обе траты, шаг — пометку.
  it('with DataForSEO: the provider share and the ceiling, exact', () => {
    const text = seoBuildEstimateText({
      queries: 350,
      batches: 4,
      stageUsd: '0.04000000',
      providerUsd: '0.21000000',
      suggestedLimitUsd: '0.06000000',
    });
    expect(text).toBe(
      'Up to 350 queries in 4 classification calls, up to $0.04 (LLM; DataForSEO: up to $0.21, never above $0.30). ' +
        'Unpinned keywords are placed again; pinned ones keep their section and get the volume.'
    );
  });

  it('spent: LLM alone without DataForSEO, both when DataForSEO was paid — ready and failed', () => {
    const written = run().steps.map((st) =>
      st.name === 'write' ? { ...st, status: 'done' as const, count: 10 } : st
    );
    expect(seoBuildResultText(run({ status: 'ready', steps: written }))).toBe(
      'Built: 10 queries written or placed again, spent $0.0123.'
    );
    expect(
      seoBuildResultText(run({ status: 'ready', steps: written, providerCostUsd: '0.17000000' }))
    ).toBe('Built: 10 queries written or placed again, spent $0.0123 (LLM) + $0.17 (DataForSEO).');
    expect(
      seoBuildResultText(
        run({ status: 'failed', failedReason: 'STEP_ERROR', providerCostUsd: '0.05000000' })
      )
    ).toBe('The build failed: a step failed. Spent $0.0123 (LLM) + $0.05 (DataForSEO).');
  });

  it.each([
    [
      { name: 'volume', status: 'done', count: 120, note: null },
      'Frequency: 120 queries measured by DataForSEO',
    ],
    [
      { name: 'volume', status: 'done', count: 1000, note: 'volume_partial' },
      'Frequency: 1000 queries measured by DataForSEO — the rest did not fit the $0.30 ceiling and keeps its previous volume or the estimate of the model',
    ],
    [
      { name: 'volume', status: 'pending', count: null, note: 'SEO_PROVIDER_FAILED' },
      'Frequency: waiting — DataForSEO refused (keys, limits or availability — see the server log), Continue repeats the step',
    ],
    // Ревью круг 5: на шаге расширения сервер называет отказавшего провайдера.
    [
      { name: 'expand', status: 'pending', count: null, note: 'SEO_PROVIDER_FAILED:GSC' },
      'Expansion (model, GSC, DataForSEO): waiting — GSC refused (keys, limits or availability — see the server log), Continue repeats the step',
    ],
    [
      { name: 'expand', status: 'pending', count: null, note: 'SEO_PROVIDER_FAILED:DataForSEO' },
      'Expansion (model, GSC, DataForSEO): waiting — DataForSEO refused (keys, limits or availability — see the server log), Continue repeats the step',
    ],
    [
      { name: 'expand', status: 'pending', count: null, note: 'SEO_PROVIDER_FAILED' },
      'Expansion (model, GSC, DataForSEO): waiting — GSC or DataForSEO refused (keys, limits or availability — see the server log), Continue repeats the step',
    ],
    // Ревью круг 5: ни одна фраза не влезла — не «the rest»; регион без названия — «one region».
    [
      { name: 'volume', status: 'done', count: 0, note: 'volume_none_fit' },
      'Frequency: 0 queries measured by DataForSEO — no query fit the $0.30 ceiling, nothing was asked; the queries keep their previous volume or the estimate of the model',
    ],
    // Ревью круг 6: ноль замеров у оплаченного шага — это не «ничего не влезло».
    [
      { name: 'volume', status: 'done', count: 0, note: 'volume_partial' },
      'Frequency: 0 queries measured by DataForSEO — the rest did not fit the $0.30 ceiling and keeps its previous volume or the estimate of the model',
    ],
    [
      { name: 'volume', status: 'done', count: 5, note: 'volume_region_failed' },
      'Frequency: 5 queries measured by DataForSEO — DataForSEO has no data for one region, the volume comes from the other region',
    ],
    [
      { name: 'expand', status: 'done', count: 5, note: 'suggestions_ceiling' },
      'Expansion (model, GSC, DataForSEO): 5 queries found — DataForSEO suggestions skipped: the $0.30 ceiling is kept for the volume',
    ],
    [
      { name: 'expand', status: 'done', count: null, note: 'SOMETHING_NEW' },
      'Expansion (model, GSC, DataForSEO): done — SOMETHING_NEW',
    ],
    [
      { name: 'volume', status: 'skipped', count: null, note: null },
      'Frequency: estimate by the model (no DataForSEO key)',
    ],
  ] as const)('step %j reads %j', (step, text) => {
    expect(seoBuildStepText(step)).toBe(text);
  });

  // Ревью круг 6: ход не на паузе (операция идёт или ход закрыт) — отказ без зова к «Continue».
  it('a refusal outside a pause does not point to Continue', () => {
    expect(
      seoBuildStepText(
        { name: 'expand', status: 'pending', count: null, note: 'SEO_PROVIDER_FAILED:GSC' },
        false
      )
    ).toBe(
      'Expansion (model, GSC, DataForSEO): waiting — GSC refused (keys, limits or availability — see the server log)'
    );
  });

  it('progress: the step, its place and the classification batch', () => {
    expect(seoBuildProgressText(run())).toBe(
      'Building: step 5 of 6 — Classification, batch 2 of 3.'
    );
    // Пауза с причиной словами, как у соседних ходов; без причины — «with the Pause button».
    expect(
      seoBuildProgressText(
        run({ operation: { ...run().operation, status: 'paused', pauseReason: 'LIMIT_REACHED' } })
      )
    ).toBe(
      'Building: step 5 of 6 — Classification, batch 2 of 3 — paused: its own limit is reached: resume with a higher limit.'
    );
    expect(seoBuildProgressText(run({ operation: { ...run().operation, status: 'paused' } }))).toBe(
      'Building: step 5 of 6 — Classification, batch 2 of 3 — paused: with the Pause button.'
    );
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
    expect(seoBuildStepText({ name: 'clean', status: 'done', count: 212, note: null })).toBe(
      'Cleaning: 212 queries sent to the classification'
    );
    expect(seoBuildStepText({ name: 'volume', status: 'skipped', count: null, note: null })).toBe(
      'Frequency: estimate by the model (no DataForSEO key)'
    );
  });

  it('polls only while the run is built with an active operation', () => {
    expect(seoRunRefetchInterval({ draft: run() })).toBe(4_000);
    expect(
      seoRunRefetchInterval({
        draft: run({ operation: { ...run().operation, status: 'paused' } }),
      })
    ).toBe(false);
    expect(seoRunRefetchInterval({ draft: run({ status: 'ready' }) })).toBe(false);
    expect(seoRunRefetchInterval({ draft: null })).toBe(false);
    expect(seoRunRefetchInterval({ draft: run() }, true)).toBe(false);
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

  it('the hook asks again for a run that is not there yet (F09-8)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      endpoints.read.mockReset().mockResolvedValue({ draft: null });
      const { unmount } = renderHook(() => useSeoCoreWrite('v1', true), { wrapper });
      await waitFor(() => expect(endpoints.read).toHaveBeenCalledTimes(1));
      await act(() => vi.advanceTimersByTimeAsync(31_000));
      expect(endpoints.read).toHaveBeenCalledTimes(2);
      unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  // F09-8: автосборка могла закончиться между чтениями — ход появился сразу готовым.
  it.each([
    ['building', run()],
    ['no run', null],
  ])('%s, then ready: the core is re-read; the first render does not', async (_, first) => {
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { rerender } = render(
      <SeoCoreBuildPanel
        versionId="v1"
        lang="en"
        loadError={null}
        onRetry={() => undefined}
        run={first}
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
      providerUsd: '0.00000000',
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

  it('the dialog takes the volume provider of the core (F09-8)', async () => {
    render(
      <SeoCoreBuildPanel
        versionId="v1"
        lang="en"
        volumeProvider="dataforseo"
        run={null}
        loadError={null}
        onRetry={() => undefined}
      />,
      { wrapper }
    );
    fireEvent.click(button('Build SEO core'));
    expect(await screen.findByText(/\$0 — measured less than 90 days ago/)).toBeTruthy();
  });

  // Хвост F09-3 (решение `F09 | F09-4 круг 1` R2): окно, открытое заново, не обещает цену прошлого
  // открытия, если новая оценка не пришла.
  it('reopening the dialog with a failed estimate shows no stale price and no Start', async () => {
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
    expect(await screen.findByText(/Up to 350 queries/)).toBeTruthy();
    fireEvent.click(button('Cancel'));
    endpoints.estimate.mockRejectedValueOnce(new Error('estimate failed'));
    fireEvent.click(button('Build SEO core'));
    await waitFor(() => expect(endpoints.estimate).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText(/Up to 350 queries/)).toBeNull());
    // Ждём конца новой оценки: пока она идёт, кнопка зовётся «loadingStart» (гонка под нагрузкой).
    await waitFor(() => expect(screen.getByRole('dialog').textContent).not.toContain('Estimating'));
    // ревью круг 4: окно называет отказ новой оценки, а не пустое ожидание
    expect(screen.getByRole('dialog').textContent).toContain(
      refusalText(new Error('estimate failed'))
    );
    expect(button('Start').disabled).toBe(true);
  });

  // Ревью F09-4 круг 2: пометки шага в списке панели; отказ у закрытого хода не зовёт «Continue».
  it('the step list shows notes; a refusal of a closed run does not point to Continue', () => {
    const noted = run({
      operation: { ...run().operation, status: 'paused', pauseReason: 'STEP_FAILED' },
      steps: run().steps.map((st) =>
        st.name === 'volume'
          ? { ...st, status: 'pending' as const, note: 'SEO_PROVIDER_FAILED' }
          : st.name === 'classify'
            ? { ...st, status: 'pending' as const }
            : st
      ),
    });
    const { unmount } = render(
      <SeoCoreBuildPanel
        versionId="v1"
        lang="en"
        run={noted}
        loadError={null}
        onRetry={() => undefined}
      />,
      { wrapper }
    );
    expect(
      screen.getByText(
        'Frequency: waiting — DataForSEO refused (keys, limits or availability — see the server log), Continue repeats the step'
      )
    ).toBeTruthy();
    unmount();
    const { unmount: unmount2 } = render(
      <SeoCoreBuildPanel
        versionId="v1"
        lang="en"
        run={{ ...noted, status: 'failed', failedReason: 'STEP_ERROR' }}
        loadError={null}
        onRetry={() => undefined}
      />,
      { wrapper }
    );
    expect(
      screen.getByText(
        'Frequency: waiting — DataForSEO refused (keys, limits or availability — see the server log)'
      )
    ).toBeTruthy();
    unmount2();
    // Ревью круг 4: «Continue» уже нажат — операция идёт, ход повторяет шаг: кнопки нет, подсказки тоже.
    render(
      <SeoCoreBuildPanel
        versionId="v1"
        lang="en"
        run={{ ...noted, operation: { ...noted.operation, status: 'active', pauseReason: null } }}
        loadError={null}
        onRetry={() => undefined}
      />,
      { wrapper }
    );
    expect(
      screen.getByText(
        'Frequency: waiting — DataForSEO refused (keys, limits or availability — see the server log)'
      )
    ).toBeTruthy();
  });

  // Ревью круг 2-3: «Continue» из другой вкладки — тот же ход и статус, операция снова идёт:
  // отказ «Continue» этой вкладки больше не про неё.
  it('a resume refusal goes away when the operation becomes active for the same run', async () => {
    endpoints.resume.mockRejectedValueOnce(new Error('already resumed'));
    const paused = run({
      operation: { ...run().operation, status: 'paused', pauseReason: 'STEP_FAILED' },
    });
    const { rerender } = render(
      <SeoCoreBuildPanel
        versionId="v1"
        lang="en"
        run={paused}
        loadError={null}
        onRetry={() => undefined}
      />,
      { wrapper }
    );
    fireEvent.click(button('Continue'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    rerender(
      <SeoCoreBuildPanel
        versionId="v1"
        lang="en"
        run={run({ operation: { ...run().operation, status: 'active' } })}
        loadError={null}
        onRetry={() => undefined}
      />
    );
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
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
    endpoints.resume.mockReset().mockResolvedValue(run().operation);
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

const refusal = (code: string) =>
  new ApiError({ message: 'refused', statusCode: 409, data: { code } });

describe('SeoCoreBuildPanel: tails of F09-3 (decision `F09 | F09-4 круг 1` R2)', () => {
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
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
  const paused = () =>
    run({ operation: { ...run().operation, status: 'paused', pauseReason: 'STEP_FAILED' } });
  // Шаг записи закоммичен, ход ещё `building` (закрытие хода — следом).
  const writtenRun = () =>
    run({
      steps: run().steps.map((st) =>
        st.name === 'volume' ? st : { ...st, status: 'done' as const, count: 10 }
      ),
    });

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    endpoints.estimate.mockReset().mockResolvedValue({
      queries: 350,
      batches: 4,
      stageUsd: '0.04000000',
      providerUsd: '0.00000000',
      suggestedLimitUsd: '0.06000000',
    });
    endpoints.start.mockReset().mockResolvedValue(run());
    endpoints.discard.mockReset().mockResolvedValue(run({ status: 'discarded' }));
    endpoints.resume.mockReset().mockResolvedValue(run().operation);
    endpoints.read.mockReset().mockResolvedValue({ draft: null });
  });

  it('a paused run names the reason of its pause', () => {
    render(panel(paused()), { wrapper });
    expect(screen.getByText(/— paused: a step failed\.$/)).toBeTruthy();
  });

  it('Discard before the write step: the core keeps its current keywords', () => {
    render(panel(run()), { wrapper });
    fireEvent.click(button('Discard run'));
    expect(screen.getByRole('dialog').textContent).toContain(
      'The SEO core keeps its current keywords'
    );
  });

  // Записанное отмена не откатывает: окно не обещает прежнее ядро.
  it('Discard after the write step: what is written stays', () => {
    render(panel(writtenRun()), { wrapper });
    fireEvent.click(button('Discard run'));
    const text = screen.getByRole('dialog').textContent;
    expect(text).toContain('The keywords it has already written stay in the SEO core.');
    expect(text).not.toContain('keeps its current keywords');
  });

  it.each([false, true])(
    'a refusal of «Continue» goes away with the next run, discarded between: %s',
    async (gone) => {
      endpoints.resume.mockRejectedValueOnce(refusal('DRAFT_IN_PROGRESS'));
      const { rerender } = render(panel(paused()), { wrapper });
      fireEvent.click(button('Continue'));
      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeNull());
      expect(endpoints.resume).toHaveBeenCalledTimes(1);
      if (gone) rerender(panel(null));
      rerender(panel(run({ id: 'd2' })));
      await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    }
  );

  it('a refusal of the discard goes away when the run changes', async () => {
    endpoints.discard.mockRejectedValueOnce(refusal('DRAFT_IN_PROGRESS'));
    const { rerender } = render(panel(run()), { wrapper });
    fireEvent.click(button('Discard run'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Discard run' }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeNull());
    expect(endpoints.discard).toHaveBeenCalledTimes(1);
    rerender(panel(run({ status: 'failed' })));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('a refusal of the start goes away when the dialog opens again and when the run changes', async () => {
    endpoints.start.mockRejectedValue(refusal('DRAFT_IN_PROGRESS'));
    const { rerender } = render(panel(null), { wrapper });
    const failStart = async () => {
      fireEvent.click(button('Build SEO core'));
      await screen.findByText(/Up to 350 queries/);
      fireEvent.click(button('Start'));
      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeNull());
    };
    await failStart();
    expect(endpoints.start).toHaveBeenCalledTimes(1);
    fireEvent.click(button('Build SEO core'));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    fireEvent.click(button('Cancel'));
    await failStart();
    expect(endpoints.start).toHaveBeenCalledTimes(2);
    // Ход, который появился вместе с отказом (его завёл автозапуск, F09-8), отказ не снимает.
    rerender(panel(run()));
    expect(screen.queryByRole('alert')).not.toBeNull();
    rerender(panel(run({ status: 'ready' })));
    rerender(panel(run({ id: 'd2', status: 'failed' })));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('the estimate: «Estimating» while it goes, Start waits; a refusal in words, Start stays off', async () => {
    let answer: (v: Awaited<ReturnType<SeoCoreApi['getSeoCoreWriteEstimate']>>) => void = () =>
      undefined;
    endpoints.estimate.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      })
    );
    render(panel(null), { wrapper });
    fireEvent.click(button('Build SEO core'));
    expect(screen.getByRole('dialog').textContent).toContain('Estimating the cost…');
    // Пока оценка идёт, кнопка старта в состоянии загрузки и закрыта.
    expect(button('loadingStart').disabled).toBe(true);
    act(() =>
      answer({
        queries: 20,
        batches: 1,
        stageUsd: '0.01000000',
        providerUsd: '0.00000000',
        suggestedLimitUsd: '0.02000000',
      })
    );
    expect(await screen.findByText(/Up to 20 queries in 1 classification call,/)).toBeTruthy();
    expect(button('Start').disabled).toBe(false);
    fireEvent.click(button('Cancel'));
    endpoints.estimate.mockRejectedValueOnce(refusal('DRAFT_IN_PROGRESS'));
    fireEvent.click(button('Build SEO core'));
    await waitFor(() => expect(screen.queryByText(/Up to 20 queries/)).toBeNull());
    await waitFor(() => expect(screen.getByRole('dialog').textContent).not.toContain('Estimating'));
    expect(button('Start').disabled).toBe(true);
  });

  it('the start: Cancel starts nothing; a building run keeps the button off', async () => {
    const { rerender } = render(panel(null), { wrapper });
    fireEvent.click(button('Build SEO core'));
    await screen.findByText(/Up to 350 queries/);
    fireEvent.click(button('Cancel'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(endpoints.start).not.toHaveBeenCalled();
    rerender(panel(run()));
    expect(button('Build SEO core').disabled).toBe(true);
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
    // Выключенный запрос не стартует вовсе; второй хук дождался ответа — вызов один, его.
    const off = renderHook(() => useSeoCoreWrite('v1', false), { wrapper });
    expect(off.result.current.fetchStatus).toBe('idle');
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
