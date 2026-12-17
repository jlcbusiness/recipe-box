import { randomUUID } from 'node:crypto';
import {
  type ExportRecord,
  type ExportTableName,
  exportTableNames,
  type PortableData,
} from '../exports/rules';
import { remapIngredientMentions } from '../recipes/instruction-rules';
import { isTagType, type TagType } from '../recipes/tag-types';
import { findImportMatches, normalizeImportName } from './rules';

export type ImportChoice = {
  action: 'keep' | 'duplicate' | 'replace';
  targetId: string;
};

export type ImportPlan = {
  records: PortableData['records'];
  replaceRecipeIds: string[];
  replacePublicationIds: string[];
  reusedCatalogRecords: Array<{
    table: 'ingredients' | 'recipe_picklist_values' | 'tags';
    id: string;
  }>;
  tagTypeChanges: Array<{
    tagId: string;
    tagName: string;
    previousType: TagType;
    nextType: TagType;
    recipeAssignmentCount: number;
    publicationAssignmentCount: number;
  }>;
  reusedDensityIngredientIds: string[];
  idMappings: Record<ExportTableName, Map<string, string>>;
};

type ExistingRecords = Partial<Record<ExportTableName, ExportRecord[]>>;
type ImportChoices = Readonly<Record<string, ImportChoice>>;
export type RecipeImportOptions = {
  destinationPublicationIds?: Readonly<Record<string, string>>;
  omitMissingSourcePublication?: boolean;
  omitRecipeIds?: readonly string[];
  preserveExternalRecipeLinks?: boolean;
};

const conflictKey = (kind: 'recipe' | 'publication', id: string) => `${kind}:${id}`;

function rowsFrom(existing: ExistingRecords, table: ExportTableName): ExportRecord[] {
  return existing[table] ?? [];
}

function mapRoot(
  kind: 'recipe' | 'publication',
  record: ExportRecord,
  candidateIds: string[],
  choices: ImportChoices,
  idMap: Map<string, string>,
  createId: () => string,
  replaceIds: string[],
  keptIds: Set<string>,
) {
  const sourceId = String(record.id);
  const choice = choices[conflictKey(kind, sourceId)];
  if (candidateIds.length === 0) {
    if (choice) {
      throw new Error('The selected import choice is stale. Preview the archive again.');
    }
    const id = createId();
    idMap.set(sourceId, id);
    return { id, action: 'create' as const };
  }
  if (!choice || !candidateIds.includes(choice.targetId)) {
    throw new Error(`Choose a current match for the incoming ${kind}.`);
  }

  if (choice.action === 'keep') {
    idMap.set(sourceId, choice.targetId);
    keptIds.add(sourceId);
    return { id: choice.targetId, action: 'keep' as const };
  }
  if (choice.action === 'replace') {
    idMap.set(sourceId, choice.targetId);
    replaceIds.push(choice.targetId);
    return { id: choice.targetId, action: 'replace' as const };
  }
  if (choice.action === 'duplicate') {
    const id = createId();
    idMap.set(sourceId, id);
    return { id, action: 'duplicate' as const };
  }
  throw new Error(`The selected import choice for this ${kind} is invalid.`);
}

function mapCatalog(
  table: 'ingredients' | 'recipe_picklist_values' | 'tags',
  incoming: ExportRecord[],
  existing: ExportRecord[],
  idMap: Map<string, string>,
  createId: () => string,
) {
  const imported: ExportRecord[] = [];
  const reused: Array<{ table: 'ingredients' | 'recipe_picklist_values' | 'tags'; id: string }> =
    [];
  for (const record of incoming) {
    const sourceId = String(record.id);
    const candidates = existing.filter((item) => {
      if (table === 'recipe_picklist_values' && item.category !== record.category) return false;
      const field = table === 'recipe_picklist_values' ? 'value' : 'name';
      return (
        normalizeImportName(String(item[field] ?? '')) ===
        normalizeImportName(String(record[field] ?? ''))
      );
    });
    if (candidates.length > 1) {
      throw new Error(`The destination ${table} contains ambiguous normalized names.`);
    }
    const localId = candidates[0]?.id;
    if (typeof localId === 'string') {
      idMap.set(sourceId, localId);
      reused.push({ table, id: localId });
      continue;
    }
    const id = createId();
    idMap.set(sourceId, id);
    imported.push({ ...record, id });
  }
  return { imported, reused };
}

