import { describe, expect, it } from 'vitest';
import { writeEstimateText } from '@/components/admin/books/AnalysisTab/AnalysisWrite/analysisWrite.utils';
import {
  contentDraftKindOf,
  droppedSourceText,
  dossierEstimateText,
  failureReason,
  isNotReadRefusal,
  afterMark,
  refusalText,
  skippedOfError,
} from '@/components/admin/books/ContentDraft/contentDraft.utils';
import { ApiError } from '@/types/api';
import type {
  AnalysisWriteEstimate,
  ContentDraftAcceptAll,
  ContentDraftDiscardRun,
  ContentDraftRun,
  SeoMetaWrite,
  TextReviseRun,
} from '@/types/api-schema';

/**
 * Общие подписи ходов из досье (F05-11, с F07-3a — у хода «Write Analysis»): оценка сверху
 * и причина отказа.
 */

const estimate = (patch: Partial<AnalysisWriteEstimate>): AnalysisWriteEstimate => ({
  dossier: null,
  glossary: null,
  stageUsd: '0.5',
  upperBound: true,
  suggestedLimitUsd: '0.75',
  ...patch,
});

describe('contentDraft.utils', () => {
  it('upper estimate: the dossier is not built yet; no sections in the analysis text', () => {
    const analysis = writeEstimateText(estimate({}));
    expect(analysis).toContain(
      'The analysis: up to $0.5 (the dossier or the glossary is not built yet).'
    );
    expect(analysis).not.toContain('section');
    expect(writeEstimateText(estimate({ upperBound: false }))).toContain(
      'The analysis: up to $0.5.'
    );
  });

  it('SOURCE_HAS_NO_CHAPTERS of a draft speaks of drafting, not of translating (Р26)', () => {
    const error = new ApiError({
      statusCode: 409,
      message: 'no text',
      data: { code: 'SOURCE_HAS_NO_CHAPTERS' },
    });
    expect(refusalText(error)).toBe('This version has no chapter text to draft from.');
  });

  it('DRAFT_TOO_LONG of the analysis estimate names the model context (F05-Rb)', () => {
    const error = new ApiError({
      statusCode: 409,
      message: 'The version text does not fit the context of the analysis model',
      data: { code: 'DRAFT_TOO_LONG' },
    });
    expect(refusalText(error)).toBe(
      'The book text does not fit the analysis model: choose a model with a larger context in LLM settings.'
    );
  });

  it('DRAFT_NO_PLAN is not a shared reason: shown as the code (F06-3)', () => {
    expect(failureReason('DRAFT_NO_PLAN')).toBe('DRAFT_NO_PLAN');
  });

  it('an empty or missing reason is «unknown reason», not an empty text', () => {
    expect(failureReason('')).toBe('unknown reason');
    expect(failureReason(null)).toBe('unknown reason');
  });

  it('DRAFT_INPUT_MISSING names a version without chapter text', () => {
    expect(failureReason('DRAFT_INPUT_MISSING')).toBe(
      'the version has no chapter text or the dossier is gone'
    );
  });

  it('dossier estimate: a book the start will refuse DOSSIER_TOO_LONG says it will not be built, not a sum (T147)', () => {
    const dossier = {
      sourceVersionId: 's',
      chapters: 19,
      parts: 19,
      estimateUsd: '0.5',
      suggestedLimitUsd: '0.75',
    };
    expect(dossierEstimateText({ ...dossier, refusedTooLong: false })).toContain('up to $0.5');
    const refused = dossierEstimateText({ ...dossier, refusedTooLong: true });
    expect(refused).toContain('will not be built');
    expect(refused).toContain('DOSSIER_TOO_LONG');
    expect(refused).not.toContain('$0.5');
  });

  it('run estimate: a dossier the start will refuse says it will not be built, not a sum (T151)', () => {
    const line = { estimateUsd: '0.5', suggestedLimitUsd: '0.75', upperBound: false };
    expect(writeEstimateText(estimate({ dossier: { ...line, refusedTooLong: false } }))).toContain(
      'The dossier is built first: up to $0.5'
    );
    const refused = writeEstimateText(estimate({ dossier: { ...line, refusedTooLong: true } }));
    expect(refused).toContain('will not be built');
    expect(refused).toContain('DOSSIER_TOO_LONG');
    expect(refused).not.toContain('built first');
  });
});

