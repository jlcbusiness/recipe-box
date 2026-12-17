import { createHash, randomUUID } from 'node:crypto';
import {
  type BundleManifest,
  EXPORT_DATA_BYTES_LIMIT,
  EXPORT_MEDIA_BYTES_LIMIT,
  EXPORT_SCHEMA_VERSION,
  type ExportRecord,
  type ExportScope,
  type ExportTableName,
  exportTableNames,
  type PortableData,
  parseExportScope,
  portableRecordFields,
} from '../exports/rules';
import { isValidNormalizedCrop } from '../media/rules';
import { validateIngredientSetLabels } from '../recipes/ingredient-set-rules';
import { instructionEmphasisOptions } from '../recipes/instruction-emphasis';
import {
  isNutritionBasis,
  type NutritionProfile,
  validateNutritionFieldOverrides,
  validateNutritionProfile,
  validateNutritionValues,
} from '../recipes/nutrition-rules';
import { isOpinionColorCategory, isOpinionColorKey } from '../recipes/opinion-colors';
import { isRecipeScore } from '../recipes/recipe-rules';
import { isTagColorKey } from '../recipes/tag-colors';
import { isTagType, type TagSetType, type TagType, tagSetOptions } from '../recipes/tag-types';
import { normalizeImportName } from './normalize-import-name.mjs';

export { normalizeImportName } from './normalize-import-name.mjs';

const imagePathPattern =
  /^images\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/(full|thumbnail|source-full|source-thumbnail)\.webp$/i;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;
const requiredManifestKeys = [
  'format',
  'schema_version',
  'created_at',
  'app_version',
  'scope',
  'files',
];
const requiredDataKeys = ['format', 'schema_version', 'scope', 'account_preferences', 'records'];
const legacyTimeFields = [
  ['prep_time_minutes', 'Prep'],
  ['mixing_time_minutes', 'Mixing'],
  ['marinate_time_minutes', 'Marinate'],
  ['chill_time_minutes', 'Chill'],
  ['freeze_time_minutes', 'Freeze'],
  ['cook_time_minutes', 'Cook'],
  ['bake_time_minutes', 'Bake'],
  ['cooling_time_minutes', 'Cooling'],
  ['rest_time_minutes', 'Rest'],
] as const;
const postgresIntegerMax = 2_147_483_647;
const classificationTagPriority: Record<TagType, number> = {
  ordinary: 0,
  cuisine: 1,
  meal_type: 2,
  food_type: 3,
};
const preferenceFields = new Set([
  'volume_system',
  'weight_system',
  'temperature_system',
  'ingredient_presentation',
  'hand_preference',
  'ingredient_color',
  'temperature_color',
  'duration_color',
  'private_print_uses_colors',
  'include_instruction_photos_in_private_print',
  'repeat_ingredients_in_private_print',
  'include_private_details_in_private_print',
  'recipe_column_order',
  'recipe_hidden_columns',
]);

export type ValidatedImportBundle = {
  manifest: BundleManifest;
  data: PortableData;
  images: Map<string, ImportImageMetadata>;
};

export type ImportImageMetadata = { size_bytes: number; sha256: string };

function asRecord(value: unknown, label: string): ExportRecord {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  return value as ExportRecord;
}

function assertExactKeys(value: ExportRecord, required: string[], label: string) {
  const keys = Object.keys(value).sort();
  const expected = [...required].sort();
  if (keys.length !== expected.length || keys.some((key, index) => key !== expected[index])) {
    throw new Error(`${label} has missing or unsupported fields.`);
  }
}

function parseJson(bytes: Uint8Array, label: string): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error(`${label} is not valid UTF-8 JSON.`);
  }
}

function readScope(value: unknown, label: string): ExportScope {
  const scope = parseExportScope(value);
  if (!scope) {
    throw new Error(`${label} contains an invalid scope.`);
  }
  return scope;
}

function sameScope(left: ExportScope, right: ExportScope) {
  return (
    left.type === right.type &&
    ('id' in left ? left.id === ('id' in right ? right.id : '') : !('id' in right))
  );
}

function validateNutritionRecords(records: PortableData['records']) {
  for (const recipe of records.recipes) {
    if (validateNutritionValues(recipe.nutrition_overrides)) {
      throw new Error('The bundle contains invalid recipe nutrition values.');
    }
  }
  for (const ingredient of records.recipe_ingredients) {
    if (
      !(
        ingredient.nutrition_serving_size_override === null ||
        isNutritionBasis(ingredient.nutrition_serving_size_override)
      ) ||
      validateNutritionFieldOverrides(ingredient.nutrition_overrides)
    ) {
      throw new Error('The bundle contains invalid recipe ingredient nutrition values.');
    }
  }
  const nutritionIngredientIds = new Set<string>();
  for (const profile of records.ingredient_nutrition_profiles) {
    const ingredientId = profile.ingredient_id;
    const value = {
      servingSize: {
        amount: Number(profile.serving_size_amount),
        dimension: profile.serving_size_dimension,
        unitCode: profile.serving_size_unit_code,
      },
      nutrients: profile.nutrients,
    };
    if (
      typeof ingredientId !== 'string' ||
      nutritionIngredientIds.has(ingredientId) ||
      validateNutritionProfile(value as NutritionProfile)
    ) {
      throw new Error('The bundle contains an invalid ingredient nutrition profile.');
    }
    nutritionIngredientIds.add(ingredientId);
  }
  const equivalentIngredientIds = new Set<string>();
  for (const equivalent of records.ingredient_measure_equivalents) {
    const id = equivalent.ingredient_id;
    if (
      typeof id !== 'string' ||
      equivalentIngredientIds.has(id) ||
      !['count', 'informal'].includes(String(equivalent.measurement_type))
    ) {
      throw new Error('The bundle contains an invalid ingredient measure equivalent.');
    }
    const validMeasure = (amount: unknown, unit: unknown, dimension: 'volume' | 'weight') => {
      const units =
        dimension === 'volume'
          ? ['tsp', 'tbsp', 'fl_oz', 'cup', 'pt', 'qt', 'gal', 'ml', 'l']
          : ['oz', 'lb', 'g', 'kg'];
      return (
        (amount === null && unit === null) ||
        (typeof amount === 'number' &&
          Number.isFinite(amount) &&
          amount > 0 &&
          typeof unit === 'string' &&
          units.includes(unit))
      );
    };
    const hasVolume = equivalent.volume_amount != null;
    const hasWeight = equivalent.weight_amount != null;
    if (
      (!hasVolume && !hasWeight) ||
      !validMeasure(equivalent.volume_amount, equivalent.volume_unit_code, 'volume') ||
      !validMeasure(equivalent.weight_amount, equivalent.weight_unit_code, 'weight') ||
      (equivalent.measurement_type === 'count' &&
        (equivalent.picklist_value_id != null || equivalent.picklist_value != null)) ||
      (equivalent.measurement_type === 'informal' &&
        (typeof equivalent.picklist_value_id !== 'string' ||
          typeof equivalent.picklist_value !== 'string' ||
          !equivalent.picklist_value.trim()))
    ) {
      throw new Error('The bundle contains an invalid ingredient measure equivalent.');
    }
    equivalentIngredientIds.add(id);
  }
}

