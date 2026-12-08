/** `usePublicAudioChapters`: плеер получает полный список в форме `{ items }` (`LEGACY-504`). */

import React, { type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePublicAudioChapters } from '@/api/hooks/usePublicAudio';

const mocks = vi.hoisted(() => ({ getAll: vi.fn() }));

vi.mock('@/api/endpoints/public-audio', () => ({
  getAllPublicAudioChapters: mocks.getAll,
  recordView: vi.fn(),
  updateAudioProgress: vi.fn(),
}));

let client: QueryClient;

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

describe('usePublicAudioChapters', () => {
  beforeEach(() => {
    mocks.getAll.mockReset();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  it('отдаёт плееру весь список в поле items', async () => {
    const items = [{ id: 'a1', number: 1 }];
    mocks.getAll.mockResolvedValue(items);

    const { result } = renderHook(() => usePublicAudioChapters('ver-1'), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual({ items }));
    expect(mocks.getAll).toHaveBeenCalledWith('ver-1', expect.any(AbortSignal));
  });

  it('отказ обхода доходит ошибкой, а не пустым списком', async () => {
    const failure = new Error('обход неполон');
    mocks.getAll.mockRejectedValue(failure);

    const { result } = renderHook(() => usePublicAudioChapters('ver-1'), { wrapper });

    await waitFor(() => expect(result.current.error).toBe(failure));
    expect(result.current.data).toBeUndefined();
  });

  it('без версии запрос не уходит', () => {
    const { result } = renderHook(() => usePublicAudioChapters(''), { wrapper });

    expect(result.current.fetchStatus).toBe('idle');
    expect(mocks.getAll).not.toHaveBeenCalled();
  });
});
