// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ESLINT_GUARD_OVERRIDE, ESLINT_GUARD_OVERRIDE_UNTYPED } from './helpers/eslintGuardConfig';

/**
 * 🔴 LEGACY-151. `yarn lint` был `next lint`, а тот обходит только каталоги из
 * `eslint.dirs` в `next.config.js`. Список состоял из четырёх записей, одна из которых
 * (`src`) в репозитории не существует, а четыре существующих каталога с рабочим кодом
 * — `api/` (62 файла), `types/` (28), `providers/`, `scripts/` — и корневой
 * `middleware.ts` не проверялись вовсе. Линтерный статус у них был нулевой при зелёном
 * `yarn ci` и зелёном выкате; в `scripts/seed-content.ts` так прожил непойманным
 * настоящий отказ по правилу `@typescript-eslint/return-await`.
 *
 * Проверяется не текст конфигурации, а поведение линта: спрашиваем сам ESLint,
 * игнорирует ли он файл. Сверка списков строкой оставалась бы зелёной при возврате
 * охвата через `ignores` в `eslint.config.mjs` или через смену команды в `package.json`.
 */

const REPO_ROOT = resolve(__dirname, '..');

/**
 * Каталоги, которых линт не касается осознанно: артефакты и чужие копии кода.
 *
 * ⚠️ `styles` сюда не входит: там лежит не только SCSS, но и `styles/tokens.ts` —
 * TS-зеркало токенов, и линт его проверяет. Ошибочная запись в этом списке опаснее
 * пропуска: она делает сторож слепым ровно к тому каталогу, который в него внесли.
 */
const NOT_SOURCE = new Set([
  'node_modules',
  '.next',
  '.claude',
  '.yarn-cache',
  '.git',
  '.github',
  '.husky',
  '.vscode',
  'coverage',
  'playwright-report',
  'test-results',
  'public',
]);

/**
 * Каталоги исходников продукта — ровно то, что линтует сама сборка через
 * `eslint.dirs` в `next.config.js`. Тесты, спеки и скрипты сюда не входят
 * намеренно: их проверяет `yarn lint` по всему дереву, а сборке они не нужны.
 */
const PRODUCT_DIRS = ['api', 'app', 'components', 'lib', 'providers', 'types'];

function rootDirectoriesWithCode(): string[] {
  return readdirSync(REPO_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !NOT_SOURCE.has(entry.name))
    .map((entry) => entry.name)
    .filter((name) => firstSourceFile(resolve(REPO_ROOT, name)) !== null);
}

function firstSourceFile(directory: string): string | null {
  return allSourceFiles(directory)[0] ?? null;
}

function allSourceFiles(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      found.push(...allSourceFiles(full));
      continue;
    }
    if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts')) found.push(full);
  }
  return found;
}

interface LintResult {
  errorCount: number;
  messages: Array<{ ruleId: string | null; message: string; severity: number }>;
}

interface EslintApi {
  isPathIgnored(file: string): Promise<boolean>;
  calculateConfigForFile(file: string): Promise<{
    rules: Record<string, unknown>;
    languageOptions: { parser: { meta: { name: string } } };
  }>;
  lintText(
    text: string,
    options: { filePath: string; warnIgnored?: boolean }
  ): Promise<LintResult[]>;
}

/**
 * ⚠️ `require`, а не `import`: пакета `@types/eslint` в зависимостях нет, а ставить его
 * ради одного теста нельзя (`CLAUDE.md`, запрет 4). Нужны три метода, они и описаны выше;
 * подмена их формы уронит тест на типах, а не молча.
 */
const eslint: EslintApi = new (createRequire(resolve(REPO_ROOT, 'package.json'))('eslint').ESLint)({
  cwd: REPO_ROOT,
  overrideConfig: ESLINT_GUARD_OVERRIDE,
});

// Для `lintText` без типов: программа TypeScript строится заново на каждый вызов (T241б, см. хелпер).
const eslintUntyped: EslintApi = new (createRequire(resolve(REPO_ROOT, 'package.json'))(
  'eslint'
).ESLint)({
  cwd: REPO_ROOT,
  overrideConfig: ESLINT_GUARD_OVERRIDE_UNTYPED,
});

