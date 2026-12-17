import { describe, expect, it } from 'vitest';
import { type ExportSnapshot, exportTableNames } from '../../src/lib/exports/rules';
import {
  createPortableRecipeJsonData,
  type RecipeJsonDocument,
} from '../../src/lib/recipe-json/portable-data';

function emptySnapshot(): ExportSnapshot {
  return {
    accountPreferences: {},
    records: Object.fromEntries(exportTableNames.map((table) => [table, []])),
  };
}

describe('recipe JSON import mapping', () => {
  it('applies private Want to try defaults for name-only recipes', () => {
    const data = createPortableRecipeJsonData(
      {
        format: 'recipe-box-recipe-json',
        schema_version: 1,
        recipes: [{ name: 'Simple recipe' }],
      },
      emptySnapshot(),
      new Date('2027-01-01T00:00:00.000Z'),
      'stable-upload-path',
    );

    expect(data.scope.type).toBe('recipe');
    expect(data.records.recipes).toHaveLength(1);
    expect(data.records.recipes[0]).toMatchObject({
      name: 'Simple recipe',
      state: 'want_to_try',
      made_count: 0,
      is_private: true,
      publication_id: null,
      total_time_minutes: null,
    });
  });

  it('preserves When needed with zero Made values during import', () => {
    const data = createPortableRecipeJsonData(
      {
        format: 'recipe-box-recipe-json',
        schema_version: 1,
        recipes: [{ name: 'A later recipe', state: 'when_needed' }],
      },
      emptySnapshot(),
      new Date('2027-01-01T00:00:00.000Z'),
      'stable-upload-path',
    );

    expect(data.records.recipes[0]).toMatchObject({
      name: 'A later recipe',
      state: 'when_needed',
      made_count: 0,
      last_made_at: null,
    });
  });

  it('maps editable recipe fields, ordered rows, and text-only references', () => {
    const document: RecipeJsonDocument = {
      format: 'recipe-box-recipe-json',
      schema_version: 1,
      recipes: [
        {
          name: 'Complete recipe',
          author: 'Grandma Alice',
          food_type: 'Snack',
          state: 'tried',
          verdict: 'Excellent',
          score: 5,
          occasion_details: 'Birthday',
          serves: 4,
          makes_quantity: 1.5,
          makes_thing: 'cake',
          time_entries: [
            { type: 'Prep', minutes: 20 },
            { type: 'Bake', minutes: 35 },
          ],
          nutrition_overrides: { calories: 100 },
          meal_types: ['Dessert'],
          cuisines: ['French'],
          equipment: ['Oven'],
          tags: ['Celebration'],
          publication_page: '42',
          recipe_url: 'https://example.test/recipe',
          ingredient_sets: ['Main'],
          ingredients: [
            {
              ingredient_set: 'Main',
              name: 'Flour',
              is_main: true,
              detail: 'sifted',
              alternate_note: 'or pastry flour',
              preparation: 'diced',
              measurements: [{ type: 'volume', amount: 2, unit: 'cup' }],
              portion_one_ratio: 0.25,
              size_value: 1,
              size_unit: 'in',
              nutrition_serving_size: { amount: 100, dimension: 'weight', unit: 'g' },
              nutrition_overrides: { protein: 10 },
            },
          ],
          prep_ahead: 'Chill overnight.',
          instructions: ['Mix **well**.', 'Bake until golden.'],
          notes: 'Family favorite.',
          references: [
            {
              type: 'external_url',
              display_text: 'Original recipe',
              url: 'https://example.test/original',
            },
            { type: 'printed_citation', display_text: 'Page 42 in the family cookbook' },
          ],
        },
      ],
    };
    const data = createPortableRecipeJsonData(
      document,
      emptySnapshot(),
      new Date('2027-01-01T00:00:00.000Z'),
      'stable-upload-path',
    );

    expect(data.records.recipes[0]).toMatchObject({
      name: 'Complete recipe',
      author_override: 'Grandma Alice',
      makes_quantity: 1.5,
      makes_thing: 'cake',
      state: 'tried',
      made_count: 1,
      score: 5,
      total_time_minutes: 55,
      recipe_url: 'https://example.test/recipe',
      publication_page: '42',
      prep_ahead_markdown: 'Chill overnight.',
      notes_markdown: 'Family favorite.',
      nutrition_overrides: { calories: 400 },
    });
    expect(data.records.recipes[0]).not.toHaveProperty('food_type_id');
    const tagTypeByName = new Map(data.records.tags.map((tag) => [tag.name, tag.tag_type]));
    expect(tagTypeByName).toEqual(
      new Map([
        ['Snack', 'food_type'],
        ['Dessert', 'meal_type'],
        ['French', 'cuisine'],
        ['Celebration', 'ordinary'],
      ]),
    );
    expect(data.records.recipe_picklist_values.map((value) => value.category)).not.toEqual(
      expect.arrayContaining(['food_type', 'meal_type', 'cuisine']),
    );
    expect(data.records.recipe_time_entries.map((entry) => entry.minutes)).toEqual([20, 35]);
    expect(data.records.recipe_ingredient_sets).toHaveLength(1);
    expect(data.records.ingredients).toHaveLength(1);
    expect(data.records.recipe_ingredients[0]).toMatchObject({
      detail: 'sifted',
      alternate_note: 'or pastry flour',
      preparation: 'diced',
      portion_one_ratio: 0.25,
      size_value: 1,
      size_unit: 'in',
    });
    expect(data.records.recipe_ingredient_measurements[0]).toMatchObject({
      measurement_type: 'volume',
      amount_min: 2,
      amount_max: null,
      unit_code: 'cup',
    });
    expect(data.records.recipe_steps.map((step) => step.content_markdown)).toEqual([
      'Mix **well**.',
      'Bake until golden.',
    ]);
    expect(data.records.recipe_references).toEqual([
      expect.objectContaining({
        reference_type: 'external_url',
        display_text: 'Original recipe',
        url: 'https://example.test/original',
        publication_id: null,
        linked_recipe_id: null,
        is_protected_source: false,
        source_public_id: null,
      }),
      expect.objectContaining({
        reference_type: 'printed_citation',
        display_text: 'Page 42 in the family cookbook',
        url: null,
      }),
    ]);
  });

  it('applies legacy classification precedence and deduplicates repeated names as tags', () => {
    const data = createPortableRecipeJsonData(
      {
        format: 'recipe-box-recipe-json',
        schema_version: 1,
        recipes: [
          {
            name: 'Sauce',
            food_type: 'Sauce',
            meal_types: ['sauce', 'Dinner'],
            cuisines: ['SAUCE', 'French'],
            tags: [' sauce ', 'Family'],
          },
        ],
      },
      emptySnapshot(),
      new Date('2027-01-01T00:00:00.000Z'),
      'stable-upload-path',
    );
    const tagsById = new Map(data.records.tags.map((tag) => [String(tag.id), tag]));
    const assignedTags = data.records.recipe_tags.map((assignment) =>
      tagsById.get(String(assignment.tag_id)),
    );

    expect(assignedTags).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Sauce', tag_type: 'food_type' }),
        expect.objectContaining({ name: 'Dinner', tag_type: 'meal_type' }),
        expect.objectContaining({ name: 'French', tag_type: 'cuisine' }),
        expect.objectContaining({ name: 'Family', tag_type: 'ordinary' }),
      ]),
    );
    expect(assignedTags).toHaveLength(4);
    expect(data.records.recipes[0]).not.toHaveProperty('food_type_id');
    expect(data.records.recipe_picklist_values).toEqual([]);
    expect(data.records.recipe_picklist_assignments).toEqual([]);
  });
});
