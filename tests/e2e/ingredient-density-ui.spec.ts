import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { createTestUser, deleteTestUser, getLocalSupabaseConfig } from '../support/local-supabase';

async function signIn(page: import('@playwright/test').Page, email: string, password: string) {
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/publications$/);
}

test('Measure equivalents derive the other dimension from trusted density @e2e @a11y @density', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const headers = {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };
  const ingredientName = 'Density Equivalent Lemon';

  try {
    const revisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_revisions?select=revision&account_id=eq.${user.id}`,
      { headers },
    );
    expect(revisionResponse.ok(), await revisionResponse.text()).toBeTruthy();
    const [catalogRevision] = (await revisionResponse.json()) as { revision: number }[];
    expect(catalogRevision?.revision).toBeTruthy();
    const addIngredient = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
      {
        headers,
        data: {
          p_action: 'add',
          p_expected_revision: catalogRevision.revision,
          p_name: ingredientName,
        },
      },
    );
    expect(addIngredient.ok(), await addIngredient.text()).toBeTruthy();
    const revision = await addIngredient.json();
    expect(revision).toBe(catalogRevision.revision + 1);
    const ingredientResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id&account_id=eq.${user.id}&name=eq.Density%20Equivalent%20Lemon`,
      { headers },
    );
    expect(ingredientResponse.ok(), await ingredientResponse.text()).toBeTruthy();
    const [ingredient] = (await ingredientResponse.json()) as { id: string }[];
    expect(ingredient?.id).toBeTruthy();
    const densityResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_density`,
      {
        headers,
        data: {
          p_action: 'set',
          p_expected_revision: revision,
          p_ingredient_id: ingredient.id,
          p_volume_amount: 1,
          p_volume_unit_code: 'cup',
          p_weight_amount: 120,
          p_weight_unit_code: 'g',
        },
      },
    );
    expect(densityResponse.ok(), await densityResponse.text()).toBeTruthy();
    const densitySnapshotResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_densities?select=account_id,ingredient_id,volume_amount,volume_unit_code,weight_amount,weight_unit_code&ingredient_id=eq.${ingredient.id}`,
      { headers },
    );
    expect(densitySnapshotResponse.ok(), await densitySnapshotResponse.text()).toBeTruthy();
    const densitySnapshot = await densitySnapshotResponse.json();
    const historySnapshotResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_history?select=id,event_type,ingredient_id&account_id=eq.${user.id}&order=id.asc`,
      { headers },
    );
    expect(historySnapshotResponse.ok(), await historySnapshotResponse.text()).toBeTruthy();
    const historySnapshot = (await historySnapshotResponse.json()) as {
      id: string;
      event_type: string;
      ingredient_id: string;
    }[];

    await signIn(page, user.email, user.password);
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('tab', { name: 'Recipe data' }).click();
    const section = page.getByRole('region', { name: 'Ingredients' });
    await section.getByRole('button', { name: 'Ingredients', exact: true }).click();
    await section.getByRole('button', { name: `Measure equivalent for ${ingredientName}` }).click();

    const dialog = page.locator('dialog').filter({ hasText: 'Average measures' });
    const volumeAmount = dialog.getByLabel('Average volume amount');
    const weightAmount = dialog.getByLabel('Average weight amount');
    await expect(volumeAmount).toHaveAttribute('inputmode', 'text');
    await volumeAmount.fill('1 + 0');
    await expect(weightAmount).toHaveValue('120');
    await expect(weightAmount).toHaveAttribute('readonly');
    await expect(dialog.getByRole('status')).toHaveText('Derived from density');
    const sourceAmountBounds = await volumeAmount.boundingBox();
    const derivedAmountBounds = await weightAmount.boundingBox();
    expect(sourceAmountBounds).not.toBeNull();
    expect(derivedAmountBounds).not.toBeNull();
    expect(derivedAmountBounds?.width).toBeGreaterThan(sourceAmountBounds?.width ?? 0);
    await testInfo.attach('measure-equivalent-density-fields', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
    const calculator = dialog.getByRole('button', { name: 'Derived from density' });
    await calculator.hover();
    await expect(dialog.getByRole('tooltip')).toBeVisible();
    await page.mouse.move(0, 0);
    await calculator.focus();
    await expect(dialog.getByRole('tooltip')).toBeVisible();
    await calculator.click();
    await expect(dialog.getByRole('tooltip')).toBeVisible();

    await volumeAmount.fill('1/0');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog).toBeVisible();
    await expect(volumeAmount).toHaveValue('1/0');
    await expect(dialog.getByRole('alert')).toHaveText(
      'Enter at least one positive average volume or weight, and choose a Thing when needed.',
    );
    const invalidSaveResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_measure_equivalents?select=ingredient_id&ingredient_id=eq.${ingredient.id}`,
      { headers },
    );
    expect(invalidSaveResponse.ok(), await invalidSaveResponse.text()).toBeTruthy();
    expect(await invalidSaveResponse.json()).toEqual([]);

    await volumeAmount.fill('1/2');
    await expect(weightAmount).toHaveValue('60');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(section.getByText('Measure equivalent saved.', { exact: true })).toBeVisible();

    await section.getByRole('button', { name: `Measure equivalent for ${ingredientName}` }).click();
    const fractionDialog = page.locator('dialog').filter({ hasText: 'Average measures' });
    const fractionVolumeAmount = fractionDialog.getByLabel('Average volume amount');
    const fractionWeightAmount = fractionDialog.getByLabel('Average weight amount');
    await expect(fractionVolumeAmount).toHaveValue('0.5');
    await expect(fractionWeightAmount).toHaveValue('60');
    await fractionVolumeAmount.fill('1 1/2');
    await expect(fractionWeightAmount).toHaveValue('180');
    await fractionDialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(section.getByText('Measure equivalent saved.', { exact: true })).toBeVisible();

    await section.getByRole('button', { name: `Measure equivalent for ${ingredientName}` }).click();
    const mixedFractionDialog = page.locator('dialog').filter({ hasText: 'Average measures' });
    const mixedVolumeAmount = mixedFractionDialog.getByLabel('Average volume amount');
    const mixedWeightAmount = mixedFractionDialog.getByLabel('Average weight amount');
    await expect(mixedVolumeAmount).toHaveValue('1.5');
    await expect(mixedWeightAmount).toHaveValue('180');

    await mixedVolumeAmount.fill('');
    await expect(mixedWeightAmount).toHaveValue('');
    await expect(mixedWeightAmount).not.toHaveAttribute('readonly');
    await mixedWeightAmount.fill('30');
    await expect(mixedVolumeAmount).toHaveValue('0.25');
    await expect(mixedVolumeAmount).toHaveAttribute('readonly');
    await mixedFractionDialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(section.getByText('Measure equivalent saved.', { exact: true })).toBeVisible();

    await section.getByRole('button', { name: `Measure equivalent for ${ingredientName}` }).click();
    const reopenedDialog = page.locator('dialog').filter({ hasText: 'Average measures' });
    await expect(reopenedDialog.getByLabel('Average volume amount')).toHaveValue('0.25');
    await expect(reopenedDialog.getByLabel('Average volume amount')).toHaveAttribute('readonly');
    await expect(reopenedDialog.getByLabel('Average weight amount')).toHaveValue('30');
    await expect(reopenedDialog.getByLabel('Average weight amount')).not.toHaveAttribute(
      'readonly',
    );

    const equivalentResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_measure_equivalents?select=volume_amount,weight_amount,volume_unit_code,weight_unit_code&ingredient_id=eq.${ingredient.id}`,
      { headers },
    );
    expect(equivalentResponse.ok(), await equivalentResponse.text()).toBeTruthy();
    const [savedEquivalent] = (await equivalentResponse.json()) as {
      volume_amount: number | null;
      weight_amount: number | null;
      volume_unit_code: string | null;
      weight_unit_code: string | null;
    }[];
    expect(savedEquivalent).toMatchObject({
      volume_amount: null,
      weight_amount: 30,
      weight_unit_code: 'g',
    });
    const densityAfterResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_densities?select=account_id,ingredient_id,volume_amount,volume_unit_code,weight_amount,weight_unit_code&ingredient_id=eq.${ingredient.id}`,
      { headers },
    );
    expect(densityAfterResponse.ok(), await densityAfterResponse.text()).toBeTruthy();
    expect(await densityAfterResponse.json()).toEqual(densitySnapshot);
    const historyAfterResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_history?select=id,event_type,ingredient_id&account_id=eq.${user.id}&order=id.asc`,
      { headers },
    );
    expect(historyAfterResponse.ok(), await historyAfterResponse.text()).toBeTruthy();
    const historyAfter = (await historyAfterResponse.json()) as typeof historySnapshot;
    expect(
      historyAfter.filter(({ event_type }) => event_type.startsWith('ingredient.density_')),
    ).toEqual(
      historySnapshot.filter(({ event_type }) => event_type.startsWith('ingredient.density_')),
    );
    expect(
      historyAfter.filter(({ event_type }) => event_type === 'ingredient.measure_equivalent_set'),
    ).toHaveLength(
      historySnapshot.filter(({ event_type }) => event_type === 'ingredient.measure_equivalent_set')
        .length + 3,
    );

    const ingredientRowId = randomUUID();
    const ingredientSetId = randomUUID();
    const saveRecipe = await request.post(
      `${config.apiUrl}/rest/v1/rpc/save_recipe_with_time_entries`,
      {
        headers,
        data: {
          p_recipe_id: null,
          p_expected_version: null,
          p_name: 'Measure equivalent reader test',
          p_food_type_id: null,
          p_state: 'want_to_try',
          p_verdict_id: null,
          p_enthusiasm_id: null,
          p_occasion_details: null,
          p_reason: null,
          p_serves: 1,
          p_notes_markdown: '',
          p_meal_type_ids: [],
          p_cuisine_ids: [],
          p_equipment_ids: [],
          p_ingredient_rows: [
            {
              recipe_ingredient_id: ingredientRowId,
              ingredient_set_id: ingredientSetId,
              ingredient_id: ingredient.id,
              ingredient_name: null,
              is_main: true,
              detail: '',
              preparation: '',
              portion_one_ratio: null,
              size_value: null,
              size_unit: null,
              measurements: [
                {
                  measurement_type: 'count',
                  amount_min: 1,
                  amount_max: null,
                  unit_code: null,
                  picklist_value_id: null,
                },
              ],
            },
          ],
          p_instruction_steps: [],
          p_publication_id: null,
          p_publication_page: null,
          p_recipe_url: null,
          p_recipe_relationships: { site_listing: null, pairings: [], references: [] },
          p_tag_ids: [],
          p_ingredient_sets: [{ id: ingredientSetId, label: 'Main', position: 0 }],
          p_score: null,
          p_makes_quantity: null,
          p_makes_thing: null,
          p_nutrition_overrides: {},
          p_time_entries: [],
        },
      },
    );
    expect(saveRecipe.ok(), await saveRecipe.text()).toBeTruthy();
    const [savedRecipe] = (await saveRecipe.json()) as { id: string }[];
    expect(savedRecipe?.id).toBeTruthy();
    await page.goto(`/recipes/${savedRecipe.id}`);
    const recipeIngredient = page
      .locator('.recipe-ingredient-list li, .recipe-ingredient-first-table tbody tr')
      .filter({ hasText: ingredientName })
      .first();
    await expect(recipeIngredient).toContainText('density equivalent lemon');
    await expect(recipeIngredient).toContainText('1');
    await page
      .getByRole('combobox', {
        name: `Change ${ingredientName} quantity measure (currently 1)`,
      })
      .click();
    await expect(page.getByRole('option', { name: 'Count', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: /recipe measurement/i })).toHaveCount(0);
    await page.getByRole('option', { name: 'Units', exact: true }).click();
    await expect(recipeIngredient).toContainText('¼ cup');
    await expect(recipeIngredient).toContainText('1.06 oz');
    const readerAccessibility = await new AxeBuilder({ page })
      .include('.recipe-reading-layout')
      .analyze();
    expect(readerAccessibility.violations).toEqual([]);
    await testInfo.attach('measure-equivalent-reader-units', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
    await page.emulateMedia({ media: 'print' });
    const printedIngredient = page
      .locator('.recipe-ingredient-list li, .recipe-ingredient-first-table tbody tr')
      .filter({ hasText: ingredientName })
      .first();
    await expect(printedIngredient).toContainText('¼ cup');
    await expect(printedIngredient).toContainText('1.06 oz');
    await page.emulateMedia({ media: 'screen' });
    await page.getByRole('combobox', { name: `Change ${ingredientName} volume unit` }).click();
    await expect(page.getByRole('option', { name: /recipe default/i })).toHaveCount(0);
    await page.getByRole('option', { name: 'Count', exact: true }).click();
    await expect(recipeIngredient).toContainText('1');
    await expect(recipeIngredient).toContainText('1.06 oz');
    await page.getByRole('combobox', { name: `Change ${ingredientName} weight unit` }).click();
    await expect(page.getByRole('option', { name: /recipe default/i })).toHaveCount(0);
    await page.getByRole('option', { name: 'Count', exact: true }).click();
    await expect(recipeIngredient).toContainText('1');
    await expect(
      page.getByRole('combobox', {
        name: `Change ${ingredientName} quantity measure (currently 1)`,
      }),
    ).toBeVisible();
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Recipe preference keeps saved Things until switched and Reset @e2e @measurements', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const headers = {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };
  const ingredientName = `Recipe preference basil ${randomUUID()}`;
  const ingredientSetId = randomUUID();
  const recipeIngredientId = randomUUID();

  try {
    const picklistsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_values?select=id,value,display_value&account_id=eq.${user.id}&category=eq.informal_unit&value=eq.Bunch`,
      { headers },
    );
    expect(picklistsResponse.ok(), await picklistsResponse.text()).toBeTruthy();
    const [bunch] = (await picklistsResponse.json()) as {
      id: string;
      value: string;
      display_value: string;
    }[];
    expect(bunch?.id).toBeTruthy();

    const revisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_revisions?select=revision&account_id=eq.${user.id}`,
      { headers },
    );
    expect(revisionResponse.ok(), await revisionResponse.text()).toBeTruthy();
    const [catalogRevision] = (await revisionResponse.json()) as { revision: number }[];
    expect(catalogRevision?.revision).toBeTruthy();

    const addIngredient = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
      {
        headers,
        data: {
          p_action: 'add',
          p_expected_revision: catalogRevision.revision,
          p_name: ingredientName,
        },
      },
    );
    expect(addIngredient.ok(), await addIngredient.text()).toBeTruthy();
    const ingredientRevision = (await addIngredient.json()) as number;

    const ingredientResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id,name&account_id=eq.${user.id}`,
      { headers },
    );
    expect(ingredientResponse.ok(), await ingredientResponse.text()).toBeTruthy();
    const ingredients = (await ingredientResponse.json()) as { id: string; name: string }[];
    const ingredient = ingredients.find(
      ({ name }) => name.toLocaleLowerCase() === ingredientName.toLocaleLowerCase(),
    );
    if (!ingredient?.id) {
      throw new Error('Expected the new ingredient to be returned.');
    }

    const equivalentResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_nutrition`,
      {
        headers,
        data: {
          p_action: 'equivalent_set',
          p_expected_revision: ingredientRevision,
          p_ingredient_id: ingredient.id,
          p_profile: null,
          p_equivalent: {
            measurementType: 'informal',
            picklistValueId: bunch.id,
            picklistValue: bunch.display_value,
            volume: { amount: 1, unitCode: 'cup' },
            weight: null,
          },
        },
      },
    );
    expect(equivalentResponse.ok(), await equivalentResponse.text()).toBeTruthy();

    const preferenceResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/update_account_unit_preferences`,
      {
        headers,
        data: { p_volume_system: 'recipe', p_weight_system: 'recipe' },
      },
    );
    expect(preferenceResponse.ok(), await preferenceResponse.text()).toBeTruthy();

    const saveRecipe = await request.post(
      `${config.apiUrl}/rest/v1/rpc/save_recipe_with_time_entries`,
      {
        headers,
        data: {
          p_recipe_id: null,
          p_expected_version: null,
          p_name: 'Saved Things under Recipe preference',
          p_food_type_id: null,
          p_state: 'want_to_try',
          p_verdict_id: null,
          p_enthusiasm_id: null,
          p_occasion_details: null,
          p_reason: null,
          p_serves: 1,
          p_notes_markdown: '',
          p_meal_type_ids: [],
          p_cuisine_ids: [],
          p_equipment_ids: [],
          p_ingredient_rows: [
            {
              recipe_ingredient_id: recipeIngredientId,
              ingredient_set_id: ingredientSetId,
              ingredient_id: ingredient.id,
              ingredient_name: null,
              is_main: true,
              detail: '',
              preparation: '',
              portion_one_ratio: null,
              size_value: null,
              size_unit: null,
              measurements: [
                {
                  measurement_type: 'informal',
                  amount_min: 1,
                  amount_max: null,
                  unit_code: null,
                  picklist_value_id: bunch.id,
                },
              ],
            },
          ],
          p_instruction_steps: [],
          p_publication_id: null,
          p_publication_page: null,
          p_recipe_url: null,
          p_recipe_relationships: { site_listing: null, pairings: [], references: [] },
          p_tag_ids: [],
          p_ingredient_sets: [{ id: ingredientSetId, label: 'Main', position: 0 }],
          p_score: null,
          p_makes_quantity: null,
          p_makes_thing: null,
          p_nutrition_overrides: {},
          p_time_entries: [],
        },
      },
    );
    expect(saveRecipe.ok(), await saveRecipe.text()).toBeTruthy();
    const [savedRecipe] = (await saveRecipe.json()) as { id: string }[];
    expect(savedRecipe?.id).toBeTruthy();

    await signIn(page, user.email, user.password);
    await page.goto(`/recipes/${savedRecipe.id}`);
    const recipeIngredient = page
      .locator('.recipe-ingredient-list li, .recipe-ingredient-first-table tbody tr')
      .filter({ hasText: ingredientName })
      .first();
    await expect(recipeIngredient).toContainText('1 bunch');
    const quantityPicker = page.getByRole('combobox', {
      name: /quantity measure \(currently 1 bunch/,
    });
    await expect(quantityPicker).toBeVisible();
    await quantityPicker.click();
    await page.getByRole('option', { name: 'Units', exact: true }).click();
    await expect(recipeIngredient).toContainText('1 cup');

    await page.getByRole('button', { name: 'Scale recipe' }).click();
    await page.getByRole('textbox', { name: 'To' }).fill('2');
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(recipeIngredient).toContainText('2 cups');
    await page.getByRole('button', { name: 'Scale recipe' }).click();
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(recipeIngredient).toContainText('1 bunch');

    const savedIngredientResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredients?select=id&recipe_id=eq.${savedRecipe.id}`,
      { headers },
    );
    expect(savedIngredientResponse.ok(), await savedIngredientResponse.text()).toBeTruthy();
    const [savedIngredient] = (await savedIngredientResponse.json()) as { id: string }[];
    expect(savedIngredient?.id).toBeTruthy();
    const savedMeasurementResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredient_measurements?select=measurement_type,amount_min,amount_max,picklist_value_id&recipe_ingredient_id=eq.${savedIngredient.id}`,
      { headers },
    );
    expect(savedMeasurementResponse.ok(), await savedMeasurementResponse.text()).toBeTruthy();
    expect(await savedMeasurementResponse.json()).toEqual([
      {
        measurement_type: 'informal',
        amount_min: 1,
        amount_max: null,
        picklist_value_id: bunch.id,
      },
    ]);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('legacy paired equivalents require a source choice with trusted density @e2e @density', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const headers = {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };
  const ingredientName = 'Legacy Density Equivalent Lemon';

  try {
    const revisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_revisions?select=revision&account_id=eq.${user.id}`,
      { headers },
    );
    expect(revisionResponse.ok(), await revisionResponse.text()).toBeTruthy();
    const [catalogRevision] = (await revisionResponse.json()) as { revision: number }[];
    expect(catalogRevision?.revision).toBeTruthy();

    const addIngredient = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
      {
        headers,
        data: {
          p_action: 'add',
          p_expected_revision: catalogRevision.revision,
          p_name: ingredientName,
        },
      },
    );
    expect(addIngredient.ok(), await addIngredient.text()).toBeTruthy();
    const ingredientResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id&account_id=eq.${user.id}&name=eq.${encodeURIComponent(ingredientName)}`,
      { headers },
    );
    expect(ingredientResponse.ok(), await ingredientResponse.text()).toBeTruthy();
    const [ingredient] = (await ingredientResponse.json()) as { id: string }[];
    expect(ingredient?.id).toBeTruthy();

    await signIn(page, user.email, user.password);
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('tab', { name: 'Recipe data' }).click();
    const section = page.getByRole('region', { name: 'Ingredients' });
    await section.getByRole('button', { name: 'Ingredients', exact: true }).click();
    await section.getByRole('button', { name: `Measure equivalent for ${ingredientName}` }).click();

    let dialog = page.locator('dialog').filter({ hasText: 'Average measures' });
    const volumeAmount = dialog.getByLabel('Average volume amount');
    const weightAmount = dialog.getByLabel('Average weight amount');
    await volumeAmount.fill('1');
    await weightAmount.fill('120');
    await expect(weightAmount).not.toHaveAttribute('readonly');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(section.getByRole('status')).toHaveText('Measure equivalent saved.');

    const equivalentBeforeDensityResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_measure_equivalents?select=volume_amount,volume_unit_code,weight_amount,weight_unit_code&account_id=eq.${user.id}&ingredient_id=eq.${ingredient.id}`,
      { headers },
    );
    expect(
      equivalentBeforeDensityResponse.ok(),
      await equivalentBeforeDensityResponse.text(),
    ).toBeTruthy();
    const [legacyEquivalent] = (await equivalentBeforeDensityResponse.json()) as {
      volume_amount: number | null;
      volume_unit_code: string | null;
      weight_amount: number | null;
      weight_unit_code: string | null;
    }[];
    expect(legacyEquivalent).toMatchObject({
      volume_amount: 1,
      volume_unit_code: 'cup',
      weight_amount: 120,
      weight_unit_code: 'g',
    });

    const latestRevisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_revisions?select=revision&account_id=eq.${user.id}`,
      { headers },
    );
    expect(latestRevisionResponse.ok(), await latestRevisionResponse.text()).toBeTruthy();
    const [latestCatalogRevision] = (await latestRevisionResponse.json()) as {
      revision: number;
    }[];
    expect(latestCatalogRevision?.revision).toBeTruthy();
    const setDensity = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_density`,
      {
        headers,
        data: {
          p_action: 'set',
          p_expected_revision: latestCatalogRevision.revision,
          p_ingredient_id: ingredient.id,
          p_volume_amount: 1,
          p_volume_unit_code: 'cup',
          p_weight_amount: 240,
          p_weight_unit_code: 'g',
        },
      },
    );
    expect(setDensity.ok(), await setDensity.text()).toBeTruthy();
    const densityBeforeSaveResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_densities?select=volume_amount,volume_unit_code,weight_amount,weight_unit_code&ingredient_id=eq.${ingredient.id}`,
      { headers },
    );
    expect(densityBeforeSaveResponse.ok(), await densityBeforeSaveResponse.text()).toBeTruthy();
    const densityBeforeSave = await densityBeforeSaveResponse.json();
    expect(densityBeforeSave).toEqual([
      {
        volume_amount: 1,
        volume_unit_code: 'cup',
        weight_amount: 240,
        weight_unit_code: 'g',
      },
    ]);

    await page.reload();
    await page.getByRole('tab', { name: 'Recipe data' }).click();
    await section.getByRole('button', { name: 'Ingredients', exact: true }).click();
    await section.getByRole('button', { name: `Measure equivalent for ${ingredientName}` }).click();
    dialog = page.locator('dialog').filter({ hasText: 'Average measures' });
    const sourceChoice = dialog.getByRole('group', {
      name: 'Existing values with trusted density',
    });
    const volumeSource = sourceChoice.getByRole('radio', { name: 'Use Volume as source' });
    const weightSource = sourceChoice.getByRole('radio', { name: 'Use Weight as source' });
    await expect(volumeSource).not.toBeChecked();
    await expect(weightSource).not.toBeChecked();
    await expect(dialog.getByLabel('Average volume amount')).toHaveValue('1');
    await expect(dialog.getByLabel('Average weight amount')).toHaveValue('120');

    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog.getByRole('alert')).toHaveText(
      'Choose which existing equivalent to keep as the source before saving.',
    );

    await volumeSource.check();
    await expect(dialog.getByLabel('Average weight amount')).toHaveValue('240');
    await expect(dialog.getByLabel('Average weight amount')).toHaveAttribute('readonly');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(section.getByText('Measure equivalent saved.', { exact: true })).toBeVisible();

    const equivalentResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_measure_equivalents?select=volume_amount,volume_unit_code,weight_amount,weight_unit_code&account_id=eq.${user.id}&ingredient_id=eq.${ingredient.id}`,
      { headers },
    );
    expect(equivalentResponse.ok(), await equivalentResponse.text()).toBeTruthy();
    const [savedEquivalent] = (await equivalentResponse.json()) as {
      volume_amount: number | null;
      volume_unit_code: string | null;
      weight_amount: number | null;
      weight_unit_code: string | null;
    }[];
    expect(savedEquivalent).toMatchObject({
      volume_amount: 1,
      volume_unit_code: 'cup',
      weight_amount: null,
      weight_unit_code: null,
    });

    const densityAfterSaveResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_densities?select=volume_amount,volume_unit_code,weight_amount,weight_unit_code&ingredient_id=eq.${ingredient.id}`,
      { headers },
    );
    expect(densityAfterSaveResponse.ok(), await densityAfterSaveResponse.text()).toBeTruthy();
    expect(await densityAfterSaveResponse.json()).toEqual(densityBeforeSave);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Settings stages, searches, edits, and removes trusted ingredient densities @e2e @a11y @density', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const headers = {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };

  try {
    const ingredientResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
      {
        headers,
        data: {
          p_action: 'add',
          p_expected_revision: 1,
          p_name: 'Trusted Bread Flour',
        },
      },
    );
    expect(ingredientResponse.ok(), await ingredientResponse.text()).toBeTruthy();
    const secondIngredientResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
      {
        headers,
        data: {
          p_action: 'add',
          p_expected_revision: 2,
          p_name: 'Trusted Whole Wheat',
        },
      },
    );
    expect(secondIngredientResponse.ok(), await secondIngredientResponse.text()).toBeTruthy();
    for (const [index, name] of [
      'Trusted Whole Barley',
      'Trusted Whole Rye',
      'Trusted Whole Spelt',
    ].entries()) {
      const response = await request.post(
        `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
        {
          headers,
          data: {
            p_action: 'add',
            p_expected_revision: index + 3,
            p_name: name,
          },
        },
      );
      expect(response.ok(), await response.text()).toBeTruthy();
    }

    await signIn(page, user.email, user.password);
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('tab', { name: 'Recipe data' }).click();
    await page.waitForLoadState('networkidle');
    const section = page.getByRole('region', { name: 'Trusted densities' });
    const toggle = section.getByRole('button', { name: 'Trusted densities', exact: true });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const search = section.getByRole('searchbox', { name: 'Search trusted densities' });
    await search.focus();
    await expect(search).toHaveCSS('outline-style', 'solid');
    const searchLabel = section.locator('label').first();
    await expect(searchLabel).toHaveCSS('outline-style', 'none');
    await search.fill('Trusted Bread');
    const suggestedAdd = section.getByRole('button', {
      name: 'add density for Trusted Bread Flour',
    });
    await expect(suggestedAdd).toBeVisible();
    await suggestedAdd.click();
    const volumeAmount = section.getByRole('textbox', { name: 'Volume amount' });
    const volumeUnit = section.getByRole('combobox', { name: 'Volume unit' });
    const weightAmount = section.getByRole('textbox', { name: 'Weight amount' });
    const weightUnit = section.getByRole('combobox', { name: 'Weight unit' });
    await expect(volumeUnit).toContainText('cup');
    await expect(weightUnit).toContainText('g');
    await expect(volumeAmount).toHaveAttribute('inputmode', 'text');
    await expect(weightAmount).toHaveAttribute('inputmode', 'text');
    await volumeAmount.fill('1 + 0');
    await volumeAmount.press('Enter');
    await expect(weightAmount).toBeFocused();
    await weightAmount.fill('40 * 3');
    await expect(section.getByText('0.507 g/mL')).toBeVisible();
    const saveDensity = section.getByRole('button', { name: 'Save trusted density' });
    const cancelDensity = section.getByRole('button', { name: 'Cancel density entry' });
    await volumeAmount.fill('1 +');
    await saveDensity.click();
    await expect(section.getByRole('status')).toContainText(
      'Enter positive finite amounts for both Volume and Weight.',
    );
    await expect(volumeAmount).toHaveAttribute('aria-invalid', 'true');
    await volumeAmount.fill('1 + 0');
    await expect(section.getByRole('status')).toHaveCount(0);
    await expect(saveDensity).toHaveCSS('width', '32px');
    await expect(cancelDensity).toHaveCSS('width', '32px');
    if (testInfo.project.name === 'Fold 6') {
      const densityCenter = await section
        .getByText('0.507 g/mL', { exact: true })
        .evaluate((value) => {
          const bounds = value.getBoundingClientRect();
          return bounds.top + bounds.height / 2;
        });
      const actionsCenter = await saveDensity.locator('xpath=..').evaluate((actions) => {
        const bounds = actions.getBoundingClientRect();
        return bounds.top + bounds.height / 2;
      });
      expect(Math.abs(actionsCenter - densityCenter)).toBeLessThanOrEqual(4);
    }
    const stagedScreenshot = testInfo.outputPath('trusted-density-staged-editor.png');
    await page.screenshot({ path: stagedScreenshot, fullPage: true });
    await testInfo.attach('trusted-density-staged-editor', {
      path: stagedScreenshot,
      contentType: 'image/png',
    });
    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations).toEqual([]);
    await saveDensity.click();
    await expect(section.getByRole('status')).toHaveText('Density saved.');
    const densityTable = section.getByRole('table', { name: 'Configured densities' });
    const tableViewport = densityTable.locator('xpath=..');
    await expect(tableViewport).toHaveCSS('max-height', '462px');
    await expect(tableViewport).toHaveCSS('overflow-x', 'auto');
    await expect(tableViewport).toHaveCSS('overflow-y', 'auto');
    if (testInfo.project.name !== 'Fold 6') {
      const tableHeaderHeight = await densityTable
        .locator('thead')
        .evaluate((header) => header.getBoundingClientRect().height);
      const densityRowHeight = await densityTable
        .locator('tbody tr')
        .first()
        .evaluate((row) => row.getBoundingClientRect().height);
      const maxViewportHeight = await tableViewport.evaluate((viewport) =>
        Number.parseFloat(getComputedStyle(viewport).maxHeight),
      );
      expect(maxViewportHeight).toBeGreaterThanOrEqual(tableHeaderHeight + densityRowHeight * 8);
    }
    const breadRow = densityTable.getByRole('row', { name: /Trusted Bread Flour/ });
    await expect(breadRow).toContainText('1 cup / 120 g - 0.507 g/mL');
    const fullEquation = breadRow.getByText('1 cup / 120 g - 0.507 g/mL', { exact: true });
    const finalDensity = breadRow.getByText('0.507 g/mL', { exact: true });
    const equationEditButton = breadRow.getByRole('button', {
      name: 'Edit trusted density for Trusted Bread Flour',
      exact: true,
    });
    if (testInfo.project.name === 'Fold 6') {
      await expect(fullEquation).toBeHidden();
      await expect(finalDensity).toBeVisible();
      const listTableFillsViewport = await densityTable.evaluate((table) => {
        const viewport = table.parentElement;
        return (
          viewport !== null &&
          Math.abs(table.getBoundingClientRect().width - viewport.clientWidth) <= 1
        );
      });
      expect(listTableFillsViewport).toBeTruthy();
      const rowDividerFillsViewport = await breadRow.evaluate((row) => {
        const table = row.closest('table');
        const styles = getComputedStyle(row);
        return (
          table !== null &&
          Math.abs(row.getBoundingClientRect().width - table.getBoundingClientRect().width) <= 1 &&
          styles.borderBottomWidth === '1px' &&
          styles.borderBottomStyle === 'solid'
        );
      });
      expect(rowDividerFillsViewport).toBeTruthy();
      const rowCells = breadRow.locator('th, td');
      const cellCenters = await rowCells.evaluateAll((cells) =>
        cells.map((cell) => {
          const rect = cell.getBoundingClientRect();
          return rect.top + rect.height / 2;
        }),
      );
      expect(cellCenters).toHaveLength(3);
      expect(Math.max(...cellCenters) - Math.min(...cellCenters)).toBeLessThanOrEqual(1);
      const ingredientButton = breadRow.getByRole('button', {
        name: 'Edit density for Trusted Bread Flour',
        exact: true,
      });
      await expect(equationEditButton).toHaveText('0.507 g/mL');
      await expect(ingredientButton).toHaveCSS('text-overflow', 'ellipsis');
      await expect(ingredientButton).toHaveCSS('white-space', 'nowrap');
      const ingredientDensityGap = await breadRow.evaluate((row) => {
        const ingredientName = row.querySelector('th button');
        const equationCell = row.querySelectorAll('td')[0];
        const densityValue = Array.from(equationCell?.querySelectorAll('button') ?? []).find(
          (button) => getComputedStyle(button).display !== 'none',
        );
        if (!ingredientName || !densityValue) {
          return Number.NEGATIVE_INFINITY;
        }
        return (
          densityValue.getBoundingClientRect().left - ingredientName.getBoundingClientRect().right
        );
      });
      expect(ingredientDensityGap).toBeGreaterThanOrEqual(0);
      const equationFits = await breadRow
        .locator('td')
        .first()
        .evaluate((cell) => cell.scrollWidth <= cell.clientWidth);
      expect(equationFits).toBeTruthy();
      const densityActionGap = await breadRow.evaluate((row) => {
        const equationCell = row.querySelectorAll('td')[0];
        const actionCell = row.querySelectorAll('td')[1];
        const densityValue = Array.from(equationCell?.querySelectorAll('button') ?? []).find(
          (button) => getComputedStyle(button).display !== 'none',
        );
        const removeButton = actionCell?.querySelector('button');
        if (!densityValue || !removeButton) {
          return Number.POSITIVE_INFINITY;
        }
        return (
          removeButton.getBoundingClientRect().left - densityValue.getBoundingClientRect().right
        );
      });
      expect(densityActionGap).toBeLessThanOrEqual(18);
      const removeDensity = breadRow.getByRole('button', {
        name: 'Remove density for Trusted Bread Flour',
      });
      await expect(removeDensity).toHaveCSS('width', '48px');
      await expect(removeDensity).toHaveCSS('height', '48px');
    } else {
      await expect(fullEquation).toBeVisible();
      await expect(finalDensity).toBeHidden();
      await expect(equationEditButton).toHaveText('1 cup / 120 g - 0.507 g/mL');
      const equationAppearanceBeforeHover = await equationEditButton.evaluate((button) => {
        const styles = getComputedStyle(button);
        return {
          color: styles.color,
          textDecorationLine: styles.textDecorationLine,
        };
      });
      await equationEditButton.hover();
      const equationAppearanceOnHover = await equationEditButton.evaluate((button) => {
        const styles = getComputedStyle(button);
        return {
          color: styles.color,
          textDecorationLine: styles.textDecorationLine,
        };
      });
      expect(equationAppearanceOnHover).toEqual(equationAppearanceBeforeHover);
      await expect(
        breadRow.getByRole('button', {
          name: 'Edit density for Trusted Bread Flour',
          exact: true,
        }),
      ).toHaveCSS('text-decoration-line', 'underline');
    }
    await expect(equationEditButton).toHaveAttribute(
      'aria-label',
      'Edit trusted density for Trusted Bread Flour',
    );
    await expect(equationEditButton).not.toHaveAttribute('title');
    const configuredScreenshot = testInfo.outputPath('trusted-density-configured-list.png');
    await page.screenshot({ path: configuredScreenshot, fullPage: true });
    await testInfo.attach('trusted-density-configured-list', {
      path: configuredScreenshot,
      contentType: 'image/png',
    });

    await equationEditButton.click();
    if (testInfo.project.name !== 'Fold 6') {
      const editorGeometry = await breadRow.evaluate((row) => {
        const editor = row.querySelector('td > div');
        const parts = Array.from(editor?.children ?? []);
        const densityValue = parts[4]?.firstElementChild;
        if (parts.length !== 5 || !densityValue) {
          return null;
        }
        const centerY = (element: Element) => {
          const bounds = element.getBoundingClientRect();
          return bounds.top + bounds.height / 2;
        };
        const centers = [parts[0], parts[1], parts[2], parts[3], densityValue].map(centerY);
        const dashBounds = parts[3].getBoundingClientRect();
        return {
          verticalCenterSpread: Math.max(...centers) - Math.min(...centers),
          densityGap: densityValue.getBoundingClientRect().left - dashBounds.right,
        };
      });
      if (!editorGeometry) {
        throw new Error('Expected the trusted-density editor controls to render.');
      }
      expect(editorGeometry.verticalCenterSpread).toBeLessThanOrEqual(2);
      expect(editorGeometry.densityGap).toBeGreaterThanOrEqual(0);
      expect(editorGeometry.densityGap).toBeLessThanOrEqual(12);
    }
    if (testInfo.project.name === 'Fold 6') {
      const originalViewport = page.viewportSize();
      if (originalViewport) {
        await page.setViewportSize({ ...originalViewport, width: 272 });
      }
      await weightUnit.click();
      await page.getByRole('option', { name: 'kg', exact: true }).click();
      await weightAmount.fill('3000');
      const longDensity = section.getByText(/\d{5,}\.\d{2,3} g\/mL/);
      await expect(longDensity).toBeVisible();
      const resultFits = await longDensity.evaluate((value) => {
        const result = value.parentElement;
        return result !== null && result.scrollWidth <= result.clientWidth;
      });
      expect(resultFits).toBeTruthy();
      const longDensityScreenshot = testInfo.outputPath('trusted-density-long-mobile-editor.png');
      await page.screenshot({ path: longDensityScreenshot, fullPage: true });
      await testInfo.attach('trusted-density-long-mobile-editor', {
        path: longDensityScreenshot,
        contentType: 'image/png',
      });
      const editingTableFillsViewport = await densityTable.evaluate((table) => {
        const viewport = table.parentElement;
        return (
          viewport !== null &&
          Math.abs(table.getBoundingClientRect().width - viewport.clientWidth) <= 1
        );
      });
      expect(editingTableFillsViewport).toBeTruthy();
      const editorControlsFit = await breadRow.evaluate((row) => {
        const editorCell = row.querySelector('td');
        if (!editorCell) {
          return false;
        }
        const cellBounds = editorCell.getBoundingClientRect();
        const cellStyles = getComputedStyle(editorCell);
        const contentLeft = cellBounds.left + Number.parseFloat(cellStyles.paddingLeft);
        const contentRight = cellBounds.right - Number.parseFloat(cellStyles.paddingRight);
        const controls = editorCell.querySelectorAll('input, [role="combobox"]');
        return (
          controls.length === 4 &&
          Array.from(controls).every((control) => {
            const bounds = control.getBoundingClientRect();
            return bounds.left >= contentLeft - 1 && bounds.right <= contentRight + 1;
          })
        );
      });
      expect(editorControlsFit).toBeTruthy();
      const amountWidths = await Promise.all(
        [volumeAmount, weightAmount].map((amount) =>
          amount.evaluate((input) => input.getBoundingClientRect().width),
        ),
      );
      expect(Math.max(...amountWidths)).toBeLessThanOrEqual(72);
      await weightAmount.fill('120');
      await weightUnit.click();
      await page.getByRole('option', { name: 'g', exact: true }).click();
      if (originalViewport) {
        await page.setViewportSize(originalViewport);
      }
    }
    await expect(weightAmount).toHaveValue('120');
    if (testInfo.project.name === 'Fold 6') {
      const densityCenter = await breadRow
        .getByText('0.507 g/mL', { exact: true })
        .evaluate((value) => {
          const bounds = value.getBoundingClientRect();
          return bounds.top + bounds.height / 2;
        });
      const actionsCenter = await section
        .getByRole('button', { name: 'Cancel density edit' })
        .locator('xpath=..')
        .evaluate((actions) => {
          const bounds = actions.getBoundingClientRect();
          return bounds.top + bounds.height / 2;
        });
      expect(Math.abs(actionsCenter - densityCenter)).toBeLessThanOrEqual(4);
    }
    await expect(section.getByRole('button', { name: 'Save trusted density' })).toBeVisible();
    await expect(section.getByRole('button', { name: 'Cancel density edit' })).toBeVisible();
    await weightAmount.fill('125');
    await section.getByRole('button', { name: 'Cancel density edit' }).click();
    await expect(breadRow).toContainText('1 cup / 120 g - 0.507 g/mL');

    await breadRow
      .getByRole('button', { name: 'Edit density for Trusted Bread Flour', exact: true })
      .click();
    await weightAmount.fill('125');
    await weightAmount.press('Escape');
    await expect(breadRow).toContainText('1 cup / 120 g - 0.507 g/mL');
    await expect(
      breadRow.getByRole('button', { name: 'Edit density for Trusted Bread Flour', exact: true }),
    ).toBeFocused();

    await breadRow
      .getByRole('button', { name: 'Edit density for Trusted Bread Flour', exact: true })
      .click();
    await volumeAmount.fill('1/2');
    await weightAmount.fill('62.5');
    await weightAmount.press('Enter');
    await expect(section.getByRole('status')).toHaveText('Density saved.');
    await expect(breadRow).toContainText('½ cup / 62.5 g - 0.528 g/mL');

    await search.fill('trusted');
    await expect(breadRow).toBeVisible();
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await search.fill('trusted');
    await section.getByRole('button', { name: 'Clear trusted density search' }).click();
    await expect(search).toHaveValue('');
    await search.fill('missing density');
    await expect(section.getByText('No trusted densities found.')).toBeVisible();
    await search.fill('');

    await section.getByRole('button', { name: 'add density', exact: true }).click();
    const ingredientSearch = section.getByRole('combobox', { name: 'Ingredient' });
    await ingredientSearch.fill('Trusted Whole Rye');
    await ingredientSearch.press('Enter');
    await volumeAmount.fill('1');
    await weightAmount.fill('100');
    await search.click();
    await expect(section.getByRole('group', { name: 'Add trusted density' })).toHaveCount(0);
    await expect(densityTable.getByRole('row', { name: /Trusted Whole Rye/ })).toHaveCount(0);

    await section.getByRole('button', { name: 'add density', exact: true }).click();
    const ingredientRow = section.getByRole('group', { name: 'Add trusted density' });
    await expect(section.getByRole('button', { name: 'add density', exact: true })).toHaveCount(0);
    const rowHeightBeforeSuggestions = await ingredientRow.evaluate(
      (row) => row.getBoundingClientRect().height,
    );
    await expect(section.getByRole('listbox')).toHaveCount(0);
    await expect(ingredientSearch).toHaveAttribute('aria-expanded', 'false');
    await ingredientSearch.fill('Trusted');
    const ingredientOptions = section.getByRole('listbox').getByRole('option');
    await expect(ingredientOptions).toHaveCount(3);
    await ingredientSearch.fill('Trusted Whole Wheat');
    await expect(
      page.getByRole('option', { name: 'Trusted Whole Wheat', exact: true }),
    ).toBeVisible();
    await expect(ingredientOptions).toHaveCount(1);
    const rowHeightWithSuggestions = await ingredientRow.evaluate(
      (row) => row.getBoundingClientRect().height,
    );
    expect(rowHeightWithSuggestions).toBe(rowHeightBeforeSuggestions);
    const horizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(horizontalOverflow).toBeLessThanOrEqual(1);
    await ingredientSearch.press('Escape');
    await expect(ingredientSearch).toHaveValue('');
    await expect(section.getByRole('listbox')).toHaveCount(0);
    await ingredientSearch.press('Escape');
    await expect(ingredientRow).toHaveCount(0);
    await section.getByRole('button', { name: 'add density', exact: true }).click();
    await ingredientSearch.fill('No matching ingredient');
    await expect(section.getByRole('status')).toHaveText('Choose an existing ingredient.');
    await expect(section.getByRole('status')).toHaveClass(/errorStatus/);
    await ingredientSearch.fill('Trusted Whole Wheat');
    await expect(ingredientOptions).toHaveCount(1);
    await ingredientSearch.press('Enter');
    await expect(section.getByText('Trusted Whole Wheat', { exact: true })).toBeVisible();
    await volumeAmount.fill('1');
    await section.getByRole('button', { name: 'Save trusted density' }).click();
    await expect(section.getByRole('status')).toHaveText(
      'Enter positive finite amounts for both Volume and Weight.',
    );
    await expect(section.getByRole('status')).toHaveClass(/errorStatus/);
    await weightAmount.fill('125');
    await section.getByRole('button', { name: 'Save trusted density' }).click();
    await expect(section.getByRole('status')).toHaveText('Density saved.');
    const wheatRow = densityTable.getByRole('row', { name: /Trusted Whole Wheat/ });
    await expect(wheatRow).toContainText('1 cup / 125 g - 0.528 g/mL');
    if (testInfo.project.name === 'Fold 6') {
      const rowColumnLefts = await Promise.all(
        [breadRow, wheatRow].map((row) =>
          row
            .locator('th, td')
            .evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().left)),
        ),
      );
      expect(rowColumnLefts[0]).toHaveLength(3);
      expect(rowColumnLefts[1]).toHaveLength(3);
      for (const columnIndex of [0, 1, 2]) {
        expect(
          Math.abs(rowColumnLefts[0][columnIndex] - rowColumnLefts[1][columnIndex]),
        ).toBeLessThanOrEqual(1);
      }
      const densityColumnSizing = await wheatRow
        .locator('td')
        .first()
        .evaluate((cell) => {
          const densityValue = Array.from(cell.querySelectorAll('button')).find(
            (button) => getComputedStyle(button).display !== 'none',
          );
          const cellBounds = cell.getBoundingClientRect();
          const valueBounds = densityValue?.getBoundingClientRect();
          const styles = getComputedStyle(cell);
          const horizontalPadding =
            Number.parseFloat(styles.paddingLeft) + Number.parseFloat(styles.paddingRight);
          return {
            cellWidth: cellBounds.width,
            expectedWidth: (valueBounds?.width ?? Number.POSITIVE_INFINITY) + horizontalPadding,
          };
        });
      expect(densityColumnSizing.cellWidth).toBeLessThanOrEqual(
        densityColumnSizing.expectedWidth + 3,
      );
    }
    const breadRowColor = await breadRow.evaluate((row) => getComputedStyle(row).backgroundColor);
    const wheatRowColor = await wheatRow.evaluate((row) => getComputedStyle(row).backgroundColor);
    expect(breadRowColor).not.toBe(wheatRowColor);

    await breadRow.getByRole('button', { name: 'Remove density for Trusted Bread Flour' }).click();
    const confirmation = section.getByRole('region', {
      name: 'Remove density for Trusted Bread Flour',
    });
    await expect(confirmation).toBeVisible();
    await expect(
      confirmation.getByText(/existing recipe amounts will remain unchanged/i),
    ).toBeVisible();
    await confirmation.getByRole('button', { name: 'Cancel' }).click();
    await expect(breadRow).toContainText('½ cup / 62.5 g - 0.528 g/mL');

    await breadRow.getByRole('button', { name: 'Remove density for Trusted Bread Flour' }).click();
    await section
      .getByRole('region', { name: 'Remove density for Trusted Bread Flour' })
      .getByRole('button', { name: 'Remove density' })
      .click();
    await expect(section.getByRole('status')).toHaveText('Density removed.');
    await expect(breadRow).toHaveCount(0);
    await expect(wheatRow).toBeVisible();
  } finally {
    await deleteTestUser(request, user);
  }
});

test('private saved recipes refresh density-derived values without changing recipe history @e2e @density', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const headers = {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };
  const ingredientName = 'Trusted Density Reader';

  try {
    const addIngredient = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
      {
        headers,
        data: { p_action: 'add', p_expected_revision: 1, p_name: ingredientName },
      },
    );
    expect(addIngredient.ok(), await addIngredient.text()).toBeTruthy();
    const ingredientLookup = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id&account_id=eq.${user.id}&name=eq.${encodeURIComponent(ingredientName)}`,
      { headers },
    );
    expect(ingredientLookup.ok(), await ingredientLookup.text()).toBeTruthy();
    const [ingredient] = (await ingredientLookup.json()) as { id: string }[];
    expect(ingredient?.id).toBeTruthy();

    async function changeDensity(weightAmount: number) {
      const currentRevisionResponse = await request.get(
        `${config.apiUrl}/rest/v1/ingredient_catalog_revisions?select=revision&account_id=eq.${user.id}`,
        { headers },
      );
      expect(currentRevisionResponse.ok(), await currentRevisionResponse.text()).toBeTruthy();
      const [{ revision }] = (await currentRevisionResponse.json()) as { revision: number }[];
      const response = await request.post(
        `${config.apiUrl}/rest/v1/rpc/manage_ingredient_density`,
        {
          headers,
          data: {
            p_action: 'set',
            p_expected_revision: revision,
            p_ingredient_id: ingredient.id,
            p_volume_amount: 1,
            p_volume_unit_code: 'cup',
            p_weight_amount: weightAmount,
            p_weight_unit_code: 'g',
          },
        },
      );
      expect(response.ok(), await response.text()).toBeTruthy();
    }

    await changeDensity(240);
    const ingredientRowId = randomUUID();
    const ingredientSetId = randomUUID();
    const saveRecipe = await request.post(
      `${config.apiUrl}/rest/v1/rpc/save_recipe_with_time_entries`,
      {
        headers,
        data: {
          p_recipe_id: null,
          p_expected_version: null,
          p_name: 'Trusted density reader recipe',
          p_food_type_id: null,
          p_state: 'want_to_try',
          p_verdict_id: null,
          p_enthusiasm_id: null,
          p_occasion_details: null,
          p_reason: null,
          p_serves: 1,
          p_notes_markdown: '',
          p_meal_type_ids: [],
          p_cuisine_ids: [],
          p_equipment_ids: [],
          p_ingredient_rows: [
            {
              recipe_ingredient_id: ingredientRowId,
              ingredient_set_id: ingredientSetId,
              ingredient_id: ingredient.id,
              ingredient_name: null,
              is_main: true,
              detail: '',
              preparation: '',
              portion_one_ratio: null,
              size_value: null,
              size_unit: null,
              measurements: [
                {
                  measurement_type: 'volume',
                  amount_min: 0.125,
                  amount_max: null,
                  unit_code: 'cup',
                  picklist_value_id: null,
                },
              ],
            },
          ],
          p_instruction_steps: [],
          p_publication_id: null,
          p_publication_page: null,
          p_recipe_url: null,
          p_recipe_relationships: { site_listing: null, pairings: [], references: [] },
          p_tag_ids: [],
          p_ingredient_sets: [{ id: ingredientSetId, label: 'Main', position: 0 }],
          p_score: null,
          p_makes_quantity: null,
          p_makes_thing: null,
          p_nutrition_overrides: {},
          p_time_entries: [],
        },
      },
    );
    expect(saveRecipe.ok(), await saveRecipe.text()).toBeTruthy();
    const [recipe] = (await saveRecipe.json()) as { id: string; version: number }[];
    expect(recipe?.id).toBeTruthy();
    async function openIngredientEditor() {
      if ((page.viewportSize()?.width ?? 1280) > 760) return null;
      const ingredientRow = page.getByRole('row', { name: /Trusted Density Reader/ });
      await ingredientRow.getByRole('button', { name: /^Edit/ }).click();
      const dialog = page.getByRole('dialog', { name: 'Ingredient details' });
      await expect(dialog).toBeVisible();
      return dialog;
    }
    const derivedValues = () =>
      page.locator('.recipe-reader-density-derived[data-density-derived]:visible');
    const preferenceResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/update_account_unit_preferences`,
      {
        headers,
        data: { p_volume_system: 'metric', p_weight_system: 'metric' },
      },
    );
    expect(preferenceResponse.ok(), await preferenceResponse.text()).toBeTruthy();
    await signIn(page, user.email, user.password);
    await page.goto(`/recipes/${recipe.id}`);
    await expect(
      page.getByRole('heading', { name: 'Trusted density reader recipe' }),
    ).toBeVisible();
    await expect(page.locator('main.recipes-main')).toContainText('30 g');
    const derivedValue = derivedValues().first();
    await expect(derivedValue).toBeVisible();
    await expect(derivedValue).toContainText('30 g');
    await expect(page.locator('.recipe-reader-density-derived-cue')).toHaveCount(0);
    await expect(page.locator('.visually-hidden[data-density-derived]')).toHaveCount(0);
    const readerAccessibility = await new AxeBuilder({ page })
      .include('.recipe-reading-layout')
      .analyze();
    expect(readerAccessibility.violations).toEqual([]);
    const viewport = page.viewportSize();
    if (!viewport) {
      throw new Error('Expected the browser viewport to have layout bounds.');
    }
    const derivedValueBounds = await derivedValue.evaluate((element) => {
      const { x, right, width } = element.getBoundingClientRect();
      return { x, right, width };
    });
    expect(derivedValueBounds.width).toBeGreaterThan(0);
    expect(derivedValueBounds.x).toBeGreaterThanOrEqual(0);
    expect(derivedValueBounds.right).toBeLessThanOrEqual(viewport.width);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    const readerScreenshot = testInfo.outputPath('trusted-density-private-reader.png');
    await page.screenshot({ path: readerScreenshot, fullPage: true });
    await testInfo.attach('trusted-density-private-reader', {
      path: readerScreenshot,
      contentType: 'image/png',
    });

    const outputButton = page.locator('.recipe-output-menu-action').getByRole('button');
    const downloadPromise = page.waitForEvent('download');
    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Download HTML' }).click();
    const download = await downloadPromise;
    const downloadedPath = await download.path();
    if (!downloadedPath) throw new Error('Expected the recipe HTML download to have a file path.');
    expect(await readFile(downloadedPath, 'utf8')).not.toContain('30 g');

    const savedMeasurements = async () => {
      const response = await request.get(
        `${config.apiUrl}/rest/v1/recipe_ingredient_measurements?select=measurement_type,amount_min,unit_code&recipe_ingredient_id=eq.${ingredientRowId}&order=position`,
        { headers },
      );
      expect(response.ok(), await response.text()).toBeTruthy();
      return response.json();
    };
    expect(await savedMeasurements()).toEqual([
      { measurement_type: 'volume', amount_min: 0.125, unit_code: 'cup' },
    ]);

    const recipeVersion = async () => {
      const response = await request.get(
        `${config.apiUrl}/rest/v1/recipes?select=version&id=eq.${recipe.id}`,
        { headers },
      );
      expect(response.ok(), await response.text()).toBeTruthy();
      return response.json();
    };
    const recipeHistory = async () => {
      const response = await request.get(
        `${config.apiUrl}/rest/v1/recipe_history?select=id&record_id=eq.${recipe.id}&order=id`,
        { headers },
      );
      expect(response.ok(), await response.text()).toBeTruthy();
      return response.json();
    };
    const beforeDensityUpdate = {
      version: await recipeVersion(),
      history: await recipeHistory(),
    };
    await changeDensity(300);
    await page.reload();
    await expect(page.locator('main.recipes-main')).toContainText('37.5 g');
    expect(await recipeVersion()).toEqual(beforeDensityUpdate.version);
    expect(await recipeHistory()).toEqual(beforeDensityUpdate.history);

    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    const densityEditor = await openIngredientEditor();
    const weightAmount =
      densityEditor?.getByRole('textbox', { name: 'Weight amount, row 1' }) ??
      page.getByRole('textbox', { name: 'Weight amount, row 1' });
    await expect(weightAmount).toHaveValue('37.5');
    await weightAmount.fill('150');
    await densityEditor?.getByRole('button', { name: 'Submit' }).click();
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(
      page.getByRole('heading', { name: 'Trusted density reader recipe' }),
    ).toBeVisible();
    await expect(page.locator('main.recipes-main')).toContainText('150 g');
    expect(await savedMeasurements()).toEqual(
      expect.arrayContaining([
        { measurement_type: 'volume', amount_min: 0.125, unit_code: 'cup' },
        { measurement_type: 'weight', amount_min: 150, unit_code: 'g' },
      ]),
    );

    const beforeOverrideDensityUpdate = {
      version: await recipeVersion(),
      history: await recipeHistory(),
    };
    await changeDensity(360);
    await page.reload();
    await expect(page.locator('main.recipes-main')).toContainText('150 g');
    await expect(page.locator('.recipe-reader-density-derived')).toHaveCount(0);
    expect(await recipeVersion()).toEqual(beforeOverrideDensityUpdate.version);
    expect(await recipeHistory()).toEqual(beforeOverrideDensityUpdate.history);

    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    const overrideEditor = await openIngredientEditor();
    const overrideAmount =
      overrideEditor?.getByRole('textbox', { name: 'Weight amount, row 1' }) ??
      page.getByRole('textbox', { name: 'Weight amount, row 1' });
    await overrideAmount.fill('');
    await overrideAmount.press('Tab');
    await expect(overrideAmount).toHaveValue('45');
    await overrideEditor?.getByRole('button', { name: 'Submit' }).click();
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(
      page.getByRole('heading', { name: 'Trusted density reader recipe' }),
    ).toBeVisible();
    await expect(page.locator('main.recipes-main')).toContainText('45 g');
    await expect(derivedValues().first()).toBeVisible();
    await expect(page.locator('.recipe-reader-density-derived-cue')).toHaveCount(0);
    await expect(page.locator('.visually-hidden[data-density-derived]')).toHaveCount(0);
    expect(await savedMeasurements()).toEqual([
      { measurement_type: 'volume', amount_min: 0.125, unit_code: 'cup' },
    ]);

    const beforeFinalDensityUpdate = {
      version: await recipeVersion(),
      history: await recipeHistory(),
    };
    await changeDensity(480);
    await page.reload();
    await expect(page.locator('main.recipes-main')).toContainText('60 g');
    expect(await recipeVersion()).toEqual(beforeFinalDensityUpdate.version);
    expect(await recipeHistory()).toEqual(beforeFinalDensityUpdate.history);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('recipe editor derives the missing unit and preserves manual overrides @e2e @a11y @density', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const headers = {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };

  try {
    const ingredientResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
      {
        headers,
        data: {
          p_action: 'add',
          p_expected_revision: 1,
          p_name: 'Trusted Density Flour',
        },
      },
    );
    expect(ingredientResponse.ok(), await ingredientResponse.text()).toBeTruthy();
    const lookupResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id&account_id=eq.${user.id}&name=eq.Trusted%20Density%20Flour`,
      { headers },
    );
    const [ingredient] = (await lookupResponse.json()) as { id: string }[];
    expect(ingredient?.id).toBeTruthy();
    const densityResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_density`,
      {
        headers,
        data: {
          p_action: 'set',
          p_expected_revision: 2,
          p_ingredient_id: ingredient.id,
          p_volume_amount: 1,
          p_volume_unit_code: 'cup',
          p_weight_amount: 120,
          p_weight_unit_code: 'g',
        },
      },
    );
    expect(densityResponse.ok(), await densityResponse.text()).toBeTruthy();
    const secondIngredientResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
      {
        headers,
        data: {
          p_action: 'add',
          p_expected_revision: 3,
          p_name: 'Trusted Density Rice',
        },
      },
    );
    expect(secondIngredientResponse.ok(), await secondIngredientResponse.text()).toBeTruthy();
    const secondLookupResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id&account_id=eq.${user.id}&name=eq.Trusted%20Density%20Rice`,
      { headers },
    );
    const [secondIngredient] = (await secondLookupResponse.json()) as { id: string }[];
    expect(secondIngredient?.id).toBeTruthy();
    const secondDensityResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_density`,
      {
        headers,
        data: {
          p_action: 'set',
          p_expected_revision: 4,
          p_ingredient_id: secondIngredient.id,
          p_volume_amount: 1,
          p_volume_unit_code: 'cup',
          p_weight_amount: 240,
          p_weight_unit_code: 'g',
        },
      },
    );
    expect(secondDensityResponse.ok(), await secondDensityResponse.text()).toBeTruthy();

    async function chooseUnit(label: string, value: string) {
      await page.getByRole('combobox', { name: label }).click();
      await page.getByRole('listbox').getByRole('option', { name: value, exact: true }).click();
    }

    async function derivedTextIconGap(label: string) {
      return page.getByRole('textbox', { name: label }).evaluate(async (input) => {
        const amountInput = input as HTMLInputElement;
        const indicator = amountInput.parentElement?.querySelector(
          '.recipe-measurement-derived-indicator',
        );
        if (!indicator) return null;
        await amountInput.ownerDocument.fonts.ready;
        const style = getComputedStyle(amountInput);
        const textMeasure = amountInput.ownerDocument.createElement('span');
        Object.assign(textMeasure.style, {
          position: 'fixed',
          visibility: 'hidden',
          whiteSpace: 'pre',
          font: style.font,
          letterSpacing: style.letterSpacing,
          fontKerning: style.fontKerning,
          fontFeatureSettings: style.fontFeatureSettings,
          fontVariationSettings: style.fontVariationSettings,
          textTransform: style.textTransform,
          wordSpacing: style.wordSpacing,
        });
        textMeasure.textContent = amountInput.value;
        amountInput.ownerDocument.body.append(textMeasure);
        const textWidth = textMeasure.getBoundingClientRect().width;
        textMeasure.remove();
        const bounds = amountInput.getBoundingClientRect();
        const textEnd =
          bounds.left +
          Number.parseFloat(style.borderLeftWidth) +
          Number.parseFloat(style.paddingLeft) +
          textWidth -
          amountInput.scrollLeft;
        return indicator.getBoundingClientRect().left - textEnd;
      });
    }

    async function changeDesktopIngredient(name: string) {
      const table = page.getByRole('table', { name: 'Recipe ingredients', exact: true });
      await table
        .locator('tbody tr[data-row-id]')
        .first()
        .locator('[data-field="ingredientName"]')
        .click();
      const ingredientInput = table.getByRole('combobox', { name: 'Ingredient, row 1' });
      await ingredientInput.fill(name);
      await page.getByRole('option', { name, exact: true }).click();
      await page.keyboard.press('Tab');
    }

    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Density derivation recipe');

    if (page.viewportSize()?.width && (page.viewportSize()?.width ?? 0) <= 760) {
      const mobileList = page.getByRole('table', {
        name: 'Recipe ingredients on mobile',
        exact: true,
      });
      await mobileList.getByRole('button', { name: 'Enter ingredient' }).click();
      const editor = page.getByRole('dialog', { name: 'Ingredient details' });
      const ingredientInput = editor.getByRole('combobox', { name: 'Ingredient', exact: true });
      await ingredientInput.fill('Trusted Density Flour');
      await page.getByRole('option', { name: 'Trusted Density Flour', exact: true }).click();
      const volumeAmount = editor.getByRole('textbox', { name: 'Volume amount, row 1' });
      const weightAmount = editor.getByRole('textbox', { name: 'Weight amount, row 1' });
      await weightAmount.fill('120');
      await expect(volumeAmount).toHaveValue('1');
      await expect(volumeAmount).toHaveCSS('text-align', 'left');
      await expect(editor.getByText('Derived from density')).toHaveClass('visually-hidden');
      const derivedIndicator = editor.locator('.recipe-measurement-derived-indicator');
      await expect(derivedIndicator).toBeVisible();
      const amountBounds = await volumeAmount.boundingBox();
      const indicatorBounds = await derivedIndicator.boundingBox();
      expect((indicatorBounds?.x ?? 0) + (indicatorBounds?.width ?? 0) / 2).toBeGreaterThan(
        (amountBounds?.x ?? 0) + (amountBounds?.width ?? 0) / 2,
      );
      expect((indicatorBounds?.x ?? 0) + (indicatorBounds?.width ?? 0)).toBeLessThanOrEqual(
        (amountBounds?.x ?? 0) + (amountBounds?.width ?? 0),
      );
      expect(
        Math.abs(
          (indicatorBounds?.y ?? 0) +
            (indicatorBounds?.height ?? 0) / 2 -
            ((amountBounds?.y ?? 0) + (amountBounds?.height ?? 0) / 2),
        ),
      ).toBeLessThanOrEqual(1);
      await volumeAmount.fill('');
      await volumeAmount.press('Tab');
      await expect(volumeAmount).toHaveValue('1');
      await volumeAmount.fill('1/7');
      await weightAmount.fill('');
      await weightAmount.press('Tab');
      await expect(weightAmount).toHaveValue('17.142857142857142');
      await expect(volumeAmount).toHaveValue('1/7');
      await volumeAmount.fill('1/8');
      await expect(weightAmount).toHaveValue('15');
      await expect(editor.getByText('Derived from density')).toHaveClass('visually-hidden');
      const derivedScreenshot = testInfo.outputPath('recipe-density-derived-mobile.png');
      await page.screenshot({ path: derivedScreenshot, fullPage: true });
      await testInfo.attach('recipe-density-derived-mobile', {
        path: derivedScreenshot,
        contentType: 'image/png',
      });
      const accessibility = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
      expect(accessibility.violations).toEqual([]);
      await volumeAmount.fill('2/7');
      await volumeAmount.fill('1/4');
      await expect(weightAmount).toHaveValue('30');
      await chooseUnit('Volume unit, row 1', 'TBSP');
      await expect(weightAmount).toHaveValue('1.875');
      await chooseUnit('Volume unit, row 1', 'cup');
      await volumeAmount.fill('1/8');
      await chooseUnit('Weight unit, row 1', 'oz');
      await expect(weightAmount).toHaveValue('0.5291094292437062');
      await chooseUnit('Weight unit, row 1', 'g');
      await expect(weightAmount).toHaveValue('15');
      await volumeAmount.fill('invalid');
      await expect(weightAmount).toHaveValue('');
      await expect(editor.getByText('Derived from density')).toHaveCount(0);
      await volumeAmount.fill('1/8');
      await expect(weightAmount).toHaveValue('15');
      await weightAmount.fill('150');
      await expect(editor.getByText('Derived from density')).toHaveCount(0);
      const overrideScreenshot = testInfo.outputPath('recipe-density-manual-override-mobile.png');
      await page.screenshot({ path: overrideScreenshot, fullPage: true });
      await testInfo.attach('recipe-density-manual-override-mobile', {
        path: overrideScreenshot,
        contentType: 'image/png',
      });
      await volumeAmount.fill('2/7');
      await expect(weightAmount).toHaveValue('150');
      await volumeAmount.fill('1/8');
      await weightAmount.fill('');
      await weightAmount.press('Tab');
      await expect(weightAmount).toHaveValue('15');
      await expect(editor.getByText('Derived from density')).toHaveClass('visually-hidden');
      await ingredientInput.fill('Trusted Density Rice');
      await page.getByRole('option', { name: 'Trusted Density Rice', exact: true }).click();
      await expect(weightAmount).toHaveValue('30');
      await weightAmount.fill('150');
      await ingredientInput.fill('Trusted Density Flour');
      await page.getByRole('option', { name: 'Trusted Density Flour', exact: true }).click();
      await expect(weightAmount).toHaveValue('150');
      await expect(editor.getByText('Derived from density')).toHaveCount(0);
      await weightAmount.fill('');
      await weightAmount.press('Tab');
      await expect(weightAmount).toHaveValue('15');
      await ingredientInput.fill('Trusted Density Rice');
      await page.getByRole('option', { name: 'Trusted Density Rice', exact: true }).click();
      await expect(weightAmount).toHaveValue('30');
      const shortWeightBounds = await weightAmount.boundingBox();
      await volumeAmount.fill('10000000');
      const longDerivedValue = await weightAmount.inputValue();
      expect(longDerivedValue.replace(/\D/g, '').length).toBeGreaterThanOrEqual(10);
      await expect(weightAmount).toHaveAttribute('size', '16');
      await expect(weightAmount).toHaveCSS('padding-right', '21px');
      const textIconGap = await derivedTextIconGap('Weight amount, row 1');
      expect(textIconGap).toBeGreaterThanOrEqual(3.5);
      expect(textIconGap).toBeLessThanOrEqual(6.5);
      const longAmountBounds = await weightAmount.boundingBox();
      const unitBounds = await editor
        .getByRole('combobox', { name: 'Weight unit, row 1' })
        .boundingBox();
      expect(longAmountBounds).not.toBeNull();
      expect(unitBounds).not.toBeNull();
      expect(
        Boolean(
          longAmountBounds &&
            unitBounds &&
            longAmountBounds.x < unitBounds.x + unitBounds.width &&
            longAmountBounds.x + longAmountBounds.width > unitBounds.x &&
            longAmountBounds.y < unitBounds.y + unitBounds.height &&
            longAmountBounds.y + longAmountBounds.height > unitBounds.y,
        ),
      ).toBe(false);
      expect(longAmountBounds?.width).toBeGreaterThan(shortWeightBounds?.width ?? 0);
      const longAmountScreenshot = testInfo.outputPath('recipe-density-long-derived-mobile.png');
      await page.screenshot({ path: longAmountScreenshot, fullPage: true });
      await testInfo.attach('recipe-density-long-derived-mobile', {
        path: longAmountScreenshot,
        contentType: 'image/png',
      });
      await volumeAmount.fill('1/7');
      await volumeAmount.fill('1/8');
      await expect(weightAmount).toHaveValue('30');
      await editor.getByRole('button', { name: 'Submit' }).click();
      await expect(mobileList).toContainText('30 g');
    } else {
      const table = page.getByRole('table', { name: 'Recipe ingredients', exact: true });
      await table.getByRole('cell', { name: 'Add ingredient row' }).click();
      const ingredientInput = page.getByRole('combobox', { name: 'Ingredient, row 1' });
      await ingredientInput.fill('Trusted Density Flour');
      await page.getByRole('option', { name: 'Trusted Density Flour', exact: true }).click();
      await page.keyboard.press('Tab');
      const volumeAmount = page.getByRole('textbox', { name: 'Volume amount, row 1' });
      const weightAmount = page.getByRole('textbox', { name: 'Weight amount, row 1' });
      await weightAmount.fill('120');
      await expect(volumeAmount).toHaveValue('1');
      await expect(volumeAmount).toHaveCSS('padding-right', '21px');
      await expect(page.getByText('Derived from density')).toHaveClass('visually-hidden');
      await expect(page.locator('.recipe-measurement-derived-indicator')).toBeVisible();
      await volumeAmount.fill('');
      await volumeAmount.press('Tab');
      await expect(volumeAmount).toHaveValue('1');
      await volumeAmount.fill('1/8');
      await weightAmount.fill('');
      await weightAmount.press('Tab');
      await expect(weightAmount).toHaveValue('15');
      await expect(volumeAmount).toHaveValue('1/8');
      await volumeAmount.fill('1/8');
      await expect(weightAmount).toHaveValue('15');
      await expect(page.getByText('Derived from density')).toHaveClass('visually-hidden');
      const derivedScreenshot = testInfo.outputPath('recipe-density-derived-desktop.png');
      await page.screenshot({ path: derivedScreenshot, fullPage: true });
      await testInfo.attach('recipe-density-derived-desktop', {
        path: derivedScreenshot,
        contentType: 'image/png',
      });
      const accessibility = await new AxeBuilder({ page })
        .include('.recipe-ingredient-editor')
        .analyze();
      expect(accessibility.violations).toEqual([]);
      await volumeAmount.fill('2/7');
      await volumeAmount.fill('1/4');
      await expect(weightAmount).toHaveValue('30');
      await chooseUnit('Volume unit, row 1', 'TBSP');
      await expect(weightAmount).toHaveValue('1.875');
      await chooseUnit('Volume unit, row 1', 'cup');
      await volumeAmount.fill('1/8');
      await chooseUnit('Weight unit, row 1', 'oz');
      await expect(weightAmount).toHaveValue('0.5291094292437062');
      await chooseUnit('Weight unit, row 1', 'g');
      await expect(weightAmount).toHaveValue('15');
      await volumeAmount.fill('invalid');
      await expect(weightAmount).toHaveValue('');
      await expect(page.getByText('Derived from density')).toHaveCount(0);
      await volumeAmount.fill('1/8');
      await expect(weightAmount).toHaveValue('15');
      await weightAmount.fill('150');
      await expect(page.getByText('Derived from density')).toHaveCount(0);
      const overrideScreenshot = testInfo.outputPath('recipe-density-manual-override-desktop.png');
      await page.screenshot({ path: overrideScreenshot, fullPage: true });
      await testInfo.attach('recipe-density-manual-override-desktop', {
        path: overrideScreenshot,
        contentType: 'image/png',
      });
      await volumeAmount.fill('2/7');
      await expect(weightAmount).toHaveValue('150');
      await volumeAmount.fill('1/8');
      await weightAmount.fill('');
      await weightAmount.press('Tab');
      await expect(weightAmount).toHaveValue('15');
      await expect(page.getByText('Derived from density')).toHaveClass('visually-hidden');
      await changeDesktopIngredient('Trusted Density Rice');
      await expect(weightAmount).toHaveValue('30');
      await weightAmount.fill('150');
      await changeDesktopIngredient('Trusted Density Flour');
      await expect(weightAmount).toHaveValue('150');
      await expect(page.getByText('Derived from density')).toHaveCount(0);
      await weightAmount.fill('');
      await weightAmount.press('Tab');
      await expect(weightAmount).toHaveValue('15');
      await changeDesktopIngredient('Trusted Density Rice');
      await expect(weightAmount).toHaveValue('30');
      const shortWeightBounds = await weightAmount.boundingBox();
      await volumeAmount.fill('10000000');
      await expect(weightAmount).toHaveValue('2,400,000,000');
      await expect(weightAmount).toHaveAttribute('size', '16');
      await expect(weightAmount).toHaveCSS('padding-right', '21px');
      const longAmountScreenshot = testInfo.outputPath('recipe-density-long-derived-desktop.png');
      await page.screenshot({ path: longAmountScreenshot, fullPage: true });
      await testInfo.attach('recipe-density-long-derived-desktop', {
        path: longAmountScreenshot,
        contentType: 'image/png',
      });
      const textIconGap = await derivedTextIconGap('Weight amount, row 1');
      expect(textIconGap).toBeGreaterThanOrEqual(3.5);
      expect(textIconGap).toBeLessThanOrEqual(6.5);
      const longAmountBounds = await weightAmount.boundingBox();
      const unitBounds = await page
        .getByRole('combobox', { name: 'Weight unit, row 1' })
        .boundingBox();
      expect(longAmountBounds).not.toBeNull();
      expect(unitBounds).not.toBeNull();
      expect(
        Boolean(
          longAmountBounds &&
            unitBounds &&
            longAmountBounds.x < unitBounds.x + unitBounds.width &&
            longAmountBounds.x + longAmountBounds.width > unitBounds.x &&
            longAmountBounds.y < unitBounds.y + unitBounds.height &&
            longAmountBounds.y + longAmountBounds.height > unitBounds.y,
        ),
      ).toBe(false);
      expect(longAmountBounds?.width).toBeGreaterThan(shortWeightBounds?.width ?? 0);
      await volumeAmount.fill('1/7');
      await volumeAmount.fill('1/8');
      await expect(weightAmount).toHaveValue('30');
    }

    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Density derivation recipe' })).toBeVisible();
    await expect(page.locator('main')).toContainText('2 TBSP');
    const derivedDisplay = page
      .locator('.recipe-reader-density-derived[data-density-derived]:visible')
      .first();
    await expect(derivedDisplay).toBeVisible();
    await expect(derivedDisplay).toContainText('1.06 oz');
    await expect(page.locator('.recipe-reader-density-derived-cue')).toHaveCount(0);
    await expect(page.locator('.visually-hidden[data-density-derived]')).toHaveCount(0);
    const outputButton = page.locator('.recipe-output-menu-action').getByRole('button');
    const downloadPromise = page.waitForEvent('download');
    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Download HTML' }).click();
    const download = await downloadPromise;
    const downloadedPath = await download.path();
    if (!downloadedPath) throw new Error('Expected the recipe HTML download to have a file path.');
    const downloadedHtml = await readFile(downloadedPath, 'utf8');
    expect(downloadedHtml).not.toContain('30 g');
    const recipeId = new URL(page.url()).pathname.split('/').at(-1);
    expect(recipeId).toBeTruthy();
    const savedRowResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredients?select=id,ingredient_id&recipe_id=eq.${recipeId}`,
      { headers },
    );
    const [savedRow] = (await savedRowResponse.json()) as {
      id: string;
      ingredient_id: string | null;
    }[];
    expect(savedRow.ingredient_id).toBe(secondIngredient.id);
    const savedMeasurementsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredient_measurements?select=measurement_type,amount_min,amount_max,unit_code&recipe_ingredient_id=eq.${savedRow.id}`,
      { headers },
    );
    const savedMeasurements = await savedMeasurementsResponse.json();
    expect(savedMeasurements).toEqual([
      expect.objectContaining({
        measurement_type: 'volume',
        amount_min: 0.125,
        amount_max: null,
        unit_code: 'cup',
      }),
    ]);

    const versionResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=version&id=eq.${recipeId}`,
      { headers },
    );
    const historyResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=id&record_id=eq.${recipeId}`,
      { headers },
    );
    const [{ version: versionBeforeDensityChange }] = await versionResponse.json();
    const historyBeforeDensityChange = await historyResponse.json();

    async function changeRiceDensity(weightAmount: number) {
      const currentRevisionResponse = await request.get(
        `${config.apiUrl}/rest/v1/ingredient_catalog_revisions?select=revision&account_id=eq.${user.id}`,
        { headers },
      );
      const [{ revision: currentRevision }] = await currentRevisionResponse.json();
      const response = await request.post(
        `${config.apiUrl}/rest/v1/rpc/manage_ingredient_density`,
        {
          headers,
          data: {
            p_action: 'set',
            p_expected_revision: currentRevision,
            p_ingredient_id: secondIngredient.id,
            p_volume_amount: 1,
            p_volume_unit_code: 'cup',
            p_weight_amount: weightAmount,
            p_weight_unit_code: 'g',
          },
        },
      );
      expect(response.ok(), await response.text()).toBeTruthy();
    }

    await changeRiceDensity(300);
    await page.reload();
    await expect(derivedDisplay).toContainText('1.32 oz');
    const versionAfterDensityChange = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=version&id=eq.${recipeId}`,
      { headers },
    );
    const historyAfterDensityChange = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=id&record_id=eq.${recipeId}`,
      { headers },
    );
    expect(await versionAfterDensityChange.json()).toEqual([
      { version: versionBeforeDensityChange },
    ]);
    expect(await historyAfterDensityChange.json()).toEqual(historyBeforeDensityChange);

    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    const isMobile = (page.viewportSize()?.width ?? 0) <= 760;
    if (isMobile) {
      await page.getByRole('button', { name: /Edit .*Trusted Density Rice/ }).click();
    }
    const ingredientEditor = isMobile
      ? page.getByRole('dialog', { name: 'Ingredient details' })
      : page;
    const weightAmount = ingredientEditor.getByRole('textbox', {
      name: 'Weight amount, row 1',
    });
    await expect(weightAmount).toHaveValue('37.5');
    await weightAmount.fill('150');
    if (isMobile) {
      await ingredientEditor.getByRole('button', { name: 'Submit' }).click();
    }
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Density derivation recipe' })).toBeVisible();
    await expect(page.locator('main')).toContainText('5.29 oz');

    await changeRiceDensity(360);
    await page.reload();
    await expect(page.locator('main')).toContainText('5.29 oz');
    const savedOverrideResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredient_measurements?select=measurement_type,amount_min,unit_code&recipe_ingredient_id=eq.${savedRow.id}`,
      { headers },
    );
    expect(await savedOverrideResponse.json()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ measurement_type: 'volume', amount_min: 0.125 }),
        expect.objectContaining({ measurement_type: 'weight', amount_min: 150, unit_code: 'g' }),
      ]),
    );
  } finally {
    await deleteTestUser(request, user);
  }
});
