import { useRef } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useDialogFocus } from '@/lib/hooks/useDialogFocus';

/**
 * Замыкание Tab в окне (`LEGACY-041`, `T216`): край - «впереди (позади) нет элемента обхода», а не
 * «фокус на крайней кнопке». Фокус может стоять на теле окна с `tabIndex=-1` (карточка героя
 * в читалке), и Tab с него не должен уходить на страницу под окном.
 */
const Dialog = ({ hiddenLast = false }: { hiddenLast?: boolean }) => {
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref);
  return (
    <div ref={ref} role="dialog" aria-label="d" tabIndex={-1}>
      <button type="button">first</button>
      <button type="button">middle</button>
      <div tabIndex={-1} data-testid="body">
        text
      </div>
      {hiddenLast && (
        <button type="button" hidden>
          hidden
        </button>
      )}
    </div>
  );
};

describe('useDialogFocus: Tab stays inside the dialog', () => {
  it('Tab from a non-tabbable body after the last control wraps to the first', () => {
    render(<Dialog />);
    const body = screen.getByTestId('body');
    body.focus();
    fireEvent.keyDown(body, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'first' })).toHaveFocus();
  });

  it('Shift+Tab from the dialog itself goes to the last control', () => {
    render(<Dialog />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveFocus();
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(screen.getByRole('button', { name: 'middle' })).toHaveFocus();
  });

  it('a hidden control is not the edge: Tab from the last visible one wraps', () => {
    render(<Dialog hiddenLast />);
    const middle = screen.getByRole('button', { name: 'middle' });
    middle.focus();
    fireEvent.keyDown(middle, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'first' })).toHaveFocus();
  });

  it('Tab from a control with another one ahead is left to the browser', () => {
    render(<Dialog />);
    const first = screen.getByRole('button', { name: 'first' });
    first.focus();
    const event = fireEvent.keyDown(first, { key: 'Tab' });
    expect(event).toBe(true);
    expect(first).toHaveFocus();
  });

  it('Shift+Tab from a body that precedes every control wraps to the last one', () => {
    const Lead = () => {
      const ref = useRef<HTMLDivElement>(null);
      useDialogFocus(ref);
      return (
        <div ref={ref} role="dialog" aria-label="d" tabIndex={-1}>
          <div tabIndex={-1} data-testid="lead">
            text
          </div>
          <button type="button">a</button>
          <button type="button">b</button>
        </div>
      );
    };
    render(<Lead />);
    const lead = screen.getByTestId('lead');
    lead.focus();
    fireEvent.keyDown(lead, { key: 'Tab', shiftKey: true });
    expect(screen.getByRole('button', { name: 'b' })).toHaveFocus();
  });

  it('Shift+Tab from a body after the controls is left to the browser', () => {
    render(<Dialog />);
    const body = screen.getByTestId('body');
    body.focus();
    expect(fireEvent.keyDown(body, { key: 'Tab', shiftKey: true })).toBe(true);
    expect(body).toHaveFocus();
  });

  it('a dialog with nothing to tab to keeps focus on itself', () => {
    const Empty = () => {
      const ref = useRef<HTMLDivElement>(null);
      useDialogFocus(ref);
      return (
        <div ref={ref} role="dialog" aria-label="d" tabIndex={-1}>
          text
        </div>
      );
    };
    render(<Empty />);
    const dialog = screen.getByRole('dialog');
    expect(fireEvent.keyDown(dialog, { key: 'Tab' })).toBe(false);
    expect(dialog).toHaveFocus();
  });

  it('unmount returns focus to the element that had it before opening', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const { unmount } = render(<Dialog />);
    expect(screen.getByRole('dialog')).toHaveFocus();
    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });
});
