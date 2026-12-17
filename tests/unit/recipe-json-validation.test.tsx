import { describe, expect, it } from 'vitest';
import standardSchema from '../../schemas/recipe-json-v1.schema.json';
import {
  buildRecipeJsonTemplate,
  getRecipeJsonImportSchema,
  getStandardRecipeJsonSchema,
  getStrictRecipeJsonSchema,
} from '../../src/lib/recipe-json/schema-template';
import {
  parseRecipeJsonBytes,
  RecipeJsonValidationError,
} from '../../src/lib/recipe-json/validation.mjs';
import type { RecipePicklistValue } from '../../src/lib/recipes/data';

const minimalRecipeJson = {
  format: 'recipe-box-recipe-json',
  schema_version: 1,
  recipes: [{ name: 'Citrus cake' }],
};

function parse(source: string, fileName = 'recipes.json', schema: object = standardSchema) {
  return parseRecipeJsonBytes(new TextEncoder().encode(source), fileName, schema);
}

const accountEquipment: RecipePicklistValue = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  account_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  category: 'equipment',
  value: 'Whisk',
  display_value: 'Whisk',
  sort_order: 0,
  is_protected: false,
  opinion_color_key: null,
};

describe('recipe JSON validation', () => {
  it('accepts standard JSON and commented JSONC', () => {
    expect(parse(JSON.stringify(minimalRecipeJson))).toEqual(minimalRecipeJson);
    expect(parse(`// Recipe file\n${JSON.stringify(minimalRecipeJson)}`, 'recipes.jsonc')).toEqual(
      minimalRecipeJson,
    );
  });

  it('accepts v2 typed-tag objects and rejects retired classification fields', () => {
    const document = {
      format: 'recipe-box-recipe-json',
      schema_version: 2,
      recipes: [
        {
          name: 'Citrus cake',
          tags: ['Celebration', { name: 'Snack', type: 'food_type' }],
        },
      ],
    };
    const schema = getStandardRecipeJsonSchema();
    const parseWithSchema = (value: unknown) =>
      parseRecipeJsonBytes(new TextEncoder().encode(JSON.stringify(value)), 'recipes.json', schema);

    expect(parseWithSchema(document)).toEqual(document);
    expect(() =>
      parseWithSchema({
        ...document,
        recipes: [{ ...document.recipes[0], food_type: 'Snack' }],
      }),
    ).toThrow(RecipeJsonValidationError);
  });

  it('keeps the import schema compatible with v1 and accepts repeated v2 tag names', () => {
    const schema = getRecipeJsonImportSchema();
    const parseWithSchema = (value: unknown) =>
      parseRecipeJsonBytes(new TextEncoder().encode(JSON.stringify(value)), 'recipes.json', schema);
    const v2Document = {
      format: 'recipe-box-recipe-json',
      schema_version: 2,
      recipes: [
        {
          name: 'Sauce',
          tags: [
            { name: 'Sauce', type: 'food_type' },
            { name: ' sauce ', type: 'meal_type' },
            'SAUCE',
          ],
        },
      ],
    };

    expect(parseWithSchema(minimalRecipeJson)).toEqual(minimalRecipeJson);
    expect(parseWithSchema(v2Document)).toEqual(v2Document);
  });

  it('accepts positive decimal Makes quantities in portable JSON', () => {
    const withDecimalMakes = {
      ...minimalRecipeJson,
      recipes: [{ name: 'Small batch', makes_quantity: 1.5, makes_thing: 'cakes' }],
    };

    expect(() => parse(JSON.stringify(withDecimalMakes))).not.toThrow();
  });

  it('accepts When needed and rejects its incompatible conditional fields', () => {
    const whenNeeded = {
      ...minimalRecipeJson,
      recipes: [{ name: 'Keep for later', state: 'when_needed' }],
    };
    expect(() => parse(JSON.stringify(whenNeeded))).not.toThrow();

    const withEnthusiasm = {
      ...minimalRecipeJson,
      recipes: [{ name: 'Keep for later', state: 'when_needed', enthusiasm: 'Maybe' }],
    };
    expect(() => parse(JSON.stringify(withEnthusiasm))).toThrow(
      'Enthusiasm is only valid when state is want_to_try.',
    );
  });

  it('rejects unsupported recipe states', () => {
    const unsupported = {
      ...minimalRecipeJson,
      recipes: [{ name: 'Unknown state', state: 'planned' }],
    };

    expect(() => parse(JSON.stringify(unsupported))).toThrow(RecipeJsonValidationError);
  });

  it.each([
    ['comments in .json', `// Not JSON\n${JSON.stringify(minimalRecipeJson)}`, 'recipes.json'],
    [
      'trailing commas in .jsonc',
      '{"format":"recipe-box-recipe-json","schema_version":1,"recipes":[{"name":"Cake"},]}',
      'recipes.jsonc',
    ],
  ])('rejects %s', (_description, source, fileName) => {
    expect(() => parse(source, fileName)).toThrow(RecipeJsonValidationError);
  });

  it('rejects unresolved fillers and identifies their field paths', () => {
    const value = {
      ...minimalRecipeJson,
      recipes: [{ name: '<FILLER>', notes: 'Replace me' }],
    };
    expect(() => parse(JSON.stringify(value))).toThrow('$.recipes[0].name');
  });

  it('rejects unknown database-shaped fields and duplicate normalized names', () => {
    expect(() =>
      parse(JSON.stringify({ ...minimalRecipeJson, recipes: [{ name: 'Cake', id: 'x' }] })),
    ).toThrow('additional properties');

    expect(() =>
      parse(
        JSON.stringify({
          ...minimalRecipeJson,
          recipes: [{ name: 'Café Cake' }, { name: ' café cake ' }],
        }),
      ),
    ).toThrow('duplicates recipes[0].name');
  });

  it('accepts scalar ingredient amounts and rejects legacy range fields', () => {
    const scalar = {
      ...minimalRecipeJson,
      recipes: [
        {
          name: 'Flour cake',
          ingredients: [
            { name: 'Flour', measurements: [{ type: 'volume', amount: 1, unit: 'cup' }] },
          ],
        },
      ],
    };
    expect(() => parse(JSON.stringify(scalar))).not.toThrow();

    for (const rangeField of ['amount_min', 'amount_max']) {
      const legacyRange = {
        ...minimalRecipeJson,
        recipes: [
          {
            name: 'Flour cake',
            ingredients: [
              {
                name: 'Flour',
                measurements: [{ type: 'volume', amount: 1, [rangeField]: 2, unit: 'cup' }],
              },
            ],
          },
        ],
      };
      expect(() => parse(JSON.stringify(legacyRange))).toThrow(RecipeJsonValidationError);
    }
  });

  it('keeps typed tags open and closes account picklists in strict mode', () => {
    const value = {
      format: 'recipe-box-recipe-json',
      schema_version: 2,
      recipes: [
        {
          name: 'Citrus cake',
          tags: [{ name: 'New account value', type: 'food_type' }],
          equipment: ['New account value'],
        },
      ],
    };
    expect(() =>
      parse(JSON.stringify(value), 'recipes.json', getStandardRecipeJsonSchema()),
    ).not.toThrow();
    expect(() =>
      parse(JSON.stringify(value), 'recipes.json', getStrictRecipeJsonSchema([accountEquipment])),
    ).toThrow(RecipeJsonValidationError);
    expect(() =>
      parse(
        JSON.stringify({
          ...value,
          recipes: [{ ...value.recipes[0], equipment: ['Whisk'] }],
        }),
        'recipes.json',
        getStrictRecipeJsonSchema([accountEquipment]),
      ),
    ).not.toThrow();
  });

  it('documents current account picklist values in the JSONC template', () => {
    const template = buildRecipeJsonTemplate([accountEquipment]);
    expect(template).toContain('Current account values: "Whisk"');
    expect(template).toContain('"name": "<FILLER>"');
    expect(template).toContain('"schema_version": 2');
    expect(template).not.toContain('"food_type":');
    expect(template).not.toContain('"meal_types":');
    expect(template).not.toContain('"cuisines":');
    expect(template).toContain('"type": "food_type"');
    expect(template).toContain('"type": "volume"');
    expect(template).toContain('"type": "weight"');
    expect(template).toContain('"type": "count"');
    expect(template).toContain('"type": "informal"');
    expect(template).toContain('"type": "unmeasured"');
    expect(template).toContain('"type": "external_url"');
    expect(template).toContain('"type": "printed_citation"');
    expect(template).toContain('"amount": 1');
    expect(template).toContain('"amount_is_a": true');
    expect(template).toContain('// Example Recipe 1: minimal, standalone recipe.');
    expect(template).toContain('// Example Recipe 2: complete, standalone recipe.');
    expect(template).toContain('// Ingredient example 1: volume and weight measurements.');
    expect(template).toContain('// Ingredient example 2: count measurement.');
    expect(template).toContain('// Ingredient example 3: informal quantity ("a").');
    expect(template).toContain('// Ingredient example 4: unmeasured quantity.');
    expect(template).toContain('// Expected number (greater than 0).');
    expect(template).toContain('// Allowed values: tsp, tbsp, fl_oz, cup, pt, qt, gal, ml, l.');
    expect(template).not.toContain('// Entry ');
    expect(template).not.toContain('Use the fixed value');
    expect(template.match(/"type": "<FILLER>"/gu)).toHaveLength(1);
    expect(template).not.toContain('"amount_min"');
    expect(template).not.toContain('"amount_max"');
  });
});
