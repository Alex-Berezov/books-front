// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// T248: шапка сайта липкая, от `$breakpoint-sm` в две строки. Отступ под неё один -
// `--site-header-offset` (styles/layouts.module.scss): липкие блоки берут его в `top`, якоря -
// общим правилом `.publicMain :where([id])`. Настоящую высоту шапки и прокрутку
// сверяет браузером e2e/trust-pages.spec.ts.
const root = path.resolve(__dirname, '../..');
const OFFSET = 'var(--site-header-offset)';
const HEADER = 'components/public/layout/Header.module.scss';
const LAYOUT = 'styles/layouts.module.scss';
// Панель редактора липнет внутри своего поля, а не под шапкой сайта.
const OWN_STICKY = [HEADER, 'components/common/RichTextEditor/Toolbar.module.scss'];

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const read = (file: string) => strip(readFileSync(path.join(root, file), 'utf8'));

const files = ['app/[lang]', 'components/public', 'components/common', 'styles'].flatMap((dir) =>
  readdirSync(path.join(root, dir), { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.s?css$/.test(name))
    .map((name) => `${dir}/${name.replaceAll('\\', '/')}`)
);

/** Собственные объявления каждого блока `{...}`, без вложенных блоков. */
function blocks(css: string): Map<string, string>[] {
  const done: string[] = [];
  const open: string[] = [''];
  for (const char of css.replace(/#\{([^}]*)\}/g, '$1')) {
    if (char === '{') open.push('');
    else if (char === '}') done.push(open.pop() ?? '');
    else open[open.length - 1] += char;
  }
  return done.map(
    (body) =>
      new Map(
        [...body.matchAll(/(?:^|[;\s])([a-z-]+)\s*:\s*([^;]+)(?=;|$)/g)].map(
          ([, property, value]) => [property, value.replace(/\s+/g, ' ').trim()] as const
        )
      )
  );
}

const isAnchorOffset = (property: string) => /^scroll-(margin|padding)(-|$)/.test(property);

/** Нарушения: липкий сверху блок не на общем отступе и отступ якоря мимо общего правила. */
function violations(css: string, file = ''): string[] {
  const found = blocks(css).flatMap((block) => {
    const own = [...block].filter(
      ([property, value]) =>
        isAnchorOffset(property) &&
        !(file === LAYOUT && property === 'scroll-margin-top' && value === OFFSET)
    );
    const sticksToTop = block.get('position') === 'sticky' && !block.has('bottom');
    return [
      ...own.map(([property, value]) => `${property}: ${value}`),
      ...(sticksToTop && !OWN_STICKY.includes(file) && block.get('top') !== OFFSET
        ? [`sticky top: ${block.get('top')}`]
        : []),
    ];
  });
  return /html[^{]*:has\(/.test(css) ? [...found, 'html:has('] : found;
}

describe('отступ под липкую шапку', () => {
  it.each([
    '.a { top: 80px; z-index: 1; position: sticky; }',
    '.a { position: sticky; top: 80px }',
    '.a { @media (x) { position: sticky; top: 2rem; } }',
    '.a { h2 { scroll-margin-top: 3rem; } }',
    `.a { scroll-margin-top: ${OFFSET}; }`,
    `html { scroll-padding-top: ${OFFSET}; }`,
    'html:has(.a) { color: red; }',
  ])('разбор видит нарушение: %s', (css) => {
    expect(violations(css)).toHaveLength(1);
  });

  it('разбор пропускает верное', () => {
    expect(violations(`.a { position: sticky; z-index: 1; top: ${OFFSET}; }`)).toEqual([]);
    expect(violations('.a { position: sticky; bottom: 0; }')).toEqual([]);
  });

  it('на сайте нет липких блоков и якорей мимо общего отступа', () => {
    expect(files).toEqual(expect.arrayContaining([LAYOUT, ...OWN_STICKY]));
    const found = files.flatMap((file) =>
      violations(read(file), file).map((problem) => `${file}: ${problem}`)
    );
    expect(found).toEqual([]);
  });

  it('раскладка отдаёт отступ якорям, шапка берёт высоту строки логотипа из неё', () => {
    const layout = read(LAYOUT);
    expect(layout).toMatch(
      /\.publicMain,\s*\.publicMain :where\(\[id\]\)\s*\{\s*scroll-margin-top: var\(--site-header-offset\);/
    );
    expect(layout).toMatch(
      /@media \(min-width: \$breakpoint-sm\) \{\s*--site-header-nav-row: 2\.1875rem;\s*\}\s*@include tablet \{\s*--site-header-nav-row: 3\.375rem;/
    );
    const heights = blocks(read(HEADER)).map((block) => block.get('height'));
    expect(heights).toContain('var(--site-header-top-row)');
  });

  it('в читалке шапки нет - отступа тоже', () => {
    expect(read('components/common/ReaderView/ReaderView.module.scss')).toMatch(
      /\.readerPage \{\s*--site-header-offset: 0px;/
    );
  });
});
