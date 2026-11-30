'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  normalizePublicUsername,
  validatePublicUsername,
} from '../../lib/accounts/public-username-rules';
import { normalizeHttpUrl } from '../../lib/publications/validation';
import type { RecipeState } from '../../lib/recipes/data';
import { resolveExternalReferenceTitles } from '../../lib/recipes/external-reference-title';
import type { IngredientRowPayload } from '../../lib/recipes/ingredient-rules';
import {
  type IngredientSetDraft,
  normalizeIngredientSets,
} from '../../lib/recipes/ingredient-set-rules';
import {
  type InstructionStepDraft,
  type InstructionStepPayload,
  instructionPlainText,
  serializeInstructionSteps,
  validateIngredientMentions,
} from '../../lib/recipes/instruction-rules';
import { parseGroupedInteger } from '../../lib/recipes/measurement-rules';
import {
  isNutritionBasis,
  validateNutritionFieldOverrides,
  validateNutritionValues,
} from '../../lib/recipes/nutrition-rules';
import { isRecipeScore, parseMakesInput } from '../../lib/recipes/recipe-rules';
import { MAX_RECIPE_MINUTES } from '../../lib/recipes/time-rules';
import { createClient } from '../../lib/supabase/server';

export type RecipeActionState = {
  error?: string;
  recipeVersion?: number;
  recipeId?: string;
  saved?: boolean;
  stayInEditor?: boolean;
};

export type RecipeMarkerActionState = {
  status: 'idle' | 'success' | 'error';
  message: string;
};

export type RecipeRatingActionState = {
  status: 'idle' | 'success' | 'error';
  message: string;
};

export type RecipeMadeActionState =
  | { status: 'idle'; message: '' }
  | {
      status: 'success';
      message: string;
      version: number;
      madeCount: number;
      lastMadeAt: string;
    }
  | { status: 'error'; message: string };

type RecipeRelationshipsPayload = {
  site_listing: null;
  pairings: { id: string; display_text: string; linked_recipe_id: string | null }[];
  references: {
    id: string;
    reference_type: 'recipe' | 'publication' | 'external_url' | 'printed_citation';
    display_text: string;
    linked_recipe_id: string | null;
    publication_id: string | null;
    url: string | null;
    is_protected_source: boolean;
    source_public_id: string | null;
  }[];
};

