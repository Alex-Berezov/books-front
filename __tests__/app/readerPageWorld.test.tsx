import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/types/api';

const mocks = vi.hoisted(() => ({
  getBookOverview: vi.fn(),
  getPublicBookWorld: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  permanentRedirect: vi.fn(),
  redirect: vi.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));
vi.mock('@/api/endpoints/public', async () => {
  const actual =
    await vi.importActual<typeof import('@/api/endpoints/public')>('@/api/endpoints/public');
  return {
    ...actual,
    getBookOverview: mocks.getBookOverview,
    getPublicBookWorld: mocks.getPublicBookWorld,
  };
});
vi.mock('@/lib/seo/retired-slug', () => ({ resolveRetiredSlug: vi.fn() }));

const book = (over: Record<string, unknown> = {}) => ({
  slug: 'anna',
  bookSlug: 'anna',
  versionIds: { text: 'text-ru' },
  versions: [
    { id: 'text-en', language: 'en', slug: 'anna-en', _count: { worldEntities: 2 } },
    { id: 'text-ru', language: 'ru', slug: 'anna-karenina', _count: { worldEntities: 2 } },
  ],
  ...over,
});
const hero = {
  key: 'anna',
  type: 'character',
  name: 'Анна',
  role: null,
  short: 'Героиня.',
  hasCore: true,
  isIndexable: true,
  mentionFirst: 1,
  updatedAt: '2026-11-29T00:00:00.000Z',
  forms: ['Анна'],
};

const run = () =>
  import('@/app/[lang]/book/[slug]/read/page').then((m) =>
    m.default({ params: Promise.resolve({ lang: 'ru', slug: 'anna' }) })
  );

/**
 * Страница читалки отдаёт мир книги языка страницы (`F08-14`): публичный список без токена, только
 * поля подчёркивания и карточки; отказ списка - читалка без мира, а не ошибка страницы. Мир -
 * только той версии, чей текст читалка показывает: иначе «к главе N» считалось бы по чужим главам.
 */
describe('reader page: the book world of the page language (F08-14)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getBookOverview.mockResolvedValue(book());
    mocks.getPublicBookWorld.mockResolvedValue({ entities: [hero] });
  });

  it('passes the world of the text version on screen to the reader, one list request', async () => {
    const el = await run();
    expect(mocks.getPublicBookWorld).toHaveBeenCalledTimes(1);
    expect(mocks.getPublicBookWorld).toHaveBeenCalledWith('text-ru');
    expect(el.props.world).toEqual({
      versionId: 'text-ru',
      labels: { short: 'Коротко', arc: 'Путь героя' },
      entities: [
        {
          key: 'anna',
          name: 'Анна',
          type: 'character',
          hasCore: true,
          forms: ['Анна'],
          short: 'Героиня.',
          href: '/ru/book/anna-karenina/wiki/anna',
        },
      ],
    });
  });

  it('the text on screen is another version (other language, audio first) - no world, no request', async () => {
    mocks.getBookOverview.mockResolvedValue(book({ versionIds: { text: 'text-en' } }));
    const el = await run();
    expect(el.props.world).toBeNull();
    expect(mocks.getPublicBookWorld).not.toHaveBeenCalled();
  });

  it('no version of the page language - no world, no request', async () => {
    mocks.getBookOverview.mockResolvedValue(
      book({ versions: [{ id: 'text-en', language: 'en', _count: { worldEntities: 2 } }] })
    );
    const el = await run();
    expect(el.props.world).toBeNull();
    expect(mocks.getPublicBookWorld).not.toHaveBeenCalled();
  });

  it('the version has no world (count 0) - no world, no request', async () => {
    mocks.getBookOverview.mockResolvedValue(
      book({
        versions: [
          { id: 'text-ru', language: 'ru', slug: 'anna-karenina', _count: { worldEntities: 0 } },
        ],
      })
    );
    const el = await run();
    expect(el.props.world).toBeNull();
    expect(mocks.getPublicBookWorld).not.toHaveBeenCalled();
  });

  it('a failed or closed world list leaves the reader without a world, the page renders', async () => {
    mocks.getPublicBookWorld.mockRejectedValue(
      new ApiError({ message: 'Unavailable', statusCode: 451 })
    );
    const el = await run();
    expect(el.props.world).toBeNull();
    expect(el.props.params).toEqual({ lang: 'ru', slug: 'anna' });
  });
});
