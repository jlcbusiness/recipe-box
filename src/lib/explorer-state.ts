import { decodeAdvancedRules } from './query-logic';
import { STANDARD_NUTRIENT_FIELDS, STANDARD_NUTRIENT_KEYS } from './recipes/nutrition-rules';

export type ExplorerFilter = {
  field: string;
  operator: string;
  value?: string | number | (string | number)[];
  value_to?: string | number;
};

export type ExplorerTagResultMode = 'any' | 'all';

const queryColumnAliases: Record<string, string> = {
  main_ingredient: 'main_ingredients',
  main_ingredient_text: 'main_ingredients',
  publication_id: 'publication',
};

export function getQueryAutoSelectColumns(
  filters: readonly ExplorerFilter[],
  columns: readonly ExplorerColumnDefinition[],
): string[] {
  const allowedColumns = new Set(columns.filter(({ required }) => !required).map(({ key }) => key));
  return [
    ...new Set(
      filters
        .flatMap((filter) =>
          filter.field === 'advanced_rules' ? decodeAdvancedRules(filter).rules : [filter],
        )
        .flatMap(({ field }) => {
          const key = queryColumnAliases[field] ?? field;
          return allowedColumns.has(key) ? [key] : [];
        }),
    ),
  ];
}

export type ExplorerStateContext =
  | 'recipes-find'
  | 'publications'
  | `publication-recipes:${string}`;

export type ExplorerColumnDefinition = {
  key: string;
  label: string;
  defaultVisible: boolean;
  required?: boolean;
  minWidth: number;
  maxWidth: number;
};

export type ExplorerDisplayPreferences = {
  visible_columns: string[];
  column_widths: Record<string, number>;
};

const nameColumn: ExplorerColumnDefinition = {
  key: 'name',
  label: 'Name',
  defaultVisible: true,
  required: true,
  minWidth: 180,
  maxWidth: 720,
};

const recipeMinimumColumnWidth = 40;
const recipeNameColumn = { ...nameColumn, minWidth: recipeMinimumColumnWidth };
const publicationRecipeNameMinimumWidth = 120;

