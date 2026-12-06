import { getPrimaryRecipePhotos } from '../../../../lib/media/data';
import {
  getRecipeExplorerGridOpinionValues,
  getRecipeMarkerStates,
  recipeStateLabels,
} from '../../../../lib/recipes/data';
import {
  findGridMaximumPageSize,
  findGridMinimumPageSize,
} from '../../../../lib/recipes/find-grid-page-size';
import { STANDARD_NUTRIENT_KEYS } from '../../../../lib/recipes/nutrition-rules';
import {
  parseRecipeSearchFilters,
  type RecipeSearchFilter,
  type RecipeSearchSortKey,
  searchRecipes,
} from '../../../../lib/recipes/search';
import { createClient } from '../../../../lib/supabase/server';

export const dynamic = 'force-dynamic';

const maximumOffset = 1_000_000;
const supportedSortKeys = new Set<string>([
  'relevance',
  'name',
  'publication',
  'publication_page',
  'recipe_url',
  'state',
  'visibility',
  'occasion_details',
  'serves',
  'equipment',
  'food_type',
  'meal_type',
  'cuisine',
  'tags',
  'main_ingredients',
  'total_time_minutes',
  'created_at',
  'updated_at',
  'pairs_with',
  'opinion',
  'citation',
  'score',
  'makes',
  'starred',
  'hearted',
  'made_count',
  'last_made_at',
  ...STANDARD_NUTRIENT_KEYS,
]);

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRecipeSearchFilter(value: unknown): value is RecipeSearchFilter {
  if (!isRecord(value) || typeof value.field !== 'string' || typeof value.operator !== 'string') {
    return false;
  }

  const parsed = parseRecipeSearchFilters(JSON.stringify(value));
  return parsed.length === 1;
}

function isPageSize(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= findGridMinimumPageSize &&
    value <= findGridMaximumPageSize
  );
}

function isOffset(value: unknown): value is number {
  return (
    typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= maximumOffset
  );
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return jsonResponse({ error: 'Sign in before searching recipes.' }, 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Provide a valid Grid search request.' }, 400);
  }

  if (
    !isRecord(body) ||
    typeof body.query !== 'string' ||
    body.query.length > 500 ||
    !Array.isArray(body.filters) ||
    body.filters.length > 100 ||
    !body.filters.every(isRecipeSearchFilter) ||
    typeof body.sortKey !== 'string' ||
    !supportedSortKeys.has(body.sortKey) ||
    (body.sortDirection !== 'asc' && body.sortDirection !== 'desc') ||
    !isOffset(body.offset) ||
    !isPageSize(body.pageSize)
  ) {
    return jsonResponse({ error: 'Provide a valid Grid search request.' }, 400);
  }

  const query = body.query;
  const filters = body.filters;
  const sortKey = body.sortKey as RecipeSearchSortKey;
  const sortDirection = body.sortDirection;
  const pageSize = body.pageSize;
  const offset = body.offset;
  const searchOptions = {
    filters,
    sortKey,
    sortDirection,
    limit: pageSize,
  } as const;
  const results = await searchRecipes(supabase, query, {
    ...searchOptions,
    offset,
  });
  let matchingCount = results[0]?.total_count;

  if (matchingCount === undefined && offset > 0) {
    const firstPage = await searchRecipes(supabase, query, {
      ...searchOptions,
      limit: 1,
      offset: 0,
    });
    matchingCount = firstPage[0]?.total_count ?? 0;
  }

  matchingCount ??= 0;
  const recipeIds = results.map(({ recipe_id }) => recipe_id);
  const [photos, opinions, markers] = await Promise.all([
    getPrimaryRecipePhotos(supabase, recipeIds),
    getRecipeExplorerGridOpinionValues(supabase, recipeIds),
    getRecipeMarkerStates(supabase, recipeIds),
  ]);

  return jsonResponse({
    offset,
    pageSize,
    matchingCount,
    recipes: results.map((recipe) => ({
      ...recipe,
      state_label: recipeStateLabels[recipe.state],
    })),
    photos: Object.fromEntries(photos),
    opinions: Object.fromEntries(opinions),
    markers: Object.fromEntries(markers),
  });
}
