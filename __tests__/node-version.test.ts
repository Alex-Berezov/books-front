// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Одна версия Node на всех путях фронта: образ (`Dockerfile`, `ARG NODE_VERSION`) и все workflow
 * (`ci.yml`, `deploy.yml`, `seo-audit.yml` и любой новый). Версия, поднятая только в одном месте,
 * отправляет на прод образ, проверенный другой версией (`LEGACY-078`, `LEGACY-207`).
 * Разбор текстовый, комментарии срезаются: шапки цитируют версии.
 * Подъём Node правит все места сразу, включая закреплённый здесь образ `24-alpine`.
 */
const ROOT = resolve(__dirname, '..');
const WORKFLOWS_DIR = resolve(ROOT, '.github', 'workflows');
const code = (path: string): string =>
  readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');

const workflows = readdirSync(WORKFLOWS_DIR).filter((name) => /\.ya?ml$/.test(name));
const workflowCode = (name: string): string => code(resolve(WORKFLOWS_DIR, name));
/** Значения `node-version`/`node-version-file` целиком, до конца строки. */
const setupValues = (name: string): string[] =>
  [...workflowCode(name).matchAll(/node-version(-file)?:[ \t]*(.*)$/gm)].map((m) =>
    m[1] ? `file:${m[2]}` : m[2].trim()
  );
/** Мажор числом; файл версии, выражение (`${{ matrix.node }}`) и алиас (`lts/*`) - не число. */
const majorOf = (value: string): string =>
  /^['"]?(\d+)(?:\.\d+)*['"]?$/.exec(value)?.[1] ?? `not a number: ${value}`;

describe('one Node version across the frontend pipeline', () => {
  const dockerfile = code(resolve(ROOT, 'Dockerfile'));
  const args = [...dockerfile.matchAll(/^ARG NODE_VERSION=(\S+)/gm)].map((m) => m[1]);
  // Каждая стадия, каким бы `FROM` она ни была записана (`--platform=`, реестр, без `AS`).
  const stages = [...dockerfile.matchAll(/^FROM\s+(?:--\S+\s+)*(\S+)/gm)].map((m) => m[1]);

  it('ci, deploy and seo-audit set Node up, every workflow with a plain number', () => {
    for (const name of ['ci.yml', 'deploy.yml', 'seo-audit.yml']) {
      expect(setupValues(name).length, `${name}: setup-node без версии`).toBeGreaterThan(0);
    }
    for (const name of workflows) {
      for (const value of setupValues(name)) expect(majorOf(value), name).toMatch(/^\d+$/);
    }
  });

  it('no build overrides the image version with a build argument', () => {
    for (const name of workflows) expect(workflowCode(name), name).not.toMatch(/NODE_VERSION/);
  });

  it('the Dockerfile builds every stage from one ARG and the workflows use the same major', () => {
    // Образ целиком, а не только мажор: смена дистрибутива (`-slim`) - тоже смена окружения.
    expect(args).toEqual(['24-alpine']);
    expect(stages).toEqual([
      'node:${NODE_VERSION}',
      'node:${NODE_VERSION}',
      'node:${NODE_VERSION}',
    ]);
    const all = new Set([
      /^(\d+)/.exec(args[0] ?? '')?.[1],
      ...workflows.flatMap((name) => setupValues(name).map(majorOf)),
    ]);
    expect([...all]).toEqual(['24']);
  });
});
