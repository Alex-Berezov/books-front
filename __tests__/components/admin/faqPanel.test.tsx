import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { faqQueryKeys } from '@/api/hooks/useBookFaq';
import { seoCoreQueryKeys } from '@/api/hooks/useSeoCore';
import {
  FAQ_DROP_REASON_TEXTS,
  faqDropText,
  FAQ_DRAFT_LOCKED_TEXT,
  faqItemErrorText,
  faqRunReplacesDrafts,
  faqKeywordPhrases,
  faqRefusalText,
  faqResultText,
  faqStepText,
  movedFaqIds,
  SEO_FAQ_RUN_BUILDING_TEXT,
} from '@/components/admin/books/SeoTab/faq.utils';
import { FaqPanel } from '@/components/admin/books/SeoTab/FaqPanel';
import { ApiError } from '@/types/api';
import type { BookFaqItem, FaqDropReason, FaqWrite } from '@/types/api-schema';

type FaqApi = typeof import('@/api/endpoints/admin/bookFaq');
type SeoCoreApi = typeof import('@/api/endpoints/admin/seoCore');

// Моки с типами настоящих вызовов: ответ не той формы ловит tsc.
const endpoints = vi.hoisted(() => ({
  list: vi.fn<FaqApi['getBookFaq']>(),
  create: vi.fn<FaqApi['createBookFaqItem']>(),
  update: vi.fn<FaqApi['updateBookFaqItem']>(),
  remove: vi.fn<FaqApi['deleteBookFaqItem']>(),
  reorder: vi.fn<FaqApi['reorderBookFaq']>(),
  read: vi.fn<FaqApi['markBookFaqItemRead']>(),
  runRead: vi.fn<SeoCoreApi['getFaqWrite']>(),
  estimate: vi.fn<SeoCoreApi['getFaqWriteEstimate']>(),
  start: vi.fn<SeoCoreApi['startFaqWrite']>(),
  discard: vi.fn<typeof import('@/api/endpoints/admin/content-draft').discardContentDraftRun>(),
}));

vi.mock('@/api/endpoints/admin/bookFaq', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getBookFaq: endpoints.list,
  createBookFaqItem: endpoints.create,
  updateBookFaqItem: endpoints.update,
  deleteBookFaqItem: endpoints.remove,
  reorderBookFaq: endpoints.reorder,
  markBookFaqItemRead: endpoints.read,
}));

vi.mock('@/api/endpoints/admin/seoCore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getFaqWrite: endpoints.runRead,
  getFaqWriteEstimate: endpoints.estimate,
  startFaqWrite: endpoints.start,
}));

vi.mock('@/api/endpoints/admin/content-draft', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  discardContentDraftRun: endpoints.discard,
}));

/**
 * F09-7: раздел «Main — FAQ» вкладки «SEO» — пары версии для редактора (Admin и CM), ход
 * «Write FAQ» только админу, «Mark as read» только у черновика, ручное добавление до 12 пар, порядок
 * полным набором id.
 */

const AT = '2026-12-06T10:00:00.000Z';

