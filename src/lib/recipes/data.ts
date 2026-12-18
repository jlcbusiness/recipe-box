import type { createClient } from '../supabase/server';
import type { IngredientDensity } from './density-rules';
import type { MeasurementType } from './measurement-rules';
import type {
  NutrientValues,
  NutritionBasis,
  NutritionEquivalent,
  NutritionFieldOverrides,
  NutritionProfile,
} from './nutrition-rules';
import { STANDARD_NUTRIENT_KEYS } from './nutrition-rules';
import type { OpinionColorKey } from './opinion-colors';
import type { RecipeScore } from './recipe-rules';
import { isTagColorKey, type TagColorKey } from './tag-colors';
import { isTagSetType, type TagSetType, type TagType } from './tag-types';

export type RecipeState = 'want_to_try' | 'when_needed' | 'tried' | 'will_not_try';

export type PublicationType = 'book' | 'magazine' | 'site' | 'collection';

export type PublicationOption = {
  id: string;
  name: string;
  publication_type: PublicationType;
  author: string | null;
  edition: string | null;
  isbn: string | null;
  retailer_url: string | null;
  site_url: string | null;
};

export type PicklistCategory =
  | 'equipment'
  | 'verdict'
  | 'enthusiasm'
  | 'informal_unit'
  | 'unmeasured_phrase'
  | 'time_type'
  | 'preparation';

export type RecipePicklistValue = {
  id: string;
  account_id: string;
  category: PicklistCategory;
  value: string;
  display_value: string;
  sort_order: number;
  is_protected: boolean;
  opinion_color_key: OpinionColorKey | null;
};

export type IngredientOption = {
  id: string;
  name: string;
  density?: IngredientDensity | null;
  nutritionProfile?: NutritionProfile | null;
  nutritionEquivalent?: NutritionEquivalent | null;
};

export type TagOption = {
  id: string;
  name: string;
  color_key: TagColorKey;
  tag_type: TagType;
  sort_order: number;
};

export type TagSetColorMap = Record<TagSetType, TagColorKey>;

const tagNameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function sortTagOptions(tags: TagOption[]): TagOption[] {
  return [...tags].sort(
    (left, right) =>
      tagNameCollator.compare(left.name, right.name) || left.id.localeCompare(right.id),
  );
}

export type RecipeIngredient = {
  id: string;
  ingredient_id: string | null;
  linked_recipe_id?: string | null;
  linked_recipe_name?: string | null;
  linked_recipe_is_active?: boolean;
  ingredient_set_id: string;
  ingredient_name: string;
  position: number;
  is_main: boolean;
  detail: string;
  alternate_note: string;
  preparation: string;
  portion_one_ratio: number | null;
  size_value: number | null;
  size_unit: 'in' | 'cm' | null;
  nutrition_serving_size_override?: NutritionBasis | null;
  nutrition_overrides?: NutritionFieldOverrides;
  nutrition_profile?: NutritionProfile | null;
  nutrition_equivalent?: NutritionEquivalent | null;
  density?: IngredientDensity | null;
  measurements: RecipeMeasurement[];
};

export type RecipeIngredientSet = {
  id: string;
  label: string;
  position: number;
};

export type RecipeMeasurement = {
  id: string;
  position: number;
  measurement_type: MeasurementType;
  amount_min: number | null;
  amount_max: number | null;
  unit_code: string | null;
  picklist_value_id: string | null;
  amount_is_a?: boolean;
  picklist_value: string | null;
  density_derived?: boolean;
};

export type RecipeInstructionStep = {
  id: string;
  position: number;
  content_markdown: string;
  plain_text: string;
};

export type RecipePairing = {
  id: string;
  display_text: string;
  linked_recipe_id: string | null;
  linked_recipe_is_active: boolean;
  position: number;
};

export type IncomingRecipePairing = {
  source_recipe_id: string;
  source_recipe_name: string;
  source_recipe_is_active: boolean;
};

export type RecipeUsedIn = {
  recipe_id: string;
  recipe_name: string;
  is_active: boolean;
};

export type RecipeReference = {
  id: string;
  reference_type: 'recipe' | 'publication' | 'external_url' | 'printed_citation';
  display_text: string;
  linked_recipe_id: string | null;
  linked_recipe_is_active: boolean;
  publication_id: string | null;
  url: string | null;
  position: number;
  is_protected_source: boolean;
  source_public_id: string | null;
};

type RecipeMeasurementRecord = Omit<RecipeMeasurement, 'picklist_value'> & {
  recipe_ingredient_id: string;
};

export type RecipeRecord = {
  id: string;
  public_id: string;
  is_private: boolean;
  name: string;
  author_override: string | null;
  publication_id: string;
  publication_page: string | null;
  recipe_url: string | null;
  publication: PublicationOption | null;
  state: RecipeState;
  verdict_id: string | null;
  enthusiasm_id: string | null;
  score: RecipeScore | null;
  is_starred: boolean;
  is_hearted: boolean;
  made_count: number;
  last_made_at: string | null;
  occasion_details: string | null;
  reason: string | null;
  serves: number | null;
  makes_quantity: number | null;
  makes_thing: string | null;
  time_entries: RecipeTimeEntry[];
  total_time_minutes: number;
  prep_ahead_markdown: string;
  notes_markdown: string;
  nutrition_overrides: NutrientValues;
  version: number;
  created_at: string;
  updated_at: string;
  equipment_ids: string[];
  tags: TagOption[];
  ingredient_sets: RecipeIngredientSet[];
  ingredients: RecipeIngredient[];
  steps: RecipeInstructionStep[];
  pairings: RecipePairing[];
  incoming_pairings: IncomingRecipePairing[];
  used_in: RecipeUsedIn[];
  references: RecipeReference[];
};

