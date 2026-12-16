import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render as rtlRender, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthorForm } from '@/components/admin/authors/AuthorForm/AuthorForm';
import { SLUG_MAX_LENGTH } from '@/lib/utils/slug';
import type { Author } from '@/types/api-schema';

const mocks = vi.hoisted(() => ({ checkSlug: vi.fn(), update: vi.fn(), enqueue: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/admin/en/authors/a1/edit',
}));

vi.mock('@/api/hooks/useAuthors', () => ({
  useCreateAuthor: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateAuthor: () => ({ mutateAsync: mocks.update, isPending: false }),
  useAuthorPromptInputs: () => ({ refetch: vi.fn(), isFetching: false }),
}));

vi.mock('notistack', async (importOriginal) => {
  const actual = await importOriginal<typeof import('notistack')>();
  return {
    ...actual,
    useSnackbar: () => ({ enqueueSnackbar: mocks.enqueue, closeSnackbar: vi.fn() }),
  };
});

vi.mock('@/api/endpoints/slug-validation', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    checkBookSlugUniqueness: mocks.checkSlug,
    checkPageSlugUniqueness: mocks.checkSlug,
    checkBookVersionSlugUniqueness: mocks.checkSlug,
    checkCategorySlugUniqueness: mocks.checkSlug,
    checkTagSlugUniqueness: mocks.checkSlug,
  };
});

vi.mock('@/components/admin/common/AdminRichTextEditor', () => ({
  AdminRichTextEditor: () => null,
}));

const authorWithSlug = (slug: string) =>
  ({
    id: 'a1',
    translations: [{ language: 'en', name: 'Oscar Wilde', slug }],
  }) as unknown as Author;

// Поле слага живёт на вкладке языка: без перехода на неё `SlugInput` не смонтирован и не проверяет ничего.
const renderOnEnTab = (ui: ReactElement) => {
  rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
  fireEvent.click(screen.getByRole('button', { name: /^EnglishEN/ }));
};

// Пауза проверки слага в поле - 500 мс; таймеры фейковые, прокручиваем заведомо дольше.
const afterSlugCheckDelay = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(700);
  });

/**
 * `LEGACY-437`, `T220`. Слаг автора длиннее предела, сохранённый до предела, сервер принимает неизменным,
 * а `check-slug` отвечает на него 400 - форма правки не должна слать его на проверку и показывать
 * «не удалось проверить» на нетронутом поле: `SlugInput` получает сохранённый слаг (`keptSlug`).
 */
describe('AuthorForm: сохранённый слаг длиннее предела (LEGACY-437, T220)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.clearAllMocks();
    mocks.checkSlug.mockResolvedValue({ isUnique: true });
    mocks.update.mockResolvedValue({});
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('нетронутый длинный слаг на проверку не уходит', async () => {
    renderOnEnTab(
      <AuthorForm lang="en" author={authorWithSlug('a'.repeat(SLUG_MAX_LENGTH + 1))} />
    );
    await afterSlugCheckDelay();

    expect(mocks.checkSlug).not.toHaveBeenCalled();
  });

  it('слаг на пределе проверяется как обычно', async () => {
    renderOnEnTab(<AuthorForm lang="en" author={authorWithSlug('a'.repeat(SLUG_MAX_LENGTH))} />);
    await afterSlugCheckDelay();

    expect(mocks.checkSlug).toHaveBeenCalled();
  });

  it('сохраняет автора с нетронутым слагом длиннее предела', async () => {
    renderOnEnTab(
      <AuthorForm lang="en" author={authorWithSlug('a'.repeat(SLUG_MAX_LENGTH + 1))} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
    expect(mocks.enqueue).not.toHaveBeenCalledWith(
      expect.stringContaining('Slug is too long'),
      expect.anything()
    );
  });
});