const recipeColumnDefinitions: ExplorerColumnDefinition[] = [
  {
    key: 'publication',
    label: 'Publication',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  {
    key: 'publication_page',
    label: 'Page',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  {
    key: 'recipe_url',
    label: 'URL',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  {
    key: 'state',
    label: 'State',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  {
    key: 'visibility',
    label: 'Visibility',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  {
    key: 'occasion_details',
    label: 'Occasion Details',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  {
    key: 'serves',
    label: 'Serves',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  {
    key: 'makes',
    label: 'Makes',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  {
    key: 'equipment',
    label: 'Equipment',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  {
    key: 'tags',
    label: 'Tags',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  {
    key: 'main_ingredients',
    label: 'Main Ingredients',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  ...STANDARD_NUTRIENT_FIELDS.map(({ key, label, unit }) => ({
    key,
    label: unit ? `${label} (${unit})` : label,
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 160,
  })),
  {
    key: 'total_time_minutes',
    label: 'Total Time',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  {
    key: 'created_at',
    label: 'Date Added',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  {
    key: 'updated_at',
    label: 'Date Changed',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  {
    key: 'pairs_with',
    label: 'Pairs With',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  {
    key: 'opinion',
    label: 'Opinion',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  {
    key: 'citation',
    label: 'Citation',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 600,
  },
  {
    key: 'score',
    label: 'Rating',
    defaultVisible: false,
    minWidth: 64,
    maxWidth: 120,
  },
  {
    key: 'starred',
    label: 'Star',
    defaultVisible: true,
    minWidth: 56,
    maxWidth: 96,
  },
  {
    key: 'hearted',
    label: 'Heart',
    defaultVisible: true,
    minWidth: 56,
    maxWidth: 96,
  },
  {
    key: 'made_count',
    label: 'Made',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 160,
  },
  {
    key: 'last_made_at',
    label: 'Last Made',
    defaultVisible: false,
    minWidth: recipeMinimumColumnWidth,
    maxWidth: 200,
  },
];

function recipeColumns(defaultVisible: string[]): ExplorerColumnDefinition[] {
  return [
    recipeNameColumn,
    ...recipeColumnDefinitions.map((definition) => ({
      ...definition,
      defaultVisible: defaultVisible.includes(definition.key),
    })),
  ];
}

export const explorerColumnDefinitions: Record<
  'recipes-find' | 'publications' | 'publication-recipes',
  ExplorerColumnDefinition[]
> = {
  'recipes-find': recipeColumns([
    'publication',
    'state',
    'visibility',
    'total_time_minutes',
    'starred',
    'hearted',
  ]),
  publications: [
    nameColumn,
    { key: 'author', label: 'Author', defaultVisible: true, minWidth: 96, maxWidth: 600 },
    { key: 'edition', label: 'Edition / Issue', defaultVisible: true, minWidth: 96, maxWidth: 600 },
    { key: 'recipe_count', label: 'Recipes', defaultVisible: true, minWidth: 96, maxWidth: 600 },
    { key: 'tags', label: 'Tags', defaultVisible: false, minWidth: 96, maxWidth: 600 },
    { key: 'created_at', label: 'Date Added', defaultVisible: false, minWidth: 96, maxWidth: 600 },
    {
      key: 'updated_at',
      label: 'Date Changed',
      defaultVisible: false,
      minWidth: 96,
      maxWidth: 600,
    },
  ],
  'publication-recipes': recipeColumns(['publication', 'state', 'visibility', 'starred', 'hearted'])
    .filter(({ key }) => key !== 'publication')
    .map((column) =>
      column.key === 'name' ? { ...column, minWidth: publicationRecipeNameMinimumWidth } : column,
    ),
};

export const defaultRecipeColumnOrder = ['name', ...recipeColumnDefinitions.map(({ key }) => key)];

const legacyRecipeTimeColumnKeys = new Set([
  'prep_time_minutes',
  'mixing_time_minutes',
  'marinate_time_minutes',
  'chill_time_minutes',
  'freeze_time_minutes',
  'cook_time_minutes',
  'bake_time_minutes',
  'cooling_time_minutes',
  'rest_time_minutes',
]);

export function normalizeHiddenRecipeColumns(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const allowedColumns = new Set(defaultRecipeColumnOrder);
  const hiddenColumns = new Set<string>();
  for (const item of value) {
    if (typeof item === 'string' && allowedColumns.has(item)) hiddenColumns.add(item);
  }
  return [...hiddenColumns];
}

export function normalizeRecipeColumnOrder(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [...defaultRecipeColumnOrder];
  }
  const keys = value.filter((item): item is string => typeof item === 'string');
  if (
    keys.length !== value.length ||
    new Set(keys).size !== keys.length ||
    keys.some(
      (key) => !defaultRecipeColumnOrder.includes(key) && !legacyRecipeTimeColumnKeys.has(key),
    )
  ) {
    return [...defaultRecipeColumnOrder];
  }
  const supportedKeys = keys.filter((key) => defaultRecipeColumnOrder.includes(key));
  return [
    ...supportedKeys,
    ...defaultRecipeColumnOrder.filter((key) => !supportedKeys.includes(key)),
  ];
}

export function getExplorerColumns(
  context: ExplorerStateContext,
  recipeColumnOrder?: unknown,
  hiddenRecipeColumns?: unknown,
): ExplorerColumnDefinition[] {
  const contextKey =
    context === 'publications'
      ? 'publications'
      : context === 'recipes-find'
        ? 'recipes-find'
        : 'publication-recipes';
  const definitions = explorerColumnDefinitions[contextKey];
  if (contextKey === 'publications') return definitions;

  const definitionsByKey = new Map(definitions.map((definition) => [definition.key, definition]));
  const hiddenColumns =
    hiddenRecipeColumns === undefined
      ? null
      : new Set(normalizeHiddenRecipeColumns(hiddenRecipeColumns));
  return normalizeRecipeColumnOrder(recipeColumnOrder).flatMap((key) => {
    const definition = definitionsByKey.get(key);
    return definition
      ? [
          {
            ...definition,
            defaultVisible: hiddenColumns ? !hiddenColumns.has(key) : definition.defaultVisible,
          },
        ]
      : [];
  });
}

export type ExplorerState = {
  schema_version: 1 | 2;
  display_preferences?: ExplorerDisplayPreferences;
  column_filters?: Record<string, string[]>;
  tag_result?: ExplorerTagResultMode;
  filters: ExplorerFilter[];
  sort: string;
  direction: 'asc' | 'desc';
  view: 'details' | 'list' | 'grid';
  type?: 'all' | 'book' | 'magazine' | 'site';
};

const recipeSortKeys = new Set(['relevance', ...defaultRecipeColumnOrder]);
const publicationSortKeys = new Set([
  'relevance',
  'name',
  'type',
  'author',
  'edition',
  'recipe_count',
  'created_at',
  'updated_at',
]);
const recipeFilterFields = new Set([
  'name',
  'notes_markdown',
  'reason',
  'occasion_details',
  'publication_author',
  'publication_page',
  'recipe_url',
  'citation',
  'ingredient',
  'main_ingredient',
  'state',
  'visibility',
  'verdict',
  'enthusiasm',
  'publication_id',
  'equipment',
  'tag',
  'tag_type',
  'serves',
  'total_time_minutes',
  'score',
  'starred',
  'hearted',
  'made_count',
  'last_made_at',
  'column_made_count',
  'column_last_made_at',
  'created_at',
  'updated_at',
  ...STANDARD_NUTRIENT_KEYS,
]);
const publicationFilterFields = new Set([
  'name',
  'author',
  'edition',
  'isbn',
  'retailer_url',
  'site_url',
  'publication_type',
  'tag',
  'recipe_count',
  'created_at',
  'updated_at',
]);
const filterOperators = new Set([
  'contains',
  'does_not_contain',
  'equals',
  'starts_with',
  'is_empty',
  'is_not_empty',
  'contains_any',
  'contains_all',
  'in',
  'not_in',
  'is',
  'is_not',
  'not_equals',
  'greater_than',
  'less_than',
  'at_least',
  'at_most',
  'between',
]);
const recipeFinderColumnFilterFields = new Set([...defaultRecipeColumnOrder, 'publication_source']);
const publicationRecipeColumnFilterFields = new Set([
  ...defaultRecipeColumnOrder.filter((key) => key !== 'publication'),
  'publication_source',
]);
const stateKeys = new Set([
  'schema_version',
  'display_preferences',
  'column_filters',
  'tag_result',
  'filters',
  'sort',
  'direction',
  'view',
  'type',
]);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const retiredRecipeClassificationFields = new Set(['food_type', 'meal_type', 'cuisine']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFilterValue(value: unknown): value is ExplorerFilter['value'] {
  if (typeof value === 'string' || typeof value === 'number') return true;
  return (
    Array.isArray(value) &&
    value.length <= 500 &&
    value.every((item) => typeof item === 'string' || typeof item === 'number')
  );
}

function isExplorerFilter(value: unknown): value is ExplorerFilter {
  if (!isRecord(value)) return false;
  const allowedKeys = new Set(['field', 'operator', 'value', 'value_to', 'time_zone']);
  if (Object.keys(value).some((key) => !allowedKeys.has(key))) return false;
  if (typeof value.field !== 'string' || typeof value.operator !== 'string') return false;
  if ('value' in value && !isFilterValue(value.value)) return false;
  if ('time_zone' in value && typeof value.time_zone !== 'string') return false;
  return (
    !('value_to' in value) ||
    typeof value.value_to === 'string' ||
    typeof value.value_to === 'number'
  );
}

function isSupportedExplorerFilter(context: ExplorerStateContext, filter: ExplorerFilter): boolean {
  if (filter.field === 'advanced_rules') {
    if (context !== 'recipes-find') return false;
    try {
      return decodeAdvancedRules(filter).rules.every(
        (rule) => recipeFilterFields.has(rule.field) && filterOperators.has(rule.operator),
      );
    } catch {
      return false;
    }
  }
  const fields = context === 'publications' ? publicationFilterFields : recipeFilterFields;
  return fields.has(filter.field) && filterOperators.has(filter.operator);
}

function isColumnFilterSelection(
  context: ExplorerStateContext,
  value: unknown,
): value is Record<string, string[]> {
  if (context === 'publications' || !isRecord(value)) return false;
  const fields =
    context === 'recipes-find'
      ? recipeFinderColumnFilterFields
      : publicationRecipeColumnFilterFields;
  return Object.entries(value).every(
    ([field, selections]) =>
      fields.has(field) &&
      Array.isArray(selections) &&
      selections.length <= 500 &&
      selections.every((selection) => typeof selection === 'string'),
  );
}

export function defaultExplorerDisplayPreferences(
  context: ExplorerStateContext,
  columnDefinitions?: ExplorerColumnDefinition[],
): ExplorerDisplayPreferences {
  const definitions =
    columnDefinitions ??
    explorerColumnDefinitions[
      context === 'publications'
        ? 'publications'
        : context === 'recipes-find'
          ? 'recipes-find'
          : 'publication-recipes'
    ];
  return {
    visible_columns: definitions
      .filter(({ defaultVisible, required }) => defaultVisible && !required)
      .map(({ key }) => key),
    column_widths: {},
  };
}

function isExplorerDisplayPreferences(
  context: ExplorerStateContext,
  value: unknown,
): value is ExplorerDisplayPreferences {
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) => !['visible_columns', 'column_widths'].includes(key))
  ) {
    return false;
  }
  if (!Array.isArray(value.visible_columns) || !isRecord(value.column_widths)) return false;

  const definitions =
    explorerColumnDefinitions[
      context === 'publications'
        ? 'publications'
        : context === 'recipes-find'
          ? 'recipes-find'
          : 'publication-recipes'
    ];
  const optionalColumns = new Map(
    definitions
      .filter(({ required }) => !required)
      .map((definition) => [definition.key, definition]),
  );
  const resizableColumns = new Map(definitions.map((definition) => [definition.key, definition]));
  const visibleColumns = value.visible_columns;
  if (
    visibleColumns.length !== new Set(visibleColumns).size ||
    !visibleColumns.every(
      (column): column is string => typeof column === 'string' && optionalColumns.has(column),
    )
  ) {
    return false;
  }

  return Object.entries(value.column_widths).every(([column, width]) => {
    const definition = resizableColumns.get(column);
    return (
      definition !== undefined &&
      typeof width === 'number' &&
      Number.isInteger(width) &&
      width >= definition.minWidth &&
      width <= definition.maxWidth
    );
  });
}

export function isExplorerStateContext(value: string): value is ExplorerStateContext {
  return (
    value === 'recipes-find' ||
    value === 'publications' ||
    (value.startsWith('publication-recipes:') && uuidPattern.test(value.slice(20)))
  );
}

export function createExplorerState(
  context: ExplorerStateContext,
  value: unknown,
): ExplorerState | null {
  if (!isRecord(value) || Object.keys(value).some((key) => !stateKeys.has(key))) return null;
  const schemaVersion = value.schema_version ?? 1;
  if (schemaVersion !== 1 && schemaVersion !== 2) return null;
  const displayPreferences = value.display_preferences;
  if (
    (schemaVersion === 1 && displayPreferences !== undefined) ||
    (schemaVersion === 2 && !isExplorerDisplayPreferences(context, displayPreferences))
  ) {
    return null;
  }
  if (
    !Array.isArray(value.filters) ||
    value.filters.length > 10 ||
    !value.filters.every(
      (filter): filter is ExplorerFilter =>
        isExplorerFilter(filter) && isSupportedExplorerFilter(context, filter),
    )
  ) {
    return null;
  }
  if (value.direction !== 'asc' && value.direction !== 'desc') return null;
  if (value.view !== 'details' && value.view !== 'list' && value.view !== 'grid') {
    return null;
  }
  const columnFilters = 'column_filters' in value ? value.column_filters : undefined;
  if (columnFilters !== undefined && !isColumnFilterSelection(context, columnFilters)) {
    return null;
  }
  const tagResult = 'tag_result' in value ? value.tag_result : undefined;
  if (
    tagResult !== undefined &&
    (!isRecipeExplorerContext(context) || (tagResult !== 'any' && tagResult !== 'all'))
  ) {
    return null;
  }

  const isPublications = context === 'publications';
  const sortKeys = isPublications ? publicationSortKeys : recipeSortKeys;
  if (typeof value.sort !== 'string' || !sortKeys.has(value.sort)) return null;
  if (isPublications) {
    if (
      'type' in value &&
      value.type !== 'all' &&
      value.type !== 'book' &&
      value.type !== 'magazine' &&
      value.type !== 'site'
    ) {
      return null;
    }
  } else if ('type' in value) {
    return null;
  }

  return {
    schema_version: schemaVersion,
    ...(schemaVersion === 2
      ? { display_preferences: displayPreferences as ExplorerDisplayPreferences }
      : {}),
    ...(columnFilters !== undefined ? { column_filters: columnFilters } : {}),
    ...(tagResult !== undefined ? { tag_result: tagResult } : {}),
    filters: value.filters,
    sort: value.sort,
    direction: value.direction,
    view: value.view,
    ...(isPublications && 'type' in value ? { type: value.type as ExplorerState['type'] } : {}),
  };
}

function isRecipeExplorerContext(context: ExplorerStateContext): boolean {
  return context === 'recipes-find' || context.startsWith('publication-recipes:');
}

function isRetiredRecipeFilter(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (typeof value.field === 'string' && retiredRecipeClassificationFields.has(value.field)) {
    return true;
  }
  if (value.field !== 'advanced_rules' || typeof value.operator !== 'string') return false;
  try {
    return decodeAdvancedRules(value as ExplorerFilter).rules.some((rule) =>
      retiredRecipeClassificationFields.has(rule.field),
    );
  } catch {
    return false;
  }
}

export function normalizeRetiredRecipeExplorerState(
  context: ExplorerStateContext,
  value: unknown,
): { state: unknown; reset: boolean } {
  if (!isRecipeExplorerContext(context) || !isRecord(value)) {
    return { state: value, reset: false };
  }

  const state = { ...value };
  let reset = false;

  if (isRecord(value.display_preferences)) {
    const displayPreferences = { ...value.display_preferences };
    if (Array.isArray(displayPreferences.visible_columns)) {
      const visibleColumns = displayPreferences.visible_columns.filter(
        (column) => typeof column !== 'string' || !retiredRecipeClassificationFields.has(column),
      );
      if (visibleColumns.length !== displayPreferences.visible_columns.length) {
        displayPreferences.visible_columns = visibleColumns;
        reset = true;
      }
    }
    if (isRecord(displayPreferences.column_widths)) {
      const columnWidths = { ...displayPreferences.column_widths };
      for (const field of retiredRecipeClassificationFields) {
        if (field in columnWidths) {
          delete columnWidths[field];
          reset = true;
        }
      }
      displayPreferences.column_widths = columnWidths;
    }
    state.display_preferences = displayPreferences;
  }

  if (isRecord(value.column_filters)) {
    const columnFilters = { ...value.column_filters };
    for (const field of retiredRecipeClassificationFields) {
      if (field in columnFilters) {
        delete columnFilters[field];
        reset = true;
      }
    }
    state.column_filters = columnFilters;
  }

  if (Array.isArray(value.filters)) {
    const filters = value.filters.filter((filter) => !isRetiredRecipeFilter(filter));
    if (filters.length !== value.filters.length) {
      state.filters = filters;
      reset = true;
    }
  }

  if (typeof value.sort === 'string' && retiredRecipeClassificationFields.has(value.sort)) {
    state.sort = 'name';
    reset = true;
  }

  return { state: reset ? state : value, reset };
}

export function normalizeRetiredRecipeExplorerParams(
  context: ExplorerStateContext,
  value: Record<string, unknown>,
): { params: Record<string, unknown>; reset: boolean } {
  if (!isRecipeExplorerContext(context)) return { params: value, reset: false };

  const params = { ...value };
  let reset = false;
  const filters = Array.isArray(value.filter)
    ? value.filter
    : value.filter === undefined
      ? []
      : [value.filter];
  const retainedFilters = filters.filter((filter) => !isRetiredRecipeFilter(parseFilter(filter)));
  if (retainedFilters.length !== filters.length) {
    params.filter = retainedFilters;
    if (retainedFilters.length === 0) delete params.filter;
    reset = true;
  }

  for (const field of retiredRecipeClassificationFields) {
    const columnKey = `column_${field}`;
    if (columnKey in params) {
      delete params[columnKey];
      reset = true;
    }
  }

  if (typeof value.sort === 'string' && retiredRecipeClassificationFields.has(value.sort)) {
    delete params.sort;
    reset = true;
  }

  if (reset) delete params.page;
  return { params: reset ? params : value, reset };
}

function parseFilter(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export function serializeExplorerUrlParams(path: string, value: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [key, item] of Object.entries(value)) {
    const values = Array.isArray(item) ? item : [item];
    for (const entry of values) {
      if (typeof entry === 'string') params.append(key, entry);
    }
  }
  return `${path}?${params.toString()}`;
}

function firstString(value: unknown): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === 'string' ? first : undefined;
}

export function hasPersistedExplorerUrlState(
  context: ExplorerStateContext,
  params: Record<string, unknown>,
): boolean {
  const sortKeys = context === 'publications' ? publicationSortKeys : recipeSortKeys;
  const sort = firstString(params.sort);
  if (sort && sortKeys.has(sort)) return true;

  const direction = firstString(params.direction);
  if (direction === 'asc' || direction === 'desc') return true;

  const view = firstString(params.view);
  if (view === 'details' || view === 'list' || view === 'grid') {
    return true;
  }

  if (context === 'publications') {
    const type = firstString(params.type);
    if (type === 'all' || type === 'book' || type === 'magazine' || type === 'site') return true;
  }

  if (isRecipeExplorerContext(context)) {
    const tagResult = firstString(params.column_tags_result);
    if (tagResult === 'any' || tagResult === 'all') return true;
  }

  const filters = Array.isArray(params.filter)
    ? params.filter
    : params.filter === undefined
      ? []
      : [params.filter];
  return (
    filters.some((filter) => {
      if (typeof filter !== 'string') return false;
      try {
        const parsed = JSON.parse(filter);
        if (context === 'recipes-find' && isRecord(parsed) && parsed.field === 'advanced_rules')
          return true;
        return isExplorerFilter(parsed) && isSupportedExplorerFilter(context, parsed);
      } catch {
        return false;
      }
    }) ||
    Object.entries(params).some(([key, value]) => {
      if (!key.startsWith('column_')) return false;
      return isColumnFilterSelection(context, {
        [key.slice(7)]: Array.isArray(value) ? value : [value],
      });
    })
  );
}

export function serializeExplorerState(
  path: string,
  state: ExplorerState,
  includeQueryTab = false,
): string {
  const params = new URLSearchParams();
  for (const filter of state.filters) params.append('filter', JSON.stringify(filter));
  for (const [field, selections] of Object.entries(state.column_filters ?? {})) {
    if (selections.length === 0) params.append(`column_${field}`, '__none__');
    else for (const selection of selections) params.append(`column_${field}`, selection);
  }
  if (state.tag_result) params.set('column_tags_result', state.tag_result);
  if (state.type && state.type !== 'all') params.set('type', state.type);
  params.set('sort', state.sort);
  params.set('direction', state.direction);
  params.set('view', state.view);
  if (includeQueryTab && state.filters.length > 0) params.set('tab', 'query');
  return `${path}?${params.toString()}`;
}
