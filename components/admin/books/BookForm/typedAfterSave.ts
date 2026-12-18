import type { BookFormData } from './BookForm.types';

type Values = Partial<BookFormData>;

/**
 * Значение в виде, пригодном для сравнения: число и его текст - одно значение (год в форме строкой,
 * на сервере числом), ключи объектов идут по порядку, `undefined` и пустая строка приравнены к `null`.
 */
const canon = (value: unknown): unknown => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(canon);
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([key, item]) => [key, canon(item)])
    );
  }
  return value;
};

export const sameValue = (a: unknown, b: unknown): boolean =>
  JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/**
 * Поля, которые редактор изменил после записи: значение в форме сейчас отличается хотя бы от одного
 * из снимков (форма на первой и на последней записи серии - при двух записях внахлёст поле,
 * возвращённое к значению первой, всё равно набрано). Ключи - объединение полей формы и снимков.
 */
export const typedSince = (now: Values, snapshots: readonly Values[]): (keyof BookFormData)[] => {
  const keys = new Set<string>(Object.keys(now));
  for (const snapshot of snapshots) Object.keys(snapshot).forEach((key) => keys.add(key));
  return [...keys].filter((key) => {
    const current = now[key as keyof BookFormData];
    return snapshots.some((snapshot) => !sameValue(current, snapshot[key as keyof BookFormData]));
  }) as (keyof BookFormData)[];
};
