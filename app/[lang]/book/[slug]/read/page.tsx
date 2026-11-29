import { redirect } from 'next/navigation';
import { pickWorldPageVersion, worldPageSlug } from '@/lib/seo/book-world';
import { resolveBookForSubroute } from '@/lib/utils/book-route-guard';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { Metadata } from 'next';
import {
  chapterFromSearchParams,
  paragraphFromSearchParams,
  readerChapterQuery,
} from './chapterParam';
import { loadLinkEntities } from '../worldLinks';
import ReaderClient from './ReaderClient';
import { readerWorldOf } from './readerWorld';

export const metadata: Metadata = {
  robots: 'noindex, follow',
};

type Props = {
  params: Promise<{ lang: string; slug: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Адрес читалки книги; `chapter` - номер главы из ссылки «глава N», `paragraph` - абзац сцены
 * (`?chapter=N&p=K`, `F08-10a`): редирект на канонический слаг или по истории слагов их не теряет
 * (решение арбитра `F03 | F03-3`, В2). Остальная строка запроса не переносится, номера - только
 * прошедшие `parseOrdinal`; абзац без главы не переносится.
 */
const readUrl =
  (lang: string, chapter: number | null = null, paragraph: number | null = null) =>
  (bookSlug: string) =>
    `/${lang}/book/${bookSlug}/read${chapter === null ? '' : readerChapterQuery(chapter, paragraph)}`;

export default async function Page({ params, searchParams }: Props) {
  const { lang, slug } = await params;
  const supportedLang = lang as SupportedLang;
  const search = (await searchParams) ?? {};
  const chapter = chapterFromSearchParams(search);
  const paragraph = paragraphFromSearchParams(search);

  // 🔴 Книгу, которой нет, читалка до 06.09.2026 не отличала от книги без текстовой
  // версии: серверных запросов здесь не было ни одного, любой отказ бутстрапа
  // доезжал до клиента и показывался тем же экраном при HTTP 200 (LEGACY-084).
  // Снять этот запрос ради скорости открытия — значит вернуть soft-404 обратно:
  // статус ответа задаётся здесь и больше нигде.
  const book = await resolveBookForSubroute(supportedLang, slug, readUrl(lang, chapter, paragraph));

  // 🔴 307, а не 308 (решение арбитра 06.09.2026). Канонический слаг здесь —
  // не свойство адреса, а результат разбора языка по набору опубликованных
  // версий: тот же адрес обязан вести в разные места у разных читателей и после
  // снятия публикации. Бессрочно кэшированный браузером 308 закрепил бы один
  // ответ, и кодом его уже не отозвать. 308 остаётся только истории слагов.
  if (book.slug && book.slug !== slug) {
    redirect(readUrl(lang, chapter, paragraph)(book.slug));
  }

  // Мир книги языка страницы (`F08-14`): тот же публичный список без токена, что у перелинковки.
  // Отказ, 404 и 451 списка - `[]`: читалка открывается без подчёркиваний, как до пачки.
  // Только когда версия мира языка страницы - та самая текстовая версия, что читалка покажет: иначе
  // («к главе N» по номерам другой версии, текст другого языка без версии этого) подчёркиваний нет.
  const pageWorldVersion = pickWorldPageVersion(book, supportedLang);
  const worldVersion =
    pageWorldVersion && pageWorldVersion.id === book.versionIds?.text ? pageWorldVersion : null;
  const worldEntities = await loadLinkEntities(worldVersion);
  const world = worldVersion
    ? readerWorldOf(
        supportedLang,
        worldVersion.id,
        worldPageSlug(worldVersion, book, slug),
        worldEntities
      )
    : null;

  // `book.slug || slug`: проверка выше уже считает поле ненадёжным, и уезжать
  // в клиент оно должно с тем же допущением — иначе `undefined` ушёл бы
  // в `/books/undefined/reader-bootstrap` и в кнопку «назад».
  return (
    <ReaderClient
      params={{ lang, slug: book.slug || slug }}
      hasTextVersion={Boolean(book.versionIds?.text)}
      world={world}
    />
  );
}
