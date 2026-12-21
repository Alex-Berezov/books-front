import { describe, expect, it } from 'vitest';
import {
  buildRelationMap,
  RELATION_MAP_MAX_NODES,
  type RelationMap,
} from '@/lib/book-analysis/relation-map';
import {
  type Arrangement,
  isBetter,
  layoutRelationMap,
  RELATION_MAP_BADGE_RADIUS,
  RELATION_MAP_NAME_TEXT,
  RELATION_MAP_NODE_RADIUS,
  RELATION_MAP_VIEWBOX,
  relationNameWidth,
} from '@/lib/book-analysis/relation-map-layout';
import type { BookAnalysisCharacter } from '@/types/api-schema';

/**
 * Раскладка карты отношений героев (F03-3, `product.md` §10, решение арбитра `F03 | F03-3`, В1):
 * до 12 узлов, только главные и второстепенные, линия - одна на пару, порог - две линии.
 */

const hero = (
  key: string,
  role: BookAnalysisCharacter['role'],
  relations: { to: string; label: string }[] = []
): BookAnalysisCharacter => ({ key, name: key.toUpperCase(), role, relations });

describe('buildRelationMap', () => {
  it('2 героя и одна связь - карты нет: одна линия картой не является', () => {
    expect(
      buildRelationMap([hero('a', 'main', [{ to: 'b', label: 'friend' }]), hero('b', 'secondary')])
    ).toBeNull();
  });

  it('встречные связи одной пары - одна линия под одним номером, порог не пройден', () => {
    const chars = [
      hero('a', 'main', [{ to: 'b', label: 'brother' }]),
      hero('b', 'main', [{ to: 'a', label: 'sister' }]),
    ];
    expect(buildRelationMap(chars)).toBeNull();

    const map = buildRelationMap([
      ...chars,
      hero('c', 'secondary', [{ to: 'a', label: 'servant' }]),
    ]);
    expect(map?.lines.map((l) => [l.number, l.from.key, l.to.key])).toEqual([
      [1, 'a', 'b'],
      [2, 'c', 'a'],
    ]);
    // В списке каждая связь - отдельно со своим направлением, номер - её линии.
    expect(map?.entries).toEqual([
      { from: 'A', to: 'B', fromKey: 'a', toKey: 'b', label: 'brother', number: 1 },
      { from: 'B', to: 'A', fromKey: 'b', toKey: 'a', label: 'sister', number: 1 },
      { from: 'C', to: 'A', fromKey: 'c', toKey: 'a', label: 'servant', number: 2 },
    ]);
  });

  it('список сгруппирован по парам в порядке номеров, даже если встречная связь идёт позже', () => {
    const map = buildRelationMap([
      hero('a', 'main', [
        { to: 'b', label: 'brother' },
        { to: 'c', label: 'son' },
      ]),
      hero('b', 'main', [{ to: 'a', label: 'brother' }]),
      hero('c', 'secondary'),
    ]);
    expect(map?.entries.map((e) => [e.number, e.fromKey, e.toKey])).toEqual([
      [1, 'a', 'b'],
      [1, 'b', 'a'],
      [2, 'a', 'c'],
    ]);
  });

  it('эпизодический герой не попадает на карту ни целью, ни источником', () => {
    const map = buildRelationMap([
      hero('a', 'main', [
        { to: 'b', label: 'x' },
        { to: 'm', label: 'y' },
      ]),
      hero('b', 'secondary', [{ to: 'c', label: 'z' }]),
      hero('c', 'secondary'),
      hero('m', 'minor', [{ to: 'c', label: 'w' }]),
    ]);
    expect(map?.nodes.map((n) => n.key)).toEqual(['a', 'b', 'c']);
    expect(map?.entries.map((e) => e.label)).toEqual(['x', 'z']);
  });

  it('12 узлов - ровно 12; 13-й и его связи не рисуются и не считаются', () => {
    const keys = Array.from({ length: 13 }, (_, i) => `h${i}`);
    // Каждый связан со следующим по кругу: 13 связей, у 13-го - связь с первым.
    const chars = keys.map((k, i) =>
      hero(k, i === 0 ? 'main' : 'secondary', [{ to: keys[(i + 1) % 13], label: `r${i}` }])
    );
    const map = buildRelationMap(chars);
    expect(map?.nodes).toHaveLength(RELATION_MAP_MAX_NODES);
    expect(map?.nodes.map((n) => n.key)).not.toContain('h12');
    expect(map?.entries.map((e) => e.label)).not.toContain('r11');
    expect(map?.entries.map((e) => e.label)).not.toContain('r12');
    expect(map?.lines).toHaveLength(11);
  });

  it('связь на себя, на неизвестного героя и с пустой подписью не рисуется', () => {
    const map = buildRelationMap([
      hero('a', 'main', [
        { to: 'a', label: 'self' },
        { to: 'ghost', label: 'nobody' },
        { to: 'b', label: '  ' },
        { to: 'b', label: 'x' },
      ]),
      hero('b', 'secondary', [{ to: 'c', label: 'y' }]),
      hero('c', 'secondary'),
    ]);
    expect(map?.entries.map((e) => e.label)).toEqual(['x', 'y']);
  });

  it('точный повтор связи - одной строкой', () => {
    const map = buildRelationMap([
      hero('a', 'main', [
        { to: 'b', label: 'x' },
        { to: 'b', label: 'x' },
        { to: 'c', label: 'y' },
      ]),
      hero('b', 'secondary'),
      hero('c', 'secondary'),
    ]);
    expect(map?.entries).toHaveLength(2);
  });

  it('герой, у которого после отбора не осталось линий, на карту не выводится', () => {
    const keys = Array.from({ length: 13 }, (_, i) => `h${i}`);
    // h1..h10 связаны с h0; h11 связан только с h12, а h12 - тринадцатый и на карту не попадает.
    const chars = [
      ...keys
        .slice(0, 11)
        .map((k, i) =>
          hero(k, i === 0 ? 'main' : 'secondary', i === 0 ? [] : [{ to: 'h0', label: `r${i}` }])
        ),
      hero('h11', 'secondary', [{ to: 'h12', label: 'lost' }]),
      hero('h12', 'secondary', [{ to: 'h11', label: 'lost-back' }]),
    ];
    const map = buildRelationMap(chars);
    // h11 попал в 12 отобранных, но его единственная пара - с h12 вне карты: линии нет, узла нет.
    expect(map?.nodes.map((n) => n.key)).not.toContain('h11');
    expect(map?.nodes).toHaveLength(11);
  });

  it('сначала главные, внутри роли - порядок данных', () => {
    const map = buildRelationMap([
      hero('s1', 'secondary', [{ to: 'm1', label: 'a' }]),
      hero('m1', 'main', [{ to: 's2', label: 'b' }]),
      hero('s2', 'secondary'),
    ]);
    expect(map?.nodes.map((n) => n.key)).toEqual(['m1', 's1', 's2']);
  });

  it('тот же вход - те же координаты; один главный - в центре', () => {
    const chars = [
      hero('a', 'main', [
        { to: 'b', label: 'x' },
        { to: 'c', label: 'y' },
      ]),
      hero('b', 'secondary'),
      hero('c', 'secondary'),
    ];
    const first = buildRelationMap(chars);
    expect(buildRelationMap(chars)).toEqual(first);
    expect(first?.nodes[0]).toMatchObject({ key: 'a', x: 400, y: 300 });
  });
});

