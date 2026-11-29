/**
 * React Query hooks for public endpoints
 *
 * Provides typed hooks for working with public data
 * with automatic caching via React Query.
 */

import { useQuery, type UseQueryOptions, type UseQueryResult } from '@tanstack/react-query';
import * as publicApi from '@/api/endpoints/public';
import { queryKeys, staleTimeConfig } from '@/lib/queryClient';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { ApiError } from '@/types/api';
import type {
  BookCardModel,
  BookListItem,
  BookOverview,
  PageResponse,
  CategoryBooksResponse,
  TagBooksResponse,
  SeoResolveResponse,
  ChapterDetail,
  PaginatedResult,
  TagListItem,
  ReaderBootstrapResponse,
  BookWorldEntityResponse,
} from '@/types/api-schema';

/**
 * Hook for getting book overview
 *
 * @param lang - Language
 * @param slug - Book slug
 * @param options - React Query options
 * @returns Query result with book data
 *
 * @example
 * ```tsx
 * function BookPage({ lang, slug }: Props) {
 *   const { data: book, isLoading, error } = useBookOverview(lang, slug);
 *
 *   if (isLoading) return <Spinner />;
 *   if (error) return <Error message={toUserMessage(error)} />;
 *   if (!book) return null;
 *
 *   return <BookDetails book={book} />;
 * }
 * ```
 */
export const useBookOverview = (
  lang: SupportedLang,
  slug: string,
  options?: Omit<UseQueryOptions<BookOverview, ApiError>, 'queryKey' | 'queryFn'>
): UseQueryResult<BookOverview, ApiError> => {
  return useQuery<BookOverview, ApiError>({
    queryKey: queryKeys.bookOverview(lang, slug),
    queryFn: () => publicApi.getBookOverview(lang, slug),
    staleTime: staleTimeConfig.public,
    ...options,
  });
};

/**
 * Hook for getting CMS page
 *
 * @param lang - Language
 * @param slug - Page slug
 * @param options - React Query options
 * @returns Query result with page data
 *
 * @example
 * ```tsx
 * function CMSPage({ lang, slug }: Props) {
 *   const { data: page, isLoading, error } = usePage(lang, slug);
 *
 *   if (isLoading) return <Spinner />;
 *   if (error) return <Error message={toUserMessage(error)} />;
 *   if (!page) return null;
 *
 *   return <PageContent page={page} />;
 * }
 * ```
 */
export const usePage = (
  lang: SupportedLang,
  slug: string,
  options?: Omit<UseQueryOptions<PageResponse, ApiError>, 'queryKey' | 'queryFn'>
): UseQueryResult<PageResponse, ApiError> => {
  return useQuery<PageResponse, ApiError>({
    queryKey: queryKeys.page(lang, slug),
    queryFn: () => publicApi.getPage(lang, slug),
    staleTime: staleTimeConfig.public,
    ...options,
  });
};

/**
 * Hook for getting category books
 *
 * @param lang - Language
 * @param slug - Category slug
 * @param page - Page number
 * @param limit - Limit per page
 * @param options - React Query options
 * @returns Query result with category books
 *
 * @example
 * ```tsx
 * function CategoryPage({ lang, slug }: Props) {
 *   const { data, isLoading } = useCategoryBooks(lang, slug, 1, 20);
 *
 *   if (isLoading) return <Spinner />;
 *   if (!data) return null;
 *
 *   return (
 *     <>
 *       <h1>{data.category.name}</h1>
 *       <BookGrid books={data.data} />
 *     </>
 *   );
 * }
 * ```
 */
export const useCategoryBooks = (
  lang: SupportedLang,
  slug: string,
  page?: number,
  limit?: number,
  options?: Omit<UseQueryOptions<CategoryBooksResponse, ApiError>, 'queryKey' | 'queryFn'>
): UseQueryResult<CategoryBooksResponse, ApiError> => {
  return useQuery<CategoryBooksResponse, ApiError>({
    queryKey: queryKeys.categoryBooks(lang, slug, page, limit),
    queryFn: () => publicApi.getCategoryBooks(lang, slug, page, limit),
    staleTime: staleTimeConfig.catalog,
    ...options,
  });
};

