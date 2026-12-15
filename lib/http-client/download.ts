/**
 * Download of a file behind an authorised endpoint (rights files WP-9, SEO core CSV F09-2).
 *
 * A bare `<a href>` cannot carry the session: the bytes go through the server proxy, which adds
 * the token (`LEGACY-465`), then are wrapped into an object URL and handed to a save dialog.
 */

import { BACKEND_PROXY_REQUEST_HEADERS, backendProxyUrl } from '@/lib/http';
import { ApiError } from '@/types/api';
import { requireLiveSession } from './auth';
import { withAuthRetry } from './retry';

/** Extracts `filename="…"` from a Content-Disposition header. */
const parseFileName = (header: string | null, fallback: string): string => {
  if (!header) return fallback;
  const match = /filename="?([^";]+)"?/i.exec(header);
  return match?.[1]?.trim() || fallback;
};

/** Long enough for the browser to take the bytes behind the object URL. */
const REVOKE_DELAY_MS = 30_000;

/** Hands the fetched bytes to the browser as a download and releases the object URL. */
const saveBlob = (blob: Blob, fileName: string): void => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  // Safari reads the object URL after click() returns: a sync revoke cancels the save
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
};

/** One request through the proxy; a refusal is an `ApiError` with the backend `code`. */
const fetchFile = async (endpoint: string, failureMessage: string): Promise<Response> => {
  const response = await fetch(backendProxyUrl(endpoint), {
    method: 'GET',
    headers: BACKEND_PROXY_REQUEST_HEADERS,
  });

  if (!response.ok) {
    let body: Record<string, unknown> = {};
    try {
      body = (await response.json()) as Record<string, unknown>;
    } catch {
      // Non-JSON error body — the status code alone drives the message.
    }
    throw new ApiError({
      message: typeof body.message === 'string' ? body.message : failureMessage,
      statusCode: response.status,
      error: typeof body.code === 'string' ? body.code : undefined,
      data: body,
    });
  }
  return response;
};

/**
 * Fetches `endpoint` through the proxy and saves it locally. Errors keep the backend `code`
 * so the UI can name them; `failureMessage` — the text when the body has no `message`.
 * A 401 of an expired access token is retried once after the session refresh, like every
 * other request of the client (`withAuthRetry`): the proxy does not refresh the token itself.
 */
export const downloadAuthFile = async (
  endpoint: string,
  fallbackName: string,
  failureMessage = 'Could not download the file.'
): Promise<void> => {
  // Без живой сессии — 401 до сети. Токен добавляет серверный прокси (`LEGACY-465`).
  await requireLiveSession();

  const response = await withAuthRetry(() => fetchFile(endpoint, failureMessage), true, true);
  const blob = await response.blob();
  saveBlob(blob, parseFileName(response.headers.get('content-disposition'), fallbackName));
};
