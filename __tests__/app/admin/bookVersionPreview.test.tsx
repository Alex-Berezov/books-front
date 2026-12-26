import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import EditBookVersionPage from '@/app/admin/[lang]/books/versions/[id]/page';
import { BookVersionPreviewClient } from '@/app/admin/[lang]/books/versions/[id]/preview/BookVersionPreviewClient';
import BookVersionPreviewPage from '@/app/admin/[lang]/books/versions/[id]/preview/page';
import { ApiError } from '@/types/api';

const push = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/ru/books/versions/v1/preview',
  // Страница правки берёт параметры адреса из `useParams` (`T121`).
  useParams: () => ({ lang: 'es', id: 'version-42' }),
  useRouter: () => ({ back: vi.fn(), replace: vi.fn(), push }),
}));

// Кнопка «Compare Models» — только `admin` в живой сессии (F05-3, U6, L-010).
const sessionResult = {
  data: { user: { roles: ['admin'] } } as unknown,
  status: 'authenticated' as string,
};

vi.mock('next-auth/react', () => ({
  useSession: () => sessionResult,
}));

const versionResult = {
  data: undefined as unknown,
  isLoading: false,
  error: null as unknown,
};

const chaptersResult = {
  data: undefined as unknown,
  isLoading: false,
  error: null as unknown,
};

const useBookVersionSpy = vi.fn();

vi.mock('@/api/hooks', () => ({
  useBookVersion: (...args: unknown[]) => {
    useBookVersionSpy(...args);
    return versionResult;
  },
  useChapters: () => chaptersResult,
}));

// The edit page: its data hook and the heavy panels are stubbed, the header with
// the Preview button is rendered for real.
const editedVersion = { type: 'text', status: 'draft' };
/** Удержание перечитывания формы страницей (`T242`): запись ответила, перечитывание идёт. */
const pageHold = { holdFormReads: false, settledVersion: undefined as unknown };
/** Пропсы, с которыми страница смонтировала форму. */
const formProps: { settledVersion?: unknown } = {};
/** `published`, с которым страница отдала вкладки Summary и Analysis (T196). */
const tabPublished: Record<string, unknown> = {};
/** Props, с которыми страница отдала вкладку SEO (проводка `seoContent`). */
let seoTabProps: Record<string, unknown> | null = null;
const applySeoMetaProposal = vi.fn();

// Вкладка — состояние страницы, как в настоящем хуке: настоящие `BookVersionTabs` (ниже)
// переключают её кнопками навигации и показывают только содержимое активной вкладки.
vi.mock('@/app/admin/[lang]/books/versions/[id]/useBookVersionLogic', async () => {
  const { useState } = await vi.importActual<typeof import('react')>('react');
  return {
    useBookVersionLogic: () => {
      const [activeTab, setActiveTab] = useState('overview');
      return {
        version: {
          id: 'version-42',
          bookId: 'b1',
          title: 'Гамлет',
          author: 'Шекспир',
          language: 'es',
          status: editedVersion.status,
          type: editedVersion.type,
          categories: [],
          tags: [],
        },
        error: null,
        isLoading: false,
        activeTab,
        setActiveTab,
        isSubmitting: false,
        holdFormReads: pageHold.holdFormReads,
        settledVersion: pageHold.settledVersion,
        publishBlockedReason: null,
        handleSubmit: vi.fn(),
        handlePublishSuccess: vi.fn(),
        handleUnpublishSuccess: vi.fn(),
        handleCategoriesChange: vi.fn(),
        handleTagsChange: vi.fn(),
        handleImportJson: vi.fn(),
        applySeoMetaProposal,
        isImporting: false,
        router: { push },
      };
    },
  };
});

vi.mock('@/components/admin/books', async () => {
  // Вкладки настоящие: проводка `summaryContent`/`analysisContent`/`seoContent` страницы
  // проверяется через сам компонент, а не через заглушку, отдающую все вкладки сразу.
  const { BookVersionTabs } = await vi.importActual<
    typeof import('@/components/admin/books/BookVersionTabs')
  >('@/components/admin/books/BookVersionTabs');
  const Stub = () => null;
  const tab = (name: string) => (props: { published?: boolean }) => {
    tabPublished[name] = props.published;
    return null;
  };
  return {
    BookForm: (props: { settledVersion?: unknown }) => {
      formProps.settledVersion = props.settledVersion;
      return null;
    },
    BookVersionSwitcher: Stub,
    BookVersionTabs,
    CategoriesPanel: Stub,
    ListenContentTab: Stub,
    PublishPanel: Stub,
    ReadContentTab: Stub,
    RightsContentHashPanel: Stub,
    RightsOverridePanel: Stub,
    RightsTab: Stub,
    SummaryTab: tab('summary'),
    AnalysisTab: tab('analysis'),
    TagsPanel: Stub,
    ImportModal: Stub,
  };
});

