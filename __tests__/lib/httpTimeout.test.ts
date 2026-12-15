/**
 * `T217`: повисший ответ API не держит запрос открытым весь визит. В браузере
 * у каждого `http*` потолок по умолчанию (`HTTP_REQUEST_TIMEOUT_MS`), по истечении -
 * `ApiError` с кодом `RequestTimeout`; отмена вызывающим остаётся отменой. У тела
 * с `FormData` умолчания нет (решение арбитра `T217`, круг 3).
 * Серверная сторона - `httpTimeoutServer.test.ts` (окружение `node`).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { BACKEND_PROXY_UPSTREAM_TIMEOUT_MS } from '@/lib/backend-proxy.constants';
import { CODE_MESSAGES } from '@/lib/errors';
import { httpDelete, httpGet, httpPatch, httpPost, httpPut } from '@/lib/http';
import { API_ERROR_TYPE, HTTP_REQUEST_TIMEOUT_MS } from '@/lib/http.constants';
import { ApiError } from '@/types/api';
import { hangingBodyFetch, hangingFetch } from '../helpers/hangingFetch';

/** Исход промиса, не дожидаясь его: `pending`, пока он не решён. */
const settle = <T>(promise: Promise<T>) => {
  const state: { status: 'pending' | 'fulfilled' | 'rejected'; error?: unknown } = {
    status: 'pending',
  };
  promise.then(
    () => {
      state.status = 'fulfilled';
    },
    (error: unknown) => {
      state.status = 'rejected';
      state.error = error;
    }
  );
  return state;
};

const expectTimeoutError = (error: unknown) => {
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).statusCode).toBe(0);
  expect((error as ApiError).error).toBe(API_ERROR_TYPE.REQUEST_TIMEOUT);
  expect((error as ApiError).message).toBe(CODE_MESSAGES[API_ERROR_TYPE.REQUEST_TIMEOUT]);
};

const formBody = () => {
  const form = new FormData();
  form.append('file', new Blob(['x']), 'a.mp3');
  return form;
};

const METHODS = [
  ['GET', (options?: { signal?: AbortSignal; timeoutMs?: number }) => httpGet('/x', options)],
  [
    'POST',
    (options?: { signal?: AbortSignal; timeoutMs?: number }) => httpPost('/x', { a: 1 }, options),
  ],
  [
    'PATCH',
    (options?: { signal?: AbortSignal; timeoutMs?: number }) => httpPatch('/x', { a: 1 }, options),
  ],
  [
    'PUT',
    (options?: { signal?: AbortSignal; timeoutMs?: number }) => httpPut('/x', { a: 1 }, options),
  ],
  ['DELETE', (options?: { signal?: AbortSignal; timeoutMs?: number }) => httpDelete('/x', options)],
] as const;

const FORM_METHODS = [
  ['POST', (timeoutMs?: number) => httpPost('/upload', formBody(), { timeoutMs })],
  ['PATCH', (timeoutMs?: number) => httpPatch('/upload', formBody(), { timeoutMs })],
  ['PUT', (timeoutMs?: number) => httpPut('/upload', formBody(), { timeoutMs })],
] as const;

