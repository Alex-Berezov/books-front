/**
 * Public audio endpoints.
 *
 * See `books-app-docs/ai-context/api-contracts.md` («Chapters / Audio Chapters / Summaries»: public list; «User-facing data endpoints»: `POST /views`,
 * `PUT /me/progress/:versionId` audio variant).
 */

import { UNKNOWN_COUNTRY, VISITOR_COUNTRY_HEADER } from '@/lib/backend-proxy.constants';
import { PUBLIC_REVALIDATE_SECONDS } from '@/lib/constants/cache';
import { httpGet } from '@/lib/http';
import { httpPostAuth, httpPutAuth } from '@/lib/http-client';
import { API_MAX_PAGE_SIZE } from '@/lib/http.constants';
import { fetchAllUniquePages, type PagedResponse } from '@/lib/sitemap/utils';
import type {
  CreateViewResponse,
  PublicAudioChapter,
  PublicAudioChaptersListResponse,
  ReadingProgress,
  RecordViewRequest,
  UpdateAudioProgressRequest,
} from '@/types/api-schema';

/**
 * Одна страница публичного списка аудиоглав.
 *
 * `GET /versions/:bookVersionId/audio-chapters`: 404, если версия не опубликована; порядок -
 * `number ASC`; наибольший `limit` - 100.
 */
const fetchAudioChaptersPage = async (
  bookVersionId: string,
  page: number,
  options?: Pick<RequestInit, 'headers' | 'signal'>
): Promise<PagedResponse<PublicAudioChapter>> => {
  const query = new URLSearchParams({ page: String(page), limit: String(API_MAX_PAGE_SIZE) });
  // 🔴 `LEGACY-369`. Режим кэша обязателен у обоих вызовов. В браузере кэша данных Next нет,
  // и опция инертна, но в серверном компоненте умолчание Next 14 (`force-cache`) заморозило бы
  // список навсегда, а умолчание Next 15 (без кэша) гоняло бы бэкенд на каждый рендер.
  // `cache: 'no-store'` здесь не годится - его браузер исполняет и выключил бы HTTP-кэш
  // плееру. Решение арбитра 13.09.2026, вариант D.
  const { items, ...pagination } = await httpGet<PublicAudioChaptersListResponse>(
    `/versions/${bookVersionId}/audio-chapters?${query.toString()}`,
    {
      next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
      ...options,
    }
  );
  return { items, pagination };
};

/**
 * Все аудиоглавы версии для плеера (`LEGACY-504`): список целиком или отказ. Частичный список
 * плееру нельзя: место слушателя в недостающей главе не нашлось бы, и сохранение прогресса
 * перезаписало бы его. Повтор - только у react-query (`shouldRetry`): 451 и 404 не повторяются.
 * `signal` останавливает обход, когда слушатель ушёл со страницы.
 */
export const getAllPublicAudioChapters = (
  bookVersionId: string,
  signal?: AbortSignal
): Promise<PublicAudioChapter[]> =>
  fetchAllUniquePages(
    (page) => fetchAudioChaptersPage(bookVersionId, page, { signal }),
    'public audio chapters',
    { retry: false }
  );

/**
 * Страница списка аудиоглав для серверного рендера (мир книги, «Слушать» у сцены, F08-3b).
 * Ответ ложится в общий ISR-кэш, поэтому страна посетителя не передаётся - «неизвестна» (`XX`),
 * как у анализа: иначе в кэш лёг бы список по стране сервера. В браузере страну ставит прокси.
 */
export const getServerAudioChaptersPage = (
  bookVersionId: string,
  page: number
): Promise<PagedResponse<PublicAudioChapter>> =>
  fetchAudioChaptersPage(bookVersionId, page, {
    headers: { [VISITOR_COUNTRY_HEADER]: UNKNOWN_COUNTRY },
  });

/**
 * Record a view. Auth is optional — anonymous views are allowed by the
 * backend and attributed to `null` user.
 */
export const recordView = async (data: RecordViewRequest): Promise<void> => {
  await httpPostAuth<CreateViewResponse>('/views', data, { requireAuth: false });
};

/**
 * Update the authenticated user's audio progress for a version.
 *
 * Requires auth. Backend validates that `audioChapterNumber` exists in the
 * version and that `position >= 0`.
 */
export const updateAudioProgress = async (
  versionId: string,
  data: UpdateAudioProgressRequest
): Promise<void> => {
  await httpPutAuth<ReadingProgress>(`/me/progress/${versionId}`, data);
};
