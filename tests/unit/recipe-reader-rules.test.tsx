import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RecipeInstructionMention,
  RecipeMakesValue,
  RecipeReader,
  RecipeReaderProvider,
  RecipeServesControl,
} from '../../src/app/recipes/recipe-reader';
import type { RecipeIngredient, RecipeInstructionStep } from '../../src/lib/recipes/data';
import {
  formatIngredientDisplay,
  type IngredientDisplayInput,
} from '../../src/lib/recipes/ingredient-rules';
import {
  formatQuantity,
  type MeasurementSystem,
  type MeasurementSystemPreference,
} from '../../src/lib/recipes/measurement-rules';
import {
  chooseReadablePortionPair,
  convertUnitAmount,
  getScaleMultiplier,
  scaleAmountRange,
  sortRecipeIngredients,
  transformIngredientForDisplay,
} from '../../src/lib/recipes/recipe-reader-rules';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'wakeLock');
});

it('shows only the more readable measurement pair in Ingredient-first view', () => {
  render(
    <RecipeReaderProvider serves={4}>
      <RecipeReader
        defaultPresentation="standard"
        ingredients={[
          {
            ...ingredientRow('dual-row', 'Flour', 0, [
              amount('volume', 1, 'cup'),
              amount('weight', 100, 'g'),
            ]),
            portion_one_ratio: 0.5,
          },
        ]}
        recipeId="recipe-id"
        serves={4}
        steps={[]}
        volumeSystem="us_customary"
        weightSystem="metric"
      />
    </RecipeReaderProvider>,
  );

  expect(screen.getByRole('listitem').textContent).toContain('divided 1 : 1');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Ingredient view: Standard. Activate for Ingredient-first.',
    }),
  );

  const divideCell = screen
    .getByRole('row', { name: /flour/u })
    .querySelector('.recipe-ingredient-column-divide');
  expect(divideCell?.textContent).toBe('divided 1 : 1');
});

it.each([
  [1 / 2, '1 : 1'],
  [1 / 3, '1 : 2'],
  [1 / 4, '1 : 3'],
  [1 / 5, '1 : 4'],
  [2 / 5, '2 : 3'],
  [3 / 7, '3 : 4'],
] as const)('shows the common metric ratio %s as %s in both reader views', (ratio, label) => {
  render(
    <RecipeReaderProvider serves={4}>
      <RecipeReader
        defaultPresentation="standard"
        ingredients={[
          {
            ...ingredientRow('ratio-row', 'Flour', 0, [amount('weight', 100, 'g')]),
            portion_one_ratio: ratio,
          },
        ]}
        recipeId="recipe-id"
        serves={4}
        steps={[]}
        volumeSystem="us_customary"
        weightSystem="metric"
      />
    </RecipeReaderProvider>,
  );

  expect(screen.getByRole('listitem').textContent).toContain(`divided ${label}`);
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Ingredient view: Standard. Activate for Ingredient-first.',
    }),
  );
  const row = screen.getByRole('row', { name: /flour/u });
  expect(row.querySelector('.recipe-ingredient-column-divide')?.textContent).toBe(
    `divided ${label}`,
  );
  expect(row.querySelector('.recipe-reader-mobile-divide-note')?.textContent).toContain(
    `divide ${label}`,
  );
});

it('uses the converted metric display unit to select ratio shorthand', () => {
  render(
    <RecipeReaderProvider serves={4}>
      <RecipeReader
        defaultPresentation="standard"
        ingredients={[
          {
            ...ingredientRow('ratio-row', 'Flour', 0, [amount('volume', 8, 'cup')]),
            portion_one_ratio: 0.25,
          },
        ]}
        recipeId="recipe-id"
        serves={4}
        steps={[]}
        volumeSystem="metric"
        weightSystem="us_customary"
      />
    </RecipeReaderProvider>,
  );

  expect(screen.getByRole('listitem').textContent).toContain('divided 1 : 3');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Ingredient view: Standard. Activate for Ingredient-first.',
    }),
  );
  expect(
    screen.getByRole('row', { name: /flour/u }).querySelector('.recipe-ingredient-column-divide')
      ?.textContent,
  ).toBe('divided 1 : 3');
});

it('keeps customary portion amounts in both reader views', () => {
  render(
    <RecipeReaderProvider serves={4}>
      <RecipeReader
        defaultPresentation="standard"
        ingredients={[
          {
            ...ingredientRow('ratio-row', 'Flour', 0, [amount('volume', 8, 'cup')]),
            portion_one_ratio: 0.25,
          },
        ]}
        recipeId="recipe-id"
        serves={4}
        steps={[]}
        volumeSystem="us_customary"
        weightSystem="us_customary"
      />
    </RecipeReaderProvider>,
  );

  expect(screen.getByRole('listitem').textContent).toContain('divided 2 : 6');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Ingredient view: Standard. Activate for Ingredient-first.',
    }),
  );
  expect(
    screen.getByRole('row', { name: /flour/u }).querySelector('.recipe-ingredient-column-divide')
      ?.textContent,
  ).toBe('divided 2 : 6');
});

it('keeps the customary pair when it is selected from dual measures', () => {
  render(
    <RecipeReaderProvider serves={4}>
      <RecipeReader
        defaultPresentation="standard"
        ingredients={[
          {
            ...ingredientRow('ratio-row', 'Flour', 0, [
              amount('volume', 8, 'cup'),
              amount('weight', 7, 'g'),
            ]),
            portion_one_ratio: 0.25,
          },
        ]}
        recipeId="recipe-id"
        serves={4}
        steps={[]}
        volumeSystem="us_customary"
        weightSystem="metric"
      />
    </RecipeReaderProvider>,
  );

  expect(screen.getByRole('listitem').textContent).toContain('divided 2 : 6');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Ingredient view: Standard. Activate for Ingredient-first.',
    }),
  );
  expect(
    screen.getByRole('row', { name: /flour/u }).querySelector('.recipe-ingredient-column-divide')
      ?.textContent,
  ).toBe('divided 2 : 6');
});

it('keeps uncommon ratios as displayed portion amounts in Ingredient-first view', () => {
  render(
    <RecipeReaderProvider serves={4}>
      <RecipeReader
        defaultPresentation="ingredient_first"
        ingredients={[
          {
            ...ingredientRow('ratio-row', 'Flour', 0, [amount('count', 100)]),
            portion_one_ratio: 0.3,
          },
        ]}
        recipeId="recipe-id"
        serves={4}
        steps={[]}
        volumeSystem="us_customary"
        weightSystem="us_customary"
      />
    </RecipeReaderProvider>,
  );

  expect(
    screen.getByRole('row', { name: /flour/u }).querySelector('.recipe-ingredient-column-divide')
      ?.textContent,
  ).toBe('divided 30 : 70');
});

it('shows actual amounts in divided instruction mention popups', () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const ingredient = {
    ...ingredientRow('butter-row', 'Butter', 0, [amount('volume', 4, 'cup')]),
    portion_one_ratio: 0.25,
  };
  const unitSystems = { volume: 'us_customary', weight: 'us_customary' } as const;
  const { rerender } = render(
    <RecipeReaderProvider serves={4}>
      <RecipeInstructionMention
        displayName="Butter"
        ingredient={ingredient}
        portionOrdinal={1}
        unitSystems={unitSystems}
      />
    </RecipeReaderProvider>,
  );

  fireEvent.mouseEnter(screen.getByRole('button', { name: 'Butter' }));
  expect(screen.getByRole('tooltip').textContent).toBe('1 cup');

  rerender(
    <RecipeReaderProvider serves={4}>
      <RecipeInstructionMention
        displayName="Butter"
        ingredient={ingredient}
        unitSystems={unitSystems}
      />
    </RecipeReaderProvider>,
  );
  fireEvent.mouseEnter(screen.getByRole('button', { name: 'Butter' }));
  expect(screen.getByRole('tooltip').textContent).toBe('4 cups');
});

