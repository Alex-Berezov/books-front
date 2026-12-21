// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// T249: у страницы анализа нет правой колонки, поэтому `.content` занимает весь контейнер,
// а предел ширины держит сама схема отношений. Настоящую ширину меряет e2e/book-analysis.spec.ts.
const read = (rel: string) =>
  readFileSync(path.resolve(__dirname, '../../app/[lang]/book/[slug]', rel), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');

const css = read('analysis/analysis.module.scss');

// Тела всех правил, в селекторе которых есть `.name`, - со вложенными блоками (`@media`, `&`)
// целиком и в списках селекторов: предел ширины во вложенном блоке тоже предел (T255).
const rules = (source: string, name: string) => {
  const bodies: string[] = [];
  const selector = new RegExp(`\\.${name}(?![\\w-])`);
  let start = 0;
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === ';' || source[i] === '}') start = i + 1;
    if (source[i] !== '{') continue;
    const head = source.slice(start, i);
    let depth = 1;
    let end = i + 1;
    while (end < source.length && depth > 0) {
      if (source[end] === '{') depth += 1;
      if (source[end] === '}') depth -= 1;
      end += 1;
    }
    if (selector.test(head)) bodies.push(source.slice(i + 1, end - 1));
    start = i + 1;
  }
  return bodies;
};
const noWidth = /(?<!min-)(width|inline-size)\s*:/;

describe('ширина страницы анализа', () => {
  it('разбор видит правило во вложенном @media и в списке селекторов', () => {
    const sample = '.a { min-width: 0; @media (x) { max-width: 1px; } } .b, .a { color: red; }';
    expect(rules(sample, 'a')).toHaveLength(2);
    expect(rules(sample, 'a')[0]).toMatch(noWidth);
    expect(rules(sample, 'ab')).toHaveLength(0);
  });

  it('основной блок .content не ограничен по ширине ни в одном правиле', () => {
    expect(rules(css, 'content').length).toBeGreaterThan(0);
    for (const body of rules(css, 'content')) expect(body).not.toMatch(noWidth);
  });

  it('«Мир книги» ширину не ограничивает: при переходе с анализа она не прыгает', () => {
    const wiki = read('wiki/wiki.module.scss');
    expect(rules(wiki, 'content').length).toBeGreaterThan(0);
    for (const body of rules(wiki, 'content')) expect(body).not.toMatch(noWidth);
    // А карта мира держит свой предел, как схема отношений на анализе.
    expect(rules(wiki, 'mapFigure').join('\n')).toMatch(/max-width:[^;]*\$layout-max-width-md/);
  });

  it('схема отношений не растёт вместе с контентом', () => {
    expect(rules(css, 'relationSvg').join('\n')).toMatch(/max-width:\s*\$layout-max-width-md/);
  });
});
