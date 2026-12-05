import { describe, expect, it } from 'vitest';
import {
  hasLlmStageLabel,
  LLM_STAGE_LABELS,
  llmStageLabel,
  llmStageRunName,
} from '@/lib/admin/llm-stages';

describe('llm-stages', () => {
  it('каждому этапу настроек — название без подчёркиваний и пояснение', () => {
    // 28 этапов реестра бэкенда на 05.12.2026 (`*_STAGE` в модулях перевода, `T187`; +4 хода мира F08-4a, +1 страница пары F08-8e, +2 хода SEO-ядра F09-3, +1 ход меты F09-6, +2 хода FAQ F09-7a).
    expect(Object.keys(LLM_STAGE_LABELS)).toHaveLength(28);
    for (const [stage, label] of Object.entries(LLM_STAGE_LABELS)) {
      expect(label.title, stage).not.toContain('_');
      expect(label.title, stage).not.toBe(stage);
      expect(label.description.length, stage).toBeGreaterThan(10);
    }
  });

  it('этапы хода мира (`WORLD_WRITE_STAGE_DEFINITIONS` бэкенда) подписаны по-русски, без номера шага', () => {
    expect({
      world_select: llmStageLabel('world_select').title,
      world_page_write: llmStageLabel('world_page_write').title,
      world_pair_write: llmStageLabel('world_pair_write').title,
      world_external_write: llmStageLabel('world_external_write').title,
      world_review: llmStageLabel('world_review').title,
    }).toEqual({
      world_select: 'Мир: герои и формы имени',
      world_page_write: 'Мир: страница героя',
      world_pair_write: 'Мир: страница пары',
      world_external_write: 'Мир: внешние блоки',
      world_review: 'Мир: проверка',
    });
    // Шаги хода на экране считаются с 1: «шаг 0» в пояснении сбивал бы с «Step 1» панели.
    expect(llmStageLabel('world_select').description).not.toMatch(/шаг 0/);
  });

  it('этапы хода «Build SEO core» (`SEO_CORE_WRITE_STAGE_DEFINITIONS` бэкенда, F09-3) подписаны по-русски', () => {
    expect(hasLlmStageLabel('seo_core_expand')).toBe(true);
    expect(hasLlmStageLabel('seo_core_classify')).toBe(true);
    expect(llmStageLabel('seo_core_expand').title).toBe('SEO: расширение ядра');
    expect(llmStageLabel('seo_core_classify').title).toBe('SEO: разметка запросов');
  });

  it('этап хода «Generate meta from core» (`SEO_META_WRITE_STAGE` бэкенда, F09-6) подписан по-русски', () => {
    expect(hasLlmStageLabel('seo_meta_write')).toBe(true);
    expect(llmStageLabel('seo_meta_write').title).toBe('SEO: мета главной и описание');
    expect(llmStageLabel('seo_meta_write').description).toContain('main_meta');
    expect(llmStageLabel('seo_meta_write').description).toContain('main_description');
  });

  it('этапы хода «Write FAQ» (`FAQ_WRITE_STAGE`, `FAQ_REVIEW_STAGE` бэкенда, F09-7a) подписаны по-русски', () => {
    expect(hasLlmStageLabel('faq_write')).toBe(true);
    expect(hasLlmStageLabel('faq_review')).toBe(true);
    expect(llmStageLabel('faq_write').title).toBe('FAQ: вопросы и ответы');
    expect(llmStageLabel('faq_write').description).toContain('main_faq');
    expect(llmStageLabel('faq_review').title).toBe('FAQ: проверка ответов');
  });

  it('этап без подписи — техническое имя без пояснения, и для имени из прототипа тоже', () => {
    expect(llmStageLabel('brand_new_stage')).toEqual({ title: 'brand_new_stage', description: '' });
    expect(llmStageLabel('constructor')).toEqual({ title: 'constructor', description: '' });
    expect(hasLlmStageLabel('constructor')).toBe(false);
    expect(hasLlmStageLabel('brand_new_stage')).toBe(false);
    expect(hasLlmStageLabel('translate')).toBe(true);
  });

  it('имя на экранах запуска — из того же словаря; кусок досье идёт под досье', () => {
    expect(llmStageRunName('check_semantic')).toBe('Meaning check');
    expect(llmStageRunName('check_language_jev')).toBe('Language review');
    expect(llmStageRunName('new_stage')).toBe('new_stage');
    expect(llmStageRunName('dossier_part')).toBe('Dossier');
    expect(llmStageRunName('summary_review')).toBe('summary_review');
    expect(llmStageRunName('toString')).toBe('toString');
  });
});
