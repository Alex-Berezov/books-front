/**
 * Constants for working with HTTP API
 */

/**
 * Наибольший `limit`, который принимает бэкенд у списков на общем `PaginationDto`:
 * `GET /admin/authors`, `GET /tags`, админский `GET /books`, `GET /me/bookshelf`,
 * `GET /admin/pages`, аудио-главы. Больше - 400 от `ValidationPipe`, а не усечённая
 * страница (`PAGINATION_MAX_LIMIT` в `books/src/shared/dto/pagination.dto.ts`,
 * заведён `LEGACY-217` 02.09.2026).
 *
 * Держится числом здесь, а не литералом по месту вызова: потолок - подвижная
 * величина с несимметричным выкатом (фронт уезжает раньше бэкенда), и её сдвиг
 * не должен означать поиск разрозненных сотен по `app/**` и `components/**`.
 *
 * С 04.09.2026 (`LEGACY-298`/`LEGACY-353`) под этим же потолком - и три маршрута,
 * которые раньше его не видели вовсе: публичный `GET /:lang/books`, `GET /:lang/tags`
 * и `GET /categories`. У всех троих теперь своя валидируемая query-DTO на бэкенде,
 * повторяющая `PAGINATION_MAX_LIMIT`, а не отдельный потолок.
 *
 * С 17.09.2026 (`LEGACY-377`) - и три админских списка прав: претензии версии и книги,
 * лицензии профиля (`api/endpoints/admin/rights-claims.ts`, `rights-licenses.ts`).
 */
export const API_MAX_PAGE_SIZE = 100;

/**
 * HTTP status codes
 */
export const HTTP_STATUS = {
  /** 200 - Successful request */
  OK: 200,
  /** 400 - Validation error */
  BAD_REQUEST: 400,
  /** 401 - Authorization required */
  UNAUTHORIZED: 401,
  /** 403 - Access forbidden */
  FORBIDDEN: 403,
  /** 404 - Resource not found */
  NOT_FOUND: 404,
  /** 409 - Conflict */
  CONFLICT: 409,
  /** 413 - Тело запроса больше потолка (серверный прокси, `LEGACY-465`) */
  PAYLOAD_TOO_LARGE: 413,
  /** 415 - Тип тела не принимается (серверный прокси пропускает только JSON, `LEGACY-465`) */
  UNSUPPORTED_MEDIA_TYPE: 415,
  /** 422 - Unprocessable entity */
  UNPROCESSABLE_ENTITY: 422,
  /** 429 - Rate limit exceeded */
  TOO_MANY_REQUESTS: 429,
  /** 451 - Content blocked for legal reasons: rights clearance or a rightsholder claim */
  UNAVAILABLE_FOR_LEGAL_REASONS: 451,
  /** 500 - Internal server error */
  INTERNAL_SERVER_ERROR: 500,
  /** 503 - Service unavailable */
  /** 502 - Прокси не дождался ответа приложения */
  BAD_GATEWAY: 502,
  SERVICE_UNAVAILABLE: 503,
  /** 504 - Прокси не дождался ответа вовсе */
  GATEWAY_TIMEOUT: 504,
} as const;

/**
 * API error types
 */
export const API_ERROR_TYPE = {
  /** JSON parsing error */
  PARSE_ERROR: 'ParseError',
  /** Validation error */
  VALIDATION_ERROR: 'ValidationError',
  /** Authorization error */
  UNAUTHORIZED: 'Unauthorized',
  /** Access forbidden */
  FORBIDDEN: 'Forbidden',
  /** Resource not found */
  NOT_FOUND: 'NotFound',
  /** Rate limit exceeded */
  RATE_LIMIT_EXCEEDED: 'RateLimitExceeded',
  /** Unknown error */
  UNKNOWN_ERROR: 'UnknownError',
  /** Ответ не пришёл за отведённое время (`T217`, `lib/http.ts`) */
  REQUEST_TIMEOUT: 'RequestTimeout',
} as const;

/**
 * Потолок ожидания запроса из `lib/http.ts` по умолчанию, мс (`T217`). Повисший ответ
 * без него держал запрос открытым на весь визит: GET прогресса так закрывал сохранение
 * плеера (`T204`). Таймер покрывает и чтение тела.
 *
 * Запросы с сессией идут через прокси `app/api/backend/[...path]`, который сам отдаёт 504
 * через `BACKEND_PROXY_UPSTREAM_TIMEOUT_MS` (90 с). Потолок выше него: иначе медленный,
 * но живой ответ обрывался бы у клиента, запись выполнялась бы на сервере и повторялась
 * дублем, а react-query слал бы тот же долгий GET ещё раз. И не выше 100 с - там рвёт
 * Cloudflare. Анонимные запросы и запросы с переданным токеном идут мимо прокси прямо
 * в API (`lib/http-client/methods.ts`, `resolveAuthRoute`): над ними только Cloudflare
 * со своими 100 с, вровень с этим потолком.
 * Принятые окна: тело, которое качается дольше 100 с, обрывается, хотя до `T217` дошло бы;
 * таймер идёт с вызова `fetch`, а прокси свои 90 с начинает после тела запроса, так что
 * долгая выгрузка большого JSON съедает запас в 10 с.
 * Повторов react-query после таймаута нет (`shouldRetry` в `lib/queryClient.ts`). У тела с файлом (`FormData`) умолчания нет вовсе - передача файла
 * идёт столько, сколько идёт канал, и на зависшем канале висит, как до `T217`
 * (решения арбитра `T217`, круги 2 и 3).
 */
export const HTTP_REQUEST_TIMEOUT_MS = 100_000;

/** Наибольшая задержка таймера: больше 2^31-1 мс браузер и Node срабатывают сразу. */
export const MAX_TIMER_DELAY_MS = 2_147_483_647;

/**
 * HTTP methods
 */
export const HTTP_METHOD = {
  GET: 'GET',
  POST: 'POST',
  PATCH: 'PATCH',
  PUT: 'PUT',
  DELETE: 'DELETE',
} as const;

/**
 * HTTP headers
 */
export const HTTP_HEADER = {
  /** Content type */
  CONTENT_TYPE: 'Content-Type',
  /** Authorization */
  AUTHORIZATION: 'Authorization',
  /** Language */
  ACCEPT_LANGUAGE: 'Accept-Language',
  /** Retry-After - секунды до следующей попытки, ставит лимитер на 429 (`LEGACY-411`) */
  RETRY_AFTER: 'Retry-After',
  /** Разовый токен прямой загрузки (`POST /uploads/direct`); прокси пересылает его с телом (`LEGACY-465`) */
  UPLOAD_TOKEN: 'X-Upload-Token',
} as const;

/**
 * Header values
 */
export const HEADER_VALUE = {
  /** JSON content type */
  JSON: 'application/json',
} as const;

/**
 * Authorization prefixes
 */
export const AUTH_PREFIX = {
  /** Bearer token */
  BEARER: 'Bearer',
} as const;

/**
 * Адрес API. Одно место на дерево намеренно: на этом значении стоит решение
 * `ownApiProxyUrl` (`api/endpoints/uploads.ts`) - своё ли это API, то есть идёт ли тело файла
 * через серверный прокси с сессией (`LEGACY-465`). Копия, отставшая от `lib/http.ts`, сделала бы
 * это решение неверным молча: тело ушло бы напрямую без сессии и получило 401.
 */
export const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:5000/api';
