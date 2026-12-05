/**
 * Types for Books endpoints
 *
 * Books, versions, book containers
 */

import type { BookOverviewWorldKey } from './book-world';
import type { Category } from './categories';
import type { Chapter } from './chapters';
import type { ISODate, PublicationStatus, SupportedLang, UUID, VersionType } from './common';
import type { EditorialFaqItem } from './faq';
import type { SeoData } from './pages';
import type { Tag } from './tags';

/**
 * Book version preview
 */
export interface VersionPreview {
  id: UUID;
  type: VersionType;
  slug?: string | null;
  title?: string;
  author?: string;
  language?: SupportedLang;
  coverImageUrl?: string;
  coverUrl?: string; // Alias for backward compatibility
  isFree: boolean;
  status?: PublicationStatus;
  chaptersCount?: number;
  duration?: number; // In seconds for audio
  originalLanguage?: string | null;
  copyrightStatus?: string | null;
  authorPageUrl?: string | null;
  /**
   * Настоящий `AuthorTranslation.slug` для публичного адреса автора (LEGACY-006).
   *
   * 🔴 `null`, когда у версии нет ключа автора **или нет перевода на её язык**.
   * Фолбэка на английский нет намеренно: страница автора ищет строго парой «слаг + язык»
   * и при промахе отдаёт 404, то есть `en`-слаг под `/ru` — гарантированно битый адрес.
   * Собирать слаг из `author` **нельзя**: он бывает транслитерацией («Сунь-цзы» лежит
   * под `sun-czy`). При `null` имя автора показывается текстом, без ссылки.
   */
  authorSlug?: string | null;
  characters?: { name: string; description?: string }[] | null;
  quotes?: { text: string; author?: string }[] | null;
  faq?: { question: string; answer: string }[] | null;
  /**
   * Блок «Вопросы о книге» (F09-7): пары `FaqItem` со статусом `read`, по порядку, не больше 12; пустой
   * массив, когда их нет. Ручка обзора книги отдаёт его у каждой версии; это не Json-поле `faq` выше.
   */
  editorialFaq?: EditorialFaqItem[];
  themes?: string[] | null;
  alternativeTitles?: string[] | null;
  shortDescription?: string | null;
  summaryShort?: string | null;
  symbols?: { title: string; description: string }[] | null;
  coverAlt?: string | null;
  originalTitle?: string | null;
  /**
   * Переводчики текста книги (роль `TRANSLATOR`), не больше 10, по порядку показа, без повторов.
   * Имя на языке запроса (`:lang`), без перевода имени - `canonicalName`. Пустой массив, когда их нет.
   */
  translators: { name: string }[];
  /**
   * Счётчики содержимого версии: ручка обзора книги отдаёт их у каждой версии
   * (`_count.chapters/audioChapters/summaries/analyses`). В других ответах с этим типом их нет.
   */
  _count?: {
    chapters: number;
    audioChapters: number;
    summaries: number;
    /**
     * Анализ с заполненным ядром (F03): 0 или 1. Не считается при блоке окончённой претензии на весь
     * мир; блок по одной стране не обнуляет (F03 D8) - в стране блока страницу закрывает middleware.
     */
    analyses: number;
    /**
     * Разделы пересказа, открытые читателю (F04): у полного пересказа есть текст и версию не закрывает
     * окончённая претензия ни в одной стране. Только в обзоре книги; до выката бэкенда поля нет.
     */
    summarySections?: number;
    /**
     * Публичные сущности мира книги (F08-1, `isListed`). До выката бэкенда поля нет.
     */
    worldEntities?: number;
  };
  /**
   * Публичные сущности мира книги этой версии (F08-1): ключ, тип, имя, `isIndexable`. Только
   * в обзоре книги; до выката бэкенда поля нет.
   */
  worldKeys?: BookOverviewWorldKey[];
}

