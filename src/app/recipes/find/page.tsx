import { ArrowDown, ArrowUp } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  createExplorerState,
  defaultExplorerDisplayPreferences,
  getExplorerColumns,
  getQueryAutoSelectColumns,
  hasPersistedExplorerUrlState,
  serializeExplorerState,
} from '../../../lib/explorer-state';
import { getExplorerState, getRecipeColumnSettings } from '../../../lib/explorer-state-data';
import { getPrimaryRecipePhotos } from '../../../lib/media/data';
import { decodeAdvancedRules, QueryLogicError } from '../../../lib/query-logic';
import {
  getIngredients,
  getPublications,
  getRecipeExplorerColumnValues,
  getRecipeExplorerGridOpinionValues,
  getRecipeMarkerStates,
  getRecipePicklists,
  getRecipeTagChipsByRecipe,
  getTags,
  recipeStateLabels,
} from '../../../lib/recipes/data';
import type { OpinionColorKey } from '../../../lib/recipes/opinion-colors';
import { getOpinionColor } from '../../../lib/recipes/opinion-colors';
import {
  getRecipeSearchColumnFacetValues,
  getRecipeSearchComparisonColumn,
  getRecipeSearchFacetValues,
  getRecipeSearchSortOptions,
  isRecipeSearchComparisonFilter,
  isRecipeSearchGenericColumnKey,
  mainIngredientTextFilters,
  parseRecipeSearchColumnFilters,
  parseRecipeSearchFilters,
  type RecipeSearchColumnKey,
  type RecipeSearchFacetOption,
  type RecipeSearchFilter,
  type RecipeSearchGenericColumnKey,
  type RecipeSearchSortKey,
  searchRecipes,
} from '../../../lib/recipes/search';
import { createClient } from '../../../lib/supabase/server';
import {
  ExplorerColumnResizeHandle,
  ExplorerListPreferences,
} from '../../explorer-list-preferences';
import { ExplorerStatePersistence } from '../../explorer-state-persistence';
import { LocalDate } from '../../local-date';
import { RecipeListScroll } from '../../recipe-list-scroll';
import { TagChips } from '../../tags/tag-controls';
import { RecipeMarkerFilters } from '../recipe-marker-filters';
import {
  RecipeGridMarkerIndicators,
  RecipeMarkerColumnHeader,
  RecipeMarkerIndicators,
  RecipeMarkerStamp,
} from '../recipe-marker-icons';
import { AlternatingRecipeGrid } from './alternating-recipe-grid';
import {
  MobileRecipeColumnFilters,
  RecipeColumnFilter,
  type RecipeColumnFilterKey,
} from './recipe-column-filter';
import { RecipeFilterBuilder } from './recipe-filter-builder';
import { RecipeGridPhoto } from './recipe-grid-photo';
import {
  RecipeMainIngredientsToggle,
  RecipeSearchInput,
  RecipeSearchModeProvider,
  RecipeSearchTabs,
} from './recipe-search-tabs';
import {
  RecipeSearchClearFilters,
  RecipeSearchPagination,
  RecipeSearchToolbar,
} from './recipe-search-toolbar';

const pageSize = 50;
const dateFormatter = new Intl.DateTimeFormat('en', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
  year: 'numeric',
});
type FindRecipesSearchParams = Record<string, string | string[] | undefined> & {
  q?: string | string[];
  main?: string | string[];
  filter?: string | string[];
  sort?: string;
  direction?: string;
  auto_select_columns?: string;
  no_auto_select_columns?: string;
  query_submitted?: string | string[];
  page?: string;
  tab?: string;
  view?: string;
};
type FindRecipesPageProps = {
  searchParams: Promise<FindRecipesSearchParams>;
};

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

function recipeSortHref(
  params: FindRecipesSearchParams,
  currentSort: RecipeSearchSortKey,
  currentDirection: 'asc' | 'desc',
  targetSort: RecipeSearchSortKey,
) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === 'auto_select_columns' || key === 'no_auto_select_columns' || value === undefined) {
      continue;
    }
    for (const item of Array.isArray(value) ? value : [value]) searchParams.append(key, item);
  }
  searchParams.set('sort', targetSort);
  searchParams.set(
    'direction',
    currentSort === targetSort ? (currentDirection === 'asc' ? 'desc' : 'asc') : 'asc',
  );
  searchParams.set('page', '1');
  searchParams.set('view', 'details');
  return `/recipes/find?${searchParams.toString()}`;
}

export const metadata = {
  title: 'Find Recipes',
};

