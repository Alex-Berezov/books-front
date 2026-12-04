'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  useAddSeoKeyword,
  useBulkUpdateSeoKeywords,
  useDownloadSeoCoreCsv,
  useSeoCore,
  useUpdateSeoKeyword,
} from '@/api/hooks';
import { isServerFailure } from '@/lib/admin/request-errors';
import type { SeoFilters } from './seoCore.utils';
import type { SeoRowAction } from './SeoTab.types';
import type { SeoKeyword, SeoPlacementRequest } from '@/types/api-schema';
import {
  filterSections,
  sectionEmptyText,
  sectionUsage,
  SEO_LIMITS,
  SEO_NO_FILTERS,
  seoErrorText,
  visibleIds,
} from './seoCore.utils';

/** State and actions of the «SEO» tab: one action at a time, the core is re-read after each. */
export const useSeoTab = (versionId: string) => {
  const core = useSeoCore(versionId);
  const add = useAddSeoKeyword(versionId);
  const update = useUpdateSeoKeyword(versionId);
  const bulk = useBulkUpdateSeoKeywords(versionId);
  const download = useDownloadSeoCoreCsv(versionId);

  const [filters, setFilters] = useState<SeoFilters>(SEO_NO_FILTERS);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [actionError, setActionError] = useState<string | null>(null);
  /** One row form open on the tab: opening another closes the first. */
  const [rowAction, setRowAction] = useState<SeoRowAction | null>(null);

  const busy = add.isPending || update.isPending || bulk.isPending || download.isPending;

  const data = core.data;
  const sections = useMemo(
    () => (data ? filterSections(data.sections, filters) : []),
    [data, filters]
  );

  // Счётчики главных — по всему разделу ядра, а не по отфильтрованному списку.
  const usage = useMemo(
    () => new Map((data?.sections ?? []).map((s) => [s.target, sectionUsage(s)] as const)),
    [data]
  );
  // Пустой список раздела под фильтром «Not used in text» — тоже по всему разделу.
  const emptyText = useMemo(
    () =>
      new Map(
        (data?.sections ?? []).map(
          (s) => [s.target, sectionEmptyText(s, { unused: filters.unused })] as const
        )
      ),
    [data, filters.unused]
  );

  // A selection keeps only the rows on screen: a re-read drops gone rows, a filter drops hidden
  // ones — a bulk action never touches what the editor does not see.
  useEffect(() => {
    if (!data) return;
    const shown = visibleIds(sections);
    setSelected((prev) => {
      const next = new Set([...prev].filter((id) => shown.has(id)));
      return next.size === prev.size ? prev : next;
    });
    // Строка ушла с экрана (перенос, перечитывание, фильтр): её открытая форма закрывается,
    // а не всплывает со старым выбором, когда строка вернётся.
    setRowAction((prev) => (prev && !shown.has(prev.id) ? null : prev));
  }, [data, sections]);

  const run = useCallback(async (action: () => Promise<unknown>): Promise<boolean> => {
    setActionError(null);
    try {
      await action();
      return true;
    } catch (error) {
      // 5xx уже показал глобальный тост (`providers/AppProviders.tsx`), второй не нужен.
      if (!isServerFailure(error)) setActionError(seoErrorText(error));
      return false;
    }
  }, []);

  const updateKeyword = update.mutateAsync;
  /** A moved row leaves the selection: a later bulk action must not move it back. */
  const moveOne = useCallback(
    async (id: string, data: SeoPlacementRequest) => {
      const ok = await run(() => updateKeyword({ id, data }));
      if (ok) {
        setSelected((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
      return ok;
    },
    [run, updateKeyword]
  );

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleMany = useCallback((keywords: readonly SeoKeyword[], on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const k of keywords) {
        if (on) next.add(k.id);
        else next.delete(k.id);
      }
      return next;
    });
  }, []);

  return {
    core,
    sections,
    usage,
    emptyText,
    filters,
    setFilters,
    selected,
    toggle,
    toggleMany,
    busy,
    actionError,
    rowAction,
    setRowAction,
    retryLoad: () => void core.refetch(),
    exportCsv: () => run(() => download.mutateAsync()),
    addKeyword: (phrase: string, data: SeoPlacementRequest) =>
      run(() => add.mutateAsync({ phrase, ...data })),
    moveOne,
    /** Over `SEO_LIMITS.bulkIds` the server refuses the whole request: the bar blocks it first. */
    tooManySelected: selected.size > SEO_LIMITS.bulkIds,
    /** Success drops the rows sent; rows ticked while the request ran stay selected. */
    moveSelected: async (data: SeoPlacementRequest) => {
      if (selected.size > SEO_LIMITS.bulkIds) return false;
      const ids = [...selected];
      const ok = await run(() => bulk.mutateAsync({ ...data, ids }));
      if (ok) {
        const sent = new Set(ids);
        setSelected((prev) => new Set([...prev].filter((id) => !sent.has(id))));
      }
      return ok;
    },
  };
};
