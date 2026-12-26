import type { bookVersionBaseSchema } from './bookVersionSchema';
import type { BookFormPrefill } from './seoPrefill';
import type { SupportedLang } from '@/lib/i18n/lang';
import type { BookVersionDetail } from '@/types/api-schema';
import type { z } from 'zod';

/**
 * Form data type
 *
 * Сама схема живёт в `bookVersionSchema.ts`: `vitest.config.ts` исключает `*.types.ts`
 * из покрытия, и проверка, стоящая в таком файле, в отчёт не попадает никогда.
 */
export type BookFormData = z.infer<typeof bookVersionBaseSchema>;

/**
 * Book form component props
 */
export interface BookFormProps {
  /** Current interface language */
  lang: SupportedLang;
  /** Book ID (for creating new version) */
  bookId?: string;
  /** Existing version data (for editing) */
  initialData?: BookVersionDetail;
  /** Initial title (from URL params) */
  initialTitle?: string;
  /** Initial author (from URL params) */
  initialAuthor?: string;
  /** List of languages that already exist for this book */
  existingLanguages?: SupportedLang[];
  /**
   * Callback on form submission. `false` - the save did not go through (the form keeps what the
   * editor typed over the re-read version, `useSaveSnapshots`).
   */
  onSubmit: (data: BookFormData) => void | boolean | Promise<void | boolean>;
  /** Loading flag (e.g., when submitting to server) */
  isSubmitting?: boolean;
  /** Form ID for external submission */
  id?: string;
  /**
   * Values taken from the «Generate meta from core» proposal (F09-6): put into the form over the
   * loaded version, not saved — the editor saves with the usual button.
   */
  prefill?: BookFormPrefill | null;
  /**
   * A re-read of the version reset the form over an applied proposal: the page drops it, so a new
   * mount of the form does not put the stale proposal in again.
   */
  onPrefillCleared?: () => void;
  /**
   * Запись версии или её перечитывание ещё идут: перечитанная версия не затирает набранное
   * (`useBookForm`, `holdReads`).
   */
  holdReads?: boolean;
  /** Идёт импорт JSON: снимок записи не нужен. */
  importing?: boolean;
  /**
   * Версия из ответа перечитывания после записи или импорта. Пока `initialData` ещё не она,
   * снимки записи и флаг импорта живут: версия придёт позже (`T242`).
   */
  settledVersion?: BookVersionDetail;
}