type RecipeTimeEntryPayload = {
  time_type_id: string;
  minutes: number;
  position: number;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;

function formText(formData: FormData, name: string): string {
  return String(formData.get(name) ?? '').trim();
}

function optionalId(formData: FormData, name: string): string | null {
  return formText(formData, name) || null;
}

function selectedIds(formData: FormData, name: string): string[] {
  return formData.getAll(name).map(String).filter(Boolean);
}

function parseRecipeRelationships(formData: FormData): RecipeRelationshipsPayload | null {
  const raw = formData.get('recipe_relationships');
  if (typeof raw !== 'string') {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const value = parsed as Record<string, unknown>;
    if (!Array.isArray(value.pairings) || !Array.isArray(value.references)) {
      return null;
    }
    if (value.site_listing !== null) {
      return null;
    }

    const pairings = value.pairings.map(
      (entry): RecipeRelationshipsPayload['pairings'][number] | null => {
        if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
          return null;
        }
        const pairing = entry as Record<string, unknown>;
        if (
          typeof pairing.id !== 'string' ||
          typeof pairing.display_text !== 'string' ||
          (pairing.linked_recipe_id !== null && typeof pairing.linked_recipe_id !== 'string')
        ) {
          return null;
        }
        return {
          id: pairing.id,
          display_text: pairing.display_text,
          linked_recipe_id: pairing.linked_recipe_id,
        };
      },
    );
    if (pairings.some((entry) => entry === null)) {
      return null;
    }

    const references = value.references.map(
      (entry): RecipeRelationshipsPayload['references'][number] | null => {
        if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
          return null;
        }
        const reference = entry as Record<string, unknown>;
        const isProtectedSource = reference.is_protected_source === true;
        const sourcePublicId = reference.source_public_id;
        if (
          typeof reference.id !== 'string' ||
          !['recipe', 'publication', 'external_url', 'printed_citation'].includes(
            String(reference.reference_type),
          ) ||
          typeof reference.display_text !== 'string' ||
          (reference.linked_recipe_id !== null && typeof reference.linked_recipe_id !== 'string') ||
          (reference.publication_id !== null && typeof reference.publication_id !== 'string') ||
          (reference.url !== null && typeof reference.url !== 'string') ||
          (reference.is_protected_source !== undefined &&
            typeof reference.is_protected_source !== 'boolean') ||
          (sourcePublicId !== undefined &&
            sourcePublicId !== null &&
            (typeof sourcePublicId !== 'string' || !uuidPattern.test(sourcePublicId))) ||
          (isProtectedSource &&
            (typeof sourcePublicId !== 'string' || reference.reference_type !== 'external_url')) ||
          (!isProtectedSource && sourcePublicId !== undefined && sourcePublicId !== null)
        ) {
          return null;
        }
        const url = reference.url ? normalizeHttpUrl(reference.url) : null;
        if (reference.reference_type === 'external_url' && !url) {
          return null;
        }
        return {
          id: reference.id,
          reference_type:
            reference.reference_type as RecipeRelationshipsPayload['references'][number]['reference_type'],
          display_text: reference.display_text,
          linked_recipe_id: reference.linked_recipe_id,
          publication_id: reference.publication_id,
          url,
          is_protected_source: isProtectedSource,
          source_public_id: typeof sourcePublicId === 'string' ? sourcePublicId : null,
        };
      },
    );
    if (references.some((entry) => entry === null)) {
      return null;
    }

    return {
      site_listing: null,
      pairings: pairings as RecipeRelationshipsPayload['pairings'],
      references: references as RecipeRelationshipsPayload['references'],
    };
  } catch {
    return null;
  }
}

function parseIngredientRows(formData: FormData): IngredientRowPayload[] | null {
  const raw = formData.get('ingredient_rows');
  if (typeof raw !== 'string') {
    return null;
  }

  try {
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows)) {
      return null;
    }

    return rows.every((row) => {
      if (
        row === null ||
        typeof row !== 'object' ||
        typeof row.recipe_ingredient_id !== 'string' ||
        typeof row.ingredient_set_id !== 'string' ||
        (row.ingredient_id !== null && typeof row.ingredient_id !== 'string') ||
        (row.ingredient_name !== null && typeof row.ingredient_name !== 'string') ||
        typeof row.is_main !== 'boolean' ||
        typeof row.detail !== 'string' ||
        typeof row.alternate_note !== 'string' ||
        typeof row.preparation !== 'string' ||
        !(
          row.nutrition_serving_size_override === null ||
          isNutritionBasis(row.nutrition_serving_size_override)
        ) ||
        validateNutritionFieldOverrides(row.nutrition_overrides) !== null
      ) {
        return false;
      }
      return true;
    })
      ? (rows as IngredientRowPayload[])
      : null;
  } catch {
    return null;
  }
}

function parseRecipeNutritionOverrides(formData: FormData): Record<string, number> | null {
  const raw = formData.get('nutrition_overrides');
  if (typeof raw !== 'string') return null;
  try {
    const values: unknown = JSON.parse(raw);
    if (validateNutritionValues(values)) return null;
    return values as Record<string, number>;
  } catch {
    return null;
  }
}

function parseRecipeTimeEntries(formData: FormData): RecipeTimeEntryPayload[] | null {
  const raw = formData.get('time_entries');
  if (typeof raw !== 'string') return null;
  try {
    const entries: unknown = JSON.parse(raw);
    if (!Array.isArray(entries)) return null;
    let total = 0;
    const normalized: RecipeTimeEntryPayload[] = [];
    for (const [position, entry] of entries.entries()) {
      if (
        entry === null ||
        typeof entry !== 'object' ||
        Array.isArray(entry) ||
        Object.keys(entry).length !== 3 ||
        typeof entry.time_type_id !== 'string' ||
        !uuidPattern.test(entry.time_type_id) ||
        typeof entry.minutes !== 'number' ||
        !Number.isSafeInteger(entry.minutes) ||
        entry.minutes < 0 ||
        entry.minutes > MAX_RECIPE_MINUTES ||
        entry.position !== position
      ) {
        return null;
      }
      total += entry.minutes;
      if (total > MAX_RECIPE_MINUTES) return null;
      normalized.push({
        time_type_id: entry.time_type_id,
        minutes: entry.minutes,
        position,
      });
    }
    return normalized;
  } catch {
    return null;
  }
}

