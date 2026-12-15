import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { seoCoreQueryKeys } from '@/api/hooks/useSeoCore';
import {
  seoMetaDiscardText,
  seoMetaEstimateText,
  seoMetaMissingText,
  seoMetaRefusalText,
  seoMetaResultText,
  seoMetaStepText,
  seoMetaUseHint,
} from '@/components/admin/books/SeoTab/seoMeta.utils';
import { SeoMetaPanel } from '@/components/admin/books/SeoTab/SeoMetaPanel';
import { ApiError } from '@/types/api';
import type { SeoMetaProposal, SeoMetaWrite } from '@/types/api-schema';

type SeoCoreApi = typeof import('@/api/endpoints/admin/seoCore');

// Моки с типами настоящих вызовов: ответ не той формы ловит tsc.
const endpoints = vi.hoisted(() => ({
  estimate: vi.fn<SeoCoreApi['getSeoMetaWriteEstimate']>(),
  start: vi.fn<SeoCoreApi['startSeoMetaWrite']>(),
  read: vi.fn<SeoCoreApi['getSeoMetaWrite']>(),
  discard: vi.fn<typeof import('@/api/endpoints/admin/content-draft').discardContentDraftRun>(),
}));

vi.mock('@/api/endpoints/admin/seoCore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSeoMetaWriteEstimate: endpoints.estimate,
  getSeoMetaWrite: endpoints.read,
  startSeoMetaWrite: endpoints.start,
}));

vi.mock('@/api/endpoints/admin/content-draft', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  discardContentDraftRun: endpoints.discard,
}));

/**
 * F09-6: ход «Generate meta from core» на вкладке «SEO» — оценка, старт, отказ при пустых разделах,
 * шаги, предложение и «Use in form» без записи в версию (решение `F09 | F09-6` Q2).
 */

const metaRun = (over: Partial<SeoMetaWrite> = {}): SeoMetaWrite => ({
  id: 'm1',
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
    createdAt: '2026-12-04T10:00:00.000Z',
    updatedAt: '2026-12-04T10:00:00.000Z',
  },
  steps: [
    { name: 'description', status: 'done', note: null },
    { name: 'meta', status: 'done', note: null },
  ],
  proposal: {
    metaTitle: 'War and Peace by Leo Tolstoy — summary',
    metaDescription: 'Read War and Peace: plot, characters and meaning.',
    description: 'First paragraph.\n\nSecond paragraph.',
  },
  costUsd: '0.00420000',
  createdAt: '2026-12-04T10:00:00.000Z',
  updatedAt: '2026-12-04T10:00:00.000Z',
  ...over,
});

const refusal = (code: string) =>
  new ApiError({ message: 'refused', statusCode: 409, data: { code } });

