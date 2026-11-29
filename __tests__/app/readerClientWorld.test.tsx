import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ReaderClient from '@/app/[lang]/book/[slug]/read/ReaderClient';
import type { ReaderPageWorld } from '@/app/[lang]/book/[slug]/read/readerWorld';

vi.mock('next/navigation', () => ({
  usePathname: () => '/ru/book/anna/read',
  useRouter: () => ({ back: vi.fn(), replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: null }),
}));
vi.mock('@/api/hooks/usePublic', () => ({
  useReaderBootstrap: () => ({
    data: {
      versionId: 'text-v',
      slug: 'anna',
      title: 'Анна Каренина',
      chapters: [{ id: 'c1', number: 7, title: 'Глава 7', content: '<p>Анна вошла.</p>' }],
    },
    isLoading: false,
    error: null,
  }),
  useReaderWorldEntity: () => ({ data: undefined }),
}));
vi.mock('@/api/hooks/useProgress', () => ({
  useUpdateTextProgress: () => ({ mutate: vi.fn() }),
}));

const world: ReaderPageWorld = {
  versionId: 'text-v',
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

/**
 * Склейка мира книги в читалке (`F08-14`): мир со страницы доезжает через `ReaderClient` до вида -
 * имя подчёркнуто, нажатие открывает карточку главы на экране со ссылкой на страницу героя.
 */
describe('ReaderClient: the book world reaches the reader view (F08-14)', () => {
  beforeEach(() => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('underlines the name and opens the card of the chapter on screen', async () => {
    const { container } = render(
      <ReaderClient params={{ lang: 'ru', slug: 'anna' }} hasTextVersion world={world} />
    );
    await waitFor(() => expect(container.querySelectorAll('[data-world-key]')).toHaveLength(1));
    fireEvent.click(container.querySelector('[data-world-key]') as HTMLElement);
    const dialog = screen.getByRole('dialog', { name: 'Что известно к главе 7' });
    expect(dialog).toHaveTextContent('Героиня романа.');
    expect(screen.getByRole('link', { name: 'Вся страница героя' })).toHaveAttribute(
      'href',
      '/ru/book/anna-karenina/wiki/anna'
    );
  });

  it('the world of another version (overview cache behind the fresh text) is not used', async () => {
    const { container } = render(
      <ReaderClient
        params={{ lang: 'ru', slug: 'anna' }}
        hasTextVersion
        world={{ ...world, versionId: 'old-text-v' }}
      />
    );
    expect(await screen.findByText('Анна вошла.')).toBeInTheDocument();
    // Ленивый модуль подчёркиваний за это время отработал бы (контроль - первый тест файла).
    await act(async () => {
      await import('@/components/common/ReaderView/readerWorldMarks');
    });
    expect(container.querySelectorAll('[data-world-key]')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Настройки чтения' }));
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('without a world the reader has no marks', async () => {
    const { container } = render(
      <ReaderClient params={{ lang: 'ru', slug: 'anna' }} hasTextVersion world={null} />
    );
    expect(await screen.findByText('Анна вошла.')).toBeInTheDocument();
    expect(container.querySelectorAll('[data-world-key]')).toHaveLength(0);
  });
});
