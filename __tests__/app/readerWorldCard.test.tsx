import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReaderWorldCard, stagesUpTo } from '@/app/[lang]/book/[slug]/read/ReaderWorldCard';
import { queryKeys } from '@/lib/queryClient';
import type { ReaderPageWorld } from '@/app/[lang]/book/[slug]/read/readerWorld';
import type {
  BookWorldArcStage,
  BookWorldEntity,
  BookWorldEntityResponse,
} from '@/types/api-schema';

const getReaderWorldEntity =
  vi.fn<(versionId: string, key: string) => Promise<BookWorldEntityResponse>>();
vi.mock('@/api/endpoints/public', () => ({
  getReaderWorldEntity: (versionId: string, key: string) => getReaderWorldEntity(versionId, key),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/ru/book/anna/read',
}));

const world: ReaderPageWorld = {
  versionId: 'v1',
  labels: { short: 'Коротко', arc: 'Путь героя' },
  entities: [
    {
      key: 'anna',
      name: 'Анна',
      type: 'character',
      hasCore: true,
      forms: ['Анна'],
      short: 'Героиня романа.',
      href: '/ru/book/anna-karenina/wiki/anna',
    },
  ],
};
const stage = (chapter: number): BookWorldArcStage => ({
  chapter,
  title: `Этап ${chapter}`,
  text: `Текст ${chapter}`,
});

/** Ответ сущности в форме контракта: только поля, которые карточка читает, заданы осмысленно. */
const response = (stages: BookWorldArcStage[]): BookWorldEntityResponse => {
  const entity: Partial<BookWorldEntity> = {
    key: 'anna',
    type: 'character',
    name: 'Анна',
    arc: { from: '', to: '', stages },
  };
  return {
    language: 'ru',
    chapterNumbers: [1, 2, 3, 4, 5],
    alternates: [],
    image: null,
    entity: entity as BookWorldEntity,
  };
};

const renderCard = (client: QueryClient, onClose = vi.fn()) =>
  render(
    <QueryClientProvider client={client}>
      <ReaderWorldCard world={world} entityKey="anna" chapterNumber={3} onClose={onClose} />
    </QueryClientProvider>
  );

/** Карточка «Что известно к главе N» (`F08-14`, `product.md` §12а, решение арбитра Р3). */
describe('ReaderWorldCard', () => {
  beforeEach(() => {
    getReaderWorldEntity.mockResolvedValue(response([stage(2), stage(3), stage(5)]));
  });
  afterEach(() => {
    getReaderWorldEntity.mockReset();
  });

  it('stagesUpTo keeps the stages up to the current chapter, inclusive', () => {
    expect(stagesUpTo([stage(2), stage(3), stage(5)], 3).map((s) => s.chapter)).toEqual([2, 3]);
    expect(stagesUpTo(null, 3)).toEqual([]);
  });

  it('shows «In brief», the stages up to chapter N only and the full page link; one request', async () => {
    const onClose = vi.fn();
    renderCard(new QueryClient(), onClose);
    const dialog = screen.getByRole('dialog', { name: 'Что известно к главе 3' });
    expect(dialog).toHaveTextContent('Героиня романа.');
    await waitFor(() => expect(dialog).toHaveTextContent('Этап 3'));
    expect(dialog).toHaveTextContent('Путь героя');
    expect(dialog).toHaveTextContent('Этап 2');
    expect(dialog).not.toHaveTextContent('Этап 5');
    expect(screen.getByRole('link', { name: 'Вся страница героя' })).toHaveAttribute(
      'href',
      '/ru/book/anna-karenina/wiki/anna'
    );
    expect(getReaderWorldEntity).toHaveBeenCalledTimes(1);
    expect(getReaderWorldEntity).toHaveBeenCalledWith('v1', 'anna');

    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('focus goes into the card when it opens', () => {
    renderCard(new QueryClient());
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
  });

  it('focus lands on the scrollable card body, and goes back to the name that opened it (T216)', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    try {
      opener.focus();
      const { unmount } = renderCard(new QueryClient());
      // Тело карточки - контейнер прокрутки: фокус на нём листает карточку стрелками и PageDown.
      const body = screen.getByRole('heading', { level: 3 }).parentElement as HTMLElement;
      expect(body).not.toBe(screen.getByRole('dialog'));
      expect(body).toHaveFocus();
      unmount();
      expect(opener).toHaveFocus();
    } finally {
      opener.remove();
    }
  });

  it('a failed request (451, network) keeps «In brief» and the link, no stages block', async () => {
    getReaderWorldEntity.mockRejectedValue(new Error('451'));
    const client = new QueryClient();
    renderCard(client);
    // Ждём именно исхода запроса - иначе «нет этапов» верно и до него.
    await waitFor(() =>
      expect(client.getQueryState(queryKeys.readerWorldEntity('v1', 'anna'))?.status).toBe('error')
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Героиня романа.');
    expect(dialog).not.toHaveTextContent('Путь героя');
    expect(screen.getByRole('link', { name: 'Вся страница героя' })).toBeInTheDocument();
    expect(getReaderWorldEntity).toHaveBeenCalledTimes(1);
  });
});
