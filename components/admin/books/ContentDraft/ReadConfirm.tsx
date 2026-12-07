'use client';

import { useState, type FC } from 'react';
import { Checkbox } from '@/components/common/Checkbox';

/** Подпись подтверждения «Accept all» — одна у пересказа и анализа. */
export const READ_ALL_LABEL =
  'I have read all the proposals below: Accept all puts them on the site at once';

/**
 * Подтверждение «прочитано» перед «Accept» на опубликованной версии (T196): принятый текст сразу
 * на сайте. Отметка держится за отпечаток `print` показанного: пришёл другой текст — снята.
 */
export const useReadConfirm = (print: string | undefined) => {
  const [readPrint, setReadPrint] = useState<string | null>(null);
  return {
    checked: print !== undefined && readPrint === print,
    onChange: (checked: boolean) => setReadPrint(checked && print !== undefined ? print : null),
  };
};

export interface ReadConfirmProps {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}

export const ReadConfirm: FC<ReadConfirmProps> = ({ label, checked, disabled, onChange }) => (
  <Checkbox
    size="sm"
    label={label}
    checked={checked}
    disabled={disabled}
    onChange={(e) => onChange(e.target.checked)}
  />
);
