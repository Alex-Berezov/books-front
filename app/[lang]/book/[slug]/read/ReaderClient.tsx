'use client';

import { useSession } from 'next-auth/react';
import { useReaderBootstrap } from '@/api/hooks/usePublic';
import { useImmersiveBody, useReaderDisplay } from '@/components/common/ReaderView';
import { RightsBlockedNotice } from '@/components/common/RightsBlockedNotice';
import { useSmartBack } from '@/components/public/navigation';
import { isRightsBlockedError } from '@/lib/errors';
import { useTranslation } from '@/lib/i18n/useTranslation';
import type { ReaderPageWorld } from './readerWorld';
import type { SupportedLang } from '@/lib/i18n/lang';
import styles from './reader.module.scss';
import { ReaderSession } from './ReaderSession';

type Props = {
  params: { lang: string; slug: string };
  // Есть ли у книги текстовая версия. Знает это серверный `page.tsx` — он и так
  // читает обзор книги, чтобы отдать честный 404 (LEGACY-084), — а `reader-bootstrap`
  // на такой книге отвечает 404 и от настоящего отказа неотличим.
  hasTextVersion?: boolean;
  /** Мир книги языка страницы (`F08-14`): подчёркивания имён и карточка героя; `null` - без них. */
  world?: ReaderPageWorld | null;
};

export default function ReaderClient({ params, hasTextVersion, world }: Props) {
  const { lang, slug } = params;
  const supportedLang = lang as SupportedLang;
  const goBack = useSmartBack(`/${lang}/book/${slug}`);
  const { t } = useTranslation();
  const { data: session, status: sessionStatus } = useSession();
  const userId = session?.user ? (session.user as { id?: string }).id || undefined : undefined;

  // Бутстрап ждёт статус сессии: иначе у вошедшего первым приходит гостевой ответ, а приход
  // `userId` меняет ключ и пересоздаёт сессию читалки - глава из ссылки `?chapter=N` уже снята
  // с адреса и теряется (решение арбитра `T206 | LEGACY-519`, круг 3).
  const sessionPending = sessionStatus === 'loading';
  const {
    data: bootstrapData,
    isLoading: isBootstrapLoading,
    error,
  } = useReaderBootstrap(supportedLang, slug, userId, { enabled: !!slug && !sessionPending });
  // Отключённый запрос не в загрузке - без статуса сессии здесь выпала бы ветка «нет данных».
  // Только пока данных нет: `update()` сессии снова ставит `loading`, и открытая книга
  // уходила бы в скелетон вместе с главой и отложенным сохранением.
  const isLoading = (sessionPending && !bootstrapData) || isBootstrapLoading;
  const versionId = bootstrapData?.versionId || '';
  const hasChapters = (bootstrapData?.chapters?.length ?? 0) > 0;

  // The reader owns the viewport: the public chrome is hidden (LayoutChrome) and the page
  // scroll is locked so only the chapter text scrolls — no second scrollbar hiding the bars.
  const isImmersive = !isRightsBlockedError(error);

  useImmersiveBody(isImmersive);

  // Тема и шрифт к версии не относятся и живут над ключом сессии (решение арбитра `T206 | LEGACY-519`).
  const display = useReaderDisplay();

  // Rights blocking arrives as 451 from the reader-bootstrap request. The reader is never rendered
  // in that case — the visitor gets the explanation instead of a generic loading failure (ADR-012).
  if (isRightsBlockedError(error)) {
    return <RightsBlockedNotice lang={lang} bookSlug={slug} />;
  }

  if (isLoading) {
    return (
      <div className={styles.loadingContainer}>
        <div
          className={styles.skeletonBlock}
          style={{ width: 200, height: 28, marginBottom: 16 }}
        />
        <div
          className={styles.skeletonBlock}
          style={{ width: 120, height: 20, marginBottom: 32 }}
        />
        <div className={styles.skeletonTextLines}>
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className={styles.skeletonBlock}
              style={{ width: '100%', height: 16, marginBottom: 12 }}
            />
          ))}
        </div>
      </div>
    );
  }

  // Отказ загрузки, не являющийся правовой блокировкой (404 на опечатку в слаге,
  // 500 от `reader-bootstrap`), не должен доезжать до ветки пустой книги ниже:
  // для неё оба случая выглядят как `chapters.length === 0`, и читатель не может
  // отличить сломанную загрузку от честно пустой книги (`LEGACY-268`).
  //
  // 🔴 Условие смотрит и на данные. React Query при отказе **пере**запроса
  // сохраняет прежний `data` и одновременно ставит `error`, а перезапрос здесь
  // штатный: `refetchOnReconnect` включён, и `useUpdateTextProgress`
  // обесценивает `readerBootstrap` после каждого сохранения. Голое `if (error)`
  // выбрасывало бы читателя из открытой книги на экран отказа при живом тексте
  // в руках.
  // 🔴 …но у книги без текстовой версии отказ бутстрапа — это ответ, а не поломка.
  // `reader-bootstrap` отдаёт на неё 404, а страница уже поручилась, что книга
  // существует (LEGACY-084), поэтому единственное, чего тут нет, — текста. До
  // разведения этих двух случаев открытая аудиокнига по адресу `/read` показывала
  // «не удалось загрузить, попробуйте позже» — поломку там, где ничего не
  // сломано, — а мягкое `reader.noChapters` было недостижимо вовсе. У плеера тот
  // же случай разведён с самого начала (`player.noChapters` против `chaptersFail`).
  if (error && !hasChapters && hasTextVersion !== false) {
    return (
      <div className={styles.errorContainer}>
        <p className={styles.errorText}>{t('reader.loadError')}</p>
        <button type="button" onClick={goBack} className={styles.secondaryBtn}>
          {t('book.back')}
        </button>
      </div>
    );
  }

  /**
   * Состояние читалки живёт под ключом версии (`LEGACY-519`).
   *
   * 🔴 Бутстрап перезапрашивается и может вернуть другую версию, чем была открыта. Глава,
   * «место восстановлено», отметки выбора и ссылки, отсчёт сохранения относятся к одной версии;
   * без ключа они переживали смену: читалка оставалась на главе из прежней версии, место
   * в новой не восстанавливала и через три секунды писала эту главу поверх сохранённой.
   * Ключ сбрасывает всё разом и не требует списка полей, который забудут дополнить.
   *
   * Настройки текста (тема, шрифт, интервал, подчёркивание имён) держатся выше ключа
   * (`display`) и смену версии переживают. Оглавление и настройки при смене закрываются -
   * принятое окно. Смена владельца прогресса (вход или выход посреди чтения) меняет ключ
   * запроса бутстрапа; ответа под новым ключом в кэше нет - скелетон загрузки размонтирует
   * сессию, и место восстанавливается правилами нового владельца (решение арбитра
   * `T206 | LEGACY-519`, Q2). Ответ уже в кэше и той же версии - сессия остаётся прежней.
   */
  return (
    <ReaderSession
      key={versionId}
      lang={lang}
      slug={slug}
      world={world}
      bootstrapData={bootstrapData}
      versionId={versionId}
      onBack={goBack}
      display={display}
    />
  );
}
