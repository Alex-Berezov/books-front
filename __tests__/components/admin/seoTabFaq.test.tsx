import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SeoTab } from '@/components/admin/books/SeoTab';
import { ApiError } from '@/types/api';
import type { BookFaqItem } from '@/types/api-schema';

/**
 * F09-7, ревью F09-7b круг 2: вкладка «SEO» с отказом ядра и раздел «Main — FAQ» на настоящих хуках.
 * Каждая правка пары перечитывает ядро; без данных ядра это перечитывание не должно размонтировать
 * раздел FAQ — иначе пропадают отказ правки, открытые формы и ответ запроса в пути.
 */

type FaqApi = typeof import('@/api/endpoints/admin/bookFaq');
type SeoCoreApi = typeof import('@/api/endpoints/admin/seoCore');

// Моки с типами настоящих вызовов: ответ не той формы ловит tsc.
const endpoints = vi.hoisted(() => ({
  core: vi.fn<SeoCoreApi['getSeoCore']>(),
  list: vi.fn<FaqApi['getBookFaq']>(),
  create: vi.fn<FaqApi['createBookFaqItem']>(),
}));

vi.mock('@/api/endpoints/admin/seoCore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSeoCore: endpoints.core,
}));

vi.mock('@/api/endpoints/admin/bookFaq', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getBookFaq: endpoints.list,
  createBookFaqItem: endpoints.create,
}));

const AT = '2026-12-06T10:00:00.000Z';

const item = (id: string): BookFaqItem => ({
  id,
  position: 0,
  question: `Question ${id}?`,
  answer: `Answer ${id}.`,
  isSpoiler: false,
  status: 'read',
  origin: 'editor',
  keywordIds: [],
  createdAt: AT,
  updatedAt: AT,
});

describe('SeoTab with a failed core: the FAQ section', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    vi.clearAllMocks();
    client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    endpoints.core.mockRejectedValue(new Error('core down'));
    endpoints.list.mockResolvedValue([item('a')]);
    endpoints.create.mockRejectedValue(new ApiError({ message: 'full', statusCode: 409 }));
  });

  it('keeps the refusal of an add after the core is read again', async () => {
    render(<SeoTab versionId="v1" isEditor isAdmin={false} lang="en" />, { wrapper });
    await screen.findByText(/Could not load the SEO core: core down/);
    await screen.findByTestId('seo-faq-list');
    const form = screen.getByRole('form', { name: 'Add an FAQ item' });
    expect(within(form).getByText('Keywords load with the SEO core.')).toBeTruthy();
    fireEvent.change(within(form).getByLabelText('Question'), { target: { value: 'New?' } });
    fireEvent.change(within(form).getByLabelText('Answer (plain text, 1–4 sentences)'), {
      target: { value: 'Yes.' },
    });
    // Перечитывание ядра держим в пути: так его видит редактор на живой сети.
    let failCore: (error: Error) => void = () => undefined;
    endpoints.core.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          failCore = reject;
        })
    );
    const coreReads = endpoints.core.mock.calls.length;
    fireEvent.click(within(form).getByRole('button', { name: 'Add item' }));

    // Отказ добавления перечитывает ядро (и список); пока ядро в пути, раздел FAQ на месте.
    await waitFor(() => expect(endpoints.core.mock.calls.length).toBeGreaterThan(coreReads));
    await waitFor(() => expect(screen.queryByText(/Could not load the SEO core/)).toBeNull());
    expect(screen.getByRole('form', { name: 'Add an FAQ item' })).toBe(form);
    failCore(new Error('core down'));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(
      await screen.findByText('The version already has 12 FAQ items: delete one first.')
    ).toBeTruthy();
    expect(screen.getByText(/Could not load the SEO core: core down/)).toBeTruthy();
    expect(endpoints.create).toHaveBeenCalledTimes(1);
  });
});