export default async function FindRecipesPage({ searchParams }: FindRecipesPageProps) {
  const params = await searchParams;
  const supabase = await createClient();
  const [rememberedState, recipeColumnSettings] = await Promise.all([
    getExplorerState(supabase, 'recipes-find'),
    getRecipeColumnSettings(supabase),
  ]);
  const recipeColumns = getExplorerColumns(
    'recipes-find',
    recipeColumnSettings.order,
    recipeColumnSettings.hiddenColumns,
  );
  if (!hasPersistedExplorerUrlState('recipes-find', params)) {
    if (rememberedState) {
      redirect(serializeExplorerState('/recipes/find', rememberedState, true));
    }
  }
  const displayPreferences =
    rememberedState?.display_preferences ??
    defaultExplorerDisplayPreferences('recipes-find', recipeColumns);
  const visibleColumnKeys = new Set(displayPreferences.visible_columns);
  const q = firstValue(params.q);
  const searchMode = params.tab === 'query' ? 'query' : 'search';
  const query = searchMode === 'search' ? q.slice(0, 500) : '';
  const mainIngredientsOnly = searchMode === 'search' && firstValue(params.main) === '1';
  const textFilters = mainIngredientTextFilters(query, mainIngredientsOnly);
  const parsedFilters = parseRecipeSearchFilters(params.filter);
  let advancedInputError: string | null = null;
  for (const filter of parsedFilters.filter(({ field }) => field === 'advanced_rules')) {
    try {
      decodeAdvancedRules(filter);
    } catch (failure) {
      if (!(failure instanceof Error)) throw failure;
      advancedInputError = failure.message;
    }
  }
  const isMarkerFilter = (filter: RecipeSearchFilter) =>
    filter.field === 'starred' || filter.field === 'hearted';
  const isWillNotTryExclusion = (filter: RecipeSearchFilter) =>
    filter.field === 'state' &&
    filter.operator === 'not_in' &&
    Array.isArray(filter.value) &&
    filter.value.length === 1 &&
    filter.value[0] === 'will_not_try';
  const parsedColumnFilters = parseRecipeSearchColumnFilters(params);
  const requestedPage = Math.max(1, Math.min(20_001, Number.parseInt(params.page ?? '1', 10) || 1));
  const [picklists, ingredients, publications, tags, activeRecipes] = await Promise.all([
    getRecipePicklists(supabase),
    getIngredients(supabase),
    getPublications(supabase),
    getTags(supabase),
    supabase.from('recipes').select('id', { count: 'exact', head: true }).is('trashed_at', null),
  ]);

  if (activeRecipes.error) {
    throw new Error('Unable to load recipes.');
  }

  const recipeTinId = publications.find(
    ({ publication_type }) => publication_type === 'collection',
  )?.id;
  const normalizeTinFilter = (filter: RecipeSearchFilter): RecipeSearchFilter => {
    if (filter.field === 'advanced_rules' && !advancedInputError && recipeTinId) {
      const advanced = decodeAdvancedRules(filter);
      return {
        ...filter,
        value: JSON.stringify({
          ...advanced,
          rules: advanced.rules.map((rule) =>
            rule.field === 'publication_id' && Array.isArray(rule.value)
              ? {
                  ...rule,
                  value: rule.value.map((value) =>
                    value === '__recipe_tin__' ? recipeTinId : value,
                  ),
                }
              : rule,
          ),
        }),
      };
    }
    if (filter.field !== 'publication_id' || !recipeTinId) return filter;
    const values = Array.isArray(filter.value)
      ? filter.value.filter((value): value is string | number => value !== undefined)
      : filter.value === undefined
        ? []
        : [filter.value];
    if (!values.includes('__recipe_tin__')) return filter;
    return {
      ...filter,
      value: values.map((value) => (value === '__recipe_tin__' ? recipeTinId : value)),
    };
  };
  const filters = [
    ...(searchMode === 'query'
      ? parsedFilters.filter(
          (filter) => !isMarkerFilter(filter) && !isRecipeSearchComparisonFilter(filter),
        )
      : []),
    ...parsedFilters.filter(isMarkerFilter),
    ...(searchMode === 'search' ? parsedFilters.filter(isWillNotTryExclusion) : []),
    ...parsedFilters.filter(isRecipeSearchComparisonFilter),
  ].map(normalizeTinFilter);
  const searchQuickFilters = filters.filter(
    (filter) => isMarkerFilter(filter) || isWillNotTryExclusion(filter),
  );
  const builderFilters =
    searchMode === 'query'
      ? filters.filter((filter) => !isRecipeSearchComparisonFilter(filter))
      : [];
  const querySubmitted = firstValue(params.query_submitted) === '1' || builderFilters.length > 0;
  const columnSelections = {
    ...parsedColumnFilters.selections,
    ...(recipeTinId && parsedColumnFilters.selections.publication
      ? {
          publication: parsedColumnFilters.selections.publication.map((value) =>
            value === '__recipe_tin__' ? recipeTinId : value,
          ),
        }
      : {}),
  };
  const columnFilters = parsedColumnFilters.filters.map(normalizeTinFilter);
  const combinedFilters = [...filters, ...columnFilters];
  const view = params.view === 'grid' ? 'grid' : params.view === 'list' ? 'list' : 'details';
  const consumeAutoSelectRequest =
    searchMode === 'query' && firstValue(params.auto_select_columns) === '1';
  const autoSelectRequestKey = JSON.stringify(
    params.filter === undefined
      ? []
      : Array.isArray(params.filter)
        ? params.filter
        : [params.filter],
  );
  const queryFilterColumns =
    consumeAutoSelectRequest &&
    !advancedInputError &&
    firstValue(params.no_auto_select_columns) !== '1'
      ? getQueryAutoSelectColumns(filters, recipeColumns)
      : [];
  const queryAutoSelectColumns = view === 'details' ? queryFilterColumns : [];
  const queryVisibleColumnKeys = new Set([...visibleColumnKeys, ...queryFilterColumns]);
  const visibleSortColumns = recipeColumns.filter(
    ({ key, required }) => required || queryVisibleColumnKeys.has(key),
  );
  const allSortColumns = recipeColumns.some(({ key }) => key === 'score')
    ? recipeColumns
    : [...recipeColumns, { key: 'score', label: 'Rating' }];
  const allSortOptions = getRecipeSearchSortOptions(allSortColumns, true);
  const sortOptions = getRecipeSearchSortOptions(
    [
      ...visibleSortColumns,
      ...(visibleSortColumns.some(({ key }) => key === 'score')
        ? []
        : [{ key: 'score', label: 'Rating' }]),
    ],
    true,
  );
  const sortKey = sortOptions.some(({ value }) => value === params.sort)
    ? (params.sort as RecipeSearchSortKey)
    : query.trim()
      ? 'relevance'
      : 'name';
  const sortDirection = params.direction === 'desc' ? 'desc' : 'asc';
  const searchFilters = [...textFilters, ...combinedFilters];
  const visibleMobileColumnFacetKeys = recipeColumns
    .filter(({ key }) => visibleColumnKeys.has(key) && isRecipeSearchGenericColumnKey(key))
    .map(({ key }) => key as RecipeSearchGenericColumnKey);
  const searchOptions = {
    filters: searchFilters,
    sortKey,
    sortDirection,
    limit: pageSize,
  } as const;
  let page = requestedPage;
  let results: Awaited<ReturnType<typeof searchRecipes>> = [];
  let matchingCount = 0;
  let pageCount = 1;
  let recipePhotos: Awaited<ReturnType<typeof getPrimaryRecipePhotos>> = new Map();
  let nameFacets: Awaited<ReturnType<typeof getRecipeSearchFacetValues>> = [];
  let publicationFacets: Awaited<ReturnType<typeof getRecipeSearchFacetValues>> = [];
  let stateFacets: Awaited<ReturnType<typeof getRecipeSearchFacetValues>> = [];
  let totalTimeFacets: Awaited<ReturnType<typeof getRecipeSearchFacetValues>> = [];
  let opinionFacets: Awaited<ReturnType<typeof getRecipeSearchFacetValues>> = [];
  let mealTypeFacets: Awaited<ReturnType<typeof getRecipeSearchFacetValues>> = [];
  let foodTypeFacets: Awaited<ReturnType<typeof getRecipeSearchFacetValues>> = [];
  let pageFacets: Awaited<ReturnType<typeof getRecipeSearchFacetValues>> = [];
  let urlFacets: Awaited<ReturnType<typeof getRecipeSearchFacetValues>> = [];
  let citationFacets: Awaited<ReturnType<typeof getRecipeSearchFacetValues>> = [];
  let mobileColumnFacets: Partial<Record<RecipeSearchColumnKey, RecipeSearchFacetOption[]>> = {};
  let recipeColumnValues = new Map<string, Record<string, string | null>>();
  let recipeGridOpinionValues: Awaited<ReturnType<typeof getRecipeExplorerGridOpinionValues>> =
    new Map();
  let recipeMarkerStates: Awaited<ReturnType<typeof getRecipeMarkerStates>> = new Map();
  let recipeTagChips: Awaited<ReturnType<typeof getRecipeTagChipsByRecipe>> = new Map();
  let searchError: string | null = null;

  try {
    if (advancedInputError) throw new QueryLogicError(advancedInputError);
    results = await searchRecipes(supabase, query, {
      ...searchOptions,
    });
    let resultCount = results[0]?.total_count;

    if (resultCount === undefined && page > 1) {
      const firstPage = await searchRecipes(supabase, query, {
        ...searchOptions,
        limit: 1,
        offset: 0,
      });
      resultCount = firstPage[0]?.total_count;
    }

    matchingCount =
      resultCount ?? (query.trim() || combinedFilters.length > 0 ? 0 : (activeRecipes.count ?? 0));
    pageCount = Math.max(1, Math.ceil(matchingCount / pageSize));
    if (page > pageCount) {
      page = pageCount;
      results = await searchRecipes(supabase, query, {
        ...searchOptions,
        offset: (page - 1) * pageSize,
      });
    }

    [
      recipePhotos,
      nameFacets,
      publicationFacets,
      stateFacets,
      totalTimeFacets,
      opinionFacets,
      mealTypeFacets,
      foodTypeFacets,
      pageFacets,
      urlFacets,
      citationFacets,
      mobileColumnFacets,
      recipeColumnValues,
      recipeGridOpinionValues,
      recipeMarkerStates,
      recipeTagChips,
    ] = await Promise.all([
      view === 'grid'
        ? getPrimaryRecipePhotos(
            supabase,
            results.map(({ recipe_id }) => recipe_id),
          )
        : Promise.resolve(new Map()),
      getRecipeSearchFacetValues(
        supabase,
        query,
        [...textFilters, ...filters, ...columnFilters.filter(({ field }) => field !== 'name')],
        'name',
      ),
      getRecipeSearchFacetValues(
        supabase,
        query,
        [
          ...textFilters,
          ...filters,
          ...columnFilters.filter(({ field }) => field !== 'publication_id'),
        ],
        'publication_id',
      ),
      getRecipeSearchFacetValues(
        supabase,
        query,
        [...textFilters, ...filters, ...columnFilters.filter(({ field }) => field !== 'state')],
        'state',
      ),
      getRecipeSearchFacetValues(
        supabase,
        query,
        [
          ...textFilters,
          ...filters,
          ...columnFilters.filter(({ field }) => field !== 'total_time_minutes'),
        ],
        'total_time_minutes',
      ),
      getRecipeSearchFacetValues(
        supabase,
        query,
        [...textFilters, ...filters, ...columnFilters.filter(({ field }) => field !== 'opinion')],
        'opinion',
      ),
      getRecipeSearchFacetValues(
        supabase,
        query,
        [...textFilters, ...filters, ...columnFilters.filter(({ field }) => field !== 'meal_type')],
        'meal_type',
      ),
      getRecipeSearchFacetValues(
        supabase,
        query,
        [...textFilters, ...filters, ...columnFilters.filter(({ field }) => field !== 'food_type')],
        'food_type',
      ),
      getRecipeSearchFacetValues(
        supabase,
        query,
        [
          ...textFilters,
          ...filters,
          ...columnFilters.filter(({ field }) => field !== 'publication_page'),
        ],
        'publication_page',
      ),
      getRecipeSearchFacetValues(
        supabase,
        query,
        [
          ...textFilters,
          ...filters,
          ...columnFilters.filter(({ field }) => field !== 'recipe_url'),
        ],
        'recipe_url',
      ),
      getRecipeSearchFacetValues(
        supabase,
        query,
        [...textFilters, ...filters, ...columnFilters.filter(({ field }) => field !== 'citation')],
        'citation',
      ),
      view === 'details' && visibleMobileColumnFacetKeys.length > 0
        ? getRecipeSearchColumnFacetValues(
            supabase,
            query,
            searchFilters,
            visibleMobileColumnFacetKeys,
          )
        : Promise.resolve({}),
      view === 'details'
        ? getRecipeExplorerColumnValues(
            supabase,
            results.map(({ recipe_id }) => recipe_id),
            true,
          )
        : Promise.resolve(new Map<string, Record<string, string | null>>()),
      view === 'grid'
        ? getRecipeExplorerGridOpinionValues(
            supabase,
            results.map(({ recipe_id }) => recipe_id),
          )
        : Promise.resolve(
            new Map<
              string,
              {
                category: 'enthusiasm' | 'verdict';
                display_value: string;
                opinion_color_key: OpinionColorKey | null;
              }
            >(),
          ),
      view !== 'details'
        ? getRecipeMarkerStates(
            supabase,
            results.map(({ recipe_id }) => recipe_id),
          )
        : Promise.resolve(new Map()),
      view === 'list'
        ? getRecipeTagChipsByRecipe(
            supabase,
            results.map(({ recipe_id }) => recipe_id),
          )
        : Promise.resolve(new Map()),
    ]);
  } catch (failure) {
    searchError =
      failure instanceof QueryLogicError
        ? `Invalid Advanced Rules: ${failure.message}`
        : searchMode === 'query'
          ? 'Unable to search recipes. Your query refinements are preserved. Try again.'
          : 'Unable to search recipes. Your search is preserved. Try again.';
    results = [];
    matchingCount = 0;
    pageCount = 1;
  }

  const filterOptions = {
    food_type: picklists
      .filter(({ category }) => category === 'food_type')
      .map(({ id, display_value }) => ({ value: id, label: display_value })),
    visibility: [
      { value: 'private', label: 'Private' },
      { value: 'linkable', label: 'Linkable' },
    ],
    meal_type: picklists
      .filter(({ category }) => category === 'meal_type')
      .map(({ id, display_value }) => ({ value: id, label: display_value })),
    cuisine: picklists
      .filter(({ category }) => category === 'cuisine')
      .map(({ id, display_value }) => ({ value: id, label: display_value })),
    equipment: picklists
      .filter(({ category }) => category === 'equipment')
      .map(({ id, display_value }) => ({ value: id, label: display_value })),
    ingredient: ingredients.map(({ id, name }) => ({ value: id, label: name })),
    main_ingredient: ingredients.map(({ id, name }) => ({ value: id, label: name })),
    verdict: picklists
      .filter(({ category }) => category === 'verdict')
      .map(({ id, display_value }) => ({ value: id, label: display_value })),
    enthusiasm: picklists
      .filter(({ category }) => category === 'enthusiasm')
      .map(({ id, display_value }) => ({ value: id, label: display_value })),
    publication_id: [...publications.map(({ id, name }) => ({ value: id, label: name }))],
    tag: tags.map(({ id, name }) => ({ value: id, label: name })),
  };

  const countLabel = `${matchingCount} ${matchingCount === 1 ? 'recipe' : 'recipes'} found`;
  const hasCriteria = Boolean(query.trim() || combinedFilters.length > 0);
  const columnFilterOptions = {
    name: nameFacets,
    publication: publicationFacets,
    state: stateFacets,
    visibility: [
      { value: 'private', label: 'Private' },
      { value: 'linkable', label: 'Linkable' },
    ],
    total_time_minutes: totalTimeFacets,
    publication_page: pageFacets,
    recipe_url: urlFacets,
    citation: citationFacets,
    made_count: [],
    last_made_at: [],
  };
  const mobileColumnFilterOptions = {
    ...columnFilterOptions,
    opinion: opinionFacets,
    meal_type: mealTypeFacets,
    food_type: foodTypeFacets,
  };
  const isFilterColumn = (key: string): key is keyof typeof columnFilterOptions =>
    key in columnFilterOptions;
  const isMobileFilterColumn = (key: string): key is keyof typeof mobileColumnFilterOptions =>
    key in mobileColumnFilterOptions;
  const mobileColumnFilterFields = recipeColumns.map(({ key, label }) => ({
    field: key as RecipeColumnFilterKey,
    label,
    comparisonKind: getRecipeSearchComparisonColumn(key)?.kind,
    comparisonFilter: filters.find(
      (filter) => filter.field === getRecipeSearchComparisonColumn(key)?.filterField,
    ),
    options:
      (isMobileFilterColumn(key) ? mobileColumnFilterOptions[key] : undefined) ??
      mobileColumnFacets[key as RecipeSearchColumnKey] ??
      [],
  }));
  const hasActiveFilters = Boolean(mainIngredientsOnly || combinedFilters.length > 0);
  const columnFilter = (field: keyof typeof columnFilterOptions, compact = false) => {
    const comparisonColumn = getRecipeSearchComparisonColumn(field);
    return (
      <RecipeColumnFilter
        action="/recipes/find"
        baseFilters={filters.filter((filter) => filter.field !== comparisonColumn?.filterField)}
        baseQuery={query}
        columnSelections={columnSelections}
        compact={compact}
        comparisonFilter={
          comparisonColumn
            ? filters.find((filter) => filter.field === comparisonColumn.filterField)
            : undefined
        }
        comparisonKind={comparisonColumn?.kind}
        direction={sortDirection}
        field={field}
        mainIngredientsOnly={mainIngredientsOnly}
        options={columnFilterOptions[field]}
        querySubmitted={querySubmitted}
        selectedValues={columnSelections[field]}
        sort={sortKey}
        view={view}
      />
    );
  };
  const serializedColumns = Object.entries(columnSelections).flatMap(([key, values]) => {
    if (values === undefined) return [];
    const name = `column_${key}`;
    if (values.length === 0)
      return [<input key={name} name={name} type="hidden" value="__none__" />];
    return values.map((value) => (
      <input key={`${name}-${value}`} name={name} type="hidden" value={value} />
    ));
  });
  const explorerState = createExplorerState('recipes-find', {
    ...(rememberedState?.display_preferences
      ? { schema_version: 2, display_preferences: rememberedState.display_preferences }
      : {}),
    column_filters: Object.fromEntries(
      Object.entries(columnSelections).filter(([, selections]) => selections !== undefined),
    ),
    filters,
    sort: sortKey,
    direction: sortDirection,
    view,
  });

  return (
    <RecipeSearchModeProvider initialMode={searchMode}>
      <main className="recipes-main find-recipes" aria-labelledby="page-title">
        {explorerState && <ExplorerStatePersistence context="recipes-find" state={explorerState} />}
        <div className="recipe-page-heading">
          <div>
            <h1 id="page-title">Search</h1>
          </div>
        </div>

        <search aria-label="Search recipes" className="find-recipes-form">
          <form action="/recipes/find" method="get">
            <RecipeSearchTabs
              searchPanel={
                <div className="find-recipes-search-panel">
                  <div className="find-recipes-form-controls">
                    <RecipeSearchInput
                      defaultValue={query}
                      id="recipe-search"
                      label="Search recipes"
                    />
                    <button className="recipe-primary-button" formNoValidate type="submit">
                      Search
                    </button>
                  </div>
                  <RecipeMainIngredientsToggle defaultChecked={mainIngredientsOnly} />
                </div>
              }
              queryPanel={
                <RecipeFilterBuilder
                  key={JSON.stringify(builderFilters)}
                  disableAutoSelectColumns={firstValue(params.no_auto_select_columns) === '1'}
                  filters={builderFilters}
                  maxFilters={10 - columnFilters.length}
                  options={filterOptions}
                  querySubmitted={querySubmitted}
                  showAutoSelectColumns={view === 'details'}
                  title="Query refinements"
                />
              }
            />

            <input
              disabled={searchMode !== 'query' && !querySubmitted}
              name="query_submitted"
              type="hidden"
              value="1"
            />
            <input name="sort" type="hidden" value={sortKey} />
            <input name="direction" type="hidden" value={sortDirection} />
            <input name="view" type="hidden" value={view} />
            {searchMode !== 'query' &&
              searchQuickFilters.map((filter) => (
                <input
                  key={filter.field}
                  name="filter"
                  type="hidden"
                  value={JSON.stringify(filter)}
                />
              ))}
            {serializedColumns}
          </form>
        </search>

        <ExplorerListPreferences
          autoSelectColumns={queryAutoSelectColumns}
          autoSelectRequestKey={consumeAutoSelectRequest ? autoSelectRequestKey : null}
          columnDefinitions={recipeColumns}
          consumeAutoSelectRequest={consumeAutoSelectRequest}
          context="recipes-find"
          initialPreferences={displayPreferences}
          showControl={view === 'details' && explorerState !== null}
          state={
            explorerState ?? {
              schema_version: 1,
              filters: [],
              sort: sortKey,
              direction: sortDirection,
              view,
            }
          }
          toolbar={
            <RecipeSearchToolbar
              columnSelections={columnSelections}
              direction={sortDirection}
              filters={filters}
              mainIngredientsOnly={mainIngredientsOnly}
              options={sortOptions}
              path="/recipes/find"
              query={query}
              querySubmitted={querySubmitted}
              sort={sortKey}
              view={view}
              viewOptions={[
                { value: 'details', label: 'Details' },
                { value: 'list', label: 'List' },
                { value: 'grid', label: 'Grid' },
              ]}
            />
          }
          toolbarTrailing={
            searchMode === 'search' ? (
              <RecipeMarkerFilters
                key="marker-filters"
                action="/recipes/find"
                columnSelections={columnSelections}
                direction={sortDirection}
                filters={filters}
                mainIngredientsOnly={mainIngredientsOnly}
                query={query}
                sort={sortKey}
                view={view}
              />
            ) : null
          }
          toolbarAction={
            hasActiveFilters ? (
              <RecipeSearchClearFilters
                key="clear-filters"
                direction={sortDirection}
                path="/recipes/find"
                querySubmitted={querySubmitted}
                query={query}
                sort={sortKey}
                view={view}
                placement="toolbar"
              />
            ) : null
          }
        >
          <p className="find-recipes-count" role={searchError ? 'alert' : 'status'}>
            {searchError ?? countLabel}
          </p>

          {view === 'details' && (
            <nav aria-label="Filter recipe columns" className="find-recipes-mobile-filters">
              <MobileRecipeColumnFilters
                action="/recipes/find"
                baseFilters={filters}
                baseQuery={query}
                columnSelections={columnSelections}
                direction={sortDirection}
                fields={mobileColumnFilterFields}
                mainIngredientsOnly={mainIngredientsOnly}
                querySubmitted={querySubmitted}
                sort={sortKey}
                view={view}
                clearAction={
                  hasActiveFilters ? (
                    <RecipeSearchClearFilters
                      key="mobile-clear-filters"
                      direction={sortDirection}
                      path="/recipes/find"
                      querySubmitted={querySubmitted}
                      query={query}
                      sort={sortKey}
                      view={view}
                      placement="mobile-details"
                    />
                  ) : null
                }
                showClearButton={false}
              />
            </nav>
          )}

          {searchError ? null : matchingCount === 0 ? (
            <p className="recipe-empty-state">
              {hasCriteria
                ? 'No recipes match these search criteria.'
                : 'Your collection has no active recipes.'}
            </p>
          ) : view === 'details' ? (
            <RecipeListScroll>
              <table className="recipe-list find-recipes-list">
                <thead>
                  <tr>
                    {recipeColumns.map(({ key, label, minWidth }) => {
                      const sortableOption = allSortOptions.find((option) => option.value === key);
                      const markerHeader =
                        key === 'starred' ? (
                          <RecipeMarkerColumnHeader label={label} marker="star" />
                        ) : key === 'hearted' ? (
                          <RecipeMarkerColumnHeader label={label} marker="heart" />
                        ) : null;
                      return (
                        <th
                          aria-sort={
                            sortKey === key
                              ? sortDirection === 'asc'
                                ? 'ascending'
                                : 'descending'
                              : undefined
                          }
                          data-explorer-column={key}
                          key={key}
                          style={{ minWidth: `${minWidth}px` }}
                          scope="col"
                        >
                          <div className="recipe-list-column-heading">
                            {sortableOption ? (
                              <Link
                                aria-label={`Sort by ${label} ${
                                  sortKey === key && sortDirection === 'asc'
                                    ? 'descending'
                                    : 'ascending'
                                }`}
                                className="recipe-list-sort-header"
                                href={recipeSortHref(
                                  params,
                                  sortKey,
                                  sortDirection,
                                  sortableOption.value,
                                )}
                              >
                                {markerHeader ??
                                  (key === 'score' ? <abbr title="Rating">Rtg</abbr> : label)}
                                {sortKey === key &&
                                  (sortDirection === 'asc' ? (
                                    <ArrowUp aria-hidden="true" size={14} />
                                  ) : (
                                    <ArrowDown aria-hidden="true" size={14} />
                                  ))}
                              </Link>
                            ) : (
                              (markerHeader ?? label)
                            )}
                            {isFilterColumn(key) && columnFilter(key, true)}
                            <ExplorerColumnResizeHandle column={key} />
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {results.map((recipe) => {
                    const details = recipeColumnValues.get(recipe.recipe_id);
                    const opinionColor = getOpinionColor(details?.opinion_color_key);
                    return (
                      <tr key={recipe.recipe_id}>
                        {recipeColumns.map(({ key, label }) => {
                          let value =
                            key === 'publication'
                              ? (recipe.publication_name ?? 'Recipe Tin')
                              : key === 'state'
                                ? recipeStateLabels[recipe.state]
                                : (details?.[key] ?? null);
                          if (key === 'name') value = recipe.recipe_name;
                          if (key === 'score') value = details?.score ?? null;
                          if (key === 'total_time_minutes') {
                            value = recipe.total_time_minutes?.toString() ?? null;
                          }
                          if (key === 'created_at' || key === 'updated_at') {
                            value = value ? dateFormatter.format(new Date(value)) : null;
                          } else if (key.endsWith('_time_minutes')) {
                            value = value ? `${value} min` : null;
                          }

                          return (
                            <td
                              data-explorer-column={key}
                              data-label={label}
                              key={key}
                              style={
                                key === 'opinion' && opinionColor
                                  ? { color: opinionColor }
                                  : undefined
                              }
                            >
                              {key === 'name' ? (
                                <Link
                                  className="find-recipes-mobile-link"
                                  href={`/recipes/${recipe.recipe_id}`}
                                >
                                  <span className="find-recipes-mobile-copy">
                                    <span className="mobile-details-title-row">
                                      <span className="mobile-details-title-text find-recipes-mobile-title">
                                        {recipe.recipe_name}
                                      </span>
                                      {(details?.starred === 'true' ||
                                        details?.hearted === 'true' ||
                                        (details?.score !== null &&
                                          details?.score !== undefined)) && (
                                        <span className="mobile-details-title-markers">
                                          {details?.score !== null &&
                                            details?.score !== undefined && (
                                              <span
                                                className="mobile-details-title-rating"
                                                data-explorer-column="score"
                                              >
                                                <span className="visually-hidden">Rating </span>
                                                <span
                                                  className={
                                                    Number(details.score) < 0
                                                      ? 'recipe-score-negative'
                                                      : undefined
                                                  }
                                                >
                                                  {details.score}
                                                </span>
                                              </span>
                                            )}
                                          {details?.starred === 'true' && (
                                            <span data-explorer-column="starred">
                                              <RecipeMarkerStamp label="Starred" marker="star" />
                                            </span>
                                          )}
                                          {details?.hearted === 'true' && (
                                            <span data-explorer-column="hearted">
                                              <RecipeMarkerStamp label="Hearted" marker="heart" />
                                            </span>
                                          )}
                                        </span>
                                      )}
                                    </span>
                                    <span className="find-recipes-mobile-metadata">
                                      <span data-explorer-column="publication">
                                        {recipe.publication_name ?? 'Recipe Tin'}
                                      </span>
                                      <span aria-hidden="true" data-explorer-separator="state">
                                        {' ~ '}
                                      </span>
                                      <span
                                        className={
                                          recipe.state === 'will_not_try'
                                            ? 'recipe-state-will-not-try'
                                            : undefined
                                        }
                                        data-explorer-column="state"
                                      >
                                        {recipeStateLabels[recipe.state]}
                                      </span>
                                      {recipe.total_time_minutes !== null &&
                                        recipe.total_time_minutes > 0 && (
                                          <>
                                            <span
                                              aria-hidden="true"
                                              data-explorer-separator="total_time_minutes"
                                            >
                                              {' ~ '}
                                            </span>
                                            <span data-explorer-column="total_time_minutes">
                                              {recipe.total_time_minutes} min
                                            </span>
                                          </>
                                        )}
                                      {details?.opinion && (
                                        <span
                                          data-explorer-column="opinion"
                                          style={opinionColor ? { color: opinionColor } : undefined}
                                        >
                                          <span aria-hidden="true"> ~ </span>
                                          {details.opinion}
                                        </span>
                                      )}
                                    </span>
                                  </span>
                                </Link>
                              ) : key === 'state' ? (
                                <span
                                  className={
                                    recipe.state === 'will_not_try'
                                      ? 'recipe-state-will-not-try'
                                      : undefined
                                  }
                                >
                                  {value || '—'}
                                </span>
                              ) : key === 'starred' || key === 'hearted' ? (
                                details?.[key] === 'true' ? (
                                  <RecipeMarkerStamp
                                    label={key === 'starred' ? 'Starred' : 'Hearted'}
                                    marker={key === 'starred' ? 'star' : 'heart'}
                                  />
                                ) : null
                              ) : key === 'last_made_at' && value !== null ? (
                                <LocalDate value={value} />
                              ) : key === 'score' && value !== null ? (
                                <span
                                  className={
                                    Number(value) < 0 ? 'recipe-score-negative' : undefined
                                  }
                                >
                                  {value}
                                </span>
                              ) : key === 'recipe_url' && value ? (
                                <a href={value}>{value}</a>
                              ) : (
                                value || '—'
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </RecipeListScroll>
          ) : view === 'list' ? (
            <ul className="recipe-explorer-simple-list">
              {results.map((recipe) => {
                const markerState = recipeMarkerStates.get(recipe.recipe_id);
                return (
                  <li key={recipe.recipe_id}>
                    <div className="recipe-explorer-simple-list-row">
                      <Link href={`/recipes/${recipe.recipe_id}`}>{recipe.recipe_name}</Link>
                      {(recipeTagChips.get(recipe.recipe_id)?.length ?? 0) > 0 && (
                        <div className="recipe-explorer-list-tags">
                          <TagChips tags={recipeTagChips.get(recipe.recipe_id) ?? []} />
                        </div>
                      )}
                      <span className="recipe-explorer-list-signals">
                        {markerState?.score !== null && markerState?.score !== undefined && (
                          <span className="recipe-score-indicator">
                            <span className="visually-hidden">Rating </span>
                            <span
                              className={
                                markerState.score < 0 ? 'recipe-score-negative' : undefined
                              }
                            >
                              {markerState.score}
                            </span>
                          </span>
                        )}
                        <RecipeMarkerIndicators
                          starred={markerState?.is_starred ?? false}
                          hearted={markerState?.is_hearted ?? false}
                        />
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <AlternatingRecipeGrid className="find-recipes-grid-find">
              {results.map((recipe) => {
                const markerState = recipeMarkerStates.get(recipe.recipe_id);
                const opinion = recipeGridOpinionValues.get(recipe.recipe_id);
                const photo = recipePhotos.get(recipe.recipe_id);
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
                              {recipe.state === 'want_to_try'
                                ? 'Try'
                                : recipeStateLabels[recipe.state]}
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
                                    {opinion.category === 'enthusiasm'
                                      ? 'Enthusiasm: '
                                      : 'Verdict: '}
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

          {pageCount > 1 && (
            <RecipeSearchPagination
              columnSelections={columnSelections}
              direction={sortDirection}
              filters={filters}
              mainIngredientsOnly={mainIngredientsOnly}
              page={page}
              pageCount={pageCount}
              path="/recipes/find"
              query={query}
              querySubmitted={querySubmitted}
              sort={sortKey}
              view={view}
            />
          )}
        </ExplorerListPreferences>
      </main>
    </RecipeSearchModeProvider>
  );
}