/**
 * Hook for getting tag books
 *
 * @param lang - Language
 * @param slug - Tag slug
 * @param page - Page number
 * @param limit - Limit per page
 * @param options - React Query options
 * @returns Query result with tag books
 *
 * @example
 * ```tsx
 * function TagPage({ lang, slug }: Props) {
 *   const { data, isLoading } = useTagBooks(lang, slug, 1, 20);
 *
 *   if (isLoading) return <Spinner />;
 *   if (!data) return null;
 *
 *   return (
 *     <>
 *       <h1>#{data.tag.name}</h1>
 *       <BookGrid books={data.data} />
 *     </>
 *   );
 * }
 * ```
 */
export const useTagBooks = (
  lang: SupportedLang,
  slug: string,
  page?: number,
  limit?: number,
  options?: Omit<UseQueryOptions<TagBooksResponse, ApiError>, 'queryKey' | 'queryFn'>
): UseQueryResult<TagBooksResponse, ApiError> => {
  return useQuery<TagBooksResponse, ApiError>({
    queryKey: queryKeys.tagBooks(lang, slug, page, limit),
    queryFn: () => publicApi.getTagBooks(lang, slug, page, limit),
    staleTime: staleTimeConfig.catalog,
    ...options,
  });
};

/**
 * Hook for getting SEO data
 *
 * @param lang - Language
 * @param type - Entity type
 * @param id - Entity ID
 * @param options - React Query options
 * @returns Query result with SEO data
 *
 * @example
 * ```tsx
 * function BookMeta({ lang, bookId }: Props) {
 *   const { data: seo } = useSeoResolve(lang, 'book', bookId);
 *
 *   return (
 *     <Head>
 *       <title>{seo?.title}</title>
 *       <meta name="description" content={seo?.description} />
 *     </Head>
 *   );
 * }
 * ```
 */
export const useSeoResolve = (
  lang: SupportedLang,
  type: 'book' | 'page' | 'category' | 'tag',
  id: string,
  options?: Omit<UseQueryOptions<SeoResolveResponse, ApiError>, 'queryKey' | 'queryFn'>
): UseQueryResult<SeoResolveResponse, ApiError> => {
  return useQuery<SeoResolveResponse, ApiError>({
    queryKey: queryKeys.seoResolve(lang, type, id),
    queryFn: () => publicApi.resolveSeo(lang, type, id),
    staleTime: staleTimeConfig.seo,
    ...options,
  });
};

/**
 * Hook for getting public chapters of a book version
 *
 * @param versionId - Book version ID
 * @param options - React Query options
 * @returns Query result with chapters list
 */
export const usePublicChapters = (
  versionId: string,
  options?: Omit<UseQueryOptions<PaginatedResult<ChapterDetail>, ApiError>, 'queryKey' | 'queryFn'>
): UseQueryResult<PaginatedResult<ChapterDetail>, ApiError> => {
  return useQuery<PaginatedResult<ChapterDetail>, ApiError>({
    queryKey: ['publicChapters', versionId],
    queryFn: () => publicApi.getPublicChapters(versionId),
    staleTime: staleTimeConfig.public,
    enabled: !!versionId,
    ...options,
  });
};

/**
 * Сущность мира книги для карточки читалки (`F08-14`): запрос только по нажатию на имя
 * (`enabled` - ключ выбран), кэш по версии и ключу - повторное нажатие на того же героя без сети.
 */
export const useReaderWorldEntity = (
  versionId: string,
  key: string | null
): UseQueryResult<BookWorldEntityResponse, ApiError> =>
  useQuery<BookWorldEntityResponse, ApiError>({
    queryKey: queryKeys.readerWorldEntity(versionId, key),
    queryFn: () => publicApi.getReaderWorldEntity(versionId, key ?? ''),
    staleTime: staleTimeConfig.public,
    enabled: !!versionId && !!key,
    retry: false,
  });

/**
 * Hook for getting reader bootstrap info in a single request.
 */
