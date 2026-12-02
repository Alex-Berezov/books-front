// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type {
  AddSeoKeywordRequest,
  BulkSeoKeywordsRequest,
  ISODate,
  SeoBulkResult,
  SeoCore,
  SeoCoreSection,
  SeoIntent,
  SeoKeyword,
  SeoKeywordEntity,
  SeoKeywordOrigin,
  SeoProviders,
  SeoCoreWrite,
  SeoCoreWriteEstimate,
  SeoCoreWriteStep,
  LlmMoney,
  SeoTarget,
  SeoVolumeTier,
  UpdateSeoKeywordRequest,
} from '@/types/api-schema';

/**
 * F09-1: рукописные типы SEO-ядра (`types/api-schema/seo-core.ts`) против снимка схемы бэкенда.
 * До вкладки «SEO» (F09-2) вызовов с этими типами нет, поэтому слой 2 `check:type-sync` их
 * не сверяет, а тела запросов он не сверяет никогда. Здесь сверяются состав полей,
 * обязательность, `nullable` и пределы DTO — по снимку (рантайм) — и те же поля и `| null`
 * в типах фронта (`expectTypeOf`, проверяется `yarn typecheck`: `__tests__` входит в tsconfig).
 */
interface SchemaProperty {
  nullable?: boolean;
  maxLength?: number;
  maxItems?: number;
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

const TARGETS = [
  'main_meta',
  'main_description',
  'main_faq',
  'summary',
  'analysis',
  'world',
  'world_entity',
  'excluded',
] as const;
const INTENTS = [
  'read',
  'plot',
  'meaning',
  'character',
  'quote',
  'question',
  'find',
  'offtopic',
] as const;
const ORIGINS = ['template', 'llm', 'dataforseo', 'gsc', 'manual'] as const;
const TIERS = ['high', 'mid', 'low'] as const;

interface DtoShape {
  keys: string[];
  required: string[];
  nullable: string[];
  limits?: Record<string, number>;
}

/** Ожидаемая форма каждого DTO: из неё же — типы фронта ниже. */
const DTOS: Record<string, DtoShape> = {
  SeoCoreResponseDto: {
    keys: [
      'builtAt',
      'gscSyncedAt',
      'lastCostUsd',
      'providers',
      'sections',
      'total',
      'versionId',
      'volumeSource',
    ],
    required: [
      'builtAt',
      'gscSyncedAt',
      'lastCostUsd',
      'providers',
      'sections',
      'total',
      'versionId',
      'volumeSource',
    ],
    nullable: ['builtAt', 'gscSyncedAt', 'lastCostUsd', 'volumeSource'],
  },
  // F09-4, решение `F09 | F09-4` Q1: состояние источников без значений ключей.
  SeoProvidersDto: {
    keys: ['gsc', 'volume'],
    required: ['gsc', 'volume'],
    nullable: [],
  },
  SeoCoreSectionDto: {
    keys: ['keywords', 'target'],
    required: ['keywords', 'target'],
    nullable: [],
  },
  SeoKeywordEntityDto: {
    keys: ['id', 'key', 'name'],
    required: ['id', 'key', 'name'],
    nullable: [],
  },
  SeoKeywordDto: {
    keys: [
      'editorLocked',
      'entity',
      'excludeReason',
      'gscClicks',
      'gscImpressions',
      'gscPosition',
      'id',
      'intent',
      'noPage',
      'origin',
      'phrase',
      'target',
      'tier',
      'volume',
      'volumeCheckedAt',
    ],
    required: [
      'editorLocked',
      'entity',
      'excludeReason',
      'gscClicks',
      'gscImpressions',
      'gscPosition',
      'id',
      'intent',
      'noPage',
      'origin',
      'phrase',
      'target',
      'tier',
      'volume',
      'volumeCheckedAt',
    ],
    nullable: [
      'entity',
      'excludeReason',
      'gscClicks',
      'gscImpressions',
      'gscPosition',
      'tier',
      'volume',
      'volumeCheckedAt',
    ],
  },
  SeoBulkResponseDto: { keys: ['updated'], required: ['updated'], nullable: [] },
  UpdateSeoKeywordDto: {
    keys: ['entityKey', 'excludeReason', 'target'],
    required: ['target'],
    nullable: [],
    limits: { entityKey: 120, excludeReason: 64 },
  },
  AddSeoKeywordDto: {
    keys: ['entityKey', 'excludeReason', 'phrase', 'target'],
    required: ['phrase', 'target'],
    nullable: [],
    limits: { entityKey: 120, excludeReason: 64, phrase: 200 },
  },
  BulkSeoKeywordsDto: {
    keys: ['entityKey', 'excludeReason', 'ids', 'target'],
    required: ['ids', 'target'],
    nullable: [],
    limits: { entityKey: 120, excludeReason: 64, ids: 500 },
  },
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

describe('контракт SEO-ядра (F09-1)', () => {
  it('перечисления совпадают со снимком схемы и с типами фронта', () => {
    expect(schemas.SeoTarget.enum).toEqual([...TARGETS]);
    expect([...(schemas.SeoIntent.enum ?? [])].sort()).toEqual([...INTENTS].sort());
    expect([...(schemas.SeoKeywordOrigin.enum ?? [])].sort()).toEqual([...ORIGINS].sort());
    expect([...(schemas.SeoVolumeTier.enum ?? [])].sort()).toEqual([...TIERS].sort());
    expectTypeOf<SeoTarget>().toEqualTypeOf<(typeof TARGETS)[number]>();
    expectTypeOf<SeoIntent>().toEqualTypeOf<(typeof INTENTS)[number]>();
    expectTypeOf<SeoKeywordOrigin>().toEqualTypeOf<(typeof ORIGINS)[number]>();
    expectTypeOf<SeoVolumeTier>().toEqualTypeOf<(typeof TIERS)[number]>();
  });

  it.each(Object.entries(DTOS))('%s: поля, обязательность, nullable и пределы', (name, shape) => {
    expect(shapeOf(name)).toEqual(shape);
  });

  it('типы ответов фронта: те же поля и те же | null', () => {
    expectTypeOf<SeoCore>().toEqualTypeOf<{
      versionId: string;
      builtAt: ISODate | null;
      volumeSource: string | null;
      lastCostUsd: number | null;
      providers: SeoProviders;
      gscSyncedAt: ISODate | null;
      total: number;
      sections: SeoCoreSection[];
    }>();
    expectTypeOf<SeoProviders>().toEqualTypeOf<{
      volume: 'dataforseo' | 'estimate';
      gsc: boolean;
    }>();
    expectTypeOf<SeoCoreSection>().toEqualTypeOf<{ target: SeoTarget; keywords: SeoKeyword[] }>();
    expectTypeOf<SeoKeywordEntity>().toEqualTypeOf<{ id: string; key: string; name: string }>();
    expectTypeOf<SeoKeyword>().toEqualTypeOf<{
      id: string;
      phrase: string;
      target: SeoTarget;
      entity: SeoKeywordEntity | null;
      intent: SeoIntent;
      origin: SeoKeywordOrigin;
      volume: number | null;
      volumeCheckedAt: ISODate | null;
      tier: SeoVolumeTier | null;
      excludeReason: string | null;
      gscImpressions: number | null;
      gscClicks: number | null;
      gscPosition: number | null;
      editorLocked: boolean;
      noPage: boolean;
    }>();
    expectTypeOf<SeoBulkResult>().toEqualTypeOf<{ updated: number }>();
    // F09-4: поля хода, по которым вкладка пишет траты DataForSEO и пометки шага.
    expectTypeOf<SeoCoreWriteEstimate['providerUsd']>().toEqualTypeOf<LlmMoney>();
    expectTypeOf<SeoCoreWrite['providerCostUsd']>().toEqualTypeOf<LlmMoney>();
    expectTypeOf<SeoCoreWriteStep['note']>().toEqualTypeOf<string | null>();
    for (const [dto, field] of [
      ['SeoCoreWriteEstimateDto', 'providerUsd'],
      ['SeoCoreWriteDto', 'providerCostUsd'],
      ['SeoCoreWriteStepDto', 'note'],
    ] as const) {
      expect(schemas[dto].required).toContain(field);
    }
    expect(schemas.SeoCoreWriteStepDto.properties?.note?.nullable).toBe(true);
  });

  it('типы тел запросов фронта: те же поля и та же обязательность', () => {
    expectTypeOf<UpdateSeoKeywordRequest>().toEqualTypeOf<{
      target: SeoTarget;
      entityKey?: string;
      excludeReason?: string;
    }>();
    expectTypeOf<AddSeoKeywordRequest>().toEqualTypeOf<{
      target: SeoTarget;
      entityKey?: string;
      excludeReason?: string;
      phrase: string;
    }>();
    expectTypeOf<BulkSeoKeywordsRequest>().toEqualTypeOf<{
      target: SeoTarget;
      entityKey?: string;
      excludeReason?: string;
      ids: string[];
    }>();
  });
});