// Вкладка SEO грузится страницей через `dynamic(() => import('.../SeoTab'))`, не через баррель.
vi.mock('@/components/admin/books/SeoTab', () => ({
  SeoTab: (props: Record<string, unknown>) => {
    seoTabProps = props;
    return <p>seo tab</p>;
  },
}));

const chapter = (id: string, number: number, title: string, content: string) => ({
  id,
  bookVersionId: 'v1',
  number,
  title,
  content,
  createdAt: '2026-10-07T00:00:00Z',
});

const draftChapters = {
  items: [
    chapter(
      'c1',
      1,
      'Акт первый',
      '<p>Быть или не быть</p><img src="https://cdn.example.com/a.png" alt="Эльсинор">'
    ),
    chapter('c2', 2, 'Акт второй', '<p><strong>Вот в чём вопрос</strong></p>'),
  ],
};

const DRAFT_NOTICE =
  'Предпросмотр черновика: читатели увидят этот текст только после публикации версии.';
const LOAD_ERROR = 'Failed to load the book for preview. Try again later.';
const SERVER_ERROR = 'Internal server error. Please try again later';
const NO_CHAPTERS = 'Для этой версии книги нет доступных глав.';

const findHeading = (name: string) => screen.findByRole('heading', { level: 1, name });
const heading = (name: string) => screen.getByRole('heading', { level: 1, name });

/**
 * Before this the Preview button on the version edit page had no handler, and
 * the only way to see how a chapter's formatting and images render for a reader
 * was to publish the book. The preview shows the draft's chapters through the
 * public reader's own view, from the admin route that answers for any status.
 */