/**
 * Compact book card model for lists/recommendations.
 *
 * Contains only the fields required by the BookCard component.
 * Intentionally does NOT include versions[], _count, tags, categories,
 * translations, description, JSON content fields, SEO, etc.
 *
 * `id` is the canonical Book.id (bookId), used for deduplication, ratings and relations.
 * `slug` is the BookVersion.slug for the requested :lang.
 * `authorSlug` is null when authorId is null (legacy data), and — since 19.09.2026,
 * `LEGACY-006` — also when the author has no translation in the requested language:
 * the English fallback was removed because the author page matches strictly on the
 * (slug, language) pair. Render the name as plain text then; do NOT generate from display name.
 */
export interface BookCardModel {
  id: UUID;
  slug: string;
  title: string;
  author: string;
  authorSlug: string | null;
  coverImageUrl: string | null;
  rating: number | null;
  ratingsCount: number;
  hasText: boolean;
  hasAudio: boolean;
  /** Есть пересказ этой версии: карточка «Похожие пересказы» ведёт на `/book/{slug}/summary`. */
  hasSummary: boolean;
  publishedAt: ISODate | null;
  /** Stable category IDs attached to this book (for homepage category-based filtering). */
  categoryIds: string[];
}

/**
 * Related books response: same-author cards + similar-by-category cards.
 */
export interface RelatedBooksResponse {
  sameAuthor: BookCardModel[];
  similar: BookCardModel[];
}

/**
 * Paginated compact book cards response (homepage / catalog / author).
 */