export type RecipeTimeEntry = {
  id: string;
  time_type_id: string;
  time_type: string;
  minutes: number;
  position: number;
};

export type TrashedRecipeRecord = {
  id: string;
  name: string;
  version: number;
  trashed_at: string;
};

export type TrashedPublicationRecord = {
  id: string;
  name: string;
  publication_type: PublicationType;
  version: number;
  trashed_at: string;
};

export type RecipeSupabaseClient = Awaited<ReturnType<typeof createClient>>;

type IngredientNutritionSettings = {
  profile: NutritionProfile | null;
  equivalent: NutritionEquivalent | null;
  density: IngredientDensity | null;
};

async function getIngredientNutritionSettings(
  supabase: RecipeSupabaseClient,
  ingredientIds?: string[],
): Promise<Map<string, IngredientNutritionSettings>> {
  if (ingredientIds?.length === 0) return new Map();
  let profilesQuery = supabase
    .from('ingredient_nutrition_profiles')
    .select(
      'ingredient_id, serving_size_amount, serving_size_dimension, serving_size_unit_code, nutrients',
    );
  let equivalentsQuery = supabase
    .from('ingredient_measure_equivalents')
    .select(
      'ingredient_id, measurement_type, picklist_value_id, picklist_value, volume_amount, volume_unit_code, weight_amount, weight_unit_code',
    );
  let densitiesQuery = supabase
    .from('ingredient_densities')
    .select('ingredient_id, volume_amount, volume_unit_code, weight_amount, weight_unit_code');
  if (ingredientIds) {
    profilesQuery = profilesQuery.in('ingredient_id', ingredientIds);
    equivalentsQuery = equivalentsQuery.in('ingredient_id', ingredientIds);
    densitiesQuery = densitiesQuery.in('ingredient_id', ingredientIds);
  }
  const [profilesResult, equivalentsResult, densitiesResult] = await Promise.all([
    profilesQuery,
    equivalentsQuery,
    densitiesQuery,
  ]);
  if (profilesResult.error || equivalentsResult.error || densitiesResult.error) {
    throw new Error('Unable to load ingredient nutrition settings.');
  }

  const settings = new Map<string, IngredientNutritionSettings>();
  for (const id of ingredientIds ?? []) {
    settings.set(id, { profile: null, equivalent: null, density: null });
  }
  for (const profile of profilesResult.data ?? []) {
    settings.set(profile.ingredient_id, {
      ...(settings.get(profile.ingredient_id) ?? {
        profile: null,
        equivalent: null,
        density: null,
      }),
      profile: {
        servingSize: {
          amount: Number(profile.serving_size_amount),
          dimension: profile.serving_size_dimension as NutritionBasis['dimension'],
          unitCode: profile.serving_size_unit_code,
        },
        nutrients: profile.nutrients as NutritionProfile['nutrients'],
      },
    });
  }
  for (const equivalent of equivalentsResult.data ?? []) {
    settings.set(equivalent.ingredient_id, {
      ...(settings.get(equivalent.ingredient_id) ?? {
        profile: null,
        equivalent: null,
        density: null,
      }),
      equivalent: {
        measurementType: equivalent.measurement_type as NutritionEquivalent['measurementType'],
        picklistValueId: equivalent.picklist_value_id,
        picklistValue: equivalent.picklist_value,
        volume:
          equivalent.volume_amount === null
            ? null
            : {
                amount: Number(equivalent.volume_amount),
                unitCode: equivalent.volume_unit_code,
              },
        weight:
          equivalent.weight_amount === null
            ? null
            : {
                amount: Number(equivalent.weight_amount),
                unitCode: equivalent.weight_unit_code,
              },
      },
    });
  }
  for (const density of densitiesResult.data ?? []) {
    settings.set(density.ingredient_id, {
      ...(settings.get(density.ingredient_id) ?? {
        profile: null,
        equivalent: null,
        density: null,
      }),
      density: {
        volumeAmount: Number(density.volume_amount),
        volumeUnitCode: density.volume_unit_code,
        weightAmount: Number(density.weight_amount),
        weightUnitCode: density.weight_unit_code,
      },
    });
  }
  return settings;
}

export async function getPublications(
  supabase: RecipeSupabaseClient,
): Promise<PublicationOption[]> {
  const { data, error } = await supabase
    .from('publications')
    .select('id, name, publication_type, author, edition, isbn, retailer_url, site_url')
    .is('trashed_at', null)
    .order('name');

  if (error) {
    throw new Error('Unable to load publications.');
  }

  return ((data ?? []) as PublicationOption[]).sort(
    (left, right) =>
      Number(right.publication_type === 'collection') -
        Number(left.publication_type === 'collection') || left.name.localeCompare(right.name),
  );
}

