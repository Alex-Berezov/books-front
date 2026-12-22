// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import postcss from 'postcss';
import * as sass from 'sass';
import { describe, expect, it } from 'vitest';

// T249: у страницы анализа нет правой колонки, поэтому `.content` занимает весь контейнер,
// а предел ширины держит сама схема отношений. Настоящую ширину меряет e2e/book-analysis.spec.ts.
// T255: правила читаются из СКОМПИЛИРОВАННОГО css (sass раскрывает `&`, вложенность, `#{}`, `@include`,
// `@extend`, токены), разбирает его postcss: строки, `url(...)`, комментарии и экраны - его забота
// (решение арбитра `T255 (остаток) | подход-разбора-css`).
const root = path.resolve(__dirname, '../..');
const options: sass.Options<'sync'> = {
  importers: [
    {
      findFileUrl: (url: string) =>
        url.startsWith('@/') ? pathToFileURL(path.join(root, url.slice(2))) : null,
    },
  ],
  loadPaths: [root],
  // Предупреждения устаревшего синтаксиса sass не относятся к проверке и забивают вывод теста.
  logger: sass.Logger.silent,
  style: 'compressed',
};

type Decl = { prop: string; value: string; important: boolean };
type CssRule = { selector: string; decls: Decl[]; conditional: boolean };

// Правило под at-правилом (`@media`, `@supports`, `@container`) действует не всегда; `@layer` - всегда.
const conditionalAt = (node: postcss.Rule) => {
  for (let up = node.parent; up && up.type !== 'root'; up = up.parent)
    if (up.type === 'atrule' && (up as postcss.AtRule).name.toLowerCase() !== 'layer') return true;
  return false;
};
// Имена свойств в css не зависят от регистра: `Width` - та же ширина.
const parsed = (css: string): CssRule[] => {
  const rules: CssRule[] = [];
  postcss.parse(css).walkRules((rule) => {
    const decls: Decl[] = [];
    rule.each((node) => {
      if (node.type === 'decl')
        decls.push({
          prop: node.prop.toLowerCase(),
          value: node.value.trim(),
          important: Boolean(node.important),
        });
    });
    rules.push({ selector: rule.selector, decls, conditional: conditionalAt(rule) });
  });
  return rules;
};
const compiled = (source: string) => parsed(sass.compileString(source, options).css);

