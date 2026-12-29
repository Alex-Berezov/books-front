// Конфигурация ESLint 9, плоский формат. Заменила `.eslintrc.json` (T241, ADR-022):
// набор правил, уровни, опции и охват перенесены без изменений, совпадение сверено
// снимком `calculateConfigForFile` до и после (дело T241).
//
// Пресет `next/core-web-vitals` + `next/typescript` собран здесь из тех же плагинов,
// что и `eslint-config-next` 15: сам пакет отдаёт конфиг старого формата и тянет
// `@rushstack/eslint-patch`, а мост `FlatCompat` запрещён решением арбитра T241.
// Парсер всех файлов, JS тоже, — `@typescript-eslint/parser`: так было и в ESLint 8,
// где `next/typescript` ставил его поверх babel-парсера `eslint-config-next` глобально.
import nextPlugin from '@next/eslint-plugin-next';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import tsParser from '@typescript-eslint/parser';
import importPlugin from 'eslint-plugin-import';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactPlugin from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';

const projectRules = {
  // Import order according to CODE_STYLE.md
  'import/order': [
    'error',
    {
      groups: [
        ['builtin', 'external'], // 1. React and libraries
        'internal', // 2-4. Internal components, utilities
        'type', // 5. Types
        ['parent', 'sibling', 'index'], // 6. Styles (last)
      ],
      pathGroups: [
        {
          pattern: 'react',
          group: 'external',
          position: 'before',
        },
        {
          pattern: '@/styles/**',
          group: 'index',
          position: 'after',
        },
        {
          pattern: '**/*.scss',
          group: 'index',
          position: 'after',
        },
        {
          pattern: '**/*.css',
          group: 'index',
          position: 'after',
        },
      ],
      pathGroupsExcludedImportTypes: ['react'],
      'newlines-between': 'never',
      alphabetize: {
        order: 'asc',
        caseInsensitive: true,
      },
    },
  ],
  // Require type for type imports
  '@typescript-eslint/consistent-type-imports': [
    'error',
    {
      prefer: 'type-imports',
      disallowTypeAnnotations: false,
      fixStyle: 'separate-type-imports',
    },
  ],
  // Prohibit unused variables (except those starting with _)
  '@typescript-eslint/no-unused-vars': [
    'error',
    {
      argsIgnorePattern: '^_',
      varsIgnorePattern: '^_',
      caughtErrorsIgnorePattern: '^_',
      // Умолчание `@typescript-eslint` 7, явно: в 8 оно стало `all`, и пять `catch (e)`
      // админки покраснели бы. Переход на `all` с починкой — хвост T241б.
      caughtErrors: 'none',
    },
  ],
  // 🔴 LEGACY-158. Запрет инлайн-стилей объявлен в AGENTS.md и CODE_STYLE.md, а
  // стерёг его один тест на один компонент. Уровень `error` глобальный: любой новый
  // или тронутый файл вне списка должников ниже роняет `yarn lint`. Понижать
  // глобальный уровень до `warn` бессмысленно — `yarn lint` идёт без
  // `--max-warnings`, предупреждение конвейер не красит (это LEGACY-182).
  'react/forbid-dom-props': [
    'error',
    {
      forbid: [
        {
          propName: 'style',
          message:
            'Инлайн-стили запрещены: класс в соседнем .module.scss, значения из styles/tokens.scss. Накопленное — LEGACY-050.',
        },
      ],
    },
  ],
  // 🔴 LEGACY-016, пункт a11y. Пять правил ниже стояли уровнем `warn`, а `yarn lint`
  // идёт без `--max-warnings` — 39 живых нарушений не меняли кода возврата, и правила
  // не стерегли ничего. Уровень `error` без списка исключений: долг разобран тем же
  // заходом 09.09.2026, поэтому понижать больше нечего. Решение арбитра от 09.09.2026,
  // строка в `books-app-docs/ai-context/decisions-log.md`.
  //
  // ⚠️ `--max-warnings` здесь по-прежнему нет намеренно: живые предупреждения
  // дерева — это накопленный долг инлайн-стилей (LEGACY-050), он разбирается своей
  // записью и к a11y отношения не имеет. Число не пишется: оно протухает с первой
  // же снятой строкой долга (LEGACY-167), считать листингом —
  // `yarn lint 2>&1 | grep -c "react/forbid-dom-props"`.
  //
  // `media-has-caption` остаётся выключенным: субтитры к аудиокнигам продукт
  // не производит, включённое правило краснело бы на каждом плеере.
  'jsx-a11y/media-has-caption': 'off',
  'jsx-a11y/no-autofocus': 'error',
  'jsx-a11y/click-events-have-key-events': 'error',
  'jsx-a11y/no-static-element-interactions': 'error',
  'jsx-a11y/label-has-associated-control': 'error',
  'jsx-a11y/img-redundant-alt': 'error',
  // 🔴 LEGACY-419. `JSON.stringify` не экранирует `<`: текст FAQ `</script><img onerror=…>`
  // закрывал блок JSON-LD и исполнялся на публичной странице. Вывод только через
  // `serializeJsonLd` из `lib/utils/json-ld.ts`. Сторож — `__tests__/eslintJsonLdRule.test.ts`.
  'no-restricted-syntax': [
    'error',
    {
      selector:
        "JSXAttribute[name.name='dangerouslySetInnerHTML'] CallExpression[callee.object.name='JSON'][callee.property.name='stringify']",
      message:
        'JSON.stringify в dangerouslySetInnerHTML не экранирует `<` — используй serializeJsonLd из @/lib/utils/json-ld (LEGACY-419).',
    },
    {
      // Строка, собранная заранее в переменной, обходит первое правило — у <script> тело только прямым вызовом.
      selector:
        "JSXOpeningElement[name.name='script'] Property[key.name='__html']:not([value.callee.name='serializeJsonLd'])",
      message:
        'Тело <script> — только прямым вызовом serializeJsonLd(...) из @/lib/utils/json-ld (LEGACY-419).',
    },
  ],
  // 🔴 LEGACY-442. Та же граница по настоящему пути файла, а не по строке импорта:
  // шаблоны `no-restricted-imports` ниже видят текст `'../../admin/common/Modal'`,
  // а этот запрет — куда он ведёт. Зона админки снимает его в override ниже.
  'import/no-restricted-paths': [
    'error',
    {
      zones: [
        {
          target: ['./app', './components', './lib', './providers', './api', './types'],
          from: ['./components/admin', './app/admin'],
          message: 'Админские компоненты тянут antd — на сайте их не импортировать (LEGACY-442).',
        },
      ],
    },
  ],
  // 🔴 LEGACY-442. antd — библиотека одной админки: на публичных страницах она тянула
  // свой рантайм в клиентский бандл и расходилась со стилем сайта. Запрещены и сам antd,
  // и админские компоненты, которые на нём построены. Разрешённая зона —
  // override ниже (`app/admin/**`, `components/admin/**`, `providers/LazyConfigProvider.tsx`).
  // Сторож — `__tests__/eslintAntdBoundary.test.ts`.
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        {
          group: ['antd', 'antd/*', '@ant-design/*'],
          message:
            'antd — только в админке (app/admin/**, components/admin/**). На сайте — свои компоненты из components/common и lucide-react (LEGACY-442).',
        },
        {
          // Админские компоненты построены на antd: импорт их с сайта возвращает antd
          // в публичный бандл в обход первой группы (так были устроены common/Modal
          // и common/SlugInput до переезда в components/admin/common).
          group: [
            '@/components/admin',
            '@/components/admin/*',
            '@/app/admin/*',
            '**/components/admin',
            '**/components/admin/**',
            '**/app/admin/**',
          ],
          message:
            'Админские компоненты тянут antd — на сайте их не импортировать. Окно сайта — components/common/ConfirmDialog, кнопка — components/common/Button (LEGACY-442).',
        },
      ],
    },
  ],
};

