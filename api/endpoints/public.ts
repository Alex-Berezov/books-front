/**
 * Public API endpoints
 *
 * Contains typed functions for working with public data:
 * books, pages, categories, tags, etc.
 *
 * LEGACY-145: every `httpGet`/`httpGetAuth` call here sets an explicit cache mode —
 * `next: { revalidate: N }` or `cache: 'no-store'` — never the Next.js default. In Next 14
 * that default was "cache forever" (`revalidate = false`), not undone by a consumer page's
 * `dynamic = 'force-dynamic'` — see the write-up in `app/sitemaps/[filename]/route.ts`.
 * Since Next 15 (`T121`) it is the opposite — no cache, a backend hit on every render.
 *
 * Functions whose only callers today are client hooks state their mode too: in the
 * browser the option is inert (react-query's `staleTime` decides), but the policy is
 * then already chosen for the first server caller instead of being picked by default.
 */

import { UNKNOWN_COUNTRY, VISITOR_COUNTRY_HEADER } from '@/lib/backend-proxy.constants';
import { PUBLIC_REVALIDATE_SECONDS } from '@/lib/constants/cache';
import { httpGet, buildLangPath } from '@/lib/http';
import { httpGetAuth } from '@/lib/http-client';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { SystemPageKey } from '@/lib/system-pages';
import type {
  AuthorLetter,
  AuthorListItem,
  BookCardsResponse,
  BookListItem,
  BookAnalysisDetail,
  BookOverview,
  BookWorldEntityResponse,
  BookWorldListResponse,
  BookSummaryDetail,
  BookSummarySectionList,
  BookSummarySectionPage,
  BookSummarySectionsSitemapItem,
  CategoryBookCardsResponse,
  CategoryBooksResponse,
  CategoryTree,
  CategoryListItem,
  TagListItem,
  WorldSitemapItem,
  ReaderBootstrapResponse,
  PageResponse,
  TagBookCardsResponse,
  TagBooksResponse,
  SeoResolveResponse,
  ChapterDetail,
  PaginatedResult,
  PublicAuthorDetail,
  RelatedBooksResponse,
} from '@/types/api-schema';

/**
 * Get public chapters list for a book version
 *
 * @param versionId - Book version ID
 * @returns All chapters of the version as one page
 */
