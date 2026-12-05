// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type {
  BookFaqItem,
  ContentDraftStatus,
  CreateBookFaqItemRequest,
  EditorialFaqItem,
  FaqDropReason,
  FaqItemOrigin,
  FaqItemStatus,
  FaqWrite,
  FaqWriteDrop,
  FaqWriteEstimate,
  FaqWriteState,
  FaqWriteStep,
  FaqWriteStepName,
  ISODate,
  LlmMoney,
  LlmOperation,
  ReorderBookFaqRequest,
  UpdateBookFaqItemRequest,
  VersionPreview,
} from '@/types/api-schema';

/**
 * F09-7a: рукописные типы FAQ (`types/api-schema/faq.ts`) против снимка схемы бэкенда. До раздела
 * «Main — FAQ» (F09-7b) вызовов с этими типами нет, поэтому слой 2 `check:type-sync` их не сверяет,
 * а тела запросов он не сверяет никогда. Здесь — состав полей, обязательность, `nullable`, пределы
 * и перечисления по снимку (рантайм) и те же поля в типах фронта (`expectTypeOf`, `yarn typecheck`).
 * Образец — `seoCoreContract.test.ts`.
 */
interface SchemaProperty {
  enum?: string[];
  allOf?: Array<{ $ref?: string }>;
  nullable?: boolean;
  maxLength?: number;
  maxItems?: number;
  type?: string;
  items?: { $ref?: string };
}
interface SchemaObject {
  enum?: string[];
  properties?: Record<string, SchemaProperty>;
  required?: string[];
}

const schemas = (
  JSON.parse(
    readFileSync(resolve(__dirname, '../../scripts/type-sync/api-schema.json'), 'utf8')
  ) as { components: { schemas: Record<string, SchemaObject> } }
).components.schemas;

const STATUSES = ['draft', 'read'] as const;
const ORIGINS = ['llm', 'editor'] as const;
const STEP_NAMES = ['write', 'review', 'save'] as const;
const STEP_STATUSES = ['pending', 'done', 'skipped', 'failed'] as const;
const RUN_STATUSES = ['building', 'ready', 'failed', 'discarded'] as const;
const DROP_REASONS = [
  'NO_SUPPORT',
  'CHAPTER_OUTSIDE',
  'BLOCK_UNKNOWN',
  'QUOTE_NOT_VERBATIM',
  'FACT_UNSUPPORTED',
  'NO_KEYWORDS',
  'EMPTY',
  'TOO_LONG',
  'TOO_MANY_SENTENCES',
  'WRONG_LANGUAGE',
  'DUPLICATE',
  'REVIEW_DOUBT',
  'LIMIT_FULL',
] as const;

interface DtoShape {
  keys: string[];
  required: string[];
  nullable: string[];
  limits?: Record<string, number>;
}

const DTOS: Record<string, DtoShape> = {
  BookFaqItemResponseDto: {
    keys: [
      'answer',
      'createdAt',
      'id',
      'isSpoiler',
      'keywordIds',
      'origin',
      'position',
      'question',
      'status',
      'updatedAt',
    ],
    required: [
      'answer',
      'createdAt',
      'id',
      'isSpoiler',
      'keywordIds',
      'origin',
      'position',
      'question',
      'status',
      'updatedAt',
    ],
    nullable: [],
  },
  CreateBookFaqItemDto: {
    keys: ['answer', 'isSpoiler', 'keywordIds', 'question'],
    required: ['answer', 'question'],
    nullable: [],
    limits: { answer: 10000, keywordIds: 50, question: 1000 },
  },
  UpdateBookFaqItemDto: {
    keys: ['answer', 'isSpoiler', 'keywordIds', 'question'],
    required: [],
    nullable: [],
    limits: { answer: 10000, keywordIds: 50, question: 1000 },
  },
  ReorderBookFaqDto: { keys: ['ids'], required: ['ids'], nullable: [], limits: { ids: 12 } },
  EditorialFaqItemDto: {
    keys: ['answer', 'isSpoiler', 'question'],
    required: ['answer', 'isSpoiler', 'question'],
    nullable: [],
  },
  FaqWriteEstimateResponseDto: {
    keys: [
      'analysisBlocks',
      'calls',
      'keywords',
      'stageUsd',
      'suggestedLimitUsd',
      'summaryChapters',
    ],
    required: [
      'analysisBlocks',
      'calls',
      'keywords',
      'stageUsd',
      'suggestedLimitUsd',
      'summaryChapters',
    ],
    nullable: [],
  },
  FaqWriteStepResponseDto: {
    keys: ['name', 'note', 'status'],
    required: ['name', 'note', 'status'],
    nullable: ['note'],
  },
  FaqWriteDropResponseDto: {
    keys: ['question', 'reason'],
    required: ['question', 'reason'],
    nullable: [],
  },
  FaqWriteResponseDto: {
    keys: [
      'bookVersionId',
      'costUsd',
      'createdAt',
      'dropped',
      'failedReason',
      'id',
      'language',
      'operation',
      'status',
      'steps',
      'updatedAt',
      'written',
    ],
    required: [
      'bookVersionId',
      'costUsd',
      'createdAt',
      'dropped',
      'failedReason',
      'id',
      'language',
      'operation',
      'status',
      'steps',
      'updatedAt',
      'written',
    ],
    nullable: ['failedReason', 'written'],
  },
  FaqWriteStateResponseDto: { keys: ['draft'], required: ['draft'], nullable: ['draft'] },
};

