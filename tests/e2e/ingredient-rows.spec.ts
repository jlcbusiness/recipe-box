import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { createTestUser, deleteTestUser, getLocalSupabaseConfig } from '../support/local-supabase';

function recipePayload(name: string, ingredientRows: unknown[]) {
  return {
    p_recipe_id: null,
    p_expected_version: null,
    p_name: name,
    p_food_type_id: null,
    p_state: 'want_to_try',
    p_verdict_id: null,
    p_enthusiasm_id: null,
    p_occasion_details: null,
    p_reason: null,
    p_serves: null,
    p_prep_time_minutes: null,
    p_mixing_time_minutes: null,
    p_marinate_time_minutes: null,
    p_chill_time_minutes: null,
    p_freeze_time_minutes: null,
    p_cook_time_minutes: null,
    p_bake_time_minutes: null,
    p_cooling_time_minutes: null,
    p_rest_time_minutes: null,
    p_total_time_minutes: null,
    p_notes_markdown: '',
    p_meal_type_ids: [],
    p_cuisine_ids: [],
    p_equipment_ids: [],
    p_ingredient_rows: ingredientRows,
  };
}
async function signIn(page: import('@playwright/test').Page, email: string, password: string) {
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(?:recipes|publications(?:\/[0-9a-f-]+)?)$/);
}

async function dragByPointer(page: Page, source: Locator, target: Locator) {
  const sourceRowId = await source.evaluate(
    (element) => element.closest<HTMLElement>('[data-row-id]')?.dataset.rowId,
  );
  const targetRowId = await target.evaluate(
    (element) => element.closest<HTMLElement>('[data-row-id]')?.dataset.rowId,
  );
  const sourceBounds = await source.boundingBox();
  const targetBounds = await target.boundingBox();
  if (!sourceRowId || !targetRowId || !sourceBounds || !targetBounds) {
    throw new Error('Both pointer drag targets must be visible.');
  }
  const rows = page.locator('.recipe-ingredient-table tbody tr[data-row-id]');
  const rowIds = await rows.evaluateAll((elements) =>
    elements
      .map((element) => element.getAttribute('data-row-id'))
      .filter((rowId): rowId is string => rowId !== null),
  );
  const sourceIndex = rowIds.indexOf(sourceRowId);
  const targetIndex = rowIds.indexOf(targetRowId);
  const sourceRow = page.locator(`.recipe-ingredient-table tbody tr[data-row-id="${sourceRowId}"]`);
  const targetRow = page.locator(`.recipe-ingredient-table tbody tr[data-row-id="${targetRowId}"]`);
  const sourceRowBounds = await sourceRow.boundingBox();
  const targetRowBounds = await targetRow.boundingBox();
  if (sourceIndex < 0 || targetIndex < 0 || !sourceRowBounds || !targetRowBounds) {
    throw new Error('Both pointer drag targets must belong to visible ingredient rows.');
  }
  const displacedIds =
    sourceIndex < targetIndex
      ? rowIds.slice(sourceIndex + 1, targetIndex + 1)
      : rowIds.slice(targetIndex, sourceIndex);
  const initialTops = new Map(
    await Promise.all(
      displacedIds.map(async (rowId) => {
        const bounds = await rows
          .filter({ has: page.locator(`[data-row-id="${rowId}"]`) })
          .boundingBox();
        if (!bounds) {
          throw new Error('Displaced ingredient rows must be visible before dragging.');
        }
        return [rowId, bounds.y] as const;
      }),
    ),
  );

  await page.mouse.move(
    sourceBounds.x + sourceBounds.width / 2,
    sourceBounds.y + sourceBounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    targetBounds.x + targetBounds.width / 2,
    targetBounds.y + targetBounds.height / 2,
    { steps: 8 },
  );
  await expect(sourceRow).toHaveAttribute('data-reorder-state', 'dragging');
  const expectedDisplacement = (sourceIndex < targetIndex ? -1 : 1) * sourceRowBounds.height;
  await expect
    .poll(async () => {
      const differences = await Promise.all(
        displacedIds.map(async (rowId) => {
          const bounds = await page
            .locator(`.recipe-ingredient-table tbody tr[data-row-id="${rowId}"]`)
            .boundingBox();
          return bounds
            ? Math.abs(bounds.y - (initialTops.get(rowId) ?? bounds.y) - expectedDisplacement)
            : Number.POSITIVE_INFINITY;
        }),
      );
      return Math.max(...differences);
    })
    .toBeLessThanOrEqual(2);
  const sourceGrabOffset = sourceBounds.y + sourceBounds.height / 2 - sourceRowBounds.y;
  const expectedSourceTop = targetBounds.y + targetBounds.height / 2 - sourceGrabOffset;
  await expect
    .poll(async () => {
      const bounds = await sourceRow.boundingBox();
      return bounds ? Math.abs(bounds.y - expectedSourceTop) : Number.POSITIVE_INFINITY;
    })
    .toBeLessThanOrEqual(2);
  const previewTops = new Map(
    await Promise.all(
      displacedIds.map(async (rowId) => {
        const bounds = await page
          .locator(`.recipe-ingredient-table tbody tr[data-row-id="${rowId}"]`)
          .boundingBox();
        if (!bounds) {
          throw new Error('Displaced ingredient rows must remain visible while dragging.');
        }
        return [rowId, bounds.y] as const;
      }),
    ),
  );
  const sourcePreviewTop = (await sourceRow.boundingBox())?.y;
  expect(sourcePreviewTop).toBeDefined();
  await page.mouse.up();
  const releasedSourceTop = (await sourceRow.boundingBox())?.y;
  expect(releasedSourceTop).toBeDefined();
  expect(Math.abs((releasedSourceTop ?? 0) - (sourcePreviewTop ?? 0))).toBeLessThanOrEqual(2);
  for (const [rowId, previewTop] of previewTops) {
    const displacedRow = page.locator(`.recipe-ingredient-table tbody tr[data-row-id="${rowId}"]`);
    const releasedTop = (await displacedRow.boundingBox())?.y;
    expect(releasedTop).toBeDefined();
    expect(Math.abs((releasedTop ?? 0) - previewTop)).toBeLessThanOrEqual(2);
  }
  await expect(sourceRow).toHaveCSS('transform', 'none');
  for (const rowId of displacedIds) {
    await expect(
      page.locator(`.recipe-ingredient-table tbody tr[data-row-id="${rowId}"]`),
    ).toHaveCSS('transform', 'none');
  }
}

test('ingredient rows are owner-scoped, ordered, and atomic @e2e @ingredientRows', async ({
  request,
}) => {
  const owner = await createTestUser(request);
  const other = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const ownerHeaders = {
    apikey: config.anonKey,
    Authorization: `Bearer ${owner.accessToken}`,
  };
  const otherHeaders = {
    apikey: config.anonKey,
    Authorization: `Bearer ${other.accessToken}`,
  };

  try {
    const rows = [
      {
        ingredient_id: null,
        ingredient_name: 'Basil',
        is_main: true,
        detail: 'fresh',
        alternate_note: '  or Thai basil  ',
        preparation: 'chopped',
      },
      {
        ingredient_id: null,
        ingredient_name: 'Sea salt',
        is_main: false,
        detail: '',
        alternate_note: '',
        preparation: 'to taste',
      },
    ];
    const createResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
      headers: ownerHeaders,
      data: recipePayload('Ingredient row fixture', rows),
    });
    expect(createResponse.ok(), await createResponse.text()).toBeTruthy();
    const [created] = await createResponse.json();

    const ingredientsResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id,name&account_id=eq.${owner.id}&order=name.asc`,
      { headers: ownerHeaders },
    );
    const ingredients = await ingredientsResponse.json();
    expect(ingredients.map((ingredient: { name: string }) => ingredient.name)).toEqual([
      'Basil',
      'Sea Salt',
    ]);
    const basil = ingredients.find((ingredient: { name: string }) => ingredient.name === 'Basil');

    const rowsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredients?select=position,ingredient_id,is_main,detail,alternate_note,preparation&recipe_id=eq.${created.id}&order=position.asc`,
      { headers: ownerHeaders },
    );
    expect(await rowsResponse.json()).toEqual([
      {
        position: 0,
        ingredient_id: basil.id,
        is_main: true,
        detail: 'fresh',
        alternate_note: 'or Thai basil',
        preparation: 'chopped',
      },
      {
        position: 1,
        ingredient_id: ingredients[1].id,
        is_main: false,
        detail: '',
        alternate_note: '',
        preparation: 'to taste',
      },
    ]);

    const duplicateNameSave = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
      headers: ownerHeaders,
      data: recipePayload('Second ingredient recipe', [
        {
          ingredient_id: null,
          ingredient_name: '  basil  ',
          is_main: false,
          detail: '',
          preparation: '',
        },
      ]),
    });
    expect(duplicateNameSave.ok(), await duplicateNameSave.text()).toBeTruthy();
    const ownerIngredients = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id,name&account_id=eq.${owner.id}`,
      { headers: ownerHeaders },
    );
    expect(await ownerIngredients.json()).toHaveLength(2);

    const hiddenIngredient = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id&id=eq.${basil.id}`,
      { headers: otherHeaders },
    );
    expect(await hiddenIngredient.json()).toEqual([]);
    const hiddenRows = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredients?select=position&recipe_id=eq.${created.id}`,
      { headers: otherHeaders },
    );
    expect(await hiddenRows.json()).toEqual([]);

    const directIngredientInsert = await request.post(`${config.apiUrl}/rest/v1/ingredients`, {
      headers: ownerHeaders,
      data: { account_id: owner.id, name: 'Direct write attempt' },
    });
    expect(directIngredientInsert.ok()).toBeFalsy();
    const directRecipeIngredientInsert = await request.post(
      `${config.apiUrl}/rest/v1/recipe_ingredients`,
      {
        headers: ownerHeaders,
        data: {
          account_id: owner.id,
          recipe_id: created.id,
          ingredient_id: basil.id,
          position: 2,
          is_main: false,
          detail: '',
          preparation: '',
        },
      },
    );
    expect(directRecipeIngredientInsert.ok()).toBeFalsy();
    const crossAccountSave = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
      headers: otherHeaders,
      data: recipePayload('Cross-account ingredient attempt', [
        {
          ingredient_id: basil.id,
          ingredient_name: null,
          is_main: false,
          detail: '',
          preparation: '',
        },
      ]),
    });
    expect(crossAccountSave.ok()).toBeFalsy();

    const updateResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
      headers: ownerHeaders,
      data: {
        ...recipePayload('Updated ingredient row fixture', [...rows].reverse()),
        p_recipe_id: created.id,
        p_expected_version: 1,
      },
    });
    expect(updateResponse.ok(), await updateResponse.text()).toBeTruthy();

    const staleResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
      headers: ownerHeaders,
      data: {
        ...recipePayload('Stale ingredient row fixture', [
          {
            ingredient_id: null,
            ingredient_name: 'Must not be created',
            is_main: false,
            detail: '',
            preparation: '',
          },
        ]),
        p_recipe_id: created.id,
        p_expected_version: 1,
      },
    });
    expect((await staleResponse.json()).code).toBe('PT409');
    const staleIngredientQuery = new URLSearchParams({
      select: 'id',
      account_id: `eq.${owner.id}`,
      name: 'eq.Must not be created',
    });
    const staleIngredientCheck = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?${staleIngredientQuery}`,
      { headers: ownerHeaders },
    );
    expect(await staleIngredientCheck.json()).toEqual([]);

    const savedRecipe = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=name,version&id=eq.${created.id}`,
      { headers: ownerHeaders },
    );
    expect(await savedRecipe.json()).toEqual([
      { name: 'Updated ingredient row fixture', version: 2 },
    ]);
    const savedRows = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredients?select=position,ingredient_id&recipe_id=eq.${created.id}&order=position.asc`,
      { headers: ownerHeaders },
    );
    expect(await savedRows.json()).toEqual([
      { position: 0, ingredient_id: ingredients[1].id },
      { position: 1, ingredient_id: basil.id },
    ]);
    const rollbackCheck = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id&id=eq.${basil.id}`,
      { headers: ownerHeaders },
    );
    expect(await rollbackCheck.json()).toHaveLength(1);

    const historyResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=event_type,before_data,after_data&record_id=eq.${created.id}&order=created_at.asc`,
      { headers: ownerHeaders },
    );
    const history = await historyResponse.json();
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({
      event_type: 'recipe.created',
      before_data: null,
      after_data: {
        ingredients: [
          {
            name: 'Basil',
            is_main: true,
            detail: 'fresh',
            alternate_note: 'or Thai basil',
            preparation: 'chopped',
          },
          { name: 'Sea Salt', is_main: false, detail: '', preparation: 'to taste' },
        ],
      },
    });
    expect(history[1].before_data.ingredients).toHaveLength(2);
    expect(history[1].after_data.ingredients[0].name).toBe('Sea Salt');
    expect(history[1].before_data.ingredients[0].alternate_note).toBe('or Thai basil');
    expect(history[1].after_data.ingredients[1].alternate_note).toBe('or Thai basil');
  } finally {
    await deleteTestUser(request, other);
    await deleteTestUser(request, owner);
  }
});

