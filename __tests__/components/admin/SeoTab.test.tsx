import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SeoTab } from '@/components/admin/books/SeoTab';
import { SeoBulkBar } from '@/components/admin/books/SeoTab/SeoBulkBar';
import { useSeoTab } from '@/components/admin/books/SeoTab/useSeoTab';
import { ApiError } from '@/types/api';
import type { StepRunActions } from '@/components/admin/books/ContentDraft/StepRunPanel';
import type {
  AddSeoKeywordRequest,
  BulkSeoKeywordsRequest,
  SeoBulkResult,
  SeoCore,
  SeoCoreWriteEstimate,
  SeoCoreWriteState,
  SeoKeyword,
  SeoMetaProposal,
  SeoPlacementRequest,
  UpdateSeoKeywordRequest,
} from '@/types/api-schema';

/**
 * F09-2: вкладка «SEO» — настоящие вкладка и хук вкладки, подменены только хуки API. Перечитывание
 * ядра после правки — своя спека на настоящих хуках (`useSeoCoreInvalidation.test.tsx`).
 */

const kw = (id: string, phrase: string, volume: number | null = null): SeoKeyword => ({
  id,
  phrase,
  target: 'summary',
  entity: null,
  intent: 'read',
  origin: 'template',
  volume,
  volumeCheckedAt: null,
  tier: volume === null ? null : 'high',
  excludeReason: null,
  gscImpressions: null,
  gscClicks: null,
  gscPosition: null,
  editorLocked: false,
  noPage: false,
  usage: null,
});

const api = vi.hoisted(() => ({
  // Ответы хуков с типами настоящих ответов: фикстура не той формы краснеет в tsc (хвост F09-3).
  core: null as SeoCore | null | undefined,
  coreError: null as Error | null,
  coreFetching: false,
  pending: false,
  // Моки с типами настоящих вызовов хуков (хвост F09-3, шаг 6 карточки F09-6).
  coreRefetch: vi.fn<() => void>(),
  update: vi.fn<(vars: { id: string; data: UpdateSeoKeywordRequest }) => Promise<SeoKeyword>>(),
  bulk: vi.fn<(data: BulkSeoKeywordsRequest) => Promise<SeoBulkResult>>(),
  add: vi.fn<(data: AddSeoKeywordRequest) => Promise<SeoKeyword>>(),
  csv: vi.fn<() => Promise<void>>(),
  run: undefined as SeoCoreWriteState | undefined,
  estimate: undefined as SeoCoreWriteEstimate | undefined,
  runReads: vi.fn<(versionId: string, enabled: boolean) => void>(),
  coreReads: vi.fn<(versionId: string) => void>(),
  worldError: null as Error | null,
  worldEntities: [] as { key: string; name: string }[],
  worldRefetch: vi.fn<() => void>(),
}));

// Раздел «Main — FAQ» (F09-7) — своя спека на настоящих хуках (`faqPanel.test.tsx`); здесь — только
// его место на вкладке и признак админа, который ему передан.
vi.mock('@/components/admin/books/SeoTab/FaqPanel', () => ({
  FaqPanel: ({
    isAdmin,
    keywords,
  }: {
    isAdmin: boolean;
    keywords: readonly { id: string }[] | null;
  }) => (
    <div
      data-testid="seo-faq-mock"
      data-keywords={keywords === null ? 'not loaded' : keywords.map((k) => k.id).join(',')}
    >
      {isAdmin ? 'admin' : 'editor'}
    </div>
  ),
}));

vi.mock('@/api/hooks/useBookWorld', () => ({
  useBookWorld: () => ({
    data: api.worldError ? undefined : { entities: api.worldEntities },
    isLoading: false,
    error: api.worldError,
    refetch: api.worldRefetch,
  }),
}));

type SeoCoreHooks = typeof import('@/api/hooks/useSeoCore');
/** A mock of a hook of the meta run: its real arguments, the fields of its real result the panel reads. */
type MetaHookName = 'useSeoMetaWrite' | 'useSeoMetaWriteEstimate';
type MetaHookMock<K extends MetaHookName, F extends keyof ReturnType<SeoCoreHooks[K]>> = (
  ...args: Parameters<SeoCoreHooks[K]>
) => Pick<ReturnType<SeoCoreHooks[K]>, F>;

vi.mock('@/api/hooks/useSeoCore', () => {
  const idle = <F,>(mutateAsync: F) => ({ mutateAsync, isPending: api.pending });
  const action = () => ({
    mutate: vi.fn<(vars: unknown) => void>(),
    reset: vi.fn<() => void>(),
    isPending: false,
    error: null,
  });
  return {
    useSeoCore: (versionId: string) => {
      api.coreReads(versionId);
      return {
        data: api.core,
        isLoading: false,
        isFetching: api.coreFetching,
        error: api.coreError,
        refetch: api.coreRefetch,
      };
    },
    useSeoCoreWrite: (versionId: string, enabled: boolean) => {
      api.runReads(versionId, enabled);
      return { data: enabled ? api.run : undefined };
    },
    invalidateSeoCore: vi.fn<(queryClient: unknown, versionId: string) => Promise<void>>(),
    useSeoCoreWriteEstimate: () => ({ data: api.estimate, isFetching: false, isError: false }),
    useSeoCoreWriteActions: () => ({ start: action(), resume: action(), discard: action() }),
    // Ход «Generate meta from core» (F09-6): здесь — только место панели на вкладке. Моки — с
    // аргументами настоящих хуков и полями их настоящих ответов: ответ не той формы ловит tsc.
    useSeoMetaWrite: ((_versionId, _enabled) => ({
      data: { draft: null },
      isError: false,
      error: null,
      refetch: vi.fn<ReturnType<SeoCoreHooks['useSeoMetaWrite']>['refetch']>(),
    })) satisfies MetaHookMock<'useSeoMetaWrite', 'data' | 'isError' | 'error' | 'refetch'>,
    useSeoMetaWriteEstimate: ((_versionId, _enabled) => ({
      data: undefined,
      isFetching: false,
      isError: false,
      error: null,
    })) satisfies MetaHookMock<
      'useSeoMetaWriteEstimate',
      'data' | 'isFetching' | 'isError' | 'error'
    >,
    useSeoMetaWriteActions: ((_versionId) => ({
      start: action(),
      resume: action(),
      discard: action(),
    })) satisfies (...args: Parameters<SeoCoreHooks['useSeoMetaWriteActions']>) => StepRunActions,
    // «Regenerate meta only» (F09-9 7b): кнопка панели, здесь — только её место.
    useSeoMetaOnlyEstimate: ((_versionId, _enabled) => ({
      data: undefined,
      isFetching: false,
      isError: false,
      error: null,
    })) satisfies (
      ...args: Parameters<SeoCoreHooks['useSeoMetaOnlyEstimate']>
    ) => Pick<
      ReturnType<SeoCoreHooks['useSeoMetaOnlyEstimate']>,
      'data' | 'isFetching' | 'isError' | 'error'
    >,
    useSeoMetaOnlyStart: (_versionId: string) => action(),
    useAddSeoKeyword: () => idle(api.add),
    useUpdateSeoKeyword: () => idle(api.update),
    useBulkUpdateSeoKeywords: () => idle(api.bulk),
    useDownloadSeoCoreCsv: () => idle(api.csv),
  };
});