export async function getRecipePicklists(
  supabase: RecipeSupabaseClient,
): Promise<RecipePicklistValue[]> {
  const { data, error } = await supabase
    .from('recipe_picklist_values')
    .select(
      'id, account_id, category, value, display_value, sort_order, is_protected, opinion_color_key',
    )
    .order('category')
    .order('sort_order');

  if (error) {
    throw new Error('Unable to load recipe options.');
  }

  return data as RecipePicklistValue[];
}

export async function getIngredients(supabase: RecipeSupabaseClient): Promise<IngredientOption[]> {
  const [ingredientsResult, nutritionSettings] = await Promise.all([
    supabase.from('ingredients').select('id, name').order('name'),
    getIngredientNutritionSettings(supabase),
  ]);

  if (ingredientsResult.error) {
    throw new Error('Unable to load ingredients.');
  }

  return (ingredientsResult.data ?? []).map((ingredient) => {
    const settings = nutritionSettings.get(ingredient.id);
    return {
      ...ingredient,
      density: settings?.density ?? null,
      nutritionProfile: settings?.profile ?? null,
      nutritionEquivalent: settings?.equivalent ?? null,
    };
  });
}

export async function getTags(supabase: RecipeSupabaseClient): Promise<TagOption[]> {
  const { data, error } = await supabase
    .from('tags')
    .select('id, name, color_key, tag_type, sort_order');

  if (error) {
    throw new Error('Unable to load tags.');
  }

  return sortTagOptions((data ?? []) as TagOption[]);
}

export async function getTagSetColors(supabase: RecipeSupabaseClient): Promise<TagSetColorMap> {
  const { data, error } = await supabase.from('tag_set_preferences').select('tag_type, color_key');

  if (error) {
    throw new Error('Unable to load tag set colors.');
  }

  const colors: Partial<TagSetColorMap> = {};
  for (const preference of data ?? []) {
    if (isTagSetType(preference.tag_type) && isTagColorKey(preference.color_key)) {
      colors[preference.tag_type] = preference.color_key;
    }
  }
  const foodType = colors.food_type;
  const mealType = colors.meal_type;
  const cuisine = colors.cuisine;
  if (!foodType || !mealType || !cuisine) {
    throw new Error('Unable to load tag set colors.');
  }

  return { food_type: foodType, meal_type: mealType, cuisine };
}