test('recipe ingredients save as owner-scoped links and appear in Used in, not Pairs With @e2e @recipeIngredientLink', async ({
  page,
  request,
}) => {
  const owner = await createTestUser(request);
  const otherOwner = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const ownerHeaders = {
    apikey: config.anonKey,
    Authorization: `Bearer ${owner.accessToken}`,
  };
  const otherHeaders = {
    apikey: config.anonKey,
    Authorization: `Bearer ${otherOwner.accessToken}`,
  };

  try {
    const targetResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
      headers: ownerHeaders,
      data: {
        ...recipePayload('Linked target recipe', []),
        p_serves: 4,
        p_notes_markdown: 'Notes for the linked target.',
      },
    });
    expect(targetResponse.ok(), await targetResponse.text()).toBeTruthy();
    const [target] = (await targetResponse.json()) as { id: string; version: number }[];
    const serviceHeaders = {
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${config.serviceRoleKey}`,
    };
    const nutritionSeedResponse = await request.patch(
      `${config.apiUrl}/rest/v1/recipes?id=eq.${target.id}&select=version`,
      {
        headers: { ...serviceHeaders, Prefer: 'return=representation' },
        data: { nutrition_overrides: { calories: 400 } },
      },
    );
    expect(nutritionSeedResponse.ok(), await nutritionSeedResponse.text()).toBeTruthy();
    const [nutritionSeed] = (await nutritionSeedResponse.json()) as { version: number }[];
    const targetVersion = nutritionSeed.version;
    const pairingSeedResponse = await request.post(`${config.apiUrl}/rest/v1/recipe_pairings`, {
      headers: serviceHeaders,
      data: {
        account_id: owner.id,
        source_recipe_id: target.id,
        linked_recipe_id: null,
        display_text: 'Garden salad',
        position: 0,
      },
    });
    expect(pairingSeedResponse.ok(), await pairingSeedResponse.text()).toBeTruthy();
    const referenceSeedResponse = await request.post(`${config.apiUrl}/rest/v1/recipe_references`, {
      headers: serviceHeaders,
      data: {
        account_id: owner.id,
        recipe_id: target.id,
        reference_type: 'printed_citation',
        publication_id: null,
        display_text: 'Family cookbook, p. 10',
        url: null,
        position: 0,
      },
    });
    expect(referenceSeedResponse.ok(), await referenceSeedResponse.text()).toBeTruthy();

    const foreignTargetResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
      headers: otherHeaders,
      data: recipePayload('Foreign linked recipe', []),
    });
    expect(foreignTargetResponse.ok(), await foreignTargetResponse.text()).toBeTruthy();
    const [foreignTarget] = (await foreignTargetResponse.json()) as {
      id: string;
      version: number;
    }[];

    const linkedRow = {
      ingredient_id: null,
      ingredient_name: null,
      linked_recipe_id: target.id,
      linked_recipe_name: 'Linked target recipe',
      is_main: true,
      detail: 'small batch',
      alternate_note: 'adjust seasoning',
      preparation: '',
      measurements: [
        {
          measurement_type: 'count',
          amount_min: 1,
          amount_max: null,
          unit_code: null,
          picklist_value_id: null,
          amount_is_a: false,
        },
      ],
    };
    const sourceResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
      headers: ownerHeaders,
      data: recipePayload('Recipe with linked ingredient', [linkedRow]),
    });
    expect(sourceResponse.ok(), await sourceResponse.text()).toBeTruthy();
    const [source] = (await sourceResponse.json()) as { id: string; version: number }[];

    const historyResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=event_type,after_data&record_id=eq.${source.id}&event_type=eq.recipe.created`,
      { headers: ownerHeaders },
    );
    expect(historyResponse.ok(), await historyResponse.text()).toBeTruthy();
    expect(await historyResponse.json()).toMatchObject([
      {
        after_data: {
          ingredients: [
            {
              ingredient_id: null,
              linked_recipe_id: target.id,
              linked_recipe_name: 'Linked target recipe',
              name: 'Linked target recipe',
            },
          ],
        },
      },
    ]);

    const mainIngredientSearchResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/search_recipes`,
      {
        headers: ownerHeaders,
        data: {
          p_query: null,
          p_filters: [
            { field: 'main_ingredient_text', operator: 'matches', value: 'linked target' },
          ],
          p_sort_key: 'name',
          p_limit: 50,
          p_offset: 0,
        },
      },
    );
    expect(
      mainIngredientSearchResponse.ok(),
      await mainIngredientSearchResponse.text(),
    ).toBeTruthy();
    expect(
      ((await mainIngredientSearchResponse.json()) as { recipe_name: string }[]).map(
        ({ recipe_name }) => recipe_name,
      ),
    ).toContain('Recipe with linked ingredient');
    const fullTextSearchResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/search_recipes`,
      {
        headers: ownerHeaders,
        data: {
          p_query: 'linked target recipe',
          p_filters: [],
          p_sort_key: 'name',
          p_limit: 50,
          p_offset: 0,
        },
      },
    );
    expect(fullTextSearchResponse.ok(), await fullTextSearchResponse.text()).toBeTruthy();
    expect(
      ((await fullTextSearchResponse.json()) as { recipe_name: string }[]).map(
        ({ recipe_name }) => recipe_name,
      ),
    ).toContain('Recipe with linked ingredient');

    const storedRowsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredients?select=ingredient_id,linked_recipe_id,linked_recipe_name,is_main,detail,alternate_note,preparation&recipe_id=eq.${source.id}`,
      { headers: ownerHeaders },
    );
    expect(await storedRowsResponse.json()).toEqual([
      {
        ingredient_id: null,
        linked_recipe_id: target.id,
        linked_recipe_name: 'Linked target recipe',
        is_main: true,
        detail: 'small batch',
        alternate_note: 'adjust seasoning',
        preparation: '',
      },
    ]);

    const catalogQuery = new URLSearchParams({
      select: 'id',
      account_id: `eq.${owner.id}`,
      name: 'eq.Linked target recipe',
    });
    const catalogResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?${catalogQuery}`,
      { headers: ownerHeaders },
    );
    expect(await catalogResponse.json()).toEqual([]);
    const pairingsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_pairings?select=id&source_recipe_id=eq.${source.id}`,
      { headers: ownerHeaders },
    );
    expect(await pairingsResponse.json()).toEqual([]);

    const alphaSourceResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
      headers: ownerHeaders,
      data: recipePayload('Alpha linked source', [
        { ...linkedRow },
        { ...linkedRow, detail: 'another portion' },
      ]),
    });
    expect(alphaSourceResponse.ok(), await alphaSourceResponse.text()).toBeTruthy();
    const [alphaSource] = (await alphaSourceResponse.json()) as {
      id: string;
      version: number;
    }[];

    await signIn(page, owner.email, owner.password);
    await page.goto(`/recipes/${target.id}`);
    const supportingContent = page.locator('.recipe-detail-supporting-content');
    await expect(supportingContent).toBeVisible();
    await expect(supportingContent.locator('h2:visible')).toHaveText([
      'Notes',
      'Used in',
      'Pairs With',
      'References',
    ]);
    await expect(page.getByRole('region', { name: 'Nutrition Per Serving' })).toBeVisible();
    const detailSectionHeadings = page.locator('.recipe-notes-nutrition h2:visible');

    const originalViewport = await page.evaluate(() => ({
      width: window.innerWidth,
      height: window.innerHeight,
    }));
    const nutritionSection = page.locator('.recipe-nutrition-section');
    for (const width of [1024, 761, 760, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const supportingBounds = await supportingContent.boundingBox();
      const nutritionBounds = await nutritionSection.boundingBox();
      if (!supportingBounds || !nutritionBounds) {
        throw new Error('Recipe detail columns must remain visible at every tested width.');
      }
      await expect(detailSectionHeadings).toHaveText(
        width >= 761
          ? ['Notes', 'Used in', 'Pairs With', 'References', 'Nutrition Per Serving']
          : ['Notes', 'Used in', 'Pairs With', 'Nutrition Per Serving', 'References'],
      );
      await expect(page.getByRole('heading', { name: 'References', exact: true })).toHaveCount(1);
      await expect(supportingContent.locator('h2:visible')).toHaveText(
        width >= 761
          ? ['Notes', 'Used in', 'Pairs With', 'References']
          : ['Notes', 'Used in', 'Pairs With'],
      );
      expect(supportingBounds.x + supportingBounds.width).toBeLessThanOrEqual(width);
      expect(nutritionBounds.x + nutritionBounds.width).toBeLessThanOrEqual(width);

      if (width >= 761) {
        expect(supportingBounds.x).toBeGreaterThanOrEqual(
          nutritionBounds.x + nutritionBounds.width,
        );
        expect(Math.abs(supportingBounds.y - nutritionBounds.y)).toBeLessThanOrEqual(2);
      } else {
        expect(supportingBounds.y).toBeLessThan(nutritionBounds.y);
        expect(Math.abs(supportingBounds.x - nutritionBounds.x)).toBeLessThanOrEqual(2);
        const referencesBounds = await page
          .locator('.recipe-detail-references-mobile')
          .boundingBox();
        if (!referencesBounds) {
          throw new Error('Mobile References must remain visible after Nutrition.');
        }
        expect(referencesBounds.y).toBeGreaterThanOrEqual(
          nutritionBounds.y + nutritionBounds.height,
        );
      }

      if (width < 761) {
        const documentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(documentWidth).toBeLessThanOrEqual(width);
      }
    }
    await page.setViewportSize(originalViewport);

    const usedInSection = page.locator('section[aria-labelledby="used-in-title"]');
    await expect(usedInSection).toBeVisible();
    await expect(usedInSection.locator('li')).toHaveText([
      'Alpha linked source',
      'Recipe with linked ingredient',
    ]);

    const trashAlphaResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/trash_recipe`, {
      headers: ownerHeaders,
      data: { p_recipe_id: alphaSource.id, p_expected_version: alphaSource.version },
    });
    expect(trashAlphaResponse.ok(), await trashAlphaResponse.text()).toBeTruthy();
    await page.reload();
    await expect(usedInSection.getByRole('link', { name: 'Alpha linked source' })).toHaveCount(0);
    await expect(usedInSection.getByText('Alpha linked source', { exact: true })).toBeVisible();

    const restoreAlphaResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/restore_recipe`, {
      headers: ownerHeaders,
      data: { p_recipe_id: alphaSource.id, p_expected_version: alphaSource.version + 1 },
    });
    expect(restoreAlphaResponse.ok(), await restoreAlphaResponse.text()).toBeTruthy();
    await page.reload();
    await expect(usedInSection.getByRole('link', { name: 'Alpha linked source' })).toBeVisible();

    const unusedTargetResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
      headers: ownerHeaders,
      data: {
        ...recipePayload('Unused target recipe', []),
        p_notes_markdown: 'Notes without nutrition.',
      },
    });
    expect(unusedTargetResponse.ok(), await unusedTargetResponse.text()).toBeTruthy();
    const [unusedTarget] = (await unusedTargetResponse.json()) as { id: string }[];
    const unusedTargetPairingResponse = await request.post(
      `${config.apiUrl}/rest/v1/recipe_pairings`,
      {
        headers: serviceHeaders,
        data: {
          account_id: owner.id,
          source_recipe_id: unusedTarget.id,
          linked_recipe_id: null,
          display_text: 'Roasted vegetables',
          position: 0,
        },
      },
    );
    expect(unusedTargetPairingResponse.ok(), await unusedTargetPairingResponse.text()).toBeTruthy();
    const unusedTargetReferenceResponse = await request.post(
      `${config.apiUrl}/rest/v1/recipe_references`,
      {
        headers: serviceHeaders,
        data: {
          account_id: owner.id,
          recipe_id: unusedTarget.id,
          reference_type: 'printed_citation',
          publication_id: null,
          display_text: 'Notes from home',
          url: null,
          position: 0,
        },
      },
    );
    expect(
      unusedTargetReferenceResponse.ok(),
      await unusedTargetReferenceResponse.text(),
    ).toBeTruthy();
    await page.goto(`/recipes/${unusedTarget.id}`);
    await expect(page.getByRole('heading', { name: 'Used in', exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Nutrition Per Serving' })).toHaveCount(0);
    const noNutritionGroup = page.locator('.recipe-notes-nutrition');
    const noNutritionContent = page.locator('.recipe-detail-supporting-content');
    await expect(noNutritionContent.locator('h2:visible')).toHaveText([
      'Notes',
      'Pairs With',
      'References',
    ]);
    await page.setViewportSize({ width: 1024, height: 900 });
    const noNutritionGroupBounds = await noNutritionGroup.boundingBox();
    const noNutritionContentBounds = await noNutritionContent.boundingBox();
    if (!noNutritionGroupBounds || !noNutritionContentBounds) {
      throw new Error('Recipe detail content must be visible when Nutrition is absent.');
    }
    expect(Math.abs(noNutritionContentBounds.x - noNutritionGroupBounds.x)).toBeLessThanOrEqual(2);
    expect(
      Math.abs(noNutritionContentBounds.width - noNutritionGroupBounds.width),
    ).toBeLessThanOrEqual(2);
    await page.setViewportSize(originalViewport);

    for (const linkedRecipeId of [foreignTarget.id, source.id]) {
      const rejectedResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
        headers: ownerHeaders,
        data: {
          ...recipePayload('Recipe with linked ingredient', [
            { ...linkedRow, linked_recipe_id: linkedRecipeId },
          ]),
          p_recipe_id: source.id,
          p_expected_version: source.version,
        },
      });
      expect(rejectedResponse.ok()).toBe(false);
    }

    const trashTargetResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/trash_recipe`, {
      headers: ownerHeaders,
      data: { p_recipe_id: target.id, p_expected_version: targetVersion },
    });
    expect(trashTargetResponse.ok(), await trashTargetResponse.text()).toBeTruthy();
    await page.goto(`/recipes/${source.id}`);
    await expect(page.getByRole('link', { name: /linked target recipe/i })).toHaveCount(0);
    await expect(
      page
        .getByRole('region', { name: 'Ingredients' })
        .getByRole('listitem')
        .filter({ hasText: /linked target recipe/i }),
    ).toContainText(/linked target recipe/i);

    const restoreTargetResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/restore_recipe`,
      {
        headers: ownerHeaders,
        data: { p_recipe_id: target.id, p_expected_version: targetVersion + 1 },
      },
    );
    expect(restoreTargetResponse.ok(), await restoreTargetResponse.text()).toBeTruthy();
    await page.reload();
    await expect(page.getByRole('link', { name: /linked target recipe/i })).toHaveAttribute(
      'href',
      `/recipes/${target.id}`,
    );

    const trashTargetAgainResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/trash_recipe`,
      {
        headers: ownerHeaders,
        data: { p_recipe_id: target.id, p_expected_version: targetVersion + 2 },
      },
    );
    expect(trashTargetAgainResponse.ok(), await trashTargetAgainResponse.text()).toBeTruthy();
    const purgeTargetResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/purge_trashed_item`,
      {
        headers: ownerHeaders,
        data: {
          p_item_type: 'recipe',
          p_item_id: target.id,
          p_expected_version: targetVersion + 3,
          p_recipe_disposition: null,
        },
      },
    );
    expect(purgeTargetResponse.ok(), await purgeTargetResponse.text()).toBeTruthy();

    const unchangedRowsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredients?select=linked_recipe_id,linked_recipe_name&recipe_id=eq.${source.id}`,
      { headers: ownerHeaders },
    );
    expect(await unchangedRowsResponse.json()).toEqual([
      { linked_recipe_id: null, linked_recipe_name: 'Linked target recipe' },
    ]);
  } finally {
    await deleteTestUser(request, otherOwner);
    await deleteTestUser(request, owner);
  }
});