describe('seoMeta texts', () => {
  it('a skipped step names the empty section', () => {
    expect(seoMetaStepText({ name: 'meta', status: 'skipped', note: 'no_keywords' })).toBe(
      'Meta title and description (Main — meta): skipped — no keywords in the section'
    );
    expect(seoMetaStepText({ name: 'description', status: 'pending', note: null })).toBe(
      'Version description (Main — description): waiting'
    );
  });

  it('a failed step says why; a paused run points the waiting step to Continue (Q12)', () => {
    expect(
      seoMetaStepText({ name: 'meta', status: 'failed', note: 'SEO_META_INVALID_RESPONSE' })
    ).toBe(
      'Meta title and description (Main — meta): failed — the model answered out of form, over the length limits or with a number the version texts do not have'
    );
    expect(seoMetaStepText({ name: 'description', status: 'pending', note: null }, true)).toBe(
      'Version description (Main — description): waiting — the run is paused, Continue resumes it'
    );
    expect(
      seoMetaResultText(
        metaRun({
          steps: [
            { name: 'meta', status: 'failed', note: 'SEO_META_INVALID_RESPONSE' },
            { name: 'description', status: 'done', note: null },
          ],
        })
      )
    ).toBe('Generated partly (a step failed), spent $0.0042.');
  });

  // Решение `F09 | F09-6` Q13: описанию не на что опереться — шаг пропущен без вызова модели,
  // и причина своя, не «нет ключей».
  it('a description step skipped by a meta-only run says the saved description is kept', () => {
    const run = metaRun({
      steps: [
        { name: 'description', status: 'skipped', note: 'meta_only' },
        { name: 'meta', status: 'done', note: null },
      ],
    });
    expect(seoMetaStepText(run.steps[0])).toBe(
      'Version description (Main — description): skipped — meta-only run, the saved description is kept'
    );
    expect(seoMetaMissingText(run, 'description')).toBe(
      'meta-only run, the saved description is kept'
    );
  });

  it('a description step skipped for no source says so, unlike an empty section', () => {
    const noSource = seoMetaStepText({ name: 'description', status: 'skipped', note: 'no_source' });
    expect(noSource).toBe(
      'Version description (Main — description): skipped — the version has no description or summary to write from'
    );
    expect(noSource).not.toBe(
      seoMetaStepText({ name: 'description', status: 'skipped', note: 'no_keywords' })
    );
    const run = metaRun({
      steps: [
        { name: 'meta', status: 'done', note: null },
        { name: 'description', status: 'skipped', note: 'no_source' },
      ],
      proposal: { metaTitle: 'T', metaDescription: 'D', description: null },
    });
    expect(seoMetaMissingText(run, 'description')).toBe(
      'the version has no description or summary to write from'
    );
  });

  // Оба шага пропущены (ключи ушли из разделов после старта): бэкенд валит ход с
  // `SEO_META_NO_KEYWORDS` — это не ошибка модели и не сырой код.
  it('a run failed for SEO_META_NO_KEYWORDS reads as skipped steps, not a model error', () => {
    const text = seoMetaResultText(
      metaRun({
        status: 'failed',
        failedReason: 'SEO_META_NO_KEYWORDS',
        steps: [
          { name: 'meta', status: 'skipped', note: 'no_keywords' },
          { name: 'description', status: 'skipped', note: 'no_keywords' },
        ],
        proposal: { metaTitle: null, metaDescription: null, description: null },
      })
    );
    expect(text).toBe(
      'The meta run failed: both steps were skipped — the sections have no keywords left or the version has nothing to write the description from. Spent $0.0042.'
    );
    expect(text).not.toContain('out of form');
    expect(text).not.toContain('SEO_META_NO_KEYWORDS'); // `STEP_ERROR` — из общей с ходом ядра таблицы (`STEP_FAILURES`).
    expect(seoMetaResultText(metaRun({ status: 'failed', failedReason: 'STEP_ERROR' }))).toContain(
      'The meta run failed: a step failed.'
    );
  });

  it('the hint of «Use in form» names only what the form gets', () => {
    expect(seoMetaUseHint({ metaTitle: 'T', metaDescription: 'D', description: null })).toBe(
      'Opens Overview with these values in the form; nothing is saved until you press Update Version. OG and Twitter fields keep their values. Check the facts: at most the numbers and years were checked against the version texts. Fields without a proposed text keep their values.'
    );
  });

  it('the hint warns that the version description is replaced; all three parts — no «keep» phrase', () => {
    const all = seoMetaUseHint({ metaTitle: 'T', metaDescription: 'D', description: 'X' });
    expect(all).toContain(
      ' The version description in the form is replaced with the proposed one.'
    );
    expect(all).not.toContain('Fields without a proposed text keep their values.');
    const noMeta = seoMetaUseHint({ metaTitle: null, metaDescription: null, description: 'X' });
    expect(noMeta).toContain('is replaced with the proposed one.');
    expect(noMeta).toContain('Fields without a proposed text keep their values.');
  });

  it('the cancel text names generated parts only when a step is done', () => {
    expect(seoMetaDiscardText(metaRun({ status: 'building' }))).toContain(
      'the parts already generated are dropped with the run'
    );
    const none = seoMetaDiscardText(
      metaRun({
        status: 'building',
        steps: [
          { name: 'meta', status: 'pending', note: null },
          { name: 'description', status: 'pending', note: null },
        ],
      })
    );
    expect(none).toBe(
      'The meta run stops. Nothing was written to the version. The money spent is not returned.'
    );
  });

  it('the 409 «nothing to write» (Q16) names the empty meta section and the missing source', () => {
    expect(seoMetaRefusalText(refusal('SEO_META_NOTHING_TO_WRITE'))).toBe(
      'The "Main — meta" section is empty and the version has no description or summary to write the description from: add keywords to "Main — meta" or write the description or the summary first.'
    );
  });

  it('the 409 of empty sections reads in words; other refusals — the shared table', () => {
    expect(seoMetaRefusalText(refusal('SEO_META_NO_KEYWORDS'))).toContain(
      'The "Main — meta" and "Main — description" sections are empty'
    );
    expect(seoMetaRefusalText(refusal('DRAFT_IN_PROGRESS'))).toBe(
      'A draft of this kind is already being built.'
    );
  });

  it('the estimate, the progress and the result', () => {
    expect(
      seoMetaEstimateText({
        metaKeywords: 5,
        descriptionKeywords: 0,
        calls: 1,
        stageUsd: '0.01000000',
        suggestedLimitUsd: '0.01500000',
      })
    ).toContain(
      'Keywords for the model: 5 from "Main — meta", 0 from "Main — description"; 1 model call, up to $0.01'
    );
    expect(
      seoMetaResultText(
        metaRun({
          status: 'building',
          steps: [
            { name: 'meta', status: 'done', note: null },
            { name: 'description', status: 'pending', note: null },
          ],
        })
      )
    ).toBe('Generating: step 2 of 2 — Version description (Main — description).');
    expect(seoMetaResultText(metaRun())).toBe('Generated, spent $0.0042.');
    expect(
      seoMetaResultText(metaRun({ status: 'failed', failedReason: 'SEO_META_INVALID_RESPONSE' }))
    ).toContain('with a number the version texts do not have');
  });
});

