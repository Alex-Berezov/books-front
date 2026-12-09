import { render, screen, act, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ListenClient from '@/app/[lang]/book/[slug]/listen/ListenClient';
import { clearLocalProgress, readLocalProgress, saveLocalProgress } from '@/lib/reading-progress';

/**
 * LEGACY-517: смена аудиоверсии под открытым плеером (снимок страницы нёс A, перезапрос
 * обзора вернул B). Состояние плеера не должно пережить смену: иначе он остаётся на главе
 * из A, не восстанавливает место в B и через пять секунд пишет эту главу поверх сохранённой.
 * Плеер ремонтируется ключом версии (решение арбитра 10.12.2026 `T204 | LEGACY-517`).
 *
 * Время подменено (`Date.now`): сохранение идёт не чаще раза в пять секунд. Там, где до смены
 * версии уже была запись в A, сдвиг часов обязателен - без него запись в B гасил бы throttle,
 * а не сброс состояния, и тест был бы зелёным и на дефекте.
 */

const state = { versionId: 'v-a' };
const sessionState: { data: unknown; status: string } = { data: null, status: 'unauthenticated' };
const audioProgressMutate = vi.fn();
const recordViewMutate = vi.fn();
type ProgressResult = {
  data: unknown;
  isLoading: boolean;
  isError: boolean;
  fetchStatus: 'fetching' | 'paused' | 'idle';
};
const progressByVersion: Record<string, ProgressResult> = {};

// Ссылки стабильны, как у react-query: новый объект на каждый рендер перезапускал бы
// эффекты, которые в живом плеере не перезапускаются.
const CHAPTERS_RESULT = {
  data: {
    items: [
      { id: 'c1', number: 1, title: 'Первая', audioUrl: 'https://cdn.test/1.mp3', duration: 600 },
      { id: 'c2', number: 2, title: 'Вторая', audioUrl: 'https://cdn.test/2.mp3', duration: 600 },
    ],
  },
  isLoading: false,
  error: null,
};
const NO_PROGRESS: ProgressResult = {
  data: null,
  isLoading: false,
  isError: false,
  fetchStatus: 'idle',
};
const RECORD_VIEW = { mutate: recordViewMutate };
const UPDATE_PROGRESS = { mutate: audioProgressMutate };

vi.mock('next/navigation', () => ({
  usePathname: () => '/ru/book/hamlet/listen',
  useRouter: () => ({ back: vi.fn(), replace: vi.fn(), push: vi.fn() }),
}));
vi.mock('next-auth/react', () => ({
  useSession: () => sessionState,
}));
vi.mock('@/api/hooks/usePublic', () => ({
  useBookOverview: () => ({
    data: { slug: 'hamlet', title: 'Hamlet', versionIds: { audio: state.versionId } },
    isLoading: false,
  }),
}));
vi.mock('@/api/hooks/useProgress', () => ({
  useProgress: (versionId: string) => progressByVersion[versionId] ?? NO_PROGRESS,
}));
vi.mock('@/api/hooks/usePublicAudio', () => ({
  usePublicAudioChapters: () => CHAPTERS_RESULT,
  useRecordView: () => RECORD_VIEW,
  useUpdateAudioProgress: () => UPDATE_PROGRESS,
}));

let currentTimeValue = 0;
let now = 1_000_000;
const originalCurrentTime = Object.getOwnPropertyDescriptor(
  HTMLMediaElement.prototype,
  'currentTime'
);
const originalDuration = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'duration');

const getAudio = (): HTMLAudioElement => {
  const audio = document.querySelector('audio');
  if (!audio) throw new Error('audio element not rendered');
  return audio;
};

const fireAudio = (type: string, seconds?: number) => {
  if (seconds !== undefined) currentTimeValue = seconds;
  act(() => {
    fireEvent(getAudio(), new Event(type));
  });
};