export interface BookCardsResponse {
  items: BookCardModel[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

/**
 * Book overview information
 */
/** Заголовок и описание одной ветки обзора (`BookOverviewSeoEntryDto`). */
export interface BookOverviewSeoEntry {
  metaTitle?: string | null;
  metaDescription?: string | null;
}

export interface BookOverview {
  id: UUID;
  slug: string;
  /**
   * `Book.slug` самой книги (`LEGACY-472`). Версия без своего слага адресуется им: канонический
   * адрес и `@id` книги в разметке бэкенда - `version.slug || bookSlug`. `slug` выше бывает
   * слагом версии другого языка. Необязательное - ответ бэкенда до выката поля его не несёт.
   */
  bookSlug?: string | null;
  title: string;
  author: string;
  /**
   * Настоящий `AuthorTranslation.slug` для публичного адреса автора (LEGACY-006).
   *
   * 🔴 `null`, когда у версии нет ключа автора **или нет перевода на её язык**.
   * Фолбэка на английский нет намеренно: страница автора ищет строго парой «слаг + язык»
   * и при промахе отдаёт 404, то есть `en`-слаг под `/ru` — гарантированно битый адрес.
   * Собирать слаг из `author` **нельзя**: он бывает транслитерацией («Сунь-цзы» лежит
   * под `sun-czy`). При `null` имя автора показывается текстом, без ссылки.
   */
  authorSlug?: string | null;
  description?: string;
  coverUrl?: string;
  coverImageUrl?: string;
  /** `null`, когда оценок нет: сервис отдаёт `ratings.get(bookId) ?? null`. */
  rating?: number | null;
  publicationYear?: number | null;
  firstPublishedYear?: number | null;
  editionPublishedYear?: number | null;
  language?: SupportedLang;
  categories: Category[];
  tags: Tag[];
  primaryCategoryId?: string | null;
  primaryCategory?: Category | null;
  versions: VersionPreview[];
  createdAt: ISODate;
  updatedAt: ISODate;
  versionIds?: {
    text?: string | null;
    audio?: string | null;
  };
  hasText?: boolean;
  hasAudio?: boolean;
  hasSummary?: boolean;
  /**
   * Только заголовок и описание на каждую ветку: ручка обзора отдаёт
   * `BookOverviewSeoEntryDto` (`metaTitle`, `metaDescription`), а не запись SEO целиком.
   */
  seo?: {
    main?: BookOverviewSeoEntry | null;
    read?: BookOverviewSeoEntry | null;
    listen?: BookOverviewSeoEntry | null;
    summary?: BookOverviewSeoEntry | null;
  } | null;
}

/**
 * Book version
 */
export interface BookVersion {
  id: UUID;
  bookId: UUID;
  type: VersionType;
  title?: string;
  description?: string;
  isFree: boolean;
  status: PublicationStatus;
  /** Optional preview audio MediaAsset id (audio versions). See contract §5. */
  previewMediaId?: UUID | null;
  chapters: Chapter[];
  createdAt: ISODate;
  updatedAt: ISODate;
}

/**
 * Detailed book version information (for admin panel)
 */
export interface BookVersionDetail {
  id: UUID;
  bookId: UUID;
  /** Только `GET /admin/versions/{id}`: остальные маршруты версии слаг книги не собирают. */
  bookSlug?: string;
  /** Слаг этой языковой версии (`BookVersion.slug`); `null`, пока версии его не задали. */
  slug: string | null;
  language: SupportedLang;
  title: string;
  author: string;
  description?: string;
  coverImageUrl?: string;
  type: VersionType;
  isFree: boolean;
  status: PublicationStatus;
  /** Приходит всегда; `null` у неопубликованной версии (колонка `DateTime?`). */
  publishedAt?: ISODate | null;
  referralUrl?: string | null;
  /** Optional preview audio MediaAsset id (audio versions). See contract §5. */
  previewMediaId?: UUID | null;
  /** ID основной категории книги для хлебных крошек */
  primaryCategoryId?: UUID | null;
  firstPublishedYear?: number | null;
  editionPublishedYear?: number | null;
  originalLanguage?: string | null;
  copyrightStatus?: string | null;
  authorPageUrl?: string | null;
  authorId?: UUID | null;
  characters?: { name: string; description: string }[] | null;
  quotes?: { text: string; author?: string }[] | null;
  faq?: { question: string; answer: string }[] | null;
  themes?: string[] | null;
  originalTitle?: string | null;
  alternativeTitles?: string[] | null;
  shortDescription?: string | null;
  summaryShort?: string | null;
  symbols?: { title: string; description: string }[] | null;
  coverAlt?: string | null;
  /** SEO metadata (full SEO entity) */
  seo?: SeoData | null;
  /** Attached categories */
  categories?: Category[];
  /** Attached tags */
  tags?: Tag[];
  /** Phase 8: Rights content hash */
  rightsContentHash?: string | null;
  rightsContentHashAlgorithmVersion?: string | null;
  rightsContentHashCalculatedAt?: string | null;
  rightsRecheckRequired?: boolean;
  rightsStaleDetectedAt?: string | null;
  rightsStaleReasonCode?: string | null;
  rightsStaleReasonRu?: string | null;
  createdAt: ISODate;
  updatedAt: ISODate;
}

/**
 * Request to create a new book version
 */
export interface CreateBookVersionRequest {
  /** Book version language */
  language: SupportedLang;
  /**
   * Localized slug for the book version: `^[a-z0-9]+(?:-[a-z0-9]+)*$`, at most 100 chars (400 otherwise).
   * 400 also when it is another version's slug in this language or another book's address,
   * current or old (`LEGACY-437`).
   */
  slug?: string;
  /** Book title */
  title: string;
  /** Book author */
  author: string;
  /** Book description: optional at creation, required to publish */
  description?: string;
  /** Book cover URL: optional at creation, required to publish; `""` or absolute http(s) (400 otherwise) */
  coverImageUrl?: string;
  /** Version type (text, audio, or referral) */
  type: VersionType;
  /** Whether version is free */
  isFree: boolean;
  /** URL for referral links (optional): absolute http(s) only (400 otherwise) */
  referralUrl?: string;
  /** ID основной категории книги для хлебных крошек */
  primaryCategoryId?: UUID | null;
  firstPublishedYear?: number | null;
  editionPublishedYear?: number | null;
  originalLanguage?: string | null;
  copyrightStatus?: string | null;
  authorPageUrl?: string | null;
  characters?: { name: string; description: string }[] | null;
  quotes?: { text: string; author?: string }[] | null;
  faq?: { question: string; answer: string }[] | null;
  themes?: string[] | null;
  originalTitle?: string | null;
  alternativeTitles?: string[] | null;
  shortDescription?: string | null;
  summaryShort?: string | null;
  symbols?: { title: string; description: string }[] | null;
  coverAlt?: string | null;
}

/**
 * Request to update book version
 */
export interface UpdateBookVersionRequest {
  /**
   * Localized slug for the book version: `^[a-z0-9]+(?:-[a-z0-9]+)*$`. A changed slug is at most
   * 100 chars (400 otherwise); the stored slug sent unchanged passes at any length. 400 also when
   * it is another version's slug in this language or another book's address, current or old
   * (`LEGACY-437`).
   */
  slug?: string;
  /** Book title */
  title?: string;
  /** Book author */
  author?: string;
  /** Book description: empty string clears it on a draft; a published version keeps its own */
  description?: string;
  /** Book cover URL: empty string clears it on a draft; a published version keeps its own; otherwise absolute http(s) only (400) */
  coverImageUrl?: string;
  /** Version type (text or audio) */
  type?: VersionType;
  /** Whether version is free */
  isFree?: boolean;
  /** URL for referral links: absolute http(s) only (400 otherwise) */
  referralUrl?: string;
  /** Preview audio MediaAsset id (nullable to clear). See contract §5. */
  previewMediaId?: UUID | null;
  /** ID основной категории книги для хлебных крошек */
  primaryCategoryId?: UUID | null;
  firstPublishedYear?: number | null;
  editionPublishedYear?: number | null;
  originalLanguage?: string | null;
  copyrightStatus?: string | null;
  authorPageUrl?: string | null;
  characters?: { name: string; description: string }[] | null;
  quotes?: { text: string; author?: string }[] | null;
  faq?: { question: string; answer: string }[] | null;
  themes?: string[] | null;
  originalTitle?: string | null;
  alternativeTitles?: string[] | null;
  shortDescription?: string | null;
  summaryShort?: string | null;
  symbols?: { title: string; description: string }[] | null;
  coverAlt?: string | null;
}

/**
 * Book summary (пересказ/выжимка) for a specific book version
 */
export interface BookSummaryDetail {
  id: UUID;
  /** Brief overview / summary text */
  summary: string;
  /** В `summary` есть видимый текст (бэкенд, `richHtmlText`): по нему считается `hasSummary`. */
  hasText: boolean;
  /** Analysis / key takeaways */
  /** Колонка `String?`: приходит `null`, а не отсутствие ключа. */
  analysis?: string | null;
  /** Major themes */
  themes?: string | null;
  /**
   * Очень краткий пересказ (F04, rich HTML). Пишется своей ручкой `PUT …/summary/brief`.
   * Необязательный: до выката бэкенда поля в ответе нет.
   */
  brief?: string | null;
  /** В `brief` есть видимый текст: блок «Очень кратко» выводится только тогда. */
  briefHasText?: boolean;
  /** Дата последнего изменения пересказа: подпись «Обновлено» и `dateModified` в разметке. */
  updatedAt: ISODate;
}

/**
 * Request to upsert book summary for a version
 */
export interface UpsertBookSummaryRequest {
  /** Brief overview / summary text */
  summary: string;
  /** Analysis / key takeaways */
  /** Колонка `String?`: приходит `null`, а не отсутствие ключа. */
  analysis?: string;
  /** Major themes */
  themes?: string;
}

/**
 * Что вкладка видела на сервере — query записи анализа и пересказа: `updatedAt` загруженной записи
 * или признак «записи нет». Не совпало — 409 `RECORD_CHANGED`; оба поля сразу — 400.
 */
export interface ExpectedRow {
  expectedUpdatedAt?: string;
  expectedAbsent?: 'true';
}

/** Тело `PUT /versions/{id}/summary/brief`: ключ обязателен, `null` и `""` очищают. */
export interface UpsertBookSummaryBriefRequest {
  brief: string | null;
}

/** Предупреждение записи раздела: раздел сохранён, но ссылки «Читать эту главу» не будет. */
export interface BookSummarySectionWarning {
  code: 'chapter_not_found';
  /** Путь поля: `readerChapter`. */
  path: string;
  message: string;
}

/** Раздел пересказа в оглавлении и в списке админки — без текста (F04). */
export interface BookSummarySectionListItem {
  id: UUID;
  /** Номер раздела = адрес `/summary/{number}`; ставит сервер, подряд с 1. */
  number: number;
  title: string;
  /** Глава читалки для ссылки «Читать эту главу». */
  readerChapter: number | null;
  /** Дата правки текста раздела: её вкладка шлёт в `expectedUpdatedAt`. */
  updatedAt: ISODate;
}

/** `GET /versions/{id}/summary-sections`, а также ответ удаления и перестановки. */
export interface BookSummarySectionList {
  sections: BookSummarySectionListItem[];
}

/** Раздел для админки по `id` (`GET /summary-sections/{id}`). */
export interface BookSummarySectionAdmin extends BookSummarySectionListItem {
  /** Rich HTML. */
  text: string;
  /** Дата адреса раздела: позднейшая из правки текста и смены номера. */
  contentDate: ISODate;
}

/** Публичная страница раздела (`GET /versions/{id}/summary-sections/{number}`). */
export interface BookSummarySectionPage {
  id: UUID;
  number: number;
  title: string;
  text: string;
  readerChapter: number | null;
  readerChapterExists: boolean;
  contentDate: ISODate;
  sections: { number: number; title: string }[];
  briefHasText: boolean;
}

/** Тело добавления раздела: номера нет — его ставит сервер. */
export interface CreateBookSummarySectionRequest {
  title: string;
  text: string;
  readerChapter?: number | null;
}

/**
 * Тело правки раздела по `id`: раздел пишется целиком — `readerChapter` обязателен (`null` снимает связь
 * с главой, без ключа сервер ответит 400); `expectedUpdatedAt` — `updatedAt`, который видела вкладка (иначе 409).
 */
export interface UpdateBookSummarySectionRequest extends CreateBookSummarySectionRequest {
  readerChapter: number | null;
  expectedUpdatedAt: ISODate;
}

/** Ответ добавления раздела. */
export interface BookSummarySectionCreateResponse {
  section: BookSummarySectionAdmin;
  sections: BookSummarySectionListItem[];
  warnings: BookSummarySectionWarning[];
}

/** Ответ правки раздела. */
export interface BookSummarySectionUpdateResponse {
  section: BookSummarySectionAdmin;
  warnings: BookSummarySectionWarning[];
}

/** Тело удаления: `from` — порядок разделов, который видела вкладка (иначе 409). */
export interface DeleteBookSummarySectionRequest {
  sectionId: UUID;
  from: UUID[];
}

/** Тело перестановки: `from` — порядок, который видела вкладка, `to` — новый. */
export interface ReorderBookSummarySectionsRequest {
  from: UUID[];
  to: UUID[];
}

/** Элемент ручки карты разделов `GET /{lang}/summary-sections/sitemap`: версия со своими разделами. */
export interface BookSummarySectionsSitemapItem {
  slug: string;
  sections: { number: number; lastmod: ISODate }[];
}

/**
 * Ответ `GET /{lang}/books/{slug}/reader-bootstrap` - всё, что нужно читалке одним запросом.
 *
 * Переехал из `api/endpoints/public.ts` 10.09.2026.
 */
export interface ReaderBootstrapChapter {
  id: UUID;
  number: number;
  title: string;
  content: string;
}

export interface ReaderBootstrapResponse {
  bookId: string;
  versionId: string;
  slug: string;
  title: string;
  author: string;
  /**
   * Ровно четыре поля: ручка отдаёт `select: { id, number, title, content }`
   * (`books/src/modules/book/dto/reader-bootstrap-response.dto.ts:11-23`). До 10.09.2026 здесь
   * стоял `ChapterDetail`, обещавший вдобавок `versionId`, `createdAt` и `updatedAt`, которых
   * в ответе нет вовсе.
   */
  chapters: ReaderBootstrapChapter[];
  /** Только у владельца токена: анониму ключа нет вовсе. */
  lastProgress?: {
    chapterNumber?: number | null;
    position: number;
  } | null;
}

/**
 * Книга-контейнер в админских и публичных списках.
 *
 * 🔴 Это **не** `BookOverview`. Контейнер выбирается белым списком
 * `PUBLIC_BOOK_SELECT` = `id, slug, createdAt, updatedAt`
 * (`books/src/common/selects/public-book.select.ts`), а `title`, `author`, `language`,
 * `categories` и `tags` живут на `versions[]`. До 10.09.2026 `GET /books`,
 * `GET /books/{id}` и `GET /{lang}/books` были типизованы `BookOverview`, то есть обещали
 * пять полей, которых в ответе нет вовсе.
 */
export interface BookContainerVersion {
  id: UUID;
  bookId: UUID;
  language: SupportedLang;
  status: PublicationStatus;
  type: VersionType;
  title: string;
  author: string;
  authorId?: UUID | null;
  coverImageUrl: string;
  coverAlt?: string | null;
  description: string;
  shortDescription?: string | null;
  slug?: string | null;
  isFree: boolean;
  publishedAt?: ISODate | null;
  createdAt: ISODate;
  updatedAt: ISODate;
}

/** Версия в списке книг: там же приезжают счётчики содержимого и связи тегов. */
export interface BookListVersion extends BookContainerVersion {
  _count: {
    chapters: number;
    audioChapters: number;
    summaries: number;
    /**
     * Анализ с заполненным ядром (F03), правило то же, что в обзоре (блок по одной стране не обнуляет,
     * F03 D8): по нему карта сайта строит адреса анализа.
     */
    analyses: number;
    /** Публичные сущности мира книги (F08-1, `isListed`). До выката бэкенда поля нет. */
    worldEntities?: number;
  };
  tags: { tag: Tag }[];
}

/** Версия в карточке книги: вместо счётчиков приезжают связи категорий и тегов. */
export interface BookDetailVersion extends BookContainerVersion {
  /** Плоский список: ручка карточки разворачивает связь сама. */
  categories: Category[];
  tags: Tag[];
}

/** Элемент ответа `GET /books` и `GET /{lang}/books`. */
export interface BookListItem {
  id: UUID;
  slug: string;
  createdAt: ISODate;
  updatedAt: ISODate;
  rating?: number | null;
  hasText: boolean;
  hasAudio: boolean;
  hasSummary: boolean;
  versions: BookListVersion[];
}

/** Тело ответа `GET /books/{id}`. */
export interface BookDetailResponse {
  id: UUID;
  slug: string;
  createdAt: ISODate;
  updatedAt: ISODate;
  rating?: number | null;
  versions: BookDetailVersion[];
}

/** Ответ `DELETE /books/:id` (`DeleteBookResponseDto` на бэкенде): маршрут отвечает 200 с телом. */
export interface DeleteBookResponse {
  success: boolean;
}

/**
 * Ответ `GET /books/check-slug`. Переехал из `api/endpoints/slug-validation.ts`
 * 26.09.2026 (`LEGACY-183`, `T41`): объявленный в слое вызовов, он был недостижим
 * для слоя 2 `check:type-sync`.
 */
export interface CheckBookSlugResponse {
  exists: boolean;
  suggestedSlug?: string;
  existingBook?: {
    id: string;
    slug: string;
  };
}
