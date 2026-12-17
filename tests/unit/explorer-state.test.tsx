import { describe, expect, it } from 'vitest';
import {
  createExplorerState,
  defaultExplorerDisplayPreferences,
  defaultRecipeColumnOrder,
  explorerColumnDefinitions,
  getExplorerColumns,
  getQueryAutoSelectColumns,
  hasPersistedExplorerUrlState,
  isExplorerStateContext,
  normalizeRecipeColumnOrder,
  normalizeRetiredRecipeExplorerParams,
  normalizeRetiredRecipeExplorerState,
  serializeExplorerState,
} from '../../src/lib/explorer-state';
import { encodeAdvancedRules } from '../../src/lib/query-logic';

describe('explorer state contract', () => {
  it('preserves the current column order while ignoring persisted legacy time columns', () => {
    const reordered = [...defaultRecipeColumnOrder].reverse();
    const legacyTimeColumns = [
      'prep_time_minutes',
      'mixing_time_minutes',
      'marinate_time_minutes',
      'chill_time_minutes',
      'freeze_time_minutes',
      'cook_time_minutes',
      'bake_time_minutes',
      'cooling_time_minutes',
      'rest_time_minutes',
    ];
    const storedOrder = [...reordered.slice(0, 5), ...legacyTimeColumns, ...reordered.slice(5)];

    expect(normalizeRecipeColumnOrder(storedOrder)).toEqual(reordered);
    expect(normalizeRecipeColumnOrder([...storedOrder, 'unknown_column'])).toEqual(
      defaultRecipeColumnOrder,
    );
  });

  it('uses the saved recipe-column order in both recipe explorer contexts', () => {
    const reversedOrder = [...defaultRecipeColumnOrder].reverse();

    expect(getExplorerColumns('recipes-find', reversedOrder).map(({ key }) => key)).toEqual(
      reversedOrder,
    );
    expect(
      getExplorerColumns(
        'publication-recipes:cf1130fe-6225-4fd7-b6fc-3711ae656315',
        reversedOrder,
      ).map(({ key }) => key),
    ).toEqual(reversedOrder.filter((key) => key !== 'publication'));
    expect(getExplorerColumns('recipes-find', ['name', 'name']).map(({ key }) => key)).toEqual(
      defaultRecipeColumnOrder,
    );
  });

  it('uses shared hidden columns as defaults and omits Publication from publication recipes', () => {
    const hiddenColumns = ['name', 'publication', 'unknown', 'publication'];
    const defaultRecipeFindColumns = getExplorerColumns('recipes-find');
    const recipeFindColumns = getExplorerColumns(
      'recipes-find',
      defaultRecipeColumnOrder,
      hiddenColumns,
    );
    const publicationRecipeColumns = getExplorerColumns(
      'publication-recipes:cf1130fe-6225-4fd7-b6fc-3711ae656315',
      defaultRecipeColumnOrder,
      hiddenColumns,
    );

    expect(recipeFindColumns.map(({ key }) => key)).toEqual(defaultRecipeColumnOrder);
    expect(publicationRecipeColumns.map(({ key }) => key)).toEqual(
      defaultRecipeColumnOrder.filter((key) => key !== 'publication'),
    );
    expect(recipeFindColumns.find(({ key }) => key === 'recipe_url')?.defaultVisible).toBe(true);
    expect(publicationRecipeColumns.find(({ key }) => key === 'recipe_url')?.defaultVisible).toBe(
      true,
    );
    expect(recipeFindColumns.find(({ key }) => key === 'name')?.minWidth).toBe(40);
    expect(publicationRecipeColumns.find(({ key }) => key === 'name')?.minWidth).toBe(120);
    expect(recipeFindColumns.find(({ key }) => key === 'publication')?.defaultVisible).toBe(false);
    expect(defaultRecipeFindColumns.find(({ key }) => key === 'makes')?.defaultVisible).toBe(false);
    expect(defaultRecipeFindColumns.find(({ key }) => key === 'made_count')?.defaultVisible).toBe(
      false,
    );
    expect(defaultRecipeFindColumns.find(({ key }) => key === 'last_made_at')?.defaultVisible).toBe(
      false,
    );
    expect(publicationRecipeColumns.find(({ key }) => key === 'publication')).toBeUndefined();
    expect(
      defaultExplorerDisplayPreferences('recipes-find', recipeFindColumns).visible_columns,
    ).not.toContain('publication');
    expect(
      defaultExplorerDisplayPreferences('recipes-find', defaultRecipeFindColumns).visible_columns,
    ).not.toContain('makes');
    expect(
      defaultExplorerDisplayPreferences(
        'publication-recipes:cf1130fe-6225-4fd7-b6fc-3711ae656315',
        publicationRecipeColumns,
      ).visible_columns,
    ).not.toContain('publication');
    expect(getExplorerColumns('publications', undefined, hiddenColumns)).toEqual(
      explorerColumnDefinitions.publications,
    );
  });

  it('offers the full recipe field catalog in recipe list preferences', () => {
    const recipeColumns = explorerColumnDefinitions['recipes-find'].map(({ key }) => key);

    expect(recipeColumns).toContain('opinion');
    expect(recipeColumns).not.toEqual(expect.arrayContaining(['enthusiasm', 'verdict', 'reason']));
    expect(recipeColumns).toEqual(
      expect.arrayContaining([
        'publication_page',
        'recipe_url',
        'citation',
        'visibility',
        'occasion_details',
        'serves',
        'makes',
        'equipment',
        'tags',
        'main_ingredients',
        'calories',
        'total_fat',
        'saturated_fat',
        'trans_fat',
        'cholesterol',
        'sodium',
        'total_carbohydrate',
        'dietary_fiber',
        'total_sugars',
        'added_sugars',
        'protein',
        'vitamin_d',
        'calcium',
        'iron',
        'potassium',
        'total_time_minutes',
        'created_at',
        'updated_at',
        'pairs_with',
        'made_count',
        'last_made_at',
      ]),
    );
    expect(recipeColumns).not.toEqual(
      expect.arrayContaining([
        'prep_time_minutes',
        'mixing_time_minutes',
        'marinate_time_minutes',
        'chill_time_minutes',
        'freeze_time_minutes',
        'cook_time_minutes',
        'bake_time_minutes',
        'cooling_time_minutes',
        'rest_time_minutes',
      ]),
    );
  });

  it('maps query fields to available columns without selecting unrelated columns', () => {
    const columns = explorerColumnDefinitions['recipes-find'];

    expect(
      getQueryAutoSelectColumns(
        [
          { field: 'name', operator: 'contains', value: 'garlic' },
          { field: 'calories', operator: 'greater_than', value: 100 },
          { field: 'publication_id', operator: 'in', value: ['publication-id'] },
          { field: 'main_ingredient', operator: 'contains_any', value: ['ingredient-id'] },
          { field: 'ingredient', operator: 'contains_any', value: ['ingredient-id'] },
          { field: 'notes_markdown', operator: 'contains', value: 'garlic' },
          { field: 'made_count', operator: 'greater_than', value: 2 },
          { field: 'last_made_at', operator: 'equals', value: '2026-11-20' },
        ],
        columns,
      ),
    ).toEqual(['calories', 'publication', 'main_ingredients', 'made_count', 'last_made_at']);
  });

  it('accepts supported recipe explorer state and excludes transient search and pagination', () => {
    const state = createExplorerState('recipes-find', {
      direction: 'desc',
      filters: [{ field: 'state', operator: 'in', value: ['tried'] }],
      sort: 'updated_at',
      view: 'grid',
    });

    if (!state) {
      throw new Error('Expected valid recipe explorer state.');
    }

    expect(state).toEqual({
      direction: 'desc',
      filters: [{ field: 'state', operator: 'in', value: ['tried'] }],
      schema_version: 1,
      sort: 'updated_at',
      view: 'grid',
    });
    expect(serializeExplorerState('/recipes/find', state)).toBe(
      '/recipes/find?filter=%7B%22field%22%3A%22state%22%2C%22operator%22%3A%22in%22%2C%22value%22%3A%5B%22tried%22%5D%7D&sort=updated_at&direction=desc&view=grid',
    );
  });

  it('accepts a recipe display column as the persisted sort key', () => {
    expect(
      createExplorerState('recipes-find', {
        direction: 'asc',
        filters: [],
        sort: 'opinion',
        view: 'details',
      })?.sort,
    ).toBe('opinion');
  });

  it('accepts Star and Heart columns as persisted sort keys', () => {
    for (const sort of ['starred', 'hearted']) {
      expect(
        createExplorerState('recipes-find', {
          direction: 'asc',
          filters: [],
          sort,
          view: 'details',
        })?.sort,
      ).toBe(sort);
    }
  });

  it('preserves supported recipe column-filter selections without treating them as List columns', () => {
    const state = createExplorerState('recipes-find', {
      column_filters: { state: ['tried'] },
      direction: 'asc',
      filters: [],
      sort: 'name',
      view: 'list',
    });

    if (!state) {
      throw new Error('Expected valid recipe column-filter state.');
    }

    expect(serializeExplorerState('/recipes/find', state)).toBe(
      '/recipes/find?column_state=tried&sort=name&direction=asc&view=list',
    );
  });

  it('persists filters for all recipe display columns in both recipe explorer contexts', () => {
    const columnFilters = { main_ingredients: ['Fresh basil'], calories: ['__blank__'] };

    for (const context of [
      'recipes-find',
      'publication-recipes:cf1130fe-6225-4fd7-b6fc-3711ae656315',
    ] as const) {
      const state = createExplorerState(context, {
        column_filters: columnFilters,
        direction: 'asc',
        filters: [],
        sort: 'name',
        view: 'details',
      });

      expect(state?.column_filters).toEqual(columnFilters);
      expect(
        hasPersistedExplorerUrlState(context, {
          column_main_ingredients: 'Fresh basil',
        }),
      ).toBe(true);
    }

    expect(
      createExplorerState('publication-recipes:cf1130fe-6225-4fd7-b6fc-3711ae656315', {
        column_filters: { publication: ['Cookbook'] },
        direction: 'asc',
        filters: [],
        sort: 'name',
        view: 'details',
      }),
    ).toBeNull();
  });

  it('persists the tag result mode only for recipe explorer contexts', () => {
    const state = createExplorerState('recipes-find', {
      column_filters: { tags: ['Aardvark', 'Blueberry'] },
      direction: 'asc',
      filters: [],
      sort: 'name',
      tag_result: 'all',
      view: 'details',
    });

    if (!state) throw new Error('Expected recipe explorer state to be valid');
    expect(state.tag_result).toBe('all');
    expect(serializeExplorerState('/recipes/find', state)).toContain('column_tags_result=all');
    expect(hasPersistedExplorerUrlState('recipes-find', { column_tags_result: 'all' })).toBe(true);

    expect(
      createExplorerState('recipes-find', {
        direction: 'asc',
        filters: [],
        sort: 'name',
        tag_result: 'invalid',
        view: 'details',
      }),
    ).toBeNull();
    expect(
      createExplorerState('publications', {
        direction: 'asc',
        filters: [],
        sort: 'name',
        tag_result: 'all',
        view: 'list',
      }),
    ).toBeNull();
    expect(
      createExplorerState('recipes-find', {
        direction: 'asc',
        filters: [],
        sort: 'name',
        view: 'details',
      })?.tag_result,
    ).toBeUndefined();
  });

  it('persists visibility filters and column selections', () => {
    const state = createExplorerState('recipes-find', {
      column_filters: { visibility: ['private'] },
      direction: 'asc',
      filters: [{ field: 'visibility', operator: 'not_in', value: ['linkable'] }],
      sort: 'visibility',
      view: 'details',
    });

    expect(state?.column_filters).toEqual({ visibility: ['private'] });
    expect(state?.filters).toEqual([
      { field: 'visibility', operator: 'not_in', value: ['linkable'] },
    ]);
    expect(state?.sort).toBe('visibility');
  });

  it('accepts the Library type filter but rejects unsupported state values and extra payload keys', () => {
    expect(
      createExplorerState('publications', {
        direction: 'asc',
        filters: [],
        sort: 'name',
        type: 'magazine',
        view: 'list',
      }),
    ).toEqual({
      direction: 'asc',
      filters: [],
      schema_version: 1,
      sort: 'name',
      type: 'magazine',
      view: 'list',
    });
    expect(
      createExplorerState('publications', {
        direction: 'asc',
        filters: [],
        page: 2,
        sort: 'not-a-sort',
        view: 'list',
      }),
    ).toBeNull();
    expect(
      createExplorerState('recipes-find', {
        direction: 'asc',
        filters: [{ field: 'unrecognized', operator: 'in', value: ['x'] }],
        sort: 'name',
        view: 'list',
      }),
    ).toBeNull();
  });

  it('accepts version 2 display preferences with context-specific columns and bounded widths', () => {
    expect(
      createExplorerState('recipes-find', {
        schema_version: 2,
        display_preferences: {
          visible_columns: ['publication', 'total_time_minutes'],
          column_widths: { name: 320, publication: 180 },
        },
        direction: 'asc',
        filters: [],
        sort: 'name',
        view: 'list',
      }),
    ).toEqual({
      schema_version: 2,
      display_preferences: {
        visible_columns: ['publication', 'total_time_minutes'],
        column_widths: { name: 320, publication: 180 },
      },
      direction: 'asc',
      filters: [],
      sort: 'name',
      view: 'list',
    });
    expect(
      createExplorerState('publication-recipes:cf1130fe-6225-4fd7-b6fc-3711ae656315', {
        schema_version: 2,
        display_preferences: {
          visible_columns: ['opinion', 'citation'],
          column_widths: { name: 360, citation: 240 },
        },
        direction: 'desc',
        filters: [],
        sort: 'name',
        view: 'details',
      })?.display_preferences,
    ).toEqual({
      visible_columns: ['opinion', 'citation'],
      column_widths: { name: 360, citation: 240 },
    });
    expect(
      createExplorerState('recipes-find', {
        schema_version: 2,
        display_preferences: { visible_columns: [], column_widths: {} },
        direction: 'asc',
        filters: [],
        sort: 'name',
        view: 'details',
      })?.view,
    ).toBe('details');
  });

  it('accepts recipe columns at their compact minimum width', () => {
    const definitions = new Map(
      explorerColumnDefinitions['recipes-find'].map(({ key, label, minWidth }) => [
        key,
        { label, minWidth },
      ]),
    );
    expect(definitions.get('name')).toEqual({ label: 'Name', minWidth: 40 });
    expect(definitions.get('score')).toEqual({ label: 'Rating', minWidth: 64 });
    expect(definitions.get('starred')).toEqual({ label: 'Star', minWidth: 56 });
    expect(definitions.get('hearted')).toEqual({ label: 'Heart', minWidth: 56 });

    const state = {
      schema_version: 2,
      display_preferences: {
        visible_columns: ['score', 'starred', 'hearted'],
        column_widths: { score: 64, starred: 56, hearted: 56 },
      },
      direction: 'asc',
      filters: [],
      sort: 'name',
      view: 'details',
    };
    expect(createExplorerState('recipes-find', state)).not.toBeNull();
    expect(
      createExplorerState('recipes-find', {
        ...state,
        display_preferences: {
          ...state.display_preferences,
          column_widths: { score: 63, starred: 56, hearted: 56 },
        },
      }),
    ).toBeNull();
  });

  it('rejects unsupported display columns, duplicate visibility, invalid widths, and version mismatches', () => {
    const base = {
      direction: 'asc',
      filters: [],
      sort: 'name',
      view: 'list',
    };
    expect(
      createExplorerState('recipes-find', {
        ...base,
        schema_version: 2,
        display_preferences: { visible_columns: ['not_a_recipe_column'], column_widths: {} },
      }),
    ).toBeNull();
    expect(
      createExplorerState('recipes-find', {
        ...base,
        schema_version: 2,
        display_preferences: { visible_columns: ['state', 'state'], column_widths: {} },
      }),
    ).toBeNull();
    expect(
      createExplorerState('recipes-find', {
        ...base,
        schema_version: 2,
        display_preferences: { visible_columns: [], column_widths: { name: 39 } },
      }),
    ).toBeNull();
    expect(
      createExplorerState('recipes-find', {
        ...base,
        schema_version: 1,
        display_preferences: { visible_columns: [], column_widths: {} },
      }),
    ).toBeNull();
  });

  it('recognizes only valid explorer contexts', () => {
    expect(isExplorerStateContext('recipes-find')).toBe(true);
    expect(isExplorerStateContext('publications')).toBe(true);
    expect(isExplorerStateContext('publication-recipes:cf1130fe-6225-4fd7-b6fc-3711ae656315')).toBe(
      true,
    );
    expect(isExplorerStateContext('publication-recipes:not-a-uuid')).toBe(false);
    expect(isExplorerStateContext('recipes-find:other')).toBe(false);
  });

  it('treats valid durable URL values as authoritative but ignores search, pagination, and malformed state', () => {
    expect(hasPersistedExplorerUrlState('recipes-find', { q: 'saffron', page: '2' })).toBe(false);
    expect(hasPersistedExplorerUrlState('recipes-find', { sort: 'updated_at' })).toBe(true);
    expect(hasPersistedExplorerUrlState('publications', { type: 'magazine' })).toBe(true);
    expect(
      hasPersistedExplorerUrlState('recipes-find', {
        filter: '{"field":"state","operator":"in"}',
      }),
    ).toBe(true);
    expect(hasPersistedExplorerUrlState('recipes-find', { sort: 'not-a-sort' })).toBe(false);
    expect(hasPersistedExplorerUrlState('recipes-find', { type: 'magazine' })).toBe(false);
  });

  it('removes retired classification state while retaining supported filters and preferences', () => {
    const advancedFilter = encodeAdvancedRules('1 AND 2', [
      {
        id: '00000000-0000-4000-8000-000000000001',
        field: 'name',
        operator: 'contains',
        value: 'lentil',
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        field: 'cuisine',
        operator: 'is',
        value: ['French'],
      },
    ]);
    const result = normalizeRetiredRecipeExplorerState('recipes-find', {
      schema_version: 2,
      display_preferences: {
        visible_columns: ['food_type', 'state', 'tags'],
        column_widths: { food_type: 130, state: 100, tags: 200 },
      },
      column_filters: {
        food_type: ['Legacy'],
        cuisine: ['French'],
        state: ['tried'],
      },
      filters: [
        { field: 'meal_type', operator: 'contains_any', value: ['Dinner'] },
        { field: 'state', operator: 'in', value: ['tried'] },
        advancedFilter,
      ],
      sort: 'cuisine',
      direction: 'desc',
      view: 'details',
    });

    expect(result.reset).toBe(true);
    expect(result.state).toMatchObject({
      schema_version: 2,
      display_preferences: {
        visible_columns: ['state', 'tags'],
        column_widths: { state: 100, tags: 200 },
      },
      column_filters: { state: ['tried'] },
      filters: [{ field: 'state', operator: 'in', value: ['tried'] }],
      sort: 'name',
      direction: 'desc',
      view: 'details',
    });
  });

  it('removes retired filters and sort parameters from old URLs and resets pagination', () => {
    const supportedFilter = JSON.stringify({
      field: 'state',
      operator: 'in',
      value: ['tried'],
    });
    const advancedFilter = encodeAdvancedRules('1 AND 2', [
      {
        id: '00000000-0000-4000-8000-000000000001',
        field: 'name',
        operator: 'contains',
        value: 'lentil',
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        field: 'food_type',
        operator: 'in',
        value: ['Soup'],
      },
    ]);
    const result = normalizeRetiredRecipeExplorerParams('recipes-find', {
      q: 'lentil',
      tab: 'query',
      page: '3',
      filter: [
        JSON.stringify({ field: 'food_type', operator: 'in', value: ['Soup'] }),
        supportedFilter,
        JSON.stringify(advancedFilter),
      ],
      column_cuisine: ['French'],
      column_tags: ['Saffron'],
      sort: 'meal_type',
      direction: 'desc',
      view: 'details',
    });

    expect(result.reset).toBe(true);
    expect(result.params).toEqual({
      q: 'lentil',
      tab: 'query',
      filter: [supportedFilter],
      column_tags: ['Saffron'],
      direction: 'desc',
      view: 'details',
    });
  });

  it('does not classify ordinary publication explorer state as retired recipe state', () => {
    const value = {
      filters: [{ field: 'name', operator: 'contains', value: 'cookbook' }],
      sort: 'name',
    };

    expect(normalizeRetiredRecipeExplorerState('publications', value)).toEqual({
      state: value,
      reset: false,
    });
    expect(normalizeRetiredRecipeExplorerParams('publications', { sort: 'name' })).toEqual({
      params: { sort: 'name' },
      reset: false,
    });
  });
});

it('persists visibility filters and column selections', () => {
  const state = createExplorerState('recipes-find', {
    column_filters: { visibility: ['private'] },
    direction: 'asc',
    filters: [{ field: 'visibility', operator: 'not_in', value: ['linkable'] }],
    sort: 'visibility',
    view: 'details',
  });

  expect(state?.column_filters).toEqual({ visibility: ['private'] });
  expect(state?.filters).toEqual([
    { field: 'visibility', operator: 'not_in', value: ['linkable'] },
  ]);
  expect(state?.sort).toBe('visibility');
});
