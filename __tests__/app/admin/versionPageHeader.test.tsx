import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { VersionPageHeader } from '@/app/admin/[lang]/books/versions/[id]/VersionPageHeader';
import type { BookVersionDetail } from '@/types/api-schema';
import styles from '@/app/admin/[lang]/books/versions/[id]/VersionPageHeader.module.scss';

/**
 * `T240`: условные кнопки шапки страницы версии (`isAdmin`, `type === 'text'`) и сторож переноса
 * кнопок: класс на рендере плюс правило в самой таблице стилей.
 */

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn<() => void>() }) }));
vi.mock('@/components/admin/books', () => ({
  BookVersionSwitcher: () => <div data-testid="version-switcher" />,
}));

const makeVersion = (type: string): BookVersionDetail =>
  ({
    bookId: 'b1',
    title: 'Fables',
    author: 'Aesop',
    language: 'en',
    status: 'draft',
    type,
  }) as unknown as BookVersionDetail;

const renderHeader = (opts: {
  type?: string;
  isAdmin?: boolean;
  isSubmitting?: boolean;
  importLocked?: boolean;
}) =>
  render(
    <VersionPageHeader
      version={makeVersion(opts.type ?? 'text')}
      versionId="v1"
      lang="en"
      formId="form-1"
      isAdmin={opts.isAdmin ?? false}
      isSubmitting={opts.isSubmitting ?? false}
      importLocked={opts.importLocked ?? false}
      onImportClick={vi.fn<() => void>()}
    />
  );

const has = (name: string) => screen.queryByRole('button', { name }) !== null;

describe('VersionPageHeader: условные кнопки', () => {
  it('у текстовой версии есть Preview, у не-админа нет Compare Models и Translation', () => {
    renderHeader({ type: 'text', isAdmin: false });
    expect(has('Preview')).toBe(true);
    expect(has('Compare Models')).toBe(false);
    expect(has('Translation')).toBe(false);
    expect(has('Import JSON')).toBe(true);
    expect(has('Update Version')).toBe(true);
  });

  it('пока форма держит перечитывание, Import JSON выключен: импорт снял бы снимок (T242)', () => {
    // Запись уже ответила (`isSubmitting` погас), а перечитывание версии ещё идёт.
    renderHeader({ isSubmitting: false, importLocked: true });
    expect(screen.getByRole('button', { name: 'Import JSON' })).toBeDisabled();
  });

  it('удержания нет - Import JSON доступен', () => {
    renderHeader({ isSubmitting: false, importLocked: false });
    expect(screen.getByRole('button', { name: 'Import JSON' })).toBeEnabled();
  });

  it('у версии не-текст Preview нет', () => {
    renderHeader({ type: 'audio', isAdmin: true });
    expect(has('Preview')).toBe(false);
  });

  it('админу видны Compare Models и Translation', () => {
    renderHeader({ type: 'text', isAdmin: true });
    expect(has('Compare Models')).toBe(true);
    expect(has('Translation')).toBe(true);
  });
});

describe('VersionPageHeader: перенос кнопок', () => {
  it('кнопки лежат в контейнере с классом actionsGroup', () => {
    renderHeader({ isAdmin: true });
    const group = screen
      .getByRole('button', { name: 'Import JSON' })
      .closest(`.${styles.actionsGroup}`);
    expect(styles.actionsGroup).toBeTruthy();
    expect(group).not.toBeNull();
    expect(group).toContainElement(screen.getByRole('button', { name: 'Update Version' }));
  });

  /**
   * vitest выдаёт имя класса на любой ключ css-модуля, даже отсутствующий: проверка выше
   * зелёная и при удалённом правиле. Само правило проверяется по исходнику.
   */
  it('правило переноса есть в таблице стилей', () => {
    const scss = readFileSync(
      resolve(
        __dirname,
        '../../../app/admin/[lang]/books/versions/[id]/VersionPageHeader.module.scss'
      ),
      'utf8'
    );
    expect(scss).toMatch(/\.actionsGroup \{[^}]*flex-wrap: wrap;/);
  });
});
