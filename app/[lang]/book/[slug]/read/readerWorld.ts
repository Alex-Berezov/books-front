import { isLinkableEntity } from '@/lib/book-world/link-entities';
import { getWorldStrings } from '@/lib/i18n/worldStrings';
import type { ReaderWorldName } from '@/components/common/ReaderView';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { BookWorldListEntity } from '@/types/api-schema';
import { worldEntityHref } from '../worldLinks';

/** Строка мира читалки: имя для подчёркивания и «Коротко» для карточки героя. */
export interface ReaderPageWorldEntity extends ReaderWorldName {
  short: string | null;
  /** Адрес страницы героя (`worldEntityHref`, одно правило со ссылками страниц); `null` - страницы нет. */
  href: string | null;
}

/**
 * Мир книги языка страницы для читалки (`F08-14`): версия для запроса сущности карточкой, подписи
 * карточки и строки списка с адресами страниц героев.
 */
export interface ReaderPageWorld {
  versionId: string;
  /** «Коротко» и «Путь героя» - те же подписи, что на странице героя (`worldStrings`). */
  labels: { short: string; arc: string };
  entities: ReaderPageWorldEntity[];
}

/**
 * Мир книги для читалки (`F08-14`, `product.md` §12а) из публичного списка - того, что сервер берёт
 * без токена (`loadLinkEntities`): вид редактора сюда не попадает (решение арбитра `F08 | F08-14` Р3).
 * В клиент уходят только поля подчёркивания и карточки. Пары не нужны: они не цель и не помеха
 * (`buildLinkIndex`). «Есть страница» считается здесь, поэтому отметки редактора в клиент не едут.
 * Нет ни одного героя со страницей - мира у читалки нет: подчёркивать нечего.
 */
export function readerWorldOf(
  lang: SupportedLang,
  versionId: string,
  slug: string,
  entities: readonly BookWorldListEntity[]
): ReaderPageWorld | null {
  const rows = entities.filter((e) => e.type !== 'pair');
  const hasPage = (e: BookWorldListEntity) => e.type === 'character' && isLinkableEntity(e);
  if (!rows.some(hasPage)) return null;
  const strings = getWorldStrings(lang);
  return {
    versionId,
    labels: { short: strings.worldShortTitle, arc: strings.worldArcTitle },
    entities: rows.map((e) => ({
      key: e.key,
      name: e.name,
      type: e.type,
      hasCore: hasPage(e),
      forms: e.forms,
      short: hasPage(e) ? e.short : null,
      href: hasPage(e) ? worldEntityHref(lang, slug, e.key) : null,
    })),
  };
}
