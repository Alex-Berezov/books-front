import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import * as useAuthHooks from '@/api/hooks/useAuth';
import ProfilePage from '@/app/[lang]/profile/page';
import { toast } from '@/lib/utils/toast';
import { ApiError } from '@/types/api';

/**
 * Ответ `GET /users/me/activities` — единая обёртка `{items, pagination}`
 * (`LEGACY-177`, 13.09.2026). `hasNext` лежит **внутри** `pagination`, а не рядом
 * с `items`, как было до (`LEGACY-218`). Хелпер собирает страницу мока, чтобы
 * каждый вызов `useUserActivities` в тестах не повторял форму руками.
 */
const activitiesPage = (items: unknown[] = [], hasNext = false, page = 1) => ({
  items,
  pagination: {
    page,
    limit: 10,
    total: items.length,
    totalPages: Math.ceil(items.length / 10),
    hasNext,
  },
});

/**
 * `useUserActivities` — `useInfiniteQuery`, поэтому компонент читает
 * `data.pages`, а не одну страницу. Хелпер собирает результат хука из списка
 * страниц; `overrides` задают состояние загрузки, отказа и наличия следующей.
 */
const activitiesQuery = (
  pages: ReturnType<typeof activitiesPage>[],
  overrides: Record<string, unknown> = {}
) =>
  ({
    data: { pages, pageParams: pages.map((p) => p.pagination.page) },
    isLoading: false,
    isFetchingNextPage: false,
    hasNextPage: pages.length > 0 ? pages[pages.length - 1].pagination.hasNext : false,
    fetchNextPage: vi.fn(),
    isError: false,
    refetch: vi.fn(),
    ...overrides,
  }) as unknown as ReturnType<typeof useAuthHooks.useUserActivities>;

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useRouter: vi.fn(() => ({
    push: vi.fn(),
    refresh: vi.fn(),
  })),
  useParams: vi.fn(() => ({
    lang: 'en',
  })),
  usePathname: vi.fn(() => '/en/profile'),
}));

// Mock next-auth/react
vi.mock('next-auth/react', () => ({
  useSession: vi.fn(),
}));

// Mock toast utility
vi.mock('@/lib/utils/toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock hooks
vi.mock('@/api/hooks/useAuth', () => ({
  useMe: vi.fn(),
  useUpdateProfile: vi.fn(),
  useUserActivities: vi.fn(),
  useUploadAvatar: vi.fn(),
}));

// Mock useTranslation
vi.mock('@/lib/i18n/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, string | number>) => {
      const translations: Record<string, string> = {
        'profile.cabinet': 'Personal Profile',
        'profile.email': 'Email address',
        'profile.name': 'Full Name',
        'profile.nickname': 'Unique Nickname',
        'profile.nicknameHint': 'Only letters, numbers and underscores are allowed',
        'profile.save': 'Save Changes',
        'profile.saving': 'Saving...',
        'profile.uploading': 'Uploading...',
        'profile.uploadError': 'Failed to upload avatar',
        'profile.avatarUploaded': 'Avatar uploaded',
        'profile.updateSuccess': 'Profile updated successfully!',
        'profile.updateError': 'Failed to update profile',
        'profile.nicknameTaken': 'This nickname is already taken',
        'profile.checkFields': 'Check the name and nickname and try again',
        'profile.myActivities': 'My Activities',
        'profile.activitiesDesc': 'History of your reviews and comments on books',
        'profile.repliedTo': 'Replied to',
        'profile.replies': 'Replies',
        'profile.hiddenByModerator':
          'Hidden by a moderator: this comment and its replies are not visible to other readers.',
        'profile.replyHiddenByModerator':
          'Hidden by a moderator: this reply is not visible to other readers.',
        'profile.noActivities': 'You have not left any reviews or comments yet.',
        'profile.exploreCatalog': 'Explore Catalog',
        'profile.invalidNickname': 'Nickname must contain only letters, numbers and underscores.',
        'profile.nicknameLength': 'Nickname must be {min} to {max} characters long.',
        'profile.nicknameCannotBeCleared':
          'Nickname cannot be removed once set. Enter a new one instead.',
        'profile.nameCannotBeCleared': 'Name cannot be removed once set. Enter a new one instead.',
        'profile.unauthTitle': 'Personal Profile',
        'profile.unauthText':
          'Sign in to manage your profile, customize your unique nickname, and view your reviews.',
        'profile.signIn': 'Sign In',
        'profile.loadMore': 'Show More',
        'common.retry': 'Try again',
        'common.serverError': 'Server error. Please try again later.',
      };
      const text = translations[key] || key;
      return Object.entries(params ?? {}).reduce(
        (acc, [name, value]) => acc.replace(`{${name}}`, String(value)),
        text
      );
    },
    lang: 'en',
    dict: {},
  }),
}));

