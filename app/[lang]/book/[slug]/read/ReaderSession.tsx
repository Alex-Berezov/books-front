'use client';

import { useState, useEffect, useRef, useCallback, useMemo, type FC } from 'react';
import { useRouter } from 'next/navigation';
import { useUpdateTextProgress } from '@/api/hooks/useProgress';
import { ReaderView } from '@/components/common/ReaderView';
import {
  readLocalProgress,
  saveLocalProgress,
  useProgressIdentity,
  useProgressSync,
} from '@/lib/reading-progress';
import type { ReaderPageWorld } from './readerWorld';
import type { ReaderDisplay, ReaderLinkedParagraph } from '@/components/common/ReaderView';
import type { ReaderBootstrapChapter, ReaderBootstrapResponse } from '@/types/api-schema';
import { readerChapterQuery } from './chapterParam';
import { useReaderViewWorld } from './ReaderWorldCard';
import { useLinkedChapter } from './useLinkedChapter';

/**
 * Состояние открытой читалки одной версии книги: глава, восстановление и сохранение места,
 * глава из ссылки, канонический слаг. Живёт под ключом версии в `ReaderClient` (`LEGACY-519`):
 * всё, что относится к версии, добавляется сюда, а не в обёртку, иначе смена версии его
 * не сбросит.
 */
export type ReaderSessionProps = {
  lang: string;
  slug: string;
  world: ReaderPageWorld | null | undefined;
  bootstrapData: ReaderBootstrapResponse | undefined;
  /** Версия, к которой относится всё состояние читалки; пусто - бутстрап не пришёл. */
  versionId: string;
  onBack: () => void;
  display: ReaderDisplay;
};