export async function getRecipeLinkOptions(
  supabase: RecipeSupabaseClient,
  excludeRecipeId?: string,
): Promise<IngredientOption[]> {
  let query = supabase.from('recipes').select('id, name').is('trashed_at', null).order('name');
  if (excludeRecipeId) {
    query = query.neq('id', excludeRecipeId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error('Unable to load recipe suggestions.');
  }
  return data ?? [];
}

export async function getRecipe(
  supabase: RecipeSupabaseClient,
  recipeId: string,
): Promise<RecipeRecord | null> {
  const { data, error } = await supabase
    .from('recipes')
    .select(
      'id, public_id, is_private, name, author_override, publication_id, publication_page, recipe_url, state, verdict_id, enthusiasm_id, score, is_starred, is_hearted, made_count, last_made_at, occasion_details, reason, serves, makes_quantity, makes_thing, total_time_minutes, prep_ahead_markdown, notes_markdown, nutrition_overrides, version, created_at, updated_at',
    )
    .eq('id', recipeId)
    .is('trashed_at', null)
    .maybeSingle();

  if (error) {
    throw new Error('Unable to load this recipe.');
  }
  if (!data) {
    return null;
  }

  let publication: PublicationOption | null = null;
  if (data.publication_id) {
    const { data: publicationData, error: publicationError } = await supabase
      .from('publications')
      .select('id, name, publication_type, author, edition, isbn, retailer_url, site_url')
      .eq('id', data.publication_id)
      .maybeSingle();
    if (publicationError) {
      throw new Error('Unable to load this recipe.');
    }
    publication = (publicationData as PublicationOption | null) ?? null;
  }

  const { data: assignments, error: assignmentError } = await supabase
    .from('recipe_picklist_assignments')
    .select('category, picklist_value_id')
    .eq('recipe_id', recipeId);

  const { data: tagAssignments, error: tagAssignmentError } = await supabase
    .from('recipe_tags')
    .select('tag_id')
    .eq('recipe_id', recipeId);

  if (assignmentError || tagAssignmentError) {
    throw new Error('Unable to load this recipe.');
  }

  const assignedTagIds = (tagAssignments ?? []).map((assignment) => assignment.tag_id);
  const { data: assignedTags, error: assignedTagsError } = assignedTagIds.length
    ? await supabase
        .from('tags')
        .select('id, name, color_key, tag_type, sort_order')
        .in('id', assignedTagIds)
    : { data: [], error: null };
  if (assignedTagsError) {
    throw new Error('Unable to load this recipe.');
  }

  const { data: recipeSteps, error: recipeStepsError } = await supabase
    .from('recipe_steps')
    .select('id, position, content_markdown, plain_text')
    .eq('recipe_id', recipeId)
    .order('position');

  if (recipeStepsError) {
    throw new Error('Unable to load this recipe.');
  }

  const { data: ingredientSets, error: ingredientSetsError } = await supabase
    .from('recipe_ingredient_sets')
    .select('id, label, position')
    .eq('recipe_id', recipeId)
    .order('position');

  if (ingredientSetsError) {
    throw new Error('Unable to load this recipe.');
  }

  const { data: recipeIngredients, error: recipeIngredientsError } = await supabase
    .from('recipe_ingredients')
    .select(
      'id, ingredient_id, linked_recipe_id, linked_recipe_name, ingredient_set_id, position, is_main, detail, alternate_note, preparation, portion_one_ratio, size_value, size_unit, nutrition_serving_size_override, nutrition_overrides',
    )
    .eq('recipe_id', recipeId)
    .order('position');

  if (recipeIngredientsError) {
    throw new Error('Unable to load this recipe.');
  }

  const [pairingsResult, incomingResult, referencesResult, timeEntriesResult, usedInResult] =
    await Promise.all([
      supabase
        .from('recipe_pairings')
        .select('id, display_text, linked_recipe_id, position')
        .eq('source_recipe_id', recipeId)
        .order('position'),
      supabase.from('recipe_pairings').select('source_recipe_id').eq('linked_recipe_id', recipeId),
      supabase
        .from('recipe_references')
        .select(
          'id, reference_type, display_text, linked_recipe_id, publication_id, url, position, is_protected_source, source_public_id',
        )
        .eq('recipe_id', recipeId)
        .order('position'),
      supabase
        .from('recipe_time_entries')
        .select('id, time_type_id, minutes, position')
        .eq('recipe_id', recipeId)
        .order('position'),
      supabase.rpc('get_recipe_used_in', { p_recipe_id: recipeId }),
    ]);
  if (
    pairingsResult.error ||
    incomingResult.error ||
    referencesResult.error ||
    timeEntriesResult.error ||
    usedInResult.error
  ) {
    throw new Error('Unable to load this recipe.');
  }
  const timeTypeIds = [
    ...new Set((timeEntriesResult.data ?? []).map((entry) => entry.time_type_id)),
  ];
  const { data: timeTypeValues, error: timeTypeError } = timeTypeIds.length
    ? await supabase
        .from('recipe_picklist_values')
        .select('id, display_value, opinion_color_key')
        .in('id', timeTypeIds)
    : { data: [], error: null };
  if (timeTypeError) {
    throw new Error('Unable to load this recipe.');
  }
  const timeTypeById = new Map(
    (timeTypeValues ?? []).map((option) => [option.id, option.display_value]),
  );
  const timeEntries = (timeEntriesResult.data ?? []).map((entry) => {
    const timeType = timeTypeById.get(entry.time_type_id);
    if (!timeType) {
      throw new Error('Unable to load this recipe.');
    }
    return { ...entry, time_type: timeType };
  });

  const pairings = pairingsResult.data ?? [];
  const incoming = incomingResult.data ?? [];
  const recipeTargetIds = [
    ...new Set([
      ...pairings.map((pairing) => pairing.linked_recipe_id).filter((id): id is string => !!id),
      ...(referencesResult.data ?? [])
        .map((reference) => reference.linked_recipe_id)
        .filter((id): id is string => !!id),
      ...incoming.map((pairing) => pairing.source_recipe_id),
    ]),
  ];
  const linkedRecipeIds = [
    ...new Set(
      (recipeIngredients ?? [])
        .map((row) => row.linked_recipe_id)
        .filter((id): id is string => id !== null),
    ),
  ];
  const [resolvedRecipeTargets, linkedRecipeTargetsResult] = await Promise.all([
    recipeTargetIds.length
      ? supabase.from('recipes').select('id, name, trashed_at').in('id', recipeTargetIds)
      : Promise.resolve({ data: [], error: null }),
    linkedRecipeIds.length
      ? supabase.rpc('get_recipe_link_target_states', { p_recipe_ids: linkedRecipeIds })
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (resolvedRecipeTargets.error || linkedRecipeTargetsResult.error) {
    throw new Error('Unable to load this recipe.');
  }
  const recipeTargets = new Map(
    (resolvedRecipeTargets.data ?? []).map((target) => [target.id, target]),
  );
  const linkedRecipeTargetStates = new Map(
    (
      (linkedRecipeTargetsResult.data ?? []) as {
        recipe_id: string;
        is_active: boolean;
      }[]
    ).map(({ recipe_id, is_active }) => [recipe_id, is_active]),
  );

  const ingredientIds = [
    ...new Set(
      (recipeIngredients ?? [])
        .map((row) => row.ingredient_id)
        .filter((id): id is string => id !== null),
    ),
  ];
  const recipeIngredientIds = (recipeIngredients ?? []).map((row) => row.id);
  let ingredientNames = new Map<string, string>();
  let nutritionSettings = new Map<string, IngredientNutritionSettings>();
  if (ingredientIds.length > 0) {
    const [canonicalResult, nutritionResult] = await Promise.all([
      supabase.from('ingredients').select('id, name').in('id', ingredientIds),
      getIngredientNutritionSettings(supabase, ingredientIds),
    ]);

    if (canonicalResult.error) {
      throw new Error('Unable to load this recipe.');
    }

    ingredientNames = new Map(
      (canonicalResult.data ?? []).map((ingredient) => [ingredient.id, ingredient.name]),
    );
    nutritionSettings = nutritionResult;
  }

  let recipeMeasurements: RecipeMeasurementRecord[] = [];
  if (recipeIngredientIds.length > 0) {
    const { data: measurementData, error: measurementError } = await supabase
      .from('recipe_ingredient_measurements')
      .select(
        'id, recipe_ingredient_id, position, measurement_type, amount_min, amount_max, unit_code, picklist_value_id, amount_is_a',
      )
      .in('recipe_ingredient_id', recipeIngredientIds)
      .order('recipe_ingredient_id')
      .order('position');

    if (measurementError) {
      throw new Error('Unable to load this recipe.');
    }
    recipeMeasurements = measurementData ?? [];
  }

  const measurementPicklistIds = [
    ...new Set(
      recipeMeasurements
        .map((measurement) => measurement.picklist_value_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  let measurementPicklistValues = new Map<string, string>();
  if (measurementPicklistIds.length > 0) {
    const { data: picklistData, error: picklistError } = await supabase
      .from('recipe_picklist_values')
      .select('id, display_value')
      .in('id', measurementPicklistIds);

    if (picklistError) {
      throw new Error('Unable to load this recipe.');
    }
    measurementPicklistValues = new Map(
      (picklistData ?? []).map((option) => [option.id, option.display_value]),
    );
  }

  const measurementsByIngredient = new Map<string, RecipeMeasurement[]>();
  for (const measurement of recipeMeasurements) {
    const rows = measurementsByIngredient.get(measurement.recipe_ingredient_id) ?? [];
    rows.push({
      ...measurement,
      picklist_value: measurement.picklist_value_id
        ? (measurementPicklistValues.get(measurement.picklist_value_id) ?? null)
        : null,
    });
    measurementsByIngredient.set(measurement.recipe_ingredient_id, rows);
  }

  const idsFor = (category: string) =>
    assignments
      .filter((assignment) => assignment.category === category)
      .map((assignment) => assignment.picklist_value_id);

  return {
    ...data,
    nutrition_overrides: (data.nutrition_overrides ?? {}) as NutrientValues,
    publication,
    equipment_ids: idsFor('equipment'),
    time_entries: timeEntries,
    tags: sortTagOptions((assignedTags ?? []) as TagOption[]),
    ingredient_sets: ingredientSets ?? [],
    ingredients: (recipeIngredients ?? []).map((row) => ({
      ...row,
      ingredient_name:
        (row.ingredient_id ? ingredientNames.get(row.ingredient_id) : undefined) ??
        row.linked_recipe_name ??
        '',
      linked_recipe_is_active: row.linked_recipe_id
        ? (linkedRecipeTargetStates.get(row.linked_recipe_id) ?? false)
        : false,
      nutrition_serving_size_override: row.nutrition_serving_size_override as NutritionBasis | null,
      nutrition_overrides: (row.nutrition_overrides ?? {}) as NutritionFieldOverrides,
      nutrition_profile: row.ingredient_id
        ? (nutritionSettings.get(row.ingredient_id)?.profile ?? null)
        : null,
      nutrition_equivalent: row.ingredient_id
        ? (nutritionSettings.get(row.ingredient_id)?.equivalent ?? null)
        : null,
      density: row.ingredient_id
        ? (nutritionSettings.get(row.ingredient_id)?.density ?? null)
        : null,
      measurements: measurementsByIngredient.get(row.id) ?? [],
    })),
    steps: (recipeSteps ?? []) as RecipeInstructionStep[],
    pairings: pairings.map((pairing) => ({
      ...pairing,
      linked_recipe_is_active: pairing.linked_recipe_id
        ? recipeTargets.get(pairing.linked_recipe_id)?.trashed_at === null
        : false,
    })),
    incoming_pairings: incoming.map((pairing) => ({
      source_recipe_id: pairing.source_recipe_id,
      source_recipe_name: recipeTargets.get(pairing.source_recipe_id)?.name ?? '',
      source_recipe_is_active: recipeTargets.get(pairing.source_recipe_id)?.trashed_at === null,
    })),
    used_in: (usedInResult.data ?? []) as RecipeUsedIn[],
    references: (referencesResult.data ?? []).map((recipeReference) => ({
      ...recipeReference,
      reference_type: recipeReference.reference_type as RecipeReference['reference_type'],
      is_protected_source: recipeReference.is_protected_source === true,
      source_public_id: recipeReference.source_public_id ?? null,
      linked_recipe_is_active: recipeReference.linked_recipe_id
        ? recipeTargets.get(recipeReference.linked_recipe_id)?.trashed_at === null
        : false,
    })),
  } as RecipeRecord;
}

export async function getRecipeTagChipsByRecipe(
  supabase: RecipeSupabaseClient,
  recipeIds: string[],
): Promise<Map<string, TagOption[]>> {
  if (recipeIds.length === 0) return new Map();

  const { data: assignments, error: assignmentError } = await supabase
    .from('recipe_tags')
    .select('recipe_id, tag_id')
    .in('recipe_id', recipeIds);

  if (assignmentError) {
    throw new Error('Unable to load recipe tags.');
  }

  const tagIds = [...new Set((assignments ?? []).map(({ tag_id }) => tag_id))];
  if (tagIds.length === 0) return new Map();

  const { data: tagRows, error: tagsError } = await supabase
    .from('tags')
    .select('id, name, color_key, tag_type, sort_order')
    .in('id', tagIds);

  if (tagsError) {
    throw new Error('Unable to load recipe tags.');
  }

  const tagById = new Map((tagRows ?? []).map((tag) => [tag.id, tag as TagOption]));
  const tagsByRecipe = new Map<string, TagOption[]>();
  for (const assignment of assignments ?? []) {
    const tag = tagById.get(assignment.tag_id);
    if (!tag) continue;

    const tags = tagsByRecipe.get(assignment.recipe_id) ?? [];
    tags.push(tag);
    tagsByRecipe.set(assignment.recipe_id, tags);
  }

  return new Map([...tagsByRecipe].map(([recipeId, tags]) => [recipeId, sortTagOptions(tags)]));
}

export async function getRecipeExplorerColumnValues(
  supabase: RecipeSupabaseClient,
  recipeIds: string[],
  includeNutrition = false,
): Promise<Map<string, Record<string, string | null>>> {
  if (recipeIds.length === 0) return new Map();

  const [
    recipesResult,
    ingredientsResult,
    assignmentsResult,
    pairingsResult,
    citationsResult,
    nutritionResult,
    recipeTagsByRecipe,
  ] = await Promise.all([
    supabase
      .from('recipes')
      .select(
        'id, publication_id, publication_page, recipe_url, state, is_private, verdict_id, enthusiasm_id, score, is_starred, is_hearted, made_count, last_made_at, occasion_details, reason, serves, makes_quantity, makes_thing, total_time_minutes, created_at, updated_at',
      )
      .in('id', recipeIds),
    supabase
      .from('recipe_ingredients')
      .select('recipe_id, ingredient_id, linked_recipe_name, position, is_main')
      .in('recipe_id', recipeIds)
      .eq('is_main', true)
      .order('position'),
    supabase
      .from('recipe_picklist_assignments')
      .select('recipe_id, category, picklist_value_id')
      .in('recipe_id', recipeIds),
    supabase
      .from('recipe_pairings')
      .select('source_recipe_id, display_text, position')
      .in('source_recipe_id', recipeIds)
      .order('position'),
    supabase
      .from('recipe_references')
      .select('recipe_id, display_text, position')
      .in('recipe_id', recipeIds)
      .eq('reference_type', 'printed_citation')
      .order('position'),
    includeNutrition
      ? supabase.rpc('recipe_explorer_nutrition', { p_recipe_ids: recipeIds })
      : Promise.resolve({ data: [], error: null }),
    getRecipeTagChipsByRecipe(supabase, recipeIds),
  ]);

  if (
    recipesResult.error ||
    ingredientsResult.error ||
    assignmentsResult.error ||
    pairingsResult.error ||
    citationsResult.error ||
    nutritionResult.error
  ) {
    throw new Error('Unable to load recipe list details.');
  }

  const nutritionValuesByRecipe = new Map(
    (
      (nutritionResult.data ?? []) as {
        recipe_id: string;
        nutrition_values: Partial<Record<(typeof STANDARD_NUTRIENT_KEYS)[number], number>>;
      }[]
    ).map(({ recipe_id, nutrition_values }) => [recipe_id, nutrition_values]),
  );
  const mainIngredients = ingredientsResult.data ?? [];
  const ingredientIds = [
    ...new Set(
      mainIngredients
        .map(({ ingredient_id }) => ingredient_id)
        .filter((id): id is string => id !== null),
    ),
  ];
  const publicationIds = [
    ...new Set(
      recipesResult.data
        ?.map(({ publication_id }) => publication_id)
        .filter((id): id is string => id !== null) ?? [],
    ),
  ];
  const [ingredientNamesResult, publicationNamesResult] = await Promise.all([
    ingredientIds.length
      ? supabase.from('ingredients').select('id, name').in('id', ingredientIds)
      : Promise.resolve({ data: [], error: null }),
    publicationIds.length
      ? supabase.from('publications').select('id, name').in('id', publicationIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (ingredientNamesResult.error || publicationNamesResult.error) {
    throw new Error('Unable to load recipe list details.');
  }

  const ingredientNameById = new Map(
    (ingredientNamesResult.data ?? []).map(({ id, name }) => [id, name]),
  );
  const publicationNameById = new Map(
    (publicationNamesResult.data ?? []).map(({ id, name }) => [id, name]),
  );
  const recipes = recipesResult.data ?? [];
  const picklistIds = [
    ...new Set([
      ...(assignmentsResult.data ?? []).map(({ picklist_value_id }) => picklist_value_id),
      ...recipes
        .flatMap(({ verdict_id, enthusiasm_id }) => [verdict_id, enthusiasm_id])
        .filter((id): id is string => id !== null),
    ]),
  ];
  const picklistsResult = picklistIds.length
    ? await supabase
        .from('recipe_picklist_values')
        .select('id, display_value, opinion_color_key')
        .in('id', picklistIds)
    : { data: [], error: null };
  if (picklistsResult.error) {
    throw new Error('Unable to load recipe list details.');
  }
  const picklistById = new Map(
    (picklistsResult.data ?? []).map(({ id, display_value, opinion_color_key }) => [
      id,
      { display_value, opinion_color_key },
    ]),
  );
  const assignmentsByRecipe = new Map<string, Map<string, string[]>>();
  for (const assignment of assignmentsResult.data ?? []) {
    const categories = assignmentsByRecipe.get(assignment.recipe_id) ?? new Map();
    const values = categories.get(assignment.category) ?? [];
    const label = picklistById.get(assignment.picklist_value_id)?.display_value;
    if (label) values.push(label);
    categories.set(assignment.category, values);
    assignmentsByRecipe.set(assignment.recipe_id, categories);
  }

  const ingredientsByRecipe = new Map<string, string[]>();
  for (const ingredient of mainIngredients) {
    const values = ingredientsByRecipe.get(ingredient.recipe_id) ?? [];
    const name =
      (ingredient.ingredient_id ? ingredientNameById.get(ingredient.ingredient_id) : undefined) ??
      ingredient.linked_recipe_name;
    if (name) values.push(name);
    ingredientsByRecipe.set(ingredient.recipe_id, values);
  }
  const pairingsByRecipe = new Map<string, string[]>();
  for (const pairing of pairingsResult.data ?? []) {
    const values = pairingsByRecipe.get(pairing.source_recipe_id) ?? [];
    values.push(pairing.display_text);
    pairingsByRecipe.set(pairing.source_recipe_id, values);
  }
  const citationsByRecipe = new Map<string, string[]>();
  for (const citation of citationsResult.data ?? []) {
    const values = citationsByRecipe.get(citation.recipe_id) ?? [];
    values.push(citation.display_text);
    citationsByRecipe.set(citation.recipe_id, values);
  }

  const optionalValue = (value: number | null) => (value === null ? null : String(value));
  const sortedDisplayValues = (values: string[] | undefined) =>
    [...(values ?? [])].sort((left, right) => left.localeCompare(right)).join(', ') || null;
  return new Map(
    recipes.map((recipe) => {
      const assignments = assignmentsByRecipe.get(recipe.id);
      const enthusiasmOption = recipe.enthusiasm_id
        ? (picklistById.get(recipe.enthusiasm_id) ?? null)
        : null;
      const verdictOption = recipe.verdict_id
        ? (picklistById.get(recipe.verdict_id) ?? null)
        : null;
      const enthusiasm = enthusiasmOption?.display_value ?? null;
      const verdict = verdictOption?.display_value ?? null;
      const opinionColorKey =
        recipe.state === 'want_to_try'
          ? enthusiasmOption?.opinion_color_key
          : recipe.state === 'tried'
            ? verdictOption?.opinion_color_key
            : null;
      const opinion =
        recipe.state === 'want_to_try'
          ? enthusiasm
          : recipe.state === 'tried'
            ? verdict
            : recipe.state === 'will_not_try'
              ? recipe.reason
              : null;
      const values: Record<string, string | null> = {
        publication: recipe.publication_id
          ? (publicationNameById.get(recipe.publication_id) ?? null)
          : null,
        publication_page: recipe.publication_page,
        recipe_url: recipe.recipe_url,
        citation: citationsByRecipe.get(recipe.id)?.join(', ') ?? null,
        state: recipeStateLabels[recipe.state as RecipeState],
        visibility: recipe.is_private ? 'Private' : 'Linkable',
        enthusiasm,
        verdict,
        reason: recipe.reason,
        occasion_details: recipe.occasion_details,
        serves: optionalValue(recipe.serves),
        makes:
          recipe.makes_quantity !== null && recipe.makes_thing !== null
            ? `${recipe.makes_quantity} ${recipe.makes_thing}`
            : null,
        equipment: sortedDisplayValues(assignments?.get('equipment')),
        tags: sortedDisplayValues(recipeTagsByRecipe.get(recipe.id)?.map(({ name }) => name)),
        main_ingredients: ingredientsByRecipe.get(recipe.id)?.join(', ') ?? null,
        total_time_minutes: optionalValue(recipe.total_time_minutes),
        score: optionalValue(recipe.score),
        starred: recipe.is_starred ? 'true' : null,
        hearted: recipe.is_hearted ? 'true' : null,
        made_count:
          recipe.state === 'will_not_try'
            ? null
            : recipe.state === 'want_to_try' || recipe.state === 'when_needed'
              ? '0'
              : optionalValue(recipe.made_count),
        last_made_at:
          recipe.state === 'will_not_try' ||
          recipe.state === 'want_to_try' ||
          recipe.state === 'when_needed'
            ? null
            : recipe.last_made_at,
        created_at: recipe.created_at,
        updated_at: recipe.updated_at,
        pairs_with: pairingsByRecipe.get(recipe.id)?.join(', ') ?? null,
        opinion,
        opinion_color_key: opinionColorKey ?? null,
      };
      const nutritionValues = nutritionValuesByRecipe.get(recipe.id);
      for (const key of STANDARD_NUTRIENT_KEYS) {
        const value = nutritionValues?.[key];
        values[key] = typeof value === 'number' ? String(value) : null;
      }
      return [recipe.id, values];
    }),
  );
}

export async function getRecipeExplorerEnthusiasmValues(
  supabase: RecipeSupabaseClient,
  recipeIds: string[],
): Promise<Map<string, { display_value: string; opinion_color_key: OpinionColorKey | null }>> {
  if (recipeIds.length === 0) return new Map();

  const { data: recipes, error: recipesError } = await supabase
    .from('recipes')
    .select('id, enthusiasm_id')
    .in('id', recipeIds)
    .eq('state', 'want_to_try');

  if (recipesError) {
    throw new Error('Unable to load recipe Enthusiasm values.');
  }

  const enthusiasmIds = [
    ...new Set(
      (recipes ?? []).flatMap(({ enthusiasm_id }) => (enthusiasm_id ? [enthusiasm_id] : [])),
    ),
  ];
  if (enthusiasmIds.length === 0) return new Map();

  const { data: picklists, error: picklistsError } = await supabase
    .from('recipe_picklist_values')
    .select('id, display_value, opinion_color_key')
    .in('id', enthusiasmIds);

  if (picklistsError) {
    throw new Error('Unable to load recipe Enthusiasm values.');
  }

  const valueById = new Map(
    (picklists ?? []).map(({ id, display_value, opinion_color_key }) => [
      id,
      { display_value, opinion_color_key },
    ]),
  );
  return new Map(
    (recipes ?? []).flatMap(({ id, enthusiasm_id }) => {
      const value = enthusiasm_id ? valueById.get(enthusiasm_id) : undefined;
      return value ? [[id, value] as const] : [];
    }),
  );
}

export async function getRecipeExplorerGridOpinionValues(
  supabase: RecipeSupabaseClient,
  recipeIds: string[],
): Promise<
  Map<
    string,
    {
      category: 'enthusiasm' | 'verdict';
      display_value: string;
      opinion_color_key: OpinionColorKey | null;
    }
  >
> {
  if (recipeIds.length === 0) return new Map();

  const { data: recipes, error: recipesError } = await supabase
    .from('recipes')
    .select('id, state, enthusiasm_id, verdict_id')
    .in('id', recipeIds)
    .in('state', ['want_to_try', 'tried']);

  if (recipesError) {
    throw new Error('Unable to load recipe Grid opinions.');
  }

  const activeOpinions: {
    recipeId: string;
    category: 'enthusiasm' | 'verdict';
    valueId: string;
  }[] = [];
  for (const recipe of recipes ?? []) {
    if (recipe.state === 'want_to_try' && recipe.enthusiasm_id) {
      activeOpinions.push({
        recipeId: recipe.id,
        category: 'enthusiasm',
        valueId: recipe.enthusiasm_id,
      });
    } else if (recipe.state === 'tried' && recipe.verdict_id) {
      activeOpinions.push({
        recipeId: recipe.id,
        category: 'verdict',
        valueId: recipe.verdict_id,
      });
    }
  }
  const valueIds = [...new Set(activeOpinions.map(({ valueId }) => valueId))];
  if (valueIds.length === 0) return new Map();

  const { data: picklists, error: picklistsError } = await supabase
    .from('recipe_picklist_values')
    .select('id, display_value, opinion_color_key')
    .in('id', valueIds);

  if (picklistsError) {
    throw new Error('Unable to load recipe Grid opinion values.');
  }

  const valueById = new Map(
    (picklists ?? []).map(({ id, display_value, opinion_color_key }) => [
      id,
      { display_value, opinion_color_key },
    ]),
  );
  return new Map(
    activeOpinions.flatMap(({ recipeId, category, valueId }) => {
      const value = valueById.get(valueId);
      return value ? [[recipeId, { category, ...value }] as const] : [];
    }),
  );
}

export type RecipeMarkerState = {
  score: RecipeScore | null;
  is_starred: boolean;
  is_hearted: boolean;
};

export async function getRecipeMarkerStates(
  supabase: RecipeSupabaseClient,
  recipeIds: string[],
): Promise<Map<string, RecipeMarkerState>> {
  if (recipeIds.length === 0) return new Map();

  const { data, error } = await supabase
    .from('recipes')
    .select('id, score, is_starred, is_hearted')
    .in('id', recipeIds);

  if (error) {
    throw new Error('Unable to load recipe markers.');
  }

  return new Map(
    (data ?? []).map((recipe) => [
      recipe.id,
      {
        score: recipe.score as RecipeScore | null,
        is_starred: recipe.is_starred,
        is_hearted: recipe.is_hearted,
      },
    ]),
  );
}

export async function getTrashedRecipes(
  supabase: RecipeSupabaseClient,
): Promise<TrashedRecipeRecord[]> {
  const { data, error } = await supabase.rpc('list_trashed_recipes');
  if (error) {
    throw new Error('Unable to load Trash.');
  }

  return (data ?? []) as TrashedRecipeRecord[];
}

export async function getTrashedPublications(
  supabase: RecipeSupabaseClient,
): Promise<TrashedPublicationRecord[]> {
  const { data, error } = await supabase.rpc('list_trashed_publications');
  if (error) {
    throw new Error('Unable to load Trash.');
  }

  return (data ?? []) as TrashedPublicationRecord[];
}

export const recipeStateLabels: Record<RecipeState, string> = {
  want_to_try: 'Want to try',
  when_needed: 'When needed',
  tried: 'Tried',
  will_not_try: 'Will not try',
};
