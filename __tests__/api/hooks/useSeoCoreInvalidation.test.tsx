import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  invalidateBookWorld,
  useDeleteBookWorldEntity,
  useSaveBookWorld,
  useSaveBookWorldEntity,
} from '@/api/hooks/useBookWorld';
import { seoCoreQueryKeys } from '@/api/hooks/useSeoCore';
import {
  useAddSeoKeyword,
  useBulkUpdateSeoKeywords,
  useSeedSeoCore,
  useSeoCore,
  useUpdateSeoKeyword,
} from '@/api/hooks/useSeoCore';
import { ApiError } from '@/types/api';
import type { SaveBookWorldEntityRequest } from '@/types/api-schema';

/**
 * F09-2: правка ядра не оптимистична — после каждой правки ядро перечитывается, и после отказа
 * тоже (отказ может значить, что ядро ушло вперёд). Удаление сущности мира перечитывает ядро:
 * её запрос сервер отдаёт разделом `world`. Настоящие хуки, подменены только ручки.
 */

const endpoints = vi.hoisted(() => ({
  getSeoCore: vi.fn(),
  updateSeoKeyword: vi.fn(),
  addSeoKeyword: vi.fn(),
  bulkUpdateSeoKeywords: vi.fn(),
  seedSeoCore: vi.fn(),
  deleteBookWorldEntity: vi.fn(),
  saveBookWorld: vi.fn(),
  saveBookWorldEntity: vi.fn(),
}));

vi.mock('@/api/endpoints/admin/seoCore', () => ({
  getSeoCore: endpoints.getSeoCore,
  updateSeoKeyword: endpoints.updateSeoKeyword,
  addSeoKeyword: endpoints.addSeoKeyword,
  bulkUpdateSeoKeywords: endpoints.bulkUpdateSeoKeywords,
  seedSeoCore: endpoints.seedSeoCore,
  downloadSeoCoreCsv: vi.fn(),
}));

vi.mock('@/api/endpoints/admin/bookWorld', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  deleteBookWorldEntity: endpoints.deleteBookWorldEntity,
  saveBookWorld: endpoints.saveBookWorld,
  saveBookWorldEntity: endpoints.saveBookWorldEntity,
}));

const wrapper = ({ children }: { children: ReactNode }) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};

const useAll = () => ({
  core: useSeoCore('v1'),
  update: useUpdateSeoKeyword('v1'),
  add: useAddSeoKeyword('v1'),
  bulk: useBulkUpdateSeoKeywords('v1'),
  templates: useSeedSeoCore('v1'),
  deleteEntity: useDeleteBookWorldEntity(),
  saveWorld: useSaveBookWorld(),
  saveEntity: useSaveBookWorldEntity(),
});

type Hooks = ReturnType<typeof useAll>;

const mount = async () => {
  const view = renderHook(useAll, { wrapper });
  await waitFor(() => expect(view.result.current.core.isSuccess).toBe(true));
  expect(endpoints.getSeoCore).toHaveBeenCalledTimes(1);
  return view;
};

const cases: [string, (h: Hooks) => Promise<unknown>, () => void][] = [
  [
    'PATCH of one keyword',
    (h) => h.update.mutateAsync({ id: 'k1', data: { target: 'analysis' } }),
    () => expect(endpoints.updateSeoKeyword).toHaveBeenCalledWith('k1', { target: 'analysis' }),
  ],
  [
    'manual add',
    (h) => h.add.mutateAsync({ phrase: 'a', target: 'summary' }),
    () => expect(endpoints.addSeoKeyword).toHaveBeenCalledTimes(1),
  ],
  [
    'bulk move',
    (h) => h.bulk.mutateAsync({ ids: ['k1'], target: 'excluded' }),
    () => expect(endpoints.bulkUpdateSeoKeywords).toHaveBeenCalledTimes(1),
  ],
];

const seedCase: (typeof cases)[number] = [
  'template seed',
  (h) => h.templates.mutateAsync(),
  () => expect(endpoints.seedSeoCore).toHaveBeenCalledTimes(1),
];