// F08-4b: вид хода по форме ответа общей ручки и разбор обрыва «Accept all» — одни на все ходы.
describe('isNotReadRefusal (T218)', () => {
  const refusal = (code: string) =>
    new ApiError({ statusCode: 409, message: 'conflict', data: { code } as never });
  it('only AUTO_TEXT_NOT_READ: other codes, plain errors and null are not it', () => {
    expect(isNotReadRefusal(refusal('AUTO_TEXT_NOT_READ'))).toBe(true);
    expect(isNotReadRefusal(refusal('AUTO_TEXT_READ_REQUIRED'))).toBe(false);
    expect(isNotReadRefusal(new Error('AUTO_TEXT_NOT_READ'))).toBe(false);
    expect(isNotReadRefusal(null)).toBe(false);
  });

  it('afterMark: «not read» to a press before the last valid mark becomes «press it again»', () => {
    const late = afterMark(refusal('AUTO_TEXT_NOT_READ'), null, 'r1');
    expect(refusalText(late)).toBe(
      'Accept was refused before the read mark landed: press it again.'
    );
    // Та же отметка, снятая отметка или другой отказ — как есть.
    const same = refusal('AUTO_TEXT_NOT_READ');
    expect(afterMark(same, 'r1', 'r1')).toBe(same);
    expect(afterMark(same, 'r1', null)).toBe(same);
    // Отметили, сняли, отметили снова: нажатие при прежней отметке — тоже до последней.
    expect(refusalText(afterMark(same, 'r1', 'r2'))).toMatch(/press it again/);
    // Тело отказа (принятые, место остановки) сохраняется — меняется только код.
    const stopped = new ApiError({
      statusCode: 409,
      message: 'stopped',
      details: [{ field: 'items', message: 'm' }],
      data: { code: 'AUTO_TEXT_NOT_READ', acceptedIndexes: [4], stoppedIndex: 2 },
    });
    const kept = afterMark(stopped, null, 'r1') as ApiError;
    expect(kept).toMatchObject({
      statusCode: 409,
      message: 'stopped',
      details: [{ field: 'items', message: 'm' }],
      data: { code: 'AUTO_TEXT_MARKED_LATE', acceptedIndexes: [4], stoppedIndex: 2 },
    });
    const other = refusal('AUTO_TEXT_READ_REQUIRED');
    expect(afterMark(other, null, 'r1')).toBe(other);
  });
});

/** Форма `owns` ответа пересказа (`SummaryWriteOwns`): поле обязательно в `SummaryWriteDto`. */
const SUMMARY_OWNS = { sections: true, full: true, brief: true };

describe('contentDraftKindOf', () => {
  const as = (body: object) => body as unknown as ContentDraftRun;

  it('three forms: summary with owns, analysis with steps, world with candidates', () => {
    expect(contentDraftKindOf(as({ id: 'd1', items: [], owns: SUMMARY_OWNS }))).toBe(
      'summary_write'
    );
    expect(contentDraftKindOf(as({ id: 'd1', items: [], steps: [] }))).toBe('analysis_write');
    expect(contentDraftKindOf(as({ id: 'd1', items: [], steps: [], candidates: [] }))).toBe(
      'world_write'
    );
  });

  // F10-1: ход «Revise» — без `steps` и без `owns`; ход пересказа узнаётся по `owns`, иначе ответ
  // «Discard run» правки ушёл бы в ход пересказа.
  it('the revise run has neither steps nor owns; the summary run is told by owns', () => {
    const revise: TextReviseRun = {
      id: 'r1',
      bookVersionId: 'v1',
      status: 'ready',
      language: 'en',
      createdAt: '2027-01-01T00:00:00.000Z',
      updatedAt: '2027-01-01T00:00:00.000Z',
      items: [
        {
          index: 0,
          target: { kind: 'summary', part: 'brief', number: null, block: null },
          runId: null,
          operationId: 'op1',
          operationStatus: null,
          pauseReason: null,
          basePrint: 'p0',
          before: '<p>Before.</p>',
          after: '<p>After.</p>',
          print: 'p1',
          remark: null,
          keywords: { primary: ['key'], secondary: [] },
          remarks: [],
          review: { kind: 'answered', model: 'm' },
          verdict: 'ok',
          authorModel: 'a',
          attempt: 1,
          outcome: 'proposed',
          failedReason: null,
        },
      ],
    };
    expect(contentDraftKindOf(revise)).toBe('text_revise');
    expect(contentDraftKindOf(as({ id: 'd1', items: [], owns: SUMMARY_OWNS }))).toBe(
      'summary_write'
    );
  });

  // Решение `F09 | F09-3 круг 1` R2: ход SEO (ответ «Discard run») узнаётся по `batchesDone` раньше
  // `steps` — иначе он ушёл бы в ход анализа; ход анализа остаётся ходом анализа.
  it('the SEO core run is told by batchesDone before steps', () => {
    expect(
      contentDraftKindOf(
        as({ id: 'd1', steps: [], batches: 0, batchesDone: 0 }) as unknown as ContentDraftDiscardRun
      )
    ).toBe('seo_core_write');
    expect(contentDraftKindOf(as({ id: 'd1', items: [], steps: [] }))).toBe('analysis_write');
  });

  // F09-6: ход меты («Discard run» отвечает им) узнаётся по `proposal` — до `steps`, иначе ушёл
  // бы в ход анализа; ход сборки ядра по-прежнему раньше (`batchesDone`).
  it('the meta run is told by proposal, before steps; the core run keeps its place', () => {
    const meta: SeoMetaWrite = {
      id: 'm1',
      bookVersionId: 'v1',
      status: 'discarded',
      language: 'en',
      failedReason: null,
      operation: {
        id: 'op1',
        kind: 'draft',
        status: 'cancelled',
        pauseReason: null,
        bookVersionId: 'v1',
        limitUsd: '0.10000000',
        reservedUsd: '0.00000000',
        spentUsd: '0.00000000',
        createdAt: '2026-12-04T10:00:00.000Z',
        updatedAt: '2026-12-04T10:00:00.000Z',
      },
      steps: [{ name: 'meta', status: 'done', note: null }],
      proposal: { metaTitle: 'T', metaDescription: null, description: null },
      costUsd: '0.00000000',
      createdAt: '2026-12-04T10:00:00.000Z',
      updatedAt: '2026-12-04T10:00:00.000Z',
    };
    expect(contentDraftKindOf(meta)).toBe('seo_meta_write');
    expect(contentDraftKindOf({ ...meta, steps: [] })).toBe('seo_meta_write');
  });

  // F09-7a: ход FAQ («Discard run» отвечает им) узнаётся по `dropped` — до `steps`, иначе ушёл бы
  // в ход анализа.
  it('the FAQ run is told by dropped, before steps', () => {
    const faq = as({
      id: 'f1',
      steps: [{ name: 'write', status: 'done', note: null }],
      written: 2,
      dropped: [],
    }) as unknown as ContentDraftDiscardRun;
    expect(contentDraftKindOf(faq)).toBe('faq_write');
    expect(contentDraftKindOf(as({ id: 'd1', items: [], steps: [] }))).toBe('analysis_write');
    // У анализа и мира `dropped` живёт только внутри шагов — на верхнем уровне его нет.
    const stepDropped = [{ name: 'write', status: 'done', dropped: [] }];
    expect(contentDraftKindOf(as({ id: 'd2', items: [], steps: stepDropped }))).toBe(
      'analysis_write'
    );
    expect(contentDraftKindOf(as({ id: 'd3', steps: stepDropped, candidates: null }))).toBe(
      'world_write'
    );
  });

  it('a world run before the choice of characters (candidates: null) is still a world run', () => {
    expect(contentDraftKindOf(as({ id: 'd1', steps: [], candidates: null }))).toBe('world_write');
    expect(
      contentDraftKindOf({
        steps: [],
        candidates: null,
        skipped: [],
      } as unknown as ContentDraftAcceptAll)
    ).toBe('world_write');
  });
});

