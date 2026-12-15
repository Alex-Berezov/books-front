/**
 * HTTP client for API communication
 *
 * Features:
 * - Automatic base URL configuration
 * - Authorization support (Bearer token)
 * - Accept-Language header support
 * - Typed error handling
 * - JSON by default
 */

import { describeApiFailure } from '@/lib/errors';
import { ApiError } from '@/types/api';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { HttpRequestOptions } from '@/types/api';
import {
  BACKEND_PROXY_HEADER,
  BACKEND_PROXY_HEADER_VALUE,
  BACKEND_PROXY_PREFIX,
} from './backend-proxy.constants';
import {
  HTTP_METHOD,
  HTTP_HEADER,
  HEADER_VALUE,
  AUTH_PREFIX,
  API_ERROR_TYPE,
  HTTP_STATUS,
  HTTP_REQUEST_TIMEOUT_MS,
  MAX_TIMER_DELAY_MS,
} from './http.constants';

/**
 * Опции транспорта для `lib/http-client` (`LEGACY-465`): флаг `viaBackendProxy` уводит запрос
 * в серверный прокси `/api/backend` своего домена, без `Authorization` — токен добавляет сервер
 * из куки сессии. Его ставит только `resolveAuthRoute` (`lib/http-client/methods.ts`), поэтому
 * флага нет в публичном `HttpRequestOptions`: вызов `http*Auth` из `api/endpoints/` не уйдёт
 * в прокси мимо выбора маршрута и повтора после 401.
 */
export interface ProxiedRequestOptions extends HttpRequestOptions {
  viaBackendProxy?: boolean;
}

/** Адрес серверного прокси для пути API: прокси отрезает свой префикс и шлёт остаток в API. */
export const backendProxyUrl = (endpoint: string): string => `${BACKEND_PROXY_PREFIX}${endpoint}`;

/**
 * Заголовок, без которого прокси отвечает 403: простой межсайтовый запрос его не поставит.
 * Для запросов мимо `http*` — XHR загрузки с прогрессом и скачивание файла.
 */
export const BACKEND_PROXY_REQUEST_HEADERS: Readonly<Record<string, string>> = {
  [BACKEND_PROXY_HEADER]: BACKEND_PROXY_HEADER_VALUE,
};

/**
 * Base API URL from environment variables
 * In production: https://api.bibliaris.com/api
 * In development: http://localhost:5000/api
 */
const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:5000/api';

/**
 * Расхождение часов сервера и клиента, мс (`serverTime - Date.now()`), снятое по
 * заголовку `Date` последнего ответа. `0`, пока ни один ответ ещё не пришёл.
 *
 * Нужно слиянию прогресса чтения без аккаунта (`LEGACY-270`): локальные отметки
 * времени ставит `Date.now()` браузера, серверные — часы базы, и «побеждает более
 * поздняя сторона» ломается на любом устройстве с неточными часами.
 *
 * 🔴 Читается заголовок только потому, что бэкенд отдаёт его наружу явно:
 * `Date` не входит в CORS-safelisted response headers, API кросс-доменный
 * (`api.bibliaris.com` против `bibliaris.com`), и без `Date` в `exposedHeaders`
 * (`books/src/config/cors.config.ts`, `CORS_EXPOSED_HEADERS`) здесь всегда был бы
 * `null`, а поправка — нулевой при зелёных тестах. Парная правка, снимут ту
 * сторону — эта умрёт молча.
 */
const MAX_PLAUSIBLE_CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;

let clockSkewMs = 0;

export const getClockSkewMs = (): number => clockSkewMs;

