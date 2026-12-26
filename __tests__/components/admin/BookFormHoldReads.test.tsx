import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BookForm } from '@/components/admin/books/BookForm/BookForm';
import { typedSince } from '@/components/admin/books/BookForm/typedAfterSave';
import { useBookForm } from '@/components/admin/books/BookForm/useBookForm';
import type { BookFormData, BookFormPrefill } from '@/components/admin/books';
import type { BookVersionDetail } from '@/types/api-schema';

/**
 * `T236`: пока идёт «Update Version» и перечитывание версии, перечитанная версия не ложится
 * в форму; после - один `reset`, а поля, набранные после нажатия, возвращаются. Запись упала -
 * в форме остаётся всё набранное. Серия записей кончилась - снимки снимаются.
 */

vi.mock('@/api/hooks/useAuthors', () => ({
  useAuthors: () => ({
    data: { items: [], pagination: { page: 1, limit: 0, total: 0, totalPages: 0 } },
  }),
  useAuthor: () => ({ data: undefined }),
}));
vi.mock('@/api/hooks/useCategories', () => ({ useCategories: () => ({ data: [] }) }));
vi.mock('@/api/hooks/useBooks', () => ({
  useThemes: () => ({
    data: { items: [], pagination: { page: 1, limit: 0, total: 0, totalPages: 0 } },
  }),
}));
vi.mock('@/components/common/RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange }: { value: string; onChange: (html: string) => void }) => (
    <textarea
      data-testid="rich-text"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));
vi.mock('@/lib/hooks/useSlugValidation', () => ({
  useSlugValidation: () => ({
    status: 'idle',
    isUnique: undefined,
    suggestedSlug: undefined,
    existingItem: undefined,
    reserved: undefined,
    validate: vi.fn(),
  }),
}));

const AT = '2026-12-18T10:00:00.000Z';

const makeVersion = (patch: Partial<BookVersionDetail> = {}): BookVersionDetail => ({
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
  description: '<p>Old</p>',
  createdAt: AT,
  updatedAt: AT,
  ...patch,
});

const seoOf = (patch: Partial<Omit<NonNullable<BookVersionDetail['seo']>, 'id'>>) => ({
  id: 1,
  createdAt: AT,
  updatedAt: AT,
  ...patch,
});

interface Props {
  initialData: BookVersionDetail;
  holdReads: boolean;
  importing?: boolean;
  settledVersion?: BookVersionDetail;
  prefill?: BookFormPrefill | null;
}

const setup = (initialData: BookVersionDetail, extra: Partial<Props> = {}) =>
  renderHook((props: Props) => useBookForm({ lang: 'en', ...props }), {
    initialProps: { initialData, holdReads: false, ...extra } as Props,
  });

type Hook = ReturnType<typeof setup>['result'];

const typeInto = (result: Hook, field: string, value: unknown) => {
  act(() => result.current.setValue(field as keyof BookFormData, value as never));
};

const saveStart = (result: Hook) => act(() => result.current.markSaveStart());
const saveEnd = (result: Hook, saved: boolean) => act(() => result.current.markSaveEnd(saved));