function validateIngredientPortionFields(records: PortableData['records']) {
  const ingredientByRowId = new Map<string, ExportRecord>();
  const uniqueIngredientRows = new Set<string>();
  for (const ingredient of records.recipe_ingredients) {
    const rowId = String(ingredient.id);
    ingredientByRowId.set(rowId, ingredient);
    const ingredientId = ingredient.ingredient_id;
    const linkedRecipeId = ingredient.linked_recipe_id;
    const linkedRecipeName = ingredient.linked_recipe_name;
    const hasIngredientId = typeof ingredientId === 'string';
    const hasLinkedRecipeName =
      typeof linkedRecipeName === 'string' && linkedRecipeName.trim().length > 0;
    if (
      (ingredientId !== null && ingredientId !== undefined && !hasIngredientId) ||
      (linkedRecipeId !== null &&
        linkedRecipeId !== undefined &&
        typeof linkedRecipeId !== 'string') ||
      (linkedRecipeName !== null &&
        linkedRecipeName !== undefined &&
        typeof linkedRecipeName !== 'string') ||
      (typeof linkedRecipeName === 'string' && linkedRecipeName.trim().length === 0) ||
      hasIngredientId === hasLinkedRecipeName ||
      (linkedRecipeId != null && !hasLinkedRecipeName) ||
      (hasLinkedRecipeName && String(ingredient.preparation ?? '').trim() !== '')
    ) {
      throw new Error('The bundle contains an invalid recipe ingredient identity.');
    }

    const ratio = ingredient.portion_one_ratio;
    if (
      ratio !== null &&
      ratio !== undefined &&
      (typeof ratio !== 'number' || !Number.isFinite(ratio) || ratio <= 0 || ratio >= 1)
    ) {
      throw new Error('The bundle contains an invalid ingredient portion ratio.');
    }

    const sizeValue = ingredient.size_value;
    const sizeUnit = ingredient.size_unit;
    if (
      (sizeValue == null) !== (sizeUnit == null) ||
      (sizeValue != null &&
        (typeof sizeValue !== 'number' ||
          !Number.isFinite(sizeValue) ||
          sizeValue <= 0 ||
          !['in', 'cm'].includes(String(sizeUnit)) ||
          String(ingredient.preparation ?? '')
            .trim()
            .toLocaleLowerCase() !== 'cubed'))
    ) {
      throw new Error('The bundle contains an invalid ingredient Size value.');
    }

    const ingredientIdentity = hasLinkedRecipeName
      ? linkedRecipeId
        ? `recipe:${linkedRecipeId}`
        : `recipe-name:${normalizeImportName(String(linkedRecipeName))}`
      : `ingredient:${ingredientId}`;
    const uniqueKey = [
      String(ingredient.ingredient_set_id),
      ingredientIdentity,
      normalizeImportName(String(ingredient.detail ?? '')),
    ].join('\u0000');
    if (uniqueIngredientRows.has(uniqueKey)) {
      throw new Error('The bundle repeats an ingredient within the same section.');
    }
    uniqueIngredientRows.add(uniqueKey);
  }

  for (const mention of records.recipe_step_mentions) {
    const ordinal = mention.portion_ordinal;
    if (ordinal != null && ordinal !== 1 && ordinal !== 2) {
      throw new Error('The bundle contains an invalid ingredient portion reference.');
    }
    if (ordinal != null) {
      const ingredient = ingredientByRowId.get(String(mention.recipe_ingredient_id));
      if (ingredient?.portion_one_ratio == null) {
        throw new Error('The bundle portion reference targets an ingredient that is not divided.');
      }
    }
  }
}

function normalizeLegacyRecipeTimes(records: ExportRecord, schemaVersion: number) {
  const recipes = records.recipes as ExportRecord[];
  const timeEntries: ExportRecord[] = [];
  if (schemaVersion < 11) {
    const picklistValues = records.recipe_picklist_values as ExportRecord[];
    const typeIds = new Map<string, string>();
    const getTypeId = (label: string, sortOrder: number) => {
      const current = picklistValues.find(
        (value) => value.category === 'time_type' && value.value === label,
      );
      if (typeof current?.id === 'string') {
        return current.id;
      }
      const id = randomUUID();
      picklistValues.push({
        id,
        category: 'time_type',
        value: label,
        display_value: label,
        sort_order: sortOrder,
        is_protected: false,
      });
      return id;
    };

    for (const recipe of recipes) {
      let total = 0;
      let position = 0;
      let hasComponents = false;
      for (const [sortOrder, [field, label]] of legacyTimeFields.entries()) {
        const minutes = recipe[field];
        if (minutes === null || minutes === undefined) {
          continue;
        }
        hasComponents = true;
        if (
          typeof minutes !== 'number' ||
          !Number.isInteger(minutes) ||
          minutes < 0 ||
          minutes > postgresIntegerMax
        ) {
          throw new Error('The bundle contains an invalid recipe time value.');
        }
        total += minutes;
        if (total > postgresIntegerMax) {
          throw new Error('The bundle recipe time total exceeds the supported range.');
        }
        const timeTypeId = typeIds.get(label) ?? getTypeId(label, sortOrder);
        typeIds.set(label, timeTypeId);
        timeEntries.push({
          id: randomUUID(),
          recipe_id: recipe.id,
          time_type_id: timeTypeId,
          minutes,
          position,
        });
        position += 1;
      }

      if (!hasComponents && typeof recipe.total_time_minutes === 'number') {
        const legacyTotal = recipe.total_time_minutes;
        if (!Number.isInteger(legacyTotal) || legacyTotal < 0 || legacyTotal > postgresIntegerMax) {
          throw new Error('The bundle contains an invalid recipe total time value.');
        }
        if (legacyTotal > 0) {
          const timeTypeId = typeIds.get('Cook') ?? getTypeId('Cook', 5);
          typeIds.set('Cook', timeTypeId);
          timeEntries.push({
            id: randomUUID(),
            recipe_id: recipe.id,
            time_type_id: timeTypeId,
            minutes: legacyTotal,
            position: 0,
          });
          total = legacyTotal;
        }
      }

      recipe.total_time_minutes = total;
      for (const [field] of legacyTimeFields) {
        delete recipe[field];
      }
    }
  } else {
    timeEntries.push(...(records.recipe_time_entries as ExportRecord[]));
  }
  records.recipe_time_entries = timeEntries;
}

function validateRecipeTimeEntries(records: PortableData['records']) {
  const entriesByRecipe = new Map<string, ExportRecord[]>();
  for (const entry of records.recipe_time_entries) {
    if (
      typeof entry.id !== 'string' ||
      !uuidPattern.test(entry.id) ||
      typeof entry.recipe_id !== 'string' ||
      typeof entry.time_type_id !== 'string' ||
      typeof entry.minutes !== 'number' ||
      !Number.isInteger(entry.minutes) ||
      entry.minutes < 0 ||
      entry.minutes > postgresIntegerMax ||
      typeof entry.position !== 'number' ||
      !Number.isInteger(entry.position) ||
      entry.position < 0
    ) {
      throw new Error('The bundle contains an invalid recipe time entry.');
    }
    const recipeEntries = entriesByRecipe.get(entry.recipe_id) ?? [];
    recipeEntries.push(entry);
    entriesByRecipe.set(entry.recipe_id, recipeEntries);
  }

  for (const recipe of records.recipes) {
    const entries = entriesByRecipe.get(String(recipe.id)) ?? [];
    entries.sort((left, right) => Number(left.position) - Number(right.position));
    if (
      entries.some((entry, index) => entry.position !== index) ||
      entries.reduce((total, entry) => total + Number(entry.minutes), 0) !==
        recipe.total_time_minutes ||
      typeof recipe.total_time_minutes !== 'number' ||
      !Number.isInteger(recipe.total_time_minutes) ||
      recipe.total_time_minutes < 0 ||
      recipe.total_time_minutes > postgresIntegerMax
    ) {
      throw new Error('The bundle recipe time entries do not match their recipe total.');
    }
  }
}