function mapTags(
  incoming: ExportRecord[],
  existing: ExportRecord[],
  acceptedSourceIds: ReadonlySet<string>,
  idMap: Map<string, string>,
  createId: () => string,
) {
  const priority: Record<TagType, number> = {
    ordinary: 0,
    cuisine: 1,
    meal_type: 2,
    food_type: 3,
  };
  const imported: ExportRecord[] = [];
  const reused: Array<{ table: 'ingredients' | 'recipe_picklist_values' | 'tags'; id: string }> =
    [];
  const reusedIds = new Set<string>();
  const mappedByName = new Map<
    string,
    { id: string; tagType: TagType; record?: ExportRecord; existing?: ExportRecord }
  >();
  const changes = new Map<string, ImportPlan['tagTypeChanges'][number]>();

  for (const record of incoming) {
    const sourceId = String(record.id);
    if (!acceptedSourceIds.has(sourceId)) continue;
    const name = String(record.name ?? '');
    const normalizedName = normalizeImportName(name);
    if (!normalizedName) throw new Error('The import contains a blank tag name.');
    if (
      record.tag_type !== undefined &&
      (typeof record.tag_type !== 'string' || !isTagType(record.tag_type))
    ) {
      throw new Error('The import contains an invalid tag type.');
    }
    const incomingType =
      typeof record.tag_type === 'string' ? (record.tag_type as TagType) : 'ordinary';
    let mapped = mappedByName.get(normalizedName);
    if (!mapped) {
      const candidates = existing.filter(
        (item) => normalizeImportName(String(item.name ?? '')) === normalizedName,
      );
      if (candidates.length > 1) {
        throw new Error('The destination tags contain ambiguous normalized names.');
      }
      const local = candidates[0];
      if (local && typeof local.id === 'string') {
        const localType = isTagType(String(local.tag_type))
          ? (String(local.tag_type) as TagType)
          : 'ordinary';
        mapped = { id: local.id, tagType: localType, existing: local };
      } else {
        const created = { ...record, id: createId(), tag_type: incomingType };
        imported.push(created);
        mapped = {
          id: String(created.id),
          tagType: incomingType,
          record: created,
        };
      }
      mappedByName.set(normalizedName, mapped);
    }

    if (priority[incomingType] > priority[mapped.tagType]) {
      mapped.tagType = incomingType;
      if (mapped.record) {
        mapped.record.tag_type = incomingType;
      } else if (mapped.existing) {
        const change = changes.get(mapped.id) ?? {
          tagId: mapped.id,
          tagName: String(mapped.existing.name ?? name),
          previousType: isTagType(String(mapped.existing.tag_type))
            ? (String(mapped.existing.tag_type) as TagType)
            : 'ordinary',
          nextType: incomingType,
          recipeAssignmentCount: 0,
          publicationAssignmentCount: 0,
        };
        change.nextType = incomingType;
        changes.set(mapped.id, change);
      }
    }
    idMap.set(sourceId, mapped.id);
    if (mapped.existing && !reusedIds.has(mapped.id)) {
      reusedIds.add(mapped.id);
      reused.push({ table: 'tags', id: mapped.id });
    }
  }

  return { imported, reused, mappedByName, changes };
}