function shapeOf(name: string): DtoShape {
  const props = schemas[name]?.properties ?? {};
  const limits = Object.fromEntries(
    Object.entries(props)
      .filter(([, p]) => p.maxLength !== undefined || p.maxItems !== undefined)
      .map(([key, p]) => [key, (p.maxLength ?? p.maxItems) as number])
  );
  return {
    keys: Object.keys(props).sort(),
    required: [...(schemas[name]?.required ?? [])].sort(),
    nullable: Object.keys(props)
      .filter((key) => props[key].nullable === true)
      .sort(),
    ...(Object.keys(limits).length > 0 ? { limits } : {}),
  };
}

/** Перечисление поля: своё `enum` или ссылка на именованную схему (`allOf: [{ $ref }]`). */
const enumOf = (dto: string, field: string): string[] => {
  const prop = schemas[dto]?.properties?.[field];
  const ref = prop?.allOf?.[0]?.$ref?.split('/').pop();
  return [...((ref ? schemas[ref]?.enum : prop?.enum) ?? [])].sort();
};

describe('контракт FAQ (F09-7a)', () => {
  it('перечисления совпадают со снимком схемы и с типами фронта', () => {
    expect(enumOf('BookFaqItemResponseDto', 'status')).toEqual([...STATUSES].sort());
    expect(enumOf('BookFaqItemResponseDto', 'origin')).toEqual([...ORIGINS].sort());
    expect(enumOf('FaqWriteStepResponseDto', 'name')).toEqual([...STEP_NAMES].sort());
    expect(enumOf('FaqWriteDropResponseDto', 'reason')).toEqual([...DROP_REASONS].sort());
    expect(enumOf('FaqWriteStepResponseDto', 'status')).toEqual([...STEP_STATUSES].sort());
    expect(enumOf('FaqWriteResponseDto', 'status')).toEqual([...RUN_STATUSES].sort());
    expectTypeOf<FaqWriteStep['status']>().toEqualTypeOf<(typeof STEP_STATUSES)[number]>();
    expectTypeOf<ContentDraftStatus>().toEqualTypeOf<(typeof RUN_STATUSES)[number]>();
    expectTypeOf<FaqItemStatus>().toEqualTypeOf<(typeof STATUSES)[number]>();
    expectTypeOf<FaqItemOrigin>().toEqualTypeOf<(typeof ORIGINS)[number]>();
    expectTypeOf<FaqWriteStepName>().toEqualTypeOf<(typeof STEP_NAMES)[number]>();
    expectTypeOf<FaqDropReason>().toEqualTypeOf<(typeof DROP_REASONS)[number]>();
  });

  it.each(Object.entries(DTOS))('%s: поля, обязательность, nullable и пределы', (name, shape) => {
    expect(shapeOf(name)).toEqual(shape);
  });

  it('типы ответов фронта: те же поля и те же | null', () => {
    expectTypeOf<BookFaqItem>().toEqualTypeOf<{
      id: string;
      position: number;
      question: string;
      answer: string;
      isSpoiler: boolean;
      status: FaqItemStatus;
      origin: FaqItemOrigin;
      keywordIds: string[];
      createdAt: ISODate;
      updatedAt: ISODate;
    }>();
    expectTypeOf<EditorialFaqItem>().toEqualTypeOf<{
      question: string;
      answer: string;
      isSpoiler: boolean;
    }>();
    expectTypeOf<FaqWriteEstimate>().toEqualTypeOf<{
      keywords: number;
      summaryChapters: number;
      analysisBlocks: number;
      calls: number;
      stageUsd: LlmMoney;
      suggestedLimitUsd: LlmMoney;
    }>();
    expectTypeOf<FaqWriteStep>().toEqualTypeOf<{
      name: FaqWriteStepName;
      status: 'pending' | 'done' | 'skipped' | 'failed';
      note: string | null;
    }>();
    expectTypeOf<FaqWriteDrop>().toEqualTypeOf<{ question: string; reason: FaqDropReason }>();
    expectTypeOf<FaqWrite>().toEqualTypeOf<{
      id: string;
      bookVersionId: string;
      status: ContentDraftStatus;
      language: string;
      failedReason: string | null;
      operation: LlmOperation;
      steps: FaqWriteStep[];
      written: number | null;
      dropped: FaqWriteDrop[];
      costUsd: LlmMoney;
      createdAt: ISODate;
      updatedAt: ISODate;
    }>();
    expectTypeOf<FaqWriteState>().toEqualTypeOf<{ draft: FaqWrite | null }>();
    // `VersionPreview` общий для нескольких ответов; обзор книги отдаёт поле всегда (в схеме оно
    // обязательное — проверка ниже), остальные ответы с этим типом — нет: на фронте оно необязательное.
    expectTypeOf<VersionPreview['editorialFaq']>().toEqualTypeOf<EditorialFaqItem[] | undefined>();
  });

  it('обзор книги отдаёт editorialFaq всегда: обязательный массив EditorialFaqItemDto', () => {
    const overview = schemas.BookOverviewVersionDto;
    expect(overview?.required).toContain('editorialFaq');
    expect(overview?.properties?.editorialFaq).toMatchObject({
      type: 'array',
      items: { $ref: '#/components/schemas/EditorialFaqItemDto' },
    });
  });

  it('типы тел запросов фронта: те же поля и та же обязательность', () => {
    expectTypeOf<CreateBookFaqItemRequest>().toEqualTypeOf<{
      question: string;
      answer: string;
      isSpoiler?: boolean;
      keywordIds?: string[];
    }>();
    expectTypeOf<UpdateBookFaqItemRequest>().toEqualTypeOf<{
      question?: string;
      answer?: string;
      isSpoiler?: boolean;
      keywordIds?: string[];
    }>();
    expectTypeOf<ReorderBookFaqRequest>().toEqualTypeOf<{ ids: string[] }>();
  });
});
