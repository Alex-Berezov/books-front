// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  addMoney,
  batchAlertDescription,
  batchModelIds,
  formatMoney,
  isPositiveMoney,
  isValidMoney,
  modelPriceLabel,
  normalizeMoney,
  toStageDraft,
  toStageRequest,
  unpricedAlertDescription,
  validateStageDraft,
  type StageDraft,
} from '@/components/admin/llm-settings/LlmSettings/llmSettings.utils';
import type { LlmModel, LlmStageSetting } from '@/types/api-schema';

/**
 * Проверки формы этапа F05-1s повторяют отказы сервера
 * (`books/src/modules/llm/dto/update-llm-stage-setting.dto.ts`, `llm.service.ts`): ловят до
 * запроса то, на что PUT ответит 400, и не блокируют то, что сервер примет.
 */

const priced = (id: string): LlmModel => ({
  id,
  name: id,
  contextLength: null,
  inputPerMTokUsd: '1.00000000',
  outputPerMTokUsd: '2.00000000',
  structuredOutputs: true,
  batchOnly: false,
});
const unpriced = (id: string): LlmModel => ({
  ...priced(id),
  inputPerMTokUsd: null,
  outputPerMTokUsd: null,
});

const MODELS = [priced('a'), priced('b'), unpriced('r')];

const draftOf = (overrides: Partial<StageDraft> = {}): StageDraft => ({
  model: 'a',
  fallbacks: [],
  temperature: '',
  maxTokens: '8000',
  enabled: true,
  maxPricePerMTok: '',
  ...overrides,
});

const SETTING: LlmStageSetting = {
  stage: 's',
  model: 'a',
  fallbacks: [],
  temperature: 0.3,
  maxTokens: 8000,
  enabled: true,
  maxPricePerMTok: '5.00000000',
  source: 'override',
  updatedAt: '2026-10-21T10:00:00.000Z',
};

describe('validateStageDraft', () => {
  it('пропускает допустимый черновик', () => {
    expect(validateStageDraft(draftOf(), MODELS)).toBeNull();
  });

  it.each<[string, Partial<StageDraft>, string]>([
    ['запасная совпала с основной', { fallbacks: ['a'] }, 'A fallback must differ'],
    [
      'запасных больше десяти',
      { fallbacks: Array.from({ length: 11 }, (_, i) => `f${i}`) },
      'At most 10 fallback models',
    ],
    ['температура выше 2', { temperature: '2.1' }, 'Temperature must be between 0 and 2'],
    ['температура отрицательная', { temperature: '-0.1' }, 'Temperature must be between 0 and 2'],
    ['температура не число', { temperature: 'hot' }, 'Temperature must be between 0 and 2'],
    ['maxTokens дробный', { maxTokens: '10.5' }, 'Max tokens must be a whole number'],
    ['maxTokens ноль', { maxTokens: '0' }, 'Max tokens must be between 1 and 200000'],
    ['maxTokens выше 200000', { maxTokens: '200001' }, 'Max tokens must be between 1 and 200000'],
    ['потолок цены 0', { maxPricePerMTok: '0' }, 'Price cap must be a positive amount'],
    ['потолок цены не сумма', { maxPricePerMTok: '1e3' }, 'Price cap must be a positive amount'],
    ['модели нет в каталоге', { model: 'gone' }, 'gone is not in the OpenRouter list'],
    ['запасная без цены без потолка', { fallbacks: ['r'] }, 'r has no fixed price'],
  ])('%s — отказ', (_, overrides, message) => {
    expect(validateStageDraft(draftOf(overrides), MODELS)).toContain(message);
  });

  it.each<[string, Partial<StageDraft>]>([
    ['температура 0 и 2 на границах', { temperature: '2' }],
    ['maxTokens 1 и 200000 на границах', { maxTokens: '200000' }],
    ['модель без цены с потолком', { model: 'r', maxPricePerMTok: '0.00000001' }],
  ])('%s — пропуск', (_, overrides) => {
    expect(validateStageDraft(draftOf(overrides), MODELS)).toBeNull();
  });

  it('каталог не загрузился — проверки по каталогу не делаются', () => {
    expect(validateStageDraft(draftOf({ model: 'r' }), [])).toBeNull();
  });
});

