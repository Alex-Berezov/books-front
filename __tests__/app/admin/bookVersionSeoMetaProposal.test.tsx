import { type ReactNode, useCallback, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { seoCoreQueryKeys } from '@/api/hooks/useSeoCore';
import { useBookVersionLogic } from '@/app/admin/[lang]/books/versions/[id]/useBookVersionLogic';
import { plainTextToHtml, seoProposalPrefill } from '@/components/admin/books/BookForm/seoPrefill';
import { useBookForm } from '@/components/admin/books/BookForm/useBookForm';
import type { BookFormData, BookFormPrefill } from '@/components/admin/books';
import type { BookDetailResponse, BookVersionDetail, SeoMetaProposal } from '@/types/api-schema';

/**
 * F09-6, решение `F09 | F09-6` Q2: «Use in form» поднимает предложение «Generate meta from core» в
 * состояние страницы версии и открывает Overview; форма заполнена, но не сохранена. Пишутся только
 * meta title, meta description и описание версии (`description` формы → `BookVersion.description`).
 */

const mocks = vi.hoisted(() => ({
  updateVersion: vi.fn<(versionId: string, data: unknown) => Promise<unknown>>(),
  createVersion: vi.fn<(vars: unknown) => Promise<{ id: string }>>(),
  upsertSeo: vi.fn<(vars: unknown) => Promise<unknown>>(),
  refetch: vi.fn<() => Promise<{ data: unknown }>>(),
  getBook: vi.fn<typeof import('@/api/endpoints/admin/books').getBook>(),
  version: undefined as unknown,
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn<() => void>() }) }));
vi.mock('notistack', () => ({ useSnackbar: () => ({ enqueueSnackbar: vi.fn<() => void>() }) }));
vi.mock('@/api/endpoints/admin/books', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getBook: mocks.getBook,
}));
vi.mock('@/api/endpoints/admin/bookVersions', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  updateBookVersion: mocks.updateVersion,
}));
vi.mock('@/api/hooks', async () => ({
  // Запись версии — настоящий хук: ядро SEO сбрасывает его `onSuccess`, проверяется ключ кэша.
  useUpdateBookVersion: (
    await vi.importActual<typeof import('@/api/hooks/useBookVersions')>(
      '@/api/hooks/useBookVersions'
    )
  ).useUpdateBookVersion,
  useAudioChapters: () => ({ data: undefined }),
  useBookVersion: () => ({
    data: mocks.version,
    error: null,
    isLoading: false,
    refetch: mocks.refetch,
  }),
  useCreateBookVersion: () => ({ mutateAsync: mocks.createVersion, isPending: false }),
  useUpsertVersionSeo: () => ({ mutateAsync: mocks.upsertSeo, isPending: false }),
}));

const AT = '2026-12-04T10:00:00.000Z';

const version: BookVersionDetail = {
  id: 'v1',
  bookId: 'b1',
  bookSlug: 'war-and-peace',
  slug: 'war-and-peace',
  language: 'en',
  title: 'War and Peace',
  author: 'Leo Tolstoy',
  type: 'text',
  isFree: true,
  status: 'draft',
  description: '<p>Old description.</p>',
  shortDescription: 'Old short description.',
  summaryShort: 'Old short summary.',
  seo: {
    id: 1,
    metaTitle: 'Old title',
    metaDescription: 'Old meta description',
    canonicalUrl: 'https://bibliaris.com/en/book/war-and-peace',
    robots: 'index, follow',
    ogTitle: 'Old OG title',
    ogDescription: 'Old OG description',
    createdAt: AT,
    updatedAt: AT,
  },
  createdAt: AT,
  updatedAt: AT,
};

/** The version after a JSON import wrote its meta and description. */
const imported: BookVersionDetail = {
  ...version,
  description: '<p>Imported description.</p>',
  seo: version.seo && {
    ...version.seo,
    metaTitle: 'Imported title',
    metaDescription: 'Imported meta description',
  },
};

const book: BookDetailResponse = {
  id: 'b1',
  slug: 'war-and-peace',
  createdAt: AT,
  updatedAt: AT,
  versions: [],
};

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const renderLogic = () => renderHook(() => useBookVersionLogic('v1'), { wrapper });

