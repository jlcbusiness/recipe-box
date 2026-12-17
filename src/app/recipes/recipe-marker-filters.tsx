'use client';

import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import type { ExplorerTagResultMode } from '../../lib/explorer-state';
import type {
  RecipeSearchColumnSelections,
  RecipeSearchFilter,
  RecipeSearchSortKey,
} from '../../lib/recipes/search';
import { RecipeMarkerIcon } from './recipe-marker-icons';
import { RecipeWillNotTryIcon } from './recipe-will-not-try-icon';

const markerFilters = [
  { field: 'starred', marker: 'star', label: 'Star' },
  { field: 'hearted', marker: 'heart', label: 'Heart' },
] as const;

function isWillNotTryExclusion(filter: RecipeSearchFilter) {
  return (
    filter.field === 'state' &&
    filter.operator === 'not_in' &&
    Array.isArray(filter.value) &&
    filter.value.length === 1 &&
    filter.value[0] === 'will_not_try'
  );
}

export function RecipeMarkerFilters({
  action,
  columnSelections,
  direction,
  filters,
  mainIngredientsOnly = false,
  query,
  tagResultMode = 'any',
  sort,
  tab,
  view,
}: {
  action: string;
  columnSelections: RecipeSearchColumnSelections;
  direction: 'asc' | 'desc';
  filters: RecipeSearchFilter[];
  mainIngredientsOnly?: boolean;
  query?: string;
  tagResultMode?: ExplorerTagResultMode;
  sort: RecipeSearchSortKey;
  tab?: string;
  view: 'details' | 'grid' | 'list';
}) {
  const router = useRouter();
  const keyedFilters = (() => {
    const occurrences = new Map<string, number>();
    const toggles = [
      ...markerFilters.map(({ field, label, marker }) => ({
        key: field,
        label,
        marker,
        isActive: (filter: RecipeSearchFilter) =>
          filter.field === field &&
          filter.operator === 'is' &&
          Array.isArray(filter.value) &&
          filter.value.includes('true'),
        removeFilter: (filter: RecipeSearchFilter) => filter.field === field,
        createFilter: (): RecipeSearchFilter => ({ field, operator: 'is', value: ['true'] }),
      })),
      {
        key: 'will-not-try',
        label: 'Will not try',
        marker: 'will-not-try' as const,
        isActive: isWillNotTryExclusion,
        removeFilter: isWillNotTryExclusion,
        createFilter: (): RecipeSearchFilter => ({
          field: 'state',
          operator: 'not_in',
          value: ['will_not_try'],
        }),
      },
    ];

    return toggles.map(({ createFilter, isActive, key, label, marker, removeFilter }) => {
      const filterIsPresent = filters.some(isActive);
      const active = key === 'will-not-try' ? !filterIsPresent : filterIsPresent;
      const nextFilters = filters.filter((filter) => !removeFilter(filter));
      const shouldAddFilter = key === 'will-not-try' ? active : !active;
      if (shouldAddFilter) nextFilters.push(createFilter());

      const serializedFilters = nextFilters.map((filter) => {
        const serialized = JSON.stringify(filter);
        const occurrence = occurrences.get(serialized) ?? 0;
        occurrences.set(serialized, occurrence + 1);
        return { filter, key: `${serialized}-${occurrence}` };
      });

      return {
        active,
        ariaLabel:
          key === 'will-not-try' ? 'Include Will not try recipes' : `Filter recipes by ${label}`,
        key,
        marker,
        serializedFilters,
      };
    });
  })();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    new FormData(event.currentTarget).forEach((value, name) => {
      if (typeof value !== 'string') {
        throw new Error('Recipe marker filters cannot submit files.');
      }
      params.append(name, value);
    });
    router.push(`${action}?${params.toString()}`, { scroll: false });
  }

  return (
    <fieldset className="recipe-marker-filters" data-tab={tab}>
      <legend className="visually-hidden">Filter recipe results</legend>
      {keyedFilters.map(({ active, ariaLabel, key, marker, serializedFilters }) => (
        <form action={action} key={key} method="get" onSubmit={handleSubmit}>
          {query !== undefined && query && <input name="q" type="hidden" value={query} />}
          {mainIngredientsOnly && <input name="main" type="hidden" value="1" />}
          {tab && <input name="tab" type="hidden" value={tab} />}
          <input name="sort" type="hidden" value={sort} />
          <input name="direction" type="hidden" value={direction} />
          <input name="view" type="hidden" value={view} />
          {tagResultMode === 'all' && <input name="column_tags_result" type="hidden" value="all" />}
          {Object.entries(columnSelections).flatMap(([key, values]) => {
            if (values === undefined) return [];
            const name = `column_${key}`;
            return values.length === 0
              ? [<input key={name} name={name} type="hidden" value="__none__" />]
              : values.map((value) => (
                  <input key={`${name}-${value}`} name={name} type="hidden" value={value} />
                ));
          })}
          {serializedFilters.map(({ filter, key }) => (
            <input key={key} name="filter" type="hidden" value={JSON.stringify(filter)} />
          ))}
          <button
            aria-label={ariaLabel}
            aria-pressed={active}
            className="recipe-marker-filter-toggle"
            data-marker={marker === 'will-not-try' ? marker : key}
            type="submit"
          >
            {marker === 'will-not-try' ? (
              <RecipeWillNotTryIcon className="recipe-marker-filter-will-not-try-icon" size={19} />
            ) : (
              <RecipeMarkerIcon marker={marker} size={19} />
            )}
          </button>
        </form>
      ))}
    </fieldset>
  );
}