it('omits trailing of from Things instruction mention tooltips', () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const ingredient = ingredientRow('parsley-row', 'Parsley', 0, [
    { ...amount('informal', 1), picklist_value: 'Dash' },
  ]);
  render(
    <RecipeReaderProvider serves={4}>
      <RecipeInstructionMention
        displayName="parsley"
        ingredient={ingredient}
        unitSystems={{ volume: 'us_customary', weight: 'us_customary' }}
      />
    </RecipeReaderProvider>,
  );

  fireEvent.mouseEnter(screen.getByRole('button', { name: 'parsley' }));
  expect(screen.getByRole('tooltip').textContent).toBe('1 dash');
});

const flour: IngredientDisplayInput = {
  ingredient_name: 'Flour',
  detail: 'All-purpose',
  preparation: 'Sifted',
  measurements: [
    {
      measurement_type: 'volume',
      amount_min: 1,
      amount_max: 2,
      unit_code: 'cup',
      picklist_value: null,
    },
    {
      measurement_type: 'weight',
      amount_min: 120,
      amount_max: null,
      unit_code: 'g',
      picklist_value: null,
    },
  ],
};

// NIST SP 811 Appendix B.9; US liquid measures use exact US customary definitions.
const canonicalUnitCases = [
  ['volume', 'tsp', 'ml', 4.92892159375],
  ['volume', 'tbsp', 'ml', 14.78676478125],
  ['volume', 'fl_oz', 'ml', 29.5735295625],
  ['volume', 'cup', 'ml', 236.5882365],
  ['volume', 'pt', 'ml', 473.176473],
  ['volume', 'qt', 'ml', 946.352946],
  ['volume', 'gal', 'ml', 3785.411784],
  ['volume', 'ml', 'ml', 1],
  ['volume', 'l', 'ml', 1000],
  ['weight', 'oz', 'g', 28.349523125],
  ['weight', 'lb', 'g', 453.59237],
  ['weight', 'g', 'g', 1],
  ['weight', 'kg', 'g', 1000],
] as const;

function ingredientRow(
  id: string,
  name: string,
  position: number,
  measurements: RecipeIngredient['measurements'] = [],
): RecipeIngredient {
  return {
    id,
    ingredient_id: `${id}-catalog`,
    ingredient_set_id: 'set-main',
    ingredient_name: name,
    position,
    is_main: false,
    detail: '',
    alternate_note: '',
    preparation: '',
    portion_one_ratio: null,
    size_value: null,
    size_unit: null,
    measurements,
  };
}

function amount(
  measurementType: RecipeIngredient['measurements'][number]['measurement_type'],
  amountMin: number | null,
  unitCode: string | null = null,
  amountMax: number | null = null,
): RecipeIngredient['measurements'][number] {
  return {
    id: `${measurementType}-${amountMin ?? 'none'}`,
    position: 0,
    measurement_type: measurementType,
    amount_min: amountMin,
    amount_max: amountMax,
    unit_code: unitCode,
    picklist_value_id: null,
    picklist_value: measurementType === 'unmeasured' ? 'To taste' : null,
  };
}

function instructionStep(position: number, contentMarkdown: string): RecipeInstructionStep {
  return {
    id: `step-${position}`,
    position,
    content_markdown: contentMarkdown,
    plain_text: contentMarkdown,
  };
}