const recordClockSkew = (response: Response): void => {
  // На сервере эта переменная одна на процесс и общая для всех посетителей:
  // расхождение, снятое чужим запросом, применилось бы к чужому же слиянию.
  // Читателю оно нужно только в браузере — там и снимаем.
  if (typeof window === 'undefined') return;

  const dateHeader = response.headers.get('date');
  if (!dateHeader) return;

  // Ответ из кэша несёт `Date` момента первичного ответа, а не текущего: перед
  // ним стоит Cloudflare, а публичные ручки помечены `public, s-maxage`. Такой
  // заголовок дал бы скачок в минуты прямо в сравнение времён слияния, где цена
  // ошибки — удаление локальной стороны.
  if (response.headers.get('age')) return;

  const serverTime = Date.parse(dateHeader);
  if (!Number.isFinite(serverTime)) return;

  const skew = serverTime - Date.now();
  // Расхождение больше суток — это не сбитые часы, а мусорное значение:
  // подставленный прокси-заголовок, застрявший ответ, часы, сброшенные в эпоху.
  if (Math.abs(skew) > MAX_PLAUSIBLE_CLOCK_SKEW_MS) return;

  clockSkewMs = skew;
};

/**
 * Creates headers for HTTP request
 *
 * @param options - Request options with token and language
 * @param isFormData - Whether the request body is FormData (don't set Content-Type)
 * @returns Ready headers for fetch
 */
const createHeaders = (options?: ProxiedRequestOptions, isFormData = false): HeadersInit => {
  const headers: HeadersInit = {};

  if (!isFormData) {
    headers[HTTP_HEADER.CONTENT_TYPE] = HEADER_VALUE.JSON;
  }

  // Через прокси токен не уходит из браузера вовсе: его добавляет сервер (`LEGACY-465`).
  if (options?.viaBackendProxy) {
    headers[BACKEND_PROXY_HEADER] = BACKEND_PROXY_HEADER_VALUE;
  } else if (options?.accessToken) {
    headers[HTTP_HEADER.AUTHORIZATION] = `${AUTH_PREFIX.BEARER} ${options.accessToken}`;
  }

  // Add Accept-Language header if language is specified
  if (options?.language) {
    headers[HTTP_HEADER.ACCEPT_LANGUAGE] = options.language;
  }

  // Адрес посетителя здесь **не** проставляется, и это осознанно: файл общий для
  // сервера и клиента (его тянет, например, RegisterClient), а получить заголовки
  // входящего запроса можно только на сервере. Попытка сделать это через
  // `next/headers` уронила сборку — запрет времени сборки, `try/catch` его не
  // обходит. Адрес посетителя передаётся там, где фреймворк даёт объект запроса:
  // `lib/auth/config.ts` → `authorize(credentials, request)` (LEGACY-064).
  return headers;
};

/**
 * Тело — загрузка файла (`FormData`): без `Content-Type: application/json`, тип с границей частей
 * ставит браузер. Серверный прокси несёт такое тело в API потоком (`LEGACY-465`, заход 2).
 */
const isFormDataBody = (body: unknown): body is FormData =>
  typeof FormData !== 'undefined' && body instanceof FormData;

/**
 * Адрес запроса: прямо в API или в серверный прокси своего домена (`LEGACY-465`).
 * Путь API в обоих случаях один и тот же — прокси отрезает свой префикс и шлёт остаток в API.
 */
const requestUrl = (endpoint: string, options?: ProxiedRequestOptions): string =>
  options?.viaBackendProxy ? backendProxyUrl(endpoint) : `${API_BASE_URL}${endpoint}`;

/**
 * Заголовки, которые собирает сам слой: вызывающий код их не заменяет.
 * Имена в нижнем регистре — `Headers.forEach` отдаёт их только так.
 */
const PROTECTED_HEADERS: readonly string[] = [
  HTTP_HEADER.AUTHORIZATION.toLowerCase(),
  HTTP_HEADER.ACCEPT_LANGUAGE.toLowerCase(),
];