test('## selects a recipe ingredient and preserves its count and notes on desktop and mobile @e2e @a11y @recipeIngredientLink', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const headers = {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };

  try {
    const targetResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
      headers,
      data: recipePayload('Roast Chicken', []),
    });
    expect(targetResponse.ok(), await targetResponse.text()).toBeTruthy();
    const [target] = (await targetResponse.json()) as { id: string }[];

    await signIn(page, user.email, user.password);
    for (const viewport of [
      { width: 1024, height: 768 },
      { width: 390, height: 520 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/recipes/new');
      const sourceName = `Recipe link ${viewport.width}`;
      await page.getByLabel('Name').fill(sourceName);

      const isMobile = viewport.width <= 900;
      const list = page.getByRole('table', {
        name: isMobile ? 'Recipe ingredients on mobile' : 'Recipe ingredients',
        exact: true,
      });
      let editor: Locator;
      let ingredientInput: Locator;
      if (isMobile) {
        await list.getByRole('button', { name: 'Enter ingredient' }).click();
        editor = page.getByRole('dialog', { name: 'Ingredient details' });
        ingredientInput = editor.getByRole('combobox', { name: 'Ingredient', exact: true });
      } else {
        await list.locator('[aria-label="Add ingredient row"]').click();
        editor = list;
        ingredientInput = page.getByRole('combobox', { name: 'Ingredient, row 1' });
      }

      await ingredientInput.fill('#roast');
      await expect(page.getByRole('option', { name: /Roast Chicken/ })).toHaveCount(0);
      if (!isMobile) {
        await ingredientInput.press('Escape');
        await expect(list.locator('tbody tr[data-row-id]')).toHaveCount(1);
        await list.locator('[aria-label="Add ingredient row"]').click();
      }
      ingredientInput = isMobile
        ? editor.getByRole('combobox', { name: 'Ingredient', exact: true })
        : page.getByRole('combobox', { name: 'Ingredient, row 1' });
      await ingredientInput.fill('##roast');
      const recipeSuggestion = page.getByRole('option', { name: 'Roast Chicken', exact: true });
      await expect(recipeSuggestion).toBeVisible();
      if (isMobile) {
        await recipeSuggestion.click();
      } else {
        await ingredientInput.press('ArrowDown');
        await ingredientInput.press('Enter');
      }
      if (isMobile) {
        await expect(ingredientInput).toHaveValue('##roast-chicken');
      } else {
        const ingredientCell = list.getByRole('cell', { name: 'Ingredient, row 1' });
        await expect(ingredientCell).toHaveText('Roast Chicken');
        await ingredientCell.click();
        ingredientInput = page.getByRole('combobox', { name: 'Ingredient, row 1' });
        await expect(ingredientInput).toHaveValue('##roast-chicken');
      }
      await expect(page.getByRole('textbox', { name: 'Count amount, row 1' })).toHaveValue('1');

      if (isMobile) {
        await expect(
          editor.getByRole('combobox', { name: 'Preparation', exact: true }),
        ).toHaveCount(0);
        await editor.getByRole('textbox', { name: 'Specifics' }).fill('variation');
        await editor.getByRole('textbox', { name: 'Alternative / note' }).fill('adjust seasoning');
        await editor.getByRole('button', { name: 'Submit' }).click();
      } else {
        await expect(list.locator('[aria-label="Preparation, row 1"]')).toHaveText('');
        await list.locator('[aria-label="Specifics, row 1"]').click();
        await page.getByRole('textbox', { name: 'Specifics, row 1' }).fill('variation');
        await page.keyboard.press('Enter');
        await list.locator('[aria-label="Alternative / note, row 1"]').click();
        await page
          .getByRole('textbox', { name: 'Alternative / note, row 1' })
          .fill('adjust seasoning');
        await page.keyboard.press('Enter');
      }

      await page.getByRole('button', { name: 'Save recipe' }).click();
      await expect(page.getByRole('heading', { name: sourceName, exact: true })).toBeVisible();
      await expect(page.getByText(/variation/i)).toBeVisible();
      await expect(page.getByText(/adjust seasoning/i)).toBeVisible();
      const ingredientSurface = isMobile
        ? '.recipe-ingredient-first-table-scroll'
        : '.recipe-ingredient-list';
      const accessibility = await new AxeBuilder({ page }).include(ingredientSurface).analyze();
      expect(accessibility.violations).toEqual([]);
      if (isMobile) {
        const layout = await page.evaluate(() => ({
          width: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
        }));
        expect(layout.scrollWidth).toBeLessThanOrEqual(layout.width);
      }
      await page.reload();
      await expect(page.getByRole('heading', { name: sourceName, exact: true })).toBeVisible();
      await expect(page.getByText(/variation/i)).toBeVisible();
      await expect(page.getByText(/adjust seasoning/i)).toBeVisible();
      const targetLink = page.getByRole('link', { name: /roast chicken/i });
      await expect(targetLink).toHaveAttribute('href', `/recipes/${target.id}`);
      await expect(targetLink).toHaveCSS('text-decoration-line', 'underline');
      await targetLink.click();
      await expect(page.getByRole('heading', { name: 'Roast Chicken', exact: true })).toBeVisible();
    }
  } finally {
    await deleteTestUser(request, user);
  }
});

