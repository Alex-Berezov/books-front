// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { countOverlaps, type MapShape, shapesTouch } from '../../e2e/relationMapGeometry';

// T255: правило наездов, которым e2e меряет карту отношений, - на образцах, без стенда.
const circle = (cx: number, cy: number, r: number): MapShape => ({ kind: 'circle', cx, cy, r });
const box = (x: number, y: number, width: number, height: number): MapShape => ({
  kind: 'box',
  x,
  y,
  width,
  height,
});

describe('наезды фигур карты отношений', () => {
  it('кружки наезжают, когда центры ближе суммы радиусов', () => {
    expect(shapesTouch(circle(0, 0, 10), circle(15, 0, 10))).toBe(true);
    expect(shapesTouch(circle(0, 0, 10), circle(21, 0, 10))).toBe(false);
  });

  it('касание - не наезд, на 0.1 ближе - наезд: сверяется геометрия без обводок', () => {
    expect(shapesTouch(circle(0, 0, 10), circle(20, 0, 10))).toBe(false);
    expect(shapesTouch(circle(0, 0, 10), circle(19.9, 0, 10))).toBe(true);
    expect(shapesTouch(circle(0, 0, 10), box(10, -3, 40, 6))).toBe(false);
    expect(shapesTouch(circle(0, 0, 10), box(9.9, -3, 40, 6))).toBe(true);
  });

  it('кружки по диагонали: рамки пересекаются, сами кружки - нет', () => {
    // Центры на 16 по обеим осям: квадраты 20x20 пересекаются, расстояние центров ~22.6 > 20.
    expect(shapesTouch(circle(0, 0, 10), circle(16, 16, 10))).toBe(false);
    expect(shapesTouch(circle(0, 0, 10), circle(12, 12, 10))).toBe(true);
  });

  it('имя на кружке - наезд в любом порядке пары, имя у угла рамки кружка - нет', () => {
    const name = box(5, -3, 40, 6);
    expect(shapesTouch(circle(0, 0, 10), name)).toBe(true);
    expect(shapesTouch(name, circle(0, 0, 10))).toBe(true);
    // Рамка имени входит в квадрат кружка у угла, но до самого кружка не доходит.
    const corner = box(8, 8, 30, 6);
    expect(shapesTouch(circle(0, 0, 10), corner)).toBe(false);
    expect(shapesTouch(corner, circle(0, 0, 10))).toBe(false);
  });

  it('имена наезжают по рамкам', () => {
    expect(shapesTouch(box(0, 0, 40, 10), box(30, 5, 40, 10))).toBe(true);
    expect(shapesTouch(box(0, 0, 40, 10), box(40, 0, 40, 10))).toBe(false);
  });

  it('счёт пар: каждая наезжающая пара один раз', () => {
    expect(countOverlaps([circle(0, 0, 10), circle(15, 0, 10), circle(100, 0, 10)])).toBe(1);
    expect(countOverlaps([circle(0, 0, 10), circle(5, 0, 10), circle(10, 0, 10)])).toBe(3);
    expect(countOverlaps([])).toBe(0);
  });
});
