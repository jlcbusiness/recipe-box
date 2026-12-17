import { describe, expect, it } from 'vitest';
import {
  type ExportRecord,
  exportTableNames,
  type PortableData,
} from '../../src/lib/exports/rules';
import { planDatabaseImport, planImport } from '../../src/lib/imports/planning';
import { findImportMatches } from '../../src/lib/imports/rules';

const sourcePublicationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const sourceRecipeId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const destinationPublicationId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const destinationRecipeId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const newPublicationId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const newRecipeId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const newStepId = '11111111-1111-4111-8111-111111111111';
const externalSourceRecipeId = '22222222-2222-4222-8222-222222222222';
const externalDestinationRecipeId = '33333333-3333-4333-8333-333333333333';
const externalSourcePublicationId = '44444444-4444-4444-8444-444444444444';
const newPairingId = '55555555-5555-4555-8555-555555555555';
const newReferenceId = '66666666-6666-4666-8666-666666666666';
const sourcePublicId = '77777777-7777-4777-8777-777777777777';

function emptyData(): PortableData {
  return {
    format: 'recipe-box-data',
    schema_version: 3,
    scope: { type: 'database' },
    account_preferences: {},
    records: Object.fromEntries(
      exportTableNames.map((table) => [table, []]),
    ) as unknown as PortableData['records'],
  };
}

function createInput() {
  const data = emptyData();
  data.records.publications = [
    { id: sourcePublicationId, publication_type: 'book', name: 'Baking Annual' },
  ];
  data.records.recipes = [
    {
      id: sourceRecipeId,
      publication_id: sourcePublicationId,
      name: 'Lemon cake',
      makes_quantity: 2,
      makes_thing: 'baby cakes',
    },
  ];
  data.records.recipe_steps = [
    {
      id: '22222222-2222-4222-8222-222222222222',
      recipe_id: sourceRecipeId,
      position: 0,
      content_markdown: 'Bake.',
      plain_text: 'Bake.',
    },
  ];
  const existing: {
    publications: ExportRecord[];
    recipes: ExportRecord[];
    recipe_references: ExportRecord[];
  } = {
    publications: [
      { id: destinationPublicationId, publication_type: 'book', name: 'Baking Annual' },
    ],
    recipes: [
      {
        id: destinationRecipeId,
        publication_id: destinationPublicationId,
        name: 'Lemon cake',
      },
    ],
    recipe_references: [] as PortableData['records']['recipe_references'],
  };
  return { data, existing };
}