const config = [
  // Каталоги, которых линт не касается. `next lint` фильтровал охват своим списком
  // `eslint.dirs`, и половина кода оставалась непроверенной (LEGACY-151); прямой вызов
  // `eslint .` идёт по всему дереву, поэтому исключения нужны здесь и явно.
  //
  // 🔴 Три записи на точку (`.next/`, `.claude/`, `.yarn-cache/`) с ESLint 9 рабочие, а не
  // справочные: ESLint 8 в каталоги на точку не спускался сам, плоский конфиг спускается.
  // Внутри репозитория лежат вторые копии кода — `.yarn-cache` (около 25 000 файлов `.ts`)
  // и `.claude/worktrees` (рабочая копия чужой ветки); снять запись — значит линтовать их.
  //
  // 🔴 Каждый путь заякорен в корне, и это не стиль. В плоском конфиге шаблон без `**/`
  // считается от каталога этого файла, а `**/public/` совпал бы с каталогом такого имени
  // **на любой глубине**. Первая версия этого списка (ещё в `.eslintrc.json`) выключала
  // так весь `components/public`, то есть 31 компонент публичного сайта и 17 тестов
  // к ним; поймало это ревью, а не проверка. Сторож на такой возврат — в
  // `__tests__/lint-coverage.test.ts`: он спрашивает `isPathIgnored` по каждому файлу
  // дерева, а не по одному образцу из каталога.
  {
    ignores: [
      'node_modules/',
      '.next/',
      '.claude/',
      '.yarn-cache/',
      'coverage/',
      'playwright-report/',
      'test-results/',
      'dist/',
      'build/',
      'out/',
      'public/',
      'next-env.d.ts',
    ],
  },
  // ESLint 9 по умолчанию предупреждает о ненужных директивах отключения правил; ESLint 8 молчал.
  // Поведение прежнее; включить и снять ненужные строки — хвост T241б.
  { linterOptions: { reportUnusedDisableDirectives: 'off' } },
  // Охват прежнего `eslint . --ext .ts,.tsx,.js,.jsx,.mjs,.cjs`: плоский конфиг линтует
  // только файлы, которые совпали с `files` хотя бы одного блока.
  { files: ['**/*.{js,jsx,mjs,cjs,ts,tsx}'] },
  // Пресет `next/core-web-vitals` (eslint-config-next 15, index.js + core-web-vitals.js).
  reactPlugin.configs.flat.recommended,
  {
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  nextPlugin.flatConfig.coreWebVitals,
  {
    plugins: { import: importPlugin, 'jsx-a11y': jsxA11y },
    languageOptions: {
      parser: tsParser,
      parserOptions: { sourceType: 'module', ecmaFeatures: { jsx: true } },
    },
    settings: {
      react: { version: 'detect' },
      'import/parsers': { '@typescript-eslint/parser': ['.ts', '.mts', '.cts', '.tsx', '.d.ts'] },
      'import/resolver': {
        node: { extensions: ['.js', '.jsx', '.ts', '.tsx'] },
        typescript: { alwaysTryTypes: true },
      },
    },
    rules: {
      'import/no-anonymous-default-export': 'warn',
      'react/no-unknown-property': 'off',
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
      'jsx-a11y/alt-text': ['warn', { elements: ['img'], img: ['Image'] }],
      'jsx-a11y/aria-props': 'warn',
      'jsx-a11y/aria-proptypes': 'warn',
      'jsx-a11y/aria-unsupported-elements': 'warn',
      'jsx-a11y/role-has-required-aria-props': 'warn',
      'jsx-a11y/role-supports-aria-props': 'warn',
      'react/jsx-no-target-blank': 'off',
    },
  },
  // Пресет `next/typescript` (eslint-config-next 15, typescript.js).
  ...tsPlugin.configs['flat/recommended'],
  {
    rules: {
      '@typescript-eslint/no-unused-vars': 'warn',
      '@typescript-eslint/no-unused-expressions': 'warn',
    },
  },
  // Набор `@typescript-eslint/recommended` версии 7, который действовал до перехода
  // (граница решения арбитра T241: правила, уровни и опции не меняются). Пресет 8
  // переставил правила; здесь каждое отличие возвращено к прежнему поведению:
  // - `ban-types` в 8 удалено, его запреты разнесены по трём преемникам; запрет пустого
  //   интерфейса (`allowInterfaces`) в 7 сидел в другом пресете, поэтому он открыт;
  // - `no-var-requires` и `no-loss-of-precision` в 8 устарели, но работают: оставлены,
  //   а `no-require-imports` из пресета 8 снят, чтобы не дублировать первое;
  // - `prefer-namespace-keyword` в пресете 7 не было.
  // Переход на набор пресета 8 — отдельной правкой, хвост T241б (tech-debt-journal.md).
  {
    rules: {
      '@typescript-eslint/no-empty-object-type': ['error', { allowInterfaces: 'always' }],
      '@typescript-eslint/no-require-imports': 'off',
      '@typescript-eslint/no-var-requires': 'error',
      '@typescript-eslint/no-loss-of-precision': 'error',
      '@typescript-eslint/prefer-namespace-keyword': 'off',
    },
  },
  // `plugin:jsx-a11y/recommended`.
  { rules: jsxA11y.flatConfigs.recommended.rules },
  // Правила проекта.
  { rules: projectRules },
  {
    // 🔴 LEGACY-158, долг на момент введения правила: файлы, в которых инлайн-стили
    // уже накоплены. Понижение до `warn` — не поблажка, а зафиксированная граница:
    // всё, чего в этом списке нет, роняет `yarn lint` жёстко. Разбор самих
    // нарушений идёт по LEGACY-050 и здесь не делается.
    //
    // ⚠️ Список **только сокращается**. Дописать сюда файл — значит расширить долг
    // молча; сторож `__tests__/eslintInlineStyles.test.ts` держит и это, и обратное:
    // запись, под которой нарушения больше нет, обязана быть удалена.
    files: [
      'app/*/book/*/listen/ListenClient.tsx',
      'app/*/book/*/page.tsx',
      'app/*/book/*/read/ReaderClient.tsx',
      'app/*/profile/ProfileClient.tsx',
      'app/admin/*/error.tsx',
      'app/admin/*/media/page.tsx',
      'components/admin/AdminShell/AdminTopBar/AdminTopBar.tsx',
      'components/admin/AdminShell/PurgeCacheButton/PurgeCacheButton.tsx',
      'components/admin/authors/AuthorList/AuthorList.tsx',
      'components/admin/books/BookForm/DetailInfoSection.tsx',
      'components/admin/books/ListenContentTab/AudioPicker.tsx',
      'components/admin/categories/CategoryTranslationsModal/TranslationForm.tsx',
      'components/admin/categories/CategoryTree/CategoryTree.tsx',
      'components/admin/categories/CategoryTree/CategoryTreeNode.tsx',
      'components/admin/comments/CommentsList.tsx',
      'components/admin/media/MediaList.tsx',
      'components/admin/media/UploadProgress.tsx',
      'components/admin/shared/Skeleton/Skeleton.tsx',
      'components/admin/tags/TagTranslationsModal/TranslationForm.tsx',
      'components/public/layout/Header.tsx',
    ],
    rules: { 'react/forbid-dom-props': 'warn' },
  },
  {
    // `return somePromise` inside `try` does not put the rejection anywhere the
    // `catch` can see it — the caller receives the rejected promise instead. Two
    // helpers literally named *Safe were written that way and caught nothing,
    // which is how one failing homepage section blanked the whole page. This is
    // a type-aware rule, hence the separate override with `project`.
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parserOptions: { project: './tsconfig.json', tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/return-await': ['error', 'in-try-catch'],
    },
  },
  {
    // Тесты админки законно импортируют её код: в бандл сайта они не попадают. Запрет
    // antd здесь остаётся тем же, снята только вторая группа (админские компоненты).
    files: ['__tests__/**', 'e2e/**'],
    rules: {
      'import/no-restricted-paths': 'off',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['antd', 'antd/*', '@ant-design/*'],
              message:
                'antd — только в админке (app/admin/**, components/admin/**). На сайте — свои компоненты из components/common и lucide-react (LEGACY-442).',
            },
          ],
        },
      ],
    },
  },
  {
    // Зона antd (LEGACY-442): админка и её тема. Правило снято здесь целиком, потому что
    // других запретов импорта в проекте нет; появится второй — перенести сюда его копию.
    files: ['app/admin/**', 'components/admin/**', 'providers/LazyConfigProvider.tsx'],
    rules: { 'no-restricted-imports': 'off', 'import/no-restricted-paths': 'off' },
  },
];

export default config;