const makeCore = (over: Partial<SeoCore> = {}): SeoCore => ({
  versionId: 'v1',
  builtAt: null,
  volumeSource: null,
  lastCostUsd: null,
  providers: { volume: 'estimate', gsc: false },
  gscSyncedAt: null,
  total: 3,
  sections: [
    { target: 'main_meta', keywords: [{ ...kw('k3', 'war and peace'), target: 'main_meta' }] },
    { target: 'summary', keywords: [kw('k1', 'war and peace summary'), kw('k2', 'tolstoy', 50)] },
    { target: 'excluded', keywords: [] },
  ],
  ...over,
});

/** Панель хода берёт клиент запросов: ход перечитывает ядро, когда станет готовым. */
const withClient = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

const summaryText = () => screen.getByTestId('seo-summary').textContent ?? '';

describe('SeoTab', () => {
  beforeEach(() => {
    api.core = makeCore();
    api.coreError = null;
    api.coreFetching = false;
    api.pending = false;
    api.coreRefetch.mockReset();
    api.update.mockReset().mockResolvedValue(kw('k0', 'moved'));
    api.bulk.mockReset().mockResolvedValue({ updated: 2 });
    api.add.mockReset().mockResolvedValue(kw('k0', 'added'));
    api.run = { draft: null };
    api.estimate = undefined;
    api.runReads.mockReset();
    api.csv.mockReset().mockResolvedValue(undefined);
    api.coreReads.mockReset();
    api.worldError = null;
    api.worldEntities = [
      { key: 'pierre', name: 'Pierre' },
      { key: 'natasha', name: 'Natasha' },
    ];
    api.worldRefetch.mockReset();
  });

  it('shows a stub and does not read the core for non-editors', () => {
    render(<SeoTab versionId="v1" isEditor={false} isAdmin={false} lang="en" />);
    expect(screen.getByText(/Editors only/)).toBeTruthy();
    expect(screen.queryByTestId('seo-summary')).toBeNull();
    expect(api.coreReads).not.toHaveBeenCalled();
  });

  it('does not read the core while the session is loading', () => {
    render(<SeoTab versionId="v1" isEditor={null} isAdmin={false} lang="en" />);
    expect(screen.queryByTestId('seo-summary')).toBeNull();
    expect(api.coreReads).not.toHaveBeenCalled();
  });

  // F09-3, решение `F09 | F09-3` Q7: кнопки затравки больше нет — сборка только ходом.
  it('has no template seed; runs the CSV export once per click', async () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.queryByText('Seed from templates')).toBeNull();
    fireEvent.click(screen.getByText('Export CSV'));
    await waitFor(() => expect(api.csv).toHaveBeenCalledTimes(1));
  });

  // F09-3, Q1: ход — только admin; контент-менеджер правит ядро, но хода не видит и его не читает.
  it('shows «Build SEO core» to an admin only, and reads the run only for an admin', () => {
    const { unmount } = render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.queryByText('Build SEO core')).toBeNull();
    expect(api.runReads).toHaveBeenCalledWith('v1', false);
    unmount();
    render(<SeoTab versionId="v1" isEditor isAdmin lang="en" />, { wrapper: withClient });
    expect(screen.getByText('Build SEO core')).toBeTruthy();
    expect(api.runReads).toHaveBeenLastCalledWith('v1', true);
  });

  // F09-7: раздел FAQ виден редактору; ход «Write FAQ» внутри него — только админу.
  it('places the FAQ section for every editor and tells it whether the user is an admin', () => {
    const { unmount } = render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.getByTestId('seo-faq-mock').textContent).toBe('editor');
    unmount();
    render(<SeoTab versionId="v1" isEditor isAdmin lang="en" />, { wrapper: withClient });
    expect(screen.getByTestId('seo-faq-mock').textContent).toBe('admin');
  });

  // Решение `F09 | F09-7b` В3: ключи для выбора у пары — раздел main_faq уже загруженного ядра.
  it('gives the FAQ section the main_faq keywords of the loaded core', () => {
    api.core = makeCore({
      sections: [
        { target: 'main_faq', keywords: [{ ...kw('k7', 'who is stolz'), target: 'main_faq' }] },
        { target: 'summary', keywords: [kw('k1', 'war and peace summary')] },
      ],
    });
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.getByTestId('seo-faq-mock').getAttribute('data-keywords')).toBe('k7');
  });

  // Ревью F09-7b круг 1: отказ ядра не прячет FAQ — пары от ядра не зависят; ключей нет, и панель
  // знает, что это «ядро не загружено», а не «раздел пуст» (круг 2).
  it('keeps the FAQ section when the core fails to load, telling it the core is not there', () => {
    api.core = undefined;
    api.coreError = new Error('Network down');
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.getByRole('alert').textContent).toContain('Could not load the SEO core');
    expect(screen.getByTestId('seo-faq-mock').getAttribute('data-keywords')).toBe('not loaded');
  });

  // Ревью F09-7b круг 2: перечитывание ядра без данных — спиннер рядом с FAQ, а не вместо него.
  it('keeps the FAQ section while a failed core is read again', () => {
    api.core = undefined;
    api.coreError = new Error('Network down');
    api.coreFetching = true;
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('seo-faq-mock')).toBeTruthy();
  });

  it('an empty main_faq of a loaded core goes to the FAQ section as an empty list', () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.getByTestId('seo-faq-mock').getAttribute('data-keywords')).toBe('');
  });

  it('says «Building» in the header while the run is built', () => {
    api.core = makeCore({ builtAt: '2026-11-30T10:00:00.000Z', volumeSource: 'estimate' });
    api.run = {
      draft: {
        id: 'd1',
        bookVersionId: 'v1',
        status: 'building',
        language: 'en',
        failedReason: null,
        operation: {
          id: 'op1',
          kind: 'draft',
          status: 'active',
          pauseReason: null,
          bookVersionId: 'v1',
          limitUsd: '0.10000000',
          reservedUsd: '0.00000000',
          spentUsd: '0.00000000',
          createdAt: '2026-11-30T10:00:00.000Z',
          updatedAt: '2026-11-30T10:00:00.000Z',
        },
        steps: [
          { name: 'seed', status: 'done', count: 10, note: null },
          { name: 'expand', status: 'pending', count: null, note: null },
        ],
        batches: 0,
        batchesDone: 0,
        costUsd: '0.00000000',
        providerCostUsd: '0.00000000',
        createdAt: '2026-11-30T10:00:00.000Z',
        updatedAt: '2026-11-30T10:00:00.000Z',
      },
    };
    render(<SeoTab versionId="v1" isEditor isAdmin lang="en" />, { wrapper: withClient });
    expect(summaryText()).toContain('State: Building.');
    expect(screen.getByText('Build SEO core').closest('button')?.disabled).toBe(true);
    expect(screen.getByText('Discard run')).toBeTruthy();
  });

  it('marks a character query without a page', () => {
    api.core = makeCore({
      total: 1,
      sections: [
        {
          target: 'world',
          keywords: [{ ...kw('k9', 'zakhar character'), target: 'world', noPage: true }],
        },
      ],
    });
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.getByTestId('seo-row-k9').textContent).toContain('no page');
  });

  it('clears the phrase after a successful manual add', async () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    const input = screen.getByLabelText('New keyword phrase') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '  natasha rostova  ' } });
    fireEvent.change(screen.getByLabelText('Add to section'), { target: { value: 'main_meta' } });
    fireEvent.click(screen.getByText('Add keyword'));
    await waitFor(() => expect(api.add).toHaveBeenCalledTimes(1));
    expect(api.add).toHaveBeenCalledWith({ phrase: 'natasha rostova', target: 'main_meta' });
    await waitFor(() => expect(input.value).toBe(''));
  });

  it('names the frequency source in words', () => {
    api.core = makeCore({ builtAt: '2026-11-30T10:00:00.000Z', volumeSource: 'estimate' });
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(summaryText()).toContain('estimate (model)');
  });

  it('excludes one row straight from «Exclude…»', async () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Exclude tolstoy'));
    fireEvent.click(screen.getByText('Exclude'));
    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
    expect(api.update).toHaveBeenCalledWith({ id: 'k2', data: { target: 'excluded' } });
  });

  it('moves a hero-page row to another hero, not to the same one', async () => {
    api.core = makeCore({
      sections: [
        {
          target: 'world_entity',
          keywords: [
            {
              ...kw('k9', 'pierre bezukhov'),
              target: 'world_entity',
              entity: { id: 'e1', key: 'pierre', name: 'Pierre' },
            },
          ],
        },
      ],
    });
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Move pierre bezukhov'));
    fireEvent.change(screen.getByLabelText('Move pierre bezukhov to'), {
      target: { value: 'world_entity' },
    });
    const move = () => screen.getByText('Move').closest('button');
    fireEvent.change(screen.getByLabelText('Entity'), { target: { value: 'pierre' } });
    expect(move()?.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Entity'), { target: { value: 'natasha' } });
    expect(move()?.disabled).toBe(false);
    fireEvent.click(screen.getByText('Move'));
    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
    expect(api.update).toHaveBeenCalledWith({
      id: 'k9',
      data: { target: 'world_entity', entityKey: 'natasha' },
    });
  });

  it('names a failed load of the world instead of an empty list, with a retry', () => {
    api.worldError = new Error('World down');
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.change(screen.getByLabelText('Add to section'), {
      target: { value: 'world_entity' },
    });
    expect(screen.getByRole('alert').textContent).toContain('World down');
    fireEvent.click(screen.getByText('Retry'));
    expect(api.worldRefetch).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Add keyword').closest('button')?.disabled).toBe(true);
  });

  it('tells a template seed from a build in the header (tech.md §2)', () => {
    api.core = makeCore({ builtAt: '2026-11-30T10:00:00.000Z' });
    const { unmount } = render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(summaryText()).toContain('Templates only');
    expect(summaryText()).not.toContain('Built');
    expect(summaryText()).toContain('none (no build yet)');
    unmount();

    api.core = makeCore({ builtAt: '2026-11-30T10:00:00.000Z', volumeSource: 'dataforseo' });
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(summaryText()).toContain('Built');
    expect(summaryText()).toContain('DataForSEO');
  });

  // F09-4: шапка различает источник последней сборки и источники следующей.
  it('the summary names the last source and the sources of the next build', () => {
    api.core = makeCore({
      builtAt: '2026-11-30T10:00:00.000Z',
      volumeSource: 'estimate',
      providers: { volume: 'dataforseo', gsc: true },
    });
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(summaryText()).toContain(
      'Frequency source: estimate (model). Sources available: Volume: DataForSEO; GSC: on.'
    );
  });

  // F09-8: причина нулевой доли DataForSEO — от `providers.volume` ядра; прежний бэкенд его не шлёт.
  it('the build dialog names why DataForSEO is free: a recent measure, no key, an older server', () => {
    api.run = { draft: null };
    api.estimate = {
      queries: 350,
      batches: 4,
      stageUsd: '0.04000000',
      providerUsd: '0.00000000',
      suggestedLimitUsd: '0.06000000',
    };
    const dialogOf = (core: SeoCore) => {
      api.core = core;
      const { unmount } = render(
        <QueryClientProvider client={new QueryClient()}>
          <SeoTab versionId="v1" isEditor isAdmin lang="en" />
        </QueryClientProvider>
      );
      fireEvent.click(screen.getByRole('button', { name: 'Build SEO core' }));
      const text = screen.getByRole('dialog').textContent;
      unmount();
      return text;
    };
    expect(dialogOf(makeCore({ providers: { volume: 'dataforseo', gsc: true } }))).toContain(
      '$0 — measured less than 90 days ago'
    );
    expect(dialogOf(makeCore({ providers: { volume: 'estimate', gsc: false } }))).toContain(
      '$0 — no key'
    );
    const { providers: _providers, ...older } = makeCore();
    expect(dialogOf(older as SeoCore)).toContain('$0 — no key');
  });

  it('says «Not built» for a core without builtAt', () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(summaryText()).toContain('Not built');
  });

  it('shows the rows in the order the server sent them, never re-sorted', () => {
    // Фикстура нарочно не в порядке «число перед оценкой»: вкладка порядок сервера не трогает.
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    const rows = screen.getAllByTestId(/^seo-row-/).map((r) => r.getAttribute('data-testid'));
    expect(rows).toEqual(['seo-row-k3', 'seo-row-k1', 'seo-row-k2']);
  });

  it('moves one keyword to a hero page through one PATCH with the entity', async () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Move tolstoy'));
    fireEvent.change(screen.getByLabelText('Move tolstoy to'), {
      target: { value: 'world_entity' },
    });
    fireEvent.change(screen.getByLabelText('Entity'), { target: { value: 'pierre' } });
    fireEvent.click(screen.getByText('Move'));
    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
    expect(api.update).toHaveBeenCalledWith({
      id: 'k2',
      data: { target: 'world_entity', entityKey: 'pierre' },
    });
  });

  it('excludes one keyword with its own reason', async () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Move tolstoy'));
    fireEvent.change(screen.getByLabelText('Move tolstoy to'), { target: { value: 'excluded' } });
    fireEvent.change(screen.getByLabelText('Exclude reason'), { target: { value: 'piracy' } });
    fireEvent.click(screen.getByText('Exclude'));
    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
    expect(api.update).toHaveBeenCalledWith({
      id: 'k2',
      data: { target: 'excluded', excludeReason: 'piracy' },
    });
  });

  it('excludes the selected rows in bulk with a reason', async () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Select tolstoy'));
    fireEvent.click(screen.getByLabelText('Select war and peace summary'));
    fireEvent.change(screen.getByLabelText('Move selected to'), { target: { value: 'excluded' } });
    fireEvent.change(screen.getByLabelText('Exclude reason'), { target: { value: 'piracy' } });
    fireEvent.click(screen.getByText('Exclude selected'));
    await waitFor(() => expect(api.bulk).toHaveBeenCalledTimes(1));
    expect(api.bulk).toHaveBeenCalledWith({
      target: 'excluded',
      excludeReason: 'piracy',
      ids: ['k2', 'k1'],
    });
  });

  it('selects every row of a section with its "Select all" checkbox', async () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    const all = screen.getAllByLabelText(/^Select all: /);
    // Второй раздел - `summary` с двумя строками (k1, k2).
    const summaryAll = all[1] as HTMLInputElement;
    fireEvent.click(summaryAll);
    expect(await screen.findByTestId('seo-bulk-bar')).toBeInTheDocument();
    expect(summaryAll.checked).toBe(true);
    expect((screen.getByLabelText('Select tolstoy') as HTMLInputElement).checked).toBe(true);
    expect(
      (screen.getByLabelText('Select war and peace summary') as HTMLInputElement).checked
    ).toBe(true);
    expect((screen.getByLabelText('Select war and peace') as HTMLInputElement).checked).toBe(false);
    // Повторный клик снимает обе строки и панель.
    fireEvent.click(summaryAll);
    expect((screen.getByLabelText('Select tolstoy') as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByTestId('seo-bulk-bar')).toBeNull();
  });

  it('drops rows hidden by a filter from the selection: a bulk action touches only what is seen', async () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Select tolstoy'));
    fireEvent.change(screen.getByLabelText('Section'), { target: { value: 'main_meta' } });
    expect(screen.queryByTestId('seo-bulk-bar')).toBeNull();
    fireEvent.click(screen.getByLabelText('Select war and peace'));
    fireEvent.change(screen.getByLabelText('Move selected to'), { target: { value: 'main_faq' } });
    fireEvent.click(screen.getByText('Move selected'));
    await waitFor(() => expect(api.bulk).toHaveBeenCalledTimes(1));
    expect(api.bulk.mock.calls[0]?.[0]).toMatchObject({ ids: ['k3'] });
  });

  it('blocks a bulk action over 500 keywords, which the server refuses as a whole', async () => {
    // Хук вкладки без разметки: 501 строка в DOM — секунды на медленной машине.
    const many = Array.from({ length: 501 }, (_, i) => kw(`m${i}`, `phrase ${i}`));
    api.core = makeCore({ total: 501, sections: [{ target: 'summary', keywords: many }] });
    const { result } = renderHook(() => useSeoTab('v1'));
    act(() => result.current.toggleMany(many.slice(0, 500), true));
    expect(result.current.tooManySelected).toBe(false);
    act(() => result.current.toggleMany(many, true));
    expect(result.current.tooManySelected).toBe(true);
    let sent = true;
    await act(async () => {
      sent = await result.current.moveSelected({ target: 'excluded' });
    });
    expect(sent).toBe(false);
    expect(api.bulk).not.toHaveBeenCalled();
  });

  it.each([
    [true, 'Selected: 1'],
    [false, 'Selected: 2'],
  ])('a row moved alone leaves the selection only on success (ok: %s)', async (ok, count) => {
    if (!ok) api.update.mockRejectedValue(new ApiError({ message: 'No', statusCode: 404 }));
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Select tolstoy'));
    fireEvent.click(screen.getByLabelText('Select war and peace summary'));
    fireEvent.click(screen.getByLabelText('Exclude tolstoy'));
    fireEvent.click(screen.getByText('Exclude'));
    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
    // Дождаться конца обработки ответа: отказ — строкой ошибки, удача — сменой счёта.
    if (ok) {
      await waitFor(() => expect(screen.getByTestId('seo-bulk-bar').textContent).toContain(count));
    } else {
      await screen.findByRole('alert');
      expect(screen.getByTestId('seo-bulk-bar').textContent).toContain(count);
    }
  });

  it('opens «Restore…» without a section: one click does not pin the row anywhere', async () => {
    api.core = makeCore({
      sections: [
        {
          target: 'excluded',
          keywords: [
            { ...kw('k5', 'tolstoy torrent'), target: 'excluded', excludeReason: 'piracy' },
          ],
        },
      ],
    });
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Restore tolstoy torrent'));
    const restore = () => screen.getByText('Restore').closest('button');
    expect(restore()?.disabled).toBe(true);
    expect((screen.getByLabelText('Move tolstoy torrent to') as HTMLSelectElement).value).toBe('');
    fireEvent.change(screen.getByLabelText('Move tolstoy torrent to'), {
      target: { value: 'main_faq' },
    });
    expect(restore()?.disabled).toBe(false);
    fireEvent.click(screen.getByText('Restore'));
    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
    expect(api.update).toHaveBeenCalledWith({ id: 'k5', data: { target: 'main_faq' } });
  });

  it.each([true, false])(
    'the bulk bar forgets the section and reason only after a successful action (ok: %s)',
    async (ok) => {
      const onApply = vi.fn().mockResolvedValue(ok);
      render(
        <SeoBulkBar versionId="v1" count={2} tooMany={false} busy={false} onApply={onApply} />
      );
      fireEvent.change(screen.getByLabelText('Move selected to'), {
        target: { value: 'excluded' },
      });
      fireEvent.change(screen.getByLabelText('Exclude reason'), { target: { value: 'piracy' } });
      fireEvent.click(screen.getByText('Exclude selected'));
      await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
      expect(onApply).toHaveBeenCalledWith({ target: 'excluded', excludeReason: 'piracy' });
      // Дождаться завершения `apply` (после `await onApply`), а не первой проверки.
      await act(async () => {
        await onApply.mock.results[0]?.value;
      });
      const select = screen.getByLabelText('Move selected to') as HTMLSelectElement;
      expect(select.value).toBe(ok ? '' : 'excluded');
      expect(screen.queryByLabelText('Exclude reason') === null).toBe(ok);
    }
  );

  const pickExcludedWithReason = () => {
    fireEvent.change(screen.getByLabelText('Move selected to'), { target: { value: 'excluded' } });
    fireEvent.change(screen.getByLabelText('Exclude reason'), { target: { value: 'piracy' } });
  };
  const expectFreshBar = () => {
    expect((screen.getByLabelText('Move selected to') as HTMLSelectElement).value).toBe('');
    expect(screen.queryByLabelText('Exclude reason')).toBeNull();
    expect(screen.getByText('Move selected').closest('button')?.disabled).toBe(true);
  };

  it('the bulk bar forgets the section and reason when the rows are unticked', () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Select tolstoy'));
    pickExcludedWithReason();
    fireEvent.click(screen.getByLabelText('Select tolstoy'));
    expect(screen.queryByTestId('seo-bulk-bar')).toBeNull();
    fireEvent.click(screen.getByLabelText('Select war and peace summary'));
    expectFreshBar();
  });

  it('the bulk bar forgets the section and reason when a filter hides the selection', () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Select tolstoy'));
    pickExcludedWithReason();
    fireEvent.change(screen.getByLabelText('Section'), { target: { value: 'main_meta' } });
    expect(screen.queryByTestId('seo-bulk-bar')).toBeNull();
    fireEvent.click(screen.getByLabelText('Select war and peace'));
    expectFreshBar();
  });

  it('the bulk bar forgets the section and reason when the only selected row is moved alone', async () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Select tolstoy'));
    pickExcludedWithReason();
    fireEvent.click(screen.getByLabelText('Exclude tolstoy'));
    fireEvent.click(screen.getByText('Exclude'));
    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByTestId('seo-bulk-bar')).toBeNull());
    fireEvent.click(screen.getByLabelText('Select war and peace summary'));
    expectFreshBar();
    expect(api.bulk).not.toHaveBeenCalled();
  });

  it('drops a picked entity deleted meanwhile: no button for a choice not on screen', () => {
    const { rerender } = render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    const input = screen.getByLabelText('New keyword phrase');
    fireEvent.change(input, { target: { value: 'pierre bezukhov' } });
    fireEvent.change(screen.getByLabelText('Add to section'), {
      target: { value: 'world_entity' },
    });
    fireEvent.change(screen.getByLabelText('Entity'), { target: { value: 'pierre' } });
    const add = () => screen.getByText('Add keyword').closest('button');
    expect(add()?.disabled).toBe(false);
    // Сущность удалили во вкладке World, список мира перечитан.
    api.worldEntities = [{ key: 'natasha', name: 'Natasha' }];
    rerender(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect((screen.getByLabelText('Entity') as HTMLSelectElement).value).toBe('');
    expect(add()?.disabled).toBe(true);
    fireEvent.click(screen.getByText('Add keyword'));
    expect(api.add).not.toHaveBeenCalled();
  });

  it('names the 500 limit and disables the bulk button', () => {
    const onApply = vi.fn<(data: SeoPlacementRequest) => Promise<boolean>>();
    render(<SeoBulkBar versionId="v1" count={501} tooMany busy={false} onApply={onApply} />);
    expect(screen.getByText(/At most 500 keywords at once/)).toBeTruthy();
    expect(screen.getByText('Move selected').closest('button')?.disabled).toBe(true);
  });

  it.each([
    'This phrase is already in the SEO core of the version',
    'The SEO core of the version is full (5000 keywords)',
  ])('shows a 409 of a manual add as the server names it: %s', async (reason) => {
    api.add.mockRejectedValue(new ApiError({ message: reason, statusCode: 409 }));
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    const input = screen.getByLabelText('New keyword phrase') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'tolstoy' } });
    fireEvent.change(screen.getByLabelText('Add to section'), { target: { value: 'summary' } });
    fireEvent.click(screen.getByText('Add keyword'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(reason);
    expect(api.add).toHaveBeenCalledTimes(1);
    expect(input.value).toBe('tolstoy');
  });

  it.each([['Export CSV', 'csv']] as const)(
    'shows a refusal of «%s» on the tab',
    async (button, key) => {
      api[key].mockRejectedValue(new ApiError({ message: 'Forbidden here', statusCode: 403 }));
      render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
      fireEvent.click(screen.getByText(button));
      expect((await screen.findByRole('alert')).textContent).toBe('Forbidden here');
      expect(api[key]).toHaveBeenCalledTimes(1);
    }
  );

  it('shows a 409 of a move as the server names it', async () => {
    api.update.mockRejectedValue(new ApiError({ message: 'Changed meanwhile', statusCode: 409 }));
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Move tolstoy'));
    fireEvent.change(screen.getByLabelText('Move tolstoy to'), { target: { value: 'analysis' } });
    fireEvent.click(screen.getByText('Move'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Changed meanwhile');
    expect(alert.textContent).not.toContain('already in the core');
  });

  it('leaves a 5xx to the global toast', async () => {
    api.update.mockRejectedValue(new ApiError({ message: 'Boom', statusCode: 500 }));
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Move tolstoy'));
    fireEvent.change(screen.getByLabelText('Move tolstoy to'), { target: { value: 'analysis' } });
    fireEvent.click(screen.getByText('Move'));
    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the lists when a re-read fails after the core was loaded', () => {
    api.coreError = new Error('Network down');
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.getByRole('alert').textContent).toContain('Could not reload');
    expect(screen.getByTestId('seo-row-k2')).toBeTruthy();
  });

  it('limits the inputs to the server limits', () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect((screen.getByLabelText('New keyword phrase') as HTMLInputElement).maxLength).toBe(200);
    fireEvent.click(screen.getByLabelText('Select tolstoy'));
    fireEvent.change(screen.getByLabelText('Move selected to'), { target: { value: 'excluded' } });
    expect((screen.getByLabelText('Exclude reason') as HTMLInputElement).maxLength).toBe(64);
  });

  it('the bulk bar starts without a section: one click does not pin the selection anywhere', async () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Select tolstoy'));
    const move = () => screen.getByText('Move selected').closest('button');
    expect((screen.getByLabelText('Move selected to') as HTMLSelectElement).value).toBe('');
    expect(move()?.disabled).toBe(true);
    fireEvent.click(screen.getByText('Move selected'));
    expect(api.bulk).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Move selected to'), { target: { value: 'main_meta' } });
    expect(move()?.disabled).toBe(false);
    fireEvent.click(screen.getByText('Move selected'));
    await waitFor(() => expect(api.bulk).toHaveBeenCalledTimes(1));
    expect(api.bulk).toHaveBeenCalledWith({ target: 'main_meta', ids: ['k2'] });
  });

  it('the add form starts without a section and forgets it after a successful add', async () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    const add = () => screen.getByText('Add keyword').closest('button');
    const section = () => screen.getByLabelText('Add to section') as HTMLSelectElement;
    fireEvent.change(screen.getByLabelText('New keyword phrase'), {
      target: { value: 'tolstoy pdf' },
    });
    expect(section().value).toBe('');
    expect(add()?.disabled).toBe(true);
    fireEvent.click(screen.getByText('Add keyword'));
    expect(api.add).not.toHaveBeenCalled();
    fireEvent.change(section(), { target: { value: 'main_faq' } });
    fireEvent.click(screen.getByText('Add keyword'));
    await waitFor(() => expect(api.add).toHaveBeenCalledTimes(1));
    expect(api.add).toHaveBeenCalledWith({ phrase: 'tolstoy pdf', target: 'main_faq' });
    await waitFor(() => expect(section().value).toBe(''));
  });

  it('adds a phrase straight to «Excluded» with its reason', async () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.change(screen.getByLabelText('New keyword phrase'), {
      target: { value: 'tolstoy torrent' },
    });
    fireEvent.change(screen.getByLabelText('Add to section'), { target: { value: 'excluded' } });
    fireEvent.change(screen.getByLabelText('Exclude reason'), { target: { value: 'piracy' } });
    fireEvent.click(screen.getByText('Add keyword'));
    await waitFor(() => expect(api.add).toHaveBeenCalledTimes(1));
    expect(api.add).toHaveBeenCalledWith({
      phrase: 'tolstoy torrent',
      target: 'excluded',
      excludeReason: 'piracy',
    });
  });

  it('does not send a phrase without a letter or a digit, which the server refuses', () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.change(screen.getByLabelText('New keyword phrase'), { target: { value: ' ?!... ' } });
    fireEvent.change(screen.getByLabelText('Add to section'), { target: { value: 'summary' } });
    expect(screen.getByText('Add keyword').closest('button')?.disabled).toBe(true);
    expect(screen.getByText(/needs a letter or a digit/)).toBeTruthy();
    fireEvent.click(screen.getByText('Add keyword'));
    expect(api.add).not.toHaveBeenCalled();
  });

  it('drops a picked entity when the world fails to reload: no button for a choice not on screen', () => {
    const { rerender } = render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.change(screen.getByLabelText('New keyword phrase'), {
      target: { value: 'pierre bezukhov' },
    });
    fireEvent.change(screen.getByLabelText('Add to section'), {
      target: { value: 'world_entity' },
    });
    fireEvent.change(screen.getByLabelText('Entity'), { target: { value: 'pierre' } });
    const add = () => screen.getByText('Add keyword').closest('button');
    expect(add()?.disabled).toBe(false);
    api.worldError = new Error('World down');
    rerender(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(add()?.disabled).toBe(true);
    api.worldError = null;
    rerender(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect((screen.getByLabelText('Entity') as HTMLSelectElement).value).toBe('');
    expect(add()?.disabled).toBe(true);
    fireEvent.click(screen.getByText('Add keyword'));
    expect(api.add).not.toHaveBeenCalled();
  });

  it('closes an open row form when its row leaves the section', () => {
    const full = makeCore();
    const { rerender } = render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Move tolstoy'));
    expect(screen.getByLabelText('Move tolstoy to')).toBeTruthy();
    api.core = makeCore({
      sections: [
        full.sections[0]!,
        { target: 'summary', keywords: [kw('k1', 'war and peace summary')] },
      ],
    });
    rerender(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.queryByTestId('seo-row-k2')).toBeNull();
    api.core = full;
    rerender(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.getByTestId('seo-row-k2')).toBeTruthy();
    expect(screen.queryByLabelText('Move tolstoy to')).toBeNull();
  });

  it('names a failed first load with a retry, and shows the retry in progress', () => {
    api.core = undefined;
    api.coreError = new Error('Network down');
    const { rerender } = render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.getByRole('alert').textContent).toContain('Network down');
    fireEvent.click(screen.getByText('Retry'));
    expect(api.coreRefetch).toHaveBeenCalledTimes(1);
    api.coreFetching = true;
    rerender(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.queryByText('Retry')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('offers no CSV export of an empty core', () => {
    api.core = makeCore({
      total: 0,
      sections: [
        { target: 'main_meta', keywords: [] },
        { target: 'excluded', keywords: [] },
      ],
    });
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.getByText('Export CSV').closest('button')?.disabled).toBe(true);
    fireEvent.click(screen.getByText('Export CSV'));
    expect(api.csv).not.toHaveBeenCalled();
  });

  it('opens «Move…» of a row without a section: one click does not pin the row anywhere', async () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Move tolstoy'));
    const move = () => screen.getByText('Move').closest('button');
    expect((screen.getByLabelText('Move tolstoy to') as HTMLSelectElement).value).toBe('');
    expect(move()?.disabled).toBe(true);
    fireEvent.click(screen.getByText('Move'));
    expect(api.update).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Move tolstoy to'), { target: { value: 'main_meta' } });
    expect(move()?.disabled).toBe(false);
    fireEvent.click(screen.getByText('Move'));
    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
    expect(api.update).toHaveBeenCalledWith({ id: 'k2', data: { target: 'main_meta' } });
  });

  it('keeps the rows ticked while a bulk action ran: success drops only the rows sent', async () => {
    let finish: (value: SeoBulkResult) => void = () => undefined;
    api.bulk.mockReturnValue(new Promise<SeoBulkResult>((resolve) => (finish = resolve)));
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Select tolstoy'));
    fireEvent.change(screen.getByLabelText('Move selected to'), { target: { value: 'analysis' } });
    fireEvent.click(screen.getByText('Move selected'));
    await waitFor(() => expect(api.bulk).toHaveBeenCalledTimes(1));
    expect(api.bulk).toHaveBeenCalledWith({ target: 'analysis', ids: ['k2'] });
    fireEvent.click(screen.getByLabelText('Select war and peace'));
    await act(async () => finish({ updated: 1 }));
    await waitFor(() =>
      expect(screen.getByTestId('seo-bulk-bar').textContent).toContain('Selected: 1')
    );
    expect((screen.getByLabelText('Select war and peace') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Select tolstoy') as HTMLInputElement).checked).toBe(false);
  });

  it('waits, not fails, while the first load has neither data nor an error (paused offline)', () => {
    api.core = undefined;
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/Could not load/)).toBeNull();
  });

  it.each([
    ['the add form', 'Add to section', false],
    ['the bulk bar', 'Move selected to', true],
  ] as const)('%s forgets the reason when the section leaves «Excluded»', (_name, label, bulk) => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    if (bulk) fireEvent.click(screen.getByLabelText('Select tolstoy'));
    fireEvent.change(screen.getByLabelText(label), { target: { value: 'excluded' } });
    fireEvent.change(screen.getByLabelText('Exclude reason'), { target: { value: 'piracy' } });
    fireEvent.change(screen.getByLabelText(label), { target: { value: 'summary' } });
    fireEvent.change(screen.getByLabelText(label), { target: { value: 'excluded' } });
    expect((screen.getByLabelText('Exclude reason') as HTMLInputElement).value).toBe('');
  });

  it('a row move forgets the reason when the section leaves «Excluded»', () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Exclude tolstoy'));
    fireEvent.change(screen.getByLabelText('Exclude reason'), { target: { value: 'piracy' } });
    fireEvent.change(screen.getByLabelText('Move tolstoy to'), { target: { value: 'analysis' } });
    expect(screen.queryByLabelText('Exclude reason')).toBeNull();
    fireEvent.change(screen.getByLabelText('Move tolstoy to'), { target: { value: 'excluded' } });
    expect((screen.getByLabelText('Exclude reason') as HTMLInputElement).value).toBe('');
  });

  it('hides the reload alert and its retry while the retry runs', () => {
    api.coreError = new Error('Network down');
    const { rerender } = render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.getByText(/Could not reload/)).toBeTruthy();
    api.coreFetching = true;
    rerender(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.queryByText(/Could not reload/)).toBeNull();
    expect(screen.getByTestId('seo-row-k2')).toBeTruthy();
  });

  it('keeps one row form open on the tab: opening another closes the first', () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Move tolstoy'));
    expect(screen.getByLabelText('Move tolstoy to')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Exclude war and peace'));
    expect(screen.queryByLabelText('Move tolstoy to')).toBeNull();
    expect(screen.getByLabelText('Move war and peace to')).toBeTruthy();
  });

  it('names «Restore…» the same for a screen reader', () => {
    api.core = makeCore({
      sections: [
        { target: 'excluded', keywords: [{ ...kw('k5', 'torrent'), target: 'excluded' }] },
      ],
    });
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.getByLabelText('Restore torrent').textContent).toBe('Restore…');
    expect(screen.queryByLabelText('Move torrent')).toBeNull();
  });

  it('blocks every action while one is running: a second click sends nothing', () => {
    api.pending = true;
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    const button = (text: string) => screen.getByText(text).closest('button');
    expect(button('Export CSV')?.disabled).toBe(true);
    expect((screen.getByLabelText('Move tolstoy') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText('Exclude tolstoy') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('New keyword phrase'), { target: { value: 'tolstoy' } });
    fireEvent.change(screen.getByLabelText('Add to section'), { target: { value: 'summary' } });
    expect(button('Add keyword')?.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Select tolstoy'));
    fireEvent.change(screen.getByLabelText('Move selected to'), { target: { value: 'summary' } });
    expect(button('Move selected')?.disabled).toBe(true);
    fireEvent.click(screen.getByText('Export CSV'));
    expect(api.csv).not.toHaveBeenCalled();
  });

  it('shows a section the front does not know yet by its value, not as «undefined»', () => {
    api.core = makeCore({
      total: 1,
      sections: [
        {
          target: 'future_target' as never,
          keywords: [{ ...kw('k8', 'new'), origin: 'future_origin' as never }],
        },
      ],
    });
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(summaryText()).toContain('future_target: 1');
    expect(summaryText()).not.toContain('undefined');
    expect(screen.getByTestId('seo-row-k8').textContent).toContain('future_origin');
  });
});