/** Сдвиг часов дальше throttle сохранения (5 с). */
const passSaveThrottle = () => {
  now += 10_000;
};

const chapterTitle = (title: string) => screen.getByText(title, { selector: 'p' });

const renderPlayer = () => render(<ListenClient params={{ lang: 'ru', slug: 'hamlet' }} />);

const switchToB = (view: ReturnType<typeof render>) => {
  state.versionId = 'v-b';
  view.rerender(<ListenClient params={{ lang: 'ru', slug: 'hamlet' }} />);
};

const saveLocal = (versionId: string, chapterNumber: number, position: number) =>
  saveLocalProgress({ versionId, ownerId: null, kind: 'audio', chapterNumber, position });

const signIn = () => {
  sessionState.data = { user: { id: 'u1' } };
  sessionState.status = 'authenticated';
};

describe('ListenClient: смена аудиоверсии', () => {
  beforeEach(() => {
    clearLocalProgress();
    audioProgressMutate.mockClear();
    recordViewMutate.mockClear();
    currentTimeValue = 0;
    now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    state.versionId = 'v-a';
    sessionState.data = null;
    sessionState.status = 'unauthenticated';
    for (const key of Object.keys(progressByVersion)) delete progressByVersion[key];
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
      configurable: true,
      get: () => currentTimeValue,
      set: (v: number) => {
        currentTimeValue = v;
      },
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'duration', {
      configurable: true,
      get: () => 600,
    });
  });

  afterEach(() => {
    cleanup();
    window.history.replaceState(null, '', '/');
    clearLocalProgress();
    vi.restoreAllMocks();
    if (originalCurrentTime) {
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', originalCurrentTime);
    }
    if (originalDuration) {
      Object.defineProperty(HTMLMediaElement.prototype, 'duration', originalDuration);
    }
  });

  it('место в новой версии восстанавливается: глава и секунда, затем запись с неё', () => {
    saveLocal('v-b', 2, 120);
    const view = renderPlayer();
    expect(chapterTitle('Первая')).toBeInTheDocument();

    switchToB(view);

    expect(chapterTitle('Вторая')).toBeInTheDocument();
    fireAudio('loadedmetadata');
    expect(currentTimeValue).toBe(120);

    passSaveThrottle();
    fireAudio('timeupdate', 125);
    expect(readLocalProgress('v-b')?.audio).toMatchObject({ chapterNumber: 2, position: 125 });
  });

  /** 🔴 Тот самый дефект: глава из A через пять секунд пишется поверх места в B. */
  it('глава из старой версии не пишется поверх места в новой', () => {
    saveLocal('v-b', 1, 120);
    const view = renderPlayer();
    fireEvent.click(screen.getByLabelText('Следующая глава'));
    expect(chapterTitle('Вторая')).toBeInTheDocument();
    fireAudio('timeupdate', 30);

    switchToB(view);
    fireAudio('loadedmetadata');
    expect(currentTimeValue).toBe(120);
    passSaveThrottle();
    fireAudio('timeupdate', 121);

    expect(readLocalProgress('v-b')?.audio).toMatchObject({ chapterNumber: 1, position: 121 });
  });

  /** 🔴 Выбор главы в A («слушатель выбрал место сам») не отменяет восстановление в B. */
  it('выбор главы в старой версии не отменяет восстановление в новой', () => {
    saveLocal('v-b', 2, 120);
    const view = renderPlayer();
    fireEvent.click(screen.getByLabelText('Следующая глава'));
    fireEvent.click(screen.getByLabelText('Предыдущая глава'));
    expect(chapterTitle('Первая')).toBeInTheDocument();

    switchToB(view);

    expect(chapterTitle('Вторая')).toBeInTheDocument();
    fireAudio('loadedmetadata');
    expect(currentTimeValue).toBe(120);
  });

  /** 🔴 Место в B неизвестно - признак «место восстановлено» от A не открывает запись в B. */
  it('пока прогресс новой версии грузится, в неё ничего не пишется', () => {
    signIn();
    progressByVersion['v-b'] = {
      data: null,
      isLoading: true,
      isError: false,
      fetchStatus: 'fetching',
    };
    const view = renderPlayer();
    fireAudio('timeupdate', 42);
    expect(audioProgressMutate).toHaveBeenCalledTimes(1);

    switchToB(view);
    passSaveThrottle();
    fireAudio('timeupdate', 50);

    expect(audioProgressMutate).toHaveBeenCalledTimes(1);
  });

  /**
   * 🔴 Снимок прогресса в кэше устарел (запись лишь помечает его устаревшим), а свежий
   * в пути: восстановление ждёт его, а не ставит место начала прошлого визита.
   */
  it('устаревший снимок прогресса не восстанавливается, пока идёт перезапрос', () => {
    signIn();
    progressByVersion['v-b'] = {
      data: { audioChapterNumber: 1, position: 10 },
      isLoading: false,
      isError: false,
      fetchStatus: 'fetching',
    };
    const view = renderPlayer();

    switchToB(view);
    passSaveThrottle();
    fireAudio('timeupdate', 5);
    expect(audioProgressMutate).not.toHaveBeenCalled();

    progressByVersion['v-b'] = {
      data: { audioChapterNumber: 2, position: 300 },
      isLoading: false,
      isError: false,
      fetchStatus: 'idle',
    };
    view.rerender(<ListenClient params={{ lang: 'ru', slug: 'hamlet' }} />);

    expect(chapterTitle('Вторая')).toBeInTheDocument();
    fireAudio('loadedmetadata');
    expect(currentTimeValue).toBe(300);
  });

  it('устаревший снимок не восстанавливается и при перезапросе на паузе без сети', () => {
    signIn();
    progressByVersion['v-b'] = {
      data: { audioChapterNumber: 2, position: 10 },
      isLoading: false,
      isError: false,
      fetchStatus: 'paused',
    };
    const view = renderPlayer();

    switchToB(view);
    passSaveThrottle();
    fireAudio('timeupdate', 5);

    expect(chapterTitle('Первая')).toBeInTheDocument();
    expect(audioProgressMutate).not.toHaveBeenCalled();
  });

  /**
   * Отметка «открыто по ссылке» относится к версии, где ссылка применилась: в B она не держит
   * ни восстановление, ни запись места (решение арбитра 10.12.2026 `T204 | LEGACY-517`).
   */
  it('глава из ссылки в старой версии не запирает место в новой', () => {
    window.history.replaceState(null, '', '/ru/book/hamlet/listen?chapter=1');
    saveLocal('v-b', 2, 120);
    const view = renderPlayer();
    expect(chapterTitle('Первая')).toBeInTheDocument();
    expect(window.location.search).toBe('');

    switchToB(view);

    expect(chapterTitle('Вторая')).toBeInTheDocument();
    fireAudio('loadedmetadata');
    passSaveThrottle();
    fireAudio('timeupdate', 130);
    expect(readLocalProgress('v-b')?.audio).toMatchObject({ chapterNumber: 2, position: 130 });
  });

  it('смена версии останавливает воспроизведение; просмотр B пишется при play', () => {
    const view = renderPlayer();
    fireEvent.click(screen.getByLabelText('Воспроизвести'));
    expect(screen.getByLabelText('Пауза')).toBeInTheDocument();
    expect(recordViewMutate).toHaveBeenCalledWith({ bookVersionId: 'v-a', source: 'audio' });

    switchToB(view);
    expect(screen.getByLabelText('Воспроизвести')).toBeInTheDocument();
    expect(recordViewMutate).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByLabelText('Воспроизвести'));
    expect(recordViewMutate).toHaveBeenCalledTimes(2);
    expect(recordViewMutate).toHaveBeenLastCalledWith({ bookVersionId: 'v-b', source: 'audio' });
  });
});