function normalizeLegacyClassificationTags(records: ExportRecord, schemaVersion: number) {
  const tags = records.tags as ExportRecord[];
  const tagIdsByName = new Map<string, ExportRecord>();
  const picklistValues = records.recipe_picklist_values as ExportRecord[];
  const picklistValuesById = new Map(
    picklistValues
      .filter((value) => typeof value.id === 'string')
      .map((value) => [String(value.id), value]),
  );
  let nextSortOrder = tags.reduce((max, tag) => Math.max(max, Number(tag.sort_order) || 0), -1) + 1;

  for (const tag of tags) {
    if (typeof tag.id !== 'string' || typeof tag.name !== 'string' || !tag.name.trim()) {
      throw new Error('The bundle contains an invalid tag.');
    }
    if (schemaVersion < 20) tag.tag_type = 'ordinary';
    if (typeof tag.tag_type !== 'string' || !isTagType(tag.tag_type)) {
      throw new Error('The bundle contains an invalid tag type.');
    }
    const key = normalizeImportName(tag.name);
    if (tagIdsByName.has(key)) {
      throw new Error('The bundle contains ambiguous normalized tag names.');
    }
    tagIdsByName.set(key, tag);
  }

  const resolveTag = (
    picklistValue: ExportRecord,
    tagType: TagSetType,
    recipe: ExportRecord,
  ): string => {
    const labelValue = picklistValue.display_value ?? picklistValue.value;
    if (typeof labelValue !== 'string' || !labelValue.trim()) {
      throw new Error('The bundle contains a blank classification value.');
    }
    const label = labelValue.trim();
    const key = normalizeImportName(label);
    let tag = tagIdsByName.get(key);
    if (!tag) {
      tag = {
        id: randomUUID(),
        name: label,
        created_at: picklistValue.created_at ?? recipe.created_at ?? new Date().toISOString(),
        sort_order: nextSortOrder++,
        color_key: null,
        tag_type: 'ordinary',
      };
      tags.push(tag);
      tagIdsByName.set(key, tag);
    }
    const currentType = String(tag.tag_type) as TagType;
    if (classificationTagPriority[tagType] > classificationTagPriority[currentType]) {
      tag.tag_type = tagType;
    }
    return String(tag.id);
  };

  if (schemaVersion < 20) {
    const recipeTags = records.recipe_tags as ExportRecord[];
    const legacyAssignments: ExportRecord[] = [];
    for (const recipe of records.recipes as ExportRecord[]) {
      if (typeof recipe.food_type_id !== 'string') continue;
      const value = picklistValuesById.get(recipe.food_type_id);
      if (value?.category !== 'food_type') {
        throw new Error('The bundle contains an unresolved Food Type value.');
      }
      legacyAssignments.push({
        recipe_id: recipe.id,
        tag_id: resolveTag(value, 'food_type', recipe),
      });
    }
    for (const assignment of records.recipe_picklist_assignments as ExportRecord[]) {
      const category = assignment.category;
      if (category !== 'food_type' && category !== 'meal_type' && category !== 'cuisine') {
        continue;
      }
      const value = picklistValuesById.get(String(assignment.picklist_value_id));
      const recipe = (records.recipes as ExportRecord[]).find(
        (item) => item.id === assignment.recipe_id,
      );
      if (!value || value.category !== category || !recipe) {
        throw new Error('The bundle contains an unresolved classification assignment.');
      }
      legacyAssignments.push({
        recipe_id: assignment.recipe_id,
        tag_id: resolveTag(value, category, recipe),
      });
    }
    for (const recipe of records.recipes as ExportRecord[]) {
      delete recipe.food_type_id;
    }
    records.recipe_picklist_assignments = (
      records.recipe_picklist_assignments as ExportRecord[]
    ).filter(
      (assignment) =>
        assignment.category !== 'food_type' &&
        assignment.category !== 'meal_type' &&
        assignment.category !== 'cuisine',
    );
    records.recipe_picklist_values = picklistValues.filter(
      (value) =>
        value.category !== 'food_type' &&
        value.category !== 'meal_type' &&
        value.category !== 'cuisine',
    );
    recipeTags.push(...legacyAssignments);
  } else if (
    (records.recipes as ExportRecord[]).some((recipe) => Object.hasOwn(recipe, 'food_type_id')) ||
    picklistValues.some((value) =>
      ['food_type', 'meal_type', 'cuisine'].includes(String(value.category)),
    ) ||
    (records.recipe_picklist_assignments as ExportRecord[]).some((assignment) =>
      ['food_type', 'meal_type', 'cuisine'].includes(String(assignment.category)),
    )
  ) {
    throw new Error('A version 20 bundle cannot contain legacy classification data.');
  }

  const seenAssignments = new Set<string>();
  records.recipe_tags = (records.recipe_tags as ExportRecord[]).filter((assignment) => {
    const key = `${String(assignment.recipe_id)}:${String(assignment.tag_id)}`;
    if (seenAssignments.has(key)) return false;
    seenAssignments.add(key);
    return true;
  });
}