/**
 * Дополняет собранные слоем заголовки теми, что пришли от вызывающего.
 *
 * ⚠️ Инвариант слоя: собранные заголовки вызывающий код может **дополнять, но не
 * заменять**. Раньше объект для `fetch` выглядел как `{ method, headers, ...options }`,
 * и один только `headers` внутри options стирал собранное целиком — запрос уходил
 * без токена и без языка, возвращал 200 с данными на языке по умолчанию, и
 * разбираться шли в бэкенд, а не во фронтовый клиент (LEGACY-139).
 *
 * `Authorization` и `Accept-Language` задаются **только** полями `accessToken`
 * и `language`: из чужого `headers` они убираются до слияния — и когда слой
 * поставил свои, и когда не поставил ничего. Иначе гарантия была бы
 * односторонней: запрос без `accessToken` увозил бы чужой токен из options,
 * хотя комментарий обещает обратное. Остальное (тот же `Content-Type`)
 * вызывающий волен задать сам.
 *
 * ⚠️ Для запроса через серверный прокси (`viaBackendProxy`, `LEGACY-465`) дополненные заголовки
 * доходят только до прокси: в API он пересылает белый список (`app/api/backend/[...path]/route.ts`).
 *
 * Слияние идёт через `Headers`, а не спредом: `HttpRequestOptions` наследует
 * `RequestInit`, поэтому `options.headers` — это `HeadersInit`, то есть законно
 * может быть экземпляром `Headers` (спред дал бы пустоту) или массивом пар
 * (спред дал бы `{ 0: [...] }`). Это тот же дефект, только тише.
 *
 * @param base - Заголовки, собранные createHeaders
 * @param extra - Заголовки вызывающего кода
 * @returns Объединённые заголовки
 */
const mergeHeaders = (base: HeadersInit, extra?: HeadersInit): HeadersInit => {
  if (!extra) {
    return base;
  }

  const merged = new Headers(extra);
  PROTECTED_HEADERS.forEach((name) => merged.delete(name));

  new Headers(base).forEach((value, name) => {
    if (!merged.has(name)) {
      merged.set(name, value);
    }
  });

  return merged;
};

/**
 * Handles API response
 *
 * @param response - Response from fetch
 * @returns Parsed data
 * @throws {ApiError} On API or network error
 */
const handleResponse = async <T>(response: Response): Promise<T> => {
  recordClockSkew(response);

  // Check status before parsing JSON
  if (!response.ok) {
    // Try to parse error JSON
    let errorData;
    try {
      errorData = await response.json();
    } catch (_error) {
      // If failed to parse error JSON
      throw new ApiError({
        message: describeApiFailure(response.status, API_ERROR_TYPE.PARSE_ERROR),
        statusCode: response.status,
        error: API_ERROR_TYPE.PARSE_ERROR,
      });
    }

    throw new ApiError({
      message: errorData.message || describeApiFailure(response.status, errorData.error),
      statusCode: response.status,
      error: errorData.error,
      details: errorData.details,
      data: errorData,
    });
  }

  // For successful responses without body (204 No Content)
  if (response.status === 204 || response.headers.get('content-length') === '0') {
    return undefined as T;
  }

  // Try to parse JSON response for successful requests
  let data;
  try {
    data = await response.json();
  } catch (_error) {
    // If failed to parse JSON, but status is OK
    throw new ApiError({
      message: describeApiFailure(response.status, API_ERROR_TYPE.PARSE_ERROR),
      statusCode: response.status,
      error: API_ERROR_TYPE.PARSE_ERROR,
    });
  }

  return data as T;
};

/**
 * 🔴 На сервере таймаут по умолчанию не ставится (решение арбитра `T217`): любой
 * `signal` выключает склейку одинаковых GET при рендере серверных компонентов
 * (`next/dist/server/lib/dedupe-fetch.js`), и layout со страницей били бы бэкенд
 * дважды. Повисший серверный запрос держат лимиты Next; явный `timeoutMs` включает
 * таймаут и на сервере.
 */
const resolveTimeoutMs = (
  options: ProxiedRequestOptions | undefined,
  fallbackMs: number | undefined
): number | undefined => {
  const explicit = options?.timeoutMs;
  if (explicit !== undefined) {
    // 0, Infinity, NaN и задержка больше 2^31-1 срабатывают у таймера сразу:
    // запрос оборвался бы до ответа, а не остался без потолка.
    if (!Number.isFinite(explicit) || explicit <= 0 || explicit > MAX_TIMER_DELAY_MS) {
      throw new RangeError(`timeoutMs must be a finite number in 1..${MAX_TIMER_DELAY_MS}`);
    }
    return explicit;
  }
  return typeof window === 'undefined' ? undefined : fallbackMs;
};