describe('форма версии: перечитывание во время записи (T236)', () => {
  it('перечитанная версия не ложится, пока идёт запись; после - один reset и набранное возвращается', () => {
    const v1 = makeVersion();
    const { result, rerender } = setup(v1);

    typeInto(result, 'title', 'Sent title');
    saveStart(result);
    typeInto(result, 'author', 'Typed after save');

    const v2 = makeVersion({ title: 'Sent title', description: '<p>New</p>' });
    rerender({ initialData: v2, holdReads: true });
    expect(result.current.getValues('author')).toBe('Typed after save');
    expect(result.current.getValues('description')).toBe('<p>Old</p>');

    saveEnd(result, true);
    rerender({ initialData: v2, holdReads: false });
    expect(result.current.getValues('author')).toBe('Typed after save');
    expect(result.current.getFieldState('author').isDirty).toBe(true);
    expect(result.current.getValues('title')).toBe('Sent title');
    expect(result.current.getValues('description')).toBe('<p>New</p>');
  });

  it('запись кончилась раньше, чем легла перечитанная версия: снимок доживает до неё (T242)', () => {
    const v1 = makeVersion();
    const { result, rerender } = setup(v1);

    typeInto(result, 'title', 'Sent title');
    saveStart(result);
    typeInto(result, 'author', 'Typed after save');
    const v2 = makeVersion({ title: 'Sent title (server)', description: '<p>New</p>' });
    // Перечитывание вернуло v2, а форма пока видит прежнюю версию.
    rerender({ initialData: v1, holdReads: true, settledVersion: v2 });
    saveEnd(result, true);
    rerender({ initialData: v1, holdReads: false, settledVersion: v2 });
    rerender({ initialData: v2, holdReads: false, settledVersion: v2 });

    expect(result.current.getValues('author')).toBe('Typed after save');
    expect(result.current.getValues('title')).toBe('Sent title (server)');
    expect(result.current.getFieldState('title').isDirty).toBe(false);
  });

  it('импорт кончился раньше, чем легла перечитанная версия: импорт побеждает набранное (T242)', () => {
    const v1 = makeVersion();
    const { result, rerender } = setup(v1);

    typeInto(result, 'author', 'Typed');
    rerender({ initialData: v1, holdReads: true, importing: true });
    const imported = makeVersion({ author: 'Imported' });
    rerender({ initialData: v1, holdReads: false, settledVersion: imported });
    rerender({ initialData: imported, holdReads: false, settledVersion: imported });

    expect(result.current.getValues('author')).toBe('Imported');
  });

  it('поле, которое редактор не менял после записи, берётся с сервера', () => {
    const { result, rerender } = setup(makeVersion());

    saveStart(result);
    rerender({ initialData: makeVersion({ title: 'Normalized by server' }), holdReads: true });
    saveEnd(result, true);
    rerender({ initialData: makeVersion({ title: 'Normalized by server' }), holdReads: false });

    expect(result.current.getValues('title')).toBe('Normalized by server');
  });

  it('правка элемента FAQ после записи возвращается: снимок не делит массивы с формой', () => {
    const { result, rerender } = setup(makeVersion({ faq: [{ question: 'Q', answer: 'A' }] }));

    saveStart(result);
    typeInto(result, 'faq.0.answer', 'Typed answer');
    const fresh = makeVersion({ faq: [{ question: 'Q', answer: 'A' }], updatedAt: 'later' });
    rerender({ initialData: fresh, holdReads: true });
    saveEnd(result, true);
    rerender({ initialData: fresh, holdReads: false });

    expect(result.current.getValues('faq.0.answer')).toBe('Typed answer');
  });

  it('запись версии прошла, SEO упало: набранное до записи остаётся поверх перечитанной версии', () => {
    const { result, rerender } = setup(makeVersion());

    typeInto(result, 'seoMetaTitle', 'Unsaved meta');
    saveStart(result);
    const reread = makeVersion({ updatedAt: 'later' });
    rerender({ initialData: reread, holdReads: true });
    saveEnd(result, false);
    rerender({ initialData: reread, holdReads: false });

    expect(result.current.getValues('seoMetaTitle')).toBe('Unsaved meta');
  });

  it('серия записей кончилась без перечитывания: снимок не достаётся следующему перечитыванию', () => {
    const v1 = makeVersion();
    const { result, rerender } = setup(v1);

    typeInto(result, 'title', 'Typed');
    saveStart(result);
    saveEnd(result, false);
    rerender({ initialData: v1, holdReads: false });
    rerender({ initialData: makeVersion({ author: 'Other admin' }), holdReads: false });

    expect(result.current.getValues('author')).toBe('Other admin');
  });

  it('две записи внахлёст: возврат поля к значению первой записи - набранное', () => {
    const { result, rerender } = setup(makeVersion());

    typeInto(result, 'author', 'First');
    saveStart(result);
    typeInto(result, 'author', 'Second');
    saveStart(result);
    typeInto(result, 'author', 'First');
    const reread = makeVersion({ author: 'Second' });
    rerender({ initialData: reread, holdReads: true });
    saveEnd(result, true);
    saveEnd(result, true);
    rerender({ initialData: reread, holdReads: false });

    expect(result.current.getValues('author')).toBe('First');
  });

  it('импорт JSON снимает снимок записи: версия после импорта побеждает', () => {
    const v1 = makeVersion();
    const { result, rerender } = setup(v1);

    saveStart(result);
    typeInto(result, 'author', 'Typed');
    rerender({ initialData: v1, holdReads: true, importing: true });
    saveEnd(result, true);
    rerender({ initialData: makeVersion({ author: 'Imported' }), holdReads: false });

    expect(result.current.getValues('author')).toBe('Imported');
  });

  it('без записи перечитывание обновляет форму сразу, а набранное остаётся (T242)', () => {
    const { result, rerender } = setup(makeVersion());

    typeInto(result, 'author', 'Typed');
    rerender({
      initialData: makeVersion({ author: 'Server', status: 'published', title: 'Server title' }),
      holdReads: false,
    });

    expect(result.current.getValues('author')).toBe('Typed');
    expect(result.current.getFieldState('author').isDirty).toBe(true);
    expect(result.current.getValues('title')).toBe('Server title');
  });

  it('OG, заполненный синхронизацией, идёт за набранным источником и не расходится с ним (T242)', () => {
    const { result, rerender } = setup(makeVersion());

    typeInto(result, 'seoMetaTitle', 'Typed meta');
    expect(result.current.getValues('seoOgTitle')).toBe('Typed meta');
    rerender({
      initialData: makeVersion({ status: 'published', seo: seoOf({ ogTitle: 'Server og' }) }),
      holdReads: false,
    });

    expect(result.current.getValues('seoMetaTitle')).toBe('Typed meta');
    expect(result.current.getValues('seoOgTitle')).toBe('Typed meta');
  });

  it.each([
    ['seoMetaTitle', 'seoOgTitle'],
    ['seoMetaDescription', 'seoOgDescription'],
    ['coverImageUrl', 'seoOgImageUrl'],
    ['coverAlt', 'seoOgImageAlt'],
  ])('набран %s - %s идёт за ним, а не за сервером (T242)', (source, og) => {
    const { result, rerender } = setup(makeVersion());

    typeInto(result, source, 'typed value');
    expect(result.current.getValues(og as keyof BookFormData)).toBe('typed value');
    rerender({ initialData: makeVersion({ status: 'published' }), holdReads: false });

    expect(result.current.getValues(og as keyof BookFormData)).toBe('typed value');
  });

  it('OG записан синхронизацией, а источник не набран: берётся с сервера (T242)', () => {
    const { result, rerender } = setup(makeVersion());

    typeInto(result, 'seoOgDescription', 'written by sync');
    rerender({
      initialData: makeVersion({ status: 'published', seo: seoOf({ ogDescription: 'Server og' }) }),
      holdReads: false,
    });

    expect(result.current.getValues('seoOgDescription')).toBe('Server og');
  });

  it('OG, набранный руками, переживает перечитывание; нетронутый берётся с сервера (T242)', () => {
    const { result, rerender } = setup(makeVersion());

    // Живое поле ввода пишет с `shouldDirty`: так редактор отличается от синхронизации OG.
    act(() => result.current.setValue('seoOgTitle', 'Own og', { shouldDirty: true }));
    rerender({
      initialData: makeVersion({
        status: 'published',
        seo: seoOf({ ogTitle: 'Server og', ogDescription: 'Server og description' }),
      }),
      holdReads: false,
    });

    expect(result.current.getValues('seoOgTitle')).toBe('Own og');
    expect(result.current.getValues('seoOgDescription')).toBe('Server og description');
  });

  it('перечитывание не от записи не возвращает поле, которое редактор уже вернул к версии', () => {
    const { result, rerender } = setup(makeVersion());

    typeInto(result, 'author', 'Typed');
    typeInto(result, 'author', 'Leo Tolstoy');
    rerender({ initialData: makeVersion({ author: 'Server' }), holdReads: false });

    expect(result.current.getValues('author')).toBe('Server');
  });

  it('форма смонтирована заново посреди записи: набранное после возврата переживает перечитывание (T242)', () => {
    const v1 = makeVersion();
    // Первый экземпляр отправил запись и ушёл вместе с вкладкой Overview.
    const before = setup(v1);
    typeInto(before.result, 'title', 'Sent title');
    saveStart(before.result);
    before.unmount();

    // Новый экземпляр монтируется, пока запись ещё идёт: своих снимков у него нет.
    const { result, rerender } = setup(v1, { holdReads: true });
    expect(result.current.getValues('title')).toBe('War and Peace');

    typeInto(result, 'author', 'Typed after return');
    const saved = makeVersion({ description: '<p>New</p>' });
    rerender({ initialData: saved, holdReads: false });

    expect(result.current.getValues('author')).toBe('Typed after return');
    expect(result.current.getValues('description')).toBe('<p>New</p>');
  });

  it('после конца импорта набранное снова переживает перечитывание (T242)', () => {
    const v1 = makeVersion();
    const { result, rerender } = setup(v1);

    rerender({ initialData: v1, holdReads: true, importing: true });
    const imported = makeVersion({ author: 'Imported' });
    rerender({ initialData: imported, holdReads: false });
    expect(result.current.getValues('author')).toBe('Imported');

    typeInto(result, 'title', 'Typed after import');
    rerender({
      initialData: makeVersion({ author: 'Imported', status: 'published' }),
      holdReads: false,
    });

    expect(result.current.getValues('title')).toBe('Typed after import');
  });

  it('импорт кончился без новой версии: флаг не застревает, позднее перечитывание набранное не стирает (T242)', () => {
    const v1 = makeVersion();
    const { result, rerender } = setup(v1);

    typeInto(result, 'author', 'Typed');
    rerender({ initialData: v1, holdReads: true, importing: true });
    // Импорт кончился, перечитывание не принесло новой версии.
    rerender({ initialData: v1, holdReads: false });
    // Принятый предел: версия, пришедшая позже повтором запроса, набранное не стирает.
    rerender({ initialData: makeVersion({ author: 'Imported' }), holdReads: false });

    expect(result.current.getValues('author')).toBe('Typed');
  });

  it('страница сняла предложение меты, редактор набрал своё: своё остаётся (T242)', () => {
    const prefill: BookFormPrefill = { seoMetaTitle: 'Model title' };
    const { result, rerender } = setup(makeVersion(), { prefill });
    typeInto(result, 'seoMetaTitle', 'Editor title');

    rerender({ initialData: makeVersion({ updatedAt: 'later' }), holdReads: false, prefill: null });

    expect(result.current.getValues('seoMetaTitle')).toBe('Editor title');
  });

  it('страница сняла предложение меты: его значение не возвращается как набранное (T242)', () => {
    const prefill: BookFormPrefill = { seoMetaTitle: 'Model title' };
    const { result, rerender } = setup(makeVersion(), { prefill });
    expect(result.current.getValues('seoMetaTitle')).toBe('Model title');

    rerender({
      initialData: makeVersion({ updatedAt: 'later', status: 'published' }),
      holdReads: false,
      prefill: null,
    });

    expect(result.current.getValues('seoMetaTitle')).toBe('');
  });

  it('перечитана другая версия: набранное прежней в неё не переносится (T242)', () => {
    const { result, rerender } = setup(makeVersion());

    typeInto(result, 'author', 'Typed in EN');
    rerender({
      initialData: makeVersion({ id: 'v2', language: 'ru', author: 'Лев Толстой' }),
      holdReads: false,
    });

    expect(result.current.getValues('author')).toBe('Лев Толстой');
  });

  it('импорт после набранного: версия после импорта побеждает и без записи (T242)', () => {
    const v1 = makeVersion();
    const { result, rerender } = setup(v1);

    typeInto(result, 'author', 'Typed');
    rerender({ initialData: v1, holdReads: true, importing: true });
    rerender({ initialData: makeVersion({ author: 'Imported' }), holdReads: false });

    expect(result.current.getValues('author')).toBe('Imported');
  });

  it('форма смонтирована во время перечитывания: предложение меты переживает его конец', () => {
    const prefill: BookFormPrefill = { seoMetaTitle: 'Model title' };
    const { result, rerender } = setup(makeVersion(), { holdReads: true, prefill });
    expect(result.current.getValues('seoMetaTitle')).toBe('Model title');

    rerender({ initialData: makeVersion({ updatedAt: 'later' }), holdReads: false, prefill });

    expect(result.current.getValues('seoMetaTitle')).toBe('Model title');
  });
});