// Предел - сам токен `$layout-max-width-md`, а не его нынешнее число: после импортов проверяемого
// файла токен переопределяется меткой, и хардкод `800px` с ней не совпадает. Метка ставится после
// последнего `@import`: `mixins.scss` импортирует токены заново и вернул бы прежнее значение.
// Меток две: sass сворачивает `max($токен, 1100px)` в большую метку, и предел шире токена проходил бы;
// настоящий предел совпадает с меткой в обеих.
const cap = '7391px';
const marks = [cap, '1px'];
const withCapMark = (source: string, mark: string) => {
  const imports = [...source.matchAll(/@import\s[^;]*;/g)];
  const last = imports.at(-1);
  if (!last || !imports.some(([line]) => /['"]@\/styles\/tokens(\.scss)?['"]/.test(line)))
    throw new Error('нет @import токенов - метку предела ставить некуда');
  const at = last.index + last[0].length;
  return `${source.slice(0, at)}\n$layout-max-width-md: ${mark};${source.slice(at)}`;
};
const compiledWithCap = (source: string, mark: string, file?: string) =>
  parsed(
    sass.compileString(
      withCapMark(source, mark),
      file ? { ...options, url: pathToFileURL(file) } : options
    ).css
  );
const compiledFile = (rel: string, mark: string) => {
  const file = path.resolve(__dirname, '../../app/[lang]/book/[slug]', rel);
  return compiledWithCap(readFileSync(file, 'utf8'), mark, file);
};

// Разбивка селектора по верхнему уровню: разделители внутри `()`, `[]` и кавычек не считаются.
const topLevel = (text: string, separators: RegExp) => {
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let current = '';
  let escaped = false;
  for (const ch of text) {
    if (escaped) {
      escaped = false;
      current += ch;
      continue;
    }
    if (ch === '\\') escaped = true;
    if (quote) {
      if (ch === quote && !escaped) quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    if (!quote && depth === 0 && separators.test(ch)) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
};
// Последний составной селектор: то, к чему правило относится само (`.a .b:hover` -> `.b:hover`).
const subject = (selector: string) => topLevel(selector, /[\s>+~]/).at(-1) ?? '';

// Правила, чей предмет - сам элемент `.name` (любое состояние: `:hover`, `.dark &`, `:is(.name)`).
// Псевдоэлемент (`::after`) и потомок (`.name img`) - не сам элемент; `:not()`/`:has()` - не он.
const rulesOf = (rules: CssRule[], name: string) => {
  const own = new RegExp(`\\.${name}(?![\\w-])`);
  return rules.filter((rule) =>
    topLevel(rule.selector, /,/).some((sel) => {
      const target = subject(sel);
      // Псевдоэлемент пишут и одним двоеточием (`:after`): sass оставляет запись как есть.
      return (
        !/::|:(before|after|first-line|first-letter)(?![\w-])/i.test(target) &&
        own.test(target.replace(/:(not|has)\([^)]*\)/gi, ''))
      );
    })
  );
};
const decls = (rules: CssRule[], prop: RegExp) =>
  rules.flatMap((rule) =>
    rule.decls
      .filter((decl) => prop.test(decl.prop))
      .map((decl) => ({ ...decl, conditional: rule.conditional, selector: rule.selector }))
  );

// Ширину блока задаёт размер или основа flex; `flex` без размера в основе (`flex: 1`) - не задаёт.
// Размер - любое число с единицей (кроме нулевого), функция, переменная или ключевое слово по
// содержимому (`content`, `max-content`, `min-content`, `fit-content`): список единиц не ведём.
const sizeValue = (value: string) =>
  /\b(calc|min|max|clamp|var|env|fit-content)\(/i.test(value) ||
  /(^|\s)((min|max|fit)-)?content(\s|$)/i.test(value) ||
  value
    .split(/\s+/)
    .some(
      (token) => /^[+-]?(\d*\.)?\d+[a-z%]+$/i.test(token) && !/^[+-]?0*\.?0*[a-z%]+$/i.test(token)
    );
// Единственный список свойств ширины: его читают и `unlimited`, и `capped`.
// limit - предел (`max-*`); size - размер (`width`); floor - нижняя граница `min-*`: всё, кроме нуля
// с цифрой (`0`, `0px`, `.0rem`), `auto` и сброса; неизвестное слово (`stretch`, `inherit`) - граница,
// `100%` снимает предел: элемент не уже контейнера; basis - основа flex с размером или `composes`;
// reset - `all: unset/initial/inherit/revert` сбрасывает и предел (inherit берёт предел родителя).
// `border-width`, `stroke-width` - не ширина.
type WidthRole = 'limit' | 'size' | 'floor' | 'basis' | 'reset';
const widthRole = ({ prop, value }: Decl): WidthRole | null => {
  if (/^max-(width|inline-size)$/.test(prop)) return 'limit';
  if (/^(width|inline-size)$/.test(prop)) return 'size';
  if (/^min-(width|inline-size)$/.test(prop))
    return /^([+-]?(0+\.?0*|\.0+)[a-z%]*|auto|initial|unset|revert)$/i.test(value) ? null : 'floor';
  if (prop === 'flex-basis' || prop === 'composes') return 'basis';
  if (prop === 'flex') return sizeValue(value) ? 'basis' : null;
  if (prop === 'all')
    return /^(unset|initial|inherit|revert|revert-layer)$/i.test(value) ? 'reset' : null;
  return null;
};
// «Без предела» - ни одно правило элемента ширину не задаёт. Сброс `all` ширину не задаёт, только если
// возвращает исходную (`unset`, `initial`, `revert`): `inherit` и `revert-layer` берут её у родителя
// или прежнего слоя. Для `capped` любой сброс снимает предел.
const unlimited = (rules: CssRule[], name: string) => {
  const own = rulesOf(rules, name);
  return (
    own.length > 0 &&
    !own.some((rule) =>
      rule.decls.some((decl) => {
        const role = widthRole(decl);
        return role !== null && (role !== 'reset' || !/^(unset|initial|revert)$/i.test(decl.value));
      })
    )
  );
};

const isCap = (value: string, mark: string) => value === mark || value === `min(100%,${mark})`;
// Предел держит каждое `max-width` элемента: токен или min(100%, токен), без `!important`, и хоть одно
// вне @media. Прочие размеры элемента не шире контейнера: `100%`, `auto` или ноль, иначе предел обходят.
// Предел - на самом элементе (`.name` в списке селекторов), а не только в состоянии или под предком.
const capped = (rules: CssRule[], name: string, mark = cap) => {
  const sized = decls(rulesOf(rules, name), /./).filter((decl) => widthRole(decl));
  const limits = sized.filter((decl) => widthRole(decl) === 'limit');
  const base = (selector: string) => topLevel(selector, /,/).includes(`.${name}`);
  return (
    limits.some((decl) => !decl.conditional && base(decl.selector)) &&
    sized.every((decl) =>
      widthRole(decl) === 'limit'
        ? isCap(decl.value, mark) && !decl.important
        : widthRole(decl) === 'size' && /^(100%|auto|0)$/.test(decl.value)
    )
  );
};

// Предел файла - токен: совпадает с меткой при каждой метке.
const cappedByToken = (compile: (mark: string) => CssRule[], name: string) =>
  marks.every((mark) => capped(compile(mark), name, mark));

describe('ширина страницы анализа', () => {
  it('разбор находит сам элемент: вложенность, список селекторов, состояние и обёртка', () => {
    const css = compiled(
      `.a { min-width: 0; &:hover { width: 1px; } .dark & { width: 2px; } :global(.x) & { width: 3px; } } .b, .a { color: red; }`
    );
    expect(rulesOf(css, 'a')).toHaveLength(5);
    expect(decls(rulesOf(css, 'a'), /^width$/)).toHaveLength(3);
  });

  it('потомок, псевдоэлемент, другой класс с тем же началом и суффикс не считаются элементом', () => {
    const css = compiled(
      `.a { img { width: 1px; } &::after { width: 2px; } &:before { width: 7px; } &-sfx { width: 3px; } } .ab { width: 4px; } .a .b { width: 5px; } .x:not(.a) { width: 6px; } .y:has(.a) { width: 8px; }`
    );
    expect(decls(rulesOf(css, 'a'), /^width$/)).toHaveLength(0);
    expect(decls(rulesOf(css, 'b'), /^width$/)).toHaveLength(1);
  });

  it(':is() и :where() целят в элемент; запятые и пробелы внутри скобок селектор не рвут', () => {
    const css = compiled(
      `.p :is(.a, .c) { width: 1px; } :where(.a) { width: 2px; } .a[x~='y z'] { width: 3px; }`
    );
    expect(decls(rulesOf(css, 'a'), /^width$/)).toHaveLength(3);
    expect(subject('.p > .q:nth-child(2n + 1)')).toBe('.q:nth-child(2n + 1)');
    expect(unlimited(compiled(':is(.a) { max-width: 600px; } .a { min-width: 0; }'), 'a')).toBe(
      false
    );
  });

  it('at-правило без блока и сохранённый комментарий не съедают следующее правило', () => {
    const css = compiled(
      `@layer a, b; @import url('x.css'); /*! keep { */ .a { width: 1px; } @charset "utf-8"; .a { width: 2px; }`
    );
    expect(decls(rulesOf(css, 'a'), /^width$/)).toHaveLength(2);
  });

  it('строки, url без кавычек и экраны со скобками не теряют следующие правила', () => {
    const lost = (css: string) => unlimited(parsed(css), 'content');
    expect(lost('.a{content:"/*"}.content{width:1200px}/*! x */')).toBe(false);
    expect(lost('.a[title="{"]{width:1px}.content{width:2px}')).toBe(false);
    expect(lost('.a\\{b{width:1px}.content{width:2px}')).toBe(false);
    expect(lost('.x{background:url(data:x;y{z)}.content{width:1200px}')).toBe(false);
    expect(lost('.x{background:url(data:x;y}z)}.content{width:1200px}')).toBe(false);
    expect(lost('.x{background:url(data:x;y{z)}.content{min-width:0}')).toBe(true);
  });

  it('интерполяция, @include и @extend раскрываются компиляцией', () => {
    const css = compiled(
      `@mixin lim { max-width: ${cap}; } $n: a; .#{$n} { @include lim; } .c { @extend .a; }`
    );
    expect(capped(css, 'a')).toBe(true);
    expect(capped(css, 'c')).toBe(true);
  });

  it('предел - сам токен $layout-max-width-md: его нынешнее число хардкодом - не предел', () => {
    const real = compiled(
      `@import '@/styles/tokens.scss'; .t { max-width: $layout-max-width-md; }`
    ).find((rule) => rule.selector === '.t')?.decls[0]?.value;
    expect(real).toMatch(/^\d+px$/);
    const ok = (scss: string) =>
      cappedByToken(
        (mark) =>
          compiledWithCap(
            `@import '@/styles/tokens.scss'; @import '@/styles/mixins.scss'; ${scss}`,
            mark
          ),
        'a'
      );
    expect(ok('.a { max-width: $layout-max-width-md; }')).toBe(true);
    expect(ok('.a { max-width: min(100%, $layout-max-width-md); }')).toBe(true);
    expect(ok(`.a { max-width: ${real}; }`)).toBe(false);
    expect(ok(`.a { max-width: min(100%, ${real}); }`)).toBe(false);
    expect(ok('.a { max-width: max($layout-max-width-md, 1100px); }')).toBe(false);
    expect(ok('.a { max-width: min(100%, max($layout-max-width-md, 1100px)); }')).toBe(false);
    expect(ok('.a { max-width: min($layout-max-width-md, 1100px); }')).toBe(false);
    expect(() => compiledWithCap('.a { max-width: 1px; }', cap)).toThrow('нет @import токенов');
  });

  it('предел - только токен или min(100%, токен), без !important, хоть раз вне @media', () => {
    const ok = (scss: string) => capped(compiled(scss), 'a');
    expect(ok(`.a { max-width: ${cap}; }`)).toBe(true);
    expect(ok(`.a { width: 100%; max-width: min(100%, ${cap}); }`)).toBe(true);
    expect(ok(`.a { max-width: calc(${cap} * 2); }`)).toBe(false);
    expect(ok(`.a { max-width: ${cap} !important; }`)).toBe(false);
    expect(ok(`.a { max-width: ${cap}; } .a { max-width: none !important; }`)).toBe(false);
    expect(ok(`@media (min-width: 1px) { .a { max-width: ${cap}; } }`)).toBe(false);
    expect(ok(`@layer x { .a { max-width: ${cap}; } }`)).toBe(true);
    for (const at of ['@supports (display: grid)', '@container (min-width: 1px)'])
      expect(ok(`${at} { .a { max-width: ${cap}; } }`)).toBe(false);
    expect(ok(`.a { max-width: ${cap}; } .a { max-width: none; }`)).toBe(false);
    expect(ok(`.a { max-width: ${cap}; } .a { MAX-WIDTH: none; }`)).toBe(false);
    expect(ok(`.a { max-width: ${cap}; @media (min-width: 1px) { max-width: 100%; } }`)).toBe(
      false
    );
    expect(ok(`.a { max-width: ${cap}; &:hover { max-width: 900px; } }`)).toBe(false);
    expect(ok(`.a { max-width: ${cap}; .dark & { max-width: none; } }`)).toBe(false);
    expect(ok(`.a { max-width: ${cap}; .dark & { all: unset; } }`)).toBe(false);
    for (const reset of ['initial', 'revert', 'revert-layer'])
      expect(ok(`.a { max-width: ${cap}; } .a { all: ${reset}; }`)).toBe(false);
    expect(ok(`.a { max-width: ${cap}; all: inherit; }`)).toBe(false);
    expect(ok(`.a { max-width: ${cap}; min-width: 1100px; }`)).toBe(false);
    expect(ok(`.a { max-width: ${cap}; } .a { width: 1200px; }`)).toBe(false);
    expect(ok(`.a { max-width: ${cap}; } .a { Width: 1200px; }`)).toBe(false);
    expect(ok(`.ab { max-width: ${cap}; }`)).toBe(false);
    expect(ok(`.a { max-width: ${cap}; min-width: 100%; }`)).toBe(false);
    expect(ok(`.a { max-width: ${cap}; min-inline-size: 100%; }`)).toBe(false);
    expect(ok(`.a { max-inline-size: 100%; max-width: ${cap}; }`)).toBe(false);
    expect(ok(`.a { max-width: ${cap}; flex: 0 0 var(--w); }`)).toBe(false);
    expect(ok(`.a { max-width: ${cap}; composes: wide; }`)).toBe(false);
    expect(ok(`.a { width: 100%; } .dark .a { max-width: ${cap}; }`)).toBe(false);
    expect(ok(`.a { &:hover { max-width: ${cap}; } }`)).toBe(false);
    expect(ok(`.a { max-width: ${cap}; min-width: 0; flex: 1; }`)).toBe(true);
    expect(ok(`.a { max-width: ${cap}; border-width: 9px; outline-width: 9px; }`)).toBe(true);
    expect(ok(`.a { max-width: ${cap}; stroke-width: 9px; }`)).toBe(true);
  });

  it('«без предела»: ни width, ни max-width, ни основы flex с размером, ни в каком состоянии', () => {
    const ok = (scss: string) => unlimited(compiled(scss), 'a');
    expect(ok('.a { min-width: 0; }')).toBe(true);
    expect(ok('.a { min-width: 0; flex: 1; }')).toBe(true);
    expect(ok('.a { min-width: 0; } .a img { width: 1px; }')).toBe(true);
    expect(
      ok('.a { min-width: 0; border-width: 1px; outline-width: 2px; stroke-width: 3px; }')
    ).toBe(true);
    for (const own of ['unset', 'initial', 'revert'])
      expect(ok(`.a { min-width: 0; all: ${own}; }`)).toBe(true);
    for (const taken of ['inherit', 'revert-layer'])
      expect(ok(`.a { min-width: 0; all: ${taken}; }`)).toBe(false);
    for (const zero of ['0px', '0%', '0.0rem', 'auto', 'initial', 'unset'])
      expect(ok(`.a { min-width: ${zero}; }`)).toBe(true);
    for (const floor of [
      '1px',
      'stretch',
      'inherit',
      'revert-layer',
      '-webkit-fill-available',
      'px',
    ])
      expect(ok(`.a { min-width: ${floor}; }`)).toBe(false);
    expect(ok('.a { Width: 900px; }')).toBe(false);
    expect(ok('.a { MAX-WIDTH: 900px; }')).toBe(false);
    expect(ok('.a { flex: 0 1 800px; }')).toBe(false);
    expect(ok('.a { flex-basis: 800px; }')).toBe(false);
    for (const unit of ['dvw', 'vmin', 'cqi', 'pt', 'lvw', 'rem'])
      expect(ok(`.a { flex: 0 0 60${unit}; }`)).toBe(false);
    expect(ok('.a { flex: 0 0 var(--w); }')).toBe(false);
    expect(ok('.a { composes: narrow; }')).toBe(false);
    for (const keyword of ['content', 'max-content', 'fit-content', 'min-content'])
      expect(ok(`.a { flex: 0 0 ${keyword}; }`)).toBe(false);
    expect(ok('.a { min-width: 0; flex: 1 1 auto; }')).toBe(true);
    expect(ok('.a { min-width: 0; flex: 1 1 0%; }')).toBe(true);
    expect(ok('.a { @media (min-width: 1px) { max-width: 100%; } }')).toBe(false);
    expect(ok('.a { .dark & { width: 1px; } }')).toBe(false);
    expect(ok('.b { width: 1px; }')).toBe(false);
  });

  it('основной блок .content анализа не ограничен по ширине ни в одном правиле', () => {
    expect(unlimited(compiledFile('analysis/analysis.module.scss', cap), 'content')).toBe(true);
  });

  it('«Мир книги» ширину не ограничивает: при переходе с анализа она не прыгает', () => {
    const wiki = (mark: string) => compiledFile('wiki/wiki.module.scss', mark);
    expect(unlimited(wiki(cap), 'content')).toBe(true);
    // А карта мира держит свой предел, как схема отношений на анализе.
    expect(cappedByToken(wiki, 'mapFigure')).toBe(true);
  });

  it('схема отношений не растёт вместе с контентом', () => {
    expect(
      cappedByToken((mark) => compiledFile('analysis/analysis.module.scss', mark), 'relationSvg')
    ).toBe(true);
  });
});
