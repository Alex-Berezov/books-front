import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NativeSelect, NativeTextArea } from '@/components/admin/common/NativeFields';

/**
 * Общий вид нативных полей админки (T228): свой класс вызывающего добавляется к базовому,
 * а не затирает его, и нативные атрибуты доходят до элемента.
 */
describe('NativeFields', () => {
  it('NativeSelect: базовый класс и класс вызывающего вместе, атрибуты на месте', () => {
    render(
      <NativeSelect aria-label="Section" className="extra" value="b" onChange={() => undefined}>
        <option value="a">A</option>
        <option value="b">B</option>
      </NativeSelect>
    );
    const select = screen.getByLabelText('Section') as HTMLSelectElement;
    expect(select.tagName).toBe('SELECT');
    expect(select.classList.contains('extra')).toBe(true);
    expect(select.classList.length).toBe(2);
    expect(select.value).toBe('b');
  });

  it('NativeSelect без своего класса - только базовый', () => {
    render(<NativeSelect aria-label="Plain" />);
    const select = screen.getByLabelText('Plain');
    expect(select.classList.length).toBe(1);
    expect(select.className).not.toContain('undefined');
  });

  it('NativeTextArea: базовый класс сохраняется рядом с классом вызывающего', () => {
    render(<NativeTextArea aria-label="Answer" className="extra" maxLength={10} disabled />);
    const area = screen.getByLabelText('Answer') as HTMLTextAreaElement;
    expect(area.tagName).toBe('TEXTAREA');
    expect(area.classList.contains('extra')).toBe(true);
    expect(area.classList.length).toBe(2);
    expect(area.maxLength).toBe(10);
    expect(area.disabled).toBe(true);
  });
});