describe('ProfilePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders loading skeleton when loading session or user data', () => {
    vi.mocked(useSession).mockReturnValue({
      data: null,
      status: 'loading',
    } as unknown as ReturnType<typeof useSession>);
    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: null,
      isLoading: true,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(
      activitiesQuery([activitiesPage()], { isLoading: true })
    );

    const { container } = render(<ProfilePage />);
    // Verify that the skeleton is rendered
    expect(container.querySelector('[data-skeleton]')).toBeInTheDocument();
  });

  it('renders redirect screen for unauthenticated users', () => {
    vi.mocked(useSession).mockReturnValue({
      data: null,
      status: 'unauthenticated',
    } as unknown as ReturnType<typeof useSession>);
    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: null,
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(activitiesQuery([activitiesPage()]));

    render(<ProfilePage />);
    expect(screen.getByText(/Personal Profile/i)).toBeInTheDocument();
    expect(screen.getByText(/Sign in to manage your profile/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
  });

  it('renders form and activities for authenticated users', () => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { email: 'john@example.com' } },
      status: 'authenticated',
    } as unknown as ReturnType<typeof useSession>);

    const mockUser = {
      email: 'john@example.com',
      name: 'John Doe',
      nickname: 'john_doe',
      avatarUrl: 'https://avatar.png',
      roles: ['USER'],
    };

    const mockActivities = [
      {
        id: 'act-1',
        text: 'This is my review of the book',
        createdAt: '2026-06-12T00:00:00.000Z',
        bookVersion: {
          id: 'v-1',
          slug: 'test-book',
          title: 'Test Book',
          author: 'Test Author',
          coverImageUrl: 'https://cover.png',
        },
        replies: [],
      },
    ];

    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: mockUser,
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(
      activitiesQuery([activitiesPage(mockActivities)])
    );
    vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);
    vi.mocked(useAuthHooks.useUploadAvatar).mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUploadAvatar>);

    render(<ProfilePage />);

    // Check cabinet heading
    expect(screen.getByRole('heading', { name: /Personal Profile/i })).toBeInTheDocument();

    // Check fields
    expect(screen.getByLabelText(/Email address/i)).toHaveValue('john@example.com');
    expect(screen.getByLabelText(/Full Name/i)).toHaveValue('John Doe');
    expect(screen.getByLabelText(/Unique Nickname/i)).toHaveValue('john_doe');

    // Check activity list
    expect(screen.getByText(/My Activities/i)).toBeInTheDocument();
    expect(screen.getByText('Test Book')).toBeInTheDocument();
    expect(screen.getByText('This is my review of the book')).toBeInTheDocument();
  });

  // LEGACY-380: у `GET /users/me` поля `displayName` нет, имя в форму берётся только из `name`.
  it('fills Full Name from name only and ignores a stray displayName', () => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { email: 'john@example.com' } },
      status: 'authenticated',
    } as unknown as ReturnType<typeof useSession>);
    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: {
        email: 'john@example.com',
        name: null,
        displayName: 'Ghost Name',
        nickname: 'john_doe',
        avatarUrl: null,
        roles: ['USER'],
      },
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(
      activitiesQuery([activitiesPage([])])
    );
    vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);
    vi.mocked(useAuthHooks.useUploadAvatar).mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUploadAvatar>);

    render(<ProfilePage />);

    expect(screen.getByLabelText(/Full Name/i)).toHaveValue('');
  });

  // Посадка LEGACY-218 на стороне фронта: страница режется бэкендом, а «Load more»
  // обязан ДОПОЛНЯТЬ список, а не подменять его — иначе первая страница пропадает
  // из виду в момент клика.
  it('«Load more» подгружает вторую страницу активности и не теряет первую (LEGACY-218)', async () => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { email: 'john@example.com' } },
      status: 'authenticated',
    } as unknown as ReturnType<typeof useSession>);
    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: {
        email: 'john@example.com',
        name: 'John Doe',
        nickname: 'john_doe',
        avatarUrl: '',
        roles: ['USER'],
      },
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);
    vi.mocked(useAuthHooks.useUploadAvatar).mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUploadAvatar>);

    const pageOneItem = {
      id: 'act-1',
      text: 'First page activity',
      createdAt: '2026-06-12T00:00:00.000Z',
      bookVersion: null,
      replies: [],
    };
    const pageTwoItem = {
      id: 'act-2',
      text: 'Second page activity',
      createdAt: '2026-06-11T00:00:00.000Z',
      bookVersion: null,
      replies: [],
    };
    // Накопление ведёт сам `useInfiniteQuery`: клик зовёт `fetchNextPage`,
    // после чего в `data.pages` лежат обе страницы. Мок повторяет это —
    // сначала одна страница, после клика две, — а не подменяет одну другой.
    const fetchNextPage = vi.fn();
    const onePage = activitiesQuery([activitiesPage([pageOneItem], true)], { fetchNextPage });
    const twoPages = activitiesQuery(
      [activitiesPage([pageOneItem], true), activitiesPage([pageTwoItem], false, 2)],
      { fetchNextPage }
    );
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(onePage);

    const { rerender } = render(<ProfilePage />);

    expect(screen.getByText('First page activity')).toBeInTheDocument();
    expect(screen.queryByText('Second page activity')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Show More/i }));
    // Кнопка обязана звать дозагрузку, а не крутить счётчик страницы сама:
    // накопление и разбор `hasNext` живут в хуке.
    expect(fetchNextPage).toHaveBeenCalledTimes(1);

    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(twoPages);
    rerender(<ProfilePage />);

    await waitFor(() => {
      expect(screen.getByText('Second page activity')).toBeInTheDocument();
    });
    // Первая страница остаётся видна — «Load more» дополняет список.
    expect(screen.getByText('First page activity')).toBeInTheDocument();
  });

  // Отказ дозагрузки не выдаётся за конец списка: уже показанное остаётся,
  // а кнопка переключается на повтор. Без этого кейса ветка `isError`
  // недостижима ни одним тестом, а читатель видит «активности больше нет».
  it('отказ дозагрузки показывает повтор, а не конец списка (LEGACY-218)', () => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { email: 'john@example.com' } },
      status: 'authenticated',
    } as unknown as ReturnType<typeof useSession>);
    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: {
        email: 'john@example.com',
        name: 'John Doe',
        nickname: 'john_doe',
        avatarUrl: '',
        roles: ['USER'],
      },
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);
    vi.mocked(useAuthHooks.useUploadAvatar).mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUploadAvatar>);

    const loadedItem = {
      id: 'act-1',
      text: 'First page activity',
      createdAt: '2026-06-12T00:00:00.000Z',
      bookVersion: null,
      replies: [],
    };
    const refetch = vi.fn();
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(
      activitiesQuery([activitiesPage([loadedItem], true)], { isError: true, refetch })
    );

    render(<ProfilePage />);

    // Уже загруженное с экрана не исчезает.
    expect(screen.getByText('First page activity')).toBeInTheDocument();
    const retry = screen.getByRole('button', { name: /Try again/i });
    fireEvent.click(retry);
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  // Вторая половина того же поведения: пока страница летит, кнопка заблокирована.
  // Без этого кейса снятие `disabled` не покраснило бы ни один тест, и повторные
  // клики множили бы запросы за одну подгрузку.
  it('кнопка подгрузки заблокирована, пока идёт запрос (LEGACY-218)', () => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { email: 'john@example.com' } },
      status: 'authenticated',
    } as unknown as ReturnType<typeof useSession>);
    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: {
        email: 'john@example.com',
        name: 'John Doe',
        nickname: 'john_doe',
        avatarUrl: '',
        roles: ['USER'],
      },
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);
    vi.mocked(useAuthHooks.useUploadAvatar).mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUploadAvatar>);
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(
      activitiesQuery(
        [
          activitiesPage(
            [
              {
                id: 'act-1',
                text: 'Fetching page activity',
                createdAt: '2026-06-12T00:00:00.000Z',
                bookVersion: null,
                replies: [],
              },
            ],
            true
          ),
        ],
        { isFetchingNextPage: true }
      )
    );

    render(<ProfilePage />);

    // Список уже показан — спиннер на всю секцию при дозагрузке не поднимается.
    expect(screen.getByText('Fetching page activity')).toBeInTheDocument();
    const loadMore = screen.getByRole('button', { name: /Show More|Loading/i });
    expect(loadMore).toBeDisabled();
  });

  // Посадка LEGACY-212 на стороне фронта. Метка обязательна: без неё запись
  // с обнулёнными сервером `replies` выглядит как обычная, и автор не узнаёт,
  // что его комментарий скрыт модератором, — то есть модерация становится
  // неотличима от пропажи данных.
  it('помечает собственную запись, скрытую модератором (LEGACY-212)', () => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { email: 'john@example.com' } },
      status: 'authenticated',
    } as unknown as ReturnType<typeof useSession>);

    const mockActivities = [
      {
        id: 'act-hidden',
        text: 'My hidden comment',
        isHidden: true,
        createdAt: '2026-06-12T00:00:00.000Z',
        parentId: null,
        parent: null,
        bookVersion: null,
        replies: [],
      },
      {
        id: 'act-visible',
        text: 'My visible comment',
        isHidden: false,
        createdAt: '2026-06-12T00:00:00.000Z',
        parentId: null,
        parent: null,
        bookVersion: null,
        replies: [],
      },
    ];

    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: {
        email: 'john@example.com',
        name: 'John Doe',
        nickname: 'john_doe',
        avatarUrl: '',
        roles: ['USER'],
      },
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(
      activitiesQuery([activitiesPage(mockActivities)])
    );
    vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);
    vi.mocked(useAuthHooks.useUploadAvatar).mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUploadAvatar>);

    render(<ProfilePage />);

    // Оба текста на месте: скрытая запись со страницы автора не исчезает.
    expect(screen.getByText('My hidden comment')).toBeInTheDocument();
    expect(screen.getByText('My visible comment')).toBeInTheDocument();

    // 🔴 Ровно одна метка на две записи: метка на каждой означала бы, что
    // компонент не читает флаг вовсе.
    expect(screen.getAllByText(/Hidden by a moderator/i)).toHaveLength(1);
  });

  // Посадка LEGACY-366: свой ответ, скрытый под своим же скрытым корнем, приходит
  // в ветке с признаком — метка стоит у него, а не у соседнего видимого ответа.
  it('помечает собственный скрытый ответ в ветке (LEGACY-366)', () => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { email: 'john@example.com' } },
      status: 'authenticated',
    } as unknown as ReturnType<typeof useSession>);

    const user = { id: 'u1', nickname: 'john_doe' };
    const mockActivities = [
      {
        id: 'act-hidden',
        text: 'My hidden root',
        isHidden: true,
        createdAt: '2026-06-12T00:00:00.000Z',
        parentId: null,
        parent: null,
        bookVersion: null,
        replies: [
          {
            id: 'r-hidden',
            text: 'My hidden reply',
            isHidden: true,
            createdAt: '2026-06-12T00:00:00.000Z',
            user,
          },
          {
            id: 'r-visible',
            text: 'My visible reply',
            isHidden: false,
            createdAt: '2026-06-12T00:00:00.000Z',
            user,
          },
        ],
      },
    ];

    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: {
        email: 'john@example.com',
        name: 'John Doe',
        nickname: 'john_doe',
        avatarUrl: '',
        roles: ['USER'],
      },
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(
      activitiesQuery([activitiesPage(mockActivities)])
    );
    vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);
    vi.mocked(useAuthHooks.useUploadAvatar).mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUploadAvatar>);

    render(<ProfilePage />);

    const labels = screen.getAllByText(
      'Hidden by a moderator: this reply is not visible to other readers.'
    );
    expect(labels).toHaveLength(1);
    const hiddenReply = screen.getByText('My hidden reply').parentElement;
    expect(hiddenReply).toContainElement(labels[0]);
    expect(screen.getByText('My visible reply')).toBeInTheDocument();
  });

  it('triggers validation error on invalid nickname characters', async () => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { email: 'john@example.com' } },
      status: 'authenticated',
    } as unknown as ReturnType<typeof useSession>);

    const mockUser = {
      email: 'john@example.com',
      name: 'John Doe',
      nickname: 'john_doe',
      avatarUrl: '',
      roles: ['USER'],
    };

    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: mockUser,
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(activitiesQuery([activitiesPage()]));

    const mutateAsyncMock = vi.fn();
    vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
      mutateAsync: mutateAsyncMock,
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);

    render(<ProfilePage />);

    const nicknameInput = screen.getByLabelText(/Unique Nickname/i);
    // Invalid characters: spaces or special chars other than underscore
    fireEvent.change(nicknameInput, { target: { value: 'john-doe!' } });

    const saveButton = screen.getByRole('button', { name: /Save Changes/i });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        'Nickname must contain only letters, numbers and underscores.'
      );
      expect(mutateAsyncMock).not.toHaveBeenCalled();
    });
  });

  it('submits profile edits correctly', async () => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { email: 'john@example.com' } },
      status: 'authenticated',
    } as unknown as ReturnType<typeof useSession>);

    const mockUser = {
      email: 'john@example.com',
      name: 'John Doe',
      nickname: 'john_doe',
      avatarUrl: '',
      roles: ['USER'],
    };

    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: mockUser,
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(activitiesQuery([activitiesPage()]));

    const mutateAsyncMock = vi.fn().mockResolvedValue({});
    vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
      mutateAsync: mutateAsyncMock,
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);

    render(<ProfilePage />);

    const nameInput = screen.getByLabelText(/Full Name/i);
    fireEvent.change(nameInput, { target: { value: 'John Updated' } });

    const nicknameInput = screen.getByLabelText(/Unique Nickname/i);
    fireEvent.change(nicknameInput, { target: { value: 'john_new' } });

    const saveButton = screen.getByRole('button', { name: /Save Changes/i });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mutateAsyncMock).toHaveBeenCalledWith({
        name: 'John Updated',
        nickname: 'john_new',
        avatarUrl: undefined,
      });
      expect(toast.success).toHaveBeenCalledWith('Profile updated successfully!');
    });
  });

  // LEGACY-471: ручка режет ник длиннее 30. Ник, сохранённый до потолка, при повторной
  // отправке запер бы смену имени — несменённый ник не уходит вовсе.
  it('does not resend an unchanged nickname, so a legacy long one does not block the name', async () => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { email: 'john@example.com' } },
      status: 'authenticated',
    } as unknown as ReturnType<typeof useSession>);
    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: {
        email: 'john@example.com',
        name: 'John Doe',
        nickname: 'n'.repeat(40),
        avatarUrl: '',
        roles: ['USER'],
      },
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(activitiesQuery([activitiesPage()]));
    const mutateAsyncMock = vi.fn().mockResolvedValue({});
    vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
      mutateAsync: mutateAsyncMock,
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);

    render(<ProfilePage />);
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'John Updated' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => expect(mutateAsyncMock).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      expect(mutateAsyncMock).toHaveBeenCalledWith({
        name: 'John Updated',
        nickname: undefined,
        avatarUrl: undefined,
      });
    });
  });

  // T222 (LEGACY-471): имя Google из одного знака ручка отбивает (`@MinLength(2)`). Несменённое имя
  // не уходит вовсе, иначе оно запирало бы смену ника и аватара тем же 400.
  it('does not resend an unchanged name, so a legacy one-letter name does not block the nickname', async () => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { email: 'john@example.com' } },
      status: 'authenticated',
    } as unknown as ReturnType<typeof useSession>);
    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: {
        email: 'john@example.com',
        name: 'J',
        nickname: 'john_doe',
        avatarUrl: '',
        roles: ['USER'],
      },
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(activitiesQuery([activitiesPage()]));
    const mutateAsyncMock = vi.fn().mockResolvedValue({});
    vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
      mutateAsync: mutateAsyncMock,
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);

    render(<ProfilePage />);
    fireEvent.change(screen.getByLabelText(/Unique Nickname/i), { target: { value: 'john_new' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => expect(mutateAsyncMock).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      expect(mutateAsyncMock).toHaveBeenCalledWith({
        name: undefined,
        nickname: 'john_new',
        avatarUrl: undefined,
      });
    });
  });

  // T222 (LEGACY-471): границы ника включительны — 3 и 30 знаков ручка принимает, форма тоже.
  it.each([['abc'], ['n'.repeat(30)]])(
    'sends a changed nickname of boundary length %#',
    async (value) => {
      vi.mocked(useSession).mockReturnValue({
        data: { user: { email: 'john@example.com' } },
        status: 'authenticated',
      } as unknown as ReturnType<typeof useSession>);
      vi.mocked(useAuthHooks.useMe).mockReturnValue({
        data: {
          email: 'john@example.com',
          name: 'John Doe',
          nickname: 'john_doe',
          avatarUrl: '',
          roles: ['USER'],
        },
        isLoading: false,
      } as unknown as ReturnType<typeof useAuthHooks.useMe>);
      vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(
        activitiesQuery([activitiesPage()])
      );
      const mutateAsyncMock = vi.fn().mockResolvedValue({});
      vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
        mutateAsync: mutateAsyncMock,
        isPending: false,
      } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);

      render(<ProfilePage />);
      fireEvent.change(screen.getByLabelText(/Unique Nickname/i), { target: { value } });
      fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

      await waitFor(() => expect(mutateAsyncMock).toHaveBeenCalledTimes(1));
      expect(mutateAsyncMock).toHaveBeenCalledWith({
        name: undefined,
        nickname: value,
        avatarUrl: undefined,
      });
      expect(toast.error).not.toHaveBeenCalled();
    }
  );

  // T222 (LEGACY-471): несменённый ник не проверяется по шаблону — сохранённый до `@Matches`
  // ник с дефисом не запирает смену имени.
  it('does not pattern-check an unchanged legacy nickname', async () => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { email: 'john@example.com' } },
      status: 'authenticated',
    } as unknown as ReturnType<typeof useSession>);
    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: {
        email: 'john@example.com',
        name: 'John Doe',
        nickname: 'john-doe',
        avatarUrl: '',
        roles: ['USER'],
      },
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(activitiesQuery([activitiesPage()]));
    const mutateAsyncMock = vi.fn().mockResolvedValue({});
    vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
      mutateAsync: mutateAsyncMock,
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);

    render(<ProfilePage />);
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'John Updated' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => expect(mutateAsyncMock).toHaveBeenCalledTimes(1));
    expect(mutateAsyncMock).toHaveBeenCalledWith({
      name: 'John Updated',
      nickname: undefined,
      avatarUrl: undefined,
    });
    expect(toast.error).not.toHaveBeenCalled();
  });

  // T222: база сравнения — ответ сохранения, а не кэш `me`, который после сохранения только
  // инвалидируется. Возврат к прежнему имени, пока кэш не перечитан, обязан уйти в запрос.
  it('compares against the last saved profile, not the stale cache', async () => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { email: 'john@example.com' } },
      status: 'authenticated',
    } as unknown as ReturnType<typeof useSession>);
    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: {
        email: 'john@example.com',
        name: 'John Doe',
        nickname: 'john_doe',
        avatarUrl: '',
        roles: ['USER'],
      },
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(activitiesQuery([activitiesPage()]));
    const mutateAsyncMock = vi
      .fn()
      .mockResolvedValueOnce({ name: 'Anna', nickname: 'john_doe', avatarUrl: '' })
      .mockResolvedValueOnce({ name: 'John Doe', nickname: 'john_doe', avatarUrl: '' });
    vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
      mutateAsync: mutateAsyncMock,
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);

    render(<ProfilePage />);
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Anna' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    await waitFor(() => expect(mutateAsyncMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'John Doe' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => expect(mutateAsyncMock).toHaveBeenCalledTimes(2));
    expect(mutateAsyncMock).toHaveBeenLastCalledWith({
      name: 'John Doe',
      nickname: undefined,
      avatarUrl: undefined,
    });
  });

  // T232 (решение арбитра `T232 | LEGACY-471 | ник`): стёртое сохранённое значение ручка не снимает,
  // поэтому форма отбивает очистку сообщением до запроса, а не рапортует об успехе.
  it.each([
    ['Unique Nickname', 'Nickname cannot be removed once set. Enter a new one instead.'],
    ['Full Name', 'Name cannot be removed once set. Enter a new one instead.'],
  ])('refuses to clear a saved %s before the request', async (label, message) => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { email: 'john@example.com' } },
      status: 'authenticated',
    } as unknown as ReturnType<typeof useSession>);
    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: {
        email: 'john@example.com',
        name: 'John Doe',
        nickname: 'john_doe',
        avatarUrl: '',
        roles: ['USER'],
      },
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(activitiesQuery([activitiesPage()]));
    const mutateAsyncMock = vi.fn().mockResolvedValue({});
    vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
      mutateAsync: mutateAsyncMock,
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);

    render(<ProfilePage />);
    fireEvent.change(screen.getByLabelText(new RegExp(label, 'i')), { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.error).toHaveBeenCalledWith(message);
    expect(mutateAsyncMock).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  // T232: пустое поле у пустого сохранённого значения - не очистка: ни отказа, ни поля в запросе.
  it('keeps an empty field that was empty without an error', async () => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { email: 'john@example.com' } },
      status: 'authenticated',
    } as unknown as ReturnType<typeof useSession>);
    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: {
        email: 'john@example.com',
        name: 'John Doe',
        nickname: null,
        avatarUrl: '',
        roles: ['USER'],
      },
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(activitiesQuery([activitiesPage()]));
    const mutateAsyncMock = vi.fn().mockResolvedValue({});
    vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
      mutateAsync: mutateAsyncMock,
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);

    render(<ProfilePage />);
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'John Updated' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => expect(mutateAsyncMock).toHaveBeenCalledTimes(1));
    expect(mutateAsyncMock).toHaveBeenCalledWith({
      name: 'John Updated',
      nickname: undefined,
      avatarUrl: undefined,
    });
    expect(toast.error).not.toHaveBeenCalled();
  });

  // T222 (LEGACY-471): длина ника 3–30 проверяется до запроса, у сменённого ника.
  it.each([
    ['ab', 'too short'],
    ['n'.repeat(31), 'too long'],
  ])('rejects a changed nickname %#, %s, before the request', async (value) => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { email: 'john@example.com' } },
      status: 'authenticated',
    } as unknown as ReturnType<typeof useSession>);
    vi.mocked(useAuthHooks.useMe).mockReturnValue({
      data: {
        email: 'john@example.com',
        name: 'John Doe',
        nickname: 'john_doe',
        avatarUrl: '',
        roles: ['USER'],
      },
      isLoading: false,
    } as unknown as ReturnType<typeof useAuthHooks.useMe>);
    vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(activitiesQuery([activitiesPage()]));
    const mutateAsyncMock = vi.fn();
    vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
      mutateAsync: mutateAsyncMock,
      isPending: false,
    } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);

    render(<ProfilePage />);
    fireEvent.change(screen.getByLabelText(/Unique Nickname/i), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Nickname must be 3 to 30 characters long.');
    });
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(mutateAsyncMock).not.toHaveBeenCalled();
  });

  /**
   * 🔴 `LEGACY-053`: страница печатала посетителю `err.message` — английский текст
   * бэкенда или запасную фразу транспорта. Сторож краснеет на возврате: в тосте
   * не должно быть ни одной строки из ошибки, только текст словаря.
   */
  describe('отказ сохранения', () => {
    const renderWithFailure = async (error: unknown) => {
      vi.mocked(useSession).mockReturnValue({
        data: { user: { email: 'john@example.com' } },
        status: 'authenticated',
      } as unknown as ReturnType<typeof useSession>);
      vi.mocked(useAuthHooks.useMe).mockReturnValue({
        data: { email: 'john@example.com', name: 'John', nickname: 'john', roles: ['USER'] },
        isLoading: false,
      } as unknown as ReturnType<typeof useAuthHooks.useMe>);
      vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(
        activitiesQuery([activitiesPage()])
      );
      vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
        mutateAsync: vi.fn().mockRejectedValue(error),
        isPending: false,
      } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);

      render(<ProfilePage />);
      fireEvent.change(screen.getByLabelText(/Unique Nickname/i), {
        target: { value: 'taken_nick' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    };

    it('занятый никнейм показывается своим текстом, а не английским сообщением сервера', async () => {
      await renderWithFailure(
        new ApiError({
          message: 'Nickname is already in use',
          statusCode: 409,
          error: 'Conflict',
        })
      );

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('This nickname is already taken');
      });
      expect(toast.error).not.toHaveBeenCalledWith('Nickname is already in use');
    });

    it('валидационный отказ называет, что проверить', async () => {
      // Правила длины у сторон расходятся: форма проверяет только шаблон никнейма,
      // бэкенд требует трёх знаков. Общий текст не оставлял подсказки вовсе.
      await renderWithFailure(
        new ApiError({
          message: 'nickname must be longer than or equal to 3 characters',
          statusCode: 400,
        })
      );

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('Check the name and nickname and try again');
      });
    });

    it('неизвестный отказ сводится к общему тексту словаря', async () => {
      await renderWithFailure(new ApiError({ message: 'Teapot', statusCode: 418 }));

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('Failed to update profile');
      });
    });
  });

  // `T94`: ручка принимает `avatarUrl` только абсолютным http(s). Адрес, сохранённый до правила,
  // не должен запирать смену имени: аватар уходит, только если сменён загрузкой (решение арбитра).
  describe('адрес аватара в сохранении профиля (T94)', () => {
    const renderWithAvatar = (avatarUrl: string, uploadedUrl = '') => {
      vi.mocked(useSession).mockReturnValue({
        data: { user: { email: 'john@example.com' } },
        status: 'authenticated',
      } as unknown as ReturnType<typeof useSession>);
      vi.mocked(useAuthHooks.useMe).mockReturnValue({
        data: {
          email: 'john@example.com',
          name: 'John Doe',
          nickname: 'john_doe',
          avatarUrl,
          roles: ['USER'],
        },
        isLoading: false,
      } as unknown as ReturnType<typeof useAuthHooks.useMe>);
      vi.mocked(useAuthHooks.useUserActivities).mockReturnValue(
        activitiesQuery([activitiesPage()])
      );
      const mutateAsyncMock = vi.fn().mockResolvedValue({});
      vi.mocked(useAuthHooks.useUpdateProfile).mockReturnValue({
        mutateAsync: mutateAsyncMock,
        isPending: false,
      } as unknown as ReturnType<typeof useAuthHooks.useUpdateProfile>);
      vi.mocked(useAuthHooks.useUploadAvatar).mockReturnValue({
        mutateAsync: vi.fn().mockResolvedValue(uploadedUrl),
        isPending: false,
      } as unknown as ReturnType<typeof useAuthHooks.useUploadAvatar>);
      const { container } = render(<ProfilePage />);
      return { mutateAsyncMock, container };
    };

    it('неизменённый сохранённый адрес не уходит, даже негодный', async () => {
      const { mutateAsyncMock } = renderWithAvatar('example.com/a.png');

      fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'John New' } });
      fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

      await waitFor(() => expect(mutateAsyncMock).toHaveBeenCalledTimes(1));
      expect(mutateAsyncMock).toHaveBeenCalledWith({
        name: 'John New',
        // Несменённый ник не уходит (LEGACY-471).
        nickname: undefined,
        avatarUrl: undefined,
      });
      expect(mutateAsyncMock.mock.calls[0][0].avatarUrl).toBeUndefined();
    });

    it('загруженный адрес уходит', async () => {
      const { mutateAsyncMock, container } = renderWithAvatar(
        'example.com/a.png',
        'https://cdn.example.com/new.png'
      );

      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
      fireEvent.change(fileInput, {
        target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
      });
      await waitFor(() =>
        expect(screen.getByAltText('a11y.userAvatar')).toHaveAttribute(
          'src',
          expect.stringContaining('new.png')
        )
      );
      fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

      await waitFor(() => expect(mutateAsyncMock).toHaveBeenCalledTimes(1));
      expect(mutateAsyncMock).toHaveBeenCalledWith({
        name: undefined,
        // Несменённый ник не уходит (LEGACY-471).
        nickname: undefined,
        avatarUrl: 'https://cdn.example.com/new.png',
      });
    });
  });
});
