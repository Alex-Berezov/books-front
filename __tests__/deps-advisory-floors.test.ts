// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Нижние границы версий, снявшие советы аудита (T229). `yarn audit:deps` падает только на high/critical,
 * поэтому возврат moderate-уязвимой версии в `yarn.lock` (откат lock, ручной downgrade, новый потребитель
 * со старым диапазоном) прошёл бы зелёным. Тест читает каждую разрешённую версию пакета в lock и сверяет
 * с границей своей major-линии. Версия линии без объявленной границы - тоже красная, своим сообщением:
 * старая линия под тем же советом не проходит молча, а новой (next 16) границу объявляют после yarn audit.
 */

const ROOT = resolve(__dirname, '..');

type Floor = { name: string; floors: Record<number, string>; advisories: string[] };

const FLOORS: Floor[] = [
  {
    name: 'next',
    floors: { 15: '15.5.29' },
    advisories: ['GHSA-7qx7-33qx-rqx2', 'GHSA-f3mh-rxg3-f5g2', 'GHSA-pc58-hwjq-p385'],
  },
  {
    name: 'sanitize-html',
    floors: { 2: '2.18.0' },
    advisories: ['GHSA-x3q4-9hxx-gx8m', 'GHSA-374f-7chj-9948', 'GHSA-cv27-6wvh-8x7j'],
  },
  // Совет один на обе линии: `>=6.0.0 <6.3.2` и `>=7.0.0 <7.8.6` (yarn audit --json, 18.12.2026).
  { name: 'semver', floors: { 6: '6.3.2', 7: '7.8.6' }, advisories: ['GHSA-rfgr-cjwv-66j6'] },
];

/**
 * Имя пакета из записи заголовка: `имя@диапазон` или псевдоним `другое@npm:имя@диапазон`. Диапазон
 * отрезается по первой `@` после имени (у scoped-пакета первая `@` - часть имени): в диапазоне
 * `git+ssh://git@host/...` своя `@`.
 */
const entryName = (entry: string): string => {
  const unquoted = entry.replace(/^"|"$/g, '');
  const alias = unquoted.indexOf('@npm:', 1);
  const spec = alias === -1 ? unquoted : unquoted.slice(alias + '@npm:'.length);
  const at = spec.indexOf('@', 1);
  return at === -1 ? spec : spec.slice(0, at);
};

/** Разрешённые версии пакета из yarn.lock v1: заголовок блока перечисляет `имя@диапазон`, ниже `version "x"`. */
const lockedVersions = (lock: string, name: string): string[] => {
  const out: string[] = [];
  for (const block of lock.split(/\r?\n(?=\S)/)) {
    const head = block.split(/\r?\n/, 1)[0].replace(/:$/, '');
    const version = /\n {2}version "([^"]+)"/.exec(block)?.[1];
    if (version && head.split(', ').map(entryName).includes(name)) out.push(version);
  }
  return out;
};

type Parsed = { core: number[]; pre: boolean };

/** Неразобранная версия - отказ, а не «не ниже границы»: иначе непонятный формат проходил бы зелёным. */
const parse = (v: string): Parsed => {
  const m = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$/.exec(v);
  if (!m) throw new Error(`версия ${v} не разобрана`);
  return { core: [m[1], m[2], m[3]].map(Number), pre: Boolean(m[4]) };
};

/**
 * Ниже границы; предрелиз той же тройки (`15.5.29-canary.3`) ниже самого релиза. Граница-предрелиз
 * не поддерживается: порядок beta-меток здесь не сравнивается, и такая граница молча не сработала бы.
 */
const below = (version: string, min: string): boolean => {
  const [a, b] = [parse(version), parse(min)];
  if (b.pre) throw new Error(`граница ${min} - предрелиз, сравнение меток не поддерживается`);
  for (let i = 0; i < 3; i++) if (a.core[i] !== b.core[i]) return a.core[i] < b.core[i];
  return a.pre;
};

/** Версии объявленных линий ниже границы своей линии - под советом. */
const staleVersions = (versions: string[], floors: Record<number, string>): string[] =>
  versions.filter((v) => {
    const min = floors[parse(v).core[0]];
    return min !== undefined && below(v, min);
  });

/** Версии линий без объявленной границы (ниже, между, выше объявленных) - решение арбитра T229 №4. */
const undeclaredVersions = (versions: string[], floors: Record<number, string>): string[] =>
  versions.filter((v) => floors[parse(v).core[0]] === undefined);

/** Объявленные линии, которых в lock нет: граница устарела и должна уйти вместе с линией (потребитель обновился - снять запись из FLOORS, а не оставлять про запас). */
const missingLines = (versions: string[], floors: Record<number, string>): number[] => {
  const present = new Set(versions.map((v) => parse(v).core[0]));
  return Object.keys(floors)
    .map(Number)
    .filter((major) => !present.has(major));
};

