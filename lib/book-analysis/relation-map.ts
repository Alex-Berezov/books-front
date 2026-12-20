import type { BookAnalysisCharacter } from '@/types/api-schema';
import { sortCharacters } from './format';
import { layoutRelationMap, type RelationMapNode } from './relation-map-layout';

/**
 * Карта отношений героев (F03-3, `product.md` §10, `tech.md` T9): кто и чем связан. Чистая функция,
 * SVG по ней рисует сервер. Места на схеме считает `relation-map-layout.ts`.
 */

/** Больше скольких героев на карте нет (§10). */
export const RELATION_MAP_MAX_NODES = 12;

/** Меньше скольких линий карты нет вовсе - ни схемы, ни списка (§10). */
export const RELATION_MAP_MIN_LINES = 2;

/**
 * Линия - одна на пару героев (решение арбитра `F03 | F03-3`, В1). Текста связи на ней нет: номер
 * в кружке ведёт к строкам списка под схемой (решение арбитра `T250`) - тексты сливались.
 */
export interface RelationMapLine {
  from: RelationMapNode;
  to: RelationMapNode;
  number: number;
  /** Центр кружка с номером. */
  badgeX: number;
  badgeY: number;
}

/**
 * Связь текстом со своим направлением: строка списка под схемой (на узком экране - вместо неё). Ключи героев - для
 * ссылок на их страницы (мир книги): по имени тёзки неразличимы.
 */
export interface RelationMapEntry {
  from: string;
  to: string;
  fromKey: string;
  toKey: string;
  label: string;
  /** Номер линии этой пары: у встречных связей он один. */
  number: number;
}

export interface RelationMap {
  nodes: RelationMapNode[];
  lines: RelationMapLine[];
  entries: RelationMapEntry[];
  /**
   * Читается ли схема. `false` - имена или номера не разошлись (у всех героев имена знаков по
   * шестьдесят): показывается один список без номеров, как на узком экране.
   */
  isReadable: boolean;
}

type MapCharacter = BookAnalysisCharacter & { role: 'main' | 'secondary' };

/**
 * Карта или `null`, когда рисовать нечего. Узлы - главные и второстепенные герои со связью
 * с другим таким же героем, не больше 12: сначала главные, внутри роли - порядок данных (§7).
 * Связь рисуется, только если оба героя попали на карту: эпизодический герой не попадает
 * ни целью, ни источником (импорт проверяет только цель). Герой, у которого после отбора
 * не осталось ни одной линии, на карту не выводится.
 */
export function buildRelationMap(characters: readonly BookAnalysisCharacter[]): RelationMap | null {
  const eligible = sortCharacters(characters).filter(
    (c): c is MapCharacter => c.role === 'main' || c.role === 'secondary'
  );
  const eligibleKeys = new Set(eligible.map((c) => c.key));
  const related = new Set<string>();
  for (const c of eligible) {
    for (const r of c.relations ?? []) {
      if (r.to !== c.key && eligibleKeys.has(r.to)) {
        related.add(c.key);
        related.add(r.to);
      }
    }
  }
  const picked = eligible.filter((c) => related.has(c.key)).slice(0, RELATION_MAP_MAX_NODES);
  const pickedByKey = new Map(picked.map((c) => [c.key, c]));

  // Связи данных между отобранными героями, повторы одной и той же связи - одной строкой.
  const entries: { from: MapCharacter; to: MapCharacter; label: string }[] = [];
  const seen = new Set<string>();
  for (const c of picked) {
    for (const r of c.relations ?? []) {
      const target = pickedByKey.get(r.to);
      const label = r.label.trim();
      if (!target || target.key === c.key || !label) continue;
      const id = JSON.stringify([c.key, target.key, label]);
      if (seen.has(id)) continue;
      seen.add(id);
      entries.push({ from: c, to: target, label });
    }
  }

  // Линия на пару без учёта направления; номера пар и связи внутри пары - в порядке данных.
  const pairs = new Map<string, typeof entries>();
  for (const e of entries) {
    const id = JSON.stringify([e.from.key, e.to.key].sort());
    pairs.set(id, [...(pairs.get(id) ?? []), e]);
  }
  if (pairs.size < RELATION_MAP_MIN_LINES) return null;

  const numbered = [...pairs.values()].map((links, i) => ({ number: i + 1, links }));
  const onMap = new Set(entries.flatMap((e) => [e.from.key, e.to.key]));
  const { nodes, badges, hasHits } = layoutRelationMap(
    picked.filter((c) => onMap.has(c.key)),
    numbered.map(({ links: [{ from, to }] }) => [from.key, to.key] as const)
  );
  const nodeByKey = new Map(nodes.map((n) => [n.key, n]));

  return {
    isReadable: !hasHits,
    nodes,
    lines: numbered.map(({ number, links: [{ from, to }] }, i) => ({
      from: nodeByKey.get(from.key) as RelationMapNode,
      to: nodeByKey.get(to.key) as RelationMapNode,
      number,
      badgeX: badges[i].x,
      badgeY: badges[i].y,
    })),
    entries: numbered.flatMap(({ number, links }) =>
      links.map((e) => ({
        from: e.from.name,
        to: e.to.name,
        fromKey: e.from.key,
        toKey: e.to.key,
        label: e.label,
        number,
      }))
    ),
  };
}
