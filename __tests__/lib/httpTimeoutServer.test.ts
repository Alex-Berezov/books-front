// @vitest-environment node
/**
 * `T217`, серверная сторона (решение арбитра `T217`): без явного `timeoutMs`
 * в `fetch` не уходит никакого `signal` - он выключил бы склейку одинаковых GET
 * при рендере серверных компонентов (`next/dist/server/lib/dedupe-fetch.js`).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { httpDelete, httpGet, httpPatch, httpPost, httpPut } from '@/lib/http';
import { API_ERROR_TYPE } from '@/lib/http.constants';
import { ApiError } from '@/types/api';
import { hangingFetch } from '../helpers/hangingFetch';

const okResponse = () =>
  new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

const rateLimited = () =>
  new Response(JSON.stringify({ message: 'too many requests' }), {
    status: 429,
    headers: { 'content-type': 'application/json', 'Retry-After': '10' },
  });

describe('lib/http - таймаут на сервере (T217)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('без timeoutMs ни один метод не уходит с signal', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => okResponse());

    await httpGet('/x');
    await httpPost('/x', { a: 1 });
    await httpPatch('/x', { a: 1 });
    await httpPut('/x', { a: 1 });
    await httpDelete('/x');

    expect(fetchSpy).toHaveBeenCalledTimes(5);
    for (const [, init] of fetchSpy.mock.calls) {
      expect(init?.signal).toBeUndefined();
    }
  });

  it('свой signal вызывающего уходит как есть, без обёртки', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => okResponse());
    const controller = new AbortController();

    await httpGet('/x', { signal: controller.signal });

    expect(fetchSpy.mock.calls[0][1]?.signal).toBe(controller.signal);
  });

  it.each([
    ['GET', () => httpGet('/x', { timeoutMs: 1_000 })],
    ['POST', () => httpPost('/x', { a: 1 }, { timeoutMs: 1_000 })],
    ['PATCH', () => httpPatch('/x', { a: 1 }, { timeoutMs: 1_000 })],
    ['PUT', () => httpPut('/x', { a: 1 }, { timeoutMs: 1_000 })],
    ['DELETE', () => httpDelete('/x', { timeoutMs: 1_000 })],
  ])('%s: явный timeoutMs включает таймаут и на сервере', async (_method, call) => {
    vi.useFakeTimers();
    hangingFetch();
    const caught = call().catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(1_000);

    const error = await caught;
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).error).toBe(API_ERROR_TYPE.REQUEST_TIMEOUT);
  });

  it('при сборке явный timeoutMs действует и на повтор после 429, пауза в него не входит', async () => {
    vi.stubEnv('NEXT_PHASE', 'phase-production-build');
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.useFakeTimers();
    let calls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      calls += 1;
      if (calls === 1) return Promise.resolve(rateLimited());
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
      });
    });
    let error: unknown;
    let done = false;
    httpGet('/x', { timeoutMs: 5_000 }).catch((caught: unknown) => {
      error = caught;
      done = true;
    });

    // Пауза перед повтором 10 с, потолок 5 с: второй запрос обязан уйти и пауза в потолок не входит.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toBe(2);
    expect(done).toBe(false);

    // Потолок отсчитывается от старта повтора, а не от старта вызова.
    await vi.advanceTimersByTimeAsync(4_999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).error).toBe(API_ERROR_TYPE.REQUEST_TIMEOUT);
  });
});