describe('охват линта (LEGACY-151)', () => {
  /**
   * 🔴 Проверяется **каждый** файл дерева, а не образец из каталога. Первая версия
   * этого сторожа брала первый попавшийся файл каталога `components` — `readdirSync`
   * отдавал `admin` раньше `public`, — и осталась зелёной, когда шаблон `public/`
   * в `ignorePatterns` прежнего `.eslintrc.json` (без ведущей косой, то есть совпадающий
   * на любой глубине; в плоском конфиге так совпадает шаблон с ведущими двумя звёздами)
   * выключил из линта весь `components/public`: 31 компонент и 17 тестов. Образец
   * доказывает только про себя.
   */
  it('ни один файл исходников не выпал из охвата', async () => {
    const files = rootDirectoriesWithCode().flatMap((directory) =>
      allSourceFiles(resolve(REPO_ROOT, directory))
    );

    expect(files.length).toBeGreaterThan(500);

    const ignored: string[] = [];
    for (const file of files) {
      if (await eslint.isPathIgnored(file)) ignored.push(file);
    }

    expect(ignored).toEqual([]);
  });

  it.each(rootDirectoriesWithCode())('каталог %s линт проверяет', async (directory) => {
    const file = firstSourceFile(resolve(REPO_ROOT, directory)) as string;

    expect(await eslint.isPathIgnored(file)).toBe(false);
  });

  /**
   * `middleware.ts` лежит в корне и ни в какой каталог не входит: `next lint` его
   * не подхватывал в принципе. Это единственный файл гейта админки — из охвата
   * он выпадать не должен.
   */
  it.each(['middleware.ts', 'setupTests.ts', 'next.config.js'])(
    'корневой файл %s линт проверяет',
    async (file) => {
      expect(await eslint.isPathIgnored(resolve(REPO_ROOT, file))).toBe(false);
    }
  );

  /**
   * 🔴 С ESLint 9 (T241) плоский конфиг сам спускается в каталоги на точку, которые
   * ESLint 8 обходил. Внутри репозитория там лежат вторые копии кода: `.yarn-cache`
   * (около 25 000 файлов `.ts`), `.claude/worktrees` (чужая ветка), `.next` (сборка).
   * Запись в `ignores` стала рабочей, и снять её — значит линтовать эти копии.
   * Остальные записи `ignores` — сгенерированное (отчёты, сборка, статика): их файлы
   * лежат вне каталогов с кодом, и проверка «ни один файл не выпал» их не видит.
   */
  it.each([
    '.yarn-cache/probe.ts',
    '.claude/worktrees/probe.ts',
    '.next/probe.js',
    'node_modules/probe.js',
    'coverage/probe.js',
    'playwright-report/probe.js',
    'test-results/probe.js',
    'dist/probe.js',
    'build/probe.js',
    'out/probe.js',
    'public/probe.js',
    'next-env.d.ts',
  ])('копия кода или сгенерированный файл %s из охвата исключён', async (file) => {
    expect(await eslint.isPathIgnored(resolve(REPO_ROOT, file))).toBe(true);
  });

  it('команда lint зовёт eslint по всему дереву, а не по списку каталогов', () => {
    const scripts = JSON.parse(readFileSync(resolve(REPO_ROOT, 'package.json'), 'utf8')).scripts;

    expect(scripts.lint).toContain('eslint .');
    expect(scripts.lint).not.toContain('next lint');
  });

  /**
   * `eslint.dirs` продолжает жить: по нему линтует сама сборка (`next build`).
   * Несуществующая запись там — не опечатка, а тихо потерянный охват, ровно как
   * было с `src`. Сверка идёт **в обе стороны**. Проверка «каждая запись существует на диске» ловит
   * только половину исходного дефекта: в списке был несуществующий `src` — и вместе
   * с ним четыре реальных каталога, которых там не было. Вычеркни кто-нибудь `api` —
   * односторонний тест остался бы зелёным, а сборка перестала бы линтовать слой запросов.
   */
  it('eslint.dirs совпадает с каталогами исходников продукта по составу', async () => {
    const config = (await import('../next.config.js')).default;
    const dirs = config.eslint.dirs as string[];

    expect([...dirs].sort()).toEqual([...PRODUCT_DIRS].sort());

    for (const directory of dirs) {
      expect(rootDirectoriesWithCode()).toContain(directory);
    }
  });
});

/**
 * 🔴 LEGACY-152. `AGENTS.md` и `CODE_STYLE.md` называют порядок импортов обязательным
 * и требуют «0 import/order warnings/errors», а в конфигурации правило стояло уровнем
 * `warn`. `next lint` при предупреждениях выходит нулём, поэтому требование не исполняла
 * ни одна проверка: `yarn lint`, `yarn ci` и выкат оставались зелёными при любом порядке
 * импортов и при любом смешении `import` и `import type`.
 *
 * Уровень спрашивается у самого ESLint (`calculateConfigForFile`), а не читается
 * из `eslint.config.mjs`: правило может быть переопределено в пресете или в блоке файлов,
 * и разбор текста конфигурации этого не увидит.
 */