function parseIngredientSets(formData: FormData): IngredientSetDraft[] | null {
  const raw = formData.get('ingredient_sets');
  if (typeof raw !== 'string') {
    return null;
  }

  try {
    const sets: unknown = JSON.parse(raw);
    if (!Array.isArray(sets)) {
      return null;
    }
    const drafts = sets.map((value) => {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        return null;
      }
      const set = value as Record<string, unknown>;
      if (
        Object.keys(set).some((key) => !['id', 'label', 'position'].includes(key)) ||
        typeof set.id !== 'string' ||
        typeof set.label !== 'string' ||
        !Number.isSafeInteger(set.position)
      ) {
        return null;
      }
      return { id: set.id, label: set.label, position: Number(set.position) };
    });
    if (drafts.some((set) => set === null)) {
      return null;
    }
    return normalizeIngredientSets(drafts as IngredientSetDraft[]);
  } catch {
    return null;
  }
}

function parseInstructionSteps(
  formData: FormData,
  ingredientRows: IngredientRowPayload[],
): InstructionStepPayload[] | null {
  const raw = formData.get('instruction_steps');
  if (typeof raw !== 'string') {
    return null;
  }

  try {
    const steps: unknown = JSON.parse(raw);
    if (!Array.isArray(steps)) {
      return null;
    }

    const drafts: InstructionStepDraft[] = [];
    for (const [index, value] of steps.entries()) {
      if (value === null || typeof value !== 'object') {
        return null;
      }
      const step = value as Record<string, unknown>;
      if (
        Object.keys(step).some(
          (key) => !['id', 'position', 'content_markdown', 'plain_text'].includes(key),
        ) ||
        typeof step.id !== 'string' ||
        step.position !== index ||
        typeof step.content_markdown !== 'string' ||
        typeof step.plain_text !== 'string'
      ) {
        return null;
      }

      drafts.push({
        id: step.id,
        markdown: step.content_markdown,
        plainText: instructionPlainText(step.content_markdown),
      });
    }

    return serializeInstructionSteps(
      drafts,
      ingredientRows.map((row) => row.recipe_ingredient_id),
    );
  } catch {
    return null;
  }
}