function validateData(
  value: unknown,
  manifestScope: ExportScope,
  schemaVersion: number,
): PortableData {
  const data = asRecord(value, 'The bundle data');
  assertExactKeys(data, requiredDataKeys, 'The bundle data');
  if (
    data.format !== 'recipe-box-data' ||
    data.schema_version !== schemaVersion ||
    !Number.isInteger(schemaVersion) ||
    schemaVersion < 1 ||
    schemaVersion > EXPORT_SCHEMA_VERSION
  ) {
    throw new Error('The bundle data format or schema version is not supported.');
  }

  const scope = readScope(data.scope, 'The bundle data');
  if (!sameScope(scope, manifestScope)) {
    throw new Error('The bundle manifest and data scopes do not match.');
  }

  const preferences = { ...asRecord(data.account_preferences, 'Account preferences') };
  const legacyColumnOrder = preferences.recipe_column_order;
  if (
    schemaVersion < 8 &&
    Array.isArray(legacyColumnOrder) &&
    legacyColumnOrder.every((column): column is string => typeof column === 'string')
  ) {
    preferences.recipe_column_order = [
      ...legacyColumnOrder,
      ...(['score', 'starred', 'hearted', 'makes'] as const).filter(
        (column) => !legacyColumnOrder.includes(column),
      ),
    ];
  }
  const instructionColors = new Set<string>(
    instructionEmphasisOptions.map((option) => option.value),
  );
  if (
    Object.keys(preferences).some((field) => !preferenceFields.has(field)) ||
    (scope.type !== 'database' && Object.keys(preferences).length > 0) ||
    ['ingredient_color', 'temperature_color', 'duration_color'].some(
      (field) =>
        preferences[field] !== undefined && !instructionColors.has(String(preferences[field])),
    ) ||
    (preferences.temperature_system !== undefined &&
      !['fahrenheit', 'celsius'].includes(String(preferences.temperature_system))) ||
    (preferences.private_print_uses_colors !== undefined &&
      typeof preferences.private_print_uses_colors !== 'boolean') ||
    (preferences.include_instruction_photos_in_private_print !== undefined &&
      typeof preferences.include_instruction_photos_in_private_print !== 'boolean') ||
    (preferences.repeat_ingredients_in_private_print !== undefined &&
      typeof preferences.repeat_ingredients_in_private_print !== 'boolean') ||
    (preferences.include_private_details_in_private_print !== undefined &&
      typeof preferences.include_private_details_in_private_print !== 'boolean')
  ) {
    throw new Error('The bundle contains unsupported account preference fields.');
  }

  const records = asRecord(data.records, 'The bundle records');
  const inputTables = exportTableNames.filter(
    (table) =>
      !(schemaVersion === 1 && table === 'recipe_ingredient_sets') &&
      !(schemaVersion < 20 && table === 'tag_set_preferences') &&
      !(schemaVersion < 11 && table === 'recipe_time_entries') &&
      !(
        schemaVersion < 9 &&
        ['ingredient_nutrition_profiles', 'ingredient_measure_equivalents'].includes(table)
      ),
  );
  assertExactKeys(records, [...inputTables], 'The bundle records');
  if (schemaVersion < 20) records.tag_set_preferences = [];
  for (const table of inputTables) {
    if (!Array.isArray(records[table])) {
      throw new Error(`The ${table} records must be an array.`);
    }
    const allowedFields = new Set(
      table === 'recipes'
        ? [
            ...portableRecordFields[table],
            ...(schemaVersion < 20 ? ['food_type_id'] : []),
            ...(schemaVersion < 11 ? legacyTimeFields.map(([field]) => field) : []),
          ].filter(
            (field) =>
              !(schemaVersion < 6 && ['score', 'is_starred', 'is_hearted'].includes(field)) &&
              !(schemaVersion < 8 && ['makes_quantity', 'makes_thing'].includes(field)) &&
              !(schemaVersion < 9 && field === 'nutrition_overrides') &&
              !(schemaVersion < 12 && field === 'saved_from_public_id') &&
              !(schemaVersion < 15 && field === 'prep_ahead_markdown') &&
              !(schemaVersion < 16 && ['made_count', 'last_made_at'].includes(field)) &&
              !(schemaVersion < 17 && ['author_override', 'effective_author'].includes(field)),
          )
        : table === 'tags' && schemaVersion < 20
          ? portableRecordFields[table].filter((field) => field !== 'tag_type')
          : table === 'recipe_ingredients'
            ? portableRecordFields[table].filter(
                (field) =>
                  !(
                    schemaVersion < 3 &&
                    ['portion_one_ratio', 'size_value', 'size_unit'].includes(field)
                  ) &&
                  !(
                    schemaVersion < 9 &&
                    ['nutrition_serving_size_override', 'nutrition_overrides'].includes(field)
                  ) &&
                  !(schemaVersion < 14 && field === 'alternate_note') &&
                  !(
                    schemaVersion < 19 && ['linked_recipe_id', 'linked_recipe_name'].includes(field)
                  ),
              )
            : table === 'recipe_ingredient_measurements'
              ? portableRecordFields[table].filter(
                  (field) => schemaVersion >= 13 || field !== 'amount_is_a',
                )
              : table === 'recipe_step_mentions' && schemaVersion < 3
                ? portableRecordFields[table].filter((field) => field !== 'portion_ordinal')
                : table === 'media_assets'
                  ? portableRecordFields[table].filter(
                      (field) =>
                        (schemaVersion >= 4 || field !== 'crop') &&
                        (schemaVersion >= 7 ||
                          ![
                            'source_full_path',
                            'source_thumbnail_path',
                            'source_byte_size',
                          ].includes(field)),
                    )
                  : table === 'recipe_picklist_values' && schemaVersion < 18
                    ? portableRecordFields[table].filter((field) => field !== 'opinion_color_key')
                    : portableRecordFields[table],
    );
    for (const [index, item] of (records[table] as unknown[]).entries()) {
      const record = asRecord(item, `The ${table} record at index ${index}`);
      if (Object.keys(record).some((field) => !allowedFields.has(field))) {
        throw new Error(`The ${table} record contains an unsupported field.`);
      }
      if (
        table === 'recipe_picklist_values' &&
        record.opinion_color_key !== undefined &&
        record.opinion_color_key !== null &&
        (!isOpinionColorCategory(record.category) || !isOpinionColorKey(record.opinion_color_key))
      ) {
        throw new Error('The bundle contains an invalid opinion color.');
      }
      if (table === 'recipes') {
        for (const field of ['author_override', 'effective_author']) {
          const value = record[field];
          if (value !== undefined && value !== null && typeof value !== 'string') {
            throw new Error(`A recipe ${field} must be text or null.`);
          }
        }
      }
    }
  }

  if (schemaVersion < 14) {
    records.recipe_ingredients = (records.recipe_ingredients as ExportRecord[]).map((row) => ({
      ...row,
      alternate_note: '',
    }));
  } else {
    for (const ingredient of records.recipe_ingredients as ExportRecord[]) {
      if (typeof ingredient.alternate_note !== 'string') {
        throw new Error('The bundle contains an invalid ingredient alternative note.');
      }
      records.recipe_ingredients = (records.recipe_ingredients as ExportRecord[]).map((row) => ({
        ...row,
        linked_recipe_id: row.linked_recipe_id ?? null,
        linked_recipe_name: row.linked_recipe_name ?? null,
      }));
    }
  }

  if (schemaVersion < 15) {
    records.recipes = (records.recipes as ExportRecord[]).map((recipe) => ({
      ...recipe,
      prep_ahead_markdown: '',
    }));
  } else {
    for (const recipe of records.recipes as ExportRecord[]) {
      if (typeof recipe.prep_ahead_markdown !== 'string') {
        throw new Error('The bundle contains invalid Pre-recipe Prep instructions.');
      }
    }
  }

  const measurements = records.recipe_ingredient_measurements as ExportRecord[];
  if (schemaVersion < 13) {
    records.recipe_ingredient_measurements = measurements.map((measurement) => ({
      ...measurement,
      amount_is_a: false,
    }));
  } else {
    for (const measurement of measurements) {
      if (
        typeof measurement.amount_is_a !== 'boolean' ||
        (measurement.amount_is_a &&
          (measurement.measurement_type !== 'informal' ||
            measurement.amount_min !== 1 ||
            measurement.amount_max !== null))
      ) {
        throw new Error('The bundle contains invalid Things amount marker data.');
      }
    }
  }

  const recipes = records.recipes as ExportRecord[];
  if (schemaVersion < 6) {
    records.recipes = recipes.map((recipe) => ({
      ...recipe,
      score: null,
      is_starred: false,
      is_hearted: false,
    }));
  } else {
    for (const recipe of recipes) {
      if (
        !Object.hasOwn(recipe, 'score') ||
        !Object.hasOwn(recipe, 'is_starred') ||
        !Object.hasOwn(recipe, 'is_hearted') ||
        (recipe.score !== null &&
          (typeof recipe.score !== 'number' ||
            !Number.isInteger(recipe.score) ||
            !isRecipeScore(recipe.score))) ||
        typeof recipe.is_starred !== 'boolean' ||
        typeof recipe.is_hearted !== 'boolean' ||
        (recipe.score !== null && recipe.state !== 'tried')
      ) {
        throw new Error('The bundle contains invalid recipe score or marker data.');
      }
    }
  }

  if (schemaVersion < 16) {
    records.recipes = (records.recipes as ExportRecord[]).map((recipe) => ({
      ...recipe,
      made_count: recipe.state === 'tried' ? 1 : 0,
      last_made_at: null,
    }));
  } else {
    const isoTimestampPattern =
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i;
    for (const recipe of recipes) {
      const madeCount = recipe.made_count;
      const lastMadeAt = recipe.last_made_at;
      const validLastMadeAt =
        lastMadeAt === null ||
        (typeof lastMadeAt === 'string' &&
          isoTimestampPattern.test(lastMadeAt) &&
          Number.isFinite(Date.parse(lastMadeAt)));
      if (
        !Object.hasOwn(recipe, 'made_count') ||
        !Object.hasOwn(recipe, 'last_made_at') ||
        typeof madeCount !== 'number' ||
        !Number.isSafeInteger(madeCount) ||
        madeCount < 0 ||
        !validLastMadeAt ||
        (madeCount === 0 && lastMadeAt !== null) ||
        (recipe.state === 'tried' && madeCount < 1)
      ) {
        throw new Error('The bundle contains invalid recipe Made data.');
      }
    }
  }

  if (schemaVersion < 9) {
    records.recipes = (records.recipes as ExportRecord[]).map((recipe) => ({
      ...recipe,
      nutrition_overrides: {},
    }));
    records.recipe_ingredients = (records.recipe_ingredients as ExportRecord[]).map((row) => ({
      ...row,
      nutrition_serving_size_override: null,
      nutrition_overrides: {},
    }));
    records.ingredient_nutrition_profiles = [];
    records.ingredient_measure_equivalents = [];
  }

  if (schemaVersion < 10) {
    records.recipe_references = (records.recipe_references as ExportRecord[]).map((reference) => ({
      ...reference,
      is_protected_source: false,
      source_public_id: null,
    }));
  } else {
    const protectedReferenceKeys = new Set<string>();
    for (const reference of records.recipe_references as ExportRecord[]) {
      const protectedSource = reference.is_protected_source;
      const sourcePublicId = reference.source_public_id;
      if (typeof protectedSource !== 'boolean') {
        throw new Error('The bundle contains invalid protected source metadata.');
      }
      if (!protectedSource) {
        if (sourcePublicId !== null) {
          throw new Error('Editable references cannot contain a protected source identity.');
        }
        continue;
      }

      if (typeof sourcePublicId !== 'string') {
        throw new Error('The bundle contains invalid protected source metadata.');
      }
      if (
        !uuidPattern.test(sourcePublicId) ||
        reference.reference_type !== 'external_url' ||
        reference.publication_id !== null ||
        reference.linked_recipe_id !== null ||
        typeof reference.url !== 'string'
      ) {
        throw new Error('The bundle contains invalid protected source metadata.');
      }
      let sourceUrl: URL;
      try {
        sourceUrl = new URL(reference.url);
      } catch {
        throw new Error('A protected source reference must use its stable public URL.');
      }
      if (
        (sourceUrl.protocol !== 'http:' && sourceUrl.protocol !== 'https:') ||
        sourceUrl.username ||
        sourceUrl.password ||
        sourceUrl.search ||
        sourceUrl.hash ||
        sourceUrl.pathname.toLocaleLowerCase() !== `/r/${sourcePublicId.toLocaleLowerCase()}`
      ) {
        throw new Error('A protected source reference must use its stable public URL.');
      }
      const key = `${String(reference.recipe_id).toLocaleLowerCase()}:${sourcePublicId.toLocaleLowerCase()}`;
      if (protectedReferenceKeys.has(key)) {
        throw new Error('The bundle repeats protected attribution on one recipe.');
      }
      protectedReferenceKeys.add(key);
    }
  }

  for (const recipe of records.recipes as ExportRecord[]) {
    if (schemaVersion < 12) {
      recipe.saved_from_public_id = null;
      continue;
    }

    const savedFromPublicId = recipe.saved_from_public_id;
    if (
      !Object.hasOwn(recipe, 'saved_from_public_id') ||
      (savedFromPublicId !== null &&
        (typeof savedFromPublicId !== 'string' || !uuidPattern.test(savedFromPublicId)))
    ) {
      throw new Error('The bundle contains invalid direct-save identity data.');
    }
    if (typeof savedFromPublicId === 'string') {
      const hasMatchingAttribution = (records.recipe_references as ExportRecord[]).some(
        (reference) =>
          String(reference.recipe_id).toLocaleLowerCase() ===
            String(recipe.id).toLocaleLowerCase() &&
          reference.is_protected_source === true &&
          String(reference.source_public_id).toLocaleLowerCase() ===
            savedFromPublicId.toLocaleLowerCase(),
      );
      if (!hasMatchingAttribution) {
        throw new Error('A direct-save marker must match protected source attribution.');
      }
    }
  }

  if (schemaVersion < 8) {
    records.recipes = (records.recipes as ExportRecord[]).map((recipe) => ({
      ...recipe,
      makes_quantity: null,
      makes_thing: null,
    }));
  } else {
    for (const recipe of records.recipes as ExportRecord[]) {
      const quantity = recipe.makes_quantity;
      const thing = recipe.makes_thing;
      if (
        !Object.hasOwn(recipe, 'makes_quantity') ||
        !Object.hasOwn(recipe, 'makes_thing') ||
        !(
          (quantity === null && thing === null) ||
          (typeof quantity === 'number' &&
            Number.isFinite(quantity) &&
            quantity > 0 &&
            typeof thing === 'string' &&
            thing.trim().length > 0)
        )
      ) {
        throw new Error('The bundle contains invalid recipe Makes data.');
      }
    }
  }

  normalizeLegacyRecipeTimes(records, schemaVersion);
  validateRecipeTimeEntries(records as unknown as PortableData['records']);
  validateIngredientPortionFields(records as unknown as PortableData['records']);
  validateNutritionRecords(records as unknown as PortableData['records']);

  if (schemaVersion === 1) {
    const setsByRecipe = new Map<string, ExportRecord>();
    records.recipe_ingredient_sets = (records.recipes as ExportRecord[]).map((recipe) => {
      const set = {
        id: randomUUID(),
        recipe_id: recipe.id,
        label: 'Main',
        position: 0,
      };
      setsByRecipe.set(String(recipe.id), set);
      return set;
    });
    records.recipe_ingredients = (records.recipe_ingredients as ExportRecord[]).map((row) => ({
      ...row,
      ingredient_set_id: setsByRecipe.get(String(row.recipe_id))?.id,
    }));
  }

  if (schemaVersion < 3) {
    records.recipe_ingredients = (records.recipe_ingredients as ExportRecord[]).map((row) => ({
      ...row,
      portion_one_ratio: null,
      size_value: null,
      size_unit: null,
    }));
    records.recipe_step_mentions = (records.recipe_step_mentions as ExportRecord[]).map(
      (mention) => ({ ...mention, portion_ordinal: null }),
    );
  }

  records.media_assets = (records.media_assets as ExportRecord[]).map((asset) => {
    let crop: unknown = null;
    if (schemaVersion >= 4) {
      if (!Object.hasOwn(asset, 'crop')) {
        throw new Error('A media asset is missing its crop framing.');
      }
      if (asset.crop !== null) {
        const cropRecord = asRecord(asset.crop, 'A media asset crop');
        assertExactKeys(
          cropRecord,
          schemaVersion >= 5
            ? ['left', 'top', 'width', 'height', 'rotation']
            : ['left', 'top', 'width', 'height'],
          'A media asset crop',
        );
        crop = schemaVersion >= 5 ? cropRecord : { ...cropRecord, rotation: 0 };
        if (!isValidNormalizedCrop(crop)) {
          throw new Error('The bundle contains invalid media crop framing.');
        }
      }
    }

    const sourceFields =
      schemaVersion < 7
        ? {
            source_full_path: asset.full_path,
            source_thumbnail_path: asset.thumbnail_path,
            source_byte_size: asset.byte_size,
          }
        : {
            source_full_path: asset.source_full_path,
            source_thumbnail_path: asset.source_thumbnail_path,
            source_byte_size: asset.source_byte_size,
          };
    if (
      schemaVersion >= 7 &&
      (!Object.hasOwn(asset, 'source_full_path') ||
        !Object.hasOwn(asset, 'source_thumbnail_path') ||
        !Object.hasOwn(asset, 'source_byte_size') ||
        typeof sourceFields.source_full_path !== 'string' ||
        typeof sourceFields.source_thumbnail_path !== 'string' ||
        !Number.isSafeInteger(sourceFields.source_byte_size) ||
        Number(sourceFields.source_byte_size) < 1)
    ) {
      throw new Error('A media asset is missing its retained source image metadata.');
    }
    return { ...asset, crop, ...sourceFields };
  });

  const setsByRecipe = new Map<string, ExportRecord[]>();
  for (const set of records.recipe_ingredient_sets as ExportRecord[]) {
    const recipeId = String(set.recipe_id);
    const recipeSets = setsByRecipe.get(recipeId) ?? [];
    recipeSets.push(set);
    setsByRecipe.set(recipeId, recipeSets);
  }
  for (const recipeSets of setsByRecipe.values()) {
    if (
      validateIngredientSetLabels(
        recipeSets.map((set) => ({
          id: String(set.id),
          label: String(set.label ?? ''),
          position: Number(set.position),
        })),
      )
    ) {
      throw new Error('The bundle contains invalid ingredient set labels.');
    }
  }

  normalizeLegacyClassificationTags(records, schemaVersion);
  const setPreferences = records.tag_set_preferences as ExportRecord[];
  const setTypes = new Set<string>();
  for (const preference of setPreferences) {
    if (
      typeof preference.tag_type !== 'string' ||
      !tagSetOptions.some((option) => option.type === preference.tag_type) ||
      typeof preference.color_key !== 'string' ||
      !isTagColorKey(preference.color_key) ||
      setTypes.has(preference.tag_type)
    ) {
      throw new Error('The bundle contains invalid tag set preferences.');
    }
    setTypes.add(preference.tag_type);
  }
  if (
    (scope.type !== 'database' && setPreferences.length > 0) ||
    (schemaVersion >= 20 && scope.type === 'database' && setTypes.size !== tagSetOptions.length)
  ) {
    throw new Error('The bundle must include all tag set colors only for a full database.');
  }

  if (scope.type === 'database') {
    validateDatabaseReferences(records as unknown as PortableData['records']);
  } else {
    validateScopedReferences(scope, records as unknown as PortableData['records']);
  }

  if (
    scope.type === 'recipe' &&
    !(records.recipes as ExportRecord[]).some((row) => row.id === scope.id)
  ) {
    throw new Error('The selected recipe is missing from the bundle.');
  }
  if (
    scope.type === 'publication' &&
    !(records.publications as ExportRecord[]).some((row) => row.id === scope.id)
  ) {
    throw new Error('The selected publication is missing from the bundle.');
  }

  data.account_preferences = preferences;
  data.schema_version = EXPORT_SCHEMA_VERSION;
  return data as unknown as PortableData;
}

