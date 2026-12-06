import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useFindGridPageSize } from '../../src/app/recipes/find/use-find-grid-page-size';
import { getFindGridPageSize } from '../../src/lib/recipes/find-grid-page-size';

function PageSizeHarness() {
  const { measurementRef, pageSize } = useFindGridPageSize();
  return (
    <div data-testid="page-size" ref={measurementRef}>
      {pageSize ?? 'pending'}
    </div>
  );
}

describe('Find Grid page size', () => {
  it('uses the 10-recipe minimum when fewer complete tiles fit', () => {
    expect(getFindGridPageSize(220, 234)).toBe(10);
    expect(getFindGridPageSize(451, 245)).toBe(10);
  });

  it('counts only complete columns and rows before applying the minimum', () => {
    expect(getFindGridPageSize(452, 480)).toBe(10);
    expect(getFindGridPageSize(916, 726)).toBe(12);
  });

  it('caps large viewport estimates at the server search limit', () => {
    expect(getFindGridPageSize(5000, 5000)).toBe(100);
  });

  it('updates the pending estimate only after 250ms without a resize', () => {
    vi.useFakeTimers();
    const heightDescriptor = Object.getOwnPropertyDescriptor(window, 'innerHeight');
    let height = 726;
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      get: () => height,
    });
    const bounds = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(0, 0, 916, 234));

    try {
      render(<PageSizeHarness />);
      expect(screen.getByTestId('page-size').textContent).toBe('12');

      height = 900;
      fireEvent.resize(window);
      act(() => vi.advanceTimersByTime(200));

      height = 1000;
      fireEvent.resize(window);
      act(() => vi.advanceTimersByTime(249));
      expect(screen.getByTestId('page-size').textContent).toBe('12');

      act(() => vi.advanceTimersByTime(1));
      expect(screen.getByTestId('page-size').textContent).toBe('16');
    } finally {
      bounds.mockRestore();
      if (heightDescriptor) {
        Object.defineProperty(window, 'innerHeight', heightDescriptor);
      }
      vi.useRealTimers();
    }
  });
});
