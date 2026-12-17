import { FilterX, Pencil } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Fragment, type ReactNode } from 'react';
import {
  createExplorerState,
  defaultExplorerDisplayPreferences,
  getExplorerColumns,
  hasPersistedExplorerUrlState,
  normalizeRetiredRecipeExplorerParams,
  serializeExplorerState,
  serializeExplorerUrlParams,
} from '../../../lib/explorer-state';
import {
  getExplorerStateWithRecovery,
  getRecipeColumnSettings,
} from '../../../lib/explorer-state-data';
import { getPrimaryRecipePhotos } from '../../../lib/media/data';
import {
  getRecipeExplorerColumnValues,
  getRecipeExplorerGridOpinionValues,
  getRecipeMarkerStates,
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
  parseRecipeSearchColumnFilters,
  parseRecipeSearchFilters,
  parseRecipeSearchTagResult,
  type RecipeSearchColumnKey,
  type RecipeSearchColumnSelections,
  type RecipeSearchFacetOption,
  type RecipeSearchFilter,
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
import { AlternatingRecipeGrid } from '../../recipes/find/alternating-recipe-grid';
import {
  MobileRecipeColumnFilters,
  RecipeColumnFilter,
} from '../../recipes/find/recipe-column-filter';
import { RecipeGridPhoto } from '../../recipes/find/recipe-grid-photo';
import {
  RecipeColumnSortLink,
  RecipeSearchToolbar,
} from '../../recipes/find/recipe-search-toolbar';
import { RecipeMarkerFilters } from '../../recipes/recipe-marker-filters';
import {
  RecipeGridMarkerIndicators,
  RecipeMarkerColumnHeader,
  RecipeMarkerIndicators,
  RecipeMarkerStamp,
} from '../../recipes/recipe-marker-icons';
import { TagChips } from '../../tags/tag-controls';
import { RecipeTagTypeFilter } from './recipe-tag-type-filter';

const pageSize = 50;
const dateFormatter = new Intl.DateTimeFormat('en', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
  year: 'numeric',
});
const recipeViewOptions = [
  { value: 'details', label: 'Details' },
  { value: 'list', label: 'List' },
  { value: 'grid', label: 'Grid' },
] as const;
type RecipeExplorerSearchParams = Record<string, string | string[] | undefined> & {
  filter?: string | string[];
  sort?: string;
  direction?: string;
  page?: string;
  view?: string;
  classification_filters_reset?: string;
};

function firstSearchParamValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

function searchHref({
  path,
  columnSelections,
  filters,
  sortKey,
  sortDirection,
  page,
  view,
  tagResultMode = 'any',
}: {
  path: string;
  columnSelections: RecipeSearchColumnSelections;
  filters: RecipeSearchFilter[];
  sortKey: RecipeSearchSortKey;
  sortDirection: 'asc' | 'desc';
  page: number;
  view: 'details' | 'grid' | 'list';
  tagResultMode?: 'any' | 'all';
}) {
  const params = new URLSearchParams();
  for (const filter of filters) params.append('filter', JSON.stringify(filter));
  for (const [key, values] of Object.entries(columnSelections)) {
    if (values === undefined) continue;
    const name = `column_${key}`;
    if (values.length === 0) params.append(name, '__none__');
    else for (const value of values) params.append(name, value);
  }
  if (tagResultMode === 'all') params.set('column_tags_result', 'all');
  params.set('sort', sortKey);
  params.set('direction', sortDirection);
  params.set('page', String(page));
  params.set('view', view);
  return `${path}?${params.toString()}`;
}

