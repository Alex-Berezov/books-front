/**
 * Расстановка карты отношений (`relation-map.ts`): места героев, их имён и номеров связей.
 * Чистая функция без случайности - тот же вход, те же координаты.
 *
 * Перебираются повороты двух колец героев; у лучших по линиям имена и номера ставятся по очереди
 * на самое дешёвое место, и берётся расстановка с наименьшей общей ценой. Одной жёсткой раскладки мало: линии
 * проходят сквозь чужих героев, а номера сходятся в одной точке.
 */

/** Поле схемы: `viewBox` SVG. */
export const RELATION_MAP_VIEWBOX = { width: 800, height: 600 } as const;

/** Радиус кружка героя на схеме. */
export const RELATION_MAP_NODE_RADIUS = { main: 9, secondary: 6 } as const;

/** Радиус кружка с номером: вмещает две цифры кегля `.relationNumber` (`analysis.module.scss`). */
export const RELATION_MAP_BADGE_RADIUS = 10;

/**
 * Строка имени в единицах схемы: высота и подъём её середины над базовой линией. Держится на кегле
 * `.relationName` в `analysis.module.scss`: меняешь кегль - меняй и здесь, и в ширинах ниже.
 */
export const RELATION_MAP_NAME_TEXT = { lineHeight: 18, rise: 5 } as const;

/**
 * Ширина букв имени (14px, полужирный): наибольшая из Segoe UI, Arial и Roboto по замеру в браузере.
 * Одной средней мало: «Жюли» вылезала за своё место и задевала кружок. Первое совпадение решает.
 */
