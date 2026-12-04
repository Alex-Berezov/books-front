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
  SeoCoverage,
  SeoCoverageWarning,
  SeoEntityCoverage,
  SeoKeywordCoverage,
  SeoKeywordUsage,
  SeoMetaProposal,
  SeoMetaWrite,
  SeoMetaWriteEstimate,
  SeoMetaWriteState,
  SeoMetaWriteStep,
  SeoPlacementRequest,
  SummaryWrite,
  AnalysisWrite,
  WorldWrite,
  ContentDraftStatus,
  LlmOperation,
} from '@/types/api-schema';

/**
 * F09-1: рукописные типы SEO-ядра (`types/api-schema/seo-core.ts`) против снимка схемы бэкенда.
 * До вкладки «SEO» (F09-2) вызовов с этими типами нет, поэтому слой 2 `check:type-sync` их
 * не сверяет, а тела запросов он не сверяет никогда. Здесь сверяются состав полей,
 * обязательность, `nullable` и пределы DTO — по снимку (рантайм) — и те же поля и `| null`
 * в типах фронта (`expectTypeOf`, проверяется `yarn typecheck`: `__tests__` входит в tsconfig).
 */
interface SchemaProperty {
  enum?: string[];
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
  SeoProvidersResponseDto: {
    keys: ['gsc', 'volume'],
    required: ['gsc', 'volume'],
    nullable: [],
  },
  SeoCoreSectionResponseDto: {
    keys: ['keywords', 'target'],
    required: ['keywords', 'target'],
    nullable: [],
  },
  SeoKeywordEntityResponseDto: {
    keys: ['id', 'key', 'name'],
    required: ['id', 'key', 'name'],
    nullable: [],
  },
  // F09-6: `usage` — использование в тексте раздела, `null` без проверенного текста.
  SeoKeywordResponseDto: {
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
      'usage',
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
      'usage',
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
      'usage',
      'volume',
      'volumeCheckedAt',
    ],
  },
  SeoKeywordUsageResponseDto: {
    keys: ['checkedAt', 'exact', 'found', 'primary'],
    required: ['checkedAt', 'exact', 'found', 'primary'],
    nullable: [],
  },
  // F09-6: сводка покрытия у ходов пересказа, анализа и мира.
  SeoCoverageResponseDto: {
    keys: ['keywords', 'primaryTotal', 'primaryUsed', 'warnings'],
    required: ['keywords', 'primaryTotal', 'primaryUsed', 'warnings'],
    nullable: [],
  },
  SeoKeywordCoverageResponseDto: {
    keys: ['exact', 'found', 'id', 'phrase', 'primary'],
    required: ['exact', 'found', 'id', 'phrase', 'primary'],
    nullable: [],
  },
  SeoCoverageWarningResponseDto: {
    keys: ['exact', 'kind', 'page', 'phrase', 'share'],
    required: ['exact', 'kind', 'page', 'phrase', 'share'],
    nullable: ['exact', 'page', 'phrase', 'share'],
  },
  // Ключ сущности и поля сводки одним объектом, без обёртки `coverage`.
  SeoEntityCoverageResponseDto: {
    keys: ['entityKey', 'keywords', 'primaryTotal', 'primaryUsed', 'warnings'],
    required: ['entityKey', 'keywords', 'primaryTotal', 'primaryUsed', 'warnings'],
    nullable: [],
  },
  // F09-6: ход «Generate meta from core».
  SeoMetaWriteEstimateResponseDto: {
    keys: ['calls', 'descriptionKeywords', 'metaKeywords', 'stageUsd', 'suggestedLimitUsd'],
    required: ['calls', 'descriptionKeywords', 'metaKeywords', 'stageUsd', 'suggestedLimitUsd'],
    nullable: [],
  },
  SeoMetaWriteStepResponseDto: {
    keys: ['name', 'note', 'status'],
    required: ['name', 'note', 'status'],
    nullable: ['note'],
  },
  SeoMetaProposalResponseDto: {
    keys: ['description', 'metaDescription', 'metaTitle'],
    required: ['description', 'metaDescription', 'metaTitle'],
    nullable: ['description', 'metaDescription', 'metaTitle'],
  },
  SeoMetaWriteResponseDto: {
    keys: [
      'bookVersionId',
      'costUsd',
      'createdAt',
      'failedReason',
      'id',
      'language',
      'operation',
      'proposal',
      'status',
      'steps',
      'updatedAt',
    ],
    required: [
      'bookVersionId',
      'costUsd',
      'createdAt',
      'failedReason',
      'id',
      'language',
      'operation',
      'proposal',
      'status',
      'steps',
      'updatedAt',
    ],
    nullable: ['failedReason'],
  },
  SeoMetaWriteStateResponseDto: { keys: ['draft'], required: ['draft'], nullable: ['draft'] },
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
      usage: SeoKeywordUsage | null;
    }>();
    expectTypeOf<SeoKeywordUsage>().toEqualTypeOf<{
      found: boolean;
      exact: number;
      primary: boolean;
      checkedAt: ISODate;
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

  it('F09-6: сводка покрытия и ход меты — те же поля и те же | null; seoCoverage необязательно', () => {
    expectTypeOf<SeoKeywordCoverage>().toEqualTypeOf<{
      id: string;
      phrase: string;
      primary: boolean;
      found: boolean;
      exact: number;
    }>();
    expectTypeOf<SeoCoverageWarning>().toEqualTypeOf<{
      kind: 'overuse' | 'density' | 'primary_missing';
      phrase: string | null;
      exact: number | null;
      page: number | null;
      share: number | null;
    }>();
    expect(
      [...(schemas.SeoCoverageWarningResponseDto.properties?.kind?.enum ?? [])].sort()
    ).toEqual(['density', 'overuse', 'primary_missing']);
    expectTypeOf<SeoCoverage>().toEqualTypeOf<{
      primaryUsed: number;
      primaryTotal: number;
      keywords: SeoKeywordCoverage[];
      warnings: SeoCoverageWarning[];
    }>();
    expectTypeOf<SeoEntityCoverage>().toEqualTypeOf<{
      entityKey: string;
      primaryUsed: number;
      primaryTotal: number;
      keywords: SeoKeywordCoverage[];
      warnings: SeoCoverageWarning[];
    }>();
    expectTypeOf<SummaryWrite['seoCoverage']>().toEqualTypeOf<SeoCoverage | undefined>();
    expectTypeOf<AnalysisWrite['seoCoverage']>().toEqualTypeOf<SeoCoverage | undefined>();
    expectTypeOf<WorldWrite['seoCoverage']>().toEqualTypeOf<SeoEntityCoverage[] | undefined>();
    for (const dto of ['SummaryWriteDto', 'AnalysisWriteDto', 'WorldWriteDto']) {
      expect(Object.keys(schemas[dto].properties ?? {})).toContain('seoCoverage');
      expect(schemas[dto].required).not.toContain('seoCoverage');
    }

    expectTypeOf<SeoMetaWriteEstimate>().toEqualTypeOf<{
      metaKeywords: number;
      descriptionKeywords: number;
      calls: number;
      stageUsd: LlmMoney;
      suggestedLimitUsd: LlmMoney;
    }>();
    expectTypeOf<SeoMetaWriteStep>().toEqualTypeOf<{
      name: 'meta' | 'description';
      status: 'pending' | 'done' | 'skipped' | 'failed';
      note: string | null;
    }>();
    expectTypeOf<SeoMetaProposal>().toEqualTypeOf<{
      metaTitle: string | null;
      metaDescription: string | null;
      description: string | null;
    }>();
    expectTypeOf<SeoMetaWrite>().toEqualTypeOf<{
      id: string;
      bookVersionId: string;
      status: ContentDraftStatus;
      language: string;
      failedReason: string | null;
      operation: LlmOperation;
      steps: SeoMetaWriteStep[];
      proposal: SeoMetaProposal;
      costUsd: LlmMoney;
      createdAt: ISODate;
      updatedAt: ISODate;
    }>();
    expectTypeOf<SeoMetaWriteState>().toEqualTypeOf<{ draft: SeoMetaWrite | null }>();
  });

  it('типы тел запросов фронта: те же поля и та же обязательность', () => {
    // F09-6: общая база тел — `SeoPlacementDto` бэкенда; правка — она же.
    expectTypeOf<SeoPlacementRequest>().toEqualTypeOf<{
      target: SeoTarget;
      entityKey?: string;
      excludeReason?: string;
    }>();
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