function validateScopedReferences(
  scope: Exclude<ExportScope, { type: 'database' }>,
  records: PortableData['records'],
) {
  const recipeIds = new Set(
    records.recipes.map((record) => record.id).filter((id): id is string => typeof id === 'string'),
  );
  const publicationIds = new Set(
    records.publications
      .map((record) => record.id)
      .filter((id): id is string => typeof id === 'string'),
  );

  if (scope.type === 'recipe') {
    const recipe = records.recipes[0];
    if (records.recipes.length !== 1 || recipe?.id !== scope.id || recipe.trashed_at != null) {
      throw new Error('A recipe bundle must contain only its selected active recipe.');
    }
    if (
      (typeof recipe.publication_id === 'string' &&
        (records.publications.length !== 1 || !publicationIds.has(recipe.publication_id))) ||
      (recipe.publication_id == null && records.publications.length > 0)
    ) {
      throw new Error('A recipe bundle contains invalid primary publication metadata.');
    }
    if (records.publication_tags.length > 0) {
      throw new Error('A recipe bundle cannot contain publication tag assignments.');
    }
  } else if (
    records.publications.length !== 1 ||
    records.publications[0].id !== scope.id ||
    records.publications[0].trashed_at != null ||
    records.recipes.some(
      (recipe) => recipe.publication_id !== scope.id || recipe.trashed_at != null,
    )
  ) {
    throw new Error(
      'A publication bundle must contain only its selected active publication graph.',
    );
  }

  if (records.explorer_state.length > 0) {
    throw new Error('A scoped bundle cannot contain account explorer state.');
  }
  for (const listing of records.recipe_site_listings) {
    if (!recipeIds.has(String(listing.recipe_id))) {
      throw new Error('A Site listing must belong to a recipe in the scoped bundle.');
    }
    let url: URL;
    try {
      url = new URL(String(listing.recipe_url));
    } catch {
      throw new Error('A Site listing must contain an absolute HTTP(S) URL.');
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('A Site listing must contain an absolute HTTP(S) URL.');
    }
  }

  validateDatabaseReferences({
    ...records,
    recipe_pairings: records.recipe_pairings.map((pairing) => ({
      ...pairing,
      linked_recipe_id:
        typeof pairing.linked_recipe_id === 'string' && recipeIds.has(pairing.linked_recipe_id)
          ? pairing.linked_recipe_id
          : null,
    })),
    recipe_references: records.recipe_references.map((reference) => ({
      ...reference,
      publication_id:
        typeof reference.publication_id === 'string' && publicationIds.has(reference.publication_id)
          ? reference.publication_id
          : null,
      linked_recipe_id:
        typeof reference.linked_recipe_id === 'string' && recipeIds.has(reference.linked_recipe_id)
          ? reference.linked_recipe_id
          : null,
    })),
    recipe_site_listings: [],
  });
}