describe('toStageRequest', () => {
  it('этап override: поля уходят как пришли', () => {
    expect(toStageRequest(toStageDraft(SETTING), SETTING, MODELS)).toEqual({
      model: 'a',
      fallbacks: [],
      temperature: 0.3,
      maxTokens: 8000,
      enabled: true,
      maxPricePerMTok: '5.00000000',
    });
  });

  it('этап default: нетронутые поля уходят null, правленые — значением', () => {
    const setting = { ...SETTING, source: 'default' as const };
    const draft = { ...toStageDraft(setting), temperature: '0.7' };

    expect(toStageRequest(draft, setting, MODELS)).toMatchObject({
      temperature: 0.7,
      maxTokens: null,
      maxPricePerMTok: null,
    });
  });

  it('этап default с моделью без цены: нетронутый потолок цены уходит значением', () => {
    const setting = { ...SETTING, source: 'default' as const, fallbacks: ['r'] };

    expect(toStageRequest(toStageDraft(setting), setting, MODELS).maxPricePerMTok).toBe(
      '5.00000000'
    );
  });

  it('этап default без каталога: потолок цены уходит значением — цен не знаем', () => {
    const setting = { ...SETTING, source: 'default' as const };

    expect(toStageRequest(toStageDraft(setting), setting, []).maxPricePerMTok).toBe('5.00000000');
  });
});

describe('деньги строкой (В2)', () => {
  it.each([
    ['100', '100.00000000'],
    ['0', '0.00000000'],
    ['007.50', '7.5'],
  ])('%s и %s — одна сумма', (left, right) => {
    expect(normalizeMoney(left)).toBe(normalizeMoney(right));
  });

  it('показ без хвостовых нулей и без округления', () => {
    expect(formatMoney('100.00000000')).toBe('$100');
    expect(formatMoney('1.23456789')).toBe('$1.23456789');
    expect(formatMoney('0.50000000')).toBe('$0.5');
    expect(formatMoney(null)).toBe('—');
  });

  it('разные суммы различаются', () => {
    expect(normalizeMoney('10.00000001')).not.toBe(normalizeMoney('10'));
  });

  it('сумма — до шести цифр и восьми знаков, пустое и минус — нет', () => {
    expect(isValidMoney('123456.12345678')).toBe(true);
    expect(isValidMoney('1234567')).toBe(false);
    expect(isValidMoney('1.123456789')).toBe(false);
    expect(isValidMoney('')).toBe(false);
    expect(isValidMoney('-1')).toBe(false);
    expect(isPositiveMoney('0.00000000')).toBe(false);
    expect(isPositiveMoney('0.00000001')).toBe(true);
  });
});

describe('modelPriceLabel', () => {
  it('каталог не загрузился — «цена неизвестна», а не «нет в списке»', () => {
    expect(modelPriceLabel(undefined, false)).toBe('price unknown: the model list is unavailable');
    expect(modelPriceLabel(undefined, true)).toBe('not in the OpenRouter list');
  });
});

describe('addMoney — сумма строкой без перевода в число (F06-5b)', () => {
  it('восемь знаков без потери точности, без хвостовых нулей', () => {
    expect(addMoney('0.1', '0.2')).toBe('0.3');
    expect(addMoney('0.00000001', '0.99999999')).toBe('1');
    expect(addMoney('1.25000000', '2', '0.5')).toBe('3.75');
    expect(addMoney()).toBe('0');
  });

  it('слагаемое не по форме суммы — null, а не падение', () => {
    expect(addMoney('1', '')).toBeNull();
    expect(addMoney('NaN')).toBeNull();
    expect(addMoney('-1')).toBeNull();
  });
});