export const getPublicChapters = async (
  versionId: string
): Promise<PaginatedResult<ChapterDetail>> => {
  const endpoint = `/versions/${versionId}/chapters`;
  return httpGet<PaginatedResult<ChapterDetail>>(endpoint, {
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

/**
 * Get book overview
 *
 * @param lang - Language
 * @param slug - Book slug
 * @returns Book overview
 *
 * @example
 * ```ts
 * const book = await getBookOverview('en', 'lord-of-the-rings');
 * ```
 */
export const getBookOverview = async (lang: SupportedLang, slug: string): Promise<BookOverview> => {
  const endpoint = buildLangPath(lang, `/books/${slug}/overview`);
  return httpGet<BookOverview>(endpoint, {
    language: lang,
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

/**
 * Пересказ версии для публичной страницы `/{lang}/book/{slug}/summary`, серверный рендер.
 *
 * Без токена: черновик анониму не отдаётся (`LEGACY-090`), значит на публичную страницу
 * попадает только пересказ опубликованной версии. `null` (пустое тело) - пересказа нет.
 * Админская вкладка ходит через `getBookSummary` с `optionalAuth`, чтобы видеть черновик.
 */
export const getPublicBookSummary = async (
  versionId: string
): Promise<BookSummaryDetail | null> => {
  const summary = await httpGet<BookSummaryDetail | null>(`/versions/${versionId}/summary`, {
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
  return summary ?? null;
};

/**
 * Анализ версии для публичной страницы `/{lang}/book/{slug}/analysis`, серверный рендер (F03-2).
 *
 * Без токена: ручка отдаёт редактору черновик и анализ без ядра, и такой ответ попал бы в общий
 * ISR-кэш (`tech.md` §6). `null` (пустое тело) — анализа с ядром нет.
 *
 * 🔴 Страна — «неизвестна» (`X-Visitor-Country: XX`) по доверенному пути `LEGACY-465`, а не
 * `cf-ipcountry`: запрос идёт с сервера фронта, и без заголовка бэкенд взял бы страну сервера —
 * блок претензии по этой стране закрыл бы страницу для всего мира. С `T163` (правило владельца
 * 07.11.2026) претензия анализ не закрывает вовсе, и ручка страну не читает; заголовок оставлен -
 * он безвреден и держит доверенный путь на откат тега бэкенда (решение арбитра `T163 | LEGACY-490`).
 */
export const getPublicBookAnalysis = async (
  versionId: string
): Promise<BookAnalysisDetail | null> => {
  const analysis = await httpGet<BookAnalysisDetail | null>(`/versions/${versionId}/analysis`, {
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
    headers: { [VISITOR_COUNTRY_HEADER]: UNKNOWN_COUNTRY },
  });
  return analysis ?? null;
};

/**
 * Список мира книги для публичной страницы `/{lang}/book/{slug}/wiki` (F08-3b): только публичные
 * сущности версии (`isListed`), кластер hreflang в `alternates`. Без токена и со страной
 * «неизвестна» по тем же причинам, что анализ выше: ответ ложится в общий ISR-кэш, а редактору
 * ручка отдаёт служебные поля. 404 - версии нет или она не опубликована. `map` (F08-12d) - только
 * для страницы `/wiki`: литературную карту бэкенд строит лишь по `?map=1`, тайлы OSM берутся там,
 * где карту видят (решение арбитра `F08 | F08-12d` Р3); прочие страницы зовут список без него.
 */
export const getPublicBookWorld = async (
  versionId: string,
  options: { map?: boolean } = {}
): Promise<BookWorldListResponse> =>
  httpGet<BookWorldListResponse>(`/versions/${versionId}/world${options.map ? '?map=1' : ''}`, {
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
    headers: { [VISITOR_COUNTRY_HEADER]: UNKNOWN_COUNTRY },
  });

/**
 * Сущность мира книги для `/{lang}/book/{slug}/wiki/{key}`: те же правила, что у списка выше.
 * 404 - сущности нет или она не публична (нет ядра, не прочитана, скрыта).
 */
export const getPublicBookWorldEntity = async (
  versionId: string,
  key: string
): Promise<BookWorldEntityResponse> =>
  httpGet<BookWorldEntityResponse>(`/versions/${versionId}/world/${encodeURIComponent(key)}`, {
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
    headers: { [VISITOR_COUNTRY_HEADER]: UNKNOWN_COUNTRY },
  });

/**
 * Сущность мира книги для карточки читалки «Что известно к главе N» (`F08-14`): из браузера, прямо
 * в API, без токена и без прокси - читателю всегда вид читателя, у вошедшего редактора тоже (решение
 * арбитра `F08 | F08-14` Р3: через прокси админ получил бы вид редактора с несошедшимися этапами).
 * Заголовка страны нет: ручка сущности страну не читает. Отказ (404, сеть) - карточка остаётся
 * с «Коротко» из списка и ссылкой на страницу героя.
 */
export const getReaderWorldEntity = async (
  versionId: string,
  key: string
): Promise<BookWorldEntityResponse> =>
  httpGet<BookWorldEntityResponse>(`/versions/${versionId}/world/${encodeURIComponent(key)}`, {
    cache: 'no-store',
  });

/**
 * Раздел пересказа по номеру для публичной страницы `/{lang}/book/{slug}/summary/{n}` (F04-3).
 *
 * Без токена и со страной «неизвестна» - по тем же причинам, что анализ выше: ответ ложится в общий
 * ISR-кэш. Закрывает только блок претензии на весь мир (451) - и ручка, и middleware; страновой блок
 * раздел не закрывает (`T163`).
 */
export const getPublicSummarySection = async (
  versionId: string,
  n: number
): Promise<BookSummarySectionPage> =>
  httpGet<BookSummarySectionPage>(`/versions/${versionId}/summary-sections/${n}`, {
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
    headers: { [VISITOR_COUNTRY_HEADER]: UNKNOWN_COUNTRY },
  });

/**
 * Оглавление разделов пересказа для страницы `/summary` (F04-3): без текстов. Читателю под блоком
 * претензии на весь мир ручка отдаёт `{sections: []}` - оглавления нет; страновой блок оглавление
 * не убирает (`T163`). Без токена: список
 * редактора с черновым пересказом попал бы в общий кэш. Страна «неизвестна», как у раздела
 * (`tech.md` §6): ответ ложится в общий ISR-кэш, и страна сервера фронта в нём не нужна.
 */
export const getPublicSummarySections = async (
  versionId: string
): Promise<BookSummarySectionList> =>
  httpGet<BookSummarySectionList>(`/versions/${versionId}/summary-sections`, {
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
    headers: { [VISITOR_COUNTRY_HEADER]: UNKNOWN_COUNTRY },
  });

/**
 * Страница ручки карты разделов пересказа (F04 T10): элемент - версия со своими разделами, одна
 * страница - один файл карты. `cache: 'no-store'`, как у остальных выборок карты сайта.
 */
export const getSummarySectionsSitemap = async (
  lang: SupportedLang,
  page: number,
  limit: number
): Promise<PaginatedResult<BookSummarySectionsSitemapItem>> => {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  const endpoint = buildLangPath(lang, `/summary-sections/sitemap?${query.toString()}`);
  return httpGet<PaginatedResult<BookSummarySectionsSitemapItem>>(endpoint, {
    language: lang,
    cache: 'no-store',
  });
};

/**
 * Страница ручки карты мира книги (F08-3, решение арбитра `F08 | F08-3` Q1): элемент - опубликованная
 * версия со слагом, её общая `/wiki`, индексируемые сущности и кластеры языков. Книги с `noindex`
 * ручка не отдаёт (Q4). `cache: 'no-store'`, как у остальных выборок карты сайта.
 */
export const getPublicWorldSitemap = async (
  lang: SupportedLang,
  page: number,
  limit: number
): Promise<PaginatedResult<WorldSitemapItem>> => {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  const endpoint = buildLangPath(lang, `/world/sitemap?${query.toString()}`);
  return httpGet<PaginatedResult<WorldSitemapItem>>(endpoint, {
    language: lang,
    cache: 'no-store',
  });
};

/**
 * Get related books (compact BookCard) for a book page: same-author + similar-by-category.
 *
 * Returns only the fields required by the BookCard component (no versions/translations/JSON content).
 * `limit` is the maximum total number of unique cards across both blocks (default 8, max 16).
 */
export const getRelatedBooks = async (
  lang: SupportedLang,
  slug: string,
  limit = 8
): Promise<RelatedBooksResponse> => {
  const endpoint = buildLangPath(lang, `/books/${slug}/related?limit=${limit}`);
  return httpGet<RelatedBooksResponse>(endpoint, {
    language: lang,
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

export interface BookCardsQueryOptions {
  sort?: 'popular' | 'new';
  type?: 'audio' | 'text';
  q?: string;
}

/**
 * Get compact paginated book cards for a language (homepage / catalog).
 *
 * Replaces the legacy `getPublicBooks({ limit: 100 })` over-fetch (11.9 MB).
 * Server-side max limit = 48. Returns BookCardModel[] (no versions/translations/JSON content).
 * Supports optional sort, type, and q (search) filters.
 */
export const getBookCards = async (
  lang: SupportedLang,
  page = 1,
  limit = 24,
  options?: BookCardsQueryOptions
): Promise<BookCardsResponse> => {
  const params = new URLSearchParams();
  params.append('page', String(page));
  params.append('limit', String(limit));
  if (options?.sort) params.append('sort', options.sort);
  if (options?.type) params.append('type', options.type);
  if (options?.q) params.append('q', options.q);
  const endpoint = buildLangPath(lang, `/books/cards?${params.toString()}`);
  return httpGet<BookCardsResponse>(endpoint, {
    language: lang,
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

/**
 * Get compact paginated book cards for an author (author page fallback).
 *
 * Filters by stable `authorId` (resolved from author slug on the backend), NOT by display name.
 */
export const getAuthorBookCards = async (
  lang: SupportedLang,
  authorSlug: string,
  page = 1,
  limit = 24
): Promise<BookCardsResponse> => {
  const endpoint = buildLangPath(
    lang,
    `/authors/${authorSlug}/books/cards?page=${page}&limit=${limit}`
  );
  return httpGet<BookCardsResponse>(endpoint, {
    language: lang,
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

/**
 * Get Reader bootstrap data in a single request.
 *
 * 🔴 The reader must not be named by a parameter. Until 10.08.2026 this call
 * carried `?userId=<id from the session>` — and the browser is exactly where
 * such a parameter is trivially swapped: substituting someone else's id
 * returned their reading progress to an anonymous caller (`LEGACY-088`). The
 * reader now arrives only as a token, and the server takes them from there.
 *
 * `cache: 'no-store'`: the response carries this specific reader's `lastProgress`.
 * Caching it by URL would serve one reader's progress to the next anonymous or
 * authenticated caller of the same book.
 */
export const getReaderBootstrap = async (
  lang: SupportedLang,
  slug: string
): Promise<ReaderBootstrapResponse> => {
  const endpoint = buildLangPath(lang, `/books/${slug}/reader-bootstrap`);
  return httpGetAuth<ReaderBootstrapResponse>(endpoint, {
    language: lang,
    optionalAuth: true,
    cache: 'no-store',
  });
};

/**
 * Get public list of all books with pagination (without auth requirement)
 *
 * `cache: 'no-store'`: the two server callers are the sitemap routes, whose segment
 * already forces `fetchCache = 'force-no-store'` (see the note there) — this makes
 * that explicit here too. The third caller is `usePublicBooks`, a client hook, where
 * the option is inert and react-query's `staleTime` decides instead.
 *
 * ⚠️ Calling this from a server `page.tsx` would opt that page out of static
 * rendering entirely; a page that needs a cached list should call `getBookCards`.
 */
export const getPublicBooks = async (
  lang: SupportedLang,
  params: { page?: number; limit?: number } = {}
): Promise<PaginatedResult<BookListItem>> => {
  const { page = 1, limit = 20 } = params;
  const queryParams = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  const endpoint = buildLangPath(lang, `/books?${queryParams.toString()}`);
  return httpGet<PaginatedResult<BookListItem>>(endpoint, { language: lang, cache: 'no-store' });
};

/**
 * Get CMS page
 *
 * @param lang - Language
 * @param slug - Page slug
 * @returns Page data
 *
 * @example
 * ```ts
 * const page = await getPage('en', 'about-us');
 * ```
 */
export const getPage = async (lang: SupportedLang, slug: string): Promise<PageResponse> => {
  const endpoint = buildLangPath(lang, `/pages/${slug}`);
  return httpGet<PageResponse>(endpoint, {
    language: lang,
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

/**
 * Get a page the site looks up for itself, by its immutable key
 *
 * Главная и четыре хаба таксономий адресуются ключом, а не слагом: слаг админка
 * генерирует из заголовка, и переименование заголовка раньше рвало связь молча —
 * страница отвечала 200, но уже без своих meta, H1, SEO-текста и FAQ.
 *
 * @example
 * ```ts
 * const page = await getPageBySystemKey('en', 'homepage');
 * ```
 */
export const getPageBySystemKey = async (
  lang: SupportedLang,
  systemKey: SystemPageKey
): Promise<PageResponse> => {
  const endpoint = buildLangPath(lang, `/pages/by-key/${systemKey}`);
  return httpGet<PageResponse>(endpoint, {
    language: lang,
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

/**
 * Get category books
 *
 * @param lang - Language
 * @param slug - Category slug
 * @param page - Page number (optional)
 * @param limit - Items per page (optional)
 * @returns Category books with pagination
 *
 * @example
 * ```ts
 * const result = await getCategoryBooks('en', 'fiction', 1, 20);
 * ```
 */
export const getCategoryBooks = async (
  lang: SupportedLang,
  slug: string,
  page?: number,
  limit?: number
): Promise<CategoryBooksResponse> => {
  const params = new URLSearchParams();
  if (page !== undefined) params.append('page', String(page));
  if (limit !== undefined) params.append('limit', String(limit));

  const queryString = params.toString();
  const endpoint = buildLangPath(
    lang,
    `/categories/${slug}/books${queryString ? `?${queryString}` : ''}`
  );

  return httpGet<CategoryBooksResponse>(endpoint, {
    language: lang,
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

/**
 * Get books by tag
 *
 * @param lang - Language
 * @param slug - Tag slug
 * @param page - Page number (optional)
 * @param limit - Items per page (optional)
 * @returns Books by tag with pagination
 *
 * @example
 * ```ts
 * const result = await getTagBooks('en', 'fantasy', 1, 20);
 * ```
 */
export const getTagBooks = async (
  lang: SupportedLang,
  slug: string,
  page?: number,
  limit?: number
): Promise<TagBooksResponse> => {
  const params = new URLSearchParams();
  if (page !== undefined) params.append('page', String(page));
  if (limit !== undefined) params.append('limit', String(limit));

  const queryString = params.toString();
  const endpoint = buildLangPath(
    lang,
    `/tags/${slug}/books${queryString ? `?${queryString}` : ''}`
  );

  return httpGet<TagBooksResponse>(endpoint, {
    language: lang,
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

/**
 * Get compact paginated book cards for a category (or genre/collection).
 *
 * Uses new compact endpoint that returns BookCardDto[] instead of full BookOverview[].
 * Server-side max limit = 48.
 */
export const getCategoryBookCards = async (
  lang: SupportedLang,
  slug: string,
  page = 1,
  limit = 24
): Promise<CategoryBookCardsResponse> => {
  const endpoint = buildLangPath(
    lang,
    `/categories/${slug}/books/cards?page=${page}&limit=${limit}`
  );
  return httpGet<CategoryBookCardsResponse>(endpoint, {
    language: lang,
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

/**
 * Get public category/genre/collection listing for catalog sidebar / homepage.
 *
 * `page`/`limit` появились вместе со снятием безъязыкого `GET /categories`
 * (`LEGACY-387`): карта сайта обходит каталог страницами, и без них ей пришлось
 * бы остаться на снимаемом адресе. Умолчания не заданы нарочно — их задаёт сервер
 * (`PublicCategoriesQueryDto`: 50 на страницу, потолок 200), и дублировать их здесь
 * значило бы завести второе место, где они живут.
 */
export const getPublicCategories = async (
  lang: SupportedLang,
  type?: 'category' | 'genre' | 'collection',
  params: { page?: number; limit?: number } = {}
): Promise<PaginatedResult<CategoryListItem>> => {
  const queryParams = new URLSearchParams();
  if (type) queryParams.append('type', type);
  if (params.page !== undefined) queryParams.append('page', String(params.page));
  if (params.limit !== undefined) queryParams.append('limit', String(params.limit));
  const endpoint = buildLangPath(lang, `/categories?${queryParams.toString()}`);
  return httpGet<PaginatedResult<CategoryListItem>>(endpoint, {
    language: lang,
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

/**
 * Get compact paginated book cards for a tag.
 *
 * Uses new compact endpoint that returns BookCardDto[] instead of full BookOverview[].
 * Server-side max limit = 48.
 */
export const getTagBookCards = async (
  lang: SupportedLang,
  slug: string,
  page = 1,
  limit = 24
): Promise<TagBookCardsResponse> => {
  const endpoint = buildLangPath(lang, `/tags/${slug}/books/cards?page=${page}&limit=${limit}`);
  return httpGet<TagBookCardsResponse>(endpoint, {
    language: lang,
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

/**
 * Category/genre/collection tree with children, for server rendering.
 *
 * The overview pages used to fetch this from the browser, which meant their
 * server HTML contained no links to any term — every taxonomy page in the
 * sitemap was reachable only by executing JavaScript (rule 7.6). `/categories/tree`
 * is not language-prefixed; it takes `?lang=`.
 */
export const getPublicCategoriesTree = async (
  lang: SupportedLang,
  type?: 'category' | 'genre' | 'collection'
): Promise<PaginatedResult<CategoryTree>> => {
  const params = new URLSearchParams({ lang });
  if (type) params.append('type', type);
  return httpGet<PaginatedResult<CategoryTree>>(`/categories/tree?${params.toString()}`, {
    language: lang,
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

/**
 * Get public tags listing for homepage.
 */
export const getPublicTags = async (
  lang: SupportedLang,
  params: { page?: number; limit?: number } = {}
): Promise<PaginatedResult<TagListItem>> => {
  const { page = 1, limit = 50 } = params;
  const queryParams = new URLSearchParams({ page: String(page), limit: String(limit) });
  const endpoint = buildLangPath(lang, `/tags?${queryParams.toString()}`);
  return httpGet<PaginatedResult<TagListItem>>(endpoint, {
    language: lang,
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

/**
 * Get SEO data for entity
 *
 * @param lang - Language
 * @param type - Entity type (book, page, category, tag)
 * @param id - Entity ID
 * @returns SEO data
 *
 * @example
 * ```ts
 * const seo = await resolveSeo('en', 'book', 'uuid-here');
 * ```
 */
export const resolveSeo = async (
  lang: SupportedLang,
  type: 'book' | 'page' | 'category' | 'tag' | 'catalog' | 'genre' | 'collection',
  id: string
): Promise<SeoResolveResponse> => {
  const endpoint = buildLangPath(lang, `/seo/resolve`);
  const params = new URLSearchParams({ type, id });

  return httpGet<SeoResolveResponse>(`${endpoint}?${params.toString()}`, {
    language: lang,
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

/**
 * Get public author detail by slug
 */
export const getPublicAuthorBySlug = async (
  lang: SupportedLang,
  slug: string
): Promise<PublicAuthorDetail> => {
  const endpoint = buildLangPath(lang, `/authors/${slug}`);
  return httpGet<PublicAuthorDetail>(endpoint, {
    language: lang,
    next: { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

/** Параметры публичного списка авторов. Совпадают с `PublicAuthorsQueryDto` на бэкенде. */
export type PublicAuthorsParams = {
  page?: number;
  limit?: number;
  /** Подстрока имени на языке пути, регистр не важен. */
  search?: string;
  /** Одна буква алфавита языка страницы либо `#`. */
  letter?: string;
  sort?: 'name' | 'books';
  /**
   * Отбросить авторов без опубликованных книг.
   *
   * ⚠️ Просит его тот, кому он нужен, — хаб. Главная и карта сайта ходят без него
   * и фильтруют сами (`isAuthorLinkable`): у `booksCount` есть история, когда он
   * был нулём у всех авторов разом, и фильтр по умолчанию опустошил бы три
   * страницы одновременно.
   */
  hasBooks?: boolean;
};

/**
 * Get public list of authors.
 *
 * ⚠️ У этой функции три читателя: хаб авторов, блок авторов на главной
 * (`app/[lang]/page.tsx:107`) и две ветки карты сайта
 * (`app/sitemaps/[filename]/route.ts`). Меняешь её — смотри на всех троих.
 *
 * Потолок `limit` на бэкенде — 100, и превышение отдаёт 400, а не усечение:
 * молча урезанный список ломает hreflang авторских страниц, а отказ читается
 * как «язык неизвестен» и альтернативы сохраняет. Кому нужен весь список,
 * листает через `fetchAllPages`.
 */
export const getPublicAuthors = async (
  lang: SupportedLang,
  params: PublicAuthorsParams = {}
): Promise<PaginatedResult<AuthorListItem>> => {
  const { page = 1, limit = 50, search, letter, sort, hasBooks } = params;
  const queryParams = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  // Пустые значения не отправляем: с `forbidNonWhitelisted` на бэкенде лишний
  // параметр — это 400, а `?search=` без значения фильтровал бы по пустой строке.
  if (search) queryParams.append('search', search);
  if (letter) queryParams.append('letter', letter);
  if (sort) queryParams.append('sort', sort);
  if (hasBooks) queryParams.append('hasBooks', 'true');

  const endpoint = buildLangPath(lang, `/authors?${queryParams.toString()}`);
  // `language` и `revalidate` тут не было, в отличие от всех соседних выборок:
  // без первого не уходит `Accept-Language`, без второго ответ застывает
  // с данными времени сборки. Карту сайта это не задевает — у её маршрута
  // объявлен `fetchCache = 'force-no-store'`.
  // Поиск мимо кэша данных. Строка поиска — произвольный ввод до ста знаков,
  // и каждая её вариация стала бы отдельным ключом и отдельным файлом в
  // `.next/cache/fetch-cache`, у которого нет лимита по диску: обход по
  // случайным `?search=` раздул бы кэш контейнера. Странице поиска кэш всё
  // равно ничего не даёт — она `noindex`.
  return httpGet<PaginatedResult<AuthorListItem>>(endpoint, {
    language: lang,
    next: search ? { revalidate: 0 } : { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};

/**
 * Буквы алфавитного указателя авторов и число авторов под каждой.
 *
 * Алфавит приходит целиком, вместе с буквами, под которыми ноль: погашенную
 * букву рисует указатель, а знать состав алфавита пяти языков ему для этого
 * не нужно. Счётчики уже отфильтрованы «только с книгами» — тем же правилом,
 * которым отфильтрована сетка, иначе буква говорила бы одно, а карточки другое.
 */
export const getAuthorLetters = async (
  lang: SupportedLang,
  search?: string
): Promise<PaginatedResult<AuthorLetter>> => {
  const query = search ? `?search=${encodeURIComponent(search)}` : '';
  const endpoint = buildLangPath(lang, `/authors/letters${query}`);
  return httpGet<PaginatedResult<AuthorLetter>>(endpoint, {
    language: lang,
    next: search ? { revalidate: 0 } : { revalidate: PUBLIC_REVALIDATE_SECONDS },
  });
};
