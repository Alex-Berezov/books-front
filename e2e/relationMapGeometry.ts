/**
 * Геометрия замера карты отношений (T250, T255): фигуры приходят из браузера (`getBBox`, `cx/cy/r`),
 * наезды считаются здесь, в Node, - так их правило проверяется юнит-тестом без стенда
 * (`__tests__/public/relationMapGeometry.test.ts`).
 */
export type MapShape =
  | { kind: 'circle'; cx: number; cy: number; r: number }
  | { kind: 'box'; x: number; y: number; width: number; height: number };

type Box = Extract<MapShape, { kind: 'box' }>;
type Circle = Extract<MapShape, { kind: 'circle' }>;

// Ближайшая к центру кружка точка рамки дальше радиуса - не касаются.
const circleTouchesBox = (c: Circle, b: Box) => {
  const nearX = Math.min(Math.max(c.cx, b.x), b.x + b.width);
  const nearY = Math.min(Math.max(c.cy, b.y), b.y + b.height);
  return Math.hypot(nearX - c.cx, nearY - c.cy) < c.r;
};

/**
 * Кружок - круг, а не квадрат его рамки: углы рамки пустые, и квадраты соседних кружков
 * «наезжали» бы там, где кружки не касаются. Круг с кругом - по расстоянию центров, круг с именем -
 * по ближайшей к центру точке рамки имени, имя с именем - рамки. Касание (ровно сумма радиусов) -
 * не наезд, как и у прежнего сравнения рамок.
 *
 * Сверяется геометрия раскладки (`lib/book-analysis/relation-map-layout.ts`, `distance`), а не краска:
 * обводка кружка (`$relation-stroke`) и ореол имени (`$relation-name-halo`) не учитываются - раскладка
 * держит между фигурами просвет `GAP`, меньший половины обводки и ореола вместе. Поправка на них -
 * правка допуска раскладки, а не этого замера (решение арбитра `T255 (остаток) | qa-круг-3-capped`).
 */
export const shapesTouch = (a: MapShape, b: MapShape): boolean => {
  if (a.kind === 'circle' && b.kind === 'circle') {
    return Math.hypot(a.cx - b.cx, a.cy - b.cy) < a.r + b.r;
  }
  if (a.kind === 'circle' && b.kind === 'box') return circleTouchesBox(a, b);
  if (a.kind === 'box' && b.kind === 'circle') return circleTouchesBox(b, a);
  const [p, q] = [a, b] as [Box, Box];
  return p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
};

/** Число пар фигур, которые наезжают друг на друга. */
export const countOverlaps = (shapes: MapShape[]): number =>
  shapes.reduce(
    (sum, a, i) => sum + shapes.slice(i + 1).filter((b) => shapesTouch(a, b)).length,
    0
  );
