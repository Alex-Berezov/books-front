/**
 * Снятие подчёркиваний имён (`F08-14`) - без зависимостей, в основном бандле читалки: выключение
 * настройки не должно ждать ленивого модуля поиска имён (`readerWorldMarks.ts`).
 */

/** Атрибут кнопки имени героя: ключ сущности мира. */
export const WORLD_KEY_ATTR = 'data-world-key';

/** Вернуть текст главы к узлам до подчёркивания: кнопка - обратно в текст, соседние узлы - склеить. */
export function unmarkWorldNames(container: Element): void {
  const parents = new Set<Node>();
  container.querySelectorAll(`[${WORLD_KEY_ATTR}]`).forEach((el) => {
    const parent = el.parentNode;
    if (!parent) return;
    parent.replaceChild(document.createTextNode(el.textContent ?? ''), el);
    parents.add(parent);
  });
  parents.forEach((parent) => parent.normalize());
}