function validateDatabaseReferences(records: PortableData['records']) {
  const ids = new Map<ExportTableName, Set<string>>();
  for (const table of exportTableNames) {
    const tableIds = new Set<string>();
    for (const [index, value] of records[table].entries()) {
      const record = asRecord(value, `The ${table} record at index ${index}`);
      const id = [
        'ingredient_densities',
        'ingredient_nutrition_profiles',
        'ingredient_measure_equivalents',
      ].includes(table)
        ? record.ingredient_id
        : record.id;
      if (typeof id === 'string') {
        if (tableIds.has(id)) {
          throw new Error(`The ${table} records contain a duplicate identifier.`);
        }
        tableIds.add(id);
      }
    }
    ids.set(table, tableIds);
  }
  const picklistValues = new Map(
    records.recipe_picklist_values
      .filter((value) => typeof value.id === 'string' && typeof value.category === 'string')
      .map((value) => [String(value.id), value]),
  );

  const requireReference = (table: ExportTableName, value: unknown, label: string) => {
    if (typeof value !== 'string' || !ids.get(table)?.has(value)) {
      throw new Error(`The bundle contains an unresolved ${label} reference.`);
    }
  };
  const optionalReference = (table: ExportTableName, value: unknown, label: string) => {
    if (value !== null && value !== undefined) {
      requireReference(table, value, label);
    }
  };

  for (const recipe of records.recipes) {
    optionalReference('recipe_picklist_values', recipe.verdict_id, 'verdict');
    optionalReference('recipe_picklist_values', recipe.enthusiasm_id, 'enthusiasm');
    optionalReference('publications', recipe.publication_id, 'publication');
  }
  for (const assignment of records.recipe_picklist_assignments) {
    requireReference('recipes', assignment.recipe_id, 'recipe');
    requireReference('recipe_picklist_values', assignment.picklist_value_id, 'picklist value');
  }
  for (const entry of records.recipe_time_entries) {
    requireReference('recipes', entry.recipe_id, 'time entry recipe');
    requireReference('recipe_picklist_values', entry.time_type_id, 'time type');
    if (picklistValues.get(String(entry.time_type_id))?.category !== 'time_type') {
      throw new Error('A recipe time entry must reference a Time Type value.');
    }
  }
  const ingredientSetOwners = new Map<string, string>();
  for (const set of records.recipe_ingredient_sets) {
    requireReference('recipes', set.recipe_id, 'ingredient set recipe');
    if (typeof set.id === 'string' && typeof set.recipe_id === 'string') {
      ingredientSetOwners.set(set.id, set.recipe_id);
    }
  }
  for (const ingredient of records.recipe_ingredients) {
    requireReference('recipes', ingredient.recipe_id, 'recipe');
    if (ingredient.ingredient_id !== null) {
      requireReference('ingredients', ingredient.ingredient_id, 'ingredient');
    }
    optionalReference('recipes', ingredient.linked_recipe_id, 'linked recipe');
    requireReference('recipe_ingredient_sets', ingredient.ingredient_set_id, 'ingredient set');
    if (
      typeof ingredient.recipe_id !== 'string' ||
      ingredientSetOwners.get(String(ingredient.ingredient_set_id)) !== ingredient.recipe_id
    ) {
      throw new Error('The bundle contains an ingredient set owned by a different recipe.');
    }
    if (ingredient.linked_recipe_id === ingredient.recipe_id) {
      throw new Error('The bundle contains a recipe linked to itself as an ingredient.');
    }
  }
  for (const measurement of records.recipe_ingredient_measurements) {
    requireReference('recipe_ingredients', measurement.recipe_ingredient_id, 'recipe ingredient');
    optionalReference('recipe_picklist_values', measurement.picklist_value_id, 'picklist value');
  }
  for (const step of records.recipe_steps) {
    requireReference('recipes', step.recipe_id, 'recipe');
  }
  for (const mention of records.recipe_step_mentions) {
    requireReference('recipes', mention.recipe_id, 'recipe');
    requireReference('recipe_steps', mention.recipe_step_id, 'recipe step');
    requireReference('recipe_ingredients', mention.recipe_ingredient_id, 'recipe ingredient');
  }
  for (const listing of records.recipe_site_listings) {
    requireReference('recipes', listing.recipe_id, 'recipe');
    requireReference('publications', listing.site_publication_id, 'site publication');
  }
  for (const pairing of records.recipe_pairings) {
    requireReference('recipes', pairing.source_recipe_id, 'source recipe');
    optionalReference('recipes', pairing.linked_recipe_id, 'linked recipe');
  }
  for (const reference of records.recipe_references) {
    requireReference('recipes', reference.recipe_id, 'recipe');
    optionalReference('publications', reference.publication_id, 'publication');
    optionalReference('recipes', reference.linked_recipe_id, 'linked recipe');
  }
  for (const density of records.ingredient_densities) {
    requireReference('ingredients', density.ingredient_id, 'ingredient');
  }
  for (const profile of records.ingredient_nutrition_profiles) {
    requireReference('ingredients', profile.ingredient_id, 'nutrition profile ingredient');
  }
  for (const equivalent of records.ingredient_measure_equivalents) {
    requireReference('ingredients', equivalent.ingredient_id, 'equivalent ingredient');
    optionalReference(
      'recipe_picklist_values',
      equivalent.picklist_value_id,
      'equivalent Things unit',
    );
  }
  for (const assignment of records.recipe_tags) {
    requireReference('recipes', assignment.recipe_id, 'recipe');
    requireReference('tags', assignment.tag_id, 'tag');
  }
  for (const assignment of records.publication_tags) {
    requireReference('publications', assignment.publication_id, 'publication');
    requireReference('tags', assignment.tag_id, 'tag');
  }
  for (const asset of records.media_assets) {
    if (asset.asset_type === 'recipe_photo') {
      requireReference('recipes', asset.recipe_id, 'media recipe');
    } else if (asset.asset_type === 'publication_cover') {
      requireReference('publications', asset.publication_id, 'media publication');
    } else {
      throw new Error('The bundle contains a media asset with an invalid parent type.');
    }
  }
}