export function planImport(
  incoming: PortableData,
  existing: ExistingRecords,
  choices: ImportChoices,
  createId: () => string = randomUUID,
  recipeOptions: RecipeImportOptions = {},
): ImportPlan {
  const idMappings = Object.fromEntries(
    exportTableNames.map((table) => [table, new Map<string, string>()]),
  ) as Record<ExportTableName, Map<string, string>>;
  const replaceRecipeIds: string[] = [];
  const replacePublicationIds: string[] = [];
  const keptRecipeIds = new Set<string>();
  const keptPublicationIds = new Set<string>();
  const sourcePublicationResolutions = new Map<string, string>();
  const importedPublications: ExportRecord[] = [];
  const omittedPublicationIds = new Set<string>();
  const scope = incoming.scope;
  const destinationPublicationIds = recipeOptions.destinationPublicationIds ?? {};
  const omittedRecipeIds = new Set(recipeOptions.omitRecipeIds ?? []);
  const incomingRecipeIds = new Set(incoming.records.recipes.map((recipe) => String(recipe.id)));
  if ([...omittedRecipeIds].some((recipeId) => !incomingRecipeIds.has(recipeId))) {
    throw new Error('The import plan cannot omit a recipe outside the archive.');
  }

  const publicationMatches = findImportMatches(incoming, {
    recipes: [],
    publications: rowsFrom(existing, 'publications'),
  }).filter((match) => match.kind === 'publication');
  for (const publication of incoming.records.publications) {
    const sourceId = String(publication.id);
    const match = publicationMatches.find((item) => item.incomingId === sourceId);
    if (publication.publication_type === 'collection') {
      const activePublications = rowsFrom(existing, 'publications').filter(
        (item) => item.trashed_at == null,
      );
      const recipeTin = activePublications.find((item) => item.publication_type === 'collection');
      if (!recipeTin) throw new Error('The destination Recipe Tin is unavailable.');
      idMappings.publications.set(sourceId, String(recipeTin.id));
      sourcePublicationResolutions.set(sourceId, String(recipeTin.id));
      keptPublicationIds.add(sourceId);
      continue;
    }

    if (scope.type === 'recipe') {
      const activePublications = rowsFrom(existing, 'publications').filter(
        (item) => item.trashed_at == null,
      );
      const candidates = (match?.existingIds ?? []).filter((id) =>
        activePublications.some((item) => item.id === id),
      );
      const existingMatch = candidates.length === 1 ? candidates[0] : undefined;
      const resolvedId = existingMatch ?? createId();
      if (existingMatch) {
        keptPublicationIds.add(sourceId);
      } else {
        importedPublications.push({
          ...publication,
          id: resolvedId,
          name: candidates.length ? `${String(publication.name)} (Imported)` : publication.name,
        });
      }
      idMappings.publications.set(sourceId, resolvedId);
      sourcePublicationResolutions.set(sourceId, resolvedId);
      continue;
    }
    if (
      scope.type === 'publication' &&
      recipeOptions.omitMissingSourcePublication &&
      sourceId === scope.id &&
      (match?.existingIds.length ?? 0) === 0
    ) {
      omittedPublicationIds.add(sourceId);
      keptPublicationIds.add(sourceId);
      continue;
    }
    const result = mapRoot(
      'publication',
      publication,
      match?.existingIds ?? [],
      choices,
      idMappings.publications,
      createId,
      replacePublicationIds,
      keptPublicationIds,
    );
    sourcePublicationResolutions.set(sourceId, result.id);
    if (result.action !== 'keep') {
      importedPublications.push({
        ...publication,
        id: result.id,
        name:
          result.action === 'duplicate'
            ? `${String(publication.name)} (Imported)`
            : publication.name,
      });
    }
  }

  const picklists = mapCatalog(
    'recipe_picklist_values',
    incoming.records.recipe_picklist_values,
    rowsFrom(existing, 'recipe_picklist_values'),
    idMappings.recipe_picklist_values,
    createId,
  );
  const mappedId = (table: ExportTableName, value: unknown, label: string) => {
    if (typeof value !== 'string') return value;
    const mapped = idMappings[table].get(value);
    if (!mapped) throw new Error(`The import plan cannot resolve a ${label} reference.`);
    return mapped;
  };

  const recipeMatches = findImportMatches(
    incoming,
    {
      recipes: rowsFrom(existing, 'recipes'),
      publications: rowsFrom(existing, 'publications'),
    },
    sourcePublicationResolutions,
  ).filter((match) => match.kind === 'recipe');
  const importedRecipes: ExportRecord[] = [];
  const locationReferences: ExportRecord[] = [];
  const activeDirectSaveSources = new Set(
    rowsFrom(existing, 'recipes')
      .filter(
        (recipe) => recipe.trashed_at == null && typeof recipe.saved_from_public_id === 'string',
      )
      .map((recipe) => String(recipe.saved_from_public_id).toLocaleLowerCase()),
  );
  for (const recipe of incoming.records.recipes) {
    const sourceId = String(recipe.id);
    if (omittedRecipeIds.has(sourceId)) continue;
    const match = recipeMatches.find((item) => item.incomingId === sourceId);
    const publicationChoice =
      choices[conflictKey('publication', String(recipe.publication_id ?? ''))];
    let recipeChoices = choices;
    if (scope.type === 'publication' && publicationChoice?.action === 'replace' && match) {
      if (match.existingIds.length !== 1) {
        throw new Error(
          'A matching recipe is ambiguous. Keep the publication and choose recipes individually.',
        );
      }
      recipeChoices = {
        ...choices,
        [conflictKey('recipe', sourceId)]: {
          action: 'replace',
          targetId: match.existingIds[0],
        },
      };
    }
    const result = mapRoot(
      'recipe',
      recipe,
      match?.existingIds ?? [],
      recipeChoices,
      idMappings.recipes,
      createId,
      replaceRecipeIds,
      keptRecipeIds,
    );
    if (result.action !== 'keep') {
      const savedFromPublicId =
        result.action === 'duplicate' ? null : (recipe.saved_from_public_id ?? null);
      if (
        savedFromPublicId !== null &&
        recipe.trashed_at == null &&
        activeDirectSaveSources.has(String(savedFromPublicId).toLocaleLowerCase()) &&
        !rowsFrom(existing, 'recipes').some(
          (existingRecipe) =>
            String(existingRecipe.id) === String(result.id) &&
            String(existingRecipe.saved_from_public_id ?? '').toLocaleLowerCase() ===
              String(savedFromPublicId).toLocaleLowerCase(),
        )
      ) {
        throw new Error('A direct saved copy of this public source is already active.');
      }
      const selectedPublicationId = destinationPublicationIds[sourceId];
      const targetRecipe =
        result.action === 'replace'
          ? rowsFrom(existing, 'recipes').find((item) => item.id === result.id)
          : undefined;
      let publicationId =
        targetRecipe && typeof targetRecipe.publication_id === 'string'
          ? targetRecipe.publication_id
          : (sourcePublicationResolutions.get(String(recipe.publication_id ?? '')) ?? null);
      if (
        omittedPublicationIds.has(String(recipe.publication_id ?? '')) &&
        !selectedPublicationId
      ) {
        throw new Error('Choose a destination publication for every imported recipe.');
      }
      if (result.action !== 'replace' && selectedPublicationId) {
        const selectedPublication = rowsFrom(existing, 'publications').find(
          (item) => item.id === selectedPublicationId && item.trashed_at == null,
        );
        if (!selectedPublication) {
          throw new Error('Choose a current active destination publication.');
        }
        publicationId = selectedPublicationId;
      }
      const destinationPublication = [
        ...importedPublications,
        ...rowsFrom(existing, 'publications'),
      ].find((item) => item.id === publicationId);
      const destinationType = destinationPublication?.publication_type;
      const location = { ...recipe };
      if (
        typeof recipe.recipe_url === 'string' &&
        (destinationType === 'collection' || destinationType === 'book')
      ) {
        locationReferences.push({
          recipe_id: result.id,
          reference_type: 'external_url',
          publication_id: null,
          linked_recipe_id: null,
          display_text: recipe.recipe_url,
          url: recipe.recipe_url,
        });
        location.recipe_url = null;
      }
      if (
        typeof recipe.publication_page === 'string' &&
        (destinationType === 'collection' || destinationType === 'site')
      ) {
        const sourcePublication = incoming.records.publications.find(
          (item) => item.id === recipe.publication_id,
        );
        locationReferences.push({
          recipe_id: result.id,
          reference_type: 'printed_citation',
          publication_id: null,
          linked_recipe_id: null,
          display_text: sourcePublication
            ? `${String(sourcePublication.name)}: ${recipe.publication_page}`
            : recipe.publication_page,
          url: null,
        });
        location.publication_page = null;
      }
      const duplicateMadeDefaults =
        result.action === 'duplicate'
          ? {
              made_count: 0,
              last_made_at: null,
              ...(recipe.state === 'tried'
                ? {
                    state: 'want_to_try',
                    verdict_id: null,
                    enthusiasm_id: null,
                    occasion_details: null,
                    reason: null,
                  }
                : {}),
            }
          : {};
      const legacyRestoreMadeValues =
        result.action === 'replace' &&
        incoming.schema_version < 16 &&
        targetRecipe &&
        Object.hasOwn(targetRecipe, 'made_count') &&
        Object.hasOwn(targetRecipe, 'last_made_at')
          ? {
              made_count: targetRecipe.made_count,
              last_made_at: targetRecipe.last_made_at,
            }
          : {};
      importedRecipes.push({
        ...location,
        id: result.id,
        name: result.action === 'duplicate' ? `${String(recipe.name)} (Imported)` : recipe.name,
        saved_from_public_id: savedFromPublicId,
        publication_id: publicationId,
        food_type_id: mappedId('recipe_picklist_values', recipe.food_type_id, 'food type'),
        verdict_id: mappedId('recipe_picklist_values', recipe.verdict_id, 'verdict'),
        enthusiasm_id: mappedId('recipe_picklist_values', recipe.enthusiasm_id, 'enthusiasm'),
        is_private: recipe.is_private !== false,
        ...duplicateMadeDefaults,
        ...legacyRestoreMadeValues,
      });
    }
  }

  const ingredients = mapCatalog(
    'ingredients',
    incoming.records.ingredients,
    rowsFrom(existing, 'ingredients'),
    idMappings.ingredients,
    createId,
  );
  const assignedTagIds = new Set([
    ...incoming.records.recipe_tags.map((record) => String(record.tag_id)),
    ...incoming.records.publication_tags.map((record) => String(record.tag_id)),
  ]);
  const acceptedTagIds = new Set<string>();
  for (const assignment of incoming.records.recipe_tags) {
    const recipeId = String(assignment.recipe_id);
    if (!keptRecipeIds.has(recipeId) && !omittedRecipeIds.has(recipeId)) {
      acceptedTagIds.add(String(assignment.tag_id));
    }
  }
  for (const assignment of incoming.records.publication_tags) {
    if (!keptPublicationIds.has(String(assignment.publication_id))) {
      acceptedTagIds.add(String(assignment.tag_id));
    }
  }
  if (scope.type === 'database') {
    for (const tag of incoming.records.tags) {
      const sourceId = String(tag.id);
      if (!assignedTagIds.has(sourceId)) acceptedTagIds.add(sourceId);
    }
  }
  const tags = mapTags(
    incoming.records.tags,
    rowsFrom(existing, 'tags'),
    acceptedTagIds,
    idMappings.tags,
    createId,
  );
  for (const change of tags.changes.values()) {
    change.recipeAssignmentCount = rowsFrom(existing, 'recipe_tags').filter(
      (assignment) => assignment.tag_id === change.tagId,
    ).length;
    change.publicationAssignmentCount = rowsFrom(existing, 'publication_tags').filter(
      (assignment) => assignment.tag_id === change.tagId,
    ).length;
  }
  const reusedCatalogRecords = [...ingredients.reused, ...picklists.reused, ...tags.reused];
  const reusedDensities = new Set(
    rowsFrom(existing, 'ingredient_densities')
      .map((record) => record.ingredient_id)
      .filter((id): id is string => typeof id === 'string'),
  );
  const reusedNutritionProfiles = new Set(
    rowsFrom(existing, 'ingredient_nutrition_profiles')
      .map((record) => record.ingredient_id)
      .filter((id): id is string => typeof id === 'string'),
  );
  const reusedMeasureEquivalents = new Set(
    rowsFrom(existing, 'ingredient_measure_equivalents')
      .map((record) => record.ingredient_id)
      .filter((id): id is string => typeof id === 'string'),
  );
  const reusedDensityIngredientIds: string[] = [];

  for (const table of exportTableNames) {
    if (
      table === 'recipes' ||
      table === 'publications' ||
      table === 'ingredients' ||
      table === 'recipe_picklist_values' ||
      table === 'tags' ||
      table === 'explorer_state' ||
      table === 'ingredient_densities' ||
      table === 'media_assets'
    ) {
      continue;
    }
    for (const record of incoming.records[table]) {
      if (typeof record.id === 'string') {
        idMappings[table].set(record.id, createId());
      }
    }
  }

  const mapRecipeLink = (value: unknown, displayText: unknown) => {
    if (typeof value !== 'string') return null;
    const mapped = idMappings.recipes.get(value);
    if (mapped) return mapped;
    if (typeof displayText !== 'string') return null;
    const candidates = rowsFrom(existing, 'recipes').filter(
      (record) =>
        record.trashed_at == null &&
        normalizeImportName(String(record.name ?? '')) === normalizeImportName(displayText),
    );
    return candidates.length === 1 ? (candidates[0].id ?? null) : null;
  };
  const mapIngredientRecipeLink = (value: unknown) => {
    if (typeof value !== 'string') return null;
    return (
      idMappings.recipes.get(value) ?? (recipeOptions.preserveExternalRecipeLinks ? value : null)
    );
  };
  const mapExplorerPublicationId = (value: unknown) => {
    if (typeof value === 'string') {
      return idMappings.publications.get(value) ?? value;
    }
    if (Array.isArray(value)) {
      return value.map((item) =>
        typeof item === 'string' ? (idMappings.publications.get(item) ?? item) : item,
      );
    }
    return value;
  };
  const recipeIncluded = (recipeId: unknown) =>
    typeof recipeId !== 'string' ||
    (!keptRecipeIds.has(recipeId) && !omittedRecipeIds.has(recipeId));
  const recipeOwned = (record: ExportRecord) => recipeIncluded(record.recipe_id);

  const records = Object.fromEntries(
    exportTableNames.map((table) => [table, []]),
  ) as unknown as PortableData['records'];
  records.publications = importedPublications;
  records.recipes = importedRecipes;
  records.ingredients = ingredients.imported;
  records.recipe_picklist_values = picklists.imported;
  records.tags = tags.imported;
  records.tag_set_preferences =
    scope.type === 'database' ? incoming.records.tag_set_preferences : [];
  records.recipe_time_entries = incoming.records.recipe_time_entries
    .filter(recipeOwned)
    .map((record) => {
      const id = createId();
      idMappings.recipe_time_entries.set(String(record.id), id);
      return {
        ...record,
        id,
        recipe_id: mappedId('recipes', record.recipe_id, 'recipe'),
        time_type_id: mappedId('recipe_picklist_values', record.time_type_id, 'time type'),
      };
    });
  records.explorer_state = incoming.records.explorer_state.flatMap((record) => {
    const contextKey = record.context_key;
    const contextMatch =
      typeof contextKey === 'string'
        ? /^publication-recipes:([0-9a-f-]{36})$/i.exec(contextKey)
        : null;
    if (contextMatch && !idMappings.publications.has(contextMatch[1])) return [];
    const state = record.state;
    const mappedState =
      state !== null && typeof state === 'object' && !Array.isArray(state)
        ? {
            ...(state as Record<string, unknown>),
            filters: Array.isArray((state as Record<string, unknown>).filters)
              ? ((state as Record<string, unknown>).filters as unknown[]).map((filter) => {
                  if (filter === null || typeof filter !== 'object' || Array.isArray(filter)) {
                    return filter;
                  }
                  const filterRecord = filter as Record<string, unknown>;
                  return filterRecord.field === 'publication_id'
                    ? {
                        ...filterRecord,
                        value: mapExplorerPublicationId(filterRecord.value),
                        value_to: mapExplorerPublicationId(filterRecord.value_to),
                      }
                    : filterRecord;
                })
              : (state as Record<string, unknown>).filters,
          }
        : state;
    return [
      {
        ...record,
        context_key: contextMatch
          ? `publication-recipes:${mappedId('publications', contextMatch[1], 'publication')}`
          : contextKey,
        state: mappedState,
      },
    ];
  });
  records.ingredient_densities = incoming.records.ingredient_densities.flatMap((record) => {
    const ingredientId = mappedId('ingredients', record.ingredient_id, 'ingredient');
    if (typeof ingredientId === 'string' && reusedDensities.has(ingredientId)) {
      reusedDensityIngredientIds.push(ingredientId);
      return [];
    }
    return [{ ...record, ingredient_id: ingredientId }];
  });
  records.ingredient_nutrition_profiles = incoming.records.ingredient_nutrition_profiles.flatMap(
    (record) => {
      const ingredientId = mappedId('ingredients', record.ingredient_id, 'ingredient');
      if (typeof ingredientId === 'string' && reusedNutritionProfiles.has(ingredientId)) return [];
      return [{ ...record, ingredient_id: ingredientId }];
    },
  );
  records.ingredient_measure_equivalents = incoming.records.ingredient_measure_equivalents.flatMap(
    (record) => {
      const ingredientId = mappedId('ingredients', record.ingredient_id, 'ingredient');
      if (typeof ingredientId === 'string' && reusedMeasureEquivalents.has(ingredientId)) return [];
      return [
        {
          ...record,
          ingredient_id: ingredientId,
          picklist_value_id:
            record.picklist_value_id === null
              ? null
              : mappedId('recipe_picklist_values', record.picklist_value_id, 'Things unit'),
        },
      ];
    },
  );
  records.recipe_picklist_assignments = incoming.records.recipe_picklist_assignments
    .filter((record) => recipeIncluded(record.recipe_id))
    .map((record) => ({
      ...record,
      recipe_id: mappedId('recipes', record.recipe_id, 'recipe'),
      picklist_value_id: mappedId('recipe_picklist_values', record.picklist_value_id, 'picklist'),
    }));
  records.recipe_ingredient_sets = incoming.records.recipe_ingredient_sets
    .filter((record) => recipeIncluded(record.recipe_id))
    .map((record) => ({
      ...record,
      id: mappedId('recipe_ingredient_sets', record.id, 'ingredient set'),
      recipe_id: mappedId('recipes', record.recipe_id, 'recipe'),
    }));
  records.recipe_ingredients = incoming.records.recipe_ingredients
    .filter(recipeOwned)
    .map((record) => ({
      ...record,
      id: mappedId('recipe_ingredients', record.id, 'recipe ingredient'),
      recipe_id: mappedId('recipes', record.recipe_id, 'recipe'),
      ingredient_id: mappedId('ingredients', record.ingredient_id, 'ingredient'),
      linked_recipe_id: mapIngredientRecipeLink(record.linked_recipe_id),
      ingredient_set_id: mappedId(
        'recipe_ingredient_sets',
        record.ingredient_set_id,
        'ingredient set',
      ),
    }));
  records.recipes = records.recipes.map((recipe) => {
    if (
      recipe.prep_ahead_markdown !== undefined &&
      typeof recipe.prep_ahead_markdown !== 'string'
    ) {
      throw new Error('The import plan cannot resolve Pre-recipe Prep content.');
    }
    const prepAheadMarkdown =
      typeof recipe.prep_ahead_markdown === 'string' ? recipe.prep_ahead_markdown : '';
    return {
      ...recipe,
      prep_ahead_markdown: remapIngredientMentions(prepAheadMarkdown, (sourceId) => {
        const remappedId = mappedId('recipe_ingredients', sourceId, 'recipe ingredient');
        if (typeof remappedId !== 'string') {
          throw new Error('The import plan cannot resolve a recipe ingredient reference.');
        }
        return remappedId;
      }),
    };
  });
  records.recipe_ingredient_measurements = incoming.records.recipe_ingredient_measurements
    .filter((record) => {
      const sourceIngredient = incoming.records.recipe_ingredients.find(
        (ingredient) => ingredient.id === record.recipe_ingredient_id,
      );
      return sourceIngredient !== undefined && recipeOwned(sourceIngredient);
    })
    .map((record) => ({
      ...record,
      id: mappedId('recipe_ingredient_measurements', record.id, 'measurement'),
      recipe_ingredient_id: mappedId(
        'recipe_ingredients',
        record.recipe_ingredient_id,
        'recipe ingredient',
      ),
      picklist_value_id:
        record.picklist_value_id === null
          ? null
          : mappedId('recipe_picklist_values', record.picklist_value_id, 'picklist'),
    }));
  records.recipe_steps = incoming.records.recipe_steps.filter(recipeOwned).map((record) => {
    if (typeof record.content_markdown !== 'string') {
      throw new Error('The import plan cannot resolve recipe step content.');
    }
    return {
      ...record,
      id: mappedId('recipe_steps', record.id, 'recipe step'),
      recipe_id: mappedId('recipes', record.recipe_id, 'recipe'),
      content_markdown: record.content_markdown.replace(
        /\[\[ingredient:([0-9a-f-]{36})(?::([12]))?(\|[^\]\r\n]+\]\])/gi,
        (_marker: string, sourceId: string, portionOrdinal: string | undefined, suffix: string) =>
          `[[ingredient:${mappedId('recipe_ingredients', sourceId, 'recipe ingredient')}${portionOrdinal ? `:${portionOrdinal}` : ''}${suffix}`,
      ),
    };
  });
  records.recipe_step_mentions = incoming.records.recipe_step_mentions
    .filter(recipeOwned)
    .map((record) => ({
      ...record,
      id: mappedId('recipe_step_mentions', record.id, 'recipe mention'),
      recipe_id: mappedId('recipes', record.recipe_id, 'recipe'),
      recipe_step_id: mappedId('recipe_steps', record.recipe_step_id, 'recipe step'),
      recipe_ingredient_id: mappedId(
        'recipe_ingredients',
        record.recipe_ingredient_id,
        'recipe ingredient',
      ),
    }));
  records.recipe_site_listings = [];
  records.recipe_pairings = incoming.records.recipe_pairings
    .filter((record) => recipeIncluded(record.source_recipe_id))
    .map((record) => ({
      ...record,
      id: mappedId('recipe_pairings', record.id, 'recipe pairing'),
      source_recipe_id: mappedId('recipes', record.source_recipe_id, 'recipe'),
      linked_recipe_id: mapRecipeLink(record.linked_recipe_id, record.display_text),
    }));
  const existingProtectedReferences = rowsFrom(existing, 'recipe_references').filter(
    (reference) => reference.is_protected_source === true,
  );
  records.recipe_references = incoming.records.recipe_references
    .filter(recipeOwned)
    .flatMap((record) => {
      const recipeId = mappedId('recipes', record.recipe_id, 'recipe');
      if (record.is_protected_source === true) {
        const sourcePublicId = String(record.source_public_id).toLocaleLowerCase();
        const existingReference = existingProtectedReferences.find(
          (reference) =>
            String(reference.recipe_id) === String(recipeId) &&
            String(reference.source_public_id ?? '').toLocaleLowerCase() === sourcePublicId,
        );
        if (existingReference) {
          return [{ ...existingReference }];
        }
      }

      return [
        {
          ...record,
          id: mappedId('recipe_references', record.id, 'recipe reference'),
          recipe_id: recipeId,
          publication_id:
            record.publication_id === null
              ? null
              : (idMappings.publications.get(String(record.publication_id)) ?? null),
          linked_recipe_id:
            record.linked_recipe_id === null
              ? null
              : mapRecipeLink(record.linked_recipe_id, record.display_text),
        },
      ];
    });
  const plannedRecipeIds = new Set(records.recipes.map((recipe) => String(recipe.id)));
  const plannedProtectedSources = new Set(
    records.recipe_references
      .filter((reference) => reference.is_protected_source === true)
      .map(
        (reference) =>
          `${String(reference.recipe_id)}:${String(reference.source_public_id).toLocaleLowerCase()}`,
      ),
  );
  for (const reference of existingProtectedReferences) {
    const key = `${String(reference.recipe_id)}:${String(reference.source_public_id).toLocaleLowerCase()}`;
    if (plannedRecipeIds.has(String(reference.recipe_id)) && !plannedProtectedSources.has(key)) {
      records.recipe_references.push({ ...reference });
      plannedProtectedSources.add(key);
    }
  }
  const nextReferencePosition = new Map<string, number>();
  for (const reference of records.recipe_references) {
    const recipeId = String(reference.recipe_id);
    const position = Number(reference.position);
    nextReferencePosition.set(
      recipeId,
      Math.max(nextReferencePosition.get(recipeId) ?? -1, position),
    );
  }
  for (const listing of incoming.records.recipe_site_listings.filter(recipeOwned)) {
    const recipeId = String(mappedId('recipes', listing.recipe_id, 'recipe'));
    const position = (nextReferencePosition.get(recipeId) ?? -1) + 1;
    records.recipe_references.push({
      id: createId(),
      recipe_id: recipeId,
      reference_type: 'external_url',
      publication_id: null,
      display_text: listing.recipe_url,
      url: listing.recipe_url,
      position,
      linked_recipe_id: null,
    });
    nextReferencePosition.set(recipeId, position);
  }
  for (const reference of locationReferences) {
    const recipeId = String(reference.recipe_id);
    if (
      records.recipe_references.some(
        (existingReference) =>
          existingReference.recipe_id === recipeId &&
          existingReference.reference_type === reference.reference_type &&
          (reference.reference_type === 'external_url'
            ? existingReference.url === reference.url
            : existingReference.display_text === reference.display_text),
      )
    )
      continue;
    const position = (nextReferencePosition.get(recipeId) ?? -1) + 1;
    records.recipe_references.push({ ...reference, id: createId(), position });
    nextReferencePosition.set(recipeId, position);
  }
  records.recipe_tags = incoming.records.recipe_tags
    .filter((record) => recipeIncluded(record.recipe_id))
    .map((record) => ({
      ...record,
      recipe_id: mappedId('recipes', record.recipe_id, 'recipe'),
      tag_id: mappedId('tags', record.tag_id, 'tag'),
    }));
  records.publication_tags = incoming.records.publication_tags
    .filter((record) => !keptPublicationIds.has(String(record.publication_id)))
    .map((record) => ({
      ...record,
      publication_id: mappedId('publications', record.publication_id, 'publication'),
      tag_id: mappedId('tags', record.tag_id, 'tag'),
    }));
  records.media_assets = incoming.records.media_assets.flatMap((record) => {
    if (
      (record.recipe_id && !recipeIncluded(record.recipe_id)) ||
      (record.publication_id && keptPublicationIds.has(String(record.publication_id)))
    ) {
      return [];
    }
    const id = createId();
    idMappings.media_assets.set(String(record.id), id);
    return [
      {
        ...record,
        id,
        recipe_id:
          record.recipe_id === null ? null : mappedId('recipes', record.recipe_id, 'recipe'),
        publication_id:
          record.publication_id === null
            ? null
            : mappedId('publications', record.publication_id, 'publication'),
      },
    ];
  });
  records.recipe_steps = records.recipe_steps.map((record) => {
    if (typeof record.content_markdown !== 'string') {
      throw new Error('The import plan cannot resolve recipe step content.');
    }
    const markerCount = [...record.content_markdown.matchAll(/\[\[photo:/giu)].length;
    const photoPattern = /\[\[photo:([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\]\]/giu;
    const references = [...record.content_markdown.matchAll(photoPattern)];
    if (markerCount !== references.length) {
      throw new Error('The import plan contains an invalid photo reference.');
    }
    return {
      ...record,
      content_markdown: record.content_markdown.replace(
        photoPattern,
        (_marker: string, sourceId: string) =>
          `[[photo:${mappedId('media_assets', sourceId, 'photo asset')}]]`,
      ),
    };
  });

  return {
    records,
    replaceRecipeIds,
    replacePublicationIds,
    reusedCatalogRecords,
    tagTypeChanges: [...tags.changes.values()],
    reusedDensityIngredientIds,
    idMappings,
  };
}

export function planDatabaseImport(
  incoming: PortableData,
  existing: ExistingRecords,
  choices: ImportChoices,
  createId: () => string = randomUUID,
): ImportPlan {
  if (incoming.scope.type !== 'database') {
    throw new Error('Only database exports can be planned here.');
  }
  return planImport(incoming, existing, choices, createId);
}