export const useReaderBootstrap = (
  lang: SupportedLang,
  slug: string,
  userId?: string,
  options?: Omit<UseQueryOptions<ReaderBootstrapResponse, ApiError>, 'queryKey' | 'queryFn'>
): UseQueryResult<ReaderBootstrapResponse, ApiError> => {
  return useQuery<ReaderBootstrapResponse, ApiError>({
    // `userId` stays part of the key but not of the request: the server takes
    // the reader from the token (`LEGACY-088`), while the key must still tell
    // sessions apart — otherwise one user's progress would outlive the next
    // user's sign-in inside the React Query cache.
    queryKey: ['readerBootstrap', lang, slug, userId],
    queryFn: () => publicApi.getReaderBootstrap(lang, slug),
    staleTime: staleTimeConfig.public,
    enabled: !!slug,
    ...options,
  });
};

/**
 * Hook for getting public list of all books with pagination
 */
export const usePublicBooks = (
  lang: SupportedLang,
  params: { page?: number; limit?: number } = {},
  options?: Omit<UseQueryOptions<PaginatedResult<BookListItem>, ApiError>, 'queryKey' | 'queryFn'>
): UseQueryResult<PaginatedResult<BookListItem>, ApiError> => {
  return useQuery<PaginatedResult<BookListItem>, ApiError>({
    queryKey: queryKeys.publicBooks(lang, params),
    queryFn: () => publicApi.getPublicBooks(lang, params),
    staleTime: staleTimeConfig.public,
    ...options,
  });
};

/**
 * Hook for getting public tags listing.
 *
 * Uses localized /:lang/tags endpoint with language header,
 * returns TagListItem[] (id, name, slug, booksCount, translations).
 */
export const usePublicTags = (
  lang: SupportedLang,
  params: { page?: number; limit?: number } = {},
  options?: Omit<UseQueryOptions<PaginatedResult<TagListItem>, ApiError>, 'queryKey' | 'queryFn'>
): UseQueryResult<PaginatedResult<TagListItem>, ApiError> => {
  return useQuery<PaginatedResult<TagListItem>, ApiError>({
    queryKey: queryKeys.publicTags(lang, params),
    queryFn: () => publicApi.getPublicTags(lang, params),
    staleTime: staleTimeConfig.catalog,
    ...options,
  });
};

/** Страница догрузки «Показать все»: потолок `/books/cards` — 48 (`book-cards-query.dto.ts`). */
const AUTHOR_ALL_BOOKS_PAGE_SIZE = 48;

/**
 * Все книги автора для «Показать все» на его странице (F02-3): страницы `/books/cards` по 48,
 * число страниц — от `total` страницы (решение арбитра 15.10.2026, `F02 | F02-3`, Р2). Ответ
 * насчитал книг больше, чем покрывают страницы (опубликовали новую, пока страница в ISR), —
 * догружаются недостающие страницы. Упала хоть одна — ошибка целиком: неполный список
 * не выдаётся за полный. `total` в ключе: другой счёт — другой набор страниц. Запрос — по нажатию.
 */
export const useAuthorAllBookCards = (
  lang: SupportedLang,
  slug: string,
  total: number,
  enabled: boolean
): UseQueryResult<BookCardModel[], ApiError> => {
  return useQuery<BookCardModel[], ApiError>({
    queryKey: queryKeys.authorAllBookCards(lang, slug, total),
    queryFn: async () => {
      const fetchPages = (from: number, to: number) =>
        Promise.all(
          Array.from({ length: to - from + 1 }, (_, index) =>
            publicApi.getAuthorBookCards(lang, slug, from + index, AUTHOR_ALL_BOOKS_PAGE_SIZE)
          )
        );
      const pages = Math.max(1, Math.ceil(total / AUTHOR_ALL_BOOKS_PAGE_SIZE));
      const responses = await fetchPages(1, pages);
      const actualPages = Math.ceil(
        (responses[0]?.pagination.total ?? 0) / AUTHOR_ALL_BOOKS_PAGE_SIZE
      );
      if (actualPages > pages) responses.push(...(await fetchPages(pages + 1, actualPages)));
      return responses.flatMap((response) => response.items);
    },
    enabled,
    staleTime: staleTimeConfig.catalog,
    retry: false,
  });
};