export function validateImportBundleFiles(
  entries: ReadonlyMap<string, Uint8Array>,
  streamedImages: ReadonlyMap<string, ImportImageMetadata> = new Map(),
): ValidatedImportBundle {
  const manifestBytes = entries.get('manifest.json');
  const dataBytes = entries.get('data.json');
  if (!manifestBytes || !dataBytes) {
    throw new Error('The bundle is missing manifest.json or data.json.');
  }
  if (dataBytes.byteLength > EXPORT_DATA_BYTES_LIMIT) {
    throw new Error('The bundle data exceeds the supported size limit.');
  }

  const manifest = asRecord(parseJson(manifestBytes, 'The bundle manifest'), 'The bundle manifest');
  assertExactKeys(manifest, requiredManifestKeys, 'The bundle manifest');
  if (
    manifest.format !== 'recipe-box-bundle' ||
    !Number.isInteger(manifest.schema_version) ||
    (manifest.schema_version as number) < 1 ||
    (manifest.schema_version as number) > EXPORT_SCHEMA_VERSION ||
    typeof manifest.created_at !== 'string' ||
    !Number.isFinite(Date.parse(manifest.created_at)) ||
    typeof manifest.app_version !== 'string' ||
    !Array.isArray(manifest.files)
  ) {
    throw new Error('The bundle manifest format or schema version is not supported.');
  }

  const scope = readScope(manifest.scope, 'The bundle manifest');
  const listedPaths = new Set<string>();
  let mediaBytes = 0;
  const images = new Map<string, ImportImageMetadata>();
  for (const [index, listedFileValue] of manifest.files.entries()) {
    const listedFile = asRecord(listedFileValue, `Manifest file ${index}`);
    assertExactKeys(listedFile, ['path', 'size_bytes', 'sha256'], `Manifest file ${index}`);
    const path = listedFile.path;
    if (
      typeof path !== 'string' ||
      path === 'manifest.json' ||
      path.startsWith('/') ||
      path.includes('\\') ||
      path.split('/').some((part) => part === '' || part === '.' || part === '..') ||
      (path !== 'data.json' && !imagePathPattern.test(path)) ||
      listedPaths.has(path) ||
      !Number.isSafeInteger(listedFile.size_bytes) ||
      (listedFile.size_bytes as number) < 0 ||
      typeof listedFile.sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/.test(listedFile.sha256)
    ) {
      throw new Error('The bundle manifest contains an unsafe or duplicate file entry.');
    }
    listedPaths.add(path);
    const bytes = entries.get(path);
    const streamedImage = streamedImages.get(path);
    if (!bytes && !streamedImage) {
      throw new Error(`The bundle is missing ${path}.`);
    }
    const sizeBytes = bytes?.byteLength ?? streamedImage?.size_bytes;
    const digest = bytes ? createHash('sha256').update(bytes).digest('hex') : streamedImage?.sha256;
    if (sizeBytes !== listedFile.size_bytes) {
      throw new Error(`The bundle file size does not match for ${path}.`);
    }
    if (digest !== listedFile.sha256) {
      throw new Error(`The bundle checksum does not match for ${path}.`);
    }
    if (path !== 'data.json') {
      mediaBytes += sizeBytes ?? 0;
      if (mediaBytes > EXPORT_MEDIA_BYTES_LIMIT) {
        throw new Error('The bundle images exceed the supported media size limit.');
      }
      images.set(path, { size_bytes: sizeBytes ?? 0, sha256: digest ?? '' });
    }
  }

  if (!listedPaths.has('data.json')) {
    throw new Error('The bundle manifest does not list data.json.');
  }
  const archivePaths = new Set([...entries.keys(), ...streamedImages.keys()]);
  if ([...archivePaths].some((path) => path !== 'manifest.json' && !listedPaths.has(path))) {
    throw new Error('The archive contains a file not listed in the manifest.');
  }
  if (archivePaths.size !== listedPaths.size + 1) {
    throw new Error('The archive contains duplicate or unlisted files.');
  }

  const data = validateData(
    parseJson(dataBytes, 'The bundle data'),
    scope,
    manifest.schema_version as number,
  );

  const expectedImages = new Set<string>();
  const assetIds = new Set<string>();
  for (const value of data.records.media_assets) {
    const asset = asRecord(value, 'A media asset');
    if (
      typeof asset.id !== 'string' ||
      assetIds.has(asset.id) ||
      asset.status !== 'ready' ||
      asset.content_type !== 'image/webp'
    ) {
      throw new Error('The bundle contains an invalid or duplicate media asset.');
    }
    assetIds.add(asset.id);
    const fullPath = `images/${asset.id}/full.webp`;
    const thumbnailPath = `images/${asset.id}/thumbnail.webp`;
    const sourceFullPath = `images/${asset.id}/source-full.webp`;
    const sourceThumbnailPath = `images/${asset.id}/source-thumbnail.webp`;
    if (
      asset.full_path !== fullPath ||
      asset.thumbnail_path !== thumbnailPath ||
      ![fullPath, sourceFullPath].includes(String(asset.source_full_path)) ||
      ![thumbnailPath, sourceThumbnailPath].includes(String(asset.source_thumbnail_path))
    ) {
      throw new Error('A media asset has invalid image paths.');
    }
    const assetPaths = new Set([
      fullPath,
      thumbnailPath,
      String(asset.source_full_path),
      String(asset.source_thumbnail_path),
    ]);
    for (const path of assetPaths) {
      expectedImages.add(path);
    }
    const fullImage = images.get(fullPath);
    const thumbnailImage = images.get(thumbnailPath);
    const sourceBytes = new Set([
      String(asset.source_full_path),
      String(asset.source_thumbnail_path),
    ]);
    const sourceByteSize = [...sourceBytes].reduce(
      (total, path) => total + (images.get(path)?.size_bytes ?? 0),
      0,
    );
    const assetByteSize = [...assetPaths].reduce(
      (total, path) => total + (images.get(path)?.size_bytes ?? 0),
      0,
    );
    if (
      !fullImage ||
      !thumbnailImage ||
      asset.byte_size !== assetByteSize ||
      asset.source_byte_size !== sourceByteSize
    ) {
      throw new Error('A media asset is missing a required image variant or has an invalid size.');
    }
  }
  if (
    images.size !== expectedImages.size ||
    [...images.keys()].some((path) => !expectedImages.has(path))
  ) {
    throw new Error('The bundle contains an image without a matching media asset.');
  }

  return {
    manifest: manifest as unknown as BundleManifest,
    data,
    images,
  };
}

