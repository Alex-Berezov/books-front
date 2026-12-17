// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Сторож усиления конвейера фронта (`LEGACY-458`).
 *
 * Репозиторий публичный, а ключ деплоя даёт root на боевой машине (`LEGACY-464`), поэтому:
 * actions закреплены полным SHA (тег можно переставить), права токена по умолчанию -
 * только чтение, токен GHCR не лежит в тексте команды (виден в `ps` и в отладочном выводе),
 * ключ хоста берётся из `DEPLOY_KNOWN_HOSTS`, когда переменная заведена.
 *
 * ⚠️ Разбор текстовый: `yaml` прямой зависимостью не объявлен (п.4 `CLAUDE.md`). Комментарии
 * срезаются: шапки файлов цитируют проверяемые литералы.
 */
const WORKFLOWS_DIR = resolve(__dirname, '..', '.github', 'workflows');
const FILES = readdirSync(WORKFLOWS_DIR).filter((name) => name.endsWith('.yml'));

const read = (file: string): string => readFileSync(resolve(WORKFLOWS_DIR, file), 'utf8');
const code = (file: string): string =>
  read(file)
    .split(/\r?\n/)
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');

// `T223`: `runs-on` во всех формах записи. Однострочная `runs-on: x` - только часть: блочная
// (`runs-on:` и список или `group`/`labels` ниже), потоковая (`[a, b]`) и `${{ matrix.os }}`
// старой регуляркой не читались, и образ мог уйти с закреплённого незаметно.
// ⚠️ Копия в `books/src/devops/deploy-trigger.spec.ts` (общих файлов между репозиториями
// нет, п.4 `CLAUDE.md`): меняешь разбор - меняй обе.
const runsOnValues = (text: string): string[] => {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  const clean = (v: string): string =>
    v
      .replace(/(^|\s)#.*$/, '')
      .trim()
      .replace(/^-\s*/, '')
      .replace(/^(?:labels|group):\s*/, '')
      .replace(/^(['"])(.*)\1$/, '$2');
  lines.forEach((line, i) => {
    const m = /^(\s*)['"]?runs-on['"]?\s*:\s*(.*)$/.exec(line);
    if (!m) return;
    const rest = clean(m[2]);
    if (rest) {
      out.push(rest);
      return;
    }
    const indent = m[1].length;
    const before = out.length;
    for (let j = i + 1; j < lines.length; j++) {
      if (!lines[j].trim()) continue;
      const at = lines[j].length - lines[j].trimStart().length;
      // YAML допускает элемент списка `- x` на отступе самого ключа.
      if (at < indent || (at === indent && !/^\s*- /.test(lines[j]))) break;
      const v = clean(lines[j]);
      if (v) out.push(v);
    }
    if (out.length === before) out.push('<empty block>');
  });
  return out;
};
/** Значения `runs-on`, отличные от закреплённого образа; пусто - всё на образе. */
const foreignImages = (text: string, image: string): string[] =>
  runsOnValues(text).filter((v) => v !== image);

describe('конвейер фронта: усиление (LEGACY-458)', () => {
  it('воркфлоу найдены', () => {
    expect(FILES).toEqual(expect.arrayContaining(['ci.yml', 'deploy.yml', 'seo-audit.yml']));
  });

  it.each(FILES)('%s: каждый action закреплён полным SHA с версией в комментарии', (file) => {
    const uses = read(file)
      .split(/\r?\n/)
      .filter((line) => /^\s*(-\s+)?uses:\s/.test(line));
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) {
      expect(line).toMatch(/uses:\s+[\w.-]+\/[\w./-]+@[0-9a-f]{40}\s+#\s+v\d/);
    }
  });

  // Один action - один SHA во всех файлах: иначе `ci_gate` пропустит выкат по прогону,
  // собранному другой версией action. Та же проверка - в `books` (`deploy-trigger.spec.ts`).
  it('один и тот же action закреплён одним SHA во всех воркфлоу', () => {
    const pins = new Map<string, Set<string>>();
    for (const file of FILES) {
      for (const m of read(file).matchAll(/uses:\s+([\w.-]+\/[\w./-]+)@([0-9a-f]{40})/g)) {
        pins.set(m[1], (pins.get(m[1]) ?? new Set<string>()).add(m[2]));
      }
    }
    expect(pins.size).toBeGreaterThan(0);
    for (const [action, shas] of pins) expect([action, shas.size]).toEqual([action, 1]);
  });

  it.each(FILES)('%s: права по умолчанию - только чтение', (file) => {
    const top = code(file).match(/^permissions:\n((?: {2}\S.*\n)+)/m);
    expect(top).not.toBeNull();
    expect(top?.[1].trim()).toBe('contents: read');
  });

  // Запись одна на все воркфлоу - `packages: write` у публикации образа. Новое право
  // на запись или `write-all` в любом job любого файла краснеет здесь.
  it.each(FILES)('%s: права на запись только у публикации образа', (file) => {
    const text = code(file);
    expect(/write-all|read-all/.test(text)).toBe(false);
    const writes = text
      .split('\n')
      .filter((line) => /^\s+[a-z-]+:\s*write\s*$/.test(line))
      .map((line) => line.trim());
    expect(writes).toEqual(file === 'deploy.yml' ? ['packages: write'] : []);
  });

  it('запись пакетов у build, чтение - у deploy, без id-token и attestations', () => {
    const deploy = code('deploy.yml');
    expect(deploy).toMatch(
      /\n {2}build:\n(?: {4}.*\n)*? {4}permissions:\n {6}contents: read\n {6}packages: write\n/
    );
    expect(deploy).toMatch(
      /environment: production\n\s+permissions:\n\s+contents: read\n\s+packages: read/
    );
    expect(deploy).not.toMatch(/id-token:|attestations:/);
  });

  // Токен в тексте команды ssh попадает в аргументы процесса (`ps`) и в отладочный вывод.
  // Значение подставляется в команду только формой `${GHCR_TOKEN}` внутри строки ssh,
  // поэтому такая форма запрещена во всём файле, а `$GHCR_TOKEN` встречается ровно раз -
  // в `printf` перед `| ssh`.
  it('токен GHCR идёт в stdin ssh, а не в текст команды', () => {
    const deploy = code('deploy.yml');
    expect(deploy).not.toContain('${GHCR_TOKEN}');
    expect(deploy.match(/\$GHCR_TOKEN\b/g)).toHaveLength(1);
    expect(deploy).toContain('printf \'%s\' "$GHCR_TOKEN" | ssh');
    expect(deploy.match(/docker login/g)).toHaveLength(1);
    expect(deploy).toContain("docker login ghcr.io -u '${GHCR_USER}' --password-stdin");
  });

  // LEGACY-476 (решение арбитра T137): `ubuntu-latest` сменил образ на 26.04, где Playwright
  // не ставит chromium, и уронил CI. Все job всех workflow фронта - на одном явном образе.
  it('все job идут на одном явном образе ubuntu-24.04', () => {
    expect(FILES.flatMap((file) => runsOnValues(code(file))).length).toBeGreaterThan(0);
    expect(
      FILES.flatMap((file) => foreignImages(code(file), 'ubuntu-24.04').map((v) => `${file}: ${v}`))
    ).toEqual([]);
  });

  // T223: блочная, потоковая и matrix-формы runs-on старая регулярка не читала.
  it.each([
    ['блочный список', 'runs-on:\n      - ubuntu-latest\n', ['ubuntu-latest']],
    [
      'group и labels',
      'runs-on:\n      group: big\n      labels: ubuntu-latest\n',
      ['big', 'ubuntu-latest'],
    ],
    ['потоковый список', 'runs-on: [ubuntu-24.04, self-hosted]\n', ['[ubuntu-24.04, self-hosted]']],
    ['matrix', 'runs-on: ${{ matrix.os }}\n', ['${{ matrix.os }}']],
    ['ключ в кавычках', '"runs-on": ubuntu-latest\n', ['ubuntu-latest']],
    ['пробел перед двоеточием', 'runs-on : ubuntu-latest\n', ['ubuntu-latest']],
    ['пустой блок', 'runs-on:\n  b:\n', ['<empty block>']],
  ])('сторож видит чужой образ: %s', (_name, tail, foreign) => {
    expect(foreignImages(`jobs:\n  a:\n    ${tail}`, 'ubuntu-24.04')).toEqual(foreign);
  });

  it.each([
    ['строка с комментарием', 'runs-on: ubuntu-24.04 # образ\n'],
    ['в кавычках', "runs-on: 'ubuntu-24.04'\n"],
    ['блочный список', 'runs-on:\n      - ubuntu-24.04\n'],
    ['список на отступе ключа', 'runs-on:\n    - ubuntu-24.04\n'],
  ])('закреплённый образ проходит: %s', (_name, tail) => {
    expect(runsOnValues(`jobs:\n  a:\n    ${tail}`)).toEqual(['ubuntu-24.04']);
  });

  // T223 (LEGACY-458): actions закреплены по SHA, без обновлятеля закреплённые версии стареют.
  it('.github/dependabot.yml ведёт экосистему github-actions', () => {
    const text = readFileSync(resolve(WORKFLOWS_DIR, '..', 'dependabot.yml'), 'utf8').replace(
      /\r\n/g,
      '\n'
    );
    expect(text).toMatch(/^version: 2$/m);
    expect(text).toMatch(/^\s+- package-ecosystem: github-actions$/m);
    expect(text).toMatch(/^\s+directory: \/$/m);
    expect(text).toMatch(/^\s+interval: (daily|weekly)$/m);
  });

  // LEGACY-474 (решение арбитра T137): `docker compose pull` на сервере минутами молчит, а сеть
  // раннера рвёт простаивающий TCP примерно через 4 мин (так рвался выкат бэкенда). Каждый
  // вызов `ssh` во всех workflow держит канал keep-alive с интервалом не больше 60 с.
  it('каждый вызов ssh держит канал keep-alive', () => {
    const calls = FILES.flatMap((file) =>
      code(file)
        .split('\n')
        .filter((line) => /(^|[\s(|:$])ssh\s/.test(line))
        .map((line) => `${file}: ${line.trim()}`)
    );
    expect(calls.length).toBeGreaterThanOrEqual(1);
    for (const call of calls) {
      const interval = Number(/-o ServerAliveInterval=(\d+)/.exec(call)?.[1] ?? NaN);
      expect([call, interval > 0 && interval <= 60]).toEqual([call, true]);
      expect([call, /-o ServerAliveCountMax=\d+/.test(call)]).toEqual([call, true]);
    }
  });

  it('ключ хоста берётся из DEPLOY_KNOWN_HOSTS, ssh-keyscan - только запасной путь', () => {
    const deploy = code('deploy.yml');
    expect(deploy).toContain('KNOWN_HOSTS: ${{ vars.DEPLOY_KNOWN_HOSTS }}');
    expect(deploy.match(/ssh-keyscan -H/g)).toHaveLength(1);
    expect(deploy).not.toContain('StrictHostKeyChecking=no');
  });

  // Шаг исполняется bash на обоих входах: проверка по тексту пропускала бы неверную ветку
  // (`L-017`). `ssh-keyscan` подменяется функцией - сеть тесту не нужна.
  describe('шаг known_hosts на живом прогоне', () => {
    const script = (): string => {
      const lines = read('deploy.yml').split(/\r?\n/);
      const at = lines.findIndex((line) => line === '      - name: Add host to known_hosts');
      expect(at).toBeGreaterThan(-1);
      const run = lines.findIndex((line, i) => i > at && /^ {8}run: \|\s*$/.test(line));
      const body: string[] = [];
      for (const line of lines.slice(run + 1)) {
        if (line.trim() !== '' && !/^ {10}/.test(line)) break;
        body.push(line.slice(10));
      }
      return body.join('\n').split('${{ secrets.SSH_HOST }}').join('server.example');
    };

    const run = (knownHosts: string): { code: number | null; out: string; known: string } => {
      const home = mkdtempSync(join(tmpdir(), 'known-hosts-'));
      try {
        const shim = `ssh-keyscan() { echo "scanned $*"; }\n`;
        const res = spawnSync('bash', ['-e', '-c', shim + script()], {
          encoding: 'utf8',
          env: { ...process.env, HOME: home.replace(/\\/g, '/'), KNOWN_HOSTS: knownHosts },
        });
        return {
          code: res.status,
          out: `${res.stdout}${res.stderr}`,
          known: readFileSync(join(home, '.ssh', 'known_hosts'), 'utf8'),
        };
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    };

    it('переменная задана - пишется она, без `\\r`, ssh-keyscan не зовётся', () => {
      const res = run('host ssh-ed25519 AAAA\r\nhost2 ssh-ed25519 BBBB\r');
      expect(res.code).toBe(0);
      expect(res.known).toBe('host ssh-ed25519 AAAA\nhost2 ssh-ed25519 BBBB\n');
      expect(res.out).not.toContain('::warning::');
    });

    it('переменной нет - прежний ssh-keyscan и предупреждение', () => {
      const res = run('');
      expect(res.code).toBe(0);
      expect(res.known).toBe('scanned -H server.example\n');
      expect(res.out).toContain('::warning::DEPLOY_KNOWN_HOSTS is not set');
    });
  });
});