describe('skippedOfError', () => {
  const conflict = (data: object) =>
    new ApiError({ statusCode: 409, message: 'refused', data: data as never });
  const skipped = [{ index: 1, code: 'WORLD_BLOCK_CHANGED' }];

  it('the skipped of its own «not ready» code', () => {
    expect(
      skippedOfError(conflict({ code: 'WORLD_WRITE_NOT_READY', skipped }), 'WORLD_WRITE_NOT_READY')
    ).toEqual(skipped);
  });

  it('another code, a body without skipped, a skipped that is not a list, not an ApiError — nothing', () => {
    expect(
      skippedOfError(
        conflict({ code: 'ANALYSIS_WRITE_NOT_READY', skipped }),
        'WORLD_WRITE_NOT_READY'
      )
    ).toEqual([]);
    expect(
      skippedOfError(conflict({ code: 'WORLD_WRITE_NOT_READY' }), 'WORLD_WRITE_NOT_READY')
    ).toEqual([]);
    expect(
      skippedOfError(
        conflict({ code: 'WORLD_WRITE_NOT_READY', skipped: { index: 1 } }),
        'WORLD_WRITE_NOT_READY'
      )
    ).toEqual([]);
    expect(skippedOfError(new Error('offline'), 'WORLD_WRITE_NOT_READY')).toEqual([]);
  });
});

// F08-4b: подписи, общие у ходов анализа и мира, лежат в одном месте.
describe('shared failure and dropped-source texts', () => {
  it('DRAFT_DATA_INVALID and EXTERNAL_UNVERIFIED in words for every run', () => {
    expect(failureReason('DRAFT_DATA_INVALID')).toBe('the stored run data is broken');
    expect(failureReason('EXTERNAL_UNVERIFIED')).toBe(
      'no statement of the block was confirmed by a source'
    );
  });

  it('a dropped source: title, host and the reason in words; an unknown reason as is', () => {
    expect(droppedSourceText({ title: 'T', host: 'h.org', reason: 'SOURCE_UNREACHABLE' })).toBe(
      'T (h.org) — did not open'
    );
    expect(droppedSourceText({ title: 'T', host: 'h.org', reason: 'SOURCE_UNRELATED' })).toBe(
      'T (h.org) — names neither the book nor the author'
    );
    expect(droppedSourceText({ title: 'T', host: 'h.org', reason: 'NEW' })).toBe('T (h.org) — NEW');
  });
});