/** Тело с файлом идёт столько, сколько идёт канал: умолчания у него нет (решение арбитра `T217`, круг 3). */
const defaultTimeoutMs = (isFormData: boolean): number | undefined =>
  isFormData ? undefined : HTTP_REQUEST_TIMEOUT_MS;

/**
 * Запрос под таймаутом. Таймер покрывает и чтение тела: ответ, отдавший заголовки
 * и повисший на теле, обрывается так же. Свой `signal` вызывающего не теряется:
 * его отмена отменяет запрос и уходит наружу как есть, а не как таймаут.
 * Склейка сигналов ручная, а не `AbortSignal.any`: та есть не во всех браузерах
 * из `browserslist`, а тихо остаться без таймаута запрос не должен.
 *
 * @throws {ApiError} `statusCode: 0`, `error: RequestTimeout` - по истечении таймаута
 */
const withRequestTimeout = async <R>(
  options: ProxiedRequestOptions | undefined,
  fallbackMs: number | undefined,
  run: (signal: AbortSignal | null | undefined) => Promise<R>
): Promise<R> => {
  const timeoutMs = resolveTimeoutMs(options, fallbackMs);
  const outer = options?.signal;
  if (timeoutMs === undefined) return run(outer);

  const controller = new AbortController();
  const forwardAbort = () => controller.abort(outer?.reason);
  if (outer?.aborted) {
    forwardAbort();
  } else {
    outer?.addEventListener('abort', forwardAbort, { once: true });
  }

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await run(controller.signal);
  } catch (error) {
    // Отмена вызывающим главнее потолка, даже если пришла в тот же миг: наружу уходит
    // его причина, а не безымянный `AbortError` таймера и не `ParseError` из `handleResponse`.
    if (outer?.aborted) throw outer.reason;
    if (timedOut) {
      throw new ApiError({
        message: describeApiFailure(0, API_ERROR_TYPE.REQUEST_TIMEOUT),
        statusCode: 0,
        error: API_ERROR_TYPE.REQUEST_TIMEOUT,
      });
    }
    throw error;
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener('abort', forwardAbort);
  }
};

/**
 * Фаза `next build`. Next ставит её в `process.env.NEXT_PHASE` до создания
 * статических воркеров (`next/dist/build/index.js`), и воркеры её наследуют.
 */
const NEXT_BUILD_PHASE = 'phase-production-build';

/**
 * Повтор GET на 429 включается **только при `next build`** (`LEGACY-411`).
 * Сборка печёт главную на пять языков одним IP раннера, делает 60-140 запросов
 * за окно лимитера бэкенда, и без повтора последний по счёту язык запекается
 * пустым. Живой SSR, фоновая ревалидация и карта сайта не ждут: посетитель или
 * краулер получили бы минуту тишины вместо деградировавшего блока или 503.
 */
const isBuildPhase = (): boolean => process.env.NEXT_PHASE === NEXT_BUILD_PHASE;

/**
 * Потолок ожидания по `Retry-After`, мс. Лимитер отдаёт полное окно - 60 с
 * (`books/src/common/guards/global-rate-limit.guard.ts`), а окно фиксированное,
 * поэтому пауза на весь `Retry-After` гарантированно выводит повтор в новое окно.
 * Дольше потолка - сломанная настройка, а не рябь. Бюджет страницы под эту паузу
 * поднят в `next.config.js` (`staticPageGenerationTimeout`).
 */
const MAX_RETRY_AFTER_WAIT_MS = 65_000;

/** Разброс к паузе: иначе все запросы, поймавшие 429, бьют в новое окно разом. */
const RETRY_JITTER_MS = 5_000;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const retryDelayMs = (response: Response): number => {
  const header = response.headers.get(HTTP_HEADER.RETRY_AFTER);
  const seconds = header ? Number(header) : NaN;
  const base =
    Number.isFinite(seconds) && seconds > 0
      ? Math.min(seconds * 1000, MAX_RETRY_AFTER_WAIT_MS)
      : MAX_RETRY_AFTER_WAIT_MS;
  return base + Math.random() * RETRY_JITTER_MS;
};