test('ingredient catalog merge preserves repeated rows, measurements, mentions, and history @e2e @ingredientCatalog', async ({
  request,
}) => {
  const owner = await createTestUser(request);
  const other = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const ownerHeaders = {
    apikey: config.anonKey,
    Authorization: `Bearer ${owner.accessToken}`,
  };
  const otherHeaders = {
    apikey: config.anonKey,
    Authorization: `Bearer ${other.accessToken}`,
  };
  const sourceRowIds = [
    '11111111-1111-4111-8111-111111111111',
    '33333333-3333-4333-8333-333333333333',
  ];
  const targetRowId = '22222222-2222-4222-8222-222222222222';
  const sourceStepIds = [
    '44444444-4444-4444-8444-444444444444',
    '55555555-5555-4555-8555-555555555555',
  ];

  function recipeWithIngredients(name: string, rowIds: string[], stepId: string) {
    const sourceMarker = `[[ingredient:${rowIds[0]}|ground-pepper]]`;
    const rows = rowIds.map((id, index) => ({
      recipe_ingredient_id: id,
      ingredient_set_id: id,
      ingredient_id: null,
      ingredient_name: index === 1 ? 'Pepper' : 'Ground pepper',
      is_main: index === 0,
      detail: index === 0 ? 'freshly cracked' : 'fine',
      preparation: index === 0 ? 'cracked' : 'measured',
      measurements: [
        {
          measurement_type: 'volume',
          amount_min: index + 1,
          amount_max: null,
          unit_code: 'tbsp',
          picklist_value_id: null,
        },
      ],
    }));
    return {
      ...recipePayload(name, rows),
      p_ingredient_sets: rowIds.map((id, index) => ({
        id,
        label: index === 0 ? 'Main' : 'For the sauce',
        position: index,
      })),
      p_instruction_steps: [
        {
          id: stepId,
          position: 0,
          content_markdown: `Add ${sourceMarker}.`,
          plain_text: 'Add #ground-pepper.',
        },
      ],
      p_publication_id: null,
      p_publication_page: null,
      p_recipe_url: null,
      p_recipe_relationships: { references: [] },
      p_tag_ids: [],
    };
  }

  try {
    const firstRecipeResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/save_recipe_with_ingredient_sets`,
      {
        headers: ownerHeaders,
        data: recipeWithIngredients(
          'Catalog merge repeated rows',
          [sourceRowIds[0], targetRowId],
          sourceStepIds[0],
        ),
      },
    );
    expect(firstRecipeResponse.ok(), await firstRecipeResponse.text()).toBeTruthy();
    const secondRecipeResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/save_recipe_with_ingredient_sets`,
      {
        headers: ownerHeaders,
        data: recipeWithIngredients(
          'Catalog merge second recipe',
          [sourceRowIds[1]],
          sourceStepIds[1],
        ),
      },
    );
    expect(secondRecipeResponse.ok(), await secondRecipeResponse.text()).toBeTruthy();

    const catalogResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id,name,sort_order&account_id=eq.${owner.id}&order=name.asc`,
      { headers: ownerHeaders },
    );
    expect(catalogResponse.ok()).toBeTruthy();
    const catalog = (await catalogResponse.json()) as { id: string; name: string }[];
    const source = catalog.find((ingredient) => ingredient.name === 'Ground Pepper');
    const target = catalog.find((ingredient) => ingredient.name === 'Pepper');
    expect(source).toBeDefined();
    expect(target).toBeDefined();
    if (!source || !target) throw new Error('Catalog fixture ingredients were not created.');

    const hiddenMutation = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
      {
        headers: otherHeaders,
        data: {
          p_action: 'merge',
          p_expected_revision: 1,
          p_ingredient_id: source.id,
          p_replacement_id: target.id,
        },
      },
    );
    expect(hiddenMutation.ok()).toBeFalsy();

    const revisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_revisions?select=revision&account_id=eq.${owner.id}`,
      { headers: ownerHeaders },
    );
    expect(revisionResponse.ok()).toBeTruthy();
    const [{ revision }] = (await revisionResponse.json()) as { revision: number }[];

    const mergeResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
      {
        headers: ownerHeaders,
        data: {
          p_action: 'merge',
          p_expected_revision: revision,
          p_ingredient_id: source.id,
          p_replacement_id: target.id,
        },
      },
    );
    expect(mergeResponse.ok(), await mergeResponse.text()).toBeTruthy();

    const rowsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredients?select=id,recipe_id,ingredient_id,position,is_main,detail,preparation&account_id=eq.${owner.id}&id=in.(${sourceRowIds.join(',')},${targetRowId})&order=recipe_id,position`,
      { headers: ownerHeaders },
    );
    expect(await rowsResponse.json()).toEqual(
      expect.arrayContaining([
        {
          id: sourceRowIds[0],
          recipe_id: expect.any(String),
          ingredient_id: target.id,
          position: 0,
          is_main: true,
          detail: 'freshly cracked',
          preparation: 'cracked',
        },
        {
          id: targetRowId,
          recipe_id: expect.any(String),
          ingredient_id: target.id,
          position: 1,
          is_main: false,
          detail: 'fine',
          preparation: 'measured',
        },
        {
          id: sourceRowIds[1],
          recipe_id: expect.any(String),
          ingredient_id: target.id,
          position: 0,
          is_main: true,
          detail: 'freshly cracked',
          preparation: 'cracked',
        },
      ]),
    );

    const measurementsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredient_measurements?select=recipe_ingredient_id,amount_min,unit_code&recipe_ingredient_id=in.(${sourceRowIds.join(',')},${targetRowId})&order=recipe_ingredient_id`,
      { headers: ownerHeaders },
    );
    expect(await measurementsResponse.json()).toEqual([
      { recipe_ingredient_id: sourceRowIds[0], amount_min: 1, unit_code: 'tbsp' },
      { recipe_ingredient_id: targetRowId, amount_min: 2, unit_code: 'tbsp' },
      { recipe_ingredient_id: sourceRowIds[1], amount_min: 1, unit_code: 'tbsp' },
    ]);

    const mentionsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_step_mentions?select=recipe_ingredient_id&recipe_step_id=in.(${sourceStepIds.join(',')})&order=recipe_step_id`,
      { headers: ownerHeaders },
    );
    expect(await mentionsResponse.json()).toEqual([
      { recipe_ingredient_id: sourceRowIds[0] },
      { recipe_ingredient_id: sourceRowIds[1] },
    ]);

    const historyResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=record_id,event_type,before_data,after_data&account_id=eq.${owner.id}&order=created_at.asc`,
      { headers: ownerHeaders },
    );
    const history = (await historyResponse.json()) as {
      record_id: string;
      event_type: string;
      before_data: { ingredients: { name: string }[] };
      after_data: { ingredients: { name: string }[] };
    }[];
    const mergeEvents = history.filter((event) => event.event_type === 'recipe.updated');
    expect(mergeEvents).toHaveLength(2);
    expect(mergeEvents.map((event) => event.before_data.ingredients[0]?.name)).toEqual([
      'Ground Pepper',
      'Ground Pepper',
    ]);
    expect(mergeEvents.map((event) => event.after_data.ingredients[0]?.name)).toEqual([
      'Pepper',
      'Pepper',
    ]);

    const catalogHistoryResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_history?select=event_type,affected_recipe_ids&account_id=eq.${owner.id}&event_type=eq.ingredient.merged`,
      { headers: ownerHeaders },
    );
    expect(await catalogHistoryResponse.json()).toEqual([
      {
        event_type: 'ingredient.merged',
        affected_recipe_ids: expect.arrayContaining(mergeEvents.map((event) => event.record_id)),
      },
    ]);
  } finally {
    await deleteTestUser(request, other);
    await deleteTestUser(request, owner);
  }
});

test('ingredient catalog rename records before and after recipe snapshots @e2e @ingredientCatalog', async ({
  request,
}) => {
  const owner = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const ownerHeaders = {
    apikey: config.anonKey,
    Authorization: `Bearer ${owner.accessToken}`,
  };
  const rowId = '66666666-6666-4666-8666-666666666666';
  const stepId = '77777777-7777-4777-8777-777777777777';

  try {
    const recipeResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
      headers: ownerHeaders,
      data: {
        ...recipePayload('Catalog rename history fixture', [
          {
            recipe_ingredient_id: rowId,
            ingredient_id: null,
            ingredient_name: 'Cumin',
            is_main: true,
            detail: 'whole',
            preparation: 'toasted',
            measurements: [],
          },
        ]),
        p_instruction_steps: [
          {
            id: stepId,
            position: 0,
            content_markdown: `Toast [[ingredient:${rowId}|cumin]].`,
            plain_text: 'Toast #cumin.',
          },
        ],
      },
    });
    expect(recipeResponse.ok(), await recipeResponse.text()).toBeTruthy();
    const [{ id: recipeId }] = await recipeResponse.json();

    const revisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_revisions?select=revision&account_id=eq.${owner.id}`,
      { headers: ownerHeaders },
    );
    const [{ revision }] = (await revisionResponse.json()) as { revision: number }[];
    const ingredientResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id&account_id=eq.${owner.id}&name=eq.Cumin`,
      { headers: ownerHeaders },
    );
    const [{ id: ingredientId }] = await ingredientResponse.json();

    const renameResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
      {
        headers: ownerHeaders,
        data: {
          p_action: 'rename',
          p_expected_revision: revision,
          p_ingredient_id: ingredientId,
          p_name: 'Toasted cumin',
        },
      },
    );
    expect(renameResponse.ok(), await renameResponse.text()).toBeTruthy();

    const historyResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=event_type,before_data,after_data&record_id=eq.${recipeId}&order=created_at.asc`,
      { headers: ownerHeaders },
    );
    const history = await historyResponse.json();
    expect(history).toHaveLength(2);
    expect(history[1].before_data.ingredients).toMatchObject([
      { name: 'Cumin', is_main: true, detail: 'whole', preparation: 'toasted' },
    ]);
    expect(history[1].after_data.ingredients).toMatchObject([
      { name: 'Toasted Cumin', is_main: true, detail: 'whole', preparation: 'toasted' },
    ]);
    expect(history[1].after_data.steps[0].mentions).toEqual([
      { position: 0, recipe_ingredient_id: rowId, portion_ordinal: null },
    ]);

    const catalogHistoryResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_history?select=event_type,affected_recipe_ids&account_id=eq.${owner.id}&event_type=eq.ingredient.renamed`,
      { headers: ownerHeaders },
    );
    expect(await catalogHistoryResponse.json()).toEqual([
      { event_type: 'ingredient.renamed', affected_recipe_ids: [recipeId] },
    ]);
  } finally {
    await deleteTestUser(request, owner);
  }
});

test('ingredient catalog normalizes names and rejects duplicates and stale revisions @e2e @ingredientCatalog', async ({
  request,
}) => {
  const owner = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const ownerHeaders = {
    apikey: config.anonKey,
    Authorization: `Bearer ${owner.accessToken}`,
  };

  try {
    const revisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_revisions?select=revision&account_id=eq.${owner.id}`,
      { headers: ownerHeaders },
    );
    expect(revisionResponse.ok()).toBeTruthy();
    const [{ revision }] = (await revisionResponse.json()) as { revision: number }[];

    const addResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
      {
        headers: ownerHeaders,
        data: {
          p_action: 'add',
          p_expected_revision: revision,
          p_name: '  bAsIl  ',
        },
      },
    );
    expect(addResponse.ok(), await addResponse.text()).toBeTruthy();

    const ingredientResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id,name&account_id=eq.${owner.id}&name=eq.Basil`,
      { headers: ownerHeaders },
    );
    expect(await ingredientResponse.json()).toEqual([{ id: expect.any(String), name: 'Basil' }]);
    const [{ id: basilId }] = (await ingredientResponse.json()) as { id: string; name: string }[];

    const duplicateResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
      {
        headers: ownerHeaders,
        data: {
          p_action: 'add',
          p_expected_revision: revision + 1,
          p_name: 'bASIL',
        },
      },
    );
    expect(duplicateResponse.ok()).toBeFalsy();
    expect(await duplicateResponse.json()).toMatchObject({ code: '23505' });

    const staleResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
      {
        headers: ownerHeaders,
        data: {
          p_action: 'add',
          p_expected_revision: revision,
          p_name: 'Thyme',
        },
      },
    );
    expect(staleResponse.ok()).toBeFalsy();
    expect(await staleResponse.json()).toMatchObject({ code: 'PT409' });

    const finalCatalogResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id,name&account_id=eq.${owner.id}&order=name.asc`,
      { headers: ownerHeaders },
    );
    expect(await finalCatalogResponse.json()).toEqual([{ id: basilId, name: 'Basil' }]);
    const finalRevisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_revisions?select=revision&account_id=eq.${owner.id}`,
      { headers: ownerHeaders },
    );
    expect(await finalRevisionResponse.json()).toEqual([{ revision: revision + 1 }]);
  } finally {
    await deleteTestUser(request, owner);
  }
});

test('deleting a referenced ingredient requires a replacement and is atomic @e2e @ingredientCatalog', async ({
  request,
}) => {
  const owner = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const ownerHeaders = {
    apikey: config.anonKey,
    Authorization: `Bearer ${owner.accessToken}`,
  };

  try {
    const recipeResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
      headers: ownerHeaders,
      data: recipePayload('Referenced ingredient delete fixture', [
        {
          ingredient_id: null,
          ingredient_name: 'Cumin',
          is_main: true,
          detail: 'whole',
          preparation: 'toasted',
          measurements: [],
        },
      ]),
    });
    expect(recipeResponse.ok(), await recipeResponse.text()).toBeTruthy();
    const [{ id: recipeId }] = await recipeResponse.json();

    const ingredientResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id,name&account_id=eq.${owner.id}&name=eq.Cumin`,
      { headers: ownerHeaders },
    );
    expect(ingredientResponse.ok()).toBeTruthy();
    const [{ id: ingredientId }] = (await ingredientResponse.json()) as {
      id: string;
      name: string;
    }[];
    const revisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_revisions?select=revision&account_id=eq.${owner.id}`,
      { headers: ownerHeaders },
    );
    const [{ revision }] = (await revisionResponse.json()) as { revision: number }[];

    const deleteResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
      {
        headers: ownerHeaders,
        data: {
          p_action: 'delete',
          p_expected_revision: revision,
          p_ingredient_id: ingredientId,
          p_replacement_id: null,
        },
      },
    );
    expect(deleteResponse.ok()).toBeFalsy();
    expect(await deleteResponse.json()).toMatchObject({
      code: '23514',
      message: 'Choose a replacement for this referenced ingredient.',
    });

    const rowResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredients?select=id,ingredient_id&account_id=eq.${owner.id}&recipe_id=eq.${recipeId}`,
      { headers: ownerHeaders },
    );
    expect(await rowResponse.json()).toEqual([
      { id: expect.any(String), ingredient_id: ingredientId },
    ]);
    const retainedIngredientResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id&account_id=eq.${owner.id}&id=eq.${ingredientId}`,
      { headers: ownerHeaders },
    );
    expect(await retainedIngredientResponse.json()).toEqual([{ id: ingredientId }]);
    const finalRevisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_revisions?select=revision&account_id=eq.${owner.id}`,
      { headers: ownerHeaders },
    );
    expect(await finalRevisionResponse.json()).toEqual([{ revision }]);
  } finally {
    await deleteTestUser(request, owner);
  }
});

