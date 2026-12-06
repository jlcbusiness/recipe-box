'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MediaAssetDisplay } from '../../../lib/media/data';
import type { RecipeMarkerState } from '../../../lib/recipes/data';
import type { OpinionColorKey } from '../../../lib/recipes/opinion-colors';
import { getOpinionColor } from '../../../lib/recipes/opinion-colors';
import type {
  RecipeSearchFilter,
  RecipeSearchResult,
  RecipeSearchSortKey,
} from '../../../lib/recipes/search';
import { RecipeGridMarkerIndicators } from '../recipe-marker-icons';
import { AlternatingRecipeGrid } from './alternating-recipe-grid';
import { RecipeGridPhoto } from './recipe-grid-photo';
import { useFindGridPageSize } from './use-find-grid-page-size';

type FindGridRecipe = RecipeSearchResult & { state_label: string };
type FindGridResponse = {
  offset: number;
  pageSize: number;
  matchingCount: number;
  recipes: FindGridRecipe[];
  photos: Record<string, MediaAssetDisplay>;
  opinions: Record<
    string,
    {
      category: 'enthusiasm' | 'verdict';
      display_value: string;
      opinion_color_key: OpinionColorKey | null;
    }
  >;
  markers: Record<string, RecipeMarkerState>;
};

const genericSearchError = 'Unable to search recipes. Your search is preserved. Try again.';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFindGridResponse(value: unknown): value is FindGridResponse {
  return (
    isRecord(value) &&
    typeof value.offset === 'number' &&
    typeof value.pageSize === 'number' &&
    typeof value.matchingCount === 'number' &&
    Array.isArray(value.recipes) &&
    value.recipes.every(
      (recipe) =>
        isRecord(recipe) &&
        typeof recipe.recipe_id === 'string' &&
        typeof recipe.recipe_name === 'string' &&
        typeof recipe.state === 'string' &&
        typeof recipe.state_label === 'string',
    ) &&
    isRecord(value.photos) &&
    isRecord(value.opinions) &&
    isRecord(value.markers)
  );
}