describe('BookForm: «Update Version» держит набранное до ответа страницы', () => {
  const client = new QueryClient();
  const ui = (initialData: BookVersionDetail, onSubmit: () => Promise<boolean>) => (
    <QueryClientProvider client={client}>
      <BookForm lang="en" initialData={initialData} onSubmit={onSubmit} holdReads={false} />
    </QueryClientProvider>
  );

  it('поле, набранное пока запись идёт, переживает перечитанную версию', async () => {
    let finish: (saved: boolean) => void = () => undefined;
    const onSubmit = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
    const { rerender } = render(ui(makeVersion(), onSubmit));

    fireEvent.click(screen.getByRole('button', { name: /update version/i }));
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByDisplayValue('War and Peace'), {
      target: { value: 'Typed while saving' },
    });

    rerender(ui(makeVersion({ updatedAt: 'later' }), onSubmit));
    expect(screen.getByDisplayValue('Typed while saving')).toBeInTheDocument();

    await act(async () => finish(true));
    expect(screen.getByDisplayValue('Typed while saving')).toBeInTheDocument();
  });

  it('запись не дошла: отправленное остаётся поверх перечитанной версии, удержание снимается', async () => {
    let finish: (saved: boolean) => void = () => undefined;
    const onSubmit = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
    const { rerender } = render(ui(makeVersion(), onSubmit));

    fireEvent.change(screen.getByDisplayValue('War and Peace'), {
      target: { value: 'Sent, not saved' },
    });
    fireEvent.click(screen.getByRole('button', { name: /update version/i }));
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    rerender(ui(makeVersion({ updatedAt: 'later' }), onSubmit));
    await act(async () => finish(false));
    expect(screen.getByDisplayValue('Sent, not saved')).toBeInTheDocument();

    rerender(ui(makeVersion({ author: 'Changed by another admin' }), onSubmit));
    expect(screen.getByDisplayValue('Changed by another admin')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Sent, not saved')).toBeInTheDocument();
  });
});

describe('typedSince', () => {
  it('год числом и строкой - одно значение', () => {
    const base = { firstPublishedYear: 1869 } as Partial<BookFormData>;
    const typed = { firstPublishedYear: '1869' } as unknown as Partial<BookFormData>;
    expect(typedSince(typed, [base])).toEqual([]);
  });

  it('ключи FAQ в другом порядке - не изменение', () => {
    const a = { faq: [{ question: 'q', answer: 'a' }] } as Partial<BookFormData>;
    const b = { faq: [{ answer: 'a', question: 'q' }] } as Partial<BookFormData>;
    expect(typedSince(b, [a])).toEqual([]);
  });

  it('пустая строка и отсутствующее значение - одно значение', () => {
    expect(typedSince({ coverAlt: '' }, [{ coverAlt: undefined }])).toEqual([]);
  });

  it('очистка поля, которого нет в снимке, - набранное (ключи из объединения)', () => {
    expect(typedSince({ title: 'A' }, [{ title: 'A', author: 'X' }])).toEqual(['author']);
  });

  it('значение, отличное от одного из двух снимков, набранное', () => {
    expect(typedSince({ title: 'B' }, [{ title: 'A' }, { title: 'B' }])).toEqual(['title']);
  });
});
