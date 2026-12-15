/**
 * Types for working with API
 */

import { HTTP_STATUS } from '@/lib/http.constants';

/**
 * API error structure
 */
export interface ApiErrorResponse {
  /** Error message */
  message: string;
  /** HTTP status code */
  statusCode: number;
  /** Error type (optional) */
  error?: string;
  /** Validation details (for 400 errors) */
  details?: Array<{
    field: string;
    message: string;
  }>;
  /** Raw response data for structured errors */
  data?: Record<string, unknown>;
}

/**
 * API error class for typed error handling
 */
export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly error?: string;
  public readonly details?: ApiErrorResponse['details'];
  public readonly data?: Record<string, unknown>;

  constructor(response: ApiErrorResponse) {
    super(response.message);
    this.name = 'ApiError';
    this.statusCode = response.statusCode;
    this.error = response.error;
    this.details = response.details;
    this.data = response.data;

    // Preserve correct stack trace
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, ApiError);
    }
  }

  /**
   * Checks if error is 401 (Unauthorized)
   */
  public isUnauthorized(): boolean {
    return this.statusCode === HTTP_STATUS.UNAUTHORIZED;
  }

  /**
   * Checks if error is 403 (Forbidden)
   */
  public isForbidden(): boolean {
    return this.statusCode === HTTP_STATUS.FORBIDDEN;
  }

  /**
   * Checks if error is 404 (Not Found)
   */
  public isNotFound(): boolean {
    return this.statusCode === HTTP_STATUS.NOT_FOUND;
  }

  /**
   * Checks if error is 429 (Rate Limit)
   */
  public isRateLimited(): boolean {
    return this.statusCode === HTTP_STATUS.TOO_MANY_REQUESTS;
  }

  /**
   * Checks if error is validation error (400)
   */
  public isValidationError(): boolean {
    return this.statusCode === HTTP_STATUS.BAD_REQUEST && Boolean(this.details?.length);
  }

  /**
   * Checks if error is 451 — the backend refuses the content for legal reasons.
   * Two codes reach this state, `GEO_BLOCKED_BY_RIGHTS` (rights clearance closes the market) and
   * `BLOCKED_BY_RIGHTS_CLAIM` (a rightsholder claim). They are deliberately not distinguished for
   * the reader: Phase 16 forbids disclosing claim or claimant data outward.
   */
  public isRightsBlocked(): boolean {
    return this.statusCode === HTTP_STATUS.UNAVAILABLE_FOR_LEGAL_REASONS;
  }
}

/**
 * Options for HTTP requests
 */
export interface HttpRequestOptions extends RequestInit {
  /**
   * Bearer token for authorization — только для серверного вызова с токеном из куки сессии
   * (`getToken`). В браузере токена нет: запрос вошедшего идёт через серверный прокси (`LEGACY-465`).
   */
  accessToken?: string;
  /** Language for Accept-Language header */
  language?: string;
  /**
   * Потолок ожидания ответа, мс (`T217`), от 1 до 2^31-1, иначе `RangeError`. Без него
   * в браузере действует `HTTP_REQUEST_TIMEOUT_MS` из `lib/http.constants.ts` (у тела
   * с `FormData` умолчания нет), на сервере таймаута нет.
   */
  timeoutMs?: number;
}

/**
 * Basic interface for paginated response
 */
export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
