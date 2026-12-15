/**
 * `T217`: запрос, отстоявший весь потолок, react-query не повторяет - два повтора
 * по `HTTP_REQUEST_TIMEOUT_MS` растянули бы зависший GET до пяти минут.
 */
import { describe, it, expect } from 'vitest';
import { API_ERROR_TYPE } from '@/lib/http.constants';
import { shouldRetry } from '@/lib/queryClient';
import { ApiError } from '@/types/api';

describe('shouldRetry - таймаут запроса (T217)', () => {
  it('не повторяет таймаут', () => {
    const timeout = new ApiError({
      message: 'timeout',
      statusCode: 0,
      error: API_ERROR_TYPE.REQUEST_TIMEOUT,
    });

    expect(shouldRetry(0, timeout)).toBe(false);
  });

  it('обычный сетевой отказ повторяется, как раньше', () => {
    expect(shouldRetry(0, new TypeError('Failed to fetch'))).toBe(true);
    expect(shouldRetry(2, new TypeError('Failed to fetch'))).toBe(false);
  });
});
