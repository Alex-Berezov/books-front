/**
 * 🔴 T241а. Настройка экземпляра ESLint, которым сторожа конфигурации (`__tests__/eslint*.test.ts`,
 * `lint-coverage.test.ts`) спрашивают настоящий `eslint.config.mjs`.
 *
 * В CI (`CI=true`) `@typescript-eslint` 8 сам включает режим «один прогон» и строит программу
 * TypeScript с диска: `lintText` разбирает тогда файл по пути, а не пробу, и правило молчит
 * (в 7 этот режим по умолчанию был выключен). Сторож — долгоживущий вызов API, а не CLI,
 * поэтому режим выключается явно. Правила, `files` и `ignores` не трогаются.
 */
export const ESLINT_GUARD_OVERRIDE = {
  languageOptions: { parserOptions: { disallowAutomaticSingleRunInference: true } },
};

/**
 * T241б. То же, без программы TypeScript: `lintText` типозависимой конфигурации строит её заново, и
 * сторож, которому нужны только правила без типов (импорты, a11y, инлайн-стили, JSON-LD), платил за неё
 * 15-20 с холодного старта. Снимаются `project` и единственное правило, которому нужны типы
 * (`return-await`, override в `eslint.config.mjs`; появится второе - дописать сюда). Сторожу типозависимого
 * правила брать `ESLINT_GUARD_OVERRIDE`. Число включённых правил по этой настройке не считать: оно на одно меньше.
 */
export const ESLINT_GUARD_OVERRIDE_UNTYPED = {
  languageOptions: { parserOptions: { disallowAutomaticSingleRunInference: true, project: null } },
  rules: { '@typescript-eslint/return-await': 'off' },
};