export async function saveRecipe(
  _previousState: RecipeActionState | undefined,
  formData: FormData,
): Promise<RecipeActionState> {
  const stayInEditor = formText(formData, 'save_mode') === 'shortcut';
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return { error: 'Sign in before saving a recipe.' };
  }

  const name = formText(formData, 'name');
  const state = formText(formData, 'state');
  if (!name) {
    return { error: 'Enter a recipe name.' };
  }
  if (!['want_to_try', 'when_needed', 'tried', 'will_not_try'].includes(state)) {
    return { error: 'Choose a State before saving.' };
  }
  const ingredientRows = parseIngredientRows(formData);
  const ingredientSets = parseIngredientSets(formData);
  const nutritionOverrides = parseRecipeNutritionOverrides(formData);
  if (!ingredientRows || !ingredientSets || !nutritionOverrides) {
    return { error: 'Check the ingredient rows before saving.' };
  }
  const ingredientSetIds = new Set(ingredientSets.map((set) => set.id));
  if (ingredientRows.some((row) => !ingredientSetIds.has(row.ingredient_set_id))) {
    return { error: 'Choose a valid section for each ingredient row.' };
  }
  const instructionSteps = parseInstructionSteps(formData, ingredientRows);
  if (!instructionSteps) {
    return { error: 'Check the instruction steps before saving.' };
  }
  const prepAheadValue = formData.get('prep_ahead_markdown');
  if (prepAheadValue !== null && typeof prepAheadValue !== 'string') {
    return { error: 'Check Pre-recipe Prep before saving.' };
  }
  const prepAheadMarkdown = prepAheadValue ?? '';
  const authorOverrideValue = formData.get('author_override');
  if (authorOverrideValue !== null && typeof authorOverrideValue !== 'string') {
    return { error: 'Author must be text.' };
  }
  const authorOverride = authorOverrideValue?.trim() || null;
  try {
    validateIngredientMentions(
      prepAheadMarkdown,
      ingredientRows.map((row) => row.recipe_ingredient_id),
      'Pre-recipe Prep',
    );
  } catch {
    return { error: 'Check Pre-recipe Prep ingredient references before saving.' };
  }
  const relationships = parseRecipeRelationships(formData);
  if (!relationships) {
    return { error: 'Check the Pairs With and References fields before saving.' };
  }
  const timeEntries = parseRecipeTimeEntries(formData);
  if (!timeEntries) {
    return { error: 'Check the Time Type and whole-minute value for each time entry.' };
  }

  const servesText = formText(formData, 'serves');
  const serves = servesText ? parseGroupedInteger(servesText) : null;
  if (servesText && (serves === null || serves <= 0)) {
    return { error: 'Serves must be a whole number greater than zero.' };
  }

  const makesThingValue = formData.get('makes_thing');
  if (makesThingValue !== null && typeof makesThingValue !== 'string') {
    return { error: 'Makes thing must be text.' };
  }
  const makes = parseMakesInput(formText(formData, 'makes_quantity'), makesThingValue ?? '');
  if ('error' in makes) {
    return { error: makes.error };
  }

  const scoreText = formText(formData, 'score');
  const parsedScore = scoreText ? Number(scoreText) : null;
  if (
    scoreText &&
    (parsedScore === null || !Number.isSafeInteger(parsedScore) || !isRecipeScore(parsedScore))
  ) {
    return { error: 'Choose one of the allowed numeric Rating values.' };
  }
  if (scoreText && state !== 'tried') {
    return { error: 'Rating is available only for Tried recipes.' };
  }

  const recipeId = optionalId(formData, 'recipe_id');
  const expectedVersionText = formText(formData, 'expected_version');
  const expectedVersion = expectedVersionText ? Number(expectedVersionText) : null;
  if (
    recipeId &&
    (expectedVersion === null || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1)
  ) {
    return { error: 'Reload this recipe before saving.' };
  }

  const recipeUrlValue = formText(formData, 'recipe_url');
  const recipeUrl = recipeUrlValue ? normalizeHttpUrl(recipeUrlValue) : null;
  if (recipeUrlValue && !recipeUrl) {
    return { error: 'Enter a valid HTTP(S) URL.' };
  }

  let relationshipsForSave = relationships;
  if (relationships.references.some((reference) => reference.reference_type === 'external_url')) {
    let existingReferences: {
      id: string;
      url: string | null;
      display_text: string;
      is_protected_source: boolean;
      source_public_id: string | null;
    }[] = [];
    if (recipeId) {
      const { data: storedReferences, error: storedReferencesError } = await supabase
        .from('recipe_references')
        .select('id, url, display_text, is_protected_source, source_public_id')
        .eq('account_id', authData.user.id)
        .eq('recipe_id', recipeId)
        .eq('reference_type', 'external_url');
      if (storedReferencesError) {
        console.error('Unable to verify recipe references before saving.', {
          code: storedReferencesError.code,
        });
        return { error: 'Unable to verify recipe references. Reload and try again.' };
      }
      existingReferences = storedReferences ?? [];
    }

    relationshipsForSave = {
      ...relationships,
      references: await resolveExternalReferenceTitles(
        relationships.references,
        existingReferences,
      ),
    };
  }

  const { data, error } = await supabase.rpc('save_recipe_with_author', {
    p_recipe_id: recipeId,
    p_expected_version: expectedVersion,
    p_name: name,
    p_food_type_id: optionalId(formData, 'food_type_id'),
    p_state: state as RecipeState,
    p_verdict_id: optionalId(formData, 'verdict_id'),
    p_enthusiasm_id: optionalId(formData, 'enthusiasm_id'),
    p_occasion_details: formText(formData, 'occasion_details') || null,
    p_reason: formText(formData, 'reason') || null,
    p_serves: serves,
    p_makes_quantity: makes.quantity,
    p_makes_thing: makes.thing,
    p_nutrition_overrides: nutritionOverrides,
    p_time_entries: timeEntries,
    p_prep_ahead_markdown: prepAheadMarkdown,
    p_notes_markdown: String(formData.get('notes_markdown') ?? ''),
    p_meal_type_ids: selectedIds(formData, 'meal_type_ids'),
    p_cuisine_ids: selectedIds(formData, 'cuisine_ids'),
    p_equipment_ids: selectedIds(formData, 'equipment_ids'),
    p_ingredient_rows: ingredientRows,
    p_instruction_steps: instructionSteps,
    p_publication_id: optionalId(formData, 'publication_id'),
    p_publication_page: formText(formData, 'publication_page') || null,
    p_recipe_url: recipeUrl,
    p_recipe_relationships: relationshipsForSave,
    p_tag_ids: selectedIds(formData, 'tag_ids'),
    p_ingredient_sets: ingredientSets,
    p_score: state === 'tried' ? parsedScore : null,
    p_author_override: authorOverride,
  });

  if (error) {
    if (error.code === '40001' || error.code === 'PT409') {
      return { error: 'This recipe changed in another session. Reload before saving again.' };
    }
    if (error.code === 'P0002') {
      return { error: 'This recipe is no longer available.' };
    }
    console.error('Recipe save RPC failed.', { code: error.code });
    return { error: 'Unable to save this recipe. Check the selected options and try again.' };
  }

  const savedRecipe = Array.isArray(data) ? data[0] : data;
  if (!savedRecipe?.id) {
    return { error: 'Unable to confirm the recipe save. Reload before continuing.' };
  }

  revalidatePath('/recipes');
  revalidatePath(`/recipes/${savedRecipe.id}`);
  revalidatePath(`/recipes/${savedRecipe.id}/edit`);
  revalidatePath('/publications');
  for (const pairing of relationships.pairings) {
    if (pairing.linked_recipe_id) {
      revalidatePath(`/recipes/${pairing.linked_recipe_id}`);
    }
  }
  if (recipeId) {
    if (!stayInEditor) {
      redirect(`/recipes/${savedRecipe.id}`);
    }
    return { recipeVersion: savedRecipe.version, saved: true, stayInEditor: true };
  }
  return stayInEditor
    ? {
        recipeId: savedRecipe.id,
        recipeVersion: savedRecipe.version,
        saved: true,
        stayInEditor: true,
      }
    : { recipeId: savedRecipe.id };
}