/** Every field of the form, as the form holds them for the version: a save sends a real form. */
const formData = (): BookFormData =>
  renderHook(() => useBookForm({ lang: 'en', initialData: version })).result.current.getValues();

/**
 * A successful write of the version (`useUpdateBookVersion`) re-reads four queries: the version,
 * its publication gate, the book lists and the SEO core of the version (L-005: exact count).
 */
const WRITE_INVALIDATIONS = 4;

/** How many times the SEO core of the version was re-read. */
const coreReads = (spy: { mock: { calls: unknown[][] } }) =>
  spy.mock.calls.filter(
    ([filters]) =>
      JSON.stringify((filters as { queryKey?: unknown } | undefined)?.queryKey) ===
      JSON.stringify(seoCoreQueryKeys.core('v1'))
  ).length;

const proposal: SeoMetaProposal = {
  metaTitle: 'War and Peace by Leo Tolstoy — summary',
  metaDescription: 'Read War and Peace: plot, characters & meaning.',
  description: 'Natasha <and> Pierre.\n\nA "second" paragraph & more.',
};

describe('«Use in form» of the meta proposal (F09-6)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client = new QueryClient();
    mocks.version = version;
    mocks.refetch.mockResolvedValue({ data: version });
    mocks.updateVersion.mockResolvedValue({});
    mocks.upsertSeo.mockResolvedValue({});
    mocks.createVersion.mockResolvedValue({ id: 'v2' });
    mocks.getBook.mockResolvedValue(book);
  });

  it('opens Overview with the proposal in the page state and calls no save mutation', () => {
    const { result } = renderLogic();
    act(() => result.current.setActiveTab('seo'));
    act(() => result.current.applySeoMetaProposal(proposal));
    expect(result.current.activeTab).toBe('overview');
    expect(result.current.formPrefill).toEqual({
      seoMetaTitle: proposal.metaTitle,
      seoMetaDescription: proposal.metaDescription,
      description: '<p>Natasha &lt;and&gt; Pierre.</p><p>A "second" paragraph &amp; more.</p>',
    });
    expect(mocks.updateVersion).not.toHaveBeenCalled();
    expect(mocks.upsertSeo).not.toHaveBeenCalled();
  });

  it('the form shows the proposal over the version and touches nothing else', () => {
    const prefill = seoProposalPrefill(proposal);
    const { result } = renderHook(() => useBookForm({ lang: 'en', initialData: version, prefill }));
    const v = result.current.getValues();
    expect(v.seoMetaTitle).toBe(proposal.metaTitle);
    expect(v.seoMetaDescription).toBe(proposal.metaDescription);
    expect(v.description).toBe(prefill.description);
    // Короткое описание, краткий пересказ, slug, canonical, robots, OG — как были.
    expect(v.shortDescription).toBe('Old short description.');
    expect(v.summaryShort).toBe('Old short summary.');
    expect(v.bookSlug).toBe('war-and-peace');
    expect(v.seoCanonicalUrl).toBe('https://bibliaris.com/en/book/war-and-peace');
    expect(v.seoRobots).toBe('index, follow');
    expect(v.seoOgTitle).toBe('Old OG title');
    expect(v.seoOgDescription).toBe('Old OG description');
  });

  // Импорт JSON записал свои мету и описание и снял предложение со страницы (`formPrefill: null`):
  // в форме перечитанные значения, а не устаревшее предложение.
  it('Use in form, then a JSON import: the form shows the imported values', () => {
    const { result, rerender } = renderHook(
      ({
        initialData,
        prefill,
      }: {
        initialData: BookVersionDetail;
        prefill: BookFormPrefill | null;
      }) => useBookForm({ lang: 'en', initialData, prefill }),
      {
        initialProps: {
          initialData: version,
          prefill: seoProposalPrefill(proposal) as BookFormPrefill | null,
        },
      }
    );
    expect(result.current.getValues('seoMetaTitle')).toBe(proposal.metaTitle);
    // OG-поля, которые форма иначе синхронизирует с метой, предложение не трогает.
    expect(result.current.getValues('seoOgTitle')).toBe('Old OG title');
    expect(result.current.getValues('seoOgDescription')).toBe('Old OG description');
    rerender({ initialData: imported, prefill: null });
    expect(result.current.getValues('seoMetaTitle')).toBe('Imported title');
    expect(result.current.getValues('seoMetaDescription')).toBe('Imported meta description');
    expect(result.current.getValues('description')).toBe('<p>Imported description.</p>');
  });

  it('a new «Use in form» over the same version is put into the form', () => {
    const first = seoProposalPrefill(proposal);
    const { result, rerender } = renderHook(
      ({ prefill }) => useBookForm({ lang: 'en', initialData: version, prefill }),
      { initialProps: { prefill: first } }
    );
    const second = seoProposalPrefill({ ...proposal, metaTitle: 'Another title' });
    rerender({ prefill: second });
    expect(result.current.getValues('seoMetaTitle')).toBe('Another title');
    // Решение Q2: в смонтированной форме синхронизация OG с метой уже подписана — предложение
    // её не запускает, OG и Twitter остаются как были.
    expect(result.current.getValues('seoOgTitle')).toBe('Old OG title');
    expect(result.current.getValues('seoOgDescription')).toBe('Old OG description');
  });

  /**
   * The page as it holds the proposal (`useBookVersionLogic`): «Use in form» put it in its state,
   * the form reports a re-read that already holds it (`onPrefillCleared`).
   */
  const renderPage = () => {
    const onCleared = vi.fn<() => void>();
    const usePage = ({ initialData }: { initialData: BookVersionDetail }) => {
      const [prefill, setPrefill] = useState<BookFormPrefill | null>(() =>
        seoProposalPrefill(proposal)
      );
      const clear = useCallback(() => {
        onCleared();
        setPrefill(null);
      }, []);
      const form = useBookForm({ lang: 'en', initialData, prefill, onPrefillCleared: clear });
      return { form, prefill };
    };
    const page = renderHook(usePage, { initialProps: { initialData: version } });
    return { ...page, onCleared };
  };

  /** The form holds the proposal over the version, as changed fields. */
  const expectProposalInForm = (form: ReturnType<typeof useBookForm>) => {
    const prefill = seoProposalPrefill(proposal);
    expect(form.getValues('seoMetaTitle')).toBe(proposal.metaTitle);
    expect(form.getValues('seoMetaDescription')).toBe(proposal.metaDescription);
    expect(form.getValues('description')).toBe(prefill.description);
    expect(form.getFieldState('seoMetaTitle').isDirty).toBe(true);
  };

  // «Update Version»: запись версии сбросила её кэш, версия перечиталась, пока мета ещё летит —
  // в перечитанной уже новое описание, но старая мета. Предложение не теряется молча: оно снова
  // в форме, страница его держит (мета может упасть — редактор сохранит ещё раз).
  it('a re-read before the meta is written keeps the proposal in the form and in the page', () => {
    const { result, rerender, onCleared } = renderPage();
    expectProposalInForm(result.current.form);
    const descriptionOnly: BookVersionDetail = {
      ...version,
      description: seoProposalPrefill(proposal).description ?? '',
    };
    rerender({ initialData: descriptionOnly });
    expect(onCleared).not.toHaveBeenCalled();
    expect(result.current.prefill).toEqual(seoProposalPrefill(proposal));
    expectProposalInForm(result.current.form);
  });

  // Правка руками после «Use in form» (и набранное, пока идёт сохранение): перечитанная версия, ещё
  // не хранящая предложения, возвращает в форму правку редактора, а не текст модели (круги 6-7).
  it('a re-read keeps the hand edits of the proposed fields, not the raw proposal', () => {
    const { result, rerender, onCleared } = renderPage();
    act(() => {
      result.current.form.setValue('seoMetaTitle', 'Hand title');
      result.current.form.setValue('description', '<p>Edited by hand.</p>');
    });
    rerender({ initialData: { ...version, description: '<p>Edited by hand.</p>' } });
    expect(onCleared).not.toHaveBeenCalled();
    expect(result.current.form.getValues('seoMetaTitle')).toBe('Hand title');
    expect(result.current.form.getValues('description')).toBe('<p>Edited by hand.</p>');
    expect(result.current.form.getValues('seoMetaDescription')).toBe(proposal.metaDescription);
  });

  // Категории или теги сменили на Overview до сохранения: версия перечитана со старой метой —
  // предложение остаётся в форме, перечитанное поле — из версии.
  it('a category change before the save keeps the proposal in the form', () => {
    const { result, rerender, onCleared } = renderPage();
    rerender({ initialData: { ...version, primaryCategoryId: 'c2' } });
    expect(onCleared).not.toHaveBeenCalled();
    expect(result.current.prefill).not.toBeNull();
    expectProposalInForm(result.current.form);
    expect(result.current.form.getValues('primaryCategoryId')).toBe('c2');
    // OG и Twitter предложение не трогает и при повторном наложении (Q2).
    expect(result.current.form.getValues('seoOgTitle')).toBe('Old OG title');
    expect(result.current.form.getValues('seoOgDescription')).toBe('Old OG description');
  });

  // Версия перечитана уже со всеми значениями предложения (записаны): страница сбрасывает его,
  // и новое монтирование формы (вкладки размонтируются) не подставляет его второй раз.
  it('a re-read that holds every proposed value drops it; a new mount does not apply it again', () => {
    const { result, rerender, onCleared } = renderPage();
    const prefill = seoProposalPrefill(proposal);
    const saved: BookVersionDetail = {
      ...version,
      description: prefill.description ?? '',
      seo: version.seo && {
        ...version.seo,
        metaTitle: prefill.seoMetaTitle ?? '',
        metaDescription: prefill.seoMetaDescription ?? '',
      },
    };
    rerender({ initialData: saved });
    expect(onCleared).toHaveBeenCalledTimes(1);
    expect(result.current.prefill).toBeNull();
    expect(result.current.form.getValues('seoMetaTitle')).toBe(proposal.metaTitle);
    // Значения пришли из версии, а не из предложения: поле не изменено.
    expect(result.current.form.getFieldState('seoMetaTitle').isDirty).toBe(false);
    // Форму размонтировали и смонтировали заново с тем, что держит страница; версию с тем же
    // заголовком, но другой метой перечитали — в форме перечитанное, предложения нет.
    const later: BookVersionDetail = {
      ...saved,
      seo: saved.seo && { ...saved.seo, metaTitle: 'Edited later' },
    };
    const remount = renderHook(() =>
      useBookForm({ lang: 'en', initialData: later, prefill: result.current.prefill })
    );
    expect(remount.result.current.getValues('seoMetaTitle')).toBe('Edited later');
  });

  it('the page drops the proposal when the form reports it wiped', () => {
    const { result } = renderLogic();
    act(() => result.current.applySeoMetaProposal(proposal));
    act(() => result.current.clearFormPrefill());
    expect(result.current.formPrefill).toBeNull();
  });

  it('a JSON import drops the proposal from the page state', async () => {
    const { result } = renderLogic();
    act(() => result.current.applySeoMetaProposal(proposal));
    expect(result.current.formPrefill).not.toBeNull();
    await act(async () => {
      await result.current.handleImportJson(
        JSON.stringify({ translations: { en: { metaTitle: 'Imported title' } } })
      );
    });
    expect(mocks.upsertSeo).toHaveBeenCalledTimes(1);
    expect(result.current.formPrefill).toBeNull();
  });

  // Импорт переписал описание текущей версии: `usage` ключей main_description пересчитан.
  it('a JSON import over an existing version re-reads its SEO core', async () => {
    mocks.getBook.mockResolvedValue({ ...book, versions: [{ id: 'v1', language: 'en' }] } as never);
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderLogic();
    await act(async () => {
      await result.current.handleImportJson(
        JSON.stringify({ translations: { en: { description: 'Imported.' } } })
      );
    });
    expect(mocks.updateVersion).toHaveBeenCalledTimes(1);
    expect(mocks.updateVersion.mock.calls[0]?.[0]).toBe('v1');
    expect(invalidate).toHaveBeenCalledTimes(WRITE_INVALIDATIONS);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: seoCoreQueryKeys.core('v1') });
    expect(coreReads(invalidate)).toBe(1);
  });

  it('a skipped step (null in the proposal) leaves its field as it was', () => {
    const prefill: BookFormPrefill = seoProposalPrefill({
      metaTitle: null,
      metaDescription: null,
      description: 'Only the description.',
    });
    expect(prefill).toEqual({ description: '<p>Only the description.</p>' });
    const { result } = renderHook(() => useBookForm({ lang: 'en', initialData: version, prefill }));
    expect(result.current.getValues('seoMetaTitle')).toBe('Old title');
    expect(result.current.getValues('seoMetaDescription')).toBe('Old meta description');
    expect(result.current.getValues('description')).toBe('<p>Only the description.</p>');

    const metaOnly = seoProposalPrefill({ ...proposal, description: null });
    const form = renderHook(() =>
      useBookForm({ lang: 'en', initialData: version, prefill: metaOnly })
    );
    expect(form.result.current.getValues('description')).toBe('<p>Old description.</p>');
  });

  it('a save drops the proposal from the page state and re-reads the SEO core of the version only', async () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderLogic();
    act(() => result.current.applySeoMetaProposal(proposal));
    expect(result.current.formPrefill).not.toBeNull();
    const values = formData();
    await act(async () => {
      await result.current.handleSubmit({
        ...values,
        description: '<p>x</p>',
        seoMetaTitle: proposal.metaTitle ?? '',
      });
    });
    expect(result.current.formPrefill).toBeNull();
    expect(invalidate).toHaveBeenCalledTimes(WRITE_INVALIDATIONS);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: seoCoreQueryKeys.core('v1') });
    expect(coreReads(invalidate)).toBe(1);
    // Только ядро этой версии: ни ход ядра, ни ход меты.
    const seoKeys = invalidate.mock.calls
      .map(([filters]) => filters?.queryKey)
      .filter((key) => JSON.stringify(key).includes('seo'));
    expect(seoKeys).toEqual([seoCoreQueryKeys.core('v1')]);
  });

  // Описание записалось, мета следом упала: ядро всё равно перечитано — описание уже другое.
  it('the description is saved but the meta save fails: the core is re-read anyway', async () => {
    mocks.upsertSeo.mockRejectedValueOnce(new Error('500'));
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderLogic();
    const values = formData();
    await act(async () => {
      await result.current.handleSubmit({ ...values, description: '<p>x</p>' });
    });
    expect(mocks.upsertSeo).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledTimes(WRITE_INVALIDATIONS);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: seoCoreQueryKeys.core('v1') });
    expect(coreReads(invalidate)).toBe(1);
  });

  // «Use in form» нового хода, пока запись идёт: новое предложение не подменяется отправленным (круг 7).
  it('a new proposal taken while the save is in flight survives the save', async () => {
    let release: () => void = () => undefined;
    mocks.updateVersion.mockImplementationOnce(
      () => new Promise((resolve) => (release = () => resolve({})))
    );
    const { result } = renderLogic();
    act(() => result.current.applySeoMetaProposal(proposal));
    const values = formData();
    let saving: Promise<boolean> = Promise.resolve(true);
    act(() => {
      saving = result.current.handleSubmit({ ...values, seoMetaTitle: 'Hand title' });
    });
    // Запись версии ушла (mutationFn зовётся асинхронно) — теперь «Use in form» нового хода.
    await waitFor(() => expect(mocks.updateVersion).toHaveBeenCalledTimes(1));
    const next: SeoMetaProposal = {
      metaTitle: 'Newer title',
      metaDescription: null,
      description: null,
    };
    act(() => result.current.applySeoMetaProposal(next));
    await act(async () => {
      release();
      await saving;
    });
    expect(result.current.formPrefill).toEqual(seoProposalPrefill(next));
  });

  it('a refused save keeps the proposal and does not re-read the core', async () => {
    mocks.updateVersion.mockRejectedValueOnce(new Error('409'));
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderLogic();
    act(() => result.current.applySeoMetaProposal(proposal));
    const values = formData();
    await act(async () => {
      await result.current.handleSubmit(values);
    });
    expect(mocks.updateVersion).toHaveBeenCalledTimes(1);
    expect(result.current.formPrefill).toEqual(seoProposalPrefill(proposal));
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('plain text to the rich description: paragraphs, inner breaks, escaping', () => {
    expect(plainTextToHtml('One\nline.\n\n\n  Two  ')).toBe('<p>One line.</p><p>Two</p>');
    expect(plainTextToHtml('   ')).toBe('');
    // Кавычки остаются как есть: так их хранит бэкенд, и версия после записи совпадает с предложением.
    expect(plainTextToHtml('«A» "B" <i> & C')).toBe('<p>«A» "B" &lt;i&gt; &amp; C</p>');
  });
});
