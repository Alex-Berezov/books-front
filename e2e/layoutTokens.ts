import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Предел ширины схем и карт - токен `$layout-max-width-md` из `styles/tokens.scss`. Спеки читают его
 * из токенов, а не повторяют числом: смена токена иначе оставила бы e2e мерить старое (T255).
 */
export const layoutMaxWidthMd = (): number => {
  const tokens = readFileSync(path.resolve(__dirname, '../styles/tokens.scss'), 'utf8');
  const value = tokens.match(/^\$layout-max-width-md:\s*(\d+)px;/m)?.[1];
  if (!value) throw new Error('styles/tokens.scss: нет $layout-max-width-md в px');
  return Number(value);
};
