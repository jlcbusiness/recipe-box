import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { push } = vi.hoisted(() => ({
  push: vi.fn<(href: string, options?: { scroll?: boolean }) => void>(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

import { RecipeMarkerFilters } from '../../src/app/recipes/recipe-marker-filters';

describe('recipe marker filters', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('preserves existing search state and filters while toggling one marker', () => {
    render(
      <RecipeMarkerFilters
        action="/recipes/find"
        columnSelections={{ name: ['Lemon cake'] }}
        direction="desc"
        filters={[
          { field: 'score', operator: 'greater_than', value: 2 },
          { field: 'starred', operator: 'is', value: ['true'] },
        ]}
        query="lemon"
        sort="score"
        tab="query"
        view="details"
      />,
    );

    const starButton = screen.getByRole('button', { name: 'Filter recipes by Star' });
    const heartButton = screen.getByRole('button', { name: 'Filter recipes by Heart' });
    expect(starButton.getAttribute('aria-pressed')).toBe('true');
    expect(heartButton.getAttribute('aria-pressed')).toBe('false');
    expect(starButton.querySelector('svg[data-marker="star"]')).not.toBeNull();
    expect(heartButton.querySelector('svg[data-marker="heart"]')).not.toBeNull();
    expect(starButton.querySelector('svg')?.getAttribute('width')).toBe('19');
    expect(heartButton.querySelector('svg')?.getAttribute('width')).toBe('19');

    const starForm = starButton.closest('form');
    const heartForm = heartButton.closest('form');
    if (!(starForm instanceof HTMLFormElement) || !(heartForm instanceof HTMLFormElement)) {
      throw new Error('Each marker filter should be a GET form.');
    }

    expect(starForm.method).toBe('get');
    fireEvent.submit(starForm);
    expect(push).toHaveBeenCalledTimes(1);
    const starHref = push.mock.calls[0]?.[0];
    if (typeof starHref !== 'string') throw new Error('Expected a client-side Star filter URL.');
    const starUrl = new URL(starHref, 'http://localhost');
    expect(starUrl.pathname).toBe('/recipes/find');
    expect(starUrl.searchParams.get('q')).toBe('lemon');
    expect(starUrl.searchParams.get('tab')).toBe('query');
    expect(starUrl.searchParams.get('sort')).toBe('score');
    expect(starUrl.searchParams.get('direction')).toBe('desc');
    expect(starUrl.searchParams.get('view')).toBe('details');
    expect(starUrl.searchParams.get('column_name')).toBe('Lemon cake');
    expect(starUrl.searchParams.getAll('filter').map((value) => JSON.parse(value))).toEqual([
      { field: 'score', operator: 'greater_than', value: 2 },
    ]);
    expect(push.mock.calls[0]?.[1]).toEqual({ scroll: false });

    push.mockClear();
    fireEvent.submit(heartForm);
    expect(push).toHaveBeenCalledTimes(1);
    const heartHref = push.mock.calls[0]?.[0];
    if (typeof heartHref !== 'string') throw new Error('Expected a client-side Heart filter URL.');
    const heartUrl = new URL(heartHref, 'http://localhost');
    expect(heartUrl.searchParams.getAll('filter').map((value) => JSON.parse(value))).toEqual([
      { field: 'score', operator: 'greater_than', value: 2 },
      { field: 'starred', operator: 'is', value: ['true'] },
      { field: 'hearted', operator: 'is', value: ['true'] },
    ]);
    expect(push.mock.calls[0]?.[1]).toEqual({ scroll: false });
  });
});