export async function setRecipePrivacy(formData: FormData): Promise<void> {
  const recipeId = formText(formData, 'recipe_id');
  const expectedVersion = Number(formText(formData, 'expected_version'));
  const privacyValue = formText(formData, 'is_private');
  if (
    !recipeId ||
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1 ||
    !['true', 'false'].includes(privacyValue)
  ) {
    redirect('/recipes?status=conflict');
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    redirect('/');
  }

  const { error } = await supabase.rpc('set_recipe_privacy', {
    p_recipe_id: recipeId,
    p_expected_version: expectedVersion,
    p_is_private: privacyValue === 'true',
    p_public_username: null,
  });
  if (error) {
    redirect(
      error.code === '40001' ||
        error.code === 'PT409' ||
        error.code === '55000' ||
        error.code === 'P0002'
        ? `/recipes/${recipeId}?status=conflict`
        : `/recipes/${recipeId}?status=error`,
    );
  }

  revalidatePath('/recipes');
  revalidatePath(`/recipes/${recipeId}`);
  redirect(`/recipes/${recipeId}`);
}

export type PublishRecipeActionState =
  | { status: 'idle' }
  | { status: 'error'; message: string; fieldError?: boolean }
  | { status: 'published'; publicId: string; intent: 'copy' | 'toggle' };

