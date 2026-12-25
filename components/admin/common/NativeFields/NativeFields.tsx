import type { FC } from 'react';
import type { NativeSelectProps, NativeTextAreaProps } from './NativeFields.types';
import styles from './NativeFields.module.scss';

const withBase = (className?: string): string =>
  className ? `${styles.input} ${className}` : styles.input;

/**
 * Нативный `<select>` админки с общим видом полей. Не antd: там, где нужен простой список
 * с `onChange` по событию (вкладка «SEO»), а не поиск и теги - для них `common/Select`.
 * Текстовое поле в одну строку - `components/common/Input`, своего здесь нет.
 */
export const NativeSelect: FC<NativeSelectProps> = ({ className, ...rest }) => (
  <select {...rest} className={withBase(className)} />
);

/** Нативный `<textarea>` админки с общим видом полей (у `common/Input` многострочного нет). */
export const NativeTextArea: FC<NativeTextAreaProps> = ({ className, ...rest }) => (
  <textarea {...rest} className={withBase(className)} />
);