const item = (id: string, over: Partial<BookFaqItem> = {}): BookFaqItem => ({
  id,
  position: 0,
  question: `Question ${id}?`,
  answer: `Answer ${id}.`,
  isSpoiler: false,
  status: 'read',
  origin: 'editor',
  keywordIds: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const faqRun = (over: Partial<FaqWrite> = {}): FaqWrite => ({
  id: 'f1',
  bookVersionId: 'v1',
  status: 'ready',
  language: 'en',
  failedReason: null,
  operation: {
    id: 'op1',
    kind: 'draft',
    status: 'active',
    pauseReason: null,
    bookVersionId: 'v1',
    limitUsd: '0.10000000',
    reservedUsd: '0.00000000',
    spentUsd: '0.00420000',
    createdAt: AT,
    updatedAt: AT,
  },
  steps: [
    { name: 'write', status: 'done', note: null },
    { name: 'review', status: 'done', note: null },
    { name: 'save', status: 'done', note: null },
  ],
  written: 3,
  dropped: [],
  costUsd: '0.00420000',
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

/** Keywords of `main_faq` the tab passes from the loaded core. */
const KEYWORDS = [
  { id: 'k1', phrase: 'who is stolz' },
  { id: 'k2', phrase: 'oblomov ending' },
];

const refusal = (code: string) =>
  new ApiError({ message: 'refused', statusCode: 409, data: { code } });

describe('faq texts', () => {
  it('the 409 of the estimate and the start read in words; other codes — the shared table', () => {
    expect(faqRefusalText(refusal('SEO_FAQ_NO_KEYWORDS'))).toBe(
      'The "Main — FAQ" section is empty: add keywords to it or build the SEO core.'
    );
    expect(faqRefusalText(refusal('SEO_FAQ_NO_SOURCE'))).toBe(
      'The version has neither a summary nor an analysis: answers rest only on them, write one first.'
    );
    expect(faqRefusalText(refusal('DRAFT_IN_PROGRESS'))).toBe(
      'A draft of this kind is already being built.'
    );
  });

  it('every drop reason has words; an unknown one shows as is', () => {
    const reasons = Object.keys(FAQ_DROP_REASON_TEXTS) as FaqDropReason[];
    expect(reasons).toHaveLength(13);
    for (const reason of reasons) {
      expect(faqDropText({ question: 'Q?', reason })).not.toContain(reason);
    }
    expect(faqDropText({ question: 'Q?', reason: 'QUOTE_NOT_VERBATIM' })).toBe(
      'Q? — the quote is not in the text word for word'
    );
    expect(faqDropText({ question: 'Q?', reason: 'NEW_CODE' as FaqDropReason })).toBe(
      'Q? — NEW_CODE'
    );
  });

  it('steps, notes and the result', () => {
    expect(faqStepText({ name: 'save', status: 'done', note: 'limit_full' })).toBe(
      'Save as draft: done — no room: the version already has 12 items'
    );
    expect(faqStepText({ name: 'review', status: 'skipped', note: 'none_passed' })).toBe(
      'Review: skipped — no item passed the checks'
    );
    expect(faqStepText({ name: 'write', status: 'pending', note: null }, true)).toBe(
      'Questions and answers (Main — FAQ): waiting — the run is paused, Continue resumes it'
    );
    expect(faqResultText(faqRun({ dropped: [{ question: 'Q?', reason: 'REVIEW_DOUBT' }] }))).toBe(
      'Written 3 draft items, 1 dropped, spent $0.0042.'
    );
    expect(
      faqResultText(faqRun({ status: 'failed', failedReason: 'SEO_FAQ_INVALID_RESPONSE' }))
    ).toBe('The FAQ run failed: the model answered out of form twice. Spent $0.0042.');
  });

  // F09-7b круг 3: сервер отказывает правке черновика модели во время хода - свой текст, не «12 пар».
  it('the 409 SEO_FAQ_RUN_BUILDING of an item edit says the run replaces drafts', () => {
    expect(faqItemErrorText(refusal('SEO_FAQ_RUN_BUILDING'))).toBe(SEO_FAQ_RUN_BUILDING_TEXT);
  });

  it('a 409 of an item edit names the limit; moving swaps two ids and keeps the set', () => {
    expect(faqItemErrorText(new ApiError({ message: 'x', statusCode: 409 }))).toBe(
      'The version already has 12 FAQ items: delete one first.'
    );
    const items = [item('a'), item('b'), item('c')];
    expect(movedFaqIds(items, 1, -1)).toEqual(['b', 'a', 'c']);
    expect(movedFaqIds(items, 1, 1)).toEqual(['a', 'c', 'b']);
    expect(movedFaqIds(items, 0, -1)).toEqual(['a', 'b', 'c']);
  });

  // Ревью F09-7b круг 1: 400 порядка — ход переписал пары, пока редактор двигал список.
  it('a 400 of a stale order reads in words; another 400 keeps the server text', () => {
    expect(
      faqItemErrorText(
        new ApiError({
          message: 'ids must list every FAQ item of the version exactly once',
          statusCode: 400,
        })
      )
    ).toBe('The list changed, reload and try again.');
    expect(faqItemErrorText(new ApiError({ message: 'question too long', statusCode: 400 }))).toBe(
      'question too long'
    );
  });

  it('keywords of an item read as phrases; an id gone from the section is left out', () => {
    expect(faqKeywordPhrases(['k2', 'gone', 'k1'], KEYWORDS)).toEqual([
      'oblomov ending',
      'who is stolz',
    ]);
    expect(faqKeywordPhrases(['k1'], [])).toEqual([]);
  });
});

describe('FaqPanel', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
  const renderPanel = (
    isAdmin: boolean,
    keywords: readonly { id: string; phrase: string }[] | null = KEYWORDS
  ) =>
    render(<FaqPanel versionId="v1" lang="en" isAdmin={isAdmin} keywords={keywords} />, {
      wrapper,
    });
  const fillNew = (question: string, answer: string) => {
    fireEvent.change(screen.getByLabelText('Question', { selector: '#seo-faq-new-question' }), {
      target: { value: question },
    });
    fireEvent.change(
      screen.getByLabelText('Answer (plain text, 1–4 sentences)', {
        selector: '#seo-faq-new-answer',
      }),
      { target: { value: answer } }
    );
  };
  const addForm = () => screen.getByRole('form', { name: 'Add an FAQ item' });

  beforeEach(() => {
    vi.clearAllMocks();
    client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    endpoints.list.mockResolvedValue([
      item('a', { status: 'read', origin: 'editor' }),
      item('b', { status: 'draft', origin: 'llm', isSpoiler: true }),
      item('c', { status: 'read', origin: 'llm' }),
    ]);
    endpoints.runRead.mockResolvedValue({ draft: null });
    endpoints.estimate.mockResolvedValue({
      keywords: 7,
      summaryChapters: 4,
      analysisBlocks: 2,
      calls: 4,
      stageUsd: '0.02000000',
      suggestedLimitUsd: '0.03000000',
    });
  });

  it('a content manager edits the items but sees no run and sends no run request', async () => {
    renderPanel(false);
    expect(await screen.findByTestId('seo-faq-list')).toBeTruthy();
    expect(screen.getByRole('heading').textContent).toBe('Main — FAQ (3 of 12)');
    expect(screen.queryByRole('button', { name: 'Write FAQ' })).toBeNull();
    expect(screen.queryByTestId('seo-faq-run')).toBeNull();
    expect(endpoints.runRead).not.toHaveBeenCalled();
    expect(endpoints.estimate).not.toHaveBeenCalled();
    expect(button('Add item')).toBeTruthy();
  });

  it('an admin sees «Write FAQ»; the 409 of an empty main_faq reads in words', async () => {
    endpoints.estimate.mockRejectedValue(refusal('SEO_FAQ_NO_KEYWORDS'));
    renderPanel(true);
    await waitFor(() => expect(button('Write FAQ').disabled).toBe(false));
    expect(endpoints.runRead).toHaveBeenCalledWith('v1');
    fireEvent.click(button('Write FAQ'));
    await waitFor(() =>
      expect(screen.getByRole('dialog').textContent).toContain('The "Main — FAQ" section is empty')
    );
    expect(button('Start').disabled).toBe(true);
    expect(endpoints.start).not.toHaveBeenCalled();
  });

  it('a finished run lists the dropped items with their reasons', async () => {
    endpoints.runRead.mockResolvedValue({
      draft: faqRun({ dropped: [{ question: 'Who wins?', reason: 'FACT_UNSUPPORTED' }] }),
    });
    renderPanel(true);
    expect((await screen.findByTestId('seo-faq-dropped')).textContent).toContain(
      'Who wins? — a fact outside the text and outside checked sources'
    );
  });

  it('status is visible; «Mark as read» only at a draft, and it re-reads the list', async () => {
    endpoints.read.mockResolvedValue(item('b', { status: 'read' }));
    renderPanel(false);
    const draft = await screen.findByTestId('seo-faq-item-b');
    const read = screen.getByTestId('seo-faq-item-a');
    expect(within(draft).getByTestId('seo-faq-status').textContent).toBe('draft — not on the site');
    expect(within(read).getByTestId('seo-faq-status').textContent).toBe('read — on the site');
    expect(within(read).queryByRole('button', { name: /Mark item .* as read/ })).toBeNull();
    expect(within(screen.getByTestId('seo-faq-item-c')).queryByText('Mark as read')).toBeNull();
    expect(screen.getAllByRole('button', { name: /Mark item .* as read/ })).toHaveLength(1);
    expect(within(draft).getByRole('button', { name: 'Mark item 2 as read' }).textContent).toBe(
      'Mark as read'
    );
    // Ответ — простой текст: HTML не рендерится.
    expect(within(draft).getByText('Answer b.')).toBeTruthy();

    const reads = endpoints.list.mock.calls.length;
    fireEvent.click(within(draft).getByRole('button', { name: 'Mark item 2 as read' }));
    await waitFor(() => expect(endpoints.read).toHaveBeenCalledWith('b'));
    await waitFor(() => expect(endpoints.list.mock.calls.length).toBeGreaterThan(reads));
  });

  it('Up and Down send the full set of ids in the new order', async () => {
    endpoints.reorder.mockResolvedValue([]);
    renderPanel(false);
    await screen.findByTestId('seo-faq-list');
    expect(button('Move item 1 up').disabled).toBe(true);
    expect(button('Move item 3 down').disabled).toBe(true);
    fireEvent.click(button('Move item 3 up'));
    await waitFor(() => expect(endpoints.reorder).toHaveBeenCalledTimes(1));
    expect(endpoints.reorder).toHaveBeenCalledWith('v1', { ids: ['a', 'c', 'b'] });
    fireEvent.click(button('Move item 1 down'));
    await waitFor(() => expect(endpoints.reorder).toHaveBeenCalledTimes(2));
    expect(endpoints.reorder).toHaveBeenLastCalledWith('v1', { ids: ['b', 'a', 'c'] });
  });

  it('adding is off at 12 items and says why', async () => {
    endpoints.list.mockResolvedValue(Array.from({ length: 12 }, (_, i) => item(`i${i}`)));
    renderPanel(false);
    await screen.findByTestId('seo-faq-list');
    fireEvent.change(screen.getByLabelText('Question', { selector: '#seo-faq-new-question' }), {
      target: { value: 'New?' },
    });
    fireEvent.change(
      screen.getByLabelText('Answer (plain text, 1–4 sentences)', {
        selector: '#seo-faq-new-answer',
      }),
      { target: { value: 'Yes.' } }
    );
    expect(button('Add item').disabled).toBe(true);
    expect(screen.getByText(/already has 12 items: delete one to add another/)).toBeTruthy();
  });

  it('a manual item is sent trimmed; with 11 items adding is on', async () => {
    endpoints.list.mockResolvedValue(Array.from({ length: 11 }, (_, i) => item(`i${i}`)));
    endpoints.create.mockResolvedValue(item('new'));
    renderPanel(false);
    await screen.findByTestId('seo-faq-list');
    fireEvent.change(screen.getByLabelText('Question', { selector: '#seo-faq-new-question' }), {
      target: { value: ' New? ' },
    });
    fireEvent.change(
      screen.getByLabelText('Answer (plain text, 1–4 sentences)', {
        selector: '#seo-faq-new-answer',
      }),
      { target: { value: 'Yes.' } }
    );
    fireEvent.click(button('Add item'));
    await waitFor(() => expect(endpoints.create).toHaveBeenCalledTimes(1));
    expect(endpoints.create).toHaveBeenCalledWith('v1', {
      question: 'New?',
      answer: 'Yes.',
      isSpoiler: false,
      keywordIds: [],
    });
  });

  it('edit sends question, answer and the spoiler mark', async () => {
    endpoints.update.mockResolvedValue(item('a'));
    endpoints.remove.mockResolvedValue(undefined);
    renderPanel(false);
    const row = await screen.findByTestId('seo-faq-item-a');
    fireEvent.click(within(row).getByRole('button', { name: 'Edit' }));
    fireEvent.change(within(row).getByLabelText('Answer (plain text, 1–4 sentences)'), {
      target: { value: 'Changed.' },
    });
    fireEvent.click(within(row).getByLabelText('Spoiler: shown folded on the site'));
    fireEvent.click(within(row).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(endpoints.update).toHaveBeenCalledTimes(1));
    expect(endpoints.update).toHaveBeenCalledWith('a', {
      question: 'Question a?',
      answer: 'Changed.',
      isSpoiler: true,
    });
  });

  // Ревью F09-7b круг 2: удаление подтверждается общим окном; пара read уходит и со страницы книги.
  it('delete of a read item asks in a dialog that names the book page', async () => {
    endpoints.remove.mockResolvedValue(undefined);
    renderPanel(false);
    await screen.findByTestId('seo-faq-list');
    fireEvent.click(button('Delete item 3'));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain(
      '«Question c?» is shown on the book page: once deleted, it disappears from the site.'
    );
    expect(endpoints.remove).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(endpoints.remove).toHaveBeenCalledWith('c'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('delete of a draft says it is not on the site; Cancel deletes nothing', async () => {
    renderPanel(false);
    await screen.findByTestId('seo-faq-list');
    fireEvent.click(button('Delete item 2'));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain(
      '«Question b?» is a draft and is not on the site: it is removed from the list.'
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(endpoints.remove).not.toHaveBeenCalled();
  });

  // Решение арбитра `F09 | F09-7b` В3: ключи main_faq выбираются в формах и видны в ряду.
  it('a manual item sends the chosen main_faq keywords', async () => {
    endpoints.create.mockResolvedValue(item('new'));
    renderPanel(false);
    await screen.findByTestId('seo-faq-list');
    fillNew('New?', 'Yes.');
    fireEvent.click(within(addForm()).getByLabelText('oblomov ending'));
    fireEvent.click(button('Add item'));
    await waitFor(() => expect(endpoints.create).toHaveBeenCalledTimes(1));
    expect(endpoints.create).toHaveBeenCalledWith('v1', {
      question: 'New?',
      answer: 'Yes.',
      isSpoiler: false,
      keywordIds: ['k2'],
    });
  });

  it('a row shows the phrases of its keywords and leaves out an id gone from the section', async () => {
    endpoints.list.mockResolvedValue([item('a', { keywordIds: ['k1', 'gone'] }), item('b')]);
    renderPanel(false);
    const row = await screen.findByTestId('seo-faq-item-a');
    expect(within(row).getByTestId('seo-faq-keywords').textContent).toBe('Keywords: who is stolz');
    expect(
      within(screen.getByTestId('seo-faq-item-b')).queryByTestId('seo-faq-keywords')
    ).toBeNull();
  });

  // Нетронутый выбор не уходит: иначе правка текста затёрла бы ключи, которые паре дал ход.
  it('an edit without touching the keywords does not send them', async () => {
    endpoints.list.mockResolvedValue([item('a', { keywordIds: ['k1', 'gone'] })]);
    endpoints.update.mockResolvedValue(item('a'));
    renderPanel(false);
    const row = await screen.findByTestId('seo-faq-item-a');
    fireEvent.click(within(row).getByRole('button', { name: 'Edit' }));
    expect((within(row).getByLabelText('who is stolz') as HTMLInputElement).checked).toBe(true);
    // Включить и снять ключ — выбор тот же, что был.
    fireEvent.click(within(row).getByLabelText('oblomov ending'));
    fireEvent.click(within(row).getByLabelText('oblomov ending'));
    fireEvent.change(within(row).getByLabelText('Question'), { target: { value: 'Who? ' } });
    fireEvent.click(within(row).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(endpoints.update).toHaveBeenCalledTimes(1));
    const sent = endpoints.update.mock.calls[0][1];
    expect(sent).toEqual({ question: 'Who?', answer: 'Answer a.', isSpoiler: false });
    expect('keywordIds' in sent).toBe(false);
  });

  it('an edit that changes the keywords sends the new choice', async () => {
    endpoints.list.mockResolvedValue([item('a', { keywordIds: ['k1'] })]);
    endpoints.update.mockResolvedValue(item('a'));
    renderPanel(false);
    const row = await screen.findByTestId('seo-faq-item-a');
    fireEvent.click(within(row).getByRole('button', { name: 'Edit' }));
    fireEvent.click(within(row).getByLabelText('who is stolz'));
    fireEvent.click(within(row).getByLabelText('oblomov ending'));
    fireEvent.click(within(row).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(endpoints.update).toHaveBeenCalledTimes(1));
    expect(endpoints.update).toHaveBeenCalledWith('a', {
      question: 'Question a?',
      answer: 'Answer a.',
      isSpoiler: false,
      keywordIds: ['k2'],
    });
  });

  // Ревью F09-7b круг 2: «ядро не загружено» и «раздел пуст» — разные слова.
  it('without the core the keyword choice says it loads with the core, not that it is empty', async () => {
    renderPanel(false, null);
    await screen.findByTestId('seo-faq-list');
    expect(within(addForm()).getByText('Keywords load with the SEO core.')).toBeTruthy();
    expect(within(addForm()).queryByText('The section has no keywords.')).toBeNull();
  });

  it('a loaded empty main_faq says the section has no keywords', async () => {
    renderPanel(false, []);
    await screen.findByTestId('seo-faq-list');
    expect(within(addForm()).getByText('The section has no keywords.')).toBeTruthy();
    expect(within(addForm()).queryByText('Keywords load with the SEO core.')).toBeNull();
  });

  // Ревью F09-7b круг 2: ключ, ушедший из main_faq после перечитывания ядра, не уходит в запрос (400).
  it('a ticked keyword gone from the section is not sent with a new item', async () => {
    endpoints.create.mockResolvedValue(item('new'));
    const view = renderPanel(false);
    await screen.findByTestId('seo-faq-list');
    fillNew('New?', 'Yes.');
    fireEvent.click(within(addForm()).getByLabelText('oblomov ending'));
    fireEvent.click(within(addForm()).getByLabelText('who is stolz'));
    view.rerender(<FaqPanel versionId="v1" lang="en" isAdmin={false} keywords={[KEYWORDS[0]]} />);
    fireEvent.click(button('Add item'));
    await waitFor(() => expect(endpoints.create).toHaveBeenCalledTimes(1));
    expect(endpoints.create).toHaveBeenCalledWith('v1', {
      question: 'New?',
      answer: 'Yes.',
      isSpoiler: false,
      keywordIds: ['k1'],
    });
  });

  it('an edit sends neither a new keyword gone from the section; the ids the item has stay', async () => {
    endpoints.list.mockResolvedValue([item('a', { keywordIds: ['gone'] })]);
    endpoints.update.mockResolvedValue(item('a'));
    const view = renderPanel(false);
    const row = await screen.findByTestId('seo-faq-item-a');
    fireEvent.click(within(row).getByRole('button', { name: 'Edit' }));
    fireEvent.click(within(row).getByLabelText('oblomov ending'));
    view.rerender(<FaqPanel versionId="v1" lang="en" isAdmin={false} keywords={[KEYWORDS[0]]} />);
    // Ушёл единственный новый ключ — выбор совпал с исходным и не уходит вовсе.
    fireEvent.click(within(row).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(endpoints.update).toHaveBeenCalledTimes(1));
    expect('keywordIds' in endpoints.update.mock.calls[0][1]).toBe(false);

    fireEvent.click(
      within(screen.getByTestId('seo-faq-item-a')).getByRole('button', { name: 'Edit' })
    );
    const again = screen.getByTestId('seo-faq-item-a');
    fireEvent.click(within(again).getByLabelText('who is stolz'));
    fireEvent.click(within(again).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(endpoints.update).toHaveBeenCalledTimes(2));
    expect(endpoints.update.mock.calls[1][1]).toEqual({
      question: 'Question a?',
      answer: 'Answer a.',
      isSpoiler: false,
      keywordIds: ['gone', 'k1'],
    });
  });

  it('question and answer carry the server limits; the fields wait while a request is out', async () => {
    endpoints.create.mockReturnValue(new Promise<BookFaqItem>(() => undefined));
    renderPanel(false);
    await screen.findByTestId('seo-faq-list');
    const question = screen.getByLabelText('Question', {
      selector: '#seo-faq-new-question',
    }) as HTMLInputElement;
    const answer = screen.getByLabelText('Answer (plain text, 1–4 sentences)', {
      selector: '#seo-faq-new-answer',
    }) as HTMLTextAreaElement;
    expect(question.maxLength).toBe(1000);
    expect(answer.maxLength).toBe(10000);
    expect(question.disabled).toBe(false);
    fillNew('New?', 'Yes.');
    fireEvent.click(button('Add item'));
    await waitFor(() => expect(question.disabled).toBe(true));
    expect(answer.disabled).toBe(true);
    // Ключи отключает fieldset: jsdom не ставит это в `.disabled` флажка, но `:disabled` видит.
    expect(within(addForm()).getByLabelText('who is stolz').matches(':disabled')).toBe(true);
  });

  it('a failed action shows its error as an alert; a stale order reads in words', async () => {
    endpoints.reorder.mockRejectedValueOnce(
      new ApiError({
        message: 'ids must list every FAQ item of the version exactly once',
        statusCode: 400,
      })
    );
    renderPanel(false);
    await screen.findByTestId('seo-faq-list');
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(button('Move item 2 up'));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The list changed, reload and try again.'
    );
  });

  it('Retry of a failed first load reads the list again', async () => {
    endpoints.list.mockRejectedValueOnce(new Error('boom'));
    renderPanel(false);
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Could not load the FAQ items: boom'
    );
    const reads = endpoints.list.mock.calls.length;
    fireEvent.click(button('Retry'));
    expect(await screen.findByTestId('seo-faq-list')).toBeTruthy();
    expect(endpoints.list.mock.calls.length).toBe(reads + 1);
  });

  // Ревью F09-7b круг 1: отказ перечитывания при данных не молчит, список остаётся.
  it('a failed re-read keeps the list, says it may be stale and offers Retry', async () => {
    renderPanel(false);
    await screen.findByTestId('seo-faq-list');
    endpoints.list.mockRejectedValueOnce(new Error('down'));
    await act(() => client.refetchQueries());
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Could not reload the FAQ items, the list may be stale: down'
    );
    expect(screen.getByTestId('seo-faq-list')).toBeTruthy();
    const reads = endpoints.list.mock.calls.length;
    fireEvent.click(button('Retry'));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(endpoints.list.mock.calls.length).toBe(reads + 1);
  });

  it('Start of «Write FAQ» calls the start with the default limit', async () => {
    endpoints.start.mockResolvedValue(faqRun({ status: 'building' }));
    renderPanel(true);
    await waitFor(() => expect(button('Write FAQ').disabled).toBe(false));
    fireEvent.click(button('Write FAQ'));
    await waitFor(() => expect(button('Start').disabled).toBe(false));
    fireEvent.click(button('Start'));
    await waitFor(() => expect(endpoints.start).toHaveBeenCalledTimes(1));
    expect(endpoints.start).toHaveBeenCalledWith('v1', {});
  });

  it('«Discard FAQ run» asks first and discards the building run', async () => {
    endpoints.discard.mockResolvedValue(faqRun({ status: 'discarded' }));
    endpoints.runRead.mockResolvedValue({
      draft: faqRun({
        status: 'building',
        steps: [
          { name: 'write', status: 'done', note: null },
          { name: 'review', status: 'pending', note: null },
          { name: 'save', status: 'pending', note: null },
        ],
      }),
    });
    renderPanel(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Discard FAQ run' }));
    expect(screen.getByRole('dialog').textContent).toContain('The FAQ run stops.');
    expect(endpoints.discard).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Discard FAQ run' }).at(-1)!);
    await waitFor(() => expect(endpoints.discard).toHaveBeenCalledWith('f1'));
  });

  const buildingRun = () =>
    faqRun({
      status: 'building',
      written: null,
      steps: [
        { name: 'write', status: 'done', note: null },
        { name: 'review', status: 'pending', note: null },
        { name: 'save', status: 'pending', note: null },
      ],
    });

  // Ревью F09-7b круг 2: шаг save хода заменяет черновики — их правка и «прочитано» ждут конца хода.
  it('while «Write FAQ» runs a draft is not edited or marked read, and says why; read items are', async () => {
    endpoints.runRead.mockResolvedValue({ draft: buildingRun() });
    renderPanel(true);
    const draft = await screen.findByTestId('seo-faq-item-b');
    await waitFor(() => expect(within(draft).getByTestId('seo-faq-locked')).toBeTruthy());
    expect(within(draft).getByTestId('seo-faq-locked').textContent).toBe(FAQ_DRAFT_LOCKED_TEXT);
    expect(
      (within(draft).getByRole('button', { name: 'Edit' }) as HTMLButtonElement).disabled
    ).toBe(true);
    expect(
      (within(draft).getByRole('button', { name: 'Mark item 2 as read' }) as HTMLButtonElement)
        .disabled
    ).toBe(true);
    const read = screen.getByTestId('seo-faq-item-a');
    expect(within(read).queryByTestId('seo-faq-locked')).toBeNull();
    expect((within(read).getByRole('button', { name: 'Edit' }) as HTMLButtonElement).disabled).toBe(
      false
    );
  });

  // Ревью F09-7b круг 4: подсказка - то же правило, что отказ сервера (`LLM_DRAFT`, шаг save впереди).
  it('an editor draft and a run past its save step lock nothing', async () => {
    endpoints.list.mockResolvedValue([item('d', { status: 'draft', origin: 'editor' })]);
    endpoints.runRead.mockResolvedValue({ draft: buildingRun() });
    renderPanel(true);
    const editorDraft = await screen.findByTestId('seo-faq-item-d');
    await waitFor(() => expect(screen.getByTestId('seo-faq-run').textContent).toContain('Writing'));
    expect(within(editorDraft).queryByTestId('seo-faq-locked')).toBeNull();
  });

  it.each([
    ['building, save written', { status: 'building' as const, written: 2 }, false],
    ['building, save ahead', { status: 'building' as const, written: null }, true],
    ['ready', { status: 'ready' as const, written: null }, false],
    ['no run', null, false],
  ])('faqRunReplacesDrafts: %s', (_name, run, expected) => {
    expect(faqRunReplacesDrafts(run)).toBe(expected);
  });

  it('a draft opened for edit before the run cannot be saved while the run goes', async () => {
    renderPanel(true);
    const draft = await screen.findByTestId('seo-faq-item-b');
    await waitFor(() => expect(endpoints.runRead).toHaveBeenCalled());
    fireEvent.click(within(draft).getByRole('button', { name: 'Edit' }));
    endpoints.runRead.mockResolvedValue({ draft: buildingRun() });
    await act(() => client.refetchQueries({ queryKey: faqQueryKeys.run('v1') }));
    const row = screen.getByTestId('seo-faq-item-b');
    await waitFor(() =>
      expect(
        (within(row).getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled
      ).toBe(true)
    );
    expect(within(row).getByTestId('seo-faq-locked')).toBeTruthy();
  });

  // Ревью F09-7b круг 5: save записал пары, ход ещё building (пауза до finishRun) - список перечитан.
  it('a building run whose save step wrote re-reads the list and the SEO core', async () => {
    endpoints.runRead.mockResolvedValue({ draft: buildingRun() });
    renderPanel(true);
    await screen.findByTestId('seo-faq-list');
    await waitFor(() => expect(screen.getByTestId('seo-faq-run').textContent).toContain('Writing'));
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const reads = endpoints.list.mock.calls.length;
    endpoints.runRead.mockResolvedValue({ draft: { ...buildingRun(), written: 2 } });
    await act(() => client.refetchQueries({ queryKey: faqQueryKeys.run('v1') }));
    await waitFor(() => expect(endpoints.list.mock.calls.length).toBeGreaterThan(reads));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: seoCoreQueryKeys.core('v1') });
  });

  // Ревью F09-7b круг 2: ход дописал пары на глазах — список и ядро перечитаны (`onRunChange`).
  it('a run that turns ready re-reads the list and the SEO core', async () => {
    endpoints.runRead.mockResolvedValue({ draft: buildingRun() });
    renderPanel(true);
    await screen.findByTestId('seo-faq-list');
    await waitFor(() => expect(screen.getByTestId('seo-faq-run').textContent).toContain('Writing'));
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const reads = endpoints.list.mock.calls.length;
    endpoints.runRead.mockResolvedValue({ draft: faqRun() });
    await act(() => client.refetchQueries({ queryKey: faqQueryKeys.run('v1') }));
    await waitFor(() => expect(endpoints.list.mock.calls.length).toBeGreaterThan(reads));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: seoCoreQueryKeys.core('v1') });
  });
});