export async function publishRecipeWithUsername(
  _previousState: PublishRecipeActionState,
  formData: FormData,
): Promise<PublishRecipeActionState> {
  const recipeId = formText(formData, 'recipe_id');
  const expectedVersion = Number(formText(formData, 'expected_version'));
  const intentValue = formText(formData, 'intent');
  const rawUsername = formText(formData, 'public_username');
  if (
    !recipeId ||
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1 ||
    !['copy', 'toggle'].includes(intentValue)
  ) {
    return { status: 'error', message: 'The recipe could not be published. Reload and try again.' };
  }
  const intent = intentValue === 'copy' ? 'copy' : 'toggle';

  if (rawUsername) {
    const validationError = validatePublicUsername(rawUsername);
    if (validationError) {
      return { status: 'error', message: validationError, fieldError: true };
    }
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return { status: 'error', message: 'Sign in again before publishing this recipe.' };
  }

  const { data, error } = await supabase.rpc('set_recipe_privacy', {
    p_recipe_id: recipeId,
    p_expected_version: expectedVersion,
    p_is_private: false,
    p_public_username: rawUsername ? normalizePublicUsername(rawUsername) : null,
  });
  if (error?.code === '23505') {
    return {
      status: 'error',
      message: 'That username is already in use. Try another.',
      fieldError: true,
    };
  }
  if (error?.code === 'PT422' || error?.code === '23514') {
    return {
      status: 'error',
      message:
        validatePublicUsername(rawUsername) ??
        'Choose a username from the Account menu before publishing.',
      fieldError: true,
    };
  }
  if (error) {
    return {
      status: 'error',
      message:
        error.code === 'PT409' ||
        error.code === '40001' ||
        error.code === '55000' ||
        error.code === 'P0002'
          ? 'This recipe changed or is no longer available. Reload and try again.'
          : 'The recipe could not be published. Try again.',
    };
  }

  const result = Array.isArray(data) ? data[0] : null;
  if (!result || typeof result.public_id !== 'string') {
    return { status: 'error', message: 'The recipe could not be published. Try again.' };
  }

  revalidatePath('/recipes');
  revalidatePath(`/recipes/${recipeId}`);
  return {
    status: 'published',
    publicId: result.public_id,
    intent,
  };
}

export async function setRecipeMarker(
  _previousState: RecipeMarkerActionState,
  formData: FormData,
): Promise<RecipeMarkerActionState> {
  const recipeId = formText(formData, 'recipe_id');
  const expectedVersion = Number(formText(formData, 'expected_version'));
  const marker = formText(formData, 'marker');
  const enabledText = formText(formData, 'enabled');
  if (
    !recipeId ||
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1 ||
    !['star', 'heart'].includes(marker) ||
    !['true', 'false'].includes(enabledText)
  ) {
    return { status: 'error', message: 'Reload this recipe before changing its markers.' };
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return { status: 'error', message: 'Sign in before changing recipe markers.' };
  }

  const { error } = await supabase.rpc('set_recipe_marker', {
    p_recipe_id: recipeId,
    p_expected_version: expectedVersion,
    p_marker: marker,
    p_enabled: enabledText === 'true',
  });
  if (error) {
    if (error.code === 'PT409' || error.code === '40001') {
      return {
        status: 'error',
        message: 'This recipe changed in another session. Reload before changing its markers.',
      };
    }
    if (error.code === 'P0002') {
      return { status: 'error', message: 'This recipe is no longer available.' };
    }
    return { status: 'error', message: 'Unable to update this marker. Try again.' };
  }

  revalidatePath('/recipes');
  revalidatePath(`/recipes/${recipeId}`);
  revalidatePath('/recipes/find');
  revalidatePath('/publications');
  revalidatePath('/publications/[id]', 'page');
  return {
    status: 'success',
    message: `${marker === 'star' ? 'Star' : 'Heart'} ${enabledText === 'true' ? 'added' : 'removed'}.`,
  };
}