export async function PublicationRecipeExplorer({
  publicationId,
  searchParams,
  mobileToolbarActions,
}: {
  publicationId: string;
  searchParams: RecipeExplorerSearchParams;
  mobileToolbarActions: ReactNode;
}) {
  const urlRecovery = normalizeRetiredRecipeExplorerParams(
    `publication-recipes:${publicationId}`,
    searchParams,
  );
  if (urlRecovery.reset) {
    redirect(
      serializeExplorerUrlParams(`/publications/${publicationId}`, {
        ...urlRecovery.params,
        classification_filters_reset: '1',
      }),
    );
  }
  const hasRecoveryNotice =
    firstSearchParamValue(searchParams.classification_filters_reset) === '1';
  const tagResultMode = parseRecipeSearchTagResult(searchParams.column_tags_result);
  const parsedColumnFilters = parseRecipeSearchColumnFilters(searchParams, tagResultMode);
  const columnFilters = parsedColumnFilters.filters;
  const columnSelections = parsedColumnFilters.selections;
  const filters = parseRecipeSearchFilters(searchParams.filter);
  const requestedPage = Math.max(
    1,
    Math.min(20_001, Number.parseInt(searchParams.page ?? '1', 10) || 1),
  );
  const sortDirection: 'asc' | 'desc' = searchParams.direction === 'desc' ? 'desc' : 'asc';
  const view =
    searchParams.view === 'grid' ? 'grid' : searchParams.view === 'list' ? 'list' : 'details';
  const supabase = await createClient();
  const path = `/publications/${publicationId}`;
  const context = `publication-recipes:${publicationId}` as const;
  const [rememberedStateResult, recipeColumnSettings, tags] = await Promise.all([
    getExplorerStateWithRecovery(supabase, context),
    getRecipeColumnSettings(supabase),
    getTags(supabase),
  ]);
  const { state: rememberedState, retiredFiltersReset } = rememberedStateResult;
  const recipeColumns = getExplorerColumns(
    context,
    recipeColumnSettings.order,
    recipeColumnSettings.hiddenColumns,
  );
  if (!hasPersistedExplorerUrlState(context, searchParams) && !hasRecoveryNotice) {
    if (rememberedState) {
      const location = serializeExplorerState(path, rememberedState, true);
      redirect(retiredFiltersReset ? `${location}&classification_filters_reset=1` : location);
    }
  }
  const displayPreferences =
    rememberedState?.display_preferences ??
    defaultExplorerDisplayPreferences(context, recipeColumns);
  const visibleColumnKeys = new Set(displayPreferences.visible_columns);
  const visibleMobileColumnFacetKeys = recipeColumns.flatMap(({ key }) =>
    visibleColumnKeys.has(key) && isRecipeSearchGenericColumnKey(key) ? [key] : [],
  );
  const visibleSortColumns = recipeColumns.filter(
    ({ key, required }) => required || visibleColumnKeys.has(key),
  );
  const sortOptions = getRecipeSearchSortOptions([
    ...visibleSortColumns,
    ...(visibleSortColumns.some(({ key }) => key === 'score')
      ? []
      : [{ key: 'score', label: 'Rating' }]),
  ]);
  const sortKey = sortOptions.some(({ value }) => value === searchParams.sort)
    ? (searchParams.sort as RecipeSearchSortKey)
    : 'name';
  const toolbar = (
    <RecipeSearchToolbar
      columnSelections={columnSelections}
      direction={sortDirection}
      filters={filters}
      tagResultMode={tagResultMode}
      options={sortOptions}
      path={path}
      query=""
      sort={sortKey}
      view={view}
      viewOptions={[...recipeViewOptions]}
    />
  );
  const activeRecipes = await supabase
    .from('recipes')
    .select('id', { count: 'exact', head: true })
    .eq('publication_id', publicationId)
    .is('trashed_at', null);

  if (activeRecipes.error) {
    throw new Error('Unable to load publication recipes.');
  }

  const searchOptions = {
    filters: [...filters, ...(view === 'details' ? columnFilters : [])],
    sortKey,
    sortDirection,
    publicationId,
    limit: pageSize,
  };
  let page = requestedPage;
  let recipes = await searchRecipes(supabase, '', {
    ...searchOptions,
    offset: (page - 1) * pageSize,
  });
  let matchingCount = recipes[0]?.total_count;
  if (matchingCount === undefined && page > 1) {
    const firstPage = await searchRecipes(supabase, '', {
      ...searchOptions,
      limit: 1,
      offset: 0,
    });
    matchingCount = firstPage[0]?.total_count;
  }
  matchingCount ??= filters.length + columnFilters.length > 0 ? 0 : (activeRecipes.count ?? 0);
  const pageCount = Math.max(1, Math.ceil(matchingCount / pageSize));
  if (page > pageCount) {
    page = pageCount;
    recipes = await searchRecipes(supabase, '', {
      ...searchOptions,
      offset: (page - 1) * pageSize,
    });
  }

  const recipeIds = recipes.map(({ recipe_id }) => recipe_id);
  const [
    recipeColumnValues,
    recipePhotos,
    recipeGridOpinionValues,
    recipeMarkerStates,
    recipeTagChips,
  ] = await Promise.all([
    view === 'details'
      ? getRecipeExplorerColumnValues(supabase, recipeIds)
      : Promise.resolve(new Map<string, Record<string, string | null>>()),
    view === 'grid' ? getPrimaryRecipePhotos(supabase, recipeIds) : Promise.resolve(new Map()),
    view === 'grid'
      ? getRecipeExplorerGridOpinionValues(supabase, recipeIds)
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
    view !== 'details' ? getRecipeMarkerStates(supabase, recipeIds) : Promise.resolve(new Map()),
    view === 'list' || (view === 'details' && recipeColumns.some(({ key }) => key === 'tags'))
      ? getRecipeTagChipsByRecipe(supabase, recipeIds)
      : Promise.resolve(new Map()),
  ]);

  const facetFields = [
    ['name', 'name'],
    ['state', 'state'],
    ['total_time_minutes', 'total_time_minutes'],
    ['opinion', 'opinion'],
    ['publication_page', 'publication_page'],
    ['recipe_url', 'recipe_url'],
    ['citation', 'citation'],
  ] as const;
  const columnFacetEntries = await Promise.all(
    facetFields.map(
      async ([key, field]) =>
        [
          key,
          await getRecipeSearchFacetValues(
            supabase,
            '',
            [...filters, ...columnFilters.filter((columnFilter) => columnFilter.field !== field)],
            field,
            publicationId,
          ),
        ] as const,
    ),
  );
  const mobileColumnFacets =
    view === 'details' && visibleMobileColumnFacetKeys.length > 0
      ? await getRecipeSearchColumnFacetValues(
          supabase,
          '',
          [...filters, ...columnFilters],
          visibleMobileColumnFacetKeys,
          publicationId,
        )
      : {};
  const columnFacetOptions: Partial<Record<RecipeSearchColumnKey, RecipeSearchFacetOption[]>> = {
    ...mobileColumnFacets,
    ...(Object.fromEntries(columnFacetEntries) as Partial<
      Record<
        | 'name'
        | 'state'
        | 'total_time_minutes'
        | 'opinion'
        | 'publication_page'
        | 'recipe_url'
        | 'citation',
        RecipeSearchFacetOption[]
      >
    >),
    visibility: [
      { value: 'private', label: 'Private', count: 0 },
      { value: 'linkable', label: 'Linkable', count: 0 },
    ],
    made_count: [],
    last_made_at: [],
  };
  const tagTypeByName = Object.fromEntries(tags.map(({ name, tag_type }) => [name, tag_type]));
  const countLabel = `${matchingCount} ${matchingCount === 1 ? 'recipe' : 'recipes'} found`;
  const columnFilter = (field: RecipeSearchColumnKey, label: string, compact = false) => {
    const comparisonColumn = getRecipeSearchComparisonColumn(field);
    return (
      <RecipeColumnFilter
        action={path}
        baseFilters={filters.filter((filter) => filter.field !== comparisonColumn?.filterField)}
        baseQuery=""
        columnSelections={columnSelections}
        headerTrigger={compact}
        comparisonFilter={
          comparisonColumn
            ? filters.find((filter) => filter.field === comparisonColumn.filterField)
            : undefined
        }
        comparisonKind={comparisonColumn?.kind}
        compact={compact}
        direction={sortDirection}
        field={field}
        fieldLabel={label}
        options={columnFacetOptions[field] ?? []}
        tagTypeByName={tagTypeByName}
        tagResultMode={tagResultMode}
        selectedValues={columnSelections[field]}
        sort={sortKey}
        view={view}
      />
    );
  };
  const isFilterColumn = (key: string): key is RecipeSearchColumnKey => key in columnFacetOptions;
  const mobileColumnFilterFields = recipeColumns.map(({ key, label }) => ({
    field: key as RecipeSearchColumnKey,
    label,
    tagTypeByName,
    comparisonKind: getRecipeSearchComparisonColumn(key)?.kind,
    comparisonFilter: filters.find(
      (filter) => filter.field === getRecipeSearchComparisonColumn(key)?.filterField,
    ),
    options: (isFilterColumn(key) ? columnFacetOptions[key] : undefined) ?? [],
  }));
  const mobileClearParams = [
    ...filters
      .filter((filter) => !isRecipeSearchComparisonFilter(filter))
      .map((filter) => ({ name: 'filter', value: JSON.stringify(filter) })),
    { name: 'sort', value: sortKey },
    { name: 'direction', value: sortDirection },
    { name: 'view', value: view },
  ];
  const hasColumnFilters =
    Object.values(columnSelections).some((values) => values !== undefined) ||
    filters.some(isRecipeSearchComparisonFilter);
  const clearColumnsHref = searchHref({
    path,
    columnSelections: {},
    filters: filters.filter((filter) => !isRecipeSearchComparisonFilter(filter)),
    sortKey,
    sortDirection,
    page: 1,
    view,
    tagResultMode: 'any',
  });
  const resultsHref = (nextPage: number) =>
    searchHref({
      path,
      columnSelections,
      filters,
      sortKey,
      sortDirection,
      page: nextPage,
      view,
      tagResultMode,
    });
  const explorerState = createExplorerState(context, {
    ...(rememberedState?.display_preferences
      ? { schema_version: 2, display_preferences: rememberedState.display_preferences }
      : {}),
    column_filters: Object.fromEntries(
      Object.entries(columnSelections).filter(([, selections]) => selections !== undefined),
    ),
    ...(tagResultMode === 'all' ? { tag_result: tagResultMode } : {}),
    filters,
    sort: sortKey,
    direction: sortDirection,
    view,
  });

  return (
    <section aria-label="Publication recipes" className="publication-recipe-explorer">
      {explorerState && (
        <ExplorerStatePersistence
          context={context}
          persistOnMount={retiredFiltersReset}
          state={explorerState}
        />
      )}
      {(hasRecoveryNotice || retiredFiltersReset) && (
        <p className="recipe-status-message" role="status">
          Food Type, Meal Type, and Cuisine are now tags. Their saved filters were reset; use Tags
          or Tag Type to filter recipes.
        </p>
      )}
      <ExplorerListPreferences
        columnDefinitions={recipeColumns}
        context={context}
        initialPreferences={displayPreferences}
        showControl={view === 'details'}
        state={
          explorerState ?? {
            schema_version: 1,
            filters: [],
            sort: sortKey,
            direction: sortDirection,
            view,
          }
        }
        toolbar={toolbar}
        toolbarTrailing={
          <div className="recipe-results-toolbar-filters">
            <RecipeMarkerFilters
              action={path}
              columnSelections={columnSelections}
              direction={sortDirection}
              filters={filters}
              tagResultMode={tagResultMode}
              sort={sortKey}
              view={view}
            />
            <RecipeTagTypeFilter
              action={path}
              columnSelections={columnSelections}
              direction={sortDirection}
              filters={filters}
              tagResultMode={tagResultMode}
              sort={sortKey}
              view={view}
            />
          </div>
        }
        toolbarAction={
          <Fragment key="toolbar-action">
            {mobileToolbarActions}
            {view === 'details' && hasColumnFilters && (
              <div className="recipe-explorer-clear-filters-container recipe-explorer-clear-filters-toolbar recipe-explorer-clear-filters-for-details">
                <Link
                  aria-label="Clear columns"
                  className="recipe-explorer-trigger recipe-explorer-clear-filters"
                  href={clearColumnsHref}
                  title="Clear columns"
                >
                  <FilterX aria-hidden="true" size={17} />
                  <span>Clear columns</span>
                </Link>
              </div>
            )}
          </Fragment>
        }
      >
        <p className="find-recipes-count" role="status">
          {countLabel}
        </p>

        {view === 'details' && (
          <nav
            aria-label="Filter publication recipe columns"
            className="find-recipes-mobile-filters"
          >
            <MobileRecipeColumnFilters
              action={path}
              baseFilters={filters}
              baseQuery=""
              clearParams={mobileClearParams}
              columnSelections={columnSelections}
              direction={sortDirection}
              fields={mobileColumnFilterFields}
              hasActiveFilters={hasColumnFilters}
              tagResultMode={tagResultMode}
              sort={sortKey}
              view={view}
            />
          </nav>
        )}

        {matchingCount === 0 ? (
          <p className="recipe-empty-state">
            {activeRecipes.count === 0
              ? 'No recipes in this publication yet. '
              : 'No recipes match these column filters.'}
            {activeRecipes.count === 0 && (
              <Link className="publication-empty-link" href="/publications">
                Back to Library
              </Link>
            )}
          </p>
        ) : view === 'details' ? (
          <RecipeListScroll className="publication-recipe-scroll">
            <table className="recipe-list publication-recipe-list">
              <thead>
                <tr>
                  {recipeColumns.map(({ key, label }) => {
                    const sortableOption = sortOptions.find(({ value }) => value === key);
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
                        scope="col"
                      >
                        <div className="recipe-list-column-heading">
                          {sortableOption ? (
                            <RecipeColumnSortLink
                              column={sortableOption.value}
                              currentDirection={sortDirection}
                              currentSort={sortKey}
                              label={label}
                              params={Object.entries(searchParams)}
                              path={path}
                            >
                              {markerHeader ??
                                (key === 'score' ? <abbr title="Rating">Rtg</abbr> : label)}
                            </RecipeColumnSortLink>
                          ) : (
                            (markerHeader ??
                            (key === 'score' ? <abbr title="Rating">Rtg</abbr> : label))
                          )}
                          {isFilterColumn(key) && columnFilter(key, label, true)}
                          <ExplorerColumnResizeHandle column={key} fitAll={key === 'name'} />
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {recipes.map((recipe) => {
                  const details = recipeColumnValues.get(recipe.recipe_id);
                  const opinionColor = getOpinionColor(details?.opinion_color_key);
                  const recipeTags = recipeTagChips.get(recipe.recipe_id) ?? [];
                  return (
                    <tr key={recipe.recipe_id}>
                      {recipeColumns.map(({ key, label }) => {
                        const isZeroTotalTime =
                          key === 'total_time_minutes' && details?.[key] === '0';
                        let value = details?.[key] ?? null;
                        if (key === 'name') value = recipe.recipe_name;
                        if (key === 'state') value = recipeStateLabels[recipe.state];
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
                              <div className="publication-recipe-title-actions">
                                <Link
                                  className="publication-recipe-title-link"
                                  href={`/recipes/${recipe.recipe_id}`}
                                >
                                  <span className="mobile-details-title-row">
                                    <span className="mobile-details-title-text">
                                      {recipe.recipe_name}
                                    </span>
                                    {(details?.starred === 'true' ||
                                      details?.hearted === 'true') && (
                                      <span className="mobile-details-title-markers">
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
                                </Link>
                                <Link
                                  aria-label={`Edit ${recipe.recipe_name}`}
                                  className="publication-recipe-edit-link"
                                  href={`/recipes/${recipe.recipe_id}/edit`}
                                  title={`Edit ${recipe.recipe_name}`}
                                >
                                  <Pencil aria-hidden="true" size={16} strokeWidth={2} />
                                </Link>
                              </div>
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
                                className={Number(value) < 0 ? 'recipe-score-negative' : undefined}
                              >
                                {value}
                              </span>
                            ) : key === 'tags' ? (
                              recipeTags.length > 0 ? (
                                <TagChips tags={recipeTags} />
                              ) : (
                                '—'
                              )
                            ) : key === 'recipe_url' && value ? (
                              <a className="publication-recipe-url-link" href={value}>
                                <span className="publication-recipe-url-host">
                                  {new URL(value).hostname.replace(/^www\./i, '')}
                                </span>
                                <span className="publication-recipe-url-full">{value}</span>
                              </a>
                            ) : isZeroTotalTime ? null : (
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
          <ul className="publication-recipe-simple-list">
            {recipes.map((recipe) => {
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
                            className={markerState.score < 0 ? 'recipe-score-negative' : undefined}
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
          <AlternatingRecipeGrid>
            {recipes.map((recipe) => {
              const photo = recipePhotos.get(recipe.recipe_id);
              const opinion = recipeGridOpinionValues.get(recipe.recipe_id);
              const markerState = recipeMarkerStates.get(recipe.recipe_id);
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
                    <span className="find-recipes-grid-metadata publication-recipes-grid-metadata">
                      <span className="find-recipes-grid-context publication-recipes-grid-context">
                        <span className="find-recipes-grid-state" data-state={recipe.state}>
                          {recipe.state === 'want_to_try' ? 'Try' : recipeStateLabels[recipe.state]}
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
                        <span className="publication-recipes-grid-time">
                          {recipe.total_time_minutes} min
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </AlternatingRecipeGrid>
        )}

        {pageCount > 1 && (
          <nav aria-label="Publication recipe pages" className="find-recipes-pagination">
            {page > 1 && <Link href={resultsHref(page - 1)}>Previous</Link>}
            <span aria-current="page">
              Page {page} of {pageCount}
            </span>
            {page < pageCount && <Link href={resultsHref(page + 1)}>Next</Link>}
          </nav>
        )}
      </ExplorerListPreferences>
    </section>
  );
}
