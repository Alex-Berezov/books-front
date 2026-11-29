'use client';

import { useEffect, useMemo, useRef, type FC } from 'react';
import Link from 'next/link';
import { useReaderWorldEntity } from '@/api/hooks/usePublic';
import { ReaderDrawer } from '@/components/common/ReaderView';
import { useTranslation } from '@/lib/i18n/useTranslation';
import type { ReaderPageWorld } from './readerWorld';
import type { ReaderWorldNames, ReaderWorldPick } from '@/components/common/ReaderView';
import type { BookWorldArcStage } from '@/types/api-schema';
import styles from './ReaderWorldCard.module.scss';

export interface ReaderWorldCardProps extends ReaderWorldPick {
  world: ReaderPageWorld;
}

/**
 * Этапы пути героя, уже прочитанные к главе `n`: глава этапа не позже `n` - то же правило, что
 * сворачивание спойлеров страницы героя (`WorldSpoilerGate`, «глава > N»). Номера глав мира и текста
 * сравниваются напрямую (решение арбитра `F08 | F08-10b` а).
 */
export function stagesUpTo(
  stages: readonly BookWorldArcStage[] | null | undefined,
  n: number
): BookWorldArcStage[] {
  return (stages ?? []).filter((s) => s.chapter <= n);
}

/**
 * Карточка «Что известно к главе N» (`F08-14`, `product.md` §12а): «Коротко», этапы пути до текущей
 * главы и «Вся страница героя». Этапы - из публичного ответа сущности по нажатию (решение арбитра
 * `F08 | F08-14` Р3); пока он идёт, не пришёл или пуст - блока этапов нет (§1 п.5), «Коротко» -
 * из строки списка. Фокус при открытии - в карточку, при закрытии его возвращает вид читалки.
 */
export const ReaderWorldCard: FC<ReaderWorldCardProps> = (props) => {
  const { world, entityKey, chapterNumber, onClose } = props;
  const { t } = useTranslation();
  const bodyRef = useRef<HTMLDivElement>(null);
  const row = world.entities.find((e) => e.key === entityKey);
  const { data } = useReaderWorldEntity(world.versionId, entityKey);
  const stages = stagesUpTo(data?.entity?.arc?.stages, chapterNumber);

  useEffect(() => {
    bodyRef.current?.focus();
  }, []);

  return (
    <ReaderDrawer
      id="world-card"
      title={t('reader.world.cardTitle', { n: chapterNumber })}
      side="right"
      onClose={onClose}
    >
      <div ref={bodyRef} className={styles.body} tabIndex={-1}>
        <h3 className={styles.name}>{row?.name ?? data?.entity?.name}</h3>
        {row?.short && (
          <section className={styles.section}>
            <h4 className={styles.title}>{world.labels.short}</h4>
            <p className={styles.text}>{row.short}</p>
          </section>
        )}
        {stages.length > 0 && (
          <section className={styles.section}>
            <h4 className={styles.title}>{world.labels.arc}</h4>
            <ol className={styles.stages}>
              {stages.map((stage, i) => (
                <li key={`${i}-${stage.chapter}`}>
                  <strong>{stage.title}</strong>
                  <p className={styles.text}>{stage.text}</p>
                </li>
              ))}
            </ol>
          </section>
        )}
        {row?.href && (
          <Link href={row.href} className={styles.link}>
            {t('reader.world.fullPage')}
          </Link>
        )}
      </div>
    </ReaderDrawer>
  );
};

/**
 * Мир книги для вида читалки: имена для подчёркивания и карточка по нажатию. Один объект на мир -
 * иначе вид снимал бы и ставил подчёркивания заново на каждом рендере читалки.
 */
export function useReaderViewWorld(
  world: ReaderPageWorld | null | undefined
): ReaderWorldNames | null {
  return useMemo(
    () =>
      world
        ? {
            names: world.entities,
            renderCard: (pick: ReaderWorldPick) => <ReaderWorldCard world={world} {...pick} />,
          }
        : null,
    [world]
  );
}
