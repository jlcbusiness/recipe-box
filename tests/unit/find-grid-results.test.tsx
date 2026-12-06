import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FindGridResults } from '../../src/app/recipes/find/find-grid-results';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Find Grid result requests', () => {
  it.each(['network', 'malformed', 'wrong-offset'] as const)(
    'offers an explicit retry after an initial %s failure without retrying at idle',
    async (failure) => {
      const payload = {
        offset: 0,
        pageSize: 10,
        matchingCount: 0,
        recipes: [],
        photos: {},
        opinions: {},
        markers: {},
      };
      const fetchMock = vi.fn();
      if (failure === 'network') {
        fetchMock.mockRejectedValueOnce(new Error('Network unavailable'));
      } else {
        fetchMock.mockResolvedValueOnce(
          Response.json(failure === 'malformed' ? {} : { ...payload, offset: 10 }),
        );
      }
      fetchMock.mockResolvedValueOnce(Response.json(payload));
      vi.stubGlobal('fetch', fetchMock);
      render(
        <FindGridResults
          direction="asc"
          filters={[]}
          hasCriteria={false}
          initialError={null}
          query=""
          sort="name"
        />,
      );
      await act(async () => vi.advanceTimersByTimeAsync(0));
      expect(screen.getByRole('alert').textContent).toContain('Unable to search recipes');
      expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();

      await act(async () => vi.advanceTimersByTimeAsync(30_000));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(JSON.parse(fetchMock.mock.calls[1]?.[1].body).offset).toBe(0);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByText('Your collection has no active recipes.')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    },
  );

  it('aborts the old search and ignores its late response when criteria change', async () => {
    const pending: { signal: AbortSignal; resolve: (response: Response) => void }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, options: RequestInit) => {
        return new Promise<Response>((resolve) => {
          if (!options.signal) throw new Error('Expected an abort signal.');
          pending.push({ signal: options.signal, resolve });
        });
      }),
    );
    const filters: [] = [];
    const props = {
      direction: 'asc' as const,
      filters,
      hasCriteria: true,
      initialError: null,
      sort: 'name' as const,
    };
    const { rerender } = render(<FindGridResults {...props} query="old" />);
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(pending).toHaveLength(1);

    rerender(<FindGridResults {...props} query="new" />);
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(pending).toHaveLength(2);
    expect(pending[0]?.signal.aborted).toBe(true);

    const response = (name: string) =>
      new Response(
        JSON.stringify({
          offset: 0,
          pageSize: 10,
          matchingCount: 1,
          recipes: [
            {
              recipe_id: name,
              recipe_name: name,
              state: 'tried',
              state_label: 'Tried',
              publication_name: null,
              total_time_minutes: null,
            },
          ],
          photos: {},
          opinions: {},
          markers: {},
        }),
      );
    await act(async () => {
      pending[1]?.resolve(response('New result'));
    });
    expect(screen.getByText('New result')).toBeTruthy();
    await act(async () => {
      pending[0]?.resolve(response('Old result'));
    });
    expect(screen.queryByText('Old result')).toBeNull();
    expect(screen.getByText('New result')).toBeTruthy();
  });
});