const CHAR_WIDTHS: readonly (readonly [RegExp, number])[] = [
  [/[MWЖМЫФШЩЮ]/u, 16],
  [/[mwжмшщъыюф]/u, 13],
  [/\p{Lu}/u, 11],
  [/[fijlrt .,'’()-]/u, 7],
];
const DEFAULT_CHAR_WIDTH = 9;

/** Оценка ширины строки имени сверху. */
export function relationNameWidth(line: string): number {
  return [...line].reduce(
    (sum, char) =>
      sum + (CHAR_WIDTHS.find(([letters]) => letters.test(char))?.[1] ?? DEFAULT_CHAR_WIDTH),
    0
  );
}

/** Имя строками и признак «перед строкой нужен пробел». */
interface WrappedName {
  lines: string[];
  spaceBefore: boolean[];
}

/** Имя длиннее переносится по словам; очень длинное - строками пошире, но не шире поля. */
const NAME_LINE_CHARS = 18;
const NAME_LINE_CHARS_LIMIT = 45;
const NAME_LINES_TARGET = 4;

const CENTER = { x: RELATION_MAP_VIEWBOX.width / 2, y: RELATION_MAP_VIEWBOX.height / 2 };
/** Внешнее кольцо - эллипс: имена горизонтальны, по ширине им нужно больше места. */
const OUTER_RADIUS = { x: 290, y: 240 };
/** Внутреннее кольцо - доля внешнего: тем шире, чем больше на нём героев. */
const INNER_SCALES = { few: [0.42, 0.55], many: [0.62, 0.72] } as const;
const INNER_FEW_MAX = 5;
/** Единственный главный - в центре или рядом: в центре сквозь него идут чужие линии. */
const SINGLE_MAIN_SCALES = [0, 0.25] as const;
/** Сколько поворотов пробуется у каждого кольца в пределах шага между его героями. */
const RING_TURNS = 6;
/** Места номера на своей линии: шагов в каждую сторону от середины и шаг в долях длины линии. */
const BADGE_STEPS = 18;
const BADGE_STEP = 0.02;

/** Цена наезда на чужой кружок или текст; линия под именем или номером стоит меньше. */
const HIT_COST = 100;
/** Линия сквозь чужого героя: связь читается как связь с ним. */
const THROUGH_NODE_COST = 60;
/** Две связи пересеклись: читать можно, но глаз сбивается. */
const CROSSING_COST = 1;
/** Имя ближе к чужому кружку, чем к своему. */
const FOREIGN_NAME_COST = 80;
/** Номер точно на чужой линии; к краю зазора цена сходит к нулю. */
const BADGE_ON_LINE_COST = 12;
const NAME_ON_LINE_COST = 1;
/** Просвет между элементами и до чужой линии. */
const GAP = 2;
/** Просвет между именем и своим кружком. */
const NAME_GAP = GAP * 2;
/**
 * Сколько лучших по линиям поворотов расставляется целиком: дорогая часть расчёта идёт на рендере.
 * Пока на лучшей расстановке есть наезд, пробуются следующие, но не больше второго числа: дальше
 * чистая ещё может найтись, если у всех героев имена от 65 знаков, но перебор слишком долог.
 */
const FULL_LAYOUTS = 4;
const FULL_LAYOUTS_MAX = 12;

export interface LayoutCharacter {
  key: string;
  name: string;
  role: 'main' | 'secondary';
}

export interface RelationMapNode extends LayoutCharacter {
  x: number;
  y: number;
  /** Имя строками; `nameX` - середина, `nameY` - базовая линия первой строки. */
  nameLines: string[];
  /** Нужен ли пробел перед строкой (в тексте и имени ссылки): false при разрезе внутри слова. */
  nameSpaceBefore: boolean[];
  nameX: number;
  nameY: number;
}

export interface RelationMapLayout {
  nodes: RelationMapNode[];
  /** Центры кружков с номерами - в порядке пар. */
  badges: Point[];
  /**
   * Остался ли наезд кружков, имён или номеров: среди опробованных поворотов места не нашлось.
   * Линия сквозь чужого героя наездом не считается - принятый предел (решение арбитра `T250`).
   */
  hasHits: boolean;
}

interface Point {
  x: number;
  y: number;
}

interface Segment {
  from: Point;
  to: Point;
}

/** Прямоугольник со скруглением `r` вокруг: у кружка `w` и `h` - нули. */
interface Shape extends Point {
  w: number;
  h: number;
  r: number;
}

type Cost = (shape: Shape) => number;

export interface Arrangement {
  layout: RelationMapLayout;
  cost: number;
}

/** Расчёт на предельных 66 связях идёт до 0,4 с: одну карту (анализ и «Мир книги») считаем раз. */
const LAYOUT_CACHE_MAX = 8;
const layoutCache = new Map<string, RelationMapLayout>();

export function layoutRelationMap(
  characters: readonly LayoutCharacter[],
  pairs: readonly (readonly [string, string])[]
): RelationMapLayout {
  // Ключ - только то, что читает расчёт: лишние поля героя не дают промаха.
  const input = JSON.stringify([characters.map(({ key, name, role }) => [key, name, role]), pairs]);
  const cached = layoutCache.get(input);
  if (cached) return cached;
  // Кэш общий для всех запросов сервера: отданный объект заморожен, чтобы его нельзя было испортить.
  const layout = freezeLayout(computeLayout(characters, pairs));
  if (layoutCache.size >= LAYOUT_CACHE_MAX) {
    layoutCache.delete(layoutCache.keys().next().value as string);
  }
  layoutCache.set(input, layout);
  return layout;
}

function freezeLayout(layout: RelationMapLayout): RelationMapLayout {
  layout.nodes.forEach((node) => {
    Object.freeze(node.nameLines);
    Object.freeze(node.nameSpaceBefore);
    Object.freeze(node);
  });
  layout.badges.forEach((badge) => Object.freeze(badge));
  Object.freeze(layout.nodes);
  Object.freeze(layout.badges);
  return Object.freeze(layout);
}

function computeLayout(
  characters: readonly LayoutCharacter[],
  pairs: readonly (readonly [string, string])[]
): RelationMapLayout {
  const indexByKey = new Map(characters.map((c, i) => [c.key, i]));
  const links = pairs.map((pair) => pair.map((key) => indexByKey.get(key) as number));
  let best: Arrangement | null = null;
  const placements = nodePlacements(characters)
    .map((points) => ({ points, cost: lineCost(characters, points, links) }))
    .sort((a, b) => a.cost - b.cost)
    .slice(0, FULL_LAYOUTS_MAX);
  for (const [i, { points }] of placements.entries()) {
    if (i >= FULL_LAYOUTS && best && !best.layout.hasHits) break;
    const next = arrange(characters, points, links);
    if (!best || isBetter(next, best)) best = next;
  }
  return (best as Arrangement).layout;
}

/** Чистая расстановка лучше любой с наездом, какой бы дешёвой та ни была; дальше решает цена. */
export function isBetter(next: Arrangement, best: Arrangement): boolean {
  if (next.layout.hasHits !== best.layout.hasHits) return !next.layout.hasHits;
  return next.cost < best.cost;
}

/** Варианты мест героев: главные на внутреннем кольце, второстепенные на внешнем. */
function nodePlacements(characters: readonly LayoutCharacter[]): Point[][] {
  const mainCount = characters.filter((c) => c.role === 'main').length;
  const secondaryCount = characters.length - mainCount;
  const onRing = (index: number, count: number, scale: number, turn: number): Point => {
    const angle = -Math.PI / 2 + (2 * Math.PI * (index + turn)) / count;
    return {
      x: Math.round(CENTER.x + OUTER_RADIUS.x * scale * Math.cos(angle)),
      y: Math.round(CENTER.y + OUTER_RADIUS.y * scale * Math.sin(angle)),
    };
  };
  const innerScales = () => {
    // Без главных (или без второстепенных) внутреннего кольца нет: масштаб один, иначе варианты дублируются.
    if (secondaryCount === 0 || mainCount === 0) return [1];
    if (mainCount === 1) return SINGLE_MAIN_SCALES;
    return mainCount <= INNER_FEW_MAX ? INNER_SCALES.few : INNER_SCALES.many;
  };
  const turns = Array.from({ length: RING_TURNS }, (_, i) => i / RING_TURNS);
  // Главный в центре от поворота не сдвигается: одинаковые варианты вытеснили бы из отбора разные.
  const innerTurns = (scale: number) => (mainCount > 0 && scale > 0 ? turns : [0]);
  const outerTurns = secondaryCount > 0 ? turns : [0];
  return innerScales().flatMap((scale) =>
    outerTurns.flatMap((outerTurn) =>
      innerTurns(scale).map((innerTurn) => {
        let main = 0;
        let secondary = 0;
        return characters.map((c) =>
          c.role === 'main'
            ? onRing(main++, mainCount, scale, innerTurn)
            : onRing(secondary++, secondaryCount, 1, outerTurn)
        );
      })
    )
  );
}

/** Цена линий самих по себе: сквозь чужих героев и пересечения между собой. */
function lineCost(
  characters: readonly LayoutCharacter[],
  points: readonly Point[],
  links: readonly number[][]
): number {
  let cost = 0;
  links.forEach(([from, to], i) => {
    const line = { from: points[from], to: points[to] };
    points.forEach((p, n) => {
      if (n !== from && n !== to && throughNode(characters[n], p, line)) cost += THROUGH_NODE_COST;
    });
    for (const [a, b] of links.slice(i + 1)) {
      if (a === from || a === to || b === from || b === to) continue;
      if (segmentsCross(line, { from: points[a], to: points[b] })) cost += CROSSING_COST;
    }
  });
  return cost;
}

/**
 * Линия идёт сквозь героя: ближе его кружка с зазором (обводка кружка и толщина линии - по 2 единицы).
 * Одно правило на цену поворота; схему не прячет (решение арбитра `T250`).
 */
function throughNode(character: LayoutCharacter, p: Point, line: Segment): boolean {
  return pointToSegment(p, line) < RELATION_MAP_NODE_RADIUS[character.role] + GAP;
}

/** Имена и номера для данных мест героев и цена всей расстановки. */
function arrange(
  characters: readonly LayoutCharacter[],
  points: readonly Point[],
  links: readonly number[][]
): Arrangement {
  const circles = points.map((p, i) => circle(p, RELATION_MAP_NODE_RADIUS[characters[i].role]));
  const lines: Segment[] = links.map(([from, to]) => ({ from: points[from], to: points[to] }));
  const wrapped = characters.map((c) => wrapName(c.name));
  const nameOptions = circles.map((c, i) => nameCandidates(c, wrapped[i].lines));
  const badgeOptions = lines.map(badgeCandidates);
  const names: Shape[] = [];
  const badges: Shape[] = [];

  const hits = (shape: Shape, others: readonly Shape[], self = -1) =>
    others.reduce(
      (sum, o, i) => (i !== self && distance(shape, o) < GAP ? sum + HIT_COST : sum),
      0
    );
  const nameCost =
    (index: number): Cost =>
    (shape) => {
      const own = distance(shape, circles[index]);
      return (
        hits(shape, circles) +
        hits(shape, names, index) +
        hits(shape, badges) +
        (circles.some((c, i) => i !== index && distance(shape, c) <= own) ? FOREIGN_NAME_COST : 0) +
        lines.filter((line) => crosses(line, shape)).length * NAME_ON_LINE_COST
      );
    };
  const badgeCost =
    (index: number): Cost =>
    (shape) =>
      hits(shape, circles) +
      hits(shape, names) +
      hits(shape, badges, index) +
      lines.reduce((sum, line, i) => {
        if (i === index) return sum;
        const away = pointToSegment(shape, line) / (shape.r + GAP);
        return sum + BADGE_ON_LINE_COST * Math.max(0, 1 - away);
      }, 0);

  nameOptions.forEach((options, i) => {
    names[i] = cheapest(options, nameCost(i));
  });
  badgeOptions.forEach((options, i) => {
    badges[i] = cheapest(options, badgeCost(i));
  });

  const cost =
    lineCost(characters, points, links) +
    names.reduce((sum, shape, i) => sum + nameCost(i)(shape), 0) +
    badges.reduce((sum, shape, i) => sum + badgeCost(i)(shape), 0);
  const { lineHeight, rise } = RELATION_MAP_NAME_TEXT;
  const shapes = [...circles, ...names, ...badges];
  return {
    cost,
    layout: {
      hasHits: shapes.some((a, i) => shapes.slice(i + 1).some((b) => distance(a, b) < 0)),
      nodes: characters.map(({ key, name, role }, i) => ({
        key,
        name,
        role,
        ...points[i],
        nameLines: wrapped[i].lines,
        nameSpaceBefore: wrapped[i].spaceBefore,
        nameX: names[i].x,
        nameY: names[i].y - names[i].h / 2 + lineHeight / 2 + rise,
      })),
      badges: badges.map(({ x, y }) => ({ x, y })),
    },
  };
}

/**
 * Имя целиком, строками. Строка растёт до самого длинного слова (не шире NAME_LINE_CHARS_LIMIT);
 * слово длиннее режется по дефисам, без дефисов - на куски без потери букв.
 * Пробел перед строкой нужен только на границе слов: разрез внутри слова пробела не даёт.
 */
function wrapName(name: string): WrappedName {
  const words = name.split(/\s+/).filter(Boolean);
  // Пустому имени - пустая строка: без неё место имени считалось бы от пустого набора ширин.
  if (words.length === 0) return { lines: [''], spaceBefore: [false] };
  const longest = Math.max(...words.map((word) => [...word].length));
  const limit = Math.min(
    Math.max(NAME_LINE_CHARS, Math.ceil([...name].length / NAME_LINES_TARGET), longest),
    NAME_LINE_CHARS_LIMIT
  );
  const lines: string[] = [];
  const spaceBefore: boolean[] = [];
  words.forEach((word, wordIndex) => {
    const pieces = [...word].length <= limit ? [word] : (word.match(/[^-]*-+|[^-]+/gu) ?? []);
    const parts = pieces.flatMap((part) => part.match(new RegExp(`.{1,${limit}}`, 'gu')) ?? []);
    parts.forEach((part, partIndex) => {
      const glue = partIndex === 0 && wordIndex > 0 ? ' ' : '';
      const last = lines.at(-1);
      if (last !== undefined && [...last].length + glue.length + [...part].length <= limit) {
        lines[lines.length - 1] = `${last}${glue}${part}`;
      } else {
        lines.push(part);
        spaceBefore.push(glue !== '');
      }
    });
  });
  return { lines, spaceBefore };
}

/** Места имени вокруг кружка: сверху, снизу, по бокам и со сдвигом; за поле имя не выходит. */
function nameCandidates(node: Shape, lines: readonly string[]): Shape[] {
  const w = Math.max(...lines.map(relationNameWidth));
  const h = lines.length * RELATION_MAP_NAME_TEXT.lineHeight;
  const row = node.r + NAME_GAP + h / 2;
  const column = node.r + NAME_GAP + w / 2;
  const { width, height } = RELATION_MAP_VIEWBOX;
  return [
    [0, -row],
    [0, row],
    [column, 0],
    [-column, 0],
    [w / 4, -row],
    [-w / 4, -row],
    [w / 4, row],
    [-w / 4, row],
    [w / 2, -row],
    [-w / 2, -row],
    [w / 2, row],
    [-w / 2, row],
    [column, -h / 2],
    [-column, -h / 2],
    [column, h / 2],
    [-column, h / 2],
  ].map(([dx, dy]) => ({
    x: Math.round(clamp(node.x + dx, w / 2, width - w / 2)),
    y: Math.round(clamp(node.y + dy, h / 2, height - h / 2)),
    w,
    h,
    r: 0,
  }));
}

/** Места номера на своей линии: от середины к концам. */
function badgeCandidates({ from, to }: Segment): Shape[] {
  return Array.from({ length: BADGE_STEPS * 2 + 1 }, (_, i) => {
    const t = 0.5 + Math.ceil(i / 2) * BADGE_STEP * (i % 2 === 0 ? 1 : -1);
    const center = {
      x: Math.round(from.x + (to.x - from.x) * t),
      y: Math.round(from.y + (to.y - from.y) * t),
    };
    return circle(center, RELATION_MAP_BADGE_RADIUS);
  });
}

/** Самое дешёвое место; при равной цене - первое по порядку предпочтения. */
function cheapest(options: readonly Shape[], cost: Cost): Shape {
  let best = options[0];
  let bestCost = cost(best);
  for (const option of options.slice(1)) {
    if (bestCost === 0) break;
    const next = cost(option);
    if (next < bestCost) {
      best = option;
      bestCost = next;
    }
  }
  return best;
}

const circle = ({ x, y }: Point, r: number): Shape => ({ x, y, w: 0, h: 0, r });

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Просвет между фигурами; меньше нуля - наезд. */
function distance(a: Shape, b: Shape): number {
  const dx = Math.abs(a.x - b.x) - (a.w + b.w) / 2;
  const dy = Math.abs(a.y - b.y) - (a.h + b.h) / 2;
  // Два прямоугольника друг на друге: просвет отрицательный, а не нулевой, иначе наезд имён не виден.
  const apart = dx > 0 || dy > 0 ? Math.hypot(Math.max(0, dx), Math.max(0, dy)) : Math.max(dx, dy);
  return apart - a.r - b.r;
}

const pointToSegment = (p: Point, { from, to }: Segment): number => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = dx * dx + dy * dy;
  const t = length ? clamp(((p.x - from.x) * dx + (p.y - from.y) * dy) / length, 0, 1) : 0;
  return Math.hypot(from.x + dx * t - p.x, from.y + dy * t - p.y);
};

const side = (p: Point, { from, to }: Segment) =>
  Math.sign((to.x - from.x) * (p.y - from.y) - (to.y - from.y) * (p.x - from.x));

const segmentsCross = (a: Segment, b: Segment) =>
  side(a.from, b) !== side(a.to, b) && side(b.from, a) !== side(b.to, a);

/** Пересекает ли отрезок прямоугольник: отсечение по двум осям. */
function crosses({ from, to }: Segment, box: Shape): boolean {
  let enter = 0;
  let exit = 1;
  for (const [start, delta, min, max] of [
    [from.x, to.x - from.x, box.x - box.w / 2, box.x + box.w / 2],
    [from.y, to.y - from.y, box.y - box.h / 2, box.y + box.h / 2],
  ]) {
    if (delta === 0) {
      if (start < min || start > max) return false;
      continue;
    }
    const a = (min - start) / delta;
    const b = (max - start) / delta;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
  }
  return enter <= exit;
}