describe('расстановка карты: имена, номера и линии не мешают друг другу (T250)', () => {
  /** Прямоугольник со скруглением `r`: у кружка стороны нулевые. */
  interface Item {
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
    r: number;
  }
  type Node = RelationMap['nodes'][number];
  type Point = { x: number; y: number };
  const { lineHeight, rise } = RELATION_MAP_NAME_TEXT;
  const gap = (a: Item, b: Item) =>
    (Math.abs(a.x - b.x) - (a.w + b.w) / 2 > 0 || Math.abs(a.y - b.y) - (a.h + b.h) / 2 > 0
      ? Math.hypot(
          Math.max(0, Math.abs(a.x - b.x) - (a.w + b.w) / 2),
          Math.max(0, Math.abs(a.y - b.y) - (a.h + b.h) / 2)
        )
      : Math.max(Math.abs(a.x - b.x) - (a.w + b.w) / 2, Math.abs(a.y - b.y) - (a.h + b.h) / 2)) -
    a.r -
    b.r;
  const toLine = (p: Point, from: Point, to: Point) => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const t = ((p.x - from.x) * dx + (p.y - from.y) * dy) / (dx * dx + dy * dy);
    const inside = Math.min(1, Math.max(0, t));
    return Math.hypot(from.x + dx * inside - p.x, from.y + dy * inside - p.y);
  };
  const circleOf = (n: Node): Item => ({
    id: `кружок ${n.name}`,
    x: n.x,
    y: n.y,
    w: 0,
    h: 0,
    r: RELATION_MAP_NODE_RADIUS[n.role],
  });
  const nameOf = (n: Node): Item => {
    const h = n.nameLines.length * lineHeight;
    return {
      id: `имя ${n.name}`,
      x: n.nameX,
      y: n.nameY - rise - lineHeight / 2 + h / 2,
      w: Math.max(...n.nameLines.map(relationNameWidth)),
      h,
      r: 0,
    };
  };

  /** Всё, что мешает прочесть карту, словами; пусто - карта читается. */
  function problems(map: RelationMap): string[] {
    const badges = map.lines.map((l): Item => ({
      id: `номер ${l.number}`,
      x: l.badgeX,
      y: l.badgeY,
      w: 0,
      h: 0,
      r: RELATION_MAP_BADGE_RADIUS,
    }));
    const items = [...map.nodes.map(circleOf), ...map.nodes.map(nameOf), ...badges];
    // Сравнения с NaN ложны: пропавшая координата иначе выглядела бы как «наездов нет» (L-004).
    const broken = items.filter((i) => ![i.x, i.y, i.w, i.h, i.r].every(Number.isFinite));
    if (broken.length > 0) return broken.map((i) => `нет координат: ${i.id}`);

    const { width, height } = RELATION_MAP_VIEWBOX;
    return [
      ...items.flatMap((a, i) =>
        items.slice(i + 1).flatMap((b) => (gap(a, b) < 0 ? [`${a.id} на ${b.id}`] : []))
      ),
      ...items
        .filter(
          ({ x, y, w, h, r }) =>
            x - w / 2 - r < -1 ||
            y - h / 2 - r < -1 ||
            x + w / 2 + r > width + 1 ||
            y + h / 2 + r > height + 1
        )
        .map((i) => `за полем: ${i.id}`),
      ...map.lines.flatMap((line, i) => [
        ...map.nodes
          .filter((n) => n.key !== line.from.key && n.key !== line.to.key)
          .filter((n) => toLine(n, line.from, line.to) < RELATION_MAP_NODE_RADIUS[n.role])
          .map((n) => `линия ${line.number} сквозь ${n.name}`),
        ...(toLine(badges[i], line.from, line.to) > 1 ? [`номер ${line.number} не на линии`] : []),
        ...map.lines
          .filter((other) => other !== line && toLine(badges[i], other.from, other.to) < 3)
          .map((other) => `номер ${line.number} на линии ${other.number}`),
      ]),
    ];
  }

  /** Имена, стоящие ближе к чужому кружку, чем к своему. */
  const strayNames = (map: RelationMap) =>
    map.nodes
      .filter((n) =>
        map.nodes.some((o) => gap(nameOf(n), circleOf(o)) < gap(nameOf(n), circleOf(n)))
      )
      .map((n) => n.name);

  const named = (
    key: string,
    name: string,
    role: BookAnalysisCharacter['role'],
    to: string[] = []
  ): BookAnalysisCharacter => ({
    ...hero(
      key,
      role,
      to.map((k) => ({ to: k, label: `${key}-${k}` }))
    ),
    name,
  });

  it('«Дориан Грей»: живая книга, на которой карта была нечитаема', () => {
    const map = buildRelationMap([
      named('dorian', 'Dorian Gray', 'main', ['henry', 'basil', 'sibyl', 'james', 'hetty', 'alan']),
      named('henry', 'Lord Henry Wotton', 'main', ['dorian', 'basil', 'gladys']),
      named('basil', 'Basil Hallward', 'main', ['dorian', 'henry']),
      named('sibyl', 'Sibyl Vane', 'main', ['dorian', 'james']),
      named('james', 'James Vane', 'main', ['sibyl', 'dorian']),
      named('hetty', 'Hetty Merton', 'secondary', ['dorian']),
      named('gladys', 'Duchess of Monmouth (Gladys)', 'secondary', ['henry', 'dorian']),
      named('alan', 'Alan Campbell', 'secondary', ['dorian']),
    ])!;
    expect(map.nodes).toHaveLength(8);
    expect(map.lines).toHaveLength(10);
    expect(problems(map)).toEqual([]);
    expect(strayNames(map)).toEqual([]);
  });

  it('12 героев по кругу, шесть линий через один центр', () => {
    const keys = Array.from({ length: 12 }, (_, i) => `h${i}`);
    const map = buildRelationMap(
      keys.map((k, i) =>
        named(k, `Константин Левин ${i}`, 'secondary', i < 6 ? [keys[i + 6], keys[i + 1]] : [])
      )
    )!;
    expect(map.nodes).toHaveLength(12);
    expect(map.lines).toHaveLength(12);
    expect(problems(map)).toEqual([]);
    expect(strayNames(map)).toEqual([]);
  });

  it('линия двух второстепенных не идёт сквозь единственного главного', () => {
    const map = buildRelationMap([
      named('m', 'Главный', 'main', ['a', 'b']),
      named('a', 'Анна', 'secondary', ['b']),
      named('b', 'Борис', 'secondary'),
    ])!;
    expect(map.lines).toHaveLength(3);
    // Опора теста: второстепенные на вертикали через центр, линия между ними идёт через него;
    // главный поэтому сдвинут с центра дальше своего кружка. Без этого проверка «сквозь» ничего не доказывала.
    const at = (key: string) => map.nodes.find((n) => n.key === key)!;
    expect([at('a').x, at('b').x]).toEqual([400, 400]);
    expect(Math.abs(at('m').x - 400)).toBeGreaterThan(RELATION_MAP_NODE_RADIUS.main);
    expect(problems(map)).toEqual([]);
  });

  it('выбор расстановки: чистая лучше дешёвой с наездом, при равенстве решает цена', () => {
    const arrangement = (hasHits: boolean, cost: number) =>
      ({ layout: { hasHits }, cost }) as unknown as Arrangement;
    expect(isBetter(arrangement(false, 900), arrangement(true, 1))).toBe(true);
    expect(isBetter(arrangement(true, 1), arrangement(false, 900))).toBe(false);
    expect(isBetter(arrangement(false, 5), arrangement(false, 9))).toBe(true);
    expect(isBetter(arrangement(true, 9), arrangement(true, 5))).toBe(false);
    // Равная цена - остаётся найденная раньше: иначе расстановка зависела бы от порядка перебора.
    expect(isBetter(arrangement(false, 5), arrangement(false, 5))).toBe(false);
  });

  it('та же карта считается один раз: равный вход свежими массивами отдаёт тот же расчёт', () => {
    const characters = (extra: string) => [
      { key: 'a', name: 'Анна', role: 'main' as const, note: extra },
      { key: 'b', name: 'Борис', role: 'secondary' as const },
      { key: 'c', name: 'Вера', role: 'secondary' as const },
    ];
    const pairs = (): [string, string][] => [
      ['a', 'b'],
      ['a', 'c'],
    ];
    const first = layoutRelationMap(characters('x'), pairs());
    // Лишнее поле героя на расчёт не влияет и промаха не даёт.
    expect(layoutRelationMap(characters('y'), pairs())).toBe(first);
    expect(first.nodes.every((node) => Object.isFrozen(node))).toBe(true);
    // Роль героя входит в ключ: другая роль - другой расчёт.
    expect(
      layoutRelationMap(
        characters('x').map((c) => (c.key === 'b' ? { ...c, role: 'main' as const } : c)),
        pairs()
      )
    ).not.toBe(first);
    // Другая карта - другой расчёт.
    expect(
      layoutRelationMap(characters('x'), [
        ['a', 'b'],
        ['b', 'c'],
      ])
    ).not.toBe(first);
  });

  it('кэш держит не больше восьми карт: девятая вытесняет самую старую', () => {
    const mapOf = (i: number) =>
      [
        [
          { key: 'a', name: `Анна ${i}`, role: 'main' as const },
          { key: 'b', name: 'Борис', role: 'secondary' as const },
          { key: 'c', name: 'Вера', role: 'secondary' as const },
        ],
        [
          ['a', 'b'],
          ['a', 'c'],
        ],
      ] as const;
    const oldest = layoutRelationMap(...mapOf(100));
    const kept = new Map<number, unknown>();
    for (let i = 101; i <= 108; i += 1) kept.set(i, layoutRelationMap(...mapOf(i)));
    // Восемь более новых карт на месте - вытеснена именно самая старая, а не любая.
    for (let i = 101; i <= 108; i += 1) expect(layoutRelationMap(...mapOf(i))).toBe(kept.get(i));
    expect(layoutRelationMap(...mapOf(100))).not.toBe(oldest);
    expect(layoutRelationMap(...mapOf(100))).toEqual(oldest);
  });

  it('длинное имя переносится целиком и не выходит за поле', () => {
    const long = 'Её высочество вдовствующая герцогиня Монмутская, урождённая Глэдис '
      .repeat(3)
      .trim();
    const map = buildRelationMap([
      named('a', long, 'secondary', ['b', 'c']),
      named('b', 'Ы'.repeat(120), 'secondary', ['c']),
      named('c', 'Борис', 'secondary'),
    ])!;
    const text = (n: (typeof map.nodes)[number]) =>
      n.nameLines.map((line, i) => (n.nameSpaceBefore[i] ? ' ' : '') + line).join('');
    expect(text(map.nodes[0])).toBe(long);
    expect(text(map.nodes[1])).toBe('Ы'.repeat(120));
    expect(map.nodes[1].nameSpaceBefore.some(Boolean)).toBe(false);
    expect(problems(map).filter((p) => p.startsWith('за полем'))).toEqual([]);
  });

  // Замер в chromium, 600 14px: наибольшая ширина из Segoe UI, Arial и Roboto.
  it.each([
    ['Жюли', 41],
    ['Мышь', 43],
    ['MOMMA', 59],
    ['Mme Wormwood', 111],
    ['Фердыщенко', 92],
    ['Михаил Шишкин', 116],
  ])('место под имя «%s» не уже настоящего текста', (name, real) => {
    expect(relationNameWidth(name)).toBeGreaterThanOrEqual(real);
  });

  it('имена всех героев по сотне знаков - схема признана нечитаемой, список остаётся', () => {
    const keys = Array.from({ length: 12 }, (_, i) => `h${i}`);
    const map = buildRelationMap(
      keys.map((k, i) =>
        named(k, 'Вдовствующая герцогиня '.repeat(5).trim(), 'main', [keys[(i + 1) % 12]])
      )
    )!;
    expect(problems(map)).not.toEqual([]);
    expect(map.isReadable).toBe(false);
    expect(map.entries).toHaveLength(12);
  });

  it('пустое имя не ломает карту', () => {
    const map = buildRelationMap([
      named('a', ' ', 'main', ['b', 'c']),
      named('b', 'Борис', 'secondary'),
      named('c', 'Вера', 'secondary'),
    ])!;
    expect(problems(map)).toEqual([]);
  });

  /** Случайные связные карты, одни и те же в каждом прогоне. */
  function randomMaps(
    count: { maps: number; main: number; secondary: number; links: number },
    heroName: (hero: number, map: number) => string
  ): RelationMap[] {
    // BigInt: произведение state на множитель выходит за 2^53, в числах младшие разряды терялись.
    let state = 7n;
    const random = (below: number) => {
      state = (state * 1103515245n + 12345n) % 2147483648n;
      return Math.floor((Number(state) / 2147483648) * below);
    };
    const heroes = count.main + count.secondary;
    return Array.from({ length: count.maps }, (_, round) => {
      const pairs = new Map<string, [number, number]>();
      for (let i = 1; i < heroes; i += 1) {
        const j = random(i);
        pairs.set(`${j}-${i}`, [j, i]);
      }
      while (pairs.size < count.links) {
        const a = random(heroes);
        const b = random(heroes);
        if (a < b) pairs.set(`${a}-${b}`, [a, b]);
      }
      const map = buildRelationMap(
        Array.from({ length: heroes }, (_, i) =>
          named(
            `h${i}`,
            heroName(i, round),
            i < count.main ? 'main' : 'secondary',
            [...pairs.values()].filter(([from]) => from === i).map(([, to]) => `h${to}`)
          )
        )
      )!;
      expect(map.lines).toHaveLength(count.links);
      return map;
    });
  }

  const short = ['Анна Каренина', 'Алексей Вронский', 'Кити', 'Lord Henry Wotton'];
  const long = [
    'Князь Степан Аркадьевич Облонский',
    'Duchess of Monmouth (Gladys)',
    'Алексей Александрович Каренин',
    'Жюли',
  ];

  // Трёх удачных примеров мало: на плотных картах имя закрывало номер, а номер вставал
  // на пересечение линий.
  it.each([
    [1, 5, 8],
    [1, 11, 14],
    [2, 2, 5],
    [4, 8, 14],
    [6, 6, 20],
    [10, 2, 20],
    [12, 0, 20],
    [6, 6, 40],
  ])('%i главных и %i второстепенных, %i связей: 20 случайных карт', (main, secondary, links) => {
    const maps = randomMaps({ maps: 20, main, secondary, links }, (i, round) => {
      const names = round % 2 ? long : short;
      return names[(i + round) % names.length];
    });
    // От 20 связей линия сквозь чужого героя - принятый предел (решения арбитра `T250`, `T255`),
    // но не чаще 5 карт из 20 - верх замеров T250; наезды и номера у чужой линии - строго.
    const throughHero = (map: RelationMap) => problems(map).some((p) => / сквозь /.test(p));
    const allowed = (p: string) => links >= 20 && / сквозь /.test(p);
    maps.forEach((map, round) => {
      expect(
        problems(map).filter((p) => !allowed(p)),
        `карта ${round}`
      ).toEqual([]);
      expect(strayNames(map), `карта ${round}`).toEqual([]);
      expect(map.isReadable).toBe(true);
    });
    expect(maps.filter(throughHero).length).toBeLessThanOrEqual(links >= 20 ? 5 : 0);
  });

  it.each([
    [1, 11, 14, 6],
    [6, 6, 20, 6],
  ])(
    'длинные имена, %i + %i героев, %i связей, слов в имени %i: место находится',
    (main, secondary, links, length) => {
      const words = [
        'Князь',
        'Степан',
        'Аркадьевич',
        'Облонский',
        'Каренин',
        'герцогиня',
        'Monmouth',
      ];
      const maps = randomMaps({ maps: 60, main, secondary, links }, (i, round) =>
        Array.from({ length }, (_, k) => words[(i * 3 + round + k * 2) % words.length]).join(' ')
      );
      expect(maps.filter((map) => !map.isReadable)).toHaveLength(0);
    }
  );

  it('имена в восемь слов у всех: наезд имён на имена виден, схема уступает списку', () => {
    const words = [
      'Князь',
      'Степан',
      'Аркадьевич',
      'Облонский',
      'Каренин',
      'герцогиня',
      'Monmouth',
    ];
    const maps = randomMaps({ maps: 60, main: 6, secondary: 6, links: 20 }, (i, round) =>
      Array.from({ length: 8 }, (_, k) => words[(i * 3 + round + k * 2) % words.length]).join(' ')
    );
    // Наезд имени на имя - не нулевой просвет, а отрицательный: без этого схема с налезшими
    // именами выходила читаемой. Измерено на точном генераторе: 11 карт из 60 остаются без схемы.
    const unreadable = maps.filter((map) => !map.isReadable).length;
    expect(unreadable).toBeGreaterThan(0);
    expect(unreadable).toBeLessThan(maps.length / 2);
    // Линия сквозь героя и номер у чужой линии - принятый предел (product.md §10), остальное - наезды.
    maps
      .filter((map) => map.isReadable)
      .forEach((map) =>
        expect(problems(map).filter((p) => !/ сквозь |на линии/.test(p))).toEqual([])
      );
  });

  it('свободная середина линии - номер в ней', () => {
    const [line] = buildRelationMap([
      named('a', 'A', 'main', ['b', 'c']),
      named('b', 'B', 'secondary'),
      named('c', 'C', 'secondary'),
    ])!.lines;
    expect(Math.abs(line.badgeX - (line.from.x + line.to.x) / 2)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(line.badgeY - (line.from.y + line.to.y) / 2)).toBeLessThanOrEqual(0.5);
  });
});