describe('recipe reader measurement rules', () => {
  it('chooses a divided pair by whole-number count, displayed sum, then Volume', () => {
    expect(
      chooseReadablePortionPair([
        { measurementType: 'volume', first: '½', second: '½' },
        { measurementType: 'weight', first: '50', second: '50' },
      ])?.measurementType,
    ).toBe('weight');
    expect(
      chooseReadablePortionPair([
        { measurementType: 'volume', first: '1', second: '1' },
        { measurementType: 'weight', first: '50', second: '50' },
      ])?.measurementType,
    ).toBe('volume');
    expect(
      chooseReadablePortionPair([
        { measurementType: 'weight', first: '1', second: '1' },
        { measurementType: 'volume', first: '1', second: '1' },
      ])?.measurementType,
    ).toBe('volume');
  });

  it('shows both equivalents and switches each measurement slot back to Count independently', () => {
    const lemon: RecipeIngredient = {
      ...ingredientRow('lemon-row', 'Lemon', 0, [amount('count', 1)]),
      nutrition_equivalent: {
        measurementType: 'count',
        picklistValueId: null,
        picklistValue: null,
        volume: { amount: 1, unitCode: 'cup' },
        weight: null,
      },
      density: {
        volumeAmount: 1,
        volumeUnitCode: 'cup',
        weightAmount: 120,
        weightUnitCode: 'g',
      },
    };

    render(
      <RecipeReaderProvider serves={2}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[lemon]}
          recipeId="recipe-id"
          serves={2}
          steps={[]}
          volumeSystem="recipe"
          weightSystem="metric"
        />
      </RecipeReaderProvider>,
    );

    expect(screen.getByRole('listitem').textContent).toContain('1 lemon');
    fireEvent.click(
      screen.getByRole('combobox', { name: 'Change Lemon quantity measure (currently 1)' }),
    );
    fireEvent.click(screen.getByRole('option', { name: 'Units' }));
    expect(screen.getByRole('listitem').textContent).toContain('1 cup / 120 g lemon');

    fireEvent.click(screen.getByRole('combobox', { name: 'Change Lemon volume unit' }));
    fireEvent.click(screen.getByRole('option', { name: 'Count' }));
    expect(screen.getByRole('listitem').textContent).toContain('1 / 120 g lemon');
    expect(screen.getByRole('combobox', { name: 'Change Lemon weight unit' })).toBeDefined();

    fireEvent.click(screen.getByRole('combobox', { name: 'Change Lemon weight unit' }));
    fireEvent.click(screen.getByRole('option', { name: 'Count' }));
    expect(screen.getByRole('listitem').textContent).toContain('1 lemon');
    expect(lemon.measurements[0]?.measurement_type).toBe('count');

    fireEvent.click(
      screen.getByRole('combobox', { name: 'Change Lemon quantity measure (currently 1)' }),
    );
    fireEvent.click(screen.getByRole('option', { name: 'Units' }));
    expect(screen.getByRole('listitem').textContent).toContain('1 cup / 120 g lemon');
  });

  it('keeps a saved Count measurement under the Recipe preference and allows switching to its equivalent', () => {
    const lemon: RecipeIngredient = {
      ...ingredientRow('single-equivalent-lemon', 'Lemon', 0, [amount('count', 1)]),
      nutrition_equivalent: {
        measurementType: 'count',
        picklistValueId: null,
        picklistValue: null,
        volume: { amount: 1, unitCode: 'cup' },
        weight: null,
      },
      density: null,
    };

    render(
      <RecipeReaderProvider serves={2}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[lemon]}
          recipeId="recipe-id"
          serves={2}
          steps={[]}
          volumeSystem="recipe"
          weightSystem="recipe"
        />
      </RecipeReaderProvider>,
    );

    expect(screen.getByRole('listitem').textContent).toContain('1 lemon');
    fireEvent.click(
      screen.getByRole('combobox', { name: 'Change Lemon quantity measure (currently 1)' }),
    );
    fireEvent.click(screen.getByRole('option', { name: 'Units' }));
    expect(screen.getByRole('listitem').textContent).toContain('1 cup lemon');
    fireEvent.click(screen.getByRole('combobox', { name: 'Change Lemon volume unit' }));
    fireEvent.click(screen.getByRole('option', { name: 'Count' }));
    expect(screen.getByRole('listitem').textContent).toContain('1 lemon');
  });

  it('initially shows a single equivalent when its dimension is not set to Recipe', () => {
    const lemon: RecipeIngredient = {
      ...ingredientRow('customary-equivalent-lemon', 'Lemon', 0, [amount('count', 1)]),
      nutrition_equivalent: {
        measurementType: 'count',
        picklistValueId: null,
        picklistValue: null,
        volume: { amount: 1, unitCode: 'cup' },
        weight: null,
      },
      density: null,
    };

    render(
      <RecipeReaderProvider serves={2}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[lemon]}
          recipeId="recipe-id"
          serves={2}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="metric"
        />
      </RecipeReaderProvider>,
    );

    expect(screen.getByRole('listitem').textContent).toContain('1 cup lemon');
    expect(screen.getByRole('combobox', { name: 'Change Lemon volume unit' })).toBeDefined();
  });

  it('keeps a saved Things measurement under Recipe preference and restores it on Reset', () => {
    const basil: RecipeIngredient = {
      ...ingredientRow('recipe-things-basil', 'Basil', 0, [amount('informal', 1)]),
      measurements: [
        {
          ...amount('informal', 1),
          picklist_value_id: 'sprig-id',
          picklist_value: 'sprig',
        },
      ],
      nutrition_equivalent: {
        measurementType: 'informal',
        picklistValueId: 'sprig-id',
        picklistValue: 'sprig',
        volume: { amount: 1, unitCode: 'cup' },
        weight: null,
      },
      density: null,
    };

    render(
      <RecipeReaderProvider serves={2}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[basil]}
          recipeId="recipe-id"
          serves={2}
          steps={[]}
          volumeSystem="recipe"
          weightSystem="metric"
        />
      </RecipeReaderProvider>,
    );

    expect(screen.getByRole('listitem').textContent).toContain('1 sprig of basil');
    fireEvent.click(
      screen.getByRole('combobox', {
        name: 'Change Basil quantity measure (currently 1 sprig of)',
      }),
    );
    fireEvent.click(screen.getByRole('option', { name: 'Units' }));
    expect(screen.getByRole('listitem').textContent).toContain('1 cup basil');

    fireEvent.click(screen.getByRole('button', { name: 'Scale recipe' }));
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(screen.getByRole('listitem').textContent).toContain('2 cups basil');
    fireEvent.click(screen.getByRole('button', { name: 'Scale recipe' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByRole('listitem').textContent).toContain('1 sprig of basil');
    expect(basil.measurements[0]).toMatchObject({
      measurement_type: 'informal',
      amount_min: 1,
      picklist_value: 'sprig',
    });
  });

  it('uses concise Things labels in both equivalent picklists', () => {
    const basil: RecipeIngredient = {
      ...ingredientRow('basil-row', 'Basil', 0, [amount('informal', 1)]),
      measurements: [
        {
          ...amount('informal', 1),
          picklist_value_id: 'sprig-id',
          picklist_value: 'sprig',
        },
      ],
      nutrition_equivalent: {
        measurementType: 'informal',
        picklistValueId: 'sprig-id',
        picklistValue: 'Sprig',
        volume: { amount: 1, unitCode: 'tbsp' },
        weight: { amount: 2, unitCode: 'g' },
      },
      density: null,
    };

    render(
      <RecipeReaderProvider serves={2}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[basil]}
          recipeId="recipe-id"
          serves={2}
          steps={[]}
          volumeSystem="recipe"
          weightSystem="recipe"
        />
      </RecipeReaderProvider>,
    );

    fireEvent.click(
      screen.getByRole('combobox', {
        name: 'Change Basil quantity measure (currently 1 sprig of)',
      }),
    );
    expect(screen.getByRole('option', { name: 'Things: Sprig' })).toBeDefined();
    expect(screen.queryByRole('option', { name: /recipe measurement/i })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: 'Units' }));
    fireEvent.click(screen.getByRole('combobox', { name: 'Change Basil volume unit' }));
    expect(screen.getByRole('option', { name: 'Things (sprig)' })).toBeDefined();
    fireEvent.click(screen.getByRole('option', { name: 'Things (sprig)' }));
    expect(screen.getByRole('listitem').textContent).toContain('1 sprig of / 2 g basil');
  });

  it('renders divided portions and Size in Standard and Ingredient-first views', () => {
    render(
      <RecipeReaderProvider serves={4}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[
            {
              id: 'carrot-row',
              ingredient_id: 'carrot',
              ingredient_set_id: 'set-main',
              ingredient_name: 'Carrot',
              position: 0,
              is_main: false,
              detail: '',
              alternate_note: 'or parsnips',
              preparation: 'sliced',
              portion_one_ratio: 0.25,
              size_value: 1.25,
              size_unit: 'in',
              measurements: [
                {
                  id: 'carrot-count',
                  position: 0,
                  measurement_type: 'count',
                  amount_min: 8,
                  amount_max: null,
                  unit_code: null,
                  picklist_value_id: null,
                  picklist_value: null,
                },
              ],
            },
          ]}
          recipeId="recipe-id"
          serves={4}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    const standardItem = screen.getByRole('listitem');
    const standardText = standardItem.textContent ?? '';
    expect(standardText).toContain('8 carrot, sliced 1 ¼"');
    expect(standardText).toContain('divided 2 : 6');
    expect(standardText.indexOf('(or parsnips)')).toBeGreaterThan(
      standardText.indexOf('divided 2 : 6'),
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Ingredient view: Standard. Activate for Ingredient-first.',
      }),
    );
    const ingredientRow = screen.getByRole('row', { name: /carrot/u });
    const ingredientCell = ingredientRow.querySelector('.recipe-ingredient-column-ingredient');
    expect(ingredientCell?.querySelector('.recipe-reader-alternative-note')?.textContent).toBe(
      'or parsnips',
    );
    expect(screen.getByRole('columnheader', { name: 'divided' })).toBeDefined();
    expect(
      ingredientRow.querySelector('.recipe-ingredient-column-preparation')?.textContent,
    ).toContain('sliced 1 ¼"');
    const divideCell = ingredientRow.querySelector('.recipe-ingredient-column-divide');
    expect(divideCell?.querySelector('.recipe-ingredient-portion-label')?.textContent).toBe(
      'divided',
    );
    expect(divideCell?.textContent).toContain('2 : 6');
  });

  it('renders a separate Divide value for readers that preserve stored measurements', () => {
    render(
      <RecipeReaderProvider serves={4}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[
            {
              ...ingredientRow('public-carrot', 'Carrot', 0, [amount('count', 8)]),
              preparation: 'sliced',
              portion_one_ratio: 0.25,
            },
          ]}
          preserveStoredUnits
          recipeId="public-recipe-id"
          serves={4}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    expect(screen.getByRole('listitem').textContent).toContain('sliced');
    expect(screen.getByRole('listitem').textContent).toContain('divided 2 : 6');
    expect(screen.queryByRole('combobox')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Ingredient view: Standard. Activate for Ingredient-first.',
      }),
    );
    const row = screen.getByRole('row', { name: /carrot/u });
    expect(screen.getByRole('columnheader', { name: 'divided' })).toBeDefined();
    expect(row.querySelector('.recipe-ingredient-preparation-text')?.textContent).toBe('sliced');
    expect(row.querySelector('.recipe-ingredient-column-divide')?.textContent).toBe(
      'divided 2 : 6',
    );
  });

  it('renders legacy Preparation=divided as a separate Divide value', () => {
    render(
      <RecipeReaderProvider serves={2}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[
            {
              ...ingredientRow('legacy-row', 'Onion', 0, [amount('count', 2)]),
              preparation: 'divided',
              portion_one_ratio: 0.5,
            },
          ]}
          recipeId="recipe-id"
          serves={2}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    expect(
      screen.getByRole('listitem').querySelector('.recipe-ingredient-portion-label')?.textContent,
    ).toBe('divided');
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Ingredient view: Standard. Activate for Ingredient-first.',
      }),
    );
    const row = screen.getByRole('row', { name: /onion/u });
    expect(row.querySelector('.recipe-ingredient-preparation-text')?.textContent).toBe('');
    expect(row.querySelector('.recipe-ingredient-column-divide')?.textContent).toBe(
      'divided 1 : 1',
    );
  });

  it.each(canonicalUnitCases)(
    'converts supported unit %s/%s to its canonical unit and back',
    (dimension, unitCode, canonicalUnit, canonicalAmount) => {
      expect(convertUnitAmount(1, dimension, unitCode, canonicalUnit)).toBeCloseTo(
        canonicalAmount,
        10,
      );
      expect(convertUnitAmount(canonicalAmount, dimension, canonicalUnit, unitCode)).toBeCloseTo(
        1,
        10,
      );
    },
  );

  it('preserves a same-unit amount and formats fractions and decimal boundaries', () => {
    expect(convertUnitAmount(1.2345, 'volume', 'cup', 'cup')).toBe(1.2345);
    expect(formatQuantity(0.5)).toBe('½');
    expect(formatQuantity(2 + 1 / 4 + 0.029)).toBe('2 ¼');
    expect(formatQuantity(1 + 1 / 4 + 0.031)).toBe('1.28');
    expect(formatQuantity(1.234, 'metric')).toBe('1.23');
    expect(formatQuantity(1.236, 'metric')).toBe('1.24');
  });

  it.each([
    [1, 'volume', 'cup', 'ml', 236.5882365],
    [6, 'volume', 'tsp', 'tbsp', 2],
    [1, 'weight', 'lb', 'g', 453.59237],
    [1, 'weight', 'kg', 'lb', 1000 / 453.59237],
  ] as const)(
    'converts %s %s from %s to %s without intermediate rounding',
    (amount, dimension, fromUnit, toUnit, expected) => {
      expect(convertUnitAmount(amount, dimension, fromUnit, toUnit)).toBeCloseTo(expected, 10);
    },
  );

  it('rejects invalid units and conversions across dimensions', () => {
    expect(() => convertUnitAmount(1, 'volume', 'cup', 'g')).toThrow();
    expect(() => convertUnitAmount(1, 'weight', 'cup', 'g')).toThrow();
    expect(() => convertUnitAmount(1, 'volume', 'unknown', 'ml')).toThrow();
    expect(() => convertUnitAmount(0, 'volume', 'cup', 'ml')).toThrow();
  });

  it('calculates serving, multiply, and divide scale multipliers', () => {
    expect(getScaleMultiplier({ mode: 'servings', baseServings: 4, targetServings: 6 })).toBe(1.5);
    expect(getScaleMultiplier({ mode: 'multiply', factor: 2.5 })).toBe(2.5);
    expect(getScaleMultiplier({ mode: 'divide', divisor: 3 })).toBeCloseTo(1 / 3);
  });

  it.each([
    { mode: 'servings', baseServings: null, targetServings: 4 },
    { mode: 'servings', baseServings: 0, targetServings: 4 },
    { mode: 'servings', baseServings: 4, targetServings: 0 },
    { mode: 'multiply', factor: 0 },
    { mode: 'multiply', factor: Number.POSITIVE_INFINITY },
    { mode: 'divide', divisor: 0 },
    { mode: 'divide', divisor: 1.5 },
  ] as const)('rejects invalid scaling input $mode', (scale) => {
    expect(() => getScaleMultiplier(scale)).toThrow();
  });

  it('scales both range endpoints and preserves an absent upper endpoint', () => {
    expect(scaleAmountRange(2, 3, 2)).toEqual({ minimum: 4, maximum: 6 });
    expect(scaleAmountRange(1.5, null, 0.5)).toEqual({ minimum: 0.75, maximum: null });
    expect(() => scaleAmountRange(1, 2, 0)).toThrow();
    expect(() => scaleAmountRange(Number.MAX_VALUE, null, 2)).toThrow();
  });

  it('scales first and converts each unit dimension independently for display', () => {
    const display = transformIngredientForDisplay(flour, {
      multiplier: 2,
      unitSystems: { volume: 'metric', weight: 'us_customary' },
    });

    expect(formatIngredientDisplay(display)).toBe(
      '473.18-946.35 ml / 8.47 oz all-purpose flour, sifted',
    );
    expect(flour.measurements?.[0]).toMatchObject({
      amount_min: 1,
      amount_max: 2,
      unit_code: 'cup',
    });
  });

  it('preserves familiar fractions and simplifies smaller amounts for display', () => {
    const displayAmount = (
      measurement: RecipeIngredient['measurements'][number],
      multiplier = 1,
      weightSystem: MeasurementSystem = 'us_customary',
    ) =>
      transformIngredientForDisplay(
        ingredientRow('small-amount', 'Small amount', 0, [measurement]),
        { multiplier, unitSystems: { volume: 'us_customary', weight: weightSystem } },
      ).measurements?.[0];

    expect(displayAmount(amount('volume', 1 / 2, 'cup'))).toMatchObject({
      amount_min: 1 / 2,
      unit_code: 'cup',
    });
    expect(displayAmount(amount('volume', 1 / 2, 'qt'))).toMatchObject({
      amount_min: 1,
      unit_code: 'pt',
    });
    expect(displayAmount(amount('volume', 1 / 4, 'qt'))).toMatchObject({
      amount_min: 1,
      unit_code: 'cup',
    });
    expect(displayAmount(amount('volume', 1 / 4, 'pt'))).toMatchObject({
      amount_min: 1 / 2,
      unit_code: 'cup',
    });
    expect(displayAmount(amount('volume', 1, 'pt'), 1 / 4)).toMatchObject({
      amount_min: 1 / 2,
      unit_code: 'cup',
    });
    expect(displayAmount(amount('volume', 1 / 8, 'gal'), 1 / 4)).toMatchObject({
      amount_min: 1 / 2,
      unit_code: 'cup',
    });
    expect(displayAmount(amount('volume', 1 / 3, 'pt'))).toMatchObject({
      amount_min: 2 / 3,
      unit_code: 'cup',
    });
    expect(displayAmount(amount('volume', 3 / 4, 'pt'))).toMatchObject({
      amount_min: 3 / 4,
      unit_code: 'pt',
    });
    expect(displayAmount(amount('volume', 1 / 16, 'cup'))).toMatchObject({
      amount_min: 1,
      unit_code: 'tbsp',
    });
    expect(displayAmount(amount('volume', 1 / 12, 'cup'))).toMatchObject({
      amount_min: 4 / 3,
      unit_code: 'tbsp',
    });
    expect(displayAmount(amount('volume', 1 / 4, 'cup'), 0.5)).toMatchObject({
      amount_min: 2,
      unit_code: 'tbsp',
    });
    expect(displayAmount(amount('volume', 1 / 8, 'gal'))).toMatchObject({
      amount_min: 1,
      unit_code: 'pt',
    });
    expect(displayAmount(amount('volume', 1 / 8, 'tbsp'))).toMatchObject({
      amount_min: 3 / 8,
      unit_code: 'tsp',
    });
    expect(displayAmount(amount('volume', 1 / 4, 'tbsp'))).toMatchObject({
      amount_min: 3 / 4,
      unit_code: 'tsp',
    });
    expect(displayAmount(amount('weight', 1 / 8, 'lb'))).toMatchObject({
      amount_min: 2,
      unit_code: 'oz',
    });
    expect(displayAmount(amount('weight', 1 / 8, 'kg'), 1, 'metric')).toMatchObject({
      amount_min: 125,
      unit_code: 'g',
    });
    expect(displayAmount(amount('volume', 1 / 4, 'cup'))).toMatchObject({
      amount_min: 1 / 4,
      unit_code: 'cup',
    });
    expect(displayAmount(amount('volume', 1 / 4 + 0.001, 'cup'))).toMatchObject({
      amount_min: 1 / 4 + 0.001,
      unit_code: 'cup',
    });

    const scaledButter = transformIngredientForDisplay(
      ingredientRow('butter', 'Butter', 0, [amount('volume', 1 / 16, 'cup')]),
      {
        multiplier: 1 / 4,
        unitSystems: { volume: 'us_customary', weight: 'us_customary' },
      },
    );
    expect(scaledButter.ingredient_name).toBe('Butter');
    expect(scaledButter.measurements?.[0]).toMatchObject({
      amount_min: 3 / 4,
      unit_code: 'tsp',
    });
  });

  it('keeps Recipe-mode measurements within their saved systems and simplifies within them', () => {
    const mixed = transformIngredientForDisplay(flour, {
      multiplier: 2,
      unitSystems: { volume: 'recipe', weight: 'recipe' },
    });

    expect(mixed.measurements).toMatchObject([
      { amount_min: 2, amount_max: 4, unit_code: 'cup' },
      { amount_min: 240, amount_max: null, unit_code: 'g' },
    ]);

    const simplifiedRange = transformIngredientForDisplay(
      ingredientRow('butter', 'Butter', 0, [amount('weight', 1 / 8, 'lb', 1 / 4)]),
      {
        multiplier: 1,
        unitSystems: { volume: 'recipe', weight: 'recipe' },
      },
    );

    expect(simplifiedRange.measurements?.[0]).toMatchObject({
      amount_min: 2,
      amount_max: 4,
      unit_code: 'oz',
    });
  });

  it('uses an exact per-ingredient unit override without changing the source', () => {
    const display = transformIngredientForDisplay(flour, {
      multiplier: 1,
      unitSystems: { volume: 'metric', weight: 'metric' },
      unitOverrides: { volume: 'tbsp' },
    });

    expect(formatIngredientDisplay(display)).toBe('16-32 TBSP / 120 g all-purpose flour, sifted');
  });

  it('gives a per-ingredient unit override precedence over Recipe mode', () => {
    const display = transformIngredientForDisplay(
      ingredientRow('butter', 'Butter', 0, [amount('weight', 0.5, 'lb')]),
      {
        multiplier: 1,
        unitSystems: { volume: 'recipe', weight: 'recipe' },
        unitOverrides: { weight: 'g' },
      },
    );

    expect(display.measurements?.[0]?.unit_code).toBe('g');
    expect(display.measurements?.[0]?.amount_min).toBeCloseTo(0.5 * 453.59237, 10);
  });

  it('rejects unsupported account measurement systems', () => {
    expect(() =>
      transformIngredientForDisplay(flour, {
        multiplier: 1,
        unitSystems: {
          volume: 'imperial' as unknown as MeasurementSystemPreference,
          weight: 'us_customary',
        },
      }),
    ).toThrow();
  });

  it('scales Count and Things but leaves Feel phrases unchanged', () => {
    const ingredient: IngredientDisplayInput = {
      ingredient_name: 'Produce',
      detail: '',
      preparation: '',
      measurements: [
        {
          measurement_type: 'count',
          amount_min: 2,
          amount_max: 3,
          unit_code: null,
          picklist_value: null,
        },
        {
          measurement_type: 'informal',
          amount_min: 1,
          amount_max: null,
          unit_code: null,
          picklist_value: 'Bunch',
        },
        {
          measurement_type: 'unmeasured',
          amount_min: null,
          amount_max: null,
          unit_code: null,
          picklist_value: 'To taste',
        },
      ],
    };

    const display = transformIngredientForDisplay(ingredient, {
      multiplier: 2,
      unitSystems: { volume: 'metric', weight: 'metric' },
    });

    expect(formatIngredientDisplay(display)).toBe('4-6 / 2 bunches of produce to taste');
    expect(formatIngredientDisplay(ingredient)).toBe('2-3 / 1 bunch of produce to taste');
  });

  it('keeps the base ingredient when an invalid scale is submitted without base servings', () => {
    render(
      <RecipeReaderProvider serves={null}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[
            {
              id: 'flour-row',
              ingredient_id: 'flour',
              ingredient_set_id: 'set-main',
              ingredient_name: 'Flour',
              position: 0,
              is_main: true,
              detail: '',
              alternate_note: '',
              preparation: '',
              portion_one_ratio: null,
              size_value: null,
              size_unit: null,
              measurements: [
                {
                  id: 'flour-volume',
                  position: 0,
                  measurement_type: 'volume',
                  amount_min: 1,
                  amount_max: null,
                  unit_code: 'cup',
                  picklist_value_id: null,
                  picklist_value: null,
                },
              ],
            },
          ]}
          recipeId="recipe-id"
          serves={null}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Scale recipe' }));
    expect(screen.queryByRole('option', { name: 'Servings' })).toBeNull();
    fireEvent.change(screen.getByLabelText('By'), {
      target: { value: '0' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(screen.getByRole('alert').textContent).toContain('By must be a positive number.');
    expect(screen.getByRole('listitem').textContent?.replace(/\s+/gu, ' ').trim()).toBe(
      '1 cup flour',
    );
  });

  it('preserves stored units on the initial render when requested', () => {
    render(
      <RecipeReaderProvider serves={4}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[
            {
              id: 'flour-row',
              ingredient_id: 'flour',
              ingredient_set_id: 'set-main',
              ingredient_name: 'Flour',
              position: 0,
              is_main: true,
              detail: '',
              alternate_note: '',
              preparation: '',
              portion_one_ratio: null,
              size_value: null,
              size_unit: null,
              measurements: [
                {
                  id: 'flour-volume',
                  position: 0,
                  measurement_type: 'volume',
                  amount_min: 250,
                  amount_max: null,
                  unit_code: 'ml',
                  picklist_value_id: null,
                  picklist_value: null,
                },
              ],
            },
          ]}
          preserveStoredUnits
          recipeId="recipe-id"
          serves={4}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    expect(screen.getByRole('listitem').textContent?.replace(/\s+/gu, ' ').trim()).toBe(
      '250 ml flour',
    );
    expect(screen.getByRole('combobox', { name: 'Change Flour volume unit' })).toBeDefined();
  });

  it('does not expose private equivalents in a reader that preserves stored measurements', () => {
    const lemon: RecipeIngredient = {
      ...ingredientRow('public-lemon', 'Lemon', 0, [amount('count', 1)]),
      nutrition_equivalent: {
        measurementType: 'count',
        picklistValueId: null,
        picklistValue: null,
        volume: { amount: 1, unitCode: 'cup' },
        weight: null,
      },
      density: null,
    };

    render(
      <RecipeReaderProvider serves={1}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[lemon]}
          preserveStoredUnits
          recipeId="public-recipe-id"
          serves={1}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    expect(screen.getByRole('listitem').textContent?.replace(/\s+/gu, ' ').trim()).toBe('1 lemon');
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('preserves saved Things in a public reader without exposing private equivalents', () => {
    const basil: RecipeIngredient = {
      ...ingredientRow('public-basil', 'Basil', 0, [amount('informal', 1)]),
      measurements: [
        {
          ...amount('informal', 1),
          picklist_value_id: 'sprig-id',
          picklist_value: 'sprig',
        },
      ],
      nutrition_equivalent: {
        measurementType: 'informal',
        picklistValueId: 'sprig-id',
        picklistValue: 'sprig',
        volume: { amount: 1, unitCode: 'cup' },
        weight: null,
      },
      density: null,
    };

    render(
      <RecipeReaderProvider serves={1}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[basil]}
          preserveStoredUnits
          recipeId="public-recipe-id"
          serves={1}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    expect(screen.getByRole('listitem').textContent?.replace(/\s+/gu, ' ').trim()).toBe(
      '1 sprig of basil',
    );
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('stages scaling in a compact pane and commits it to the recipe Serves field', () => {
    render(
      <RecipeReaderProvider serves={4}>
        <dl>
          <div>
            <dt>Serves</dt>
            <RecipeServesControl serves={4} />
          </div>
          <div>
            <dt>Makes</dt>
            <RecipeMakesValue makesQuantity={2} makesThing="baby" />
          </div>
        </dl>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[
            {
              id: 'flour-row',
              ingredient_id: 'flour',
              ingredient_set_id: 'set-main',
              ingredient_name: 'Flour',
              position: 0,
              is_main: true,
              detail: '',
              alternate_note: '',
              preparation: '',
              portion_one_ratio: null,
              size_value: null,
              size_unit: null,
              measurements: [
                {
                  id: 'flour-volume',
                  position: 0,
                  measurement_type: 'volume',
                  amount_min: 1,
                  amount_max: null,
                  unit_code: 'cup',
                  picklist_value_id: null,
                  picklist_value: null,
                },
              ],
            },
          ]}
          recipeId="recipe-id"
          serves={4}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Scale recipe' }));
    expect(screen.getByRole('dialog', { name: 'Scale recipe' })).toBeDefined();
    const scalePicklist = screen.getByRole('combobox', { name: 'Scale' });
    fireEvent.click(scalePicklist);
    fireEvent.keyDown(scalePicklist, { key: 'ArrowDown' });
    fireEvent.keyDown(scalePicklist, { key: 'Tab' });
    expect(scalePicklist.textContent).toContain('Multiply');
    expect((screen.getByLabelText('By') as HTMLInputElement).value).toBe('2');

    fireEvent.change(screen.getByLabelText('By'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(screen.getByText('Serves 8')).toBeDefined();
    expect(screen.getByText('4 baby')).toBeDefined();
    expect(screen.getByRole('listitem').textContent?.replace(/\s+/gu, ' ').trim()).toBe(
      '2 cups flour',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Scale recipe' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByRole('dialog', { name: 'Scale recipe' })).toBeDefined();
    expect(screen.getByText('Serves 4')).toBeDefined();
    expect(screen.getByText('2 baby')).toBeDefined();
    expect(screen.getByRole('listitem').textContent?.replace(/\s+/gu, ' ').trim()).toBe(
      '1 cup flour',
    );
  });

  it('changes a measurement unit from its inline text picker', () => {
    render(
      <RecipeReaderProvider serves={4}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[
            {
              id: 'flour-row',
              ingredient_id: 'flour',
              ingredient_set_id: 'set-main',
              ingredient_name: 'Flour',
              position: 0,
              is_main: true,
              detail: '',
              alternate_note: '',
              preparation: '',
              portion_one_ratio: null,
              size_value: null,
              size_unit: null,
              measurements: [
                {
                  id: 'flour-volume',
                  position: 0,
                  measurement_type: 'volume',
                  amount_min: 1,
                  amount_max: null,
                  unit_code: 'cup',
                  picklist_value_id: null,
                  picklist_value: null,
                },
              ],
            },
          ]}
          recipeId="recipe-id"
          serves={4}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    fireEvent.click(screen.getByRole('combobox', { name: 'Change Flour volume unit' }));
    fireEvent.click(screen.getByRole('option', { name: 'TBSP' }));
    expect(screen.getByRole('listitem').textContent?.replace(/\s+/gu, ' ').trim()).toBe(
      '16 TBSP flour',
    );
    fireEvent.click(screen.getByRole('combobox', { name: 'Change Flour volume unit' }));
    expect(screen.queryByRole('option', { name: /recipe default/i })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: /^cup$/u }));
    expect(screen.getByRole('listitem').textContent?.replace(/\s+/gu, ' ').trim()).toBe(
      '1 cup flour',
    );
  });
});

describe('recipe ingredient sorting', () => {
  it('orders by each row’s first structured mention and appends unmentioned rows in entered order', () => {
    const saltId = '00000000-0000-4000-8000-000000000001';
    const onionId = '00000000-0000-4000-8000-000000000002';
    const flourId = '00000000-0000-4000-8000-000000000003';
    const sugarId = '00000000-0000-4000-8000-000000000004';
    const rows = [
      ingredientRow(saltId, 'Salt', 0),
      ingredientRow(onionId, 'Onion', 1),
      ingredientRow(flourId, 'Flour', 2),
      ingredientRow(sugarId, 'Sugar', 3),
    ];
    const steps = [
      instructionStep(
        1,
        `Use [[ingredient:${flourId}|flour]], then [[ingredient:${sugarId}|sugar]].`,
      ),
      instructionStep(
        0,
        `Literal #salt is not a link; use [[ingredient:${sugarId}|sugar]], then [[ingredient:${onionId}|onion]].`,
      ),
    ];

    expect(
      sortRecipeIngredients(rows, steps, 'instructions').map((row) => row.ingredient_name),
    ).toEqual(['Sugar', 'Onion', 'Flour', 'Salt']);
  });

  it('sorts names in either direction while preserving entered order for equal names', () => {
    const rows = [
      ingredientRow('banana', 'banana', 0),
      ingredientRow('apple', 'Apple', 2),
      ingredientRow('flour-later', 'flour', 3),
      ingredientRow('flour-first', 'Flour', 1),
    ];

    expect(
      sortRecipeIngredients(rows, [], 'alphabetical', 'ascending').map(
        (row) => row.ingredient_name,
      ),
    ).toEqual(['Apple', 'banana', 'Flour', 'flour']);
    expect(
      sortRecipeIngredients(rows, [], 'alphabetical', 'descending').map(
        (row) => row.ingredient_name,
      ),
    ).toEqual(['Flour', 'flour', 'banana', 'Apple']);
  });

  it('sorts normalized amounts inside fixed groups and keeps ties and non-numeric rows stable', () => {
    const rows = [
      ingredientRow('volume-large', 'Volume large', 0, [amount('volume', 1, 'cup')]),
      ingredientRow('count-eggs', 'Eggs', 1, [amount('count', 3)]),
      ingredientRow('feel', 'Salt', 2, [amount('unmeasured', null)]),
      ingredientRow('no-amount', 'Water', 3),
      ingredientRow('weight-grams', 'Weight grams', 4, [amount('weight', 500, 'g')]),
      ingredientRow('volume-small', 'Volume small', 5, [
        amount('volume', 1, 'tbsp', 2),
        amount('weight', 2000, 'g'),
      ]),
      ingredientRow('things', 'Cilantro', 6, [amount('informal', 1)]),
      ingredientRow('weight-pound', 'Weight pound', 7, [amount('weight', 1, 'lb')]),
      ingredientRow('count-tied', 'Eggs duplicate', 8, [amount('count', 3)]),
    ];
    const originalPositions = rows.map((row) => row.position);

    const ascending = sortRecipeIngredients(rows, [], 'size', 'ascending');
    expect(ascending.map((row) => row.id)).toEqual([
      'volume-small',
      'volume-large',
      'weight-pound',
      'weight-grams',
      'things',
      'count-eggs',
      'count-tied',
      'feel',
      'no-amount',
    ]);
    expect(sortRecipeIngredients(rows, [], 'size', 'descending').map((row) => row.id)).toEqual([
      'volume-large',
      'volume-small',
      'weight-grams',
      'weight-pound',
      'count-eggs',
      'count-tied',
      'things',
      'feel',
      'no-amount',
    ]);
    expect(ascending).not.toBe(rows);
    expect(rows.map((row) => row.position)).toEqual(originalPositions);
  });

  it('restores the exact entered order by position', () => {
    const rows = [
      ingredientRow('last', 'Last', 2),
      ingredientRow('first', 'First', 0),
      ingredientRow('middle', 'Middle', 1),
    ];

    expect(sortRecipeIngredients(rows, [], 'entered').map((row) => row.id)).toEqual([
      'first',
      'middle',
      'last',
    ]);
  });
});

describe('recipe reader views', () => {
  it('renders Standard alternative notes after row content and Ingredient-first notes below Specifics', () => {
    const rows = [
      {
        ...ingredientRow('milk-row', 'Milk', 0),
        detail: 'Whole',
        alternate_note: 'or half and half',
        preparation: 'softened',
      },
      {
        ...ingredientRow('chocolate-row', 'Hot Chocolate', 1),
        alternate_note: 'using milk',
      },
    ];

    render(
      <RecipeReaderProvider serves={null}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={rows}
          recipeId="recipe-id"
          serves={null}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'whole milk, softened (or half and half)',
      'hot chocolate (using milk)',
    ]);

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Ingredient view: Standard. Activate for Ingredient-first.',
      }),
    );

    const ingredientCells = screen
      .getByRole('table', { name: 'Recipe ingredients' })
      .querySelectorAll('tbody th.recipe-ingredient-column-ingredient');
    expect(ingredientCells).toHaveLength(2);
    expect(ingredientCells[0]?.querySelector('.recipe-reader-table-name')?.textContent).toBe(
      'milk',
    );
    expect(ingredientCells[0]?.querySelector('.recipe-reader-specifics')?.textContent).toBe(
      'whole',
    );
    expect(ingredientCells[0]?.querySelector('.recipe-reader-alternative-note')?.textContent).toBe(
      'or half and half',
    );
    expect(ingredientCells[1]?.querySelector('.recipe-reader-specifics')).toBeNull();
    expect(ingredientCells[1]?.querySelector('.recipe-reader-alternative-note')?.textContent).toBe(
      'using milk',
    );
  });

  it('renders non-empty ingredient sets as accessible dividers in both presentations', () => {
    const rows = [
      { ...ingredientRow('sauce-row', 'Tomato', 0), ingredient_set_id: 'set-sauce' },
      { ...ingredientRow('filling-row', 'Onion', 1), ingredient_set_id: 'set-filling' },
    ];
    const ingredientSets = [
      { id: 'set-sauce', label: 'For the sauce', position: 0 },
      { id: 'set-filling', label: 'For the filling', position: 1 },
      { id: 'set-unused', label: 'Unused section', position: 2 },
    ];

    render(
      <RecipeReaderProvider serves={null}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={rows}
          ingredientSets={ingredientSets}
          recipeId="recipe-id"
          serves={null}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    expect(screen.getByRole('heading', { name: 'For the sauce' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'For the filling' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Unused section' })).toBeNull();

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Ingredient view: Standard. Activate for Ingredient-first.',
      }),
    );

    expect(screen.getByRole('table', { name: 'Recipe ingredients' })).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: 'divided' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'For the sauce' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'For the filling' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Unused section' })).toBeNull();
  });

  it('extends Ingredient-first section dividers across the conditional Divide column', () => {
    const rows = [
      {
        ...ingredientRow('sauce-row', 'Tomato', 0, [amount('count', 2)]),
        ingredient_set_id: 'set-sauce',
        portion_one_ratio: 0.5,
      },
      { ...ingredientRow('filling-row', 'Onion', 1), ingredient_set_id: 'set-filling' },
    ];
    const ingredientSets = [
      { id: 'set-sauce', label: 'For the sauce', position: 0 },
      { id: 'set-filling', label: 'For the filling', position: 1 },
    ];

    render(
      <RecipeReaderProvider serves={null}>
        <RecipeReader
          defaultPresentation="ingredient_first"
          ingredients={rows}
          ingredientSets={ingredientSets}
          recipeId="recipe-id"
          serves={null}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    expect(screen.getByRole('columnheader', { name: 'divided' })).toBeDefined();
    const dividerHeading = screen.getByRole('heading', { name: 'For the filling' });
    const tableColumnCount = screen
      .getByRole('table', { name: 'Recipe ingredients' })
      .querySelectorAll('col').length;
    expect(dividerHeading.closest('tr')?.querySelector('th')?.colSpan).toBe(tableColumnCount);
  });

  it('switches presentations and sorts rows without changing their entered order', () => {
    const flourId = '00000000-0000-4000-8000-000000000011';
    const saltId = '00000000-0000-4000-8000-000000000012';
    const sugarId = '00000000-0000-4000-8000-000000000013';
    const rows = [
      ingredientRow(flourId, 'Flour', 0, [amount('volume', 1, 'cup')]),
      ingredientRow(saltId, 'Salt', 1, [amount('unmeasured', null)]),
      ingredientRow(sugarId, 'Sugar', 2, [amount('count', 2)]),
    ];
    const steps = [
      instructionStep(
        0,
        `Add [[ingredient:${sugarId}|sugar]], then [[ingredient:${flourId}|flour]].`,
      ),
    ];
    const originalPositions = rows.map((row) => row.position);

    render(
      <RecipeReaderProvider serves={null}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={rows}
          recipeId="recipe-id"
          serves={null}
          steps={steps}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    const presentation = screen.getByRole('button', {
      name: 'Ingredient view: Standard. Activate for Ingredient-first.',
    });
    fireEvent.click(presentation);

    const table = screen.getByRole('table', { name: 'Recipe ingredients' });
    const headers = Array.from(table.querySelectorAll('thead th'));
    expect(
      headers.map(
        (cell) =>
          cell.querySelector('.recipe-reader-label-desktop')?.textContent ?? cell.textContent,
      ),
    ).toEqual(['Ingredient', 'Volume', 'Weight', 'Amount', 'Preparation']);
    expect(
      headers.map((cell) => cell.querySelector('.recipe-reader-label-mobile')?.textContent ?? ''),
    ).toEqual(['', 'Vol', 'Wt', '', 'Prep']);
    const renderedRows = Array.from(table.querySelectorAll('tbody tr'));
    const sugarRow = renderedRows.find((row) =>
      row.querySelector('th')?.textContent?.includes('sugar'),
    );
    const saltRow = renderedRows.find((row) =>
      row.querySelector('th')?.textContent?.includes('salt'),
    );
    expect(sugarRow?.querySelector('.recipe-ingredient-column-volume')?.textContent).toContain('2');
    expect(sugarRow?.querySelector('.recipe-ingredient-column-weight')?.textContent).toBe('');
    expect(saltRow?.querySelector('.recipe-ingredient-column-volume')?.textContent).toContain(
      'to taste',
    );
    expect(saltRow?.querySelector('.recipe-ingredient-column-weight')?.textContent).toBe('');
    const sort = screen.getByRole('button', {
      name: 'Sort ingredients: Order Entered. Activate for Appears in Instructions.',
    });
    fireEvent.click(sort);
    expect(
      Array.from(table.querySelectorAll('tbody tr')).map((row) =>
        row.querySelector('th')?.textContent?.trim(),
      ),
    ).toEqual(['sugar', 'flour', 'salt']);

    fireEvent.click(sort);
    expect(
      Array.from(table.querySelectorAll('tbody tr')).map((row) =>
        row.querySelector('th')?.textContent?.trim(),
      ),
    ).toEqual(['flour', 'salt', 'sugar']);
    fireEvent.click(screen.getByRole('button', { name: 'Sort ascending' }));
    expect(
      Array.from(table.querySelectorAll('tbody tr')).map((row) =>
        row.querySelector('th')?.textContent?.trim(),
      ),
    ).toEqual(['sugar', 'salt', 'flour']);

    fireEvent.click(sort);
    fireEvent.click(sort);
    expect(
      Array.from(table.querySelectorAll('tbody tr')).map((row) =>
        row.querySelector('th')?.textContent?.trim(),
      ),
    ).toEqual(['flour', 'salt', 'sugar']);
    expect(rows.map((row) => row.position)).toEqual(originalPositions);
  });

  it('checks ingredients in cook mode and releases the wake lock when mode closes', async () => {
    const release = vi.fn(async () => {});
    const sentinel = {
      addEventListener: vi.fn(),
      release,
    };
    const request = vi.fn(async () => sentinel);
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request },
    });

    render(
      <RecipeReaderProvider serves={null}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[ingredientRow('flour-id', 'Flour', 0)]}
          recipeId="recipe-id"
          serves={null}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    const cookMode = screen.getByRole('switch', { name: 'Cook mode' });
    fireEvent.click(cookMode);
    await screen.findByText('standard, order entered, screen lock on');
    const flourCheck = screen.getByRole('checkbox', { name: 'Mark Flour complete' });
    fireEvent.click(flourCheck);
    expect((flourCheck as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole('listitem').getAttribute('data-checked')).toBe('true');

    fireEvent.click(cookMode);
    expect(release).toHaveBeenCalledOnce();
    expect(screen.queryByRole('checkbox', { name: 'Mark Flour complete' })).toBeNull();
  });

  it('keeps check-off available when screen wake lock is unsupported or rejected', async () => {
    render(
      <RecipeReaderProvider serves={null}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[ingredientRow('flour-id', 'Flour', 0)]}
          recipeId="recipe-id"
          serves={null}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    fireEvent.click(screen.getByRole('switch', { name: 'Cook mode' }));
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('not supported');
    });
    const flourCheck = screen.getByRole('checkbox', { name: 'Mark Flour complete' });
    fireEvent.click(flourCheck);
    expect((flourCheck as HTMLInputElement).checked).toBe(true);
  });

  it('keeps check-off available when the wake-lock request is rejected', async () => {
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: vi.fn().mockRejectedValue(new Error('Not allowed.')) },
    });

    render(
      <RecipeReaderProvider serves={null}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[ingredientRow('flour-id', 'Flour', 0)]}
          recipeId="recipe-id"
          serves={null}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    fireEvent.click(screen.getByRole('switch', { name: 'Cook mode' }));
    expect((await screen.findByRole('status')).textContent).toContain('could not be acquired');
    const flourCheck = screen.getByRole('checkbox', { name: 'Mark Flour complete' });
    fireEvent.click(flourCheck);
    expect((flourCheck as HTMLInputElement).checked).toBe(true);
  });

  it('reacquires a system-released wake lock when the document becomes visible', async () => {
    function makeSentinel() {
      let releaseListener = () => {};
      return {
        addEventListener: vi.fn((_type: string, listener: () => void) => {
          releaseListener = listener;
        }),
        release: vi.fn(async () => {}),
        releaseBySystem: () => releaseListener(),
      };
    }

    const first = makeSentinel();
    const second = makeSentinel();
    const request = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request },
    });

    const view = render(
      <RecipeReaderProvider serves={null}>
        <RecipeReader
          defaultPresentation="standard"
          ingredients={[ingredientRow('flour-id', 'Flour', 0)]}
          recipeId="recipe-id"
          serves={null}
          steps={[]}
          volumeSystem="us_customary"
          weightSystem="us_customary"
        />
      </RecipeReaderProvider>,
    );

    fireEvent.click(screen.getByRole('switch', { name: 'Cook mode' }));
    await screen.findByText('standard, order entered, screen lock on');
    first.releaseBySystem();
    await screen.findByText('Screen may turn off because the wake lock was released.');
    document.dispatchEvent(new Event('visibilitychange'));
    await screen.findByText('standard, order entered, screen lock on');
    expect(request).toHaveBeenCalledTimes(2);

    view.unmount();
    expect(second.release).toHaveBeenCalledOnce();
  });

  it('clears temporary check-off state when the recipe changes', () => {
    function renderRecipe(recipeId: string) {
      return (
        <RecipeReaderProvider serves={null}>
          <RecipeReader
            defaultPresentation="standard"
            ingredients={[ingredientRow('flour-id', 'Flour', 0)]}
            recipeId={recipeId}
            serves={null}
            steps={[]}
            volumeSystem="us_customary"
            weightSystem="us_customary"
          />
        </RecipeReaderProvider>
      );
    }

    const view = render(renderRecipe('first-recipe'));
    fireEvent.click(screen.getByRole('switch', { name: 'Cook mode' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mark Flour complete' }));
    expect(
      (screen.getByRole('checkbox', { name: 'Mark Flour complete' }) as HTMLInputElement).checked,
    ).toBe(true);

    view.rerender(renderRecipe('second-recipe'));
    expect(
      (screen.getByRole('switch', { name: 'Cook mode' }) as HTMLButtonElement).getAttribute(
        'aria-checked',
      ),
    ).toBe('false');
    expect(screen.queryByRole('checkbox', { name: 'Mark Flour complete' })).toBeNull();
  });
});