/** Итоговые правила файла — как их видит сам ESLint. */
const rulesOf = async (file: string): Promise<Record<string, unknown>> =>
  (await eslint.calculateConfigForFile(resolve(REPO_ROOT, file))).rules;

/** Уровень записи правила числом: `[2, {...}]`, `'error'` и `2` дают одно и то же. */
const levelOf = (entry: unknown): number => {
  const level = Array.isArray(entry) ? entry[0] : entry;
  return level === 'error' ? 2 : level === 'warn' ? 1 : Number(level ?? 0);
};

describe('строгость правил импорта (LEGACY-152)', () => {
  const severityOf = async (rule: string): Promise<number> =>
    levelOf((await rulesOf('middleware.ts'))[rule]);

  it.each(['import/order', '@typescript-eslint/consistent-type-imports'])(
    'правило %s останавливает прогон, а не печатает предупреждение',
    async (rule) => {
      expect(await severityOf(rule)).toBe(2);
    }
  );

  /**
   * ⚠️ Образец нарочно берёт путь `.mjs`, а не `.ts`, и это не мелочь. Блок
   * с `parserOptions.project` в `eslint.config.mjs` действует на все `.ts` и `.tsx`:
   * разбор такого образца поднимает всю программу TypeScript — семь секунд внутри
   * общего `yarn test`. Под этой нагрузкой соседний тест
   * (`__tests__/app/retiredSlugRedirects.test.tsx`) вываливался за свои сорок секунд —
   * тот же класс, что описан над `testTimeout` в `vitest.config.ts`. С 06.09.2026 порог
   * там 15 секунд, а причину сняли переводом тестов без DOM в окружение `node`
   * (`LEGACY-105`), поэтому нагрузка от этого образца стала весомее прежнего:
   * поднимать порог обратно нельзя, чинить надо стоимость разбора. На `.mjs` override не действует,
   * а `import/order` — правило не типозависимое и работает одинаково.
   *
   * Путь при этом существующий: файла, которого нет на диске, ESLint не разберёт вовсе
   * и вернёт ошибку парсера — прогон покраснеет, но не по той причине, ради которой
   * проверка написана. Поэтому `ruleId: null` в ожиданиях запрещён явно.
   */
  it('неверный порядок импортов роняет прогон линта', async () => {
    const [result] = await eslintUntyped.lintText(
      "import { resolve } from 'node:path';\nimport { ESLint } from 'eslint';\n\nexport const probe = () => resolve(String(ESLint.name));\n",
      { filePath: resolve(REPO_ROOT, 'scripts/check-env.mjs'), warnIgnored: false }
    );

    const rules = result.messages.map((message) => message.ruleId);

    expect(rules).not.toContain(null);
    expect(rules).toContain('import/order');
    expect(result.errorCount).toBeGreaterThan(0);
  });
});

/**
 * 🔴 LEGACY-155. `yarn validate` звал `yarn lint --fix` и `yarn typecheck`, а код возврата
 * брал только у второго: падение линта печаталось в вывод и терялось, в конце файла стоял
 * безусловный `exit 0`. Тесты скрипт не запускал вовсе. Команда с названием «validate»
 * возвращала успех практически всегда, и рапорт «yarn validate прошёл» не значил ничего.
 *
 * Скрипт удалён, а не починен: после починки он остался бы неполным подмножеством
 * `yarn ci` (без гвардов окружения, без языков, без занятых слагов и без покрытия),
 * то есть второй командой проверки с другим составом — ровно тот класс расхождения,
 * из-за которого заведены LEGACY-078, LEGACY-207 и LEGACY-209.
 */