/**
 * Executes GET request to API
 *
 * @param endpoint - Endpoint path (without base URL)
 * @param options - Request options
 * @returns Typed response
 *
 * @example
 * ```ts
 * const user = await httpGet<User>('/users/me', {
 *   accessToken: serverToken, // server only: `await getServerAccessToken()`, checked for null
 *   language: 'en'
 * });
 * ```
 */
export const httpGet = async <T>(endpoint: string, options?: ProxiedRequestOptions): Promise<T> => {
  const url = requestUrl(endpoint, options);
  // Опции собираются на каждый вызов заново: Next при промахе кэша удаляет `next`
  // из переданного объекта (`next/dist/server/lib/patch-fetch.js`), и повтор из
  // того же объекта ушёл бы без `revalidate` и `tags`.
  const buildInit = (): RequestInit => ({
    ...options,
    method: HTTP_METHOD.GET,
    headers: mergeHeaders(createHeaders(options), options?.headers),
  });

  const first = await withRequestTimeout(
    options,
    HTTP_REQUEST_TIMEOUT_MS,
    async (
      signal
    ): Promise<{ kind: 'parsed'; value: T } | { kind: 'retry'; response: Response }> => {
      const response = await fetch(url, { ...buildInit(), signal });
      // Повтор после 429 живёт ниже, после паузы: тело этого ответа не читаем.
      if (response.status === HTTP_STATUS.TOO_MANY_REQUESTS && isBuildPhase()) {
        return { kind: 'retry', response };
      }
      return { kind: 'parsed', value: await handleResponse<T>(response) };
    }
  );

  if (first.kind === 'parsed') {
    return first.value;
  }

  const response = first.response;
  const delayMs = retryDelayMs(response);
  // Тело 429 больше не нужно. Отмену не ждём: её промис не обязан завершиться
  // (под склейкой Next и под перехватчиком запросов он висит), а пауза ждать не должна.
  void response.body?.cancel().catch(() => undefined);
  await sleep(delayMs);

  // Свой `signal` выключает склейку одинаковых GET при рендере серверных
  // компонентов (`next/dist/server/lib/dedupe-fetch.js`): без него повтор
  // получил бы из памяти тот же 429 и в сеть не вышел бы.
  // Повтор бывает только при сборке, на сервере, где умолчания нет: потолок ему
  // ставит лишь явный `timeoutMs`, и пауза в этот потолок не входит.
  return withRequestTimeout(options, undefined, async (signal) =>
    handleResponse<T>(
      await fetch(url, {
        ...buildInit(),
        signal: signal ?? new AbortController().signal,
      })
    )
  );
};

/**
 * Executes POST request to API
 *
 * @param endpoint - Endpoint path (without base URL)
 * @param body - Request body
 * @param options - Request options
 * @returns Typed response
 *
 * @example
 * ```ts
 * const response = await httpPost<AuthResponse>('/auth/login', {
 *   email: 'user@example.com',
 *   password: 'password123'
 * });
 * ```
 */
export const httpPost = async <T>(
  endpoint: string,
  body?: unknown,
  options?: ProxiedRequestOptions
): Promise<T> => {
  const url = requestUrl(endpoint, options);
  const isFormData = isFormDataBody(body);
  const headers = createHeaders(options, isFormData);

  return withRequestTimeout(options, defaultTimeoutMs(isFormData), async (signal) =>
    handleResponse<T>(
      await fetch(url, {
        ...options,
        method: HTTP_METHOD.POST,
        headers: mergeHeaders(headers, options?.headers),
        body: isFormData ? (body as FormData) : body ? JSON.stringify(body) : undefined,
        signal,
      })
    )
  );
};

/**
 * Executes PATCH request to API
 *
 * @param endpoint - Endpoint path (without base URL)
 * @param body - Request body
 * @param options - Request options
 * @returns Typed response
 *
 * @example
 * ```ts
 * const user = await httpPatch<User>('/users/me', {
 *   name: 'New Name'
 * }, {
 *   accessToken: serverToken // server only: `await getServerAccessToken()`, checked for null
 * });
 * ```
 */