export async function setRecipeRating(
  _previousState: RecipeRatingActionState,
  formData: FormData,
): Promise<RecipeRatingActionState> {
  const recipeId = formText(formData, 'recipe_id');
  const expectedVersion = Number(formText(formData, 'expected_version'));
  const scoreText = formText(formData, 'score');
  const parsedScore = scoreText ? Number(scoreText) : null;
  if (
    !recipeId ||
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1 ||
    (scoreText &&
      (parsedScore === null || !Number.isSafeInteger(parsedScore) || !isRecipeScore(parsedScore)))
  ) {
    return { status: 'error', message: 'Reload this recipe before changing its Rating.' };
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return { status: 'error', message: 'Sign in before changing Rating.' };
  }

  const score = parsedScore !== null && isRecipeScore(parsedScore) ? parsedScore : null;
  const { error } = await supabase.rpc('set_recipe_rating', {
    p_recipe_id: recipeId,
    p_expected_version: expectedVersion,
    p_score: score,
  });
  if (error) {
    if (error.code === 'PT409' || error.code === '40001') {
      return {
        status: 'error',
        message: 'This recipe changed in another session. Reload before changing its Rating.',
      };
    }
    if (error.code === 'P0002') {
      return { status: 'error', message: 'This recipe is no longer available.' };
    }
    if (error.code === '22023' || error.code === '23514') {
      return {
        status: 'error',
        message: 'Rating is only available for Tried recipes. Reload this recipe.',
      };
    }
    return { status: 'error', message: 'Unable to update Rating. Try again.' };
  }

  revalidatePath('/recipes');
  revalidatePath(`/recipes/${recipeId}`);
  revalidatePath('/recipes/find');
  revalidatePath('/publications');
  revalidatePath('/publications/[id]', 'page');
  return {
    status: 'success',
    message: score === null ? 'Rating cleared.' : 'Rating saved.',
  };
}

export async function markRecipeMade(
  _previousState: RecipeMadeActionState,
  formData: FormData,
): Promise<RecipeMadeActionState> {
  const recipeId = formText(formData, 'recipe_id');
  const expectedVersion = Number(formText(formData, 'expected_version'));
  const timezone = formText(formData, 'timezone');
  if (!recipeId || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1 || !timezone) {
    return { status: 'error', message: 'Reload this recipe before recording Made.' };
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  } catch {
    return { status: 'error', message: 'The device time zone is invalid. Reload this recipe.' };
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return { status: 'error', message: 'Sign in before recording Made.' };
  }

  const { data, error } = await supabase.rpc('mark_recipe_made', {
    p_recipe_id: recipeId,
    p_expected_version: expectedVersion,
    p_timezone: timezone,
  });
  if (error) {
    if (error.code === 'PT409' || error.code === '40001') {
      return {
        status: 'error',
        message: 'This recipe changed in another session. Reload before recording Made.',
      };
    }
    if (error.code === 'P0002') {
      return { status: 'error', message: 'This recipe is no longer available.' };
    }
    if (error.code === '22023') {
      return {
        status: 'error',
        message: 'Made is unavailable while State is Will not try. Change State first.',
      };
    }
    return { status: 'error', message: 'Unable to record Made. Try again.' };
  }

  const result = Array.isArray(data) ? data[0] : null;
  if (
    !result ||
    typeof result.version !== 'number' ||
    typeof result.made_count !== 'number' ||
    typeof result.last_made_at !== 'string'
  ) {
    return { status: 'error', message: 'The Made result was incomplete. Reload this recipe.' };
  }

  revalidatePath('/recipes');
  revalidatePath(`/recipes/${recipeId}`);
  revalidatePath('/recipes/find');
  revalidatePath('/publications');
  revalidatePath('/publications/[id]', 'page');
  return {
    status: 'success',
    message: 'Made recorded for today.',
    version: result.version,
    madeCount: result.made_count,
    lastMadeAt: result.last_made_at,
  };
}

