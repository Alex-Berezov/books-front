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
