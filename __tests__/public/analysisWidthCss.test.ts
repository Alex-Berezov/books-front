// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// T249: у страницы анализа нет правой колонки, поэтому `.content` занимает весь контейнер,
// а предел ширины держит сама схема отношений. Настоящую ширину меряет e2e/book-analysis.spec.ts.
const css = readFileSync(
  path.resolve(__dirname, '../../app/[lang]/book/[slug]/analysis/analysis.module.scss'),
  'utf8'
)
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\/\/.*$/gm, '');

const rule = (name: string) => css.match(new RegExp(`\\.${name}\\s*\\{([^}]*)\\}`))?.[1];

describe('ширина страницы анализа', () => {
  it('основной блок .content не ограничен по ширине', () => {
    expect(rule('content')).toBeDefined();
    expect(rule('content')).not.toMatch(/(?<!min-)(width|inline-size)\s*:/);
  });

  it('схема отношений не растёт вместе с контентом', () => {
    expect(rule('relationSvg')).toMatch(/max-width:\s*\$layout-max-width-md/);
  });
});
