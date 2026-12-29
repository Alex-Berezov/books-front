import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReaderView } from '@/components/common/ReaderView';
import type { ReaderWorldNames, ReaderWorldPick } from '@/components/common/ReaderView';

vi.mock('next/navigation', () => ({
  usePathname: () => '/ru/book/anna/read',
}));

const markWorldNames = vi.fn();
vi.mock('@/components/common/ReaderView/readerWorldMarks', async () => {
  const actual = await vi.importActual<
    typeof import('@/components/common/ReaderView/readerWorldMarks')
  >('@/components/common/ReaderView/readerWorldMarks');
  return {
    ...actual,
    markWorldNames: (...args: Parameters<typeof actual.markWorldNames>) => {
      markWorldNames(...args);
      return actual.markWorldNames(...args);
    },
  };
});

type Chapter = { id: string; number?: number; title: string; content: string };
const chapters: Chapter[] = [
  { id: 'c3', number: 3, title: 'Глава 3', content: '<p>Анна вошла.</p>' },
  { id: 'c4', number: 4, title: 'Глава 4', content: '<p>Анна уехала.</p>' },
];

let picks: ReaderWorldPick[] = [];
const world: ReaderWorldNames = {
  names: [{ key: 'anna', name: 'Анна', type: 'character', hasCore: true, forms: ['Анна'] }],
  renderCard: (pick) => {
    picks.push(pick);
    return (
      <div role="dialog" aria-label={`card ${pick.entityKey} ${pick.chapterNumber}`}>
        <button type="button" onClick={pick.onClose}>
          close
        </button>
      </div>
    );
  },
};

const view = (
  props: { world?: ReaderWorldNames | null; index?: number; chapters?: Chapter[] } = {}
) => (
  <ReaderView
    chapters={props.chapters ?? chapters}
    currentChapterIndex={props.index ?? 0}
    onChapterChange={vi.fn()}
    onBack={vi.fn()}
    world={props.world === undefined ? world : props.world}
  />
);
const marksOf = (container: HTMLElement) => container.querySelectorAll('[data-world-key]');

/**
 * Вид читалки и мир книги (`F08-14`, `product.md` §12а): подчёркивания по умолчанию, настройка,
 * нажатие на имя. Данные карточки вид не грузит - её рисует вызывающий (`renderCard`).
 */