export const httpPatch = async <T>(
  endpoint: string,
  body?: unknown,
  options?: ProxiedRequestOptions
): Promise<T> => {
  const url = requestUrl(endpoint, options);
  const isFormData = isFormDataBody(body);
  const headers = createHeaders(options, isFormData);

  return withRequestTimeout(options, defaultTimeoutMs(isFormData), async (signal) =>
    handleResponse<T>(
      await fetch(url, {
        ...options,
        method: HTTP_METHOD.PATCH,
        headers: mergeHeaders(headers, options?.headers),
        body: isFormData ? (body as FormData) : body ? JSON.stringify(body) : undefined,
        signal,
      })
    )
  );
};

/**
 * Executes DELETE request to API
 *
 * @param endpoint - Endpoint path (without base URL)
 * @param options - Request options
 * @returns Typed response
 *
 * @example
 * ```ts
 * await httpDelete<void>('/me/bookshelf/version-id', {
 *   accessToken: serverToken // server only: `await getServerAccessToken()`, checked for null
 * });
 * ```
 */
export const httpDelete = async <T>(
  endpoint: string,
  options?: ProxiedRequestOptions
): Promise<T> => {
  const url = requestUrl(endpoint, options);
  const headers = createHeaders(options);

  return withRequestTimeout(options, HTTP_REQUEST_TIMEOUT_MS, async (signal) =>
    handleResponse<T>(
      await fetch(url, {
        ...options,
        method: HTTP_METHOD.DELETE,
        headers: mergeHeaders(headers, options?.headers),
        signal,
      })
    )
  );
};

/**
 * Executes PUT request to API
 *
 * @param endpoint - Endpoint path (without base URL)
 * @param body - Request body
 * @param options - Request options
 * @returns Typed response
 *
 * @example
 * ```ts
 * const progress = await httpPut<Progress>('/me/progress/version-id', {
 *   chapterNumber: 5,
 *   position: 1234
 * }, {
 *   accessToken: serverToken // server only: `await getServerAccessToken()`, checked for null
 * });
 * ```
 */
export const httpPut = async <T>(
  endpoint: string,
  body?: unknown,
  options?: ProxiedRequestOptions
): Promise<T> => {
  const url = requestUrl(endpoint, options);
  const isFormData = isFormDataBody(body);
  const headers = createHeaders(options, isFormData);

  return withRequestTimeout(options, defaultTimeoutMs(isFormData), async (signal) =>
    handleResponse<T>(
      await fetch(url, {
        ...options,
        method: HTTP_METHOD.PUT,
        headers: mergeHeaders(headers, options?.headers),
        body: isFormData ? (body as FormData) : body ? JSON.stringify(body) : undefined,
        signal,
      })
    )
  );
};

/**
 * Utility for building URL with query parameters
 *
 * @param endpoint - Base endpoint
 * @param params - Object with query parameters
 * @returns URL with query string
 *
 * @example
 * ```ts
 * const url = buildUrlWithParams('/books', { page: 1, limit: 10 });
 * // Result: '/books?page=1&limit=10'
 * ```
 */
export const buildUrlWithParams = (
  endpoint: string,
  params?: Record<string, string | number | boolean | undefined>
): string => {
  if (!params) {
    return endpoint;
  }

  // Filter undefined values and build query string
  const queryParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined) {
      queryParams.append(key, String(value));
    }
  });

  const queryString = queryParams.toString();
  return queryString ? `${endpoint}?${queryString}` : endpoint;
};

/**
 * Utility for building path with language prefix
 *
 * @param lang - Language
 * @param path - Path without language
 * @returns Full path with language
 *
 * @example
 * ```ts
 * const endpoint = buildLangPath('en', '/books/some-slug/overview');
 * // Result: '/en/books/some-slug/overview'
 * ```
 */
export const buildLangPath = (lang: SupportedLang, path: string): string => {
  // Remove leading slash if present
  const normalizedPath = path.startsWith('/') ? path.slice(1) : path;
  return `/${lang}/${normalizedPath}`;
};
