import { Fragment } from 'react';
import {
  RELATION_MAP_BADGE_RADIUS,
  RELATION_MAP_NAME_TEXT,
  RELATION_MAP_NODE_RADIUS,
  RELATION_MAP_VIEWBOX,
} from '@/lib/book-analysis/relation-map-layout';
import type { RelationMap as RelationMapData } from '@/lib/book-analysis/relation-map';
import styles from './analysis.module.scss';

/**
 * Карта отношений героев (`product.md` §10, T9): SVG рисует сервер, без клиентского кода.
 * На линиях номера, под схемой - связи списком «Герой → связь → Герой» под теми же номерами
 * (решение арбитра `T250`). На узком экране и когда схема не читается (`isReadable`),
 * остаётся список без номеров.
 * Текст обоих в HTML на любой ширине.
 */
export function RelationMap({
  map,
  title,
  withHeading = true,
  nodeHref,
}: {
  map: RelationMapData;
  /** Подпись схемы для чтения с экрана и заголовок h3, если он не снят `withHeading`. */
  title: string;
  /** `false` - заголовок рисует раздел страницы (мир книги: свой h2), здесь только подпись схемы. */
  withHeading?: boolean;
  /** Адрес страницы героя по ключу узла (мир книги, F08-3b): узел и имя в списке - ссылки. `null` - без ссылки. */
  nodeHref?: (key: string) => string | null;
}) {
  const hrefOf = (key: string) => (nodeHref ? nodeHref(key) : null);
  /**
   * Строка связи «Герой → связь → Герой»: соседние текстовые куски склеиваются в одну строку, где бы
   * ни стояли ссылки. Иначе React разделит соседние текстовые узлы в серверном HTML комментарием
   * `<!-- -->`, и строка перестанет читаться из сырого HTML (e2e анализа, F03 §24 п.7).
   */
  const relationLine = (e: RelationMapData['entries'][number]) => {
    const fromHref = hrefOf(e.fromKey);
    const toHref = hrefOf(e.toKey);
    const middle = ` → ${e.label} → `;
    const link = (href: string, name: string) => (
      <a href={href} className={styles.textLink}>
        {name}
      </a>
    );
    if (!fromHref && !toHref) return `${e.from}${middle}${e.to}`;
    if (!fromHref)
      return (
        <>
          {`${e.from}${middle}`}
          {toHref ? link(toHref, e.to) : e.to}
        </>
      );
    if (!toHref)
      return (
        <>
          {link(fromHref, e.from)}
          {`${middle}${e.to}`}
        </>
      );
    return (
      <>
        {link(fromHref, e.from)}
        {middle}
        {link(toHref, e.to)}
      </>
    );
  };
  return (
    <figure className={styles.relationMap}>
      {withHeading ? <h3 className={styles.relationTitle}>{title}</h3> : null}
      {map.isReadable ? (
        <svg
          className={styles.relationSvg}
          viewBox={`0 0 ${RELATION_MAP_VIEWBOX.width} ${RELATION_MAP_VIEWBOX.height}`}
          role="img"
          aria-label={title}
        >
          {map.lines.map((line) => (
            <line
              key={line.number}
              className={styles.relationLine}
              x1={line.from.x}
              y1={line.from.y}
              x2={line.to.x}
              y2={line.to.y}
            />
          ))}
          {/* Номера - после всех линий: иначе следующая линия ложится поверх кружка. */}
          {map.lines.map((line) => (
            <g key={line.number}>
              <circle
                className={styles.relationBadge}
                cx={line.badgeX}
                cy={line.badgeY}
                r={RELATION_MAP_BADGE_RADIUS}
              />
              <text
                className={styles.relationNumber}
                x={line.badgeX}
                y={line.badgeY}
                textAnchor="middle"
                dominantBaseline="central"
              >
                {line.number}
              </text>
            </g>
          ))}
          {map.nodes.map((node) => {
            const href = nodeHref ? nodeHref(node.key) : null;
            const body = (
              <>
                <circle
                  className={node.role === 'main' ? styles.relationNodeMain : styles.relationNode}
                  cx={node.x}
                  cy={node.y}
                  r={RELATION_MAP_NODE_RADIUS[node.role]}
                />
                <text
                  className={styles.relationName}
                  x={node.nameX}
                  y={node.nameY}
                  textAnchor="middle"
                >
                  {node.nameLines.map((line, i) => (
                    <Fragment key={i}>
                      {/* Без пробела слова соседних строк слиплись бы в тексте и имени ссылки; внутри слова он не нужен. */}
                      {node.nameSpaceBefore[i] ? (
                        <tspan className={styles.relationNameSpace}> </tspan>
                      ) : null}
                      <tspan x={node.nameX} dy={i === 0 ? 0 : RELATION_MAP_NAME_TEXT.lineHeight}>
                        {line}
                      </tspan>
                    </Fragment>
                  ))}
                </text>
              </>
            );
            return <g key={node.key}>{href ? <a href={href}>{body}</a> : body}</g>;
          })}
        </svg>
      ) : null}
      <figcaption>
        <ol className={map.isReadable ? styles.relationList : styles.relationListPlain}>
          {map.entries.map((e, i) => (
            <li key={i} value={e.number}>
              {relationLine(e)}
            </li>
          ))}
        </ol>
      </figcaption>
    </figure>
  );
}