export const ReaderSession: FC<ReaderSessionProps> = ({
  lang,
  slug,
  world,
  bootstrapData,
  versionId,
  onBack,
  display,
}) => {
  const router = useRouter();
  // Мир со страницы взят по обзору книги (ISR), главы - из свежего бутстрапа: в окне переиздания
  // это разные версии, и «к главе N» считалось бы по чужим главам - тогда подчёркиваний нет.
  const viewWorld = useReaderViewWorld(
    world && world.versionId === bootstrapData?.versionId ? world : null
  );

  const chapters = useMemo(() => bootstrapData?.chapters || [], [bootstrapData]);

  const [currentChapterIndex, setCurrentChapterIndex] = useState(0);
  const [hasRestoredProgress, setHasRestoredProgress] = useState(false);

  const { target: progressTarget, userId: progressOwnerId } = useProgressIdentity();
  const { isSettled } = useProgressSync();

  /**
   * Читатель уже сам выбрал, где находится.
   *
   * 🔴 У вошедшего `isSettled` приходит после слияния, а это до двадцати
   * последовательных запросов. За эти секунды человек успевает перелистнуть
   * главу или выбрать её в оглавлении — и восстановление увело бы его с той
   * страницы, которую он только что открыл руками.
   */
  const hasUserNavigatedRef = useRef(false);

  /**
   * Глава, которая уже записана в хранилище или на сервере.
   *
   * 🔴 Защита от обратной записи того, что только что прочитано. Сценарий:
   * слияние упало на сети, читалка восстановила серверную 5-ю главу, а через три
   * секунды отложенное сохранение шлёт её же обратно. Серверный `updatedAt`
   * становится свежее локального, и следующее слияние считает несведённую 12-ю
   * главу устаревшей и удаляет её. Место читателя не просто не показано — оно стёрто.
   * Заодно уходит бесполезный `PUT` при каждом открытии книги.
   */
  const persistedChapterRef = useRef<number | null>(null);

  /**
   * Глава открыта по ссылке `?chapter=N` (F03-2: ссылки «глава N» со страницы анализа).
   *
   * 🔴 Пока читатель сам не перешёл по главам, место в книге не пишется. Ссылка - это заглянуть
   * в главу, а не переложить закладку: без этого через три секунды отложенное сохранение
   * записало бы главу из ссылки поверх сохранённой двенадцатой, и читатель потерял бы место
   * переходом со страницы анализа. `persistedChapterRef` для этого не подменяется - у него
   * другой смысл («что уже записано»).
   */
  const openedFromLinkRef = useRef(false);
  const [linkedParagraph, setLinkedParagraph] = useState<ReaderLinkedParagraph | null>(null);

  /**
   * Глава из ссылки ставится, как только пришёл список глав (`useLinkedChapter`), - до
   * `isSettled`: ссылка - выбор читателя, а не восстановление. Сохранение по-прежнему открывает
   * восстановление после слияния, а `openedFromLinkRef` держит закладку нетронутой.
   */
  const linkedPlaceRef = useLinkedChapter(chapters, (index, paragraph) => {
    setCurrentChapterIndex(index);
    openedFromLinkRef.current = true;
    // Абзац сцены (`F08-10a`) - вместе с главой, одной фиксацией: прокрутка к нему идёт после
    // прокрутки главы в начало (`ReaderView`).
    const chapterId = chapters[index]?.id;
    if (paragraph !== null && chapterId) setLinkedParagraph({ chapterId, n: paragraph });
  });

  /**
   * Восстановление позиции — ровно один раз за открытие книги.
   *
   * 🔴 Ждём `isSettled`. Пока идёт слияние локального прогресса с серверным,
   * `lastProgress` в бутстрапе — значение, снятое до слияния; восстановиться по
   * нему значит показать не ту главу и через три секунды записать её на сервер
   * поверх правильной.
   *
   * 🔴 `hasRestoredProgress` выставляется во всех исходах, а не только когда
   * прогресс нашёлся: этот же признак разрешает сохранение (см. `saveProgress`),
   * и книга без прогресса иначе никогда бы его не начала копить.
   *
   * 🔴 У вошедшего локальная запись — запасной источник, а не мусор. Слияние
   * могло не пройти (сеть, закрытая на середине очереди вкладка), и тогда на
   * сервере пусто, а место в книге цело только здесь. Открыть такую книгу с
   * первой главы — значит через три секунды закрепить её на сервере и потерять
   * локальную при следующем слиянии.
   */
  useEffect(() => {
    if (hasRestoredProgress || !isSettled || chapters.length === 0 || !versionId) return;

    if (hasUserNavigatedRef.current) {
      setHasRestoredProgress(true);
      return;
    }

    // Глава из ссылки уже стоит (`useLinkedChapter`) и важнее сохранённого места.
    if (openedFromLinkRef.current) {
      setHasRestoredProgress(true);
      return;
    }

    const serverChapterNumber =
      progressTarget === 'server' ? (bootstrapData?.lastProgress?.chapterNumber ?? null) : null;
    // 🔴 Запасной источник фильтруется по владельцу тем же правилом, что
    // и слияние. Без этого на общем компьютере вошедший попадает на главу чужого
    // читателя и через три секунды записывает её в свой аккаунт.
    const chapterNumber =
      serverChapterNumber ??
      readLocalProgress(versionId, progressOwnerId)?.text?.chapterNumber ??
      null;

    if (chapterNumber !== null) {
      const idx = chapters.findIndex((c) => c.number === chapterNumber);
      if (idx !== -1) {
        setCurrentChapterIndex(idx);
        persistedChapterRef.current = chapterNumber;
      }
    }

    setHasRestoredProgress(true);
  }, [
    chapters,
    versionId,
    bootstrapData,
    hasRestoredProgress,
    isSettled,
    progressTarget,
    progressOwnerId,
  ]);

  /**
   * Канонизация слага на клиенте — вторая половина серверной, а не её дубль.
   *
   * 🔴 Страница проверяет слаг по `getBookOverview` (`revalidate: 300`), а этот
   * компонент читает `reader-bootstrap` (`cache: 'no-store'`). В окне ISR сервер
   * ещё видит старый слаг и потому не редиректит, а свежий бутстрап уже отдаёт
   * новый — без этого эффекта читалка до пяти минут висела бы на устаревшем
   * адресе. У плеера и саммари такого зазора нет: им тот же серверный ответ
   * уезжает в `initialData`, и второго источника правды не появляется.
   */
  useEffect(() => {
    if (bootstrapData && bootstrapData.slug && bootstrapData.slug !== slug) {
      // Место из ссылки сохраняется: `?chapter=N` анализа и `&p=K` сцены мира иначе терялись бы
      // при смене слага.
      const { chapter, paragraph } = linkedPlaceRef.current;
      router.replace(
        `/${lang}/book/${bootstrapData.slug}/read${chapter ? readerChapterQuery(chapter, paragraph) : ''}`
      );
    }
  }, [bootstrapData, slug, lang, router, linkedPlaceRef]);

  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentChapter = chapters[currentChapterIndex];

  const updateProgressMutation = useUpdateTextProgress(versionId);

  /**
   * 🔴 Сохранение закрыто до восстановления (`hasRestoredProgress`). Эффект
   * ниже дёргает отложенное сохранение сразу при монтировании, и без этого
   * условия открытие книги записывало бы первую главу поверх сохранённой
   * двенадцатой — читатель терял бы место ровно тем действием, которым его
   * пытался занять.
   *
   * Состояние `'unknown'` (сессия ещё грузится) не пишет никуда: положить главу
   * в `localStorage` за вошедшего значит подсунуть слиянию заведомо свежую
   * запись и откатить его назад по книге.
   */
  const saveProgress = useCallback(
    (chapter: ReaderBootstrapChapter) => {
      if (!versionId || !hasRestoredProgress) return;
      // Глава из ссылки, а читатель ещё никуда не переходил - см. `openedFromLinkRef`.
      if (openedFromLinkRef.current && !hasUserNavigatedRef.current) return;
      // Глава уже записана — см. `persistedChapterRef`.
      if (persistedChapterRef.current === chapter.number) return;

      persistedChapterRef.current = chapter.number;

      if (progressTarget === 'server') {
        updateProgressMutation.mutate({
          chapterNumber: chapter.number,
          position: 0,
        });
        return;
      }

      if (progressTarget === 'local') {
        saveLocalProgress({
          versionId,
          ownerId: progressOwnerId,
          kind: 'text',
          chapterNumber: chapter.number,
          // Читалка не отслеживает место внутри главы, и серверу шлёт тот же ноль.
          position: 0,
        });
      }
    },
    [updateProgressMutation, versionId, progressTarget, progressOwnerId, hasRestoredProgress]
  );

  const saveProgressRef = useRef(saveProgress);
  useEffect(() => {
    saveProgressRef.current = saveProgress;
  }, [saveProgress]);

  const debouncedSave = useCallback((chapter: ReaderBootstrapChapter) => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => {
      saveProgressRef.current(chapter);
    }, 3000);
  }, []);

  /**
   * 🔴 `hasRestoredProgress` в зависимостях обязателен. Эффект срабатывает при
   * монтировании, когда сохранение ещё закрыто; если слияние затянется дольше
   * трёх секунд, а глава после восстановления окажется той же самой, без
   * этой зависимости эффект больше не перезапустится и час чтения не запишется
   * никуда.
   */
  useEffect(() => {
    if (currentChapter && hasRestoredProgress) {
      debouncedSave(currentChapter);
    }
    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, [currentChapterIndex, currentChapter, debouncedSave, hasRestoredProgress]);

  const goToChapter = (index: number) => {
    hasUserNavigatedRef.current = true;
    setCurrentChapterIndex(index);
  };

  return (
    <ReaderView
      title={bootstrapData?.title}
      chapters={chapters}
      currentChapterIndex={currentChapterIndex}
      onChapterChange={goToChapter}
      onBack={onBack}
      linkedParagraph={linkedParagraph}
      world={viewWorld}
      display={display}
    />
  );
};