export async function trashRecipe(formData: FormData): Promise<void> {
  const recipeId = formText(formData, 'recipe_id');
  const expectedVersion = Number(formText(formData, 'expected_version'));
  if (!recipeId || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    redirect('/recipes?status=conflict');
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    redirect('/');
  }

  const { data: recipeContext, error: recipeContextError } = await supabase
    .from('recipes')
    .select('publication_id')
    .eq('id', recipeId)
    .maybeSingle();
  if (recipeContextError) {
    redirect('/recipes?status=error');
  }
  if (!recipeContext) {
    redirect('/recipes?status=conflict');
  }

  const { error } = await supabase.rpc('trash_recipe', {
    p_recipe_id: recipeId,
    p_expected_version: expectedVersion,
  });
  if (error) {
    redirect(
      error.code === '40001' || error.code === 'PT409' || error.code === '55000'
        ? '/recipes?status=conflict'
        : '/recipes?status=error',
    );
  }

  revalidatePath('/recipes');
  revalidatePath('/recipes/trash');
  revalidatePath(`/recipes/${recipeId}`);
  revalidatePath(`/publications/${recipeContext.publication_id}`);
  redirect(`/publications/${recipeContext.publication_id}?status=trashed`);
}

export async function restoreRecipe(formData: FormData): Promise<void> {
  const recipeId = formText(formData, 'recipe_id');
  const expectedVersion = Number(formText(formData, 'expected_version'));
  if (!recipeId || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    redirect('/recipes/trash?status=conflict');
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    redirect('/');
  }

  const { error } = await supabase.rpc('restore_recipe', {
    p_recipe_id: recipeId,
    p_expected_version: expectedVersion,
  });
  if (error) {
    redirect('/recipes/trash?status=conflict');
  }

  revalidatePath('/recipes');
  revalidatePath('/recipes/trash');
  revalidatePath(`/recipes/${recipeId}`);
  redirect(`/recipes/${recipeId}`);
}

export async function purgeTrashedItem(formData: FormData): Promise<void> {
  const itemType = formText(formData, 'item_type');
  const itemId = formText(formData, 'item_id');
  const expectedVersion = Number(formText(formData, 'expected_version'));
  const recipeDisposition = formText(formData, 'recipe_purge_disposition');
  if (
    !['recipe', 'publication'].includes(itemType) ||
    !itemId ||
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1 ||
    (itemType === 'publication' &&
      !['all', 'deleted_with_publication', 'keep'].includes(recipeDisposition))
  ) {
    redirect('/recipes/trash?status=conflict');
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    redirect('/');
  }

  const { error } = await supabase.rpc('purge_trashed_item', {
    p_item_type: itemType,
    p_item_id: itemId,
    p_expected_version: expectedVersion,
    p_recipe_disposition: itemType === 'publication' ? recipeDisposition : null,
  });
  if (error) {
    redirect(
      error.code === '40001' ||
        error.code === 'PT409' ||
        error.code === '55000' ||
        error.code === 'P0002'
        ? '/recipes/trash?status=conflict'
        : error.code === 'PGRST202'
          ? '/recipes/trash?status=migration-required'
          : '/recipes/trash?status=error',
    );
  }

  revalidatePath('/recipes/trash');
  revalidatePath('/recipes');
  if (itemType === 'publication') {
    revalidatePath('/publications');
    revalidatePath(`/publications/${itemId}`);
  } else {
    revalidatePath(`/recipes/${itemId}`);
  }
  redirect('/recipes/trash?status=purged');
}

export async function purgeAllTrashed(): Promise<void> {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    redirect('/');
  }

  const { error } = await supabase.rpc('purge_all_trashed');
  if (error) {
    redirect(
      error.code === '55000'
        ? '/recipes/trash?status=conflict'
        : error.code === 'PGRST202'
          ? '/recipes/trash?status=migration-required'
          : '/recipes/trash?status=error',
    );
  }

  revalidatePath('/recipes/trash');
  revalidatePath('/recipes');
  revalidatePath('/publications');
  redirect('/recipes/trash?status=purged-all');
}