describe('database import planning', () => {
  it('reports account-wide recipe and publication assignment counts for tag type changes', () => {
    const data = emptyData();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    data.records.recipes = [{ id: sourceRecipeId, publication_id: null, name: 'Lemon cake' }];
    data.records.tags = [{ id: 'source-basil', name: 'Basil', tag_type: 'food_type' }];
    data.records.recipe_tags = [{ recipe_id: sourceRecipeId, tag_id: 'source-basil' }];
    const existing = {
      publications: [],
      recipes: [
        { id: destinationRecipeId, publication_id: null, name: 'Lemon cake' },
        { id: externalDestinationRecipeId, publication_id: null, name: 'Soup' },
      ],
      tags: [{ id: 'local-basil', name: 'Basil', tag_type: 'cuisine' }],
      recipe_tags: [
        { recipe_id: destinationRecipeId, tag_id: 'local-basil' },
        { recipe_id: externalDestinationRecipeId, tag_id: 'local-basil' },
      ],
      publication_tags: [{ publication_id: destinationPublicationId, tag_id: 'local-basil' }],
      recipe_references: [],
    };

    const plan = planImport(
      data,
      existing,
      { [`recipe:${sourceRecipeId}`]: { action: 'duplicate', targetId: destinationRecipeId } },
      () => newRecipeId,
    );

    expect(plan).toMatchObject({
      tagTypeChanges: [
        {
          tagId: 'local-basil',
          tagName: 'Basil',
          previousType: 'cuisine',
          nextType: 'food_type',
          recipeAssignmentCount: 2,
          publicationAssignmentCount: 1,
        },
      ],
    });
  });

  it('does not reclassify a typed tag from an ordinary incoming tag', () => {
    const { data, existing } = createInput();
    data.records.tags = [{ id: 'source-basil', name: 'Basil', tag_type: 'ordinary' }];
    data.records.recipe_tags = [{ recipe_id: sourceRecipeId, tag_id: 'source-basil' }];
    const expandedExisting = {
      ...existing,
      tags: [{ id: 'local-basil', name: 'Basil', tag_type: 'food_type' }],
      recipe_tags: [],
    };

    const plan = planImport(
      data,
      expandedExisting,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'keep',
          targetId: destinationPublicationId,
        },
        [`recipe:${sourceRecipeId}`]: { action: 'duplicate', targetId: destinationRecipeId },
      },
      () => newRecipeId,
    );

    expect(plan.tagTypeChanges).toEqual([]);
    expect(plan.records.tags).toEqual([]);
    expect(plan.records.recipe_tags[0].tag_id).toBe('local-basil');
  });

  it('ignores tag type changes owned only by kept recipes', () => {
    const { data, existing } = createInput();
    data.records.tags = [{ id: 'source-basil', name: 'Basil', tag_type: 'food_type' }];
    data.records.recipe_tags = [{ recipe_id: sourceRecipeId, tag_id: 'source-basil' }];
    const expandedExisting = {
      ...existing,
      tags: [{ id: 'local-basil', name: 'Basil', tag_type: 'cuisine' }],
      recipe_tags: [{ recipe_id: destinationRecipeId, tag_id: 'local-basil' }],
    };

    const plan = planImport(
      data,
      expandedExisting,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'keep',
          targetId: destinationPublicationId,
        },
        [`recipe:${sourceRecipeId}`]: { action: 'keep', targetId: destinationRecipeId },
      },
      () => newRecipeId,
    );

    expect(plan.tagTypeChanges).toEqual([]);
    expect(plan.records.tags).toEqual([]);
    expect(plan.records.recipe_tags).toEqual([]);
  });

  it.each(['create', 'duplicate', 'replace'] as const)(
    'preserves the Site URL as a reference when %s imports target Recipe Tin',
    (action) => {
      const { data, existing } = createInput();
      data.scope = { type: 'recipe', id: sourceRecipeId };
      data.records.publications[0].publication_type = 'site';
      data.records.recipes[0].recipe_url = 'https://example.test/recipe';
      existing.publications[0].publication_type = 'site';
      const tinId = externalSourcePublicationId;
      existing.publications.push({ id: tinId, publication_type: 'collection', name: 'Recipe Tin' });
      if (action === 'create') existing.recipes = [];
      if (action === 'replace') existing.recipes[0].publication_id = tinId;
      const plan = planImport(
        data,
        existing,
        action === 'create'
          ? {}
          : {
              [`recipe:${sourceRecipeId}`]: { action, targetId: destinationRecipeId },
            },
        () => newRecipeId,
        { destinationPublicationIds: { [sourceRecipeId]: tinId } },
      );
      expect(plan.records.recipes[0].recipe_url).toBeNull();
      expect(plan.records.recipe_references).toContainEqual(
        expect.objectContaining({
          recipe_id: plan.records.recipes[0].id,
          reference_type: 'external_url',
          url: 'https://example.test/recipe',
        }),
      );
    },
  );

  it('preserves an incompatible printed location as a citation when assigning a Site', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    data.records.recipes[0].publication_page = '42';
    existing.recipes = [];
    existing.publications.push({
      id: externalSourcePublicationId,
      publication_type: 'site',
      name: 'Destination',
    });
    const plan = planImport(data, existing, {}, () => newRecipeId, {
      destinationPublicationIds: { [sourceRecipeId]: externalSourcePublicationId },
    });
    expect(plan.records.recipes[0].publication_page).toBeNull();
    expect(plan.records.recipe_references).toContainEqual(
      expect.objectContaining({
        reference_type: 'printed_citation',
        display_text: 'Baking Annual: 42',
      }),
    );
  });

  it('retains compatible source locations when assigning a Magazine', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    data.records.publications[0].publication_type = 'magazine';
    data.records.recipes[0].publication_page = 'Issue 4, page 42';
    data.records.recipes[0].recipe_url = 'https://example.test/recipe';
    existing.recipes = [];
    existing.publications[0].publication_type = 'magazine';
    const plan = planImport(data, existing, {}, () => newRecipeId, {
      destinationPublicationIds: { [sourceRecipeId]: destinationPublicationId },
    });
    expect(plan.records.recipes[0]).toMatchObject({
      publication_page: 'Issue 4, page 42',
      recipe_url: 'https://example.test/recipe',
    });
    expect(plan.records.recipe_references).toEqual([]);
  });

  it('does not duplicate an imported reference for an incompatible source URL', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    data.records.publications[0].publication_type = 'site';
    data.records.recipes[0].recipe_url = 'https://example.test/recipe';
    data.records.recipe_references = [
      {
        id: newReferenceId,
        recipe_id: sourceRecipeId,
        reference_type: 'external_url',
        publication_id: null,
        linked_recipe_id: null,
        display_text: 'Stovetop Chicken & Broccoli Casserole',
        url: 'https://example.test/recipe',
        position: 0,
      },
    ];
    existing.recipes = [];
    existing.publications[0].publication_type = 'collection';
    const plan = planImport(data, existing, {}, () => newRecipeId, {
      destinationPublicationIds: { [sourceRecipeId]: destinationPublicationId },
    });
    expect(plan.records.recipe_references).toHaveLength(1);
    expect(plan.records.recipe_references[0].display_text).toBe(
      'Stovetop Chicken & Broccoli Casserole',
    );
  });
  it('requires an explicit choice for every matched root', () => {
    const { data, existing } = createInput();

    expect(() => planDatabaseImport(data, existing, {})).toThrow(/match|choice/i);
  });

  it('duplicates a matched publication with a fresh graph under its new ID', () => {
    const { data, existing } = createInput();
    const generatedIds = [newPublicationId, newRecipeId, newStepId];
    const plan = planDatabaseImport(
      data,
      existing,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'duplicate',
          targetId: destinationPublicationId,
        },
      },
      () => generatedIds.shift() ?? newStepId,
    );

    expect(plan.records.publications).toEqual([
      { id: newPublicationId, publication_type: 'book', name: 'Baking Annual (Imported)' },
    ]);
    expect(plan.records.recipes).toEqual([
      {
        id: newRecipeId,
        publication_id: newPublicationId,
        name: 'Lemon cake',
        food_type_id: undefined,
        verdict_id: undefined,
        enthusiasm_id: undefined,
        makes_quantity: 2,
        makes_thing: 'baby cakes',
        prep_ahead_markdown: '',
        saved_from_public_id: null,
        is_private: true,
      },
    ]);
    expect(plan.records.recipe_steps).toEqual([
      {
        id: newStepId,
        recipe_id: newRecipeId,
        position: 0,
        content_markdown: 'Bake.',
        plain_text: 'Bake.',
      },
    ]);
  });

  it('duplicates a recipe under the explicitly resolved existing publication', () => {
    const { data, existing } = createInput();
    const generatedIds = [newRecipeId, newStepId];
    const plan = planDatabaseImport(
      data,
      existing,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'replace',
          targetId: destinationPublicationId,
        },
        [`recipe:${sourceRecipeId}`]: {
          action: 'duplicate',
          targetId: destinationRecipeId,
        },
      },
      () => generatedIds.shift() ?? newStepId,
    );

    expect(plan.records.recipes[0]).toMatchObject({
      id: newRecipeId,
      publication_id: destinationPublicationId,
      name: 'Lemon cake (Imported)',
      makes_quantity: 2,
      makes_thing: 'baby cakes',
    });
  });

  it('preserves existing Made values when replacing from a pre-version-16 bundle', () => {
    const { data, existing } = createInput();
    data.schema_version = 15;
    Object.assign(data.records.recipes[0], { state: 'tried' });
    Object.assign(existing.recipes[0], {
      state: 'tried',
      made_count: 8,
      last_made_at: '2026-03-08T09:59:59.000Z',
    });

    const plan = planDatabaseImport(data, existing, {
      [`publication:${sourcePublicationId}`]: {
        action: 'replace',
        targetId: destinationPublicationId,
      },
      [`recipe:${sourceRecipeId}`]: {
        action: 'replace',
        targetId: destinationRecipeId,
      },
    });

    expect(plan.records.recipes[0]).toMatchObject({
      made_count: 8,
      last_made_at: '2026-03-08T09:59:59.000Z',
    });
  });

  it('resets Made and Tried-only metadata when duplicating a Tried recipe', () => {
    const { data, existing } = createInput();
    const generatedIds = [newRecipeId, newStepId];
    data.records.recipe_picklist_values = [
      {
        id: '88888888-8888-4888-8888-888888888888',
        category: 'verdict',
        value: 'Favorite',
      },
      {
        id: '99999999-9999-4999-8999-999999999999',
        category: 'enthusiasm',
        value: 'Absolutely',
      },
    ];
    Object.assign(data.records.recipes[0], {
      state: 'tried',
      made_count: 7,
      last_made_at: '2026-03-08T09:59:59.000Z',
      verdict_id: '88888888-8888-4888-8888-888888888888',
      enthusiasm_id: '99999999-9999-4999-8999-999999999999',
      occasion_details: 'Birthday',
      reason: 'Too much effort',
    });

    const plan = planDatabaseImport(
      data,
      existing,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'replace',
          targetId: destinationPublicationId,
        },
        [`recipe:${sourceRecipeId}`]: {
          action: 'duplicate',
          targetId: destinationRecipeId,
        },
      },
      () => generatedIds.shift() ?? newStepId,
    );

    expect(plan.records.recipes[0]).toMatchObject({
      state: 'want_to_try',
      made_count: 0,
      last_made_at: null,
      verdict_id: null,
      enthusiasm_id: null,
      occasion_details: null,
      reason: null,
    });
  });

  it('preserves matched root IDs on Replace and skips the graph on Keep Existing', () => {
    const { data, existing } = createInput();
    const replacePlan = planDatabaseImport(
      data,
      existing,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'replace',
          targetId: destinationPublicationId,
        },
        [`recipe:${sourceRecipeId}`]: {
          action: 'replace',
          targetId: destinationRecipeId,
        },
      },
      () => newStepId,
    );
    const keepPlan = planDatabaseImport(data, existing, {
      [`publication:${sourcePublicationId}`]: {
        action: 'keep',
        targetId: destinationPublicationId,
      },
      [`recipe:${sourceRecipeId}`]: { action: 'keep', targetId: destinationRecipeId },
    });

    expect(replacePlan.records.publications[0].id).toBe(destinationPublicationId);
    expect(replacePlan.records.recipes[0].id).toBe(destinationRecipeId);
    expect(replacePlan.replacePublicationIds).toEqual([destinationPublicationId]);
    expect(replacePlan.replaceRecipeIds).toEqual([destinationRecipeId]);
    expect(keepPlan.records.publications).toEqual([]);
    expect(keepPlan.records.recipes).toEqual([]);
    expect(keepPlan.records.recipe_steps).toEqual([]);
  });

  it('rejects a choice targeting a record that is not a current match', () => {
    const { data, existing } = createInput();

    expect(() =>
      planDatabaseImport(data, existing, {
        [`publication:${sourcePublicationId}`]: {
          action: 'replace',
          targetId: '99999999-9999-4999-8999-999999999999',
        },
      }),
    ).toThrow(/match|choice/i);
  });

  it('remaps recipe picklist references to newly allocated destination IDs', () => {
    const { data, existing } = createInput();
    const sourceFoodTypeId = '10101010-1010-4010-8010-101010101010';
    const sourceVerdictId = '20202020-2020-4020-8020-202020202020';
    const sourceEnthusiasmId = '30303030-3030-4030-8030-303030303030';
    const sourceTimeTypeId = '40404040-4040-4040-8040-404040404040';
    const sourceTimeEntryId = '50505050-5050-4050-8050-505050505050';
    data.records.recipe_picklist_values = [
      { id: sourceFoodTypeId, category: 'food_type', value: 'Casserole' },
      { id: sourceVerdictId, category: 'verdict', value: 'Favorite' },
      { id: sourceEnthusiasmId, category: 'enthusiasm', value: 'Absolutely' },
      { id: sourceTimeTypeId, category: 'time_type', value: 'Ferment' },
    ];
    data.records.recipe_time_entries = [
      {
        id: sourceTimeEntryId,
        recipe_id: sourceRecipeId,
        time_type_id: sourceTimeTypeId,
        minutes: 25,
        position: 0,
      },
    ];
    Object.assign(data.records.recipes[0], {
      food_type_id: sourceFoodTypeId,
      verdict_id: sourceVerdictId,
      enthusiasm_id: sourceEnthusiasmId,
    });

    const plan = planDatabaseImport(data, existing, {
      [`publication:${sourcePublicationId}`]: {
        action: 'replace',
        targetId: destinationPublicationId,
      },
      [`recipe:${sourceRecipeId}`]: { action: 'replace', targetId: destinationRecipeId },
    });
    const recipe = plan.records.recipes[0];

    expect(recipe.food_type_id).toBe(plan.idMappings.recipe_picklist_values.get(sourceFoodTypeId));
    expect(recipe.verdict_id).toBe(plan.idMappings.recipe_picklist_values.get(sourceVerdictId));
    expect(recipe.enthusiasm_id).toBe(
      plan.idMappings.recipe_picklist_values.get(sourceEnthusiasmId),
    );
    expect(plan.records.recipe_picklist_values.map((record) => record.id)).toEqual([
      recipe.food_type_id,
      recipe.verdict_id,
      recipe.enthusiasm_id,
      plan.idMappings.recipe_picklist_values.get(sourceTimeTypeId),
    ]);
    expect(plan.records.recipe_time_entries[0]).toMatchObject({
      id: plan.idMappings.recipe_time_entries.get(sourceTimeEntryId),
      recipe_id: destinationRecipeId,
      time_type_id: plan.idMappings.recipe_picklist_values.get(sourceTimeTypeId),
      minutes: 25,
      position: 0,
    });
  });

  it('maps media assets to fresh destination IDs while keeping parent links', () => {
    const { data, existing } = createInput();
    const sourceAssetId = '33333333-3333-4333-8333-333333333333';
    data.records.recipe_steps[0].content_markdown = `Turn it. [[photo:${sourceAssetId}]]-200`;
    data.records.media_assets = [
      {
        id: sourceAssetId,
        recipe_id: sourceRecipeId,
        publication_id: null,
        asset_type: 'recipe_photo',
        status: 'ready',
        full_path: `images/${sourceAssetId}/full.webp`,
        thumbnail_path: `images/${sourceAssetId}/thumbnail.webp`,
        content_type: 'image/webp',
        byte_size: 12,
        width: 10,
        height: 10,
        crop: { left: 0.1, top: 0.2, width: 0.7, height: 0.6 },
      },
    ];
    const generatedIds = [
      '44444444-4444-4444-8444-444444444444',
      '55555555-5555-4555-8555-555555555555',
      '66666666-6666-4666-8666-666666666666',
      '77777777-7777-4777-8777-777777777777',
    ];
    const plan = planDatabaseImport(
      data,
      existing,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'replace',
          targetId: destinationPublicationId,
        },
        [`recipe:${sourceRecipeId}`]: { action: 'replace', targetId: destinationRecipeId },
      },
      () => generatedIds.shift() ?? newStepId,
    );

    expect(plan.idMappings.media_assets.get(sourceAssetId)).toBe(
      '55555555-5555-4555-8555-555555555555',
    );
    expect(plan.records.media_assets[0]).toMatchObject({
      id: '55555555-5555-4555-8555-555555555555',
      recipe_id: destinationRecipeId,
      crop: { left: 0.1, top: 0.2, width: 0.7, height: 0.6 },
    });
    expect(plan.records.recipe_steps[0].content_markdown).toBe(
      'Turn it. [[photo:55555555-5555-4555-8555-555555555555]]-200',
    );
  });

  it('rewrites ingredient mention IDs in steps and pre-instructions', () => {
    const { data, existing } = createInput();
    const sourceIngredientId = '88888888-8888-4888-8888-888888888888';
    const sourceRecipeIngredientId = '99999999-9999-4999-8999-999999999999';
    data.records.ingredients = [{ id: sourceIngredientId, name: 'Lemon', sort_order: 0 }];
    data.records.recipe_ingredients = [
      {
        id: sourceRecipeIngredientId,
        recipe_id: sourceRecipeId,
        ingredient_id: sourceIngredientId,
        position: 0,
        is_main: true,
        detail: '',
        preparation: '',
      },
    ];
    data.records.recipe_ingredients[0].portion_one_ratio = 0.5;
    data.records.recipes[0].prep_ahead_markdown = `Soak [[ingredient:${sourceRecipeIngredientId}|Lemon]] for =8 hours=.`;
    data.records.recipe_steps[0].content_markdown = `Add [[ingredient:${sourceRecipeIngredientId}:2|Lemon]].`;
    data.records.recipe_step_mentions = [
      {
        id: 'aaaaaaaa-bbbb-4aaa-8aaa-aaaaaaaaaaaa',
        recipe_id: sourceRecipeId,
        recipe_step_id: data.records.recipe_steps[0].id,
        recipe_ingredient_id: sourceRecipeIngredientId,
        position: 0,
        portion_ordinal: 2,
      },
    ];
    const plan = planDatabaseImport(
      data,
      existing,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'replace',
          targetId: destinationPublicationId,
        },
        [`recipe:${sourceRecipeId}`]: { action: 'replace', targetId: destinationRecipeId },
      },
      () => 'aaaaaaaa-bbbb-4aaa-8aaa-aaaaaaaaaaaa',
    );

    expect(plan.records.recipe_steps[0].content_markdown).toBe(
      `Add [[ingredient:${plan.idMappings.recipe_ingredients.get(sourceRecipeIngredientId)}:2|Lemon]].`,
    );
    expect(plan.records.recipe_steps[0].content_markdown).not.toContain(sourceRecipeIngredientId);
    expect(plan.records.recipes[0].prep_ahead_markdown).toBe(
      `Soak [[ingredient:${plan.idMappings.recipe_ingredients.get(sourceRecipeIngredientId)}|Lemon]] for =8 hours=.`,
    );
    expect(plan.records.recipe_step_mentions[0]).toMatchObject({
      recipe_ingredient_id: plan.idMappings.recipe_ingredients.get(sourceRecipeIngredientId),
      portion_ordinal: 2,
    });
  });

  it('remaps ingredient sets and row membership with the destination recipe graph', () => {
    const { data, existing } = createInput();
    const sourceSetId = '77777777-7777-4777-8777-777777777777';
    const sourceIngredientId = '88888888-8888-4888-8888-888888888888';
    const sourceIngredientRowId = '99999999-9999-4999-8999-999999999999';
    data.records.recipe_ingredient_sets = [
      { id: sourceSetId, recipe_id: sourceRecipeId, label: 'Main', position: 0 },
    ];
    data.records.ingredients = [{ id: sourceIngredientId, name: 'Lemon', sort_order: 0 }];
    data.records.recipe_ingredients = [
      {
        id: sourceIngredientRowId,
        recipe_id: sourceRecipeId,
        ingredient_id: sourceIngredientId,
        ingredient_set_id: sourceSetId,
        position: 0,
      },
    ];

    let generatedId = 0;
    const plan = planDatabaseImport(
      data,
      existing,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'replace',
          targetId: destinationPublicationId,
        },
        [`recipe:${sourceRecipeId}`]: { action: 'duplicate', targetId: destinationRecipeId },
      },
      () => `aaaaaaaa-bbbb-4aaa-8aaa-${(generatedId++).toString().padStart(12, '0')}`,
    );
    const plannedSet = plan.records.recipe_ingredient_sets[0];
    const plannedIngredient = plan.records.recipe_ingredients[0];
    const plannedRecipeId = plan.idMappings.recipes.get(sourceRecipeId);

    expect(plannedSet.recipe_id).toBe(plannedRecipeId);
    expect(plannedSet.id).toBe(plan.idMappings.recipe_ingredient_sets.get(sourceSetId));
    expect(plannedIngredient.recipe_id).toBe(plannedRecipeId);
    expect(plannedIngredient.ingredient_set_id).toBe(plannedSet.id);
    expect(plannedIngredient.ingredient_set_id).not.toBe(sourceSetId);
  });

  it('remaps linked recipe ingredient IDs when the target is in the imported recipe graph', () => {
    const data = emptyData();
    const targetRecipeId = '77777777-7777-4777-8777-777777777777';
    const sourceRowId = '88888888-8888-4888-8888-888888888888';
    data.records.recipes = [
      { id: sourceRecipeId, name: 'Source recipe' },
      { id: targetRecipeId, name: 'Target recipe' },
    ];
    data.records.recipe_ingredients = [
      {
        id: sourceRowId,
        recipe_id: sourceRecipeId,
        ingredient_id: null,
        linked_recipe_id: targetRecipeId,
        linked_recipe_name: 'Target recipe',
      },
    ];

    let generatedId = 0;
    const plan = planImport(
      data,
      {},
      {},
      () => `aaaaaaaa-bbbb-4aaa-8aaa-${(generatedId++).toString().padStart(12, '0')}`,
    );

    expect(plan.records.recipe_ingredients[0]).toMatchObject({
      recipe_id: plan.idMappings.recipes.get(sourceRecipeId),
      linked_recipe_id: plan.idMappings.recipes.get(targetRecipeId),
      linked_recipe_name: 'Target recipe',
    });
    expect(plan.records.recipe_ingredients[0]?.linked_recipe_id).not.toBe(targetRecipeId);
  });

  it('keeps a single-recipe transfer detached instead of matching a local recipe by name', () => {
    const data = emptyData();
    const incomingTargetId = '77777777-7777-4777-8777-777777777777';
    const existingTargetId = '88888888-8888-4888-8888-888888888888';
    data.scope = { type: 'recipe', id: sourceRecipeId };
    data.records.recipes = [{ id: sourceRecipeId, name: 'Source recipe' }];
    data.records.recipe_ingredients = [
      {
        id: '99999999-9999-4999-8999-999999999999',
        recipe_id: sourceRecipeId,
        ingredient_id: null,
        linked_recipe_id: incomingTargetId,
        linked_recipe_name: 'Same title, different recipe',
      },
    ];

    const plan = planImport(
      data,
      {
        recipes: [
          { id: destinationRecipeId, name: 'Source recipe', trashed_at: null },
          { id: existingTargetId, name: 'Same title, different recipe', trashed_at: null },
        ],
      },
      { [`recipe:${sourceRecipeId}`]: { action: 'duplicate', targetId: destinationRecipeId } },
      () => newRecipeId,
    );

    expect(plan.records.recipe_ingredients[0]).toMatchObject({
      linked_recipe_id: null,
      linked_recipe_name: 'Same title, different recipe',
    });
    expect(plan.records.recipe_ingredients[0]?.linked_recipe_id).not.toBe(existingTargetId);

    const sameAccountDuplicate = planImport(
      data,
      {
        recipes: [
          { id: destinationRecipeId, name: 'Source recipe', trashed_at: null },
          { id: existingTargetId, name: 'Same title, different recipe', trashed_at: null },
        ],
      },
      { [`recipe:${sourceRecipeId}`]: { action: 'duplicate', targetId: destinationRecipeId } },
      () => newRecipeId,
      { preserveExternalRecipeLinks: true },
    );

    expect(sameAccountDuplicate.records.recipe_ingredients[0]).toMatchObject({
      linked_recipe_id: incomingTargetId,
      linked_recipe_name: 'Same title, different recipe',
    });
    expect(sameAccountDuplicate.records.recipe_ingredients[0]?.linked_recipe_id).not.toBe(
      existingTargetId,
    );
  });

  it('remaps publication IDs in explorer contexts and filters', () => {
    const { data, existing } = createInput();
    data.records.explorer_state = [
      {
        context_key: `publication-recipes:${sourcePublicationId}`,
        state: {
          schema_version: '1',
          filters: [{ field: 'publication_id', operator: 'equals', value: sourcePublicationId }],
          sort: 'name',
          direction: 'asc',
          view: 'list',
        },
      },
    ];
    const plan = planDatabaseImport(
      data,
      existing,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'replace',
          targetId: destinationPublicationId,
        },
        [`recipe:${sourceRecipeId}`]: { action: 'replace', targetId: destinationRecipeId },
      },
      () => newStepId,
    );

    expect(plan.records.explorer_state[0]).toMatchObject({
      context_key: `publication-recipes:${destinationPublicationId}`,
      state: {
        filters: [{ field: 'publication_id', operator: 'equals', value: destinationPublicationId }],
      },
    });
  });

  it('skips explorer state whose publication context is absent from the archive', () => {
    const { data, existing } = createInput();
    const stalePublicationId = '77777777-7777-4777-8777-777777777777';
    data.records.explorer_state = [
      {
        context_key: `publication-recipes:${stalePublicationId}`,
        state: { schema_version: '1', filters: [], sort: 'name', direction: 'asc', view: 'list' },
      },
    ];

    const plan = planDatabaseImport(data, existing, {
      [`publication:${sourcePublicationId}`]: {
        action: 'replace',
        targetId: destinationPublicationId,
      },
      [`recipe:${sourceRecipeId}`]: { action: 'replace', targetId: destinationRecipeId },
    });

    expect(plan.records.explorer_state).toEqual([]);
  });

  it('reuses normalized catalog records, keeps local densities, and preserves privacy', () => {
    const { data, existing } = createInput();
    const sourceIngredientId = '88888888-8888-4888-8888-888888888888';
    const localIngredientId = '99999999-9999-4999-8999-999999999999';
    const sourcePicklistId = '12121212-1212-4212-8212-121212121212';
    const localPicklistId = '13131313-1313-4313-8313-131313131313';
    const sourceTagId = '14141414-1414-4414-8414-141414141414';
    const localTagId = '15151515-1515-4515-8515-151515151515';
    const sourceRecipeIngredientId = '16161616-1616-4616-8616-161616161616';
    data.records.recipes[0].is_private = false;
    data.records.ingredients = [{ id: sourceIngredientId, name: 'lemon', sort_order: 0 }];
    data.records.recipe_picklist_values = [
      { id: sourcePicklistId, category: 'meal_type', value: 'Brunch', sort_order: 0 },
    ];
    data.records.tags = [{ id: sourceTagId, name: 'Citrus' }];
    data.records.recipe_ingredients = [
      {
        id: sourceRecipeIngredientId,
        recipe_id: sourceRecipeId,
        ingredient_id: sourceIngredientId,
        position: 0,
      },
    ];
    data.records.recipe_picklist_assignments = [
      {
        recipe_id: sourceRecipeId,
        category: 'meal_type',
        picklist_value_id: sourcePicklistId,
      },
    ];
    data.records.recipe_tags = [{ recipe_id: sourceRecipeId, tag_id: sourceTagId }];
    data.records.ingredient_densities = [
      {
        ingredient_id: sourceIngredientId,
        volume_amount: 1,
        volume_unit_code: 'cup',
        weight_amount: 1,
        weight_unit_code: 'lb',
      },
    ];
    const expandedExisting = {
      ...existing,
      ingredients: [{ id: localIngredientId, name: ' Lemon ' }],
      recipe_picklist_values: [{ id: localPicklistId, category: 'meal_type', value: 'Brunch' }],
      tags: [{ id: localTagId, name: 'citrus' }],
      ingredient_densities: [{ ingredient_id: localIngredientId }],
    };

    const plan = planDatabaseImport(
      data,
      expandedExisting,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'replace',
          targetId: destinationPublicationId,
        },
        [`recipe:${sourceRecipeId}`]: { action: 'replace', targetId: destinationRecipeId },
      },
      () => 'aaaaaaaa-bbbb-4aaa-8aaa-aaaaaaaaaaaa',
    );

    expect(plan.records.ingredients).toEqual([]);
    expect(plan.records.recipe_picklist_values).toEqual([]);
    expect(plan.records.tags).toEqual([]);
    expect(plan.records.recipes[0].is_private).toBe(false);
    expect(plan.records.recipes[0]).not.toHaveProperty('public_id');
    expect(plan.records.recipe_ingredients[0].ingredient_id).toBe(localIngredientId);
    expect(plan.records.recipe_picklist_assignments[0].picklist_value_id).toBe(localPicklistId);
    expect(plan.records.recipe_tags[0].tag_id).toBe(localTagId);
    expect(plan.records.ingredient_densities).toEqual([]);
    expect(plan.reusedDensityIngredientIds).toEqual([localIngredientId]);
    expect(plan.reusedCatalogRecords).toHaveLength(3);
  });

  it('preserves local nutrition profiles and maps imported Things equivalents', () => {
    const { data, existing } = createInput();
    const sourceIngredientId = '77777777-7777-4777-8777-777777777777';
    const localIngredientId = '88888888-8888-4888-8888-888888888888';
    const sourceThingId = '99999999-9999-4999-8999-999999999999';
    const localThingId = 'abababab-abab-4bab-8bab-abababababab';
    data.records.ingredients = [{ id: sourceIngredientId, name: 'Spinach' }];
    data.records.recipe_picklist_values = [
      {
        id: sourceThingId,
        category: 'informal_unit',
        value: 'bunch',
        display_value: 'bunch',
      },
    ];
    data.records.ingredient_nutrition_profiles = [
      {
        ingredient_id: sourceIngredientId,
        serving_size_amount: 1,
        serving_size_dimension: 'weight',
        serving_size_unit_code: 'oz',
        nutrients: { calories: 12 },
      },
    ];
    data.records.ingredient_measure_equivalents = [
      {
        ingredient_id: sourceIngredientId,
        measurement_type: 'informal',
        picklist_value_id: sourceThingId,
        picklist_value: 'bunch',
        volume_amount: 1,
        volume_unit_code: 'cup',
        weight_amount: null,
        weight_unit_code: null,
      },
    ];
    const existingWithNutrition = {
      ...existing,
      ingredients: [{ id: localIngredientId, name: 'Spinach' }],
      recipe_picklist_values: [
        { id: localThingId, category: 'informal_unit', value: 'bunch', display_value: 'bunch' },
      ],
      ingredient_nutrition_profiles: [{ ingredient_id: localIngredientId }],
      ingredient_measure_equivalents: [],
    };

    const plan = planDatabaseImport(
      data,
      existingWithNutrition,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'replace',
          targetId: destinationPublicationId,
        },
        [`recipe:${sourceRecipeId}`]: { action: 'replace', targetId: destinationRecipeId },
      },
      () => 'cccccccc-dddd-4ccc-8ccc-cccccccccccc',
    );

    expect(plan.records.ingredient_nutrition_profiles).toEqual([]);
    expect(plan.records.ingredient_measure_equivalents).toEqual([
      expect.objectContaining({
        ingredient_id: localIngredientId,
        picklist_value_id: localThingId,
      }),
    ]);
  });
});