describe('lib/http - таймаут запроса в браузере (T217)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('потолок выше таймаута прокси: медленный ответ получает 504 прокси, а не обрыв клиента', () => {
    // Ниже прокси запись выполнялась бы на сервере и повторялась дублем, а GET 30-90 с
    // падал бы всегда и повторялся react-query (решения арбитра T217, круги 2 и 3).
    expect(HTTP_REQUEST_TIMEOUT_MS).toBeGreaterThan(BACKEND_PROXY_UPSTREAM_TIMEOUT_MS);
  });

  it.each(METHODS)('%s обрывается ровно по потолку', async (_method, call) => {
    vi.useFakeTimers();
    hangingFetch();
    const state = settle(call());

    await vi.advanceTimersByTimeAsync(HTTP_REQUEST_TIMEOUT_MS - 1);
    expect(state.status).toBe('pending');

    await vi.advanceTimersByTimeAsync(1);
    expect(state.status).toBe('rejected');
    expectTimeoutError(state.error);
  });

  it('ответ, отдавший заголовки и повисший на теле, обрывается тем же потолком', async () => {
    vi.useFakeTimers();
    hangingBodyFetch();
    const state = settle(httpGet('/me/progress/v1'));

    await vi.advanceTimersByTimeAsync(HTTP_REQUEST_TIMEOUT_MS - 1);
    expect(state.status).toBe('pending');

    await vi.advanceTimersByTimeAsync(1);
    expectTimeoutError(state.error);
  });

  it.each(FORM_METHODS)(
    '%s с FormData без явного timeoutMs не обрывается: передача файла идёт сколько идёт канал',
    async (_method, call) => {
      vi.useFakeTimers();
      const fetchSpy = hangingFetch();
      const state = settle(call());

      await vi.advanceTimersByTimeAsync(HTTP_REQUEST_TIMEOUT_MS * 10);

      expect(state.status).toBe('pending');
      expect(fetchSpy.mock.calls[0][1]?.signal).toBeUndefined();
      expect(vi.getTimerCount()).toBe(0);
    }
  );

  it.each(FORM_METHODS)(
    '%s с FormData и явным timeoutMs обрывается по нему',
    async (_method, call) => {
      vi.useFakeTimers();
      hangingFetch();
      const state = settle(call(700));

      await vi.advanceTimersByTimeAsync(700);
      expectTimeoutError(state.error);
    }
  );

  it.each(METHODS)('%s: явный timeoutMs заменяет умолчание', async (_method, call) => {
    vi.useFakeTimers();
    hangingFetch();
    const state = settle(call({ timeoutMs: 500 }));

    await vi.advanceTimersByTimeAsync(499);
    expect(state.status).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expectTimeoutError(state.error);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 31])(
    'timeoutMs = %s отвергается сразу, а не обрывает запрос до ответа',
    async (timeoutMs) => {
      const fetchSpy = hangingFetch();

      await expect(httpGet('/x', { timeoutMs })).rejects.toBeInstanceOf(RangeError);
      expect(fetchSpy).not.toHaveBeenCalled();
    }
  );

  it.each(METHODS)(
    '%s: отмена вызывающим уходит наружу его причиной, а не таймаутом',
    async (_method, call) => {
      vi.useFakeTimers();
      hangingFetch();
      const controller = new AbortController();
      const reason = new DOMException('cancelled by caller', 'AbortError');
      const state = settle(call({ signal: controller.signal }));

      controller.abort(reason);
      await vi.advanceTimersByTimeAsync(0);

      expect(state.error).toBe(reason);
      // Таймер снят вместе с запросом: через потолок ничего не стреляет повторно.
      expect(vi.getTimerCount()).toBe(0);
    }
  );

  it('отмена вызывающим, пришедшая вместе с потолком, остаётся отменой', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const reason = new DOMException('cancelled by caller', 'AbortError');
    // Вызывающий отменяет запрос в тот же миг, когда сработал потолок: до того,
    // как отказ `fetch` дошёл до разбора.
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => {
              controller.abort(reason);
              reject(init.signal?.reason);
            },
            { once: true }
          );
        })
    );
    const state = settle(httpGet('/x', { signal: controller.signal, timeoutMs: 1_000 }));

    await vi.advanceTimersByTimeAsync(1_000);

    expect(state.status).toBe('rejected');
    expect(state.error).toBe(reason);
  });

  it('уже отменённый сигнал вызывающего отменяет запрос сразу', async () => {
    hangingFetch();
    const controller = new AbortController();
    const reason = new DOMException('already gone', 'AbortError');
    controller.abort(reason);

    await expect(httpGet('/x', { signal: controller.signal })).rejects.toBe(reason);
  });

  it('удачный ответ снимает таймер', async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    await expect(httpGet<{ ok: boolean }>('/x')).resolves.toEqual({ ok: true });
    expect(vi.getTimerCount()).toBe(0);
  });
});
