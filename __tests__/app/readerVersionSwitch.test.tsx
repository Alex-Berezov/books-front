import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ReaderClient from '@/app/[lang]/book/[slug]/read/ReaderClient';
import { clearLocalProgress, readLocalProgress, saveLocalProgress } from '@/lib/reading-progress';
import type { ReaderPageWorld } from '@/app/[lang]/book/[slug]/read/readerWorld';

/**
 * LEGACY-519: смена версии книги под открытой читалкой (бутстрап вернул B, пока читалка
 * стояла на главе из A). Состояние читалки не должно пережить смену: иначе она остаётся
 * на главе из A, не восстанавливает место в B и через три секунды пишет эту главу поверх
 * сохранённой. Читалка ремонтируется ключом версии (образец `T204`, `listenVersionSwitch`).
 */

const state = { versionId: 'v-a' };
const sessionState: { data: unknown; status: string } = { data: null, status: 'unauthenticated' };
const textProgressMutate = vi.fn();
const UPDATE_PROGRESS = { mutate: textProgressMutate };

const makeBootstrap = (versionId: string, lastChapter?: number) => ({
  versionId,
  lastProgress: lastChapter ? { chapterNumber: lastChapter, position: 0 } : null,
  slug: 'hamlet',
  title: 'Hamlet',
  chapters: [1, 2, 3].map((n) => ({
    id: `${versionId}-c${n}`,
    number: n,
    title: `Глава ${n}`,
    content: `<p>Текст ${n}</p>`,
  })),
});
// Ссылки стабильны, как у react-query: новый объект на каждый рендер перезапускал бы эффекты.
const bootstraps: Record<string, ReturnType<typeof makeBootstrap>> = {
  'v-a': makeBootstrap('v-a'),
  'v-b': makeBootstrap('v-b'),
  // Вошедший: серверное место в B - глава 3.
  'v-b-server': { ...makeBootstrap('v-b', 3) },
};
const bootstrapResults: Record<string, unknown> = {};
// Отключённый запрос react-query v5: ни данных, ни загрузки.
const DISABLED_BOOTSTRAP = { data: undefined, isLoading: false, error: null };
// Ответы по владельцу ключа запроса (`userId`); пусто - по версии из `state`.
const byUser: Record<string, unknown> = {};
const bootstrapResult = (versionId: string) =>
  (bootstrapResults[versionId] ??= {
    data: bootstraps[versionId],
    isLoading: false,
    error: null,
  });