describe('единственная точка входа проверок (LEGACY-155)', () => {
  const packageJson = (): { scripts: Record<string, string> } =>
    JSON.parse(readFileSync(resolve(REPO_ROOT, 'package.json'), 'utf8'));

  it('команды validate в package.json нет', () => {
    expect(Object.keys(packageJson().scripts)).not.toContain('validate');
  });

  it('скрипта validate-work.sh на диске нет', () => {
    expect(existsSync(resolve(REPO_ROOT, 'scripts/validate-work.sh'))).toBe(false);
  });

  /**
   * Состав `yarn ci` проверяется по существу, а не по строке целиком: порядок шагов
   * менять можно, а вот потерять шаг — нет. Так уже уезжали релизы мимо проверки.
   */
  it.each([
    'audit:deps:self-test',
    'audit:deps',
    'check:env',
    'check:langs',
    'check:reserved-slugs',
    'check:dead-modules',
    'lint',
    'typecheck',
    'test:coverage',
  ])('yarn ci по-прежнему включает %s', (step) => {
    // По шагам, а не подстрокой: `audit:deps` иначе находился бы внутри `audit:deps:self-test`.
    const steps = packageJson()
      .scripts.ci.split('&&')
      .map((part: string) => part.trim());
    expect(steps).toContain(`yarn ${step}`);
  });
});

/**
 * 🔴 T241а. Пресеты `next/core-web-vitals` и `next/typescript` собраны в
 * `eslint.config.mjs` руками из плагинов, а набор `@typescript-eslint` 8 принят
 * как есть (умолчания пресета 8, T241б). Ничто другое этого не держит: минор плагина,
 * меняющий свой пресет, оставил бы `yarn lint` и остальные сторожа зелёными.
 *
 * Число включённых правил снято 29.12.2026 снимком `calculateConfigForFile`
 * (дело `tasks/2026-12-29-t241a-eslint9.md`): до перехода 100 и 95, после — 102 и 97,
 * разница — `ban-types`, разнесённое пакетом 8 на три правила. В T241б возвраты к 7
 * сняты и добавлено ядровое `no-loss-of-precision`: 103 и 98. Сдвиг числа — это смена
 * набора правил: сверить снимком до и после и решить по `dependency-policy.md`, а не
 * переписать число.
 */
describe('набор правил после перехода на ESLint 9 (T241а, числа T241б)', () => {
  it.each([
    ['middleware.ts', 103],
    ['next.config.js', 98],
  ])('у %s включено %i правил', async (file, count) => {
    const active = Object.values(await rulesOf(file)).filter((entry) => levelOf(entry) > 0);
    expect(active).toHaveLength(count);
  });

  it.each([
    ['@typescript-eslint/no-explicit-any', 2],
    ['react-hooks/rules-of-hooks', 2],
    ['react-hooks/exhaustive-deps', 1],
    ['@next/next/no-html-link-for-pages', 2],
    ['@next/next/no-img-element', 1],
    ['@typescript-eslint/no-require-imports', 2],
    ['@typescript-eslint/prefer-namespace-keyword', 2],
    ['@typescript-eslint/no-empty-object-type', 2],
    ['@typescript-eslint/no-unused-vars', 2],
    ['no-loss-of-precision', 2],
    ['@typescript-eslint/return-await', 2],
    ['@typescript-eslint/no-unsafe-function-type', 2],
    ['@typescript-eslint/no-wrapper-object-types', 2],
  ])('правило %s стоит уровнем %i', async (rule, level) => {
    expect(levelOf((await rulesOf('middleware.ts'))[rule])).toBe(level);
  });

  it('no-unused-vars: умолчания пресета 8, ошибки catch проверяются', async () => {
    const rules = await rulesOf('middleware.ts');
    expect((rules['@typescript-eslint/no-unused-vars'] as unknown[])[1]).toMatchObject({
      caughtErrors: 'all',
      caughtErrorsIgnorePattern: '^_',
    });
  });

  it.each(['middleware.ts', 'next.config.js', 'server-timeouts.cjs'])(
    'файл %s разбирает @typescript-eslint/parser, JS тоже',
    async (file) => {
      const config = await eslint.calculateConfigForFile(resolve(REPO_ROOT, file));
      expect(config.languageOptions.parser.meta.name).toBe('typescript-eslint/parser');
    }
  );

  it('директивы отключения правил, которые ничего не отключают, видны линту', async () => {
    const [result] = await eslintUntyped.lintText(
      '// eslint-disable-next-line no-alert -- нечего гасить\nexport const x = 1;\n',
      {
        filePath: resolve(REPO_ROOT, 'middleware.ts'),
      }
    );
    // Сообщение ESLint о директиве, которая ничего не гасит: без правила, текст «Unused … directive».
    const unused = result.messages.filter(
      (m) =>
        m.ruleId === null && m.message.startsWith('Unused ') && m.message.includes(' directive')
    );
    expect(unused).toHaveLength(1);
    // Уровень ошибки (2), а не предупреждения (1): `yarn lint` без `--max-warnings` предупреждения не красит.
    expect(unused[0].severity).toBe(2);
  });
});