describe('batchModelIds — модели Batch API у этапа (решения арбитра 14.11.2026)', () => {
  const batchOf = (id: string): LlmModel => ({ ...priced(id), batchOnly: true });
  const models = [
    priced('a'),
    batchOf('a:batch'),
    batchOf('b:batch'),
    priced('x:batch'),
    batchOf('noname'),
    { ...unpriced('c:batch'), batchOnly: true },
  ];

  it('по правилу бэкенда: флаг каталога + суффикс :batch + цена; по порядку, без повторов', () => {
    expect(
      batchModelIds({ model: 'b:batch', fallbacks: ['a', 'a:batch', 'b:batch'] }, models, true)
    ).toEqual({
      ids: ['b:batch', 'a:batch'],
      unpriced: [],
      fallbackOnly: false,
      unpricedLast: null,
      batchLast: 'a:batch',
      noAnswer: false,
      guess: null,
    });
  });

  it('суффикс без флага каталога и флаг без суффикса — не батч (бэкенд их не шлёт батчем)', () => {
    expect(batchModelIds({ model: 'x:batch', fallbacks: ['noname'] }, models, true).ids).toEqual(
      []
    );
  });

  it('модель Batch API без фиксированной цены — отдельно: бэкенд её пропускает', () => {
    expect(batchModelIds({ model: 'a', fallbacks: ['c:batch'] }, models, true)).toEqual({
      ids: [],
      unpriced: ['c:batch'],
      fallbackOnly: false,
      unpricedLast: 'c:batch',
      batchLast: null,
      noAnswer: false,
      guess: null,
    });
  });

  it('только запасные — помечено: батч ждут лишь вызовы после отказа основной', () => {
    expect(batchModelIds({ model: 'a', fallbacks: ['a:batch'] }, models, true).fallbackOnly).toBe(
      true
    );
  });

  it('первой отвечает модель, которую сервер не пропускает: от неё и считается «только запасные»', () => {
    // Основная без цены пропускается, запасная batch отвечает на каждый вызов.
    expect(
      batchModelIds({ model: 'c:batch', fallbacks: ['a:batch'] }, models, true).fallbackOnly
    ).toBe(false);
    // Основная без цены пропускается, первой отвечает обычная 'a', batch — только после её отказа.
    expect(
      batchModelIds({ model: 'c:batch', fallbacks: ['a', 'b:batch'] }, models, true).fallbackOnly
    ).toBe(true);
    // Batch API без явного :batch сервер пропускает так же.
    expect(
      batchModelIds({ model: 'noname', fallbacks: ['a:batch'] }, models, true).fallbackOnly
    ).toBe(false);
    // :batch без флага каталога (batch_unknown) — тоже.
    expect(
      batchModelIds({ model: 'x:batch', fallbacks: ['a:batch'] }, models, true).fallbackOnly
    ).toBe(false);
  });

  it('последняя модель цепочки: без цены или batch — названа; одна модель без цены — этап не ответит', () => {
    expect(batchModelIds({ model: 'c:batch', fallbacks: ['a'] }, models, true)).toMatchObject({
      unpricedLast: null,
      batchLast: null,
    });
    expect(batchModelIds({ model: 'c:batch', fallbacks: [] }, models, true)).toMatchObject({
      unpricedLast: null,
      fallbackOnly: false,
      noAnswer: true,
    });
    expect(batchModelIds({ model: 'a', fallbacks: ['a:batch'] }, models, true).batchLast).toBe(
      'a:batch'
    );
  });

  it('последняя считается без моделей, которые сервер пропускает всегда', () => {
    // За b:batch только модель без цены: вызов вне задачи кончится отказом на b:batch.
    expect(
      batchModelIds({ model: 'a', fallbacks: ['b:batch', 'c:batch'] }, models, true)
    ).toMatchObject({ batchLast: 'b:batch', unpricedLast: 'c:batch', noAnswer: false });
    // За c:batch только Batch API без :batch: после c:batch отвечать некому.
    expect(
      batchModelIds({ model: 'a', fallbacks: ['c:batch', 'noname'] }, models, true)
    ).toMatchObject({ unpricedLast: 'c:batch', batchLast: null, noAnswer: false });
    // Все модели пропускаются всегда — этап не ответит ни разу.
    expect(batchModelIds({ model: 'c:batch', fallbacks: [] }, models, true)).toMatchObject({
      noAnswer: true,
      unpricedLast: null,
    });
    // Без моделей без цены: Batch API без :batch и :batch без флага — тоже.
    expect(batchModelIds({ model: 'noname', fallbacks: ['x:batch'] }, models, true)).toMatchObject({
      noAnswer: true,
      unpriced: [],
      ids: [],
    });
    expect(
      batchModelIds({ model: 'c:batch', fallbacks: ['noname', 'x:batch'] }, models, true).noAnswer
    ).toBe(true);
  });

  it('текст о модели без цены: последняя названа и «отвечать некому», иначе — следующая запасная', () => {
    const last = unpricedAlertDescription({ unpricedLast: 'c:batch' });
    expect(last).toContain('A call that reaches c:batch fails: no model from it on can answer');
    expect(last).not.toContain('the next model that can answer takes the call');
    const middle = unpricedAlertDescription({ unpricedLast: null });
    expect(middle).toContain('the next model that can answer takes the call');
    expect(middle).not.toContain('fails');
  });

  it('текст батча: ветка «только запасные» против «каждый вызов задачи ждёт»', () => {
    const only = batchAlertDescription({ fallbackOnly: true, batchLast: null });
    expect(only).toContain('When the first model of the chain that can answer fails');
    expect(only).not.toContain('every call');
    const every = batchAlertDescription({ fallbackOnly: false, batchLast: null });
    expect(every).toContain('every call of a background task waits');
    expect(every).not.toContain('When the first model of the chain that can answer fails');
  });

  it('текст батча называет пропуски вне задачи и после обрыва; batch последняя — вызов кончится отказом', () => {
    const next = batchAlertDescription({ fallbackOnly: false, batchLast: null });
    expect(next).toContain('outside a background task');
    expect(next).toContain('was cut off');
    expect(next).toContain('goes to the next one');
    const last = batchAlertDescription({ fallbackOnly: false, batchLast: 'a:batch' });
    expect(last).toContain('no model after a:batch can answer, so such a call fails there');
    expect(last).not.toContain('goes to the next one');
  });

  it('модели нет в загруженном каталоге — не батч', () => {
    expect(batchModelIds({ model: 'gone:batch', fallbacks: [] }, models, true).ids).toEqual([]);
  });

  it('каталог без поля batchOnly (бэкенд старше фронта) — догадка по суффиксу с причиной', () => {
    const old = [{ ...priced('a'), batchOnly: undefined as unknown as boolean }];
    expect(batchModelIds({ model: 'x:batch', fallbacks: ['a'] }, old, true)).toEqual({
      ids: ['x:batch'],
      unpriced: [],
      fallbackOnly: false,
      unpricedLast: null,
      batchLast: null,
      noAnswer: false,
      guess: 'no_flag',
    });
  });

  it('смешанный каталог: у части моделей поля нет — тоже догадка', () => {
    const mixed = [
      batchOf('a:batch'),
      { ...priced('b'), batchOnly: undefined as unknown as boolean },
    ];
    expect(batchModelIds({ model: 'a:batch', fallbacks: [] }, mixed, true).guess).toBe('no_flag');
  });

  it('каталог не загрузился или пуст — догадка по суффиксу «нет каталога»', () => {
    expect(batchModelIds({ model: 'x:batch', fallbacks: ['a', 'x:batch'] }, [], false)).toEqual({
      ids: ['x:batch'],
      unpriced: [],
      fallbackOnly: false,
      unpricedLast: null,
      batchLast: null,
      noAnswer: false,
      guess: 'no_catalog',
    });
    expect(batchModelIds({ model: 'x:batch', fallbacks: [] }, [], true).guess).toBe('no_catalog');
  });
});