describe('yarn.lock держит границы версий, снявшие советы аудита (T229)', () => {
  const lock = readFileSync(join(ROOT, 'yarn.lock'), 'utf8');

  it.each(FLOORS)('$name не ниже своих границ', ({ name, floors, advisories }) => {
    const versions = lockedVersions(lock, name);
    expect(
      versions.length,
      `${name} не найден в yarn.lock: проверь сначала разбор формата lock, потом границу`
    ).toBeGreaterThan(0);
    expect(staleVersions(versions, floors), `${name}: ${advisories.join(', ')}`).toEqual([]);
    expect(
      undeclaredVersions(versions, floors),
      `${name}: линия без границы - объяви её в FLOORS после проверки yarn audit`
    ).toEqual([]);
  });

  // Отдельно от границ: пропавшая линия (потребитель обновился) не прячет за собой старую версию.
  it.each(FLOORS)('$name: объявленные линии есть в yarn.lock', ({ name, floors }) => {
    expect(
      missingLines(lockedVersions(lock, name), floors),
      `${name}: снять границу пропавшей линии`
    ).toEqual([]);
  });

  it('разбор заголовков lock: похожие имена, несколько диапазонов, псевдоним, git-диапазон', () => {
    const sample = [
      '"@scope/next@^1.0.0":',
      '  version "1.0.0"',
      '',
      'next@15.5.28:',
      '  version "15.5.28"',
      '',
      'next-auth@5.0.0-beta.32:',
      '  version "5.0.0-beta.32"',
      '',
      '"old-next@npm:next@15.5.20":',
      '  version "15.5.20"',
      '',
      'semver@^7.5.3, semver@^7.6.0:',
      '  version "7.7.3"',
      '',
      '"sanitize-html@git+ssh://git@github.com/apostrophecms/sanitize-html.git#2.17.0":',
      '  version "2.17.0"',
      '',
    ].join('\n');
    expect(lockedVersions(sample, 'next')).toEqual(['15.5.28', '15.5.20']);
    expect(lockedVersions(sample, '@scope/next')).toEqual(['1.0.0']);
    expect(lockedVersions(sample, 'semver')).toEqual(['7.7.3']);
    expect(lockedVersions(sample, 'sanitize-html')).toEqual(['2.17.0']);
  });

  it('сравнение версий: предрелиз ниже релиза, неразобранное и граница-предрелиз - отказ', () => {
    expect(below('15.5.28', '15.5.29')).toBe(true);
    expect(below('15.5.31', '15.5.29')).toBe(false);
    expect(below('15.10.0', '15.5.29')).toBe(false);
    expect(below('15.5.29-canary.3', '15.5.29')).toBe(true);
    expect(below('15.5.30-canary.1', '15.5.29')).toBe(false);
    expect(() => below('7.8', '7.8.6')).toThrow('не разобрана');
    expect(() => below('5.0.0-beta.32', '5.0.0-beta.33')).toThrow('предрелиз');
  });

  it('связка lock -> линии -> границы: красная на старой версии и линии без границы, зелёная на чистом', () => {
    const lockOf = (rows: Array<[string, string]>): string =>
      rows.map(([head, version]) => `${head}:\n  version "${version}"\n`).join('\n');

    const dirty = lockOf([
      ['sanitize-html@^2.19.0', '2.19.0'],
      ['sanitize-html@^1.27.0', '1.27.5'],
      ['semver@^6.3.1', '6.3.1'],
      ['semver@^7.8.5', '7.8.6'],
      ['semver@^8.0.0', '8.0.0'],
    ]);
    const sanitizeDirty = lockedVersions(dirty, 'sanitize-html');
    expect(staleVersions(sanitizeDirty, { 2: '2.18.0' })).toEqual([]);
    expect(undeclaredVersions(sanitizeDirty, { 2: '2.18.0' })).toEqual(['1.27.5']);
    const semverDirty = lockedVersions(dirty, 'semver');
    expect(staleVersions(semverDirty, { 6: '6.3.2', 7: '7.8.6' })).toEqual(['6.3.1']);
    // Без границы: выше наибольшей (8.0.0), ниже наименьшей (5.7.2), между объявленными (7.1.0).
    expect(undeclaredVersions(semverDirty, { 6: '6.3.2', 7: '7.8.6' })).toEqual(['8.0.0']);
    expect(undeclaredVersions(['5.7.2', '7.8.6'], { 6: '6.3.2', 7: '7.8.6' })).toEqual(['5.7.2']);
    expect(undeclaredVersions(['6.3.2', '7.1.0', '8.0.1'], { 6: '6.3.2', 8: '8.0.1' })).toEqual([
      '7.1.0',
    ]);

    const clean = lockOf([
      ['semver@^6.3.1', '6.3.2'],
      ['semver@^7.8.5', '7.8.6'],
    ]);
    const semverClean = lockedVersions(clean, 'semver');
    expect(staleVersions(semverClean, { 6: '6.3.2', 7: '7.8.6' })).toEqual([]);
    expect(undeclaredVersions(semverClean, { 6: '6.3.2', 7: '7.8.6' })).toEqual([]);
    expect(missingLines(semverClean, { 6: '6.3.2', 7: '7.8.6' })).toEqual([]);
    expect(missingLines(['7.8.6'], { 6: '6.3.2', 7: '7.8.6' })).toEqual([6]);
  });
});