test('desktop rows reorder by pointer and Ctrl+Arrow and reload @e2e @a11y @ingredientRows', async ({
  page,
  request,
}, testInfo) => {
  test.skip(
    testInfo.project.name === 'Fold 6',
    'The desktop ingredient table is hidden on Fold 6.',
  );
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const ownerHeaders = {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };

  try {
    const revisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_revisions?select=revision&account_id=eq.${user.id}`,
      { headers: ownerHeaders },
    );
    expect(revisionResponse.ok()).toBeTruthy();
    const [{ revision }] = (await revisionResponse.json()) as { revision: number }[];
    let expectedRevision = revision;
    for (const name of [
      'Fresh Basil',
      'Basil',
      'Thai Basil',
      'Black Pepper',
      'Pepper',
      'Red Pepper Flakes',
    ]) {
      const addResponse = await request.post(
        `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
        {
          headers: ownerHeaders,
          data: {
            p_action: 'add',
            p_expected_revision: expectedRevision,
            p_name: name,
          },
        },
      );
      expect(addResponse.ok(), await addResponse.text()).toBeTruthy();
      expectedRevision += 1;
    }

    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Keyboard ingredient rows');
    const topSaveButton = page.locator('.recipe-form-save-row button');
    await expect(topSaveButton).toBeVisible();
    await expect(page.locator('.recipe-form-actions .recipe-primary-button')).toHaveCount(0);
    const saveButtonBounds = await topSaveButton.boundingBox();
    const instructionsBounds = await page
      .locator('.recipe-instruction-section:not(.recipe-pre-instruction-section)')
      .boundingBox();
    const timeSectionBounds = await page.locator('.recipe-time-fieldset').boundingBox();
    expect(saveButtonBounds).not.toBeNull();
    expect(instructionsBounds).not.toBeNull();
    expect(timeSectionBounds).not.toBeNull();
    expect(saveButtonBounds?.y).toBeGreaterThanOrEqual(
      (instructionsBounds?.y ?? 0) + (instructionsBounds?.height ?? 0),
    );
    expect((saveButtonBounds?.y ?? 0) + (saveButtonBounds?.height ?? 0)).toBeLessThanOrEqual(
      timeSectionBounds?.y ?? 0,
    );
    const grid = page.getByRole('table', { name: 'Recipe ingredients', exact: true });
    const ingredientRows = grid.locator('tbody tr[data-row-id]');
    await expect(grid).toBeVisible();
    await expect(ingredientRows).toHaveCount(1);
    const specificsHeader = await grid
      .getByRole('columnheader', { name: 'Specifics' })
      .boundingBox();
    const amountHeader = await grid.getByRole('columnheader', { name: 'Amount' }).boundingBox();
    const divideHeader = await grid.getByRole('columnheader', { name: 'Divide' }).boundingBox();
    expect(specificsHeader).not.toBeNull();
    expect(amountHeader).not.toBeNull();
    expect(divideHeader).not.toBeNull();
    expect(specificsHeader?.width ?? 0).toBeGreaterThan(90);
    expect(amountHeader?.width ?? 0).toBeGreaterThan(divideHeader?.width ?? 0);
    expect((specificsHeader?.x ?? 0) + (specificsHeader?.width ?? 0)).toBeLessThanOrEqual(
      (amountHeader?.x ?? 0) + 1,
    );
    const emptyPlaceholder = grid.getByRole('cell', { name: 'Add ingredient row' });
    await expect(emptyPlaceholder).toHaveAttribute('colspan', '9');
    await expect(ingredientRows.first().getByRole('cell')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Add ingredient row' })).toHaveCount(0);
    await expect(
      grid.locator(
        'tbody tr[data-row-id] button:not(.recipe-ingredient-drag-handle):not(.recipe-measurement-picklist-trigger)',
      ),
    ).toHaveCount(0);
    await expect(page.getByRole('checkbox', { name: 'Main, row 1' })).toBeDisabled();
    expect(
      (await page.locator('.recipe-ingredient-drag-handle').first().boundingBox())?.width,
    ).toBe(12);
    const mainCheckboxBounds = await page
      .getByRole('checkbox', { name: 'Main, row 1' })
      .boundingBox();
    expect(mainCheckboxBounds?.width).toBeLessThanOrEqual(18);
    expect(mainCheckboxBounds?.height).toBeLessThanOrEqual(18);
    await expect(grid.getByRole('combobox', { name: 'Ingredient, row 1' })).toHaveCount(0);

    await emptyPlaceholder.click();
    await expect(ingredientRows.first().getByRole('cell')).toHaveCount(9);
    const firstIngredient = page.getByRole('combobox', { name: 'Ingredient, row 1' });
    await expect(firstIngredient).toHaveAttribute('type', 'text');
    await expect(firstIngredient).not.toHaveAttribute('list', /.+/);
    await expect(page.getByRole('option', { name: /^Add / })).toHaveCount(0);
    expect((await firstIngredient.boundingBox())?.height).toBeLessThanOrEqual(30);
    await firstIngredient.fill('basi');
    await expect(page.getByRole('listbox')).toBeVisible();
    await expect(firstIngredient).toHaveAttribute('aria-controls', /.+/);
    const ingredientMenu = page.locator('.ingredient-cell-options');
    const menuBounds = await ingredientMenu.boundingBox();
    const ingredientBounds = await firstIngredient.boundingBox();
    expect(menuBounds?.y).toBeLessThan(ingredientBounds?.y ?? 0);
    expect(Math.abs((menuBounds?.x ?? 0) - (ingredientBounds?.x ?? 0))).toBeLessThanOrEqual(1);
    const ingredientOptions = page.getByRole('listbox').getByRole('option');
    const partialMatchOptions = await ingredientOptions.allTextContents();
    expect(partialMatchOptions).toEqual(['Basil', 'Fresh Basil', 'Thai Basil', 'Add "basi"']);
    await firstIngredient.fill('  bAsIl  ');
    const exactMatchOptions = await ingredientOptions.allTextContents();
    expect(exactMatchOptions).toEqual(['Basil', 'Fresh Basil', 'Thai Basil']);
    await firstIngredient.fill('Pepp');
    const pepperMatchOptions = await ingredientOptions.allTextContents();
    expect(pepperMatchOptions).toEqual([
      'Pepper',
      'Black Pepper',
      'Red Pepper Flakes',
      'Add "Pepp"',
    ]);
    await firstIngredient.fill('  bAsIl  ');
    await page.keyboard.press('Tab');
    await expect(ingredientRows).toHaveCount(2);
    await expect(ingredientRows.nth(0)).toContainText('Basil');
    const ingredientRemove = grid.getByRole('button', { name: 'Delete ingredient row 1' });
    await ingredientRemove.hover();
    await expect(ingredientRemove).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(ingredientRemove).toHaveCSS('color', 'rgb(98, 105, 93)');
    await expect(grid.locator('[aria-label="Specifics, row 1"]')).toBeFocused();
    await grid.locator('[aria-label="Ingredient, row 1"]').focus();
    await page.keyboard.press('Tab');
    const firstDetailCell = grid.locator('[aria-label="Specifics, row 1"]');
    const firstAlternativeNoteCell = grid.locator('[aria-label="Alternative / note, row 1"]');
    await expect(firstDetailCell).toBeFocused();
    const firstTypePicker = page.getByRole('combobox', { name: 'Ingredient type, row 1' });
    const firstNutrition = grid.getByRole('button', { name: /^Nutrition for Basil/ });
    await page.keyboard.press('Tab');
    await expect(firstTypePicker).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(firstDetailCell).toBeFocused();
    await page.keyboard.press('f');
    const firstDetail = page.getByRole('textbox', { name: 'Specifics, row 1' });
    await expect(firstDetail).toBeFocused();
    await expect(firstDetail).toHaveValue('f');
    await firstDetail.pressSequentially('resh');
    await page.keyboard.press('Tab');
    await expect(firstTypePicker).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('textbox', { name: 'Volume amount, row 1' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('combobox', { name: 'Volume unit, row 1' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('textbox', { name: 'Weight amount, row 1' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('combobox', { name: 'Weight unit, row 1' })).toBeFocused();
    await page.keyboard.press('Tab');
    const firstPreparationCell = grid.locator('[aria-label="Preparation, row 1"]');
    await expect(firstPreparationCell).toBeFocused();
    await page.keyboard.press('Tab');
    const firstDivideCell = grid.locator('[aria-label="Divide, row 1"]');
    const firstPortion = grid.getByRole('textbox', { name: 'First portion, row 1' });
    await expect(firstPortion).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(firstAlternativeNoteCell).toBeFocused();
    await page.keyboard.press('o');
    const firstAlternativeNote = page.getByRole('textbox', {
      name: 'Alternative / note, row 1',
    });
    await expect(firstAlternativeNote).toBeFocused();
    await expect(firstAlternativeNote).toHaveValue('o');
    await firstAlternativeNote.pressSequentially('r a long replacement made from fresh Thai basil');
    await page.keyboard.press('Tab');
    await expect(firstNutrition).toBeFocused();
    await expect(firstAlternativeNoteCell).toHaveText(
      'or a long replacement made from fresh Thai basil',
    );
    await expect(firstNutrition).toHaveCSS('opacity', '1');
    await page.keyboard.press('Shift+Tab');
    await expect(firstAlternativeNoteCell).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(firstPortion).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(firstPreparationCell).toBeFocused();
    await page.keyboard.press('c');
    const keyboardPreparation = page.getByRole('combobox', { name: 'Preparation, row 1' });
    await expect(keyboardPreparation).toBeFocused();
    await expect(keyboardPreparation).toHaveValue('c');
    await keyboardPreparation.pressSequentially('hop');
    await expect(page.getByRole('option', { name: 'chopped', exact: true })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(keyboardPreparation).toHaveValue('chopped');
    await expect(keyboardPreparation).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(grid.locator('[aria-label="Preparation, row 1"]')).toHaveText('chopped');
    await grid.locator('[aria-label="Preparation, row 1"] .recipe-ingredient-cell-value').click();
    await expect(keyboardPreparation).toBeFocused();
    await expect(page.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('option', { name: 'crushed', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('Tab');
    await expect(grid.locator('[aria-label="Preparation, row 1"]')).toHaveText('crushed');
    await expect(firstDivideCell).toBeFocused();

    const mainCheckbox = page.getByRole('checkbox', { name: 'Main, row 1' });
    await mainCheckbox.focus();
    await page.keyboard.press('Space');
    await grid.locator('[aria-label="Specifics, row 1"]').click();
    const firstDetailEditor = page.getByRole('textbox', { name: 'Specifics, row 1' });
    await firstDetailEditor.fill('fresh');
    await page.keyboard.press('Enter');
    await grid.locator('[aria-label="Preparation, row 1"] .recipe-ingredient-cell-value').click();
    const firstPreparation = page.getByRole('combobox', { name: 'Preparation, row 1' });
    await expect(page.getByRole('listbox')).toBeVisible();
    await expect(page.getByRole('option', { name: 'chopped', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: /^Add / })).toHaveCount(0);
    await firstPreparation.fill('chop');
    await expect(page.getByRole('listbox')).toBeVisible();
    await expect(page.getByRole('option', { name: 'Add "chop"' })).toBeVisible();
    await page.getByRole('option', { name: 'chopped', exact: true }).click();
    await expect(firstPreparation).toHaveValue('chopped');
    await page.keyboard.press('Enter');
    await expect(firstPreparation).toHaveCount(0);
    await expect(grid.locator('[aria-label="Preparation, row 1"]')).toHaveText('chopped');

    await grid.getByRole('cell', { name: 'Add ingredient row' }).click();
    const secondIngredient = page.getByRole('combobox', { name: 'Ingredient, row 2' });
    await secondIngredient.fill('Tomato');
    await page.keyboard.press('Enter');
    await expect(grid.locator('[aria-label="Ingredient, row 2"]')).toHaveText('Tomato');
    await expect(ingredientRows).toHaveCount(3);
    await grid.getByRole('cell', { name: 'Add ingredient row' }).click();
    const thirdIngredient = page.getByRole('combobox', { name: 'Ingredient, row 3' });
    await thirdIngredient.fill('Onion');
    await page.keyboard.press('Enter');
    await expect(grid.locator('[aria-label="Ingredient, row 3"]')).toHaveText('Onion');
    await expect(ingredientRows).toHaveCount(4);
    const readGridGeometry = () =>
      grid.evaluate((table) => {
        const elements = [table, ...table.querySelectorAll('thead th, tbody tr[data-row-id] > td')];
        return elements.map((element) => {
          const { height, width, x, y } = element.getBoundingClientRect();
          return [x, y, width, height].map((value) => Math.round(value * 100) / 100);
        });
      });
    const noteCell = grid.locator('[aria-label="Alternative / note, row 1"]');
    const noteEditor = page.getByRole('textbox', { name: 'Alternative / note, row 1' });
    for (const width of [1024, 1210]) {
      await page.setViewportSize({ width, height: 768 });
      const gridGeometryBeforeNoteClick = await readGridGeometry();
      await noteCell.click();
      await expect(noteEditor).toBeFocused();
      expect(await readGridGeometry()).toEqual(gridGeometryBeforeNoteClick);
      await page.keyboard.press('Escape');
    }
    await grid.locator('[aria-label="Specifics, row 2"]').click();
    const secondDetail = page.getByRole('textbox', { name: 'Specifics, row 2' });
    await secondDetail.fill('ripe');
    await page.keyboard.press('Enter');
    await page.locator('[aria-label="Ingredient, row 2"]').focus();
    await page.keyboard.press('Control+ArrowUp');
    await expect(
      page.locator('.recipe-ingredient-editor p.visually-hidden[aria-live="polite"]'),
    ).toHaveText('Tomato moved to row 1.');
    await expect(ingredientRows.nth(0)).toContainText('Tomato');
    await page.keyboard.press('Control+ArrowDown');
    await expect(
      page.locator('.recipe-ingredient-editor p.visually-hidden[aria-live="polite"]'),
    ).toHaveText('Tomato moved to row 2.');
    await expect(ingredientRows.nth(1)).toContainText('Tomato');
    const dragHandle = page.getByRole('button', { name: 'Reorder ingredient row 1' });
    await dragByPointer(page, dragHandle, ingredientRows.nth(1).getByRole('cell').first());
    await expect(ingredientRows.nth(0)).toContainText('Tomato');
    await expect(ingredientRows.nth(1)).toContainText('Basil');
    await dragByPointer(
      page,
      page.getByRole('button', { name: 'Reorder ingredient row 2' }),
      page.getByRole('button', { name: 'Reorder ingredient row 1' }),
    );
    await expect(ingredientRows.nth(0)).toContainText('Basil');
    await dragByPointer(
      page,
      page.getByRole('button', { name: 'Reorder ingredient row 1' }),
      page.getByRole('button', { name: 'Reorder ingredient row 2' }),
    );
    await expect(ingredientRows.nth(0)).toContainText('Tomato');
    const idleA11y = await new AxeBuilder({ page })
      .include('.recipe-ingredient-editor')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(idleA11y.violations).toEqual([]);

    const scrollSourceRow = grid.locator('tbody tr[data-row-id]').nth(0);
    const scrollTargetRow = grid.locator('tbody tr[data-row-id]').nth(2);
    const scrollSourceId = await scrollSourceRow.getAttribute('data-row-id');
    const scrollTargetId = await scrollTargetRow.getAttribute('data-row-id');
    const scrollSourceBounds = await scrollSourceRow.boundingBox();
    const scrollTargetBounds = await scrollTargetRow.boundingBox();
    const scrollSourceHandle = page.getByRole('button', { name: 'Reorder ingredient row 1' });
    const scrollHandleBounds = await scrollSourceHandle.boundingBox();
    if (
      !scrollSourceId ||
      !scrollTargetId ||
      !scrollSourceBounds ||
      !scrollTargetBounds ||
      !scrollHandleBounds
    ) {
      throw new Error('Ingredient rows must be visible for scroll-during-drag coverage.');
    }
    const scrollSource = page.locator(
      `.recipe-ingredient-table tbody tr[data-row-id="${scrollSourceId}"]`,
    );
    const scrollTarget = page.locator(
      `.recipe-ingredient-table tbody tr[data-row-id="${scrollTargetId}"]`,
    );
    const dragStartX = scrollHandleBounds.x + scrollHandleBounds.width / 2;
    const dragStartY = scrollHandleBounds.y + scrollHandleBounds.height / 2;
    const targetDocumentY = scrollTargetBounds.y + scrollTargetBounds.height / 2;
    const initialScrollY = await page.evaluate(() => window.scrollY);
    const scrollDistance = Math.max(8, Math.round((targetDocumentY - dragStartY) / 2));
    await page.mouse.move(dragStartX, dragStartY);
    await page.mouse.down();
    await page.evaluate((distance) => {
      window.scrollTo({ top: window.scrollY + distance, behavior: 'instant' });
    }, scrollDistance);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBe(initialScrollY + scrollDistance);
    const scrolledTargetBounds = await scrollTarget.boundingBox();
    if (!scrolledTargetBounds) {
      throw new Error('The ingredient drop target must remain visible after scrolling.');
    }
    const scrolledPointerY = scrolledTargetBounds.y + scrolledTargetBounds.height / 2;
    await page.mouse.move(dragStartX, scrolledPointerY, { steps: 4 });
    await expect(scrollSource).toHaveAttribute('data-reorder-state', 'dragging');
    await expect(scrollTarget).toHaveAttribute('data-reorder-state', 'displaced');
    await expect
      .poll(async () => {
        const bounds = await scrollSource.boundingBox();
        return bounds
          ? Math.abs(bounds.y - (scrollSourceBounds.y + scrolledPointerY - dragStartY))
          : Number.POSITIVE_INFINITY;
      })
      .toBeLessThanOrEqual(2);
    await page.mouse.up();
    await expect(scrollSource).toHaveCSS('transform', 'none');
    await expect(grid.locator('tbody tr[data-row-id]').nth(2)).toHaveAttribute(
      'data-row-id',
      scrollSourceId,
    );
    await page.evaluate((scrollY) => window.scrollTo(0, scrollY), initialScrollY);
    await dragByPointer(
      page,
      page.getByRole('button', { name: 'Reorder ingredient row 3' }),
      page.getByRole('button', { name: 'Reorder ingredient row 1' }),
    );
    await expect(grid.locator('tbody tr[data-row-id]').nth(0)).toHaveAttribute(
      'data-row-id',
      scrollSourceId,
    );

    const mouseSource = await page
      .getByRole('button', { name: 'Reorder ingredient row 1' })
      .boundingBox();
    const mouseTarget = await page
      .getByRole('button', { name: 'Reorder ingredient row 2' })
      .boundingBox();
    if (!mouseSource || !mouseTarget) {
      throw new Error('Both desktop drag handles must be visible.');
    }
    await page.mouse.move(
      mouseSource.x + mouseSource.width / 2,
      mouseSource.y + mouseSource.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      mouseTarget.x + mouseTarget.width / 2,
      mouseTarget.y + mouseTarget.height / 2,
      { steps: 12 },
    );
    await expect(grid.locator('tbody tr[data-row-id]').nth(0)).toHaveAttribute(
      'data-reorder-state',
      'dragging',
    );
    await expect
      .poll(() =>
        grid
          .locator('tbody tr[data-reorder-state="dragging"]')
          .evaluate((row) => getComputedStyle(row).transform),
      )
      .not.toBe('none');
    await expect(grid.locator('tbody tr[data-row-id]').nth(1)).toHaveAttribute(
      'data-reorder-state',
      'displaced',
    );
    await expect(
      page.locator(
        '.recipe-ingredient-desktop .recipe-ingredient-rail-row[data-reorder-state="dragging"]',
      ),
    ).toHaveCount(1);
    await expect(
      page.locator(
        '.recipe-ingredient-desktop .recipe-ingredient-rail-row[data-reorder-state="displaced"]',
      ),
    ).toHaveCount(1);
    const draggingA11y = await new AxeBuilder({ page })
      .include('.recipe-ingredient-editor')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(draggingA11y.violations).toEqual([]);
    await expect(grid.locator('tbody tr[data-reorder-state="dragging"]')).toHaveCount(1);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect
      .poll(() =>
        grid
          .locator('tbody tr[data-reorder-state="displaced"]')
          .evaluate((row) => getComputedStyle(row).transitionDuration),
      )
      .toBe('0s');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.mouse.up();
    await expect(ingredientRows.nth(0)).toContainText('Basil');
    const droppedA11y = await new AxeBuilder({ page })
      .include('.recipe-ingredient-editor')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(droppedA11y.violations).toEqual([]);
    await dragByPointer(
      page,
      page.getByRole('button', { name: 'Reorder ingredient row 1' }),
      page.getByRole('button', { name: 'Reorder ingredient row 2' }),
    );
    await expect(ingredientRows.nth(0)).toContainText('Tomato');

    const firstRowIdBeforeCancel = await grid
      .locator('tbody tr[data-row-id]')
      .nth(0)
      .getAttribute('data-row-id');
    const cancelSource = await page
      .getByRole('button', { name: 'Reorder ingredient row 1' })
      .boundingBox();
    const cancelTarget = await page
      .getByRole('button', { name: 'Reorder ingredient row 3' })
      .boundingBox();
    if (!cancelSource || !cancelTarget) {
      throw new Error('Both ingredient drag handles must be visible for cancellation.');
    }
    await page.mouse.move(
      cancelSource.x + cancelSource.width / 2,
      cancelSource.y + cancelSource.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      cancelTarget.x + cancelTarget.width / 2,
      cancelTarget.y + cancelTarget.height / 2,
      { steps: 4 },
    );
    await expect(grid.locator('tbody tr[data-reorder-state="displaced"]')).toHaveCount(2);
    await page
      .getByRole('button', { name: 'Reorder ingredient row 1' })
      .dispatchEvent('pointercancel', { pointerId: 1, pointerType: 'mouse' });
    await page.mouse.up();
    await expect(grid.locator('[data-reorder-state]')).toHaveCount(0);
    await expect(grid.locator('tbody tr[data-row-id]').nth(0)).toHaveAttribute(
      'data-row-id',
      firstRowIdBeforeCancel ?? '',
    );

    const axeResults = await new AxeBuilder({ page })
      .include('.recipe-ingredient-editor')
      .analyze();
    expect(axeResults.violations).toEqual([]);

    const saveButton = page.getByRole('button', { name: 'Save recipe' });
    await saveButton.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Keyboard ingredient rows' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Ingredients' })).toBeVisible();
    await expect(page.locator('.recipe-ingredient-list')).toContainText('ripe tomato');
    await expect(page.locator('.recipe-ingredient-list')).toContainText(
      'fresh basil, chopped (or a long replacement made from fresh Thai basil)',
    );
    await expect(page.locator('.recipe-ingredient-list')).toContainText('onion');
    await page.getByRole('link', { name: 'Edit' }).click();
    const reloadedGrid = page.getByRole('table', { name: 'Recipe ingredients', exact: true });
    const reloadedRows = reloadedGrid.locator('tbody tr[data-row-id]');
    await expect(reloadedRows.nth(0)).toContainText('Tomato');
    await expect(reloadedRows.nth(1)).toContainText('Basil');
    await expect(reloadedRows.nth(2)).toContainText('Onion');
    await expect(reloadedGrid.locator('[aria-label="Specifics, row 1"]')).toHaveText('ripe');
    await expect(reloadedGrid.locator('[aria-label="Preparation, row 1"]')).toHaveText('');
    await expect(reloadedGrid.locator('[aria-label="Specifics, row 2"]')).toHaveText('fresh');
    await expect(reloadedGrid.locator('[aria-label="Alternative / note, row 2"]')).toHaveText(
      'or a long replacement made from fresh Thai basil',
    );
    await expect(reloadedGrid.locator('[aria-label="Preparation, row 2"]')).toHaveText('chopped');
    await expect(page.getByRole('checkbox', { name: 'Main, row 1' })).not.toBeChecked();
    await expect(page.getByRole('checkbox', { name: 'Main, row 2' })).toBeChecked();
    const deleteBasil = page.getByRole('button', { name: 'Delete ingredient row 2' });
    await expect(deleteBasil).toHaveCSS('opacity', '0');
    await reloadedRows.nth(1).hover();
    await expect(deleteBasil).toHaveCSS('opacity', '1');
    await expect(deleteBasil).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(deleteBasil).toHaveCSS('color', 'rgb(98, 105, 93)');
    await deleteBasil.focus();
    await expect(deleteBasil).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await deleteBasil.hover();
    await expect(deleteBasil).toHaveCSS('width', '32px');
    await expect(deleteBasil).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(deleteBasil).toHaveCSS('color', 'rgb(98, 105, 93)');
    await deleteBasil.click();
    await expect(reloadedRows).toHaveCount(3);
    await expect(reloadedGrid).not.toContainText('Basil');
    await expect(reloadedGrid).toContainText('Tomato');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Keyboard ingredient rows' })).toBeVisible();
    await expect(page.locator('.recipe-ingredient-list')).not.toContainText('Basil');
    await expect(page.locator('.recipe-ingredient-list')).toContainText('ripe tomato');
    await expect(page.locator('.recipe-ingredient-list')).toContainText('onion');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('mobile ingredient suggestions prioritize prefix matches @e2e @ingredientRows', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const ownerHeaders = {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };

  try {
    const revisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_revisions?select=revision&account_id=eq.${user.id}`,
      { headers: ownerHeaders },
    );
    expect(revisionResponse.ok()).toBeTruthy();
    const [{ revision }] = (await revisionResponse.json()) as { revision: number }[];
    let expectedRevision = revision;
    for (const name of ['Garlic Salt', 'Salt', 'Smoked Salt']) {
      const addResponse = await request.post(
        `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
        {
          headers: ownerHeaders,
          data: {
            p_action: 'add',
            p_expected_revision: expectedRevision,
            p_name: name,
          },
        },
      );
      expect(addResponse.ok(), await addResponse.text()).toBeTruthy();
      expectedRevision += 1;
    }

    await page.setViewportSize({ width: 390, height: 520 });
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Salt suggestion order');
    await page.getByRole('button', { name: 'Enter ingredient' }).click();
    const ingredientInput = page.getByRole('combobox', { name: 'Ingredient', exact: true });
    await ingredientInput.fill('salt');
    await expect(page.getByRole('listbox')).toBeVisible();
    expect(await page.locator('.ingredient-cell-option').allTextContents()).toEqual([
      'Salt',
      'Garlic Salt',
      'Smoked Salt',
    ]);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('mobile ingredient entry uses a compact row popover @e2e @a11y @ingredientRows', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.setViewportSize({ width: 390, height: 520 });
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Mobile ingredient rows');
    const mobileList = page.getByRole('table', {
      name: 'Recipe ingredients on mobile',
      exact: true,
    });
    const desktopList = page.getByRole('table', { name: 'Recipe ingredients', exact: true });
    for (const width of [901, 900, 899, 760, 640, 390]) {
      await page.setViewportSize({ width, height: 520 });
      if (width > 900) {
        await expect(desktopList).toBeVisible();
        await expect(mobileList).toBeHidden();
      } else {
        await expect(desktopList).toBeHidden();
        await expect(mobileList).toBeVisible();
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    }
    await page.setViewportSize({ width: 390, height: 520 });
    const mobileRows = mobileList.locator('.recipe-ingredient-mobile-row');
    await expect(mobileList).toBeVisible();
    const idleMobileA11y = await new AxeBuilder({ page })
      .include('.recipe-ingredient-mobile')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(idleMobileA11y.violations).toEqual([]);
    expect(
      (await mobileList.locator('.recipe-ingredient-drag-handle').first().boundingBox())?.width,
    ).toBe(24);
    await expect(page.locator('.recipe-state-fields')).toHaveCSS('row-gap', '6px');
    await expect(page.locator('.recipe-time-fields')).toHaveCSS('row-gap', '8px');
    await expect(page.getByRole('table', { name: 'Recipe ingredients', exact: true })).toBeHidden();

    await page.evaluate(() => {
      const trigger = document.querySelector('[aria-label="Enter ingredient"]');
      if (trigger) {
        window.scrollTo(
          0,
          window.scrollY + trigger.getBoundingClientRect().bottom - window.innerHeight + 8,
        );
      }
    });
    const enterIngredient = mobileList.getByRole('button', { name: 'Enter ingredient' });
    await enterIngredient.click();
    const editor = page.getByRole('dialog', { name: 'Ingredient details' });
    const expectEditorToFit = async () => {
      await expect(editor.getByRole('button', { name: 'Submit' })).toBeInViewport();
      const paneMetrics = await editor.evaluate((pane) => ({
        top: pane.getBoundingClientRect().top,
        bottom: pane.getBoundingClientRect().bottom,
        clientHeight: pane.clientHeight,
        overflowY: getComputedStyle(pane).overflowY,
        scrollHeight: pane.scrollHeight,
      }));
      expect(paneMetrics.overflowY).toBe('hidden');
      expect(paneMetrics.scrollHeight).toBeLessThanOrEqual(paneMetrics.clientHeight);
      expect(paneMetrics.top).toBeGreaterThanOrEqual(0);
      expect(paneMetrics.bottom).toBeLessThanOrEqual(520);
    };
    await expect(editor).toBeVisible();
    await expect(editor).toHaveClass(/recipe-ingredient-mobile-popover/);
    await expect(page.getByRole('dialog', { name: 'Ingredient details' })).toHaveCount(1);
    await expect(page.getByRole('listbox')).toHaveCount(0);
    const closeEditor = editor.getByRole('button', { name: 'Close ingredient editor' });
    await expect(closeEditor).toHaveCSS('width', '48px');
    await expect(closeEditor).toHaveCSS('height', '48px');
    await editor.getByRole('textbox', { name: 'Specifics' }).fill('Uncommitted detail');
    await closeEditor.click();
    await expect(editor).toBeHidden();
    await expect(enterIngredient).toBeFocused();
    await expect(mobileList).not.toContainText('Uncommitted detail');
    await enterIngredient.click();
    await expect(editor).toBeVisible();
    await expect(editor.getByRole('textbox', { name: 'Specifics' })).toHaveValue('');
    const editorBounds = await editor.boundingBox();
    const closeEditorBounds = await closeEditor.boundingBox();
    const ingredientLabelBounds = await editor
      .locator('.recipe-mobile-ingredient-heading > span')
      .boundingBox();
    const triggerBounds = await enterIngredient.boundingBox();
    expect(editorBounds).not.toBeNull();
    expect(ingredientLabelBounds).not.toBeNull();
    expect(closeEditorBounds?.x).toBeGreaterThanOrEqual(editorBounds?.x ?? 0);
    expect((closeEditorBounds?.x ?? 0) + (closeEditorBounds?.width ?? 0)).toBeLessThanOrEqual(
      (editorBounds?.x ?? 0) + (editorBounds?.width ?? 0),
    );
    expect(
      Math.abs(
        (closeEditorBounds?.y ?? 0) +
          (closeEditorBounds?.height ?? 0) / 2 -
          ((ingredientLabelBounds?.y ?? 0) + (ingredientLabelBounds?.height ?? 0) / 2),
      ),
    ).toBeLessThanOrEqual(1);
    expect(triggerBounds).not.toBeNull();
    expect(editorBounds?.width).toBe(350);
    expect(editorBounds?.y).toBeLessThan(triggerBounds?.y ?? 0);
    expect(editorBounds?.y).toBeGreaterThanOrEqual(0);
    expect((editorBounds?.y ?? 0) + (editorBounds?.height ?? 0)).toBeLessThanOrEqual(520);
    await editor.getByRole('combobox', { name: 'Ingredient type, row 1' }).click();
    await page.getByRole('option', { name: 'Unit', exact: true }).click();
    const mobileAmountFields = [
      editor.getByRole('combobox', { name: 'Ingredient type, row 1' }),
      editor.getByRole('textbox', { name: 'Volume amount, row 1' }),
      editor.getByRole('combobox', { name: 'Volume unit, row 1' }),
      editor.getByRole('textbox', { name: 'Weight amount, row 1' }),
      editor.getByRole('combobox', { name: 'Weight unit, row 1' }),
    ];
    await editor.getByRole('textbox', { name: 'Volume amount, row 1' }).fill('1 1/2');
    await editor.getByRole('textbox', { name: 'Weight amount, row 1' }).fill('1 1/2');
    const amountFieldCenters = await Promise.all(
      mobileAmountFields.map((field) =>
        field.evaluate((element) => {
          const bounds = element.getBoundingClientRect();
          return bounds.top + bounds.height / 2;
        }),
      ),
    );
    expect(Math.max(...amountFieldCenters) - Math.min(...amountFieldCenters)).toBeLessThanOrEqual(
      1,
    );
    await page.getByLabel('Name').click();
    await expect(editor).toBeHidden();
    await enterIngredient.click();
    const ingredientInput = editor.getByRole('combobox', { name: 'Ingredient', exact: true });
    await expect(ingredientInput).not.toHaveAttribute('list', /.+/);
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await ingredientInput.fill('Cheese');
    await expect(page.getByRole('listbox')).toBeVisible();
    await page.getByRole('option', { name: 'Add "Cheese"' }).click();
    await editor.getByRole('textbox', { name: 'Volume amount, row 1' }).fill('1 1/2');
    await editor.getByRole('textbox', { name: 'Weight amount, row 1' }).fill('1 1/2');
    await editor.getByRole('textbox', { name: 'Specifics' }).fill('Yellow');
    const mobileAlternativeNote = editor.getByRole('textbox', { name: 'Alternative / note' });
    await mobileAlternativeNote.fill('or feta');
    const mobileDivideBounds = await editor.locator('.recipe-mobile-divide-field').boundingBox();
    const mobileNoteBounds = await mobileAlternativeNote.boundingBox();
    expect(mobileDivideBounds).not.toBeNull();
    expect(mobileNoteBounds?.y).toBeGreaterThanOrEqual(
      (mobileDivideBounds?.y ?? 0) + (mobileDivideBounds?.height ?? 0),
    );
    const preparation = editor.getByRole('combobox', { name: 'Preparation' });
    const preparationBounds = await preparation.boundingBox();
    expect(preparationBounds?.width).toBeLessThan(200);
    await expect(preparation).toHaveClass(/is-fit-content/u);
    await expect(preparation).not.toHaveAttribute('list', /.+/);
    await preparation.focus();
    await expect(page.getByRole('listbox')).toBeVisible();
    await expect(page.getByRole('option', { name: 'chopped', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: 'divided', exact: true })).toHaveCount(0);
    await expect(page.getByRole('option', { name: /^Add / })).toHaveCount(0);
    await preparation.fill('dic');
    await expect(page.getByRole('listbox')).toBeVisible();
    const preparationOption = page.getByRole('option', { name: 'diced', exact: true });
    const optionBounds = await preparationOption.boundingBox();
    expect(optionBounds?.x).toBeGreaterThanOrEqual(0);
    expect((optionBounds?.x ?? 0) + (optionBounds?.width ?? 0)).toBeLessThanOrEqual(390);
    expect(optionBounds?.y).toBeGreaterThanOrEqual(0);
    expect((optionBounds?.y ?? 0) + (optionBounds?.height ?? 0)).toBeLessThanOrEqual(520);
    await preparationOption.click();
    await expect(preparation).toHaveValue('diced');
    const firstPortion = editor.getByRole('textbox', { name: 'First portion, row 1' });
    await expect(firstPortion).toBeVisible();
    await expect(editor.getByRole('checkbox', { name: 'Divide ingredient row 1' })).toHaveCount(0);
    await expect(firstPortion).toHaveCSS('width', '48px');
    await expect(firstPortion).toHaveCSS('height', '34px');
    await expect(firstPortion).toHaveCSS('text-align', 'center');
    await expect(editor.locator('.recipe-portion-unit')).toHaveText('cup');
    await expect(editor.getByRole('status', { name: 'Second portion, row 1' })).toBeEmpty();
    await expect(preparation).toHaveValue('diced');
    const divideFieldBounds = await editor.locator('.recipe-mobile-divide-field').boundingBox();
    const dividedControlsBounds = await editor.locator('.recipe-divide-editor').boundingBox();
    expect(divideFieldBounds).not.toBeNull();
    expect(dividedControlsBounds?.x).toBeGreaterThanOrEqual(divideFieldBounds?.x ?? 0);
    expect(
      (dividedControlsBounds?.x ?? 0) + (dividedControlsBounds?.width ?? 0),
    ).toBeLessThanOrEqual((divideFieldBounds?.x ?? 0) + (divideFieldBounds?.width ?? 0));
    await expectEditorToFit();
    await firstPortion.fill('0.5');
    await expect(editor.getByRole('status', { name: 'Second portion, row 1' })).toHaveText('1 cup');
    const portionControlTops = await editor
      .locator('.recipe-portion-editor > *')
      .evaluateAll((elements) =>
        elements.map((element) => {
          const bounds = element.getBoundingClientRect();
          return bounds.top + bounds.height / 2;
        }),
      );
    expect(Math.max(...portionControlTops) - Math.min(...portionControlTops)).toBeLessThanOrEqual(
      1,
    );
    const dividedPopoverA11y = await new AxeBuilder({ page })
      .include('.recipe-ingredient-mobile-popover')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(dividedPopoverA11y.violations).toEqual([]);

    await preparation.fill('cubed');
    await page.getByRole('option', { name: 'cubed', exact: true }).click();
    const size = editor.getByRole('textbox', { name: 'Size, row 1' });
    await expect(size).toBeVisible();
    await expect(size).toHaveCSS('width', '48px');
    await expect(size).toHaveCSS('height', '34px');
    await expect(size).toHaveCSS('text-align', 'center');
    const sizeUnitIn = editor.getByRole('button', {
      name: 'Size unit, row 1: in. Activate to switch to cm',
    });
    await sizeUnitIn.click();
    const sizeUnitCm = editor.getByRole('button', {
      name: 'Size unit, row 1: cm. Activate to switch to in',
    });
    await expect(sizeUnitCm).toHaveText('cm');
    await expect(sizeUnitCm).toHaveCSS('height', '34px');
    await expect(size).toHaveAttribute('inputmode', 'text');
    await size.fill('0.5');
    await sizeUnitCm.click();
    await expect(size).toHaveAttribute('inputmode', 'text');
    await size.fill('1 1/2');
    for (const preparationName of ['diced', 'sliced', 'cubed']) {
      await preparation.fill(preparationName);
      await page.getByRole('option', { name: preparationName, exact: true }).click();
      await expect(size).toBeVisible();
      await expect(size).toHaveValue('1 1/2');
    }
    const sizePreparationBounds = await preparation.boundingBox();
    const sizeControlsBounds = await editor.locator('.recipe-preparation-controls').boundingBox();
    expect(sizePreparationBounds?.width).toBeLessThan(200);
    await expect(preparation).toHaveClass(/is-fit-content/u);
    expect(sizeControlsBounds?.y).toBeGreaterThanOrEqual(
      (sizePreparationBounds?.y ?? 0) + (sizePreparationBounds?.height ?? 0),
    );
    const preparationControlsBounds = await editor
      .locator('.recipe-preparation-controls')
      .boundingBox();
    const currentEditorBounds = await editor.boundingBox();
    expect(preparationControlsBounds).not.toBeNull();
    expect(currentEditorBounds).not.toBeNull();
    expect(preparationControlsBounds?.x).toBeGreaterThanOrEqual(currentEditorBounds?.x ?? 0);
    expect(
      (preparationControlsBounds?.x ?? 0) + (preparationControlsBounds?.width ?? 0),
    ).toBeLessThanOrEqual((currentEditorBounds?.x ?? 0) + (currentEditorBounds?.width ?? 0));
    for (const width of [900, 899, 760, 640]) {
      await page.setViewportSize({ width, height: 520 });
      const readPopoverGeometry = () =>
        editor.evaluate((dialog) => {
          const controls = dialog.querySelector('.recipe-preparation-controls');
          if (!controls) {
            return null;
          }
          const popoverBounds = dialog.getBoundingClientRect();
          const controlsBounds = controls.getBoundingClientRect();
          return {
            popoverLeft: popoverBounds.left,
            popoverRight: popoverBounds.right,
            controlsLeft: controlsBounds.left,
            controlsRight: controlsBounds.right,
          };
        });
      await expect
        .poll(async () => {
          const geometry = await readPopoverGeometry();
          return (
            geometry !== null &&
            geometry.popoverLeft >= 0 &&
            geometry.popoverRight <= width &&
            geometry.controlsLeft >= geometry.popoverLeft - 1 &&
            geometry.controlsRight <= geometry.popoverRight + 1
          );
        })
        .toBe(true);
      const resizedGeometry = await readPopoverGeometry();
      expect(resizedGeometry).not.toBeNull();
      expect(resizedGeometry?.popoverLeft).toBeGreaterThanOrEqual(0);
      expect(resizedGeometry?.popoverRight).toBeLessThanOrEqual(width);
      expect(resizedGeometry?.controlsLeft).toBeGreaterThanOrEqual(
        (resizedGeometry?.popoverLeft ?? 0) - 1,
      );
      expect(resizedGeometry?.controlsRight).toBeLessThanOrEqual(
        (resizedGeometry?.popoverRight ?? 0) + 1,
      );
      await expect(size).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    }
    await page.setViewportSize({ width: 390, height: 520 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    const cubedPopoverA11y = await new AxeBuilder({ page })
      .include('.recipe-ingredient-mobile-popover')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(cubedPopoverA11y.violations).toEqual([]);
    await expectEditorToFit();

    await preparation.fill('diced');
    await page.getByRole('option', { name: 'diced', exact: true }).click();
    await editor.getByRole('button', { name: 'Submit' }).click();

    await expect(mobileList).toContainText('yellow cheese (or feta), diced');
    await expect(editor).toBeHidden();
    const mobileDelete = mobileList.getByRole('button', { name: 'Delete ingredient row 1' });
    await expect(mobileDelete).toBeVisible();
    await expect(mobileDelete).toHaveCSS('width', '48px');
    await expect(mobileDelete).toHaveCSS('height', '48px');
    await expect(mobileDelete).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(mobileDelete).toHaveCSS('color', 'rgb(98, 105, 93)');
    await mobileList.getByRole('button', { name: 'Enter ingredient' }).click();
    await editor.getByRole('combobox', { name: 'Ingredient', exact: true }).fill('Flour');
    await editor
      .getByRole('textbox', { name: 'Specifics' })
      .fill('White flour, stone-ground and finely milled for pastry baking');
    await editor.getByRole('combobox', { name: 'Preparation' }).fill('sifted');
    await editor.getByRole('button', { name: 'Submit' }).click();
    const sourceHandle = mobileList.getByRole('button', { name: 'Reorder ingredient row 1' });
    const sourceRowId = await sourceHandle.evaluate((handle) =>
      handle.closest('tr')?.getAttribute('data-row-id'),
    );
    if (!sourceRowId) {
      throw new Error('The source ingredient row must have a stable id.');
    }
    const sourceRow = mobileList.locator(
      `.recipe-ingredient-mobile-row[data-row-id="${sourceRowId}"]`,
    );
    const sourceRowBounds = await sourceRow.boundingBox();
    const sourceHandleBounds = await sourceHandle.boundingBox();
    const destination = await mobileRows.nth(1).boundingBox();
    if (!sourceRowBounds || !sourceHandleBounds || !destination) {
      throw new Error('The mobile drag targets must be visible.');
    }
    expect(destination.height - sourceRowBounds.height).toBeGreaterThan(12);
    const touchSession = await page.context().newCDPSession(page);
    await touchSession.send('Emulation.setTouchEmulationEnabled', {
      enabled: true,
      maxTouchPoints: 1,
    });
    const touchPoint = (id: number, x: number, y: number) => ({
      id,
      x,
      y,
      radiusX: 5,
      radiusY: 5,
      force: 1,
    });
    const sourceX = sourceHandleBounds.x + sourceHandleBounds.width / 2;
    const sourceY = sourceHandleBounds.y + sourceHandleBounds.height / 2;
    const targetX = destination.x + destination.width / 2;
    const targetY = destination.y + destination.height / 2;
    await touchSession.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [touchPoint(1, sourceX, sourceY)],
    });
    await touchSession.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [touchPoint(1, targetX, targetY)],
    });
    await expect(mobileList.locator('.recipe-ingredient-mobile-row').first()).toHaveAttribute(
      'data-reorder-state',
      'dragging',
    );
    await expect(mobileList.locator('.recipe-ingredient-mobile-row').nth(1)).toHaveAttribute(
      'data-reorder-state',
      'displaced',
    );
    const draggingMobileA11y = await new AxeBuilder({ page })
      .include('.recipe-ingredient-mobile')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(draggingMobileA11y.violations).toEqual([]);
    await expect(
      mobileList.locator('.recipe-ingredient-mobile-row[data-reorder-state="dragging"]'),
    ).toHaveCount(1);
    await expect(sourceRow.locator('.recipe-ingredient-mobile-cell')).not.toHaveCSS(
      'background-color',
      'rgba(0, 0, 0, 0)',
    );
    const displacedRow = mobileList.locator(
      '.recipe-ingredient-mobile-row[data-reorder-state="displaced"]',
    );
    const displacedRowId = await displacedRow.getAttribute('data-row-id');
    if (!displacedRowId) {
      throw new Error('The displaced ingredient row must have a stable id.');
    }
    const stableDisplacedRow = mobileList.locator(
      `.recipe-ingredient-mobile-row[data-row-id="${displacedRowId}"]`,
    );
    await expect
      .poll(async () => {
        const sourceBounds = await sourceRow.boundingBox();
        const displacedBounds = await displacedRow.boundingBox();
        return sourceBounds && displacedBounds
          ? Math.abs(sourceBounds.y - (displacedBounds.y + displacedBounds.height))
          : Number.POSITIVE_INFINITY;
      })
      .toBeLessThanOrEqual(2);
    await expect(sourceRow.locator('.recipe-ingredient-rail-row')).toHaveCSS('transform', 'none');
    await expect(displacedRow.locator('.recipe-ingredient-rail-row')).toHaveCSS(
      'transform',
      'none',
    );
    const previewTop = (await sourceRow.boundingBox())?.y;
    const displacedPreviewTop = (await stableDisplacedRow.boundingBox())?.y;
    expect(previewTop).toBeDefined();
    expect(displacedPreviewTop).toBeDefined();
    await touchSession.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    const releasedTop = (await sourceRow.boundingBox())?.y;
    const displacedReleasedTop = (await stableDisplacedRow.boundingBox())?.y;
    expect(releasedTop).toBeDefined();
    expect(displacedReleasedTop).toBeDefined();
    expect(Math.abs((releasedTop ?? 0) - (previewTop ?? 0))).toBeLessThanOrEqual(2);
    expect(Math.abs((displacedReleasedTop ?? 0) - (displacedPreviewTop ?? 0))).toBeLessThanOrEqual(
      2,
    );
    await expect(sourceRow).not.toHaveAttribute('data-reorder-state', 'settling');
    await expect(mobileRows.first()).toContainText(
      'white flour, stone-ground and finely milled for pastry baking flour, sifted',
    );
    await expect(mobileRows.nth(1)).toContainText('yellow cheese (or feta), diced');
    await expect(sourceRow).toHaveCSS('transform', 'none');
    await expect(stableDisplacedRow).toHaveCSS('transform', 'none');
    const finalSourceBounds = await sourceRow.boundingBox();
    const finalDisplacedBounds = await stableDisplacedRow.boundingBox();
    const finalFirstBounds = await mobileRows.first().boundingBox();
    expect(finalSourceBounds).not.toBeNull();
    expect(finalDisplacedBounds).not.toBeNull();
    expect(finalFirstBounds).not.toBeNull();
    expect(
      Math.abs((finalDisplacedBounds?.y ?? 0) - (displacedPreviewTop ?? 0)),
    ).toBeLessThanOrEqual(2);
    expect(
      Math.abs(
        (finalSourceBounds?.y ?? 0) -
          ((finalFirstBounds?.y ?? 0) + (finalFirstBounds?.height ?? 0)),
      ),
    ).toBeLessThanOrEqual(2);
    await expect(mobileRows.first()).toHaveCSS('transform', 'none');
    await expect(
      mobileList
        .locator('.recipe-ingredient-mobile-row')
        .first()
        .locator('.recipe-ingredient-rail-row'),
    ).toHaveCSS('transform', 'none');
    const droppedMobileA11y = await new AxeBuilder({ page })
      .include('.recipe-ingredient-mobile')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(droppedMobileA11y.violations).toEqual([]);
    const cancelSourceBounds = await sourceHandle.boundingBox();
    const cancelTargetBounds = await mobileRows.nth(1).boundingBox();
    if (!cancelSourceBounds || !cancelTargetBounds) {
      throw new Error('The mobile rows must be visible for touch cancellation.');
    }
    await touchSession.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        touchPoint(
          2,
          cancelSourceBounds.x + cancelSourceBounds.width / 2,
          cancelSourceBounds.y + cancelSourceBounds.height / 2,
        ),
      ],
    });
    await touchSession.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        touchPoint(
          2,
          cancelTargetBounds.x + cancelTargetBounds.width / 2,
          cancelTargetBounds.y + cancelTargetBounds.height / 2,
        ),
      ],
    });
    await expect(mobileList.locator('.recipe-ingredient-mobile-row').first()).toHaveAttribute(
      'data-reorder-state',
      'dragging',
    );
    await expect(mobileList.locator('.recipe-ingredient-mobile-row').nth(1)).toHaveAttribute(
      'data-reorder-state',
      'displaced',
    );
    await touchSession.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await expect(mobileList.locator('[data-reorder-state]')).toHaveCount(0);
    await expect(mobileRows.first()).toContainText(
      'white flour, stone-ground and finely milled for pastry baking flour, sifted',
    );

    for (const ingredientName of ['Pepper', 'Salt']) {
      await mobileList.getByRole('button', { name: 'Enter ingredient' }).click();
      await editor.getByRole('combobox', { name: 'Ingredient', exact: true }).fill(ingredientName);
      await page.getByRole('option', { name: `Add "${ingredientName}"` }).click();
      await editor.getByRole('button', { name: 'Submit' }).click();
    }

    const verifyTouchReorder = async (
      sourceIndex: number,
      targetIndex: number,
      touchId: number,
    ) => {
      const rows = mobileList.locator('.recipe-ingredient-mobile-row');
      const source = rows.nth(sourceIndex);
      const target = rows.nth(targetIndex);
      const sourceRowId = await source.getAttribute('data-row-id');
      if (!sourceRowId) {
        throw new Error('The source ingredient row must have a stable id.');
      }
      const stableSource = mobileList.locator(
        `.recipe-ingredient-mobile-row[data-row-id="${sourceRowId}"]`,
      );
      const sourceHandle = stableSource.getByRole('button', {
        name: `Reorder ingredient row ${sourceIndex + 1}`,
      });
      const sourceHandleBounds = await sourceHandle.boundingBox();
      const sourceRowBounds = await source.boundingBox();
      const targetBounds = await target.boundingBox();
      if (!sourceHandleBounds || !sourceRowBounds || !targetBounds) {
        throw new Error('The multi-row touch reorder targets must be visible.');
      }

      const affectedIndices =
        sourceIndex < targetIndex
          ? Array.from({ length: targetIndex - sourceIndex }, (_, index) => sourceIndex + index + 1)
          : Array.from({ length: sourceIndex - targetIndex }, (_, index) => targetIndex + index);
      const originalTops = new Map(
        await Promise.all(
          affectedIndices.map(async (index) => {
            const row = rows.nth(index);
            const rowId = await row.getAttribute('data-row-id');
            const bounds = await row.boundingBox();
            if (!rowId || !bounds) {
              throw new Error('Each displaced ingredient row must have a stable position.');
            }
            return [rowId, bounds.y] as const;
          }),
        ),
      );
      const displacedRows = mobileList.locator(
        '.recipe-ingredient-mobile-row[data-reorder-state="displaced"]',
      );
      const expectedDisplacedCount = Math.abs(targetIndex - sourceIndex);
      const addIngredientRow = mobileList
        .locator('.recipe-ingredient-mobile-row')
        .filter({ has: page.getByRole('button', { name: 'Enter ingredient' }) });
      await touchSession.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [
          touchPoint(
            touchId,
            sourceHandleBounds.x + sourceHandleBounds.width / 2,
            sourceHandleBounds.y + sourceHandleBounds.height / 2,
          ),
        ],
      });
      await touchSession.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [
          touchPoint(
            touchId,
            targetBounds.x + targetBounds.width / 2,
            targetBounds.y + targetBounds.height / 2,
          ),
        ],
      });
      await expect(stableSource).toHaveAttribute('data-reorder-state', 'dragging');
      await expect(displacedRows).toHaveCount(expectedDisplacedCount);
      await expect(addIngredientRow).not.toHaveAttribute('data-reorder-state', 'displaced');
      await expect(addIngredientRow).toHaveCSS('transform', 'none');
      const displacedIds = await displacedRows.evaluateAll((elements) =>
        elements
          .map((element) => element.getAttribute('data-row-id'))
          .filter((rowId): rowId is string => rowId !== null),
      );
      const expectedDisplacement = (sourceIndex < targetIndex ? -1 : 1) * sourceRowBounds.height;
      await expect
        .poll(async () => {
          const differences = await Promise.all(
            displacedIds.map(async (rowId) => {
              const bounds = await mobileList
                .locator(`.recipe-ingredient-mobile-row[data-row-id="${rowId}"]`)
                .boundingBox();
              return bounds
                ? Math.abs(bounds.y - (originalTops.get(rowId) ?? bounds.y) - expectedDisplacement)
                : Number.POSITIVE_INFINITY;
            }),
          );
          return Math.max(...differences);
        })
        .toBeLessThanOrEqual(2);
      const previewTops = new Map(
        await Promise.all(
          displacedIds.map(async (rowId) => {
            const bounds = await mobileList
              .locator(`.recipe-ingredient-mobile-row[data-row-id="${rowId}"]`)
              .boundingBox();
            if (!bounds) {
              throw new Error('Each displaced ingredient row must remain visible.');
            }
            return [rowId, bounds.y] as const;
          }),
        ),
      );
      const sourceTop = (await stableSource.boundingBox())?.y;
      expect(sourceTop).toBeDefined();

      await touchSession.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(stableSource).toHaveCSS('transform', 'none');
      for (const [rowId, previewTop] of previewTops) {
        const displaced = mobileList.locator(
          `.recipe-ingredient-mobile-row[data-row-id="${rowId}"]`,
        );
        await expect(displaced).toHaveCSS('transform', 'none');
        const finalTop = (await displaced.boundingBox())?.y;
        expect(finalTop).toBeDefined();
        expect(Math.abs((finalTop ?? 0) - previewTop)).toBeLessThanOrEqual(2);
      }
      const finalSourceTop = (await stableSource.boundingBox())?.y;
      expect(finalSourceTop).toBeDefined();
      expect(Math.abs((finalSourceTop ?? 0) - (sourceTop ?? 0))).toBeLessThanOrEqual(2);
    };

    await verifyTouchReorder(0, 3, 3);
    await verifyTouchReorder(3, 0, 4);
    await expect(mobileRows.first()).toContainText(
      'white flour, stone-ground and finely milled for pastry baking flour, sifted',
    );
    await touchSession.detach();
    const deleteMobileIngredient = mobileList.getByRole('button', {
      name: 'Delete ingredient row 1',
    });
    await expect(deleteMobileIngredient).toBeVisible();
    await deleteMobileIngredient.click();
    await expect(mobileList).not.toContainText(
      'white flour, stone-ground and finely milled for pastry baking flour, sifted',
    );
    await expect(mobileList).toContainText('yellow cheese (or feta), diced');
    const axeResults = await new AxeBuilder({ page })
      .include('.recipe-ingredient-mobile')
      .analyze();
    expect(axeResults.violations).toEqual([]);
    const layout = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.width);
  } finally {
    await deleteTestUser(request, user);
  }
});