describe('ReaderView: character names (F08-14)', () => {
  beforeEach(() => {
    picks = [];
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    markWorldNames.mockClear();
  });

  it('names are underlined by default; the setting off removes them, on brings them back', async () => {
    const { container } = render(view());
    await waitFor(() => expect(marksOf(container)).toHaveLength(1));

    fireEvent.click(screen.getByRole('button', { name: 'Настройки чтения' }));
    const toggle = screen.getByRole('checkbox', { name: 'Подчёркивать имена героев' });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    await waitFor(() => expect(marksOf(container)).toHaveLength(0));
    expect(container.querySelector('article p')?.innerHTML).toBe('Анна вошла.');

    fireEvent.click(toggle);
    await waitFor(() => expect(marksOf(container)).toHaveLength(1));
  });

  it('a tap on a name asks the caller for the card of chapter N; closing returns focus', async () => {
    const { container } = render(view());
    await waitFor(() => expect(marksOf(container)).toHaveLength(1));
    const name = marksOf(container)[0] as HTMLElement;
    expect(name).toHaveAttribute('role', 'button');
    fireEvent.click(name);

    expect(screen.getByRole('dialog', { name: 'card anna 3' })).toBeInTheDocument();
    expect(picks.at(-1)).toMatchObject({ entityKey: 'anna', chapterNumber: 3 });
    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(name);
  });

  it('Enter and Space on a name open the card from the keyboard', async () => {
    const { container } = render(view());
    await waitFor(() => expect(marksOf(container)).toHaveLength(1));
    const name = marksOf(container)[0] as HTMLElement;
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(screen.getByRole('dialog', { name: 'card anna 3' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    const space = fireEvent.keyDown(name, { key: ' ' });
    expect(space).toBe(false);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('arrows, Home and End move the only Tab stop between names; up/down keep scrolling (T235)', async () => {
    const three: Chapter[] = [
      {
        id: 'c3',
        number: 3,
        title: 'Глава 3',
        content: '<p>Анна вошла.</p><p>Анна села.</p><p>Анна ушла.</p>',
      },
    ];
    const { container } = render(view({ chapters: three }));
    await waitFor(() => expect(marksOf(container)).toHaveLength(3));
    const [a, b, c] = [...marksOf(container)] as HTMLElement[];
    const stops = () => [a, b, c].map((el) => el.getAttribute('tabindex'));
    expect(stops()).toEqual(['0', '-1', '-1']);

    expect(fireEvent.keyDown(a, { key: 'ArrowRight' })).toBe(false);
    expect(document.activeElement).toBe(b);
    expect(stops()).toEqual(['-1', '0', '-1']);
    fireEvent.keyDown(b, { key: 'End' });
    expect(document.activeElement).toBe(c);
    expect(stops()).toEqual(['-1', '-1', '0']);
    // На краях без круга: фокус на месте, Home/End страницу не уводят.
    expect(fireEvent.keyDown(c, { key: 'ArrowRight' })).toBe(false);
    expect(fireEvent.keyDown(c, { key: 'End' })).toBe(false);
    expect(document.activeElement).toBe(c);
    expect(stops()).toEqual(['-1', '-1', '0']);
    fireEvent.keyDown(c, { key: 'Home' });
    expect(document.activeElement).toBe(a);
    expect(fireEvent.keyDown(a, { key: 'ArrowLeft' })).toBe(false);
    expect(fireEvent.keyDown(a, { key: 'ArrowDown' })).toBe(true);
    expect(fireEvent.keyDown(a, { key: 'ArrowUp' })).toBe(true);

    // Модификаторы и клавиша не на имени - обычное поведение браузера.
    for (const mod of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
      expect(fireEvent.keyDown(a, { key: 'ArrowRight', [mod]: true })).toBe(true);
    }
    expect(
      fireEvent.keyDown(container.querySelector('article p') as Element, { key: 'ArrowRight' })
    ).toBe(true);
    expect(stops()).toEqual(['0', '-1', '-1']);

    fireEvent.keyDown(a, { key: 'ArrowRight' });
    fireEvent.keyDown(b, { key: 'Enter' });
    expect(screen.getByRole('dialog', { name: 'card anna 3' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    expect(document.activeElement).toBe(b);
    expect(stops()).toEqual(['-1', '0', '-1']);

    // Настройка выкл/вкл - остановка снова у первого имени.
    fireEvent.click(screen.getByRole('button', { name: 'Настройки чтения' }));
    const toggle = screen.getByRole('checkbox', { name: 'Подчёркивать имена героев' });
    fireEvent.click(toggle);
    await waitFor(() => expect(marksOf(container)).toHaveLength(0));
    fireEvent.click(toggle);
    await waitFor(() => expect(marksOf(container)).toHaveLength(3));
    expect([...marksOf(container)].map((el) => el.getAttribute('tabindex'))).toEqual([
      '0',
      '-1',
      '-1',
    ]);
  });

  it('a click on a name moves the only Tab stop to it; closing the card keeps it there (T235)', async () => {
    const three: Chapter[] = [
      {
        id: 'c3',
        number: 3,
        title: 'Глава 3',
        content: '<p>Анна вошла.</p><p>Анна села.</p><p>Анна ушла.</p>',
      },
    ];
    const { container } = render(view({ chapters: three }));
    await waitFor(() => expect(marksOf(container)).toHaveLength(3));
    const names = [...marksOf(container)] as HTMLElement[];
    const stops = () => names.map((el) => el.getAttribute('tabindex'));
    expect(stops()).toEqual(['0', '-1', '-1']);
    fireEvent.click(names[2]);
    expect(stops()).toEqual(['-1', '-1', '0']);
    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    expect(document.activeElement).toBe(names[2]);
    expect(stops()).toEqual(['-1', '-1', '0']);
  });

  it('a single name keeps its stop and swallows Home/End (T235)', async () => {
    const { container } = render(view());
    await waitFor(() => expect(marksOf(container)).toHaveLength(1));
    const name = marksOf(container)[0] as HTMLElement;
    expect(fireEvent.keyDown(name, { key: 'Home' })).toBe(false);
    expect(name.getAttribute('tabindex')).toBe('0');
  });

  it('a double click or a selection ending on a name selects text, the card does not open', async () => {
    const { container } = render(view());
    await waitFor(() => expect(marksOf(container)).toHaveLength(1));
    const name = marksOf(container)[0] as HTMLElement;
    fireEvent.click(name, { detail: 2 });
    expect(screen.queryByRole('dialog')).toBeNull();

    const range = document.createRange();
    range.selectNodeContents(name);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    fireEvent.click(name, { detail: 1 });
    expect(screen.queryByRole('dialog')).toBeNull();

    window.getSelection()?.removeAllRanges();
    fireEvent.click(name, { detail: 1 });
    expect(screen.getByRole('dialog', { name: 'card anna 3' })).toBeInTheDocument();
  });

  it('closing after the name left the text puts focus on the chapter, not on the page', async () => {
    const { container } = render(view());
    await waitFor(() => expect(marksOf(container)).toHaveLength(1));
    const name = marksOf(container)[0] as HTMLElement;
    fireEvent.click(name);
    name.remove();
    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    expect(document.activeElement).toBe(container.querySelector('article > div'));
  });

  it('the chapter body mounted after the first render still opens the card', async () => {
    const { container, rerender } = render(view({ chapters: [] }));
    rerender(view());
    await waitFor(() => expect(marksOf(container)).toHaveLength(1));
    fireEvent.click(marksOf(container)[0]);
    expect(screen.getByRole('dialog', { name: 'card anna 3' })).toBeInTheDocument();
  });

  it('a chapter change closes the open card', async () => {
    const { container, rerender } = render(view());
    await waitFor(() => expect(marksOf(container)).toHaveLength(1));
    fireEvent.click(marksOf(container)[0]);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    rerender(view({ index: 1 }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(container.querySelector('[data-world-key]')).not.toBeNull());
  });

  it('no world vs world: the names module runs only with a world', async () => {
    const { unmount } = render(view({ world: null }));
    fireEvent.click(screen.getByRole('button', { name: 'Настройки чтения' }));
    expect(screen.getByRole('slider')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
    unmount();
    // Положительный контроль того же ожидания: тот же вид с миром размечает главу.
    const withWorld = render(view());
    await waitFor(() => expect(markWorldNames).toHaveBeenCalledTimes(1));
    expect(marksOf(withWorld.container)).toHaveLength(1);
  });

  it('a chapter without a number (admin preview data): no marks and no setting', async () => {
    const { container } = render(
      view({ chapters: [{ id: 'p1', title: 'Черновик', content: '<p>Анна вошла.</p>' }] })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Настройки чтения' }));
    expect(screen.queryByRole('checkbox')).toBeNull();
    // Ленивый модуль за это время догрузился бы (контроль - в тесте выше): ждём его загрузку.
    await act(async () => {
      await import('@/components/common/ReaderView/readerWorldMarks');
    });
    expect(marksOf(container)).toHaveLength(0);
    expect(markWorldNames).not.toHaveBeenCalled();
  });
});

describe('ReaderView: the plain flag is read from the chapter source (T216)', () => {
  beforeEach(() => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    markWorldNames.mockClear();
  });

  it.each([
    ['a plain chapter', 'Анна вошла.\n\nАнна ушла.', true],
    ['a chapter with tags', '<p>Анна вошла.</p>', false],
    // Очистка снимает тег, DOM выглядит простым текстом, а глава - не простая.
    ['tags the sanitizer drops', '<script>x</script>Анна вошла.\n\nАнна ушла.', false],
  ])('%s is passed to markWorldNames by its source text', async (_name, content, plain) => {
    const { container } = render(
      view({ chapters: [{ id: 'c3', number: 3, title: 'Глава 3', content }] })
    );
    await waitFor(() => expect(marksOf(container).length).toBeGreaterThan(0));
    expect(markWorldNames.mock.calls[0][3]).toBe(plain);
  });
});