describe('useSeoCore: re-read after every edit', () => {
  beforeEach(() => {
    for (const fn of Object.values(endpoints)) fn.mockReset();
    endpoints.getSeoCore.mockResolvedValue({ versionId: 'v1', sections: [] });
  });

  it.each(cases)('re-reads the core after a successful %s', async (_name, run, called) => {
    for (const fn of Object.values(endpoints)) {
      if (fn !== endpoints.getSeoCore) fn.mockResolvedValue({});
    }
    const { result } = await mount();
    await act(() => run(result.current));
    called();
    await waitFor(() => expect(endpoints.getSeoCore).toHaveBeenCalledTimes(2));
  });

  it.each([...cases, seedCase])(
    're-reads the core after a refused %s as well',
    async (_name, run) => {
      for (const fn of Object.values(endpoints)) {
        if (fn !== endpoints.getSeoCore) {
          fn.mockRejectedValue(new ApiError({ message: 'x', statusCode: 404 }));
        }
      }
      const { result } = await mount();
      await act(async () => {
        await run(result.current).catch(() => undefined);
      });
      await waitFor(() => expect(endpoints.getSeoCore).toHaveBeenCalledTimes(2));
    }
  );

  it('takes the core answered by a template seed into the cache without a second read', async () => {
    const seeded = { versionId: 'v1', total: 7, sections: [] };
    endpoints.seedSeoCore.mockResolvedValue(seeded);
    const { result } = await mount();
    await act(() => result.current.templates.mutateAsync());
    expect(endpoints.seedSeoCore).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.core.data).toEqual(seeded));
    expect(endpoints.getSeoCore).toHaveBeenCalledTimes(1);
  });

  it('keeps the seeded core when a read started before the seed answers after it', async () => {
    const seeded = { versionId: 'v1', total: 7, sections: [] };
    endpoints.seedSeoCore.mockResolvedValue(seeded);
    const { result } = await mount();
    let answerOld: (value: unknown) => void = () => undefined;
    endpoints.getSeoCore.mockReturnValueOnce(new Promise((resolve) => (answerOld = resolve)));
    act(() => {
      void result.current.core.refetch();
    });
    await waitFor(() => expect(endpoints.getSeoCore).toHaveBeenCalledTimes(2));
    await act(() => result.current.templates.mutateAsync());
    await act(async () => answerOld({ versionId: 'v1', total: 0, sections: [] }));
    expect(result.current.core.data).toEqual(seeded);
    expect(endpoints.seedSeoCore).toHaveBeenCalledTimes(1);
  });

  it('re-reads the core after a world entity is deleted', async () => {
    endpoints.deleteBookWorldEntity.mockResolvedValue(undefined);
    const { result } = await mount();
    await act(() => result.current.deleteEntity.mutateAsync({ versionId: 'v1', key: 'pierre' }));
    await waitFor(() => expect(endpoints.getSeoCore).toHaveBeenCalledTimes(2));
  });

  it('re-reads the core after a world import', async () => {
    endpoints.saveBookWorld.mockResolvedValue({ world: null, entities: [] });
    const { result } = await mount();
    await act(() =>
      result.current.saveWorld.mutateAsync({
        versionId: 'v1',
        data: { language: 'en', entities: [] },
      })
    );
    await waitFor(() => expect(endpoints.getSeoCore).toHaveBeenCalledTimes(2));
  });

  it.each([true, false])(
    're-reads the core after an entity save (recount queued: %s)',
    async (recountQueued) => {
      endpoints.saveBookWorldEntity.mockResolvedValue({ entity: null, recountQueued });
      const { result } = await mount();
      await act(() =>
        result.current.saveEntity.mutateAsync({
          versionId: 'v1',
          key: 'pierre',
          data: {} as SaveBookWorldEntityRequest,
        })
      );
      await waitFor(() => expect(endpoints.getSeoCore).toHaveBeenCalledTimes(2));
    }
  );
});

describe('invalidateBookWorld: «Write World», import and chapter edits reach the SEO core', () => {
  it('marks the SEO core of the version stale, and only of that version', () => {
    const client = new QueryClient();
    client.setQueryData(seoCoreQueryKeys.core('v1'), { versionId: 'v1' });
    client.setQueryData(seoCoreQueryKeys.core('v2'), { versionId: 'v2' });
    invalidateBookWorld(client, 'v1');
    expect(client.getQueryState(seoCoreQueryKeys.core('v1'))?.isInvalidated).toBe(true);
    expect(client.getQueryState(seoCoreQueryKeys.core('v2'))?.isInvalidated).toBe(false);
  });
});