vi.mock('next/navigation', () => ({
  usePathname: () => '/ru/book/hamlet/read',
  useRouter: () => ({ back: vi.fn(), replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next-auth/react', () => ({
  useSession: () => sessionState,
}));
vi.mock('@/api/hooks/usePublic', () => ({
  useReaderBootstrap: (
    _lang: string,
    _slug: string,
    userId?: string,
    options?: { enabled?: boolean }
  ) =>
    options?.enabled === false
      ? DISABLED_BOOTSTRAP
      : (byUser[userId ?? 'guest'] ?? bootstrapResult(state.versionId)),
  useReaderWorldEntity: () => ({ data: undefined }),
}));
vi.mock('@/api/hooks/useProgress', () => ({
  useUpdateTextProgress: () => UPDATE_PROGRESS,
}));

const renderReader = () => render(<ReaderClient params={{ lang: 'ru', slug: 'hamlet' }} />);

const switchToB = (view: ReturnType<typeof render>, to = 'v-b') => {
  state.versionId = to;
  view.rerender(<ReaderClient params={{ lang: 'ru', slug: 'hamlet' }} />);
};

const saveLocal = (versionId: string, chapterNumber: number) =>
  saveLocalProgress({ versionId, ownerId: null, kind: 'text', chapterNumber, position: 0 });

const heading = () => screen.getByRole('heading', { level: 1 }).textContent;

describe('ReaderClient: смена версии книги', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    clearLocalProgress();
    state.versionId = 'v-a';
    sessionState.data = null;
    sessionState.status = 'unauthenticated';
    textProgressMutate.mockClear();
    for (const key of Object.keys(byUser)) delete byUser[key];
    for (const key of Object.keys(bootstrapResults)) delete bootstrapResults[key];
  });

  afterEach(() => {
    cleanup();
    window.history.replaceState(null, '', '/');
    clearLocalProgress();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('место в новой версии восстанавливается', () => {
    saveLocal('v-b', 3);
    const view = renderReader();
    expect(heading()).toBe('Глава 1');

    switchToB(view);

    expect(heading()).toBe('Глава 3');
  });

  /** 🔴 Тот самый дефект: глава из A через три секунды пишется поверх места в B. */
  it('глава из старой версии не пишется поверх места в новой', () => {
    saveLocal('v-b', 3);
    const view = renderReader();
    fireEvent.click(screen.getByLabelText('Следующая глава'));
    expect(heading()).toBe('Глава 2');

    switchToB(view);
    act(() => {
      vi.advanceTimersByTime(4000);
    });

    expect(heading()).toBe('Глава 3');
    expect(readLocalProgress('v-b')?.text?.chapterNumber).toBe(3);
  });

  /** 🔴 Выбор главы в A («читатель выбрал место сам») не отменяет восстановление в B. */
  it('выбор главы в старой версии не отменяет восстановление в новой', () => {
    saveLocal('v-b', 2);
    const view = renderReader();
    fireEvent.click(screen.getByLabelText('Следующая глава'));
    fireEvent.click(screen.getByLabelText('Предыдущая глава'));
    expect(heading()).toBe('Глава 1');

    switchToB(view);

    expect(heading()).toBe('Глава 2');
  });

  /** Тема и шрифт к версии не относятся: смена версии их не сбрасывает (решение `T206 | LEGACY-519`). */
  it('тема и шрифт переживают смену версии', () => {
    const view = renderReader();
    fireEvent.click(screen.getByRole('button', { name: 'Настройки чтения' }));
    fireEvent.click(screen.getByRole('button', { name: 'Темная' }));
    fireEvent.click(screen.getByRole('button', { name: 'XL' }));

    switchToB(view);
    fireEvent.click(screen.getByRole('button', { name: 'Настройки чтения' }));

    expect(screen.getByRole('button', { name: 'Темная' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'XL' })).toHaveAttribute('aria-pressed', 'true');
  });

  /** Контроль: перезапрос той же версии (новый объект данных) читалку не пересоздаёт. */
  it('перезапрос той же версии оставляет читателя на его главе', () => {
    const view = renderReader();
    fireEvent.click(screen.getByLabelText('Следующая глава'));
    expect(heading()).toBe('Глава 2');

    bootstrapResults['v-a'] = { data: makeBootstrap('v-a'), isLoading: false, error: null };
    view.rerender(<ReaderClient params={{ lang: 'ru', slug: 'hamlet' }} />);

    expect(heading()).toBe('Глава 2');
  });

  /** 🔴 Вошедший: глава из A не уходит на сервер вместо места в B, место в B берётся с сервера. */
  it('у вошедшего место в новой версии берётся с сервера, глава из старой не пишется', () => {
    sessionState.data = { user: { id: 'u1' } };
    sessionState.status = 'authenticated';
    const view = renderReader();
    fireEvent.click(screen.getByLabelText('Следующая глава'));
    expect(heading()).toBe('Глава 2');

    switchToB(view, 'v-b-server');
    act(() => {
      vi.advanceTimersByTime(4000);
    });

    expect(heading()).toBe('Глава 3');
    expect(textProgressMutate).not.toHaveBeenCalled();
  });

  /** Подчёркивание имён - настройка той же панели, к версии не относится (решение `T206 | LEGACY-519`). */
  it('выключенное подчёркивание имён переживает смену версии', () => {
    const worldOf = (versionId: string): ReaderPageWorld => ({
      versionId,
      labels: { short: 'Коротко', arc: 'Путь героя' },
      entities: [],
    });
    const params = { lang: 'ru', slug: 'hamlet' };
    const view = render(<ReaderClient params={params} world={worldOf('v-a')} />);
    fireEvent.click(screen.getByRole('button', { name: 'Настройки чтения' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Подчёркивать имена героев' }));

    state.versionId = 'v-b';
    view.rerender(<ReaderClient params={params} world={worldOf('v-b')} />);
    fireEvent.click(screen.getByRole('button', { name: 'Настройки чтения' }));

    expect(screen.getByRole('checkbox', { name: 'Подчёркивать имена героев' })).not.toBeChecked();
  });

  /**
   * 🔴 Вошедший открывает главу по ссылке: гостевой ответ, пришедший раньше сессии, пересоздавал
   * бы читалку при смене ключа запроса, и глава из ссылки (уже снятая с адреса) терялась
   * (решение арбитра `T206 | LEGACY-519`, круг 3).
   */
  it('вошедший по ссылке остаётся на главе из ссылки, пока грузится сессия', () => {
    window.history.replaceState(null, '', '/ru/book/hamlet/read?chapter=2');
    byUser.guest = { data: bootstraps['v-a'], isLoading: false, error: null };
    byUser.u1 = { data: undefined, isLoading: true, error: null };
    sessionState.status = 'loading';
    const params = { lang: 'ru', slug: 'hamlet' };
    const view = render(<ReaderClient params={params} />);

    sessionState.data = { user: { id: 'u1' } };
    sessionState.status = 'authenticated';
    view.rerender(<ReaderClient params={params} />);
    byUser.u1 = { data: makeBootstrap('v-a', 3), isLoading: false, error: null };
    view.rerender(<ReaderClient params={params} />);
    act(() => {
      vi.advanceTimersByTime(4000);
    });

    expect(heading()).toBe('Глава 2');
    expect(textProgressMutate).not.toHaveBeenCalled();
  });
});