export function FindGridResults({
  direction,
  filters,
  hasCriteria,
  initialError,
  query,
  sort,
}: {
  direction: 'asc' | 'desc';
  filters: RecipeSearchFilter[];
  hasCriteria: boolean;
  initialError: string | null;
  query: string;
  sort: RecipeSearchSortKey;
}) {
  const { measurementRef, measurePageSize, pageSize } = useFindGridPageSize();
  const pageSizeRef = useRef(pageSize);
  const loadMoreRef = useRef<(() => void) | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [results, setResults] = useState<FindGridResponse | null>(null);
  const [requestError, setRequestError] = useState<string | null>(initialError);
  const [isLoading, setIsLoading] = useState(initialError === null);
  const [hasMore, setHasMore] = useState(false);
  const searchRequest = useMemo(
    () => ({
      query,
      filters,
      sortKey: sort,
      sortDirection: direction,
    }),
    [direction, filters, query, sort],
  );

  useEffect(() => {
    pageSizeRef.current = pageSize;
  }, [pageSize]);

  useEffect(() => {
    const controller = new AbortController();
    let offset = 0;
    let loading = false;
    let failed = false;
    let canLoadMore = false;
    let previousScrollY = window.scrollY;
    let scrollFrame = 0;
    let resizeTimeout = 0;
    let resizing = false;
    setResults(null);
    setRequestError(initialError);
    setIsLoading(initialError === null);
    setHasMore(false);

    if (initialError) return () => controller.abort();

    const loadResults = async (retry = false) => {
      if (loading || controller.signal.aborted || (failed && !retry)) return;
      const requestSize = offset === 0 ? measurePageSize() : pageSizeRef.current;
      if (requestSize === null) {
        failed = true;
        setIsLoading(false);
        setRequestError(genericSearchError);
        return;
      }
      loading = true;
      failed = false;
      setIsLoading(true);
      setRequestError(null);
      try {
        const response = await fetch('/api/find-recipes/grid', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...searchRequest, offset, pageSize: requestSize }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Find Grid request failed.');

        const payload: unknown = await response.json();
        if (
          !isFindGridResponse(payload) ||
          payload.offset !== offset ||
          payload.pageSize !== requestSize
        ) {
          throw new Error('Find Grid response was invalid.');
        }
        if (controller.signal.aborted) return;
        offset += payload.recipes.length;
        canLoadMore = payload.recipes.length > 0 && offset < payload.matchingCount;
        setHasMore(canLoadMore);
        setResults((previous) => {
          if (!previous || payload.offset === 0) return payload;
          const seen = new Set(previous.recipes.map(({ recipe_id }) => recipe_id));
          return {
            ...payload,
            recipes: [
              ...previous.recipes,
              ...payload.recipes.filter((r) => !seen.has(r.recipe_id)),
            ],
            photos: { ...previous.photos, ...payload.photos },
            opinions: { ...previous.opinions, ...payload.opinions },
            markers: { ...previous.markers, ...payload.markers },
          };
        });
      } catch {
        if (!controller.signal.aborted) {
          failed = true;
          setRequestError(genericSearchError);
        }
      } finally {
        loading = false;
        if (!controller.signal.aborted) setIsLoading(false);
      }
    };

    loadMoreRef.current = () => void loadResults(true);
    const onScroll = () => {
      const currentY = window.scrollY;
      const movingDown = currentY > previousScrollY;
      previousScrollY = currentY;
      if (!movingDown || resizing || !canLoadMore || failed || loading) return;
      window.cancelAnimationFrame(scrollFrame);
      scrollFrame = window.requestAnimationFrame(() => {
        const sentinel = sentinelRef.current;
        if (sentinel && sentinel.getBoundingClientRect().top <= window.innerHeight * 1.5) {
          void loadResults();
        }
      });
    };
    const onResize = () => {
      resizing = true;
      window.clearTimeout(resizeTimeout);
      resizeTimeout = window.setTimeout(() => {
        resizing = false;
        previousScrollY = window.scrollY;
      }, 250);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    const loadTimer = window.setTimeout(() => void loadResults(), 0);
    return () => {
      window.clearTimeout(loadTimer);
      window.clearTimeout(resizeTimeout);
      window.cancelAnimationFrame(scrollFrame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      loadMoreRef.current = null;
      controller.abort();
    };
  }, [initialError, measurePageSize, searchRequest]);

  const countLabel = results
    ? `${results.matchingCount} ${results.matchingCount === 1 ? 'recipe' : 'recipes'} found`
    : '';
  const error = requestError;

  return (
    <>
      <p className="find-recipes-count" role={error && !results ? 'alert' : 'status'}>
        {results ? countLabel : (error ?? (isLoading ? 'Loading recipes...' : ''))}
      </p>
      <div data-find-grid-measurement="" ref={measurementRef}>
        {results?.matchingCount === 0 && (
          <p className="recipe-empty-state">
            {hasCriteria
              ? 'No recipes match these search criteria.'
              : 'Your collection has no active recipes.'}
          </p>
        )}
        {results && results.matchingCount > 0 && (
          <AlternatingRecipeGrid className="find-recipes-grid-find">
            {results.recipes.map((recipe) => {
              const markerState = results.markers[recipe.recipe_id];
              const opinion = results.opinions[recipe.recipe_id];
              const photo = results.photos[recipe.recipe_id];
              return (
                <li key={recipe.recipe_id}>
                  <Link href={`/recipes/${recipe.recipe_id}`}>
                    <RecipeGridMarkerIndicators
                      starred={markerState?.is_starred ?? false}
                      hearted={markerState?.is_hearted ?? false}
                      score={markerState?.score}
                    />
                    {photo && (
                      <RecipeGridPhoto
                        isWillNotTry={recipe.state === 'will_not_try'}
                        photo={photo}
                        recipeName={recipe.recipe_name}
                      />
                    )}
                    <strong>{recipe.recipe_name}</strong>
                    <span className="find-recipes-grid-metadata find-recipes-grid-find-metadata">
                      <span className="find-recipes-grid-find-publication">
                        <em>{recipe.publication_name ?? 'Recipe Tin'}</em>
                      </span>
                      <span className="find-recipes-grid-find-row">
                        <span className="find-recipes-grid-context find-recipes-grid-find-context">
                          <span className="find-recipes-grid-state" data-state={recipe.state}>
                            {recipe.state === 'want_to_try' ? 'Try' : recipe.state_label}
                          </span>
                          {opinion && (
                            <>
                              <span aria-hidden="true"> ~ </span>
                              <span
                                className="find-recipes-grid-opinion"
                                style={{
                                  color: getOpinionColor(opinion.opinion_color_key),
                                }}
                              >
                                <span className="visually-hidden">
                                  {opinion.category === 'enthusiasm' ? 'Enthusiasm: ' : 'Verdict: '}
                                </span>
                                {opinion.display_value}
                              </span>
                            </>
                          )}
                        </span>
                        {recipe.total_time_minutes !== null && recipe.total_time_minutes > 0 && (
                          <span className="find-recipes-grid-find-time">
                            {recipe.total_time_minutes} min
                          </span>
                        )}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </AlternatingRecipeGrid>
        )}
        <div ref={sentinelRef} className="find-recipes-grid-loading">
          {error && results && <p role="alert">{error}</p>}
          <p role="status">
            {isLoading && results
              ? 'Loading more recipes...'
              : results && results.matchingCount > 0 && !hasMore
                ? 'All recipes loaded.'
                : ''}
          </p>
          {((error && !initialError) || hasMore) && (
            <button
              className="recipe-explorer-trigger"
              disabled={isLoading}
              onClick={() => loadMoreRef.current?.()}
              type="button"
            >
              {error ? 'Retry' : 'Load more'}
            </button>
          )}
        </div>
      </div>
    </>
  );
}
