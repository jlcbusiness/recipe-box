import { describe, expect, it } from 'vitest';
import {
  buildPublicRecipePayload,
  type PublicRecipeSource,
} from '../../src/lib/recipes/public-rules';

const linkedRecipeName = 'Roast Chicken';
const source: PublicRecipeSource = {
  name: 'Chicken supper',
  serves: null,
  makes_quantity: null,
  makes_thing: null,
  total_time_minutes: 0,
  prep_ahead_markdown: '',
  time_entries: [],
  publication_page: null,
  author_override: null,
  publication: null,
  ingredient_sets: [{ id: 'set-main', label: 'Main', position: 0 }],
  ingredients: [
    {
      id: 'ingredient-row',
      ingredient_id: 'ingredient-row',
      ingredient_set_id: 'set-main',
      ingredient_name: linkedRecipeName,
      position: 0,
      is_main: true,
      detail: 'small batch',
      alternate_note: '',
      preparation: '',
      portion_one_ratio: null,
      size_value: null,
      size_unit: null,
      measurements: [],
    },
  ],
  steps: [],
  pairings: [],
  references: [],
};

describe('public recipe projection', () => {
  it('keeps linked recipe ingredient names as text without exposing a relationship ID', () => {
    const payload = buildPublicRecipePayload(source, []);
    const serialized = JSON.stringify(payload);

    expect(payload.ingredients[0]?.ingredient_name).toBe(linkedRecipeName);
    expect(payload.ingredients[0]).not.toHaveProperty('linked_recipe_id');
    expect(payload.ingredients[0]).not.toHaveProperty('href');
    expect(payload).not.toHaveProperty('used_in');
    expect(serialized).not.toContain('linked_recipe_id');
  });
});