/**
 * F09-6: использование ключей в тексте раздела (`product.md` §7, §8; решения `F09 | F09-6` Q1, Q7) —
 * колонка «Usage», счётчик главных по разделу, «Main keys not in text», фильтр «Not used in text».
 */
describe('SeoTab: usage in the text (F09-6)', () => {
  const used = (
    id: string,
    phrase: string,
    found: boolean,
    primary: boolean,
    exact = found ? 2 : 0
  ): SeoKeyword => ({
    ...kw(id, phrase),
    usage: { found, exact, primary, checkedAt: '2026-12-04T10:00:00.000Z' },
  });

  // Раздел пересказа: два главных (один в тексте), один неглавный в тексте, один неглавный без него.
  const usageCore = () =>
    makeCore({
      total: 5,
      sections: [
        { target: 'main_meta', keywords: [{ ...kw('m1', 'war and peace'), target: 'main_meta' }] },
        {
          target: 'summary',
          keywords: [
            used('u1', 'war and peace summary', true, true, 3),
            used('u2', 'natasha rostova', false, true),
            used('u3', 'tolstoy novel', true, false),
            used('u4', 'pierre bezukhov', false, false),
          ],
        },
        { target: 'excluded', keywords: [] },
      ],
    });

  const cells = (id: string) =>
    Array.from(screen.getByTestId(`seo-row-${id}`).querySelectorAll('td')).map(
      (td) => td.textContent
    );

  beforeEach(() => {
    api.core = usageCore();
    api.pending = false;
    api.coreError = null;
    api.run = { draft: null };
  });

  it('counts «Main keys used: N of M» on the main keywords only', () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.getByTestId('seo-usage-summary').textContent).toContain('Main keys used: 1 of 2');
  });

  it('names the main keys the text misses', () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.getByTestId('seo-usage-summary').textContent).toBe(
      'Main keys used: 1 of 2. Main keys not in text: 1'
    );
  });

  it('no missing main key: no «not in text» line', () => {
    api.core = makeCore({
      total: 1,
      sections: [
        { target: 'summary', keywords: [used('u1', 'war and peace summary', true, true)] },
      ],
    });
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.getByTestId('seo-usage-summary').textContent).toBe('Main keys used: 1 of 1');
  });

  it('the meta section counts its main keys once they are checked (F09-9)', () => {
    api.core = makeCore({
      total: 2,
      sections: [
        {
          target: 'main_meta',
          keywords: [
            { ...used('m1', 'war and peace', true, true), target: 'main_meta' },
            { ...used('m2', 'war and peace book', false, true), target: 'main_meta' },
          ],
        },
      ],
    });
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    expect(screen.getByTestId('seo-usage-main_meta').textContent).toBe(
      'Main keys used: 1 of 2. Main keys not in text: 1'
    );
  });

  it('the Usage column: found / not found, exact N, main; usage null — «—» and no counter', () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    // Phrase, frequency, usage — третий и четвёртый столбцы после флажка.
    expect(cells('u1')[3]).toBe('found, exact 3, main');
    expect(cells('u2')[3]).toBe('not found, exact 0, main');
    expect(cells('u3')[3]).toBe('found, exact 2');
    expect(cells('m1')[3]).toBe('—');
    expect(screen.queryByTestId('seo-usage-main_meta')).toBeNull();
  });

  it('«Not used in text» leaves only rows checked against a text and not found there', () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />);
    fireEvent.click(screen.getByLabelText('Not used in text'));
    expect(screen.queryByTestId('seo-row-u1')).toBeNull();
    expect(screen.queryByTestId('seo-row-u3')).toBeNull();
    // Строка без проверенного текста (usage null) не «не использована».
    expect(screen.queryByTestId('seo-row-m1')).toBeNull();
    // «Main — meta» ждёт пересчёта отметок (F09-9 п.9): не «No keywords.».
    expect(screen.getByTestId('seo-section-main_meta').textContent).toContain(
      'No checked text yet.'
    );
    expect(screen.getByTestId('seo-section-main_meta').textContent).not.toContain('No keywords.');
    expect(screen.getByTestId('seo-section-excluded').textContent).toContain('No keywords.');
    expect(screen.getByTestId('seo-row-u2')).toBeTruthy();
    expect(screen.getByTestId('seo-row-u4')).toBeTruthy();
    // Счётчик — по всему разделу, а не по отфильтрованному списку.
    expect(screen.getByTestId('seo-usage-summary').textContent).toContain('Main keys used: 1 of 2');
  });

  it('the meta panel only for an admin with a place to put the proposal', () => {
    const onUse = vi.fn<(proposal: SeoMetaProposal) => void>();
    const { unmount } = render(
      <SeoTab versionId="v1" isEditor isAdmin={false} lang="en" onUseMetaProposal={onUse} />
    );
    expect(screen.queryByTestId('seo-meta')).toBeNull();
    unmount();
    render(<SeoTab versionId="v1" isEditor isAdmin lang="en" onUseMetaProposal={onUse} />, {
      wrapper: withClient,
    });
    expect(screen.getByTestId('seo-meta')).toBeTruthy();
  });

  // Вкладка без места для предложения (не страница версии): админ видит ядро и ход ядра, но не
  // панель меты — «Use in form» некуда положить; вкладка при этом не падает.
  it('an admin without a place for the proposal: no meta panel and no «Use in form», the core is shown', () => {
    render(<SeoTab versionId="v1" isEditor isAdmin lang="en" />, { wrapper: withClient });
    expect(screen.queryByTestId('seo-meta')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Use in form' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Generate meta from core' })).toBeNull();
    expect(screen.getByTestId('seo-section-main_meta')).toBeTruthy();
    expect(summaryText()).not.toBe('');
  });
});