describe('Предпросмотр текста черновика', () => {
  // Закрылась ли вкладка по `window.close()`: браузер вправе отказать.
  let tabClosed = false;
  const close = vi.fn(() => {
    tabClosed = true;
  });

  beforeEach(() => {
    push.mockClear();
    close.mockClear();
    useBookVersionSpy.mockClear();
    vi.stubGlobal('close', close);
    tabClosed = false;
    Object.defineProperty(window, 'closed', { configurable: true, get: () => tabClosed });
    versionResult.data = { id: 'v1', title: 'Гамлет', status: 'draft' };
    versionResult.isLoading = false;
    versionResult.error = null;
    chaptersResult.data = draftChapters;
    chaptersResult.isLoading = false;
    chaptersResult.error = null;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(window, 'closed');
  });

  it('рисует главу черновика с форматированием и картинкой и плашку «черновик»', async () => {
    render(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);

    expect(await findHeading('Акт первый')).toBeInTheDocument();
    expect(screen.getByText('Быть или не быть')).toBeInTheDocument();
    expect(screen.getByAltText('Эльсинор')).toHaveAttribute('src', 'https://cdn.example.com/a.png');
    expect(screen.getByRole('status')).toHaveTextContent(DRAFT_NOTICE);
    expect(screen.getByText('Гамлет')).toBeInTheDocument();
  });

  it('у опубликованной версии плашки «черновик» нет', async () => {
    versionResult.data = { id: 'v1', title: 'Гамлет', status: 'published' };

    render(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);

    expect(await findHeading('Акт первый')).toBeInTheDocument();
    expect(screen.queryByText(DRAFT_NOTICE)).not.toBeInTheDocument();
  });

  it('листает главы вперёд, как читалка', async () => {
    render(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);

    fireEvent.click(await screen.findByRole('button', { name: 'Следующая глава' }));

    expect(heading('Акт второй')).toBeInTheDocument();
    expect(screen.getByText('Вот в чём вопрос').tagName).toBe('STRONG');
  });

  it('глава, вставленная перед текущей, не подменяет текст на экране', async () => {
    const { rerender } = render(
      <BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Следующая глава' }));

    chaptersResult.data = {
      items: [chapter('c0', 1, 'Пролог', '<p>Пролог</p>'), ...draftChapters.items],
    };
    rerender(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);

    expect(heading('Акт второй')).toBeInTheDocument();
    expect(screen.getByText('Глава 3 из 3')).toBeInTheDocument();
  });

  it('глава, удалённая в редакторе, не оставляет предпросмотр на пустом месте', async () => {
    const { rerender } = render(
      <BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Следующая глава' }));

    chaptersResult.data = { items: [draftChapters.items[0]] };
    rerender(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);

    expect(heading('Акт первый')).toBeInTheDocument();
    expect(screen.getByText('Глава 1 из 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Следующая глава' })).toBeDisabled();
  });

  it('пока грузится, виден спиннер, а не читалка и не «нет глав»', () => {
    chaptersResult.data = undefined;
    chaptersResult.isLoading = true;

    render(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);

    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.queryByText(NO_CHAPTERS)).not.toBeInTheDocument();
  });

  it('запрос, вставший на паузу без сети, - тоже загрузка, а не «нет глав»', () => {
    // React Query v5: paused-запрос не isLoading и не error, данных нет.
    chaptersResult.data = undefined;
    chaptersResult.isLoading = false;

    render(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);

    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(screen.queryByText(NO_CHAPTERS)).not.toBeInTheDocument();
    expect(document.body.dataset.immersive).toBeUndefined();
  });

  it('первая глава держится до любого клика: вставка пролога не подменяет текст', async () => {
    const { rerender } = render(
      <BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />
    );
    await findHeading('Акт первый');

    chaptersResult.data = {
      items: [chapter('c0', 1, 'Пролог', '<p>Пролог</p>'), ...draftChapters.items],
    };
    rerender(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);

    expect(heading('Акт первый')).toBeInTheDocument();
    expect(screen.getByText('Глава 2 из 3')).toBeInTheDocument();
  });

  it('версия без глав показывает «нет глав», а не ошибку', async () => {
    chaptersResult.data = { items: [] };

    render(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);

    expect(await screen.findByText(NO_CHAPTERS)).toBeInTheDocument();
    expect(screen.queryByText(LOAD_ERROR)).not.toBeInTheDocument();
  });

  it('отказ первой загрузки глав показывает ошибку и путь назад в редактор', () => {
    chaptersResult.data = undefined;
    chaptersResult.error = new Error('Network down');

    render(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor={false} />);

    expect(screen.getByText(LOAD_ERROR)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Edit Version' }));
    expect(push).toHaveBeenCalledWith('/admin/ru/books/versions/v1');
  });

  it('отказ загрузки версии - тоже ошибка, а не читалка без названия', () => {
    versionResult.data = undefined;
    versionResult.error = new ApiError({ message: 'Internal error', statusCode: 500 });

    render(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);

    expect(screen.getByText(SERVER_ERROR)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    // На экране ошибки прокрутка страницы не блокируется: текст и кнопка могут не влезть.
    expect(document.body.dataset.immersive).toBeUndefined();
  });

  it('403 на главы (юрист) объясняет, что доступа к тексту нет', () => {
    chaptersResult.data = undefined;
    chaptersResult.error = new ApiError({ message: 'Forbidden', statusCode: 403 });

    render(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);

    expect(screen.getByText('Access denied. Insufficient permissions')).toBeInTheDocument();
  });

  it('отказ перезапроса не выбрасывает из уже показанного текста', async () => {
    chaptersResult.error = new Error('Network down');

    render(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);

    expect(await screen.findByText('Быть или не быть')).toBeInTheDocument();
  });

  it('стрелка «назад» закрывает вкладку, открытую редактором, а не грузит в ней второй редактор', async () => {
    render(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);

    fireEvent.click(await screen.findByRole('button', { name: 'Назад' }));

    expect(close).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it('если браузер не дал закрыть вкладку, «назад» ведёт в редактор', async () => {
    close.mockImplementationOnce(() => undefined);
    render(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);

    fireEvent.click(await screen.findByRole('button', { name: 'Назад' }));

    expect(close).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('/admin/ru/books/versions/v1');
  });

  it('предпросмотр по вставленной ссылке «назад» ведёт в редактор, а не закрывает вкладку', async () => {
    render(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor={false} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Назад' }));

    expect(close).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith('/admin/ru/books/versions/v1');
  });

  it('версию перечитывает при возврате на вкладку: публикация в редакторе снимает плашку', () => {
    render(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);

    expect(useBookVersionSpy).toHaveBeenCalledWith(
      'v1',
      expect.objectContaining({ staleTime: 0, refetchOnWindowFocus: true })
    );
  });

  it('страница блокирует прокрутку под читалкой и отпускает её при уходе', async () => {
    const { unmount } = render(
      <BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />
    );
    await findHeading('Акт первый');

    expect(document.body.dataset.immersive).toBe('true');

    unmount();

    expect(document.body.dataset.immersive).toBeUndefined();
  });

  it('после удаления текущей главы предпросмотр держится за показанную соседнюю', async () => {
    const three = {
      items: [...draftChapters.items, chapter('c3', 3, 'Акт третий', '<p>Третий</p>')],
    };
    chaptersResult.data = three;
    const { rerender } = render(
      <BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Следующая глава' }));
    expect(heading('Акт второй')).toBeInTheDocument();

    // Удалили «Акт второй» - на его месте «Акт третий».
    chaptersResult.data = { items: [three.items[0], three.items[2]] };
    rerender(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);
    expect(heading('Акт третий')).toBeInTheDocument();

    // Потом вставили главу в начало - на экране остаётся «Акт третий».
    chaptersResult.data = {
      items: [chapter('c0', 1, 'Пролог', '<p>Пролог</p>'), three.items[0], three.items[2]],
    };
    rerender(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);
    expect(heading('Акт третий')).toBeInTheDocument();
  });

  it('удаление главы после вставок перед ней ведёт к её соседу, а не на старый номер', async () => {
    const three = {
      items: [...draftChapters.items, chapter('c3', 3, 'Акт третий', '<p>Третий</p>')],
    };
    chaptersResult.data = three;
    const { rerender } = render(
      <BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Следующая глава' }));
    expect(heading('Акт второй')).toBeInTheDocument();

    const prologue = [1, 2, 3].map((n) => chapter('p' + n, n, 'Пролог ' + n, '<p>П' + n + '</p>'));
    chaptersResult.data = { items: [...prologue, ...three.items] };
    rerender(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);
    expect(heading('Акт второй')).toBeInTheDocument();

    chaptersResult.data = { items: [...prologue, three.items[0], three.items[2]] };
    rerender(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);
    expect(heading('Акт третий')).toBeInTheDocument();
  });

  it('пока грузится версия, читалки нет', () => {
    versionResult.data = undefined;
    versionResult.isLoading = true;

    render(<BookVersionPreviewClient lang="ru" versionId="v1" openedFromEditor />);

    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });
});

describe('Import JSON на странице версии (T242)', () => {
  afterEach(() => {
    pageHold.holdFormReads = false;
    pageHold.settledVersion = undefined;
  });

  it('страница передаёт форме версию из перечитывания: `settledVersion` (T242)', () => {
    const settled = { id: 'v-settled' };
    pageHold.settledVersion = settled;
    render(<EditBookVersionPage />);
    expect(formProps.settledVersion).toBe(settled);
  });

  it('запись ответила, а перечитывание идёт: импорт выключен до конца удержания формы', () => {
    pageHold.holdFormReads = true;
    render(<EditBookVersionPage />);
    expect(screen.getByRole('button', { name: 'Import JSON' })).toBeDisabled();
  });

  it('удержания нет - импорт доступен', () => {
    render(<EditBookVersionPage />);
    expect(screen.getByRole('button', { name: 'Import JSON' })).toBeEnabled();
  });
});

describe('Кнопка Preview на странице версии', () => {
  const open = vi.fn();

  beforeEach(() => {
    open.mockClear();
    editedVersion.type = 'text';
    vi.stubGlobal('open', open);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('открывает предпросмотр этой версии в новой вкладке', () => {
    render(<EditBookVersionPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));

    expect(open).toHaveBeenCalledWith(
      '/admin/es/books/versions/version-42/preview?from=editor',
      '_blank'
    );
    // Без `noopener`: вкладку с opener «назад» предпросмотра закроет в любом браузере.
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0]).toHaveLength(2);
  });

  it.each(['audio', 'referral'])('у %s-версии кнопки нет: текста для читалки там нет', (type) => {
    editedVersion.type = type;

    render(<EditBookVersionPage />);

    expect(screen.queryByRole('button', { name: 'Preview' })).not.toBeInTheDocument();
  });
});

describe('Кнопка Compare Models на странице версии (F05-3)', () => {
  beforeEach(() => {
    push.mockClear();
    editedVersion.type = 'text';
    sessionResult.data = { user: { roles: ['admin'] } };
    sessionResult.status = 'authenticated';
  });

  it('admin видит кнопку и попадает на экран сравнения этой версии', () => {
    render(<EditBookVersionPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Compare Models' }));

    expect(push).toHaveBeenCalledWith('/admin/es/books/versions/version-42/translation-compare');
  });

  it('у версии любого типа кнопка есть: исходник проверяет экран (С1)', () => {
    editedVersion.type = 'audio';

    render(<EditBookVersionPage />);

    expect(screen.getByRole('button', { name: 'Compare Models' })).toBeInTheDocument();
  });

  it.each([
    ['content_manager', { user: { roles: ['content_manager'] } }, 'authenticated'],
    ['lawyer', { user: { roles: ['lawyer'] } }, 'authenticated'],
    ['сессия ещё грузится', { user: { roles: ['admin'] } }, 'loading'],
    [
      'сессия с ошибкой обновления',
      { user: { roles: ['admin'] }, error: 'RefreshFailed' },
      'authenticated',
    ],
  ])('%s — кнопки нет', (_, data, status) => {
    sessionResult.data = data;
    sessionResult.status = status;

    render(<EditBookVersionPage />);

    expect(screen.queryByRole('button', { name: 'Compare Models' })).not.toBeInTheDocument();
  });
});

describe('Перевод книги на странице версии (F05-7; экран перевода отдельной страницей)', () => {
  beforeEach(() => {
    sessionResult.data = { user: { roles: ['admin'] } };
    sessionResult.status = 'authenticated';
    push.mockClear();
  });

  it('admin видит кнопку «Translation» — она ведёт на экран перевода версии; блока хода над вкладками нет', () => {
    render(<EditBookVersionPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Translation' }));
    expect(push).toHaveBeenCalledWith('/admin/es/books/versions/version-42/translation');
    expect(
      screen.queryByRole('button', { name: /Translate to other languages/ })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Translation run' })).not.toBeInTheDocument();
  });

  it.each([
    ['content_manager', { user: { roles: ['content_manager'] } }, 'authenticated'],
    ['lawyer', { user: { roles: ['lawyer'] } }, 'authenticated'],
    ['сессия ещё грузится', { user: { roles: ['admin'] } }, 'loading'],
    [
      'сессия с ошибкой обновления',
      { user: { roles: ['admin'] }, error: 'RefreshFailed' },
      'authenticated',
    ],
  ])('%s — кнопки экрана перевода нет', (_, data, status) => {
    sessionResult.data = data;
    sessionResult.status = status;

    render(<EditBookVersionPage />);

    expect(screen.queryByRole('button', { name: 'Translation' })).not.toBeInTheDocument();
  });
});

describe('Вкладки Summary и Analysis знают, что версия опубликована (T196)', () => {
  afterEach(() => {
    editedVersion.status = 'draft';
  });

  it.each([
    ['published', true],
    ['draft', false],
  ])('статус %s', (status, published) => {
    editedVersion.status = status;
    for (const key of Object.keys(tabPublished)) delete tabPublished[key];
    render(<EditBookVersionPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Summary' }));
    fireEvent.click(screen.getByRole('button', { name: 'Analysis' }));
    expect(tabPublished).toEqual({ summary: published, analysis: published });
  });
});

describe('Вкладка SEO получает данные страницы (F09-2)', () => {
  afterEach(() => {
    sessionResult.data = { user: { roles: ['admin'] } };
    sessionResult.status = 'authenticated';
  });

  it.each([
    ['admin', ['admin'], 'authenticated', true, true],
    ['content_manager', ['content_manager'], 'authenticated', false, true],
    ['lawyer', ['lawyer'], 'authenticated', false, false],
    ['сессия грузится', ['admin'], 'loading', false, null],
    [
      'admin с ошибкой обновления сессии',
      ['admin'],
      'authenticated',
      false,
      false,
      'RefreshFailed',
    ],
  ])(
    '%s: versionId и язык из адреса, права из сессии',
    async (_, roles, status, isAdmin, isEditor, error?: string) => {
      seoTabProps = null;
      sessionResult.data = { user: { roles }, ...(error ? { error } : {}) };
      sessionResult.status = status;
      render(<EditBookVersionPage />);
      expect(screen.queryByText('seo tab')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'SEO' }));
      await screen.findByText('seo tab');
      expect(seoTabProps as Record<string, unknown> | null).toMatchObject({
        versionId: 'version-42',
        lang: 'es',
        isAdmin,
        isEditor,
      });
      // `seoTabProps` пишет заглушка: сужение TS после `= null` его не видит.
      const props = seoTabProps as Record<string, unknown> | null;
      expect(props?.onUseMetaProposal).toBe(applySeoMetaProposal);
    }
  );
});

describe('Страница предпросмотра', () => {
  it('флаг «открыт редактором» берётся из адреса, который собирает кнопка Preview', async () => {
    const fromEditor = await BookVersionPreviewPage({
      params: Promise.resolve({ lang: 'ru', id: 'v1' }),
      searchParams: Promise.resolve({ from: 'editor' }),
    });
    const pasted = await BookVersionPreviewPage({
      params: Promise.resolve({ lang: 'ru', id: 'v1' }),
      searchParams: Promise.resolve({}),
    });

    expect(fromEditor.props).toMatchObject({ lang: 'ru', versionId: 'v1', openedFromEditor: true });
    expect(pasted.props.openedFromEditor).toBe(false);
  });
});