describe('scoped import planning', () => {
  it('matches a recipe root by name across destination publications', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    const otherPublicationId = 'abababab-abab-4bab-8bab-abababababab';
    const otherRecipeId = 'bcbcbcbc-bcbc-4cbc-8cbc-bcbcbcbcbcbc';
    existing.publications.push({
      id: 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd',
      publication_type: 'book',
      name: 'Another cookbook',
    });
    existing.recipes[0].id = otherRecipeId;
    existing.recipes[0].publication_id = otherPublicationId;

    const matches = findImportMatches(data, existing);

    expect(matches.find((match) => match.kind === 'recipe')).toEqual({
      kind: 'recipe',
      incomingId: sourceRecipeId,
      existingIds: [otherRecipeId],
    });
  });

  it('keeps a publication root choice independent from its recipe conflicts', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'publication', id: sourcePublicationId };
    const plan = planImport(
      data,
      existing,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'keep',
          targetId: destinationPublicationId,
        },
        [`recipe:${sourceRecipeId}`]: {
          action: 'duplicate',
          targetId: destinationRecipeId,
        },
      },
      () => newRecipeId,
    );

    expect(plan.records.publications).toEqual([]);
    expect(plan.records.recipes).toEqual([
      expect.objectContaining({
        id: newRecipeId,
        publication_id: destinationPublicationId,
        name: 'Lemon cake (Imported)',
      }),
    ]);
  });

  it('replaces matching recipes automatically when a publication is replaced', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'publication', id: sourcePublicationId };
    const plan = planImport(data, existing, {
      [`publication:${sourcePublicationId}`]: {
        action: 'replace',
        targetId: destinationPublicationId,
      },
    });

    expect(plan.records.publications[0].id).toBe(destinationPublicationId);
    expect(plan.records.recipes).toEqual([
      expect.objectContaining({
        id: destinationRecipeId,
        publication_id: destinationPublicationId,
        name: 'Lemon cake',
      }),
    ]);
    expect(plan.replaceRecipeIds).toEqual([destinationRecipeId]);
  });

  it('creates a missing source publication without a separate publication choice', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    existing.publications = [];
    existing.recipes = [];
    const generatedIds = [newPublicationId, newRecipeId, newStepId];

    const plan = planImport(data, existing, {}, () => generatedIds.shift() ?? newStepId);

    expect(plan.records.publications).toEqual([
      expect.objectContaining({ id: newPublicationId, name: 'Baking Annual' }),
    ]);
    expect(plan.records.recipes).toEqual([
      expect.objectContaining({ id: newRecipeId, publication_id: newPublicationId }),
    ]);
    expect(plan.replacePublicationIds).toEqual([]);
  });

  it('creates a new publication when the only same-name publication is in Trash', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'publication', id: sourcePublicationId };
    const trashedExisting = {
      publications: existing.publications.map((publication) => ({
        ...publication,
        trashed_at: '2026-10-15T12:00:00Z',
      })),
      recipes: existing.recipes.map((recipe) => ({
        ...recipe,
        trashed_at: '2026-10-15T12:00:00Z',
      })),
    };
    const generatedIds = [newPublicationId, newRecipeId, newStepId];

    const plan = planImport(data, trashedExisting, {}, () => generatedIds.shift() ?? newStepId);

    expect(plan.records.publications).toEqual([
      expect.objectContaining({ id: newPublicationId, name: 'Baking Annual' }),
    ]);
    expect(plan.records.recipes).toEqual([
      expect.objectContaining({
        id: newRecipeId,
        publication_id: newPublicationId,
        name: 'Lemon cake',
      }),
    ]);
  });

  it('omits an unmatched source publication when recipes choose destinations', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'publication', id: sourcePublicationId };
    existing.publications = [
      { id: destinationPublicationId, publication_type: 'magazine', name: 'Other publication' },
    ];
    existing.recipes = [];

    const plan = planImport(data, existing, {}, () => newRecipeId, {
      omitMissingSourcePublication: true,
      destinationPublicationIds: { [sourceRecipeId]: destinationPublicationId },
    });

    expect(plan.records.publications).toEqual([]);
    expect(plan.records.recipes).toEqual([
      expect.objectContaining({
        id: newRecipeId,
        publication_id: destinationPublicationId,
      }),
    ]);
  });

  it('omits selected recipes and their recipe-owned records', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'publication', id: sourcePublicationId };

    const plan = planImport(
      data,
      existing,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'keep',
          targetId: destinationPublicationId,
        },
      },
      () => newRecipeId,
      { omitRecipeIds: [sourceRecipeId] },
    );

    expect(plan.records.recipes).toEqual([]);
    expect(plan.records.recipe_ingredients).toEqual([]);
    expect(plan.records.recipe_steps).toEqual([]);
    expect(plan.records.recipe_tags).toEqual([]);
  });

  it('links the recipe dependency to an active normalized publication match', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    const plan = planImport(
      data,
      existing,
      { [`recipe:${sourceRecipeId}`]: { action: 'keep', targetId: destinationRecipeId } },
      () => newStepId,
    );

    expect(plan.records.publications).toEqual([]);
    expect(plan.records.recipes).toEqual([]);
    expect(plan.idMappings.publications.get(sourcePublicationId)).toBe(destinationPublicationId);
  });

  it('keeps the destination publication when replacing a recipe', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    const otherPublicationId = externalSourcePublicationId;
    existing.publications.push({
      id: otherPublicationId,
      publication_type: 'magazine',
      name: 'Weeknight Cooking',
    });
    existing.recipes[0].publication_id = otherPublicationId;

    const plan = planImport(
      data,
      existing,
      { [`recipe:${sourceRecipeId}`]: { action: 'replace', targetId: destinationRecipeId } },
      () => newStepId,
    );

    expect(plan.records.recipes[0]).toMatchObject({
      id: destinationRecipeId,
      publication_id: otherPublicationId,
    });
  });

  it('places a duplicate recipe in the selected destination publication', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    const otherPublicationId = externalSourcePublicationId;
    existing.publications.push({
      id: otherPublicationId,
      publication_type: 'magazine',
      name: 'Weeknight Cooking',
    });

    const plan = planImport(
      data,
      existing,
      { [`recipe:${sourceRecipeId}`]: { action: 'duplicate', targetId: destinationRecipeId } },
      () => newRecipeId,
      { destinationPublicationIds: { [sourceRecipeId]: otherPublicationId } },
    );

    expect(plan.records.recipes[0]).toMatchObject({
      id: newRecipeId,
      publication_id: otherPublicationId,
      name: 'Lemon cake (Imported)',
    });
  });

  it('places a new recipe in the selected destination publication', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    existing.recipes = [];
    const otherPublicationId = externalSourcePublicationId;
    existing.publications.push({
      id: otherPublicationId,
      publication_type: 'magazine',
      name: 'Weeknight Cooking',
    });

    const plan = planImport(data, existing, {}, () => newRecipeId, {
      destinationPublicationIds: { [sourceRecipeId]: otherPublicationId },
    });

    expect(plan.records.recipes[0]).toMatchObject({
      id: newRecipeId,
      publication_id: otherPublicationId,
    });
  });

  it('maps Recipe Tin to the destination collection without importing it', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    data.records.publications[0] = {
      id: sourcePublicationId,
      publication_type: 'collection',
      name: 'Recipe Tin',
    };
    data.records.recipes[0].publication_id = sourcePublicationId;
    existing.publications[0] = {
      id: destinationPublicationId,
      publication_type: 'collection',
      name: 'Recipe Tin',
    };
    existing.recipes = [];

    const plan = planImport(data, existing, {}, () => newRecipeId);

    expect(plan.records.publications).toEqual([]);
    expect(plan.records.recipes[0]).toMatchObject({ publication_id: destinationPublicationId });
  });

  it('links the bundled publication and reconnects unique external links without source IDs', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    data.records.recipe_steps = [];
    data.records.recipe_pairings = [
      {
        id: '77777777-7777-4777-8777-777777777777',
        source_recipe_id: sourceRecipeId,
        linked_recipe_id: externalSourceRecipeId,
        display_text: 'Soup',
        position: 0,
      },
    ];
    data.records.recipe_references = [
      {
        id: '88888888-8888-4888-8888-888888888888',
        recipe_id: sourceRecipeId,
        reference_type: 'publication',
        publication_id: externalSourcePublicationId,
        display_text: 'Family cookbook',
        url: null,
        position: 0,
        linked_recipe_id: null,
      },
    ];
    const scopedExisting = {
      ...existing,
      recipes: [
        ...existing.recipes,
        { id: externalDestinationRecipeId, name: ' Soup ', publication_id: 'another-publication' },
      ],
    };
    const generatedIds = [newRecipeId, newPairingId, newReferenceId];

    const plan = planImport(
      data,
      scopedExisting,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'keep',
          targetId: destinationPublicationId,
        },
        [`recipe:${sourceRecipeId}`]: {
          action: 'duplicate',
          targetId: destinationRecipeId,
        },
      },
      () => generatedIds.shift() ?? newStepId,
    );

    expect(plan.records.publications).toEqual([]);
    expect(plan.records.recipes).toEqual([
      expect.objectContaining({
        id: newRecipeId,
        publication_id: destinationPublicationId,
        name: 'Lemon cake (Imported)',
      }),
    ]);
    expect(plan.records.recipe_pairings).toEqual([
      expect.objectContaining({
        id: newPairingId,
        source_recipe_id: newRecipeId,
        linked_recipe_id: externalDestinationRecipeId,
        display_text: 'Soup',
      }),
    ]);
    expect(plan.records.recipe_references).toEqual([
      expect.objectContaining({
        id: newReferenceId,
        recipe_id: newRecipeId,
        reference_type: 'publication',
        publication_id: null,
        display_text: 'Family cookbook',
      }),
    ]);
  });

  it('keeps the existing protected attribution when replacing a recipe from an older bundle', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    data.records.recipe_references = [];
    existing.recipe_references = [
      {
        id: '88888888-8888-4888-8888-888888888888',
        recipe_id: destinationRecipeId,
        reference_type: 'external_url',
        publication_id: null,
        linked_recipe_id: null,
        display_text: "source-user's Lemon cake",
        url: `https://recipe-box.example/r/${sourcePublicId}`,
        position: 1,
        is_protected_source: true,
        source_public_id: sourcePublicId,
      },
    ];

    const plan = planImport(
      data,
      existing,
      { [`recipe:${sourceRecipeId}`]: { action: 'replace', targetId: destinationRecipeId } },
      () => newReferenceId,
    );

    expect(plan.records.recipe_references).toContainEqual(
      expect.objectContaining({
        recipe_id: destinationRecipeId,
        display_text: "source-user's Lemon cake",
        is_protected_source: true,
        source_public_id: sourcePublicId,
      }),
    );
  });

  it('preserves protected attribution when duplicating the same public source', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    data.records.recipe_references = [
      {
        id: '99999999-9999-4999-8999-999999999999',
        recipe_id: sourceRecipeId,
        reference_type: 'external_url',
        publication_id: null,
        linked_recipe_id: null,
        display_text: "source-user's Lemon cake",
        url: `https://recipe-box.example/r/${sourcePublicId}`,
        position: 0,
        is_protected_source: true,
        source_public_id: sourcePublicId,
      },
    ];
    existing.recipe_references = [
      {
        id: '88888888-8888-4888-8888-888888888888',
        recipe_id: destinationRecipeId,
        reference_type: 'external_url',
        publication_id: null,
        linked_recipe_id: null,
        display_text: "source-user's Lemon cake",
        url: `https://recipe-box.example/r/${sourcePublicId}`,
        position: 0,
        is_protected_source: true,
        source_public_id: sourcePublicId,
      },
    ];

    const plan = planImport(
      data,
      existing,
      { [`recipe:${sourceRecipeId}`]: { action: 'duplicate', targetId: destinationRecipeId } },
      () => newRecipeId,
    );

    expect(plan.records.recipe_references).toContainEqual(
      expect.objectContaining({
        recipe_id: newRecipeId,
        is_protected_source: true,
        source_public_id: sourcePublicId,
      }),
    );
  });

  it('clears direct-save identity when duplicating a saved public recipe', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    data.records.recipes[0].saved_from_public_id = sourcePublicId;
    data.records.recipe_references = [
      {
        id: '99999999-9999-4999-8999-999999999999',
        recipe_id: sourceRecipeId,
        reference_type: 'external_url',
        publication_id: null,
        linked_recipe_id: null,
        display_text: "source-user's Lemon cake",
        url: `https://recipe-box.example/r/${sourcePublicId}`,
        position: 0,
        is_protected_source: true,
        source_public_id: sourcePublicId,
      },
    ];
    existing.recipes[0].saved_from_public_id = sourcePublicId;
    existing.recipes[0].trashed_at = null;
    existing.recipe_references = [
      {
        id: '88888888-8888-4888-8888-888888888888',
        recipe_id: destinationRecipeId,
        reference_type: 'external_url',
        publication_id: null,
        linked_recipe_id: null,
        display_text: "source-user's Lemon cake",
        url: `https://recipe-box.example/r/${sourcePublicId}`,
        position: 0,
        is_protected_source: true,
        source_public_id: sourcePublicId,
      },
    ];

    const plan = planImport(
      data,
      existing,
      { [`recipe:${sourceRecipeId}`]: { action: 'duplicate', targetId: destinationRecipeId } },
      () => newRecipeId,
    );

    expect(plan.records.recipes[0]).toMatchObject({
      id: newRecipeId,
      saved_from_public_id: null,
    });
    expect(plan.records.recipe_references).toContainEqual(
      expect.objectContaining({
        recipe_id: newRecipeId,
        is_protected_source: true,
        source_public_id: sourcePublicId,
      }),
    );
  });

  it('rejects an active imported direct-save marker that already exists in the account', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    data.records.recipes[0].saved_from_public_id = sourcePublicId;
    existing.recipes = [
      {
        id: destinationRecipeId,
        publication_id: destinationPublicationId,
        name: 'Other recipe',
        saved_from_public_id: sourcePublicId,
        trashed_at: null,
      },
    ];

    expect(() => planImport(data, existing, {})).toThrow(/direct save|saved copy|public source/i);
  });

  it('clears an out-of-scope recipe link when the display name is ambiguous', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    data.records.recipe_steps = [];
    data.records.recipe_pairings = [
      {
        id: '77777777-7777-4777-8777-777777777777',
        source_recipe_id: sourceRecipeId,
        linked_recipe_id: externalSourceRecipeId,
        display_text: 'Soup',
        position: 0,
      },
    ];
    const scopedExisting = {
      ...existing,
      recipes: [
        ...existing.recipes,
        { id: externalDestinationRecipeId, name: 'Soup', publication_id: null, trashed_at: null },
        { id: '99999999-9999-4999-8999-999999999999', name: ' soup ', publication_id: null },
      ],
    };

    const plan = planImport(
      data,
      scopedExisting,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'keep',
          targetId: destinationPublicationId,
        },
        [`recipe:${sourceRecipeId}`]: {
          action: 'duplicate',
          targetId: destinationRecipeId,
        },
      },
      () => newPairingId,
    );

    expect(plan.records.recipe_pairings[0]).toMatchObject({
      linked_recipe_id: null,
      display_text: 'Soup',
    });
  });

  it('preserves a retired secondary Site listing as an external URL reference', () => {
    const { data, existing } = createInput();
    data.scope = { type: 'recipe', id: sourceRecipeId };
    data.records.recipe_steps = [];
    data.records.recipe_site_listings = [
      {
        id: '77777777-7777-4777-8777-777777777777',
        recipe_id: sourceRecipeId,
        site_publication_id: externalSourcePublicationId,
        recipe_url: 'https://example.com/lemon-cake',
      },
    ];
    const generatedIds = [newRecipeId, newStepId, newPairingId];

    const plan = planImport(
      data,
      existing,
      {
        [`publication:${sourcePublicationId}`]: {
          action: 'keep',
          targetId: destinationPublicationId,
        },
        [`recipe:${sourceRecipeId}`]: {
          action: 'duplicate',
          targetId: destinationRecipeId,
        },
      },
      () => generatedIds.shift() ?? newReferenceId,
    );

    expect(plan.records.recipe_site_listings).toEqual([]);
    expect(plan.records.recipe_references).toEqual([
      expect.objectContaining({
        recipe_id: newRecipeId,
        reference_type: 'external_url',
        publication_id: null,
        display_text: 'https://example.com/lemon-cake',
        url: 'https://example.com/lemon-cake',
        position: 0,
      }),
    ]);
  });
});