describe('SeoMetaPanel', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
  const onUse = vi.fn<(proposal: SeoMetaProposal) => void>();

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    onUse.mockReset();
    endpoints.read.mockReset().mockResolvedValue({ draft: null });
    endpoints.estimate.mockReset().mockResolvedValue({
      metaKeywords: 5,
      descriptionKeywords: 3,
      calls: 2,
      stageUsd: '0.02000000',
      suggestedLimitUsd: '0.03000000',
    });
    endpoints.start.mockReset().mockResolvedValue(metaRun({ status: 'building' }));
    endpoints.discard.mockReset();
  });

  it('Start goes after the estimate, with the default limit, and re-reads the run', async () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    await waitFor(() => expect(button('Generate meta from core').disabled).toBe(false));
    fireEvent.click(button('Generate meta from core'));
    expect(
      await screen.findByText(/5 from "Main — meta", 3 from "Main — description"; 2 model calls/)
    ).toBeTruthy();
    fireEvent.click(button('Start'));
    await waitFor(() => expect(endpoints.start).toHaveBeenCalledTimes(1));
    expect(endpoints.start).toHaveBeenCalledWith('v1', {});
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: seoCoreQueryKeys.metaRun('v1') })
    );
    // Старт перечитывает только ход меты: ни ядро, ни ход сборки.
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it('empty main_meta and main_description: the estimate 409 reads in words, Start stays off', async () => {
    endpoints.estimate.mockReset().mockRejectedValue(refusal('SEO_META_NO_KEYWORDS'));
    render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    await waitFor(() => expect(button('Generate meta from core').disabled).toBe(false));
    fireEvent.click(button('Generate meta from core'));
    await waitFor(() =>
      expect(screen.getByRole('dialog').textContent).toContain(
        'The "Main — meta" and "Main — description" sections are empty'
      )
    );
    expect(button('Start').disabled).toBe(true);
    expect(endpoints.start).not.toHaveBeenCalled();
  });

  // F09-9 п.7b, решение `F09 | F09-9 п.7b` 5а: появилось аудио — только мета, отдельным запуском.
  it('«Regenerate meta only» starts after its own estimate with metaOnly and re-reads the run', async () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    endpoints.estimate.mockReset().mockResolvedValue({
      metaKeywords: 5,
      descriptionKeywords: 0,
      calls: 1,
      stageUsd: '0.01000000',
      suggestedLimitUsd: '0.01500000',
    });
    render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    await waitFor(() => expect(button('Regenerate meta only').disabled).toBe(false));
    fireEvent.click(button('Regenerate meta only'));
    expect(
      await screen.findByText(/Only the meta title and description are written again/)
    ).toBeTruthy();
    expect(endpoints.estimate).toHaveBeenCalledWith('v1', true);
    fireEvent.click(button('Start'));
    await waitFor(() => expect(endpoints.start).toHaveBeenCalledTimes(1));
    expect(endpoints.start).toHaveBeenCalledWith('v1', { metaOnly: true });
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: seoCoreQueryKeys.metaRun('v1') })
    );
  });

  it('«Regenerate meta only» is off while a run is built; an empty meta section reads in words', async () => {
    endpoints.read.mockReset().mockResolvedValue({ draft: metaRun({ status: 'building' }) });
    const { unmount } = render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, {
      wrapper,
    });
    await waitFor(() => expect(screen.getByTestId('seo-meta-steps')).toBeTruthy());
    expect(button('Regenerate meta only').disabled).toBe(true);
    unmount();
    endpoints.read.mockReset().mockResolvedValue({ draft: null });
    endpoints.estimate.mockReset().mockRejectedValue(refusal('SEO_META_NO_KEYWORDS'));
    render(<SeoMetaPanel versionId="v2" lang="en" onUse={onUse} />, { wrapper });
    await waitFor(() => expect(button('Regenerate meta only').disabled).toBe(false));
    fireEvent.click(button('Regenerate meta only'));
    await waitFor(() =>
      expect(screen.getByRole('dialog').textContent).toContain(
        'The "Main — meta" section is empty: add keywords to it'
      )
    );
    expect(button('Start').disabled).toBe(true);
  });

  // Ревью F09-9 п.7b: окно «только мета» тоже предупреждает о замене предложения; пока ход грузится —
  // кнопка выключена; отказ старта виден и снимается сменой хода (правило рамки `StepRunPanel`).
  it('«Regenerate meta only» warns that a saved proposal is replaced', async () => {
    endpoints.read.mockReset().mockResolvedValue({ draft: metaRun() });
    render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    await waitFor(() => expect(button('Regenerate meta only').disabled).toBe(false));
    fireEvent.click(button('Regenerate meta only'));
    await waitFor(() =>
      expect(screen.getByRole('dialog').textContent).toContain(
        'the saved version description stays as it is. The current proposal is replaced.'
      )
    );
    expect(endpoints.estimate).toHaveBeenCalledTimes(1);
    expect(endpoints.estimate).toHaveBeenCalledWith('v1', true);
  });

  it('«Regenerate meta only» is off while the main start is sent', async () => {
    endpoints.start.mockReset().mockReturnValue(new Promise(() => {}));
    render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    await waitFor(() => expect(button('Generate meta from core').disabled).toBe(false));
    fireEvent.click(button('Generate meta from core'));
    await waitFor(() => expect(button('Start').disabled).toBe(false));
    fireEvent.click(button('Start'));
    await waitFor(() => expect(endpoints.start).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(button('Regenerate meta only').disabled).toBe(true));
  });

  it('the main button is off while «Regenerate meta only» is sent', async () => {
    endpoints.estimate.mockReset().mockResolvedValue({
      metaKeywords: 5,
      descriptionKeywords: 0,
      calls: 1,
      stageUsd: '0.01000000',
      suggestedLimitUsd: '0.01500000',
    });
    endpoints.start.mockReset().mockReturnValue(new Promise(() => {}));
    render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    await waitFor(() => expect(button('Regenerate meta only').disabled).toBe(false));
    expect(button('Generate meta from core').disabled).toBe(false);
    fireEvent.click(button('Regenerate meta only'));
    await waitFor(() => expect(button('Start').disabled).toBe(false));
    fireEvent.click(button('Start'));
    await waitFor(() => expect(endpoints.start).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(button('Generate meta from core').disabled).toBe(true));
  });

  it('«Regenerate meta only» is off while the run loads', async () => {
    endpoints.read.mockReset().mockReturnValue(new Promise(() => {}));
    render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    expect(button('Regenerate meta only').disabled).toBe(true);
  });

  it('a refused meta-only start shows its reason until the run changes', async () => {
    endpoints.start.mockReset().mockRejectedValue(refusal('SEO_META_NO_KEYWORDS'));
    render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    await waitFor(() => expect(button('Regenerate meta only').disabled).toBe(false));
    fireEvent.click(button('Regenerate meta only'));
    await waitFor(() => expect(button('Start').disabled).toBe(false));
    fireEvent.click(button('Start'));
    const alert = await screen.findByText(/The "Main — meta" section is empty: add keywords to it/);
    expect(alert.getAttribute('role')).toBe('alert');
    endpoints.read.mockReset().mockResolvedValue({ draft: metaRun() });
    await client.invalidateQueries();
    await waitFor(() =>
      expect(
        screen.queryByText(/The "Main — meta" section is empty: add keywords to it/)
      ).toBeNull()
    );
  });

  it('a refused meta-only start is dropped when the run is gone', async () => {
    endpoints.read.mockReset().mockResolvedValue({ draft: metaRun() });
    endpoints.start.mockReset().mockRejectedValue(refusal('SEO_META_NO_KEYWORDS'));
    render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    await waitFor(() => expect(button('Regenerate meta only').disabled).toBe(false));
    fireEvent.click(button('Regenerate meta only'));
    await waitFor(() => expect(button('Start').disabled).toBe(false));
    fireEvent.click(button('Start'));
    await screen.findByText(/The "Main — meta" section is empty: add keywords to it/);
    endpoints.read.mockReset().mockResolvedValue({ draft: null });
    await client.invalidateQueries();
    await waitFor(() =>
      expect(
        screen.queryByText(/The "Main — meta" section is empty: add keywords to it/)
      ).toBeNull()
    );
  });

  it('a new start over a saved proposal says the proposal is replaced; without one — not', async () => {
    endpoints.read.mockReset().mockResolvedValue({ draft: metaRun() });
    const first = render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    await waitFor(() => expect(button('Generate meta from core').disabled).toBe(false));
    fireEvent.click(button('Generate meta from core'));
    await waitFor(() =>
      expect(screen.getByRole('dialog').textContent).toContain('The current proposal is replaced.')
    );
    first.unmount();

    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    endpoints.read.mockReset().mockResolvedValue({ draft: null });
    render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    await waitFor(() => expect(button('Generate meta from core').disabled).toBe(false));
    fireEvent.click(button('Generate meta from core'));
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('Main — meta'));
    expect(screen.getByRole('dialog').textContent).not.toContain(
      'The current proposal is replaced.'
    );
  });

  it('a 409 of the start (the core emptied meanwhile) reads in words too', async () => {
    endpoints.start.mockReset().mockRejectedValue(refusal('SEO_META_NO_KEYWORDS'));
    render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    await waitFor(() => expect(button('Generate meta from core').disabled).toBe(false));
    fireEvent.click(button('Generate meta from core'));
    await screen.findByText(/5 from "Main — meta"/);
    fireEvent.click(button('Start'));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'The "Main — meta" and "Main — description" sections are empty'
    );
  });

  it('a ready run shows the proposal; «Use in form» hands it up and sends no request', async () => {
    endpoints.read.mockResolvedValue({ draft: metaRun() });
    render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    expect((await screen.findByTestId('seo-meta-title')).textContent).toContain(
      'War and Peace by Leo Tolstoy — summary'
    );
    expect(screen.getByTestId('seo-meta-description').textContent).toContain(
      'Read War and Peace: plot, characters and meaning.'
    );
    expect(screen.getByTestId('seo-meta-version-description').textContent).toContain(
      'Second paragraph.'
    );
    const reads = endpoints.read.mock.calls.length;
    fireEvent.click(button('Use in form'));
    expect(onUse).toHaveBeenCalledTimes(1);
    expect(onUse).toHaveBeenCalledWith(metaRun().proposal);
    // Подсказка: описание версии в форме заменяется, ничего не сохраняется до Update Version.
    expect(screen.getByTestId('seo-meta-use-hint').textContent).toContain(
      'The version description in the form is replaced with the proposed one.'
    );
    expect(endpoints.start).not.toHaveBeenCalled();
    expect(endpoints.discard).not.toHaveBeenCalled();
    expect(endpoints.read.mock.calls.length).toBe(reads);
  });

  it('a skipped step: its fields say «no keywords in the section»', async () => {
    endpoints.read.mockResolvedValue({
      draft: metaRun({
        steps: [
          { name: 'meta', status: 'skipped', note: 'no_keywords' },
          { name: 'description', status: 'done', note: null },
        ],
        proposal: { metaTitle: null, metaDescription: null, description: 'Only text.' },
      }),
    });
    render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    expect((await screen.findByTestId('seo-meta-title')).textContent).toContain(
      'no keywords in the section'
    );
    expect(screen.getByTestId('seo-meta-description').textContent).toContain(
      'no keywords in the section'
    );
    expect(screen.getByTestId('seo-meta-steps').textContent).toContain(
      'skipped — no keywords in the section'
    );
  });

  // Решение `F09 | F09-6` Q12: ход упал, но шаг меты успел — сохранённая часть видна и берётся в форму.
  it('a failed run with a saved meta title shows the proposal and «Use in form»', async () => {
    const failed = metaRun({
      status: 'failed',
      failedReason: 'STEP_ERROR',
      steps: [
        { name: 'meta', status: 'done', note: null },
        { name: 'description', status: 'failed', note: 'SEO_META_INVALID_RESPONSE' },
      ],
      proposal: { metaTitle: 'Saved title', metaDescription: 'Saved meta', description: null },
    });
    endpoints.read.mockResolvedValue({ draft: failed });
    render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    expect((await screen.findByTestId('seo-meta-title')).textContent).toContain('Saved title');
    expect(screen.getByTestId('seo-meta-version-description').textContent).toContain(
      'the step failed, nothing to take'
    );
    expect(screen.getByTestId('seo-meta-steps').textContent).toContain(
      'Version description (Main — description): failed — the model answered out of form'
    );
    fireEvent.click(button('Use in form'));
    expect(onUse).toHaveBeenCalledTimes(1);
    expect(onUse).toHaveBeenCalledWith(failed.proposal);
  });

  it('a failed run with nothing saved shows no proposal', async () => {
    endpoints.read.mockResolvedValue({
      draft: metaRun({
        status: 'failed',
        failedReason: 'SEO_META_INVALID_RESPONSE',
        proposal: { metaTitle: null, metaDescription: null, description: null },
      }),
    });
    render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    expect((await screen.findByRole('status')).textContent).toContain('The meta run failed');
    expect(screen.queryByTestId('seo-meta-proposal')).toBeNull();
  });

  it('a paused run: «Continue» resumes its operation and re-reads the run', async () => {
    const resume = vi
      .spyOn(await import('@/api/endpoints/admin/llm'), 'resumeLlmOperation')
      .mockResolvedValue(metaRun().operation);
    endpoints.read.mockResolvedValue({
      draft: metaRun({
        status: 'building',
        operation: { ...metaRun().operation, status: 'paused', pauseReason: 'STEP_FAILED' },
        steps: [
          { name: 'meta', status: 'done', note: null },
          { name: 'description', status: 'pending', note: null },
        ],
        proposal: { metaTitle: 'T', metaDescription: 'D', description: null },
      }),
    });
    // Шпион на модуле живёт дольше теста: снимается и при упавшей проверке.
    try {
      render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
      expect((await screen.findByTestId('seo-meta-steps')).textContent).toContain(
        'waiting — the run is paused, Continue resumes it'
      );
      // Идущий ход предложения не показывает: «Use in form» — только у законченного.
      expect(screen.queryByTestId('seo-meta-proposal')).toBeNull();
      fireEvent.click(button('Continue'));
      await waitFor(() => expect(resume).toHaveBeenCalledTimes(1));
      expect(resume).toHaveBeenCalledWith('op1', undefined);
    } finally {
      resume.mockRestore();
    }
  });

  it('«Discard meta run» asks first, names the parts already generated and discards that run', async () => {
    endpoints.discard.mockResolvedValue(metaRun({ status: 'discarded' }));
    endpoints.read.mockResolvedValue({
      draft: metaRun({
        status: 'building',
        steps: [
          { name: 'meta', status: 'done', note: null },
          { name: 'description', status: 'pending', note: null },
        ],
      }),
    });
    render(<SeoMetaPanel versionId="v1" lang="en" onUse={onUse} />, { wrapper });
    fireEvent.click(await screen.findByRole('button', { name: 'Discard meta run' }));
    expect(screen.getByRole('dialog').textContent).toContain(
      'the parts already generated are dropped with the run'
    );
    expect(endpoints.discard).not.toHaveBeenCalled();
    // Подтверждение подписано тем же действием, что и кнопка (приёмка круга 5).
    fireEvent.click(screen.getAllByRole('button', { name: 'Discard meta run' }).at(-1)!);
    await waitFor(() => expect(endpoints.discard).toHaveBeenCalledTimes(1));
    expect(endpoints.discard).toHaveBeenCalledWith('m1');
  });
});