export type ImportMatch = {
  incomingId: string;
  existingIds: string[];
  kind: 'recipe' | 'publication';
};

export function findImportMatches(
  incoming: PortableData,
  existing: { recipes: ExportRecord[]; publications: ExportRecord[] },
  publicationResolutions: ReadonlyMap<string, string> = new Map(),
): ImportMatch[] {
  const publicationMatches = new Map<string, string[]>();
  const matches: ImportMatch[] = [];
  for (const publication of incoming.records.publications) {
    const candidates = existing.publications
      .filter(
        (item) =>
          item.trashed_at == null &&
          item.publication_type === publication.publication_type &&
          normalizeImportName(String(item.name ?? '')) ===
            normalizeImportName(String(publication.name ?? '')),
      )
      .map((item) => String(item.id));
    publicationMatches.set(String(publication.id), candidates);
    if (candidates.length > 0) {
      matches.push({
        incomingId: String(publication.id),
        existingIds: candidates,
        kind: 'publication',
      });
    }
  }

  const destinationTinIds = existing.publications
    .filter((item) => item.publication_type === 'collection' && item.trashed_at == null)
    .map((item) => String(item.id));
  for (const recipe of incoming.records.recipes) {
    if (incoming.scope.type === 'recipe') {
      const candidates = existing.recipes
        .filter(
          (item) =>
            item.trashed_at == null &&
            normalizeImportName(String(item.name ?? '')) ===
              normalizeImportName(String(recipe.name ?? '')),
        )
        .map((item) => String(item.id));
      if (candidates.length > 0) {
        matches.push({ incomingId: String(recipe.id), existingIds: candidates, kind: 'recipe' });
      }
      continue;
    }
    const sourcePublicationId = String(recipe.publication_id ?? '');
    const sourceCandidates = publicationMatches.get(sourcePublicationId);
    const resolvedPublicationId = publicationResolutions.get(sourcePublicationId);
    const resolvedPublicationIds = resolvedPublicationId
      ? [resolvedPublicationId]
      : sourceCandidates?.length === 1
        ? sourceCandidates
        : sourcePublicationId
          ? []
          : destinationTinIds.length === 1
            ? destinationTinIds
            : [];
    const candidates = existing.recipes
      .filter((item) => {
        if (
          item.trashed_at != null ||
          normalizeImportName(String(item.name ?? '')) !==
            normalizeImportName(String(recipe.name ?? ''))
        ) {
          return false;
        }
        const itemPublicationId = String(item.publication_id ?? '');
        return resolvedPublicationIds.includes(itemPublicationId);
      })
      .map((item) => String(item.id));
    if (candidates.length > 0) {
      matches.push({ incomingId: String(recipe.id), existingIds: candidates, kind: 'recipe' });
    }
  }

  return matches;
}

export function isImportTableName(value: string): value is ExportTableName {
  return (exportTableNames as readonly string[]).includes(value);
}
