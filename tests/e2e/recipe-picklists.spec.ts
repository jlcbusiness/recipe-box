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

async function expectPaneAdjacentToRow(
  pane: import('@playwright/test').Locator,
  row: import('@playwright/test').Locator,
) {
  const paneBounds = await pane.boundingBox();
  const rowBounds = await row.boundingBox();
  expect(paneBounds).not.toBeNull();
  expect(rowBounds).not.toBeNull();
  if (!paneBounds || !rowBounds) return;

  const gapBelow = paneBounds.y - (rowBounds.y + rowBounds.height);
  const gapAbove = rowBounds.y - (paneBounds.y + paneBounds.height);
  expect(
    Math.min(Math.abs(gapBelow - 8), Math.abs(gapAbove - 8)),
    JSON.stringify({ paneBounds, rowBounds, gapBelow, gapAbove }),
  ).toBeLessThan(4);
}

test('Settings manages the Time Type picklist @e2e @a11y', async ({ page, request }) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.waitForLoadState('networkidle');
    await page.getByRole('tab', { name: 'Recipe data' }).click();

    const section = page.getByRole('region', { name: 'Picklists' });
    await section.getByRole('button', { name: 'Picklists' }).click();
    const category = section.getByRole('combobox', { name: 'Picklist category' });
    await category.selectOption('time_type');
    const values = section.getByRole('list', { name: 'Time Type' });
    await expect(values.getByRole('button', { name: 'Edit Prep' })).toBeVisible();
    await expect(values.getByRole('button', { name: 'Edit Rest' })).toBeVisible();
    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations).toEqual([]);

    const addValue = section.getByRole('textbox', { name: 'Add Time Type' });
    await addValue.fill('Proofing');
    await addValue.press('Enter');
    await expect(values.getByRole('button', { name: 'Edit Proofing' })).toBeVisible();
    await expect(section.getByRole('status')).toHaveText('Time Type added.');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Preparation is managed in Settings and its editor values persist immediately @e2e @a11y', async ({
  page,
  request,
}, testInfo) => {
  const config = await getLocalSupabaseConfig();
  const user = await createTestUser(request);
  const ownerHeaders = {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };
  const readPreparations = async (label: string) => {
    const url = new URL(`${config.apiUrl}/rest/v1/recipe_picklist_values`);
    url.searchParams.set('select', 'id,display_value,sort_order');
    url.searchParams.set('category', 'eq.preparation');
    url.searchParams.set('display_value', `eq.${label}`);
    const response = await request.get(url.toString(), { headers: ownerHeaders });
    expect(response.ok(), 'Could not load a Preparation catalog value').toBeTruthy();
    return (await response.json()) as {
      id: string;
      display_value: string;
      sort_order: number;
    }[];
  };

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/settings');
    await page.getByRole('tab', { name: 'Recipe data' }).click();

    const section = page.getByRole('region', { name: 'Picklists' });
    await section.getByRole('button', { name: 'Picklists' }).click();
    const category = section.getByRole('combobox', { name: 'Picklist category' });
    await category.selectOption('preparation');
    const values = section.getByRole('list', { name: 'Preparation' });
    await expect(values.getByRole('button', { name: 'Edit chopped' })).toBeVisible();
    await expect(values.getByRole('button', { name: 'Edit sliced' })).toBeVisible();
    const settingsA11y = await new AxeBuilder({ page }).analyze();
    expect(settingsA11y.violations).toEqual([]);

    const addValue = section.getByRole('textbox', { name: 'Add Preparation' });
    await addValue.fill('freshly grated');
    await addValue.press('Enter');
    await expect(values.getByRole('button', { name: 'Edit freshly grated' })).toBeVisible();
    await expect(section.getByRole('status')).toHaveText('Preparation added.');
    expect((await readPreparations('freshly grated')).map((value) => value.sort_order)).toEqual([
      4,
    ]);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/recipes/new');
    await page.getByLabel('Name', { exact: true }).fill('Preparation desktop draft');
    const grid = page.getByRole('table', { name: 'Recipe ingredients', exact: true });
    await grid.getByRole('cell', { name: 'Add ingredient row' }).click();
    const ingredient = page.getByRole('combobox', { name: 'Ingredient, row 1', exact: true });
    await ingredient.fill('Preparation desktop ingredient');
    await ingredient.press('Enter');
    await ingredient.press('Enter');
    await grid.getByRole('cell', { name: 'Preparation, row 1', exact: true }).click();
    const desktopPreparation = page.getByRole('combobox', {
      name: 'Preparation, row 1',
      exact: true,
    });
    await desktopPreparation.focus();
    await expect(page.getByRole('option', { name: 'freshly grated', exact: true })).toBeVisible();
    await desktopPreparation.fill('quickly toasted');
    await page.getByRole('option', { name: 'Add "quickly toasted"', exact: true }).click();
    await expect(grid.getByRole('cell', { name: 'Preparation, row 1', exact: true })).toHaveText(
      'quickly toasted',
    );
    await expect.poll(async () => (await readPreparations('quickly toasted')).length).toBe(1);
    expect((await readPreparations('quickly toasted')).map((value) => value.sort_order)).toEqual([
      7,
    ]);
    await page.screenshot({ path: testInfo.outputPath('preparation-desktop.png'), fullPage: true });

    const desktopDraftRecipesUrl = new URL(`${config.apiUrl}/rest/v1/recipes`);
    desktopDraftRecipesUrl.searchParams.set('select', 'id');
    desktopDraftRecipesUrl.searchParams.set('name', 'eq.Preparation desktop draft');
    const desktopDraftRecipes = await request.get(desktopDraftRecipesUrl.toString(), {
      headers: ownerHeaders,
    });
    expect(await desktopDraftRecipes.json()).toEqual([]);
    await page.goto('/recipes');
    await expect.poll(async () => (await readPreparations('quickly toasted')).length).toBe(1);

    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto('/recipes/new');
    await page.getByLabel('Name', { exact: true }).fill('Preparation mobile draft');
    const mobileList = page.getByRole('table', {
      name: 'Recipe ingredients on mobile',
      exact: true,
    });
    await mobileList.getByRole('button', { name: 'Enter ingredient' }).click();
    const mobileEditor = page.getByRole('dialog', { name: 'Ingredient details' });
    const mobileIngredient = mobileEditor.getByRole('combobox', {
      name: 'Ingredient',
      exact: true,
    });
    await mobileIngredient.fill('Preparation mobile ingredient');
    await page
      .getByRole('option', { name: 'Add "Preparation mobile ingredient"', exact: true })
      .click();
    const mobilePreparation = mobileEditor.getByRole('combobox', {
      name: 'Preparation',
      exact: true,
    });
    await mobilePreparation.focus();
    await expect(page.getByRole('option', { name: 'freshly grated', exact: true })).toBeVisible();
    await mobilePreparation.fill('gently browned');
    await page.getByRole('option', { name: 'Add "gently browned"', exact: true }).click();
    await expect(mobilePreparation).toHaveValue('gently browned');
    await expect.poll(async () => (await readPreparations('gently browned')).length).toBe(1);
    const mobileA11y = await new AxeBuilder({ page })
      .include('.recipe-ingredient-mobile-popover')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(mobileA11y.violations).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath('preparation-mobile.png'), fullPage: true });

    await mobileEditor.getByRole('button', { name: 'Close ingredient editor' }).click();
    const mobileDraftRecipesUrl = new URL(`${config.apiUrl}/rest/v1/recipes`);
    mobileDraftRecipesUrl.searchParams.set('select', 'id');
    mobileDraftRecipesUrl.searchParams.set('name', 'eq.Preparation mobile draft');
    const mobileDraftRecipes = await request.get(mobileDraftRecipesUrl.toString(), {
      headers: ownerHeaders,
    });
    expect(await mobileDraftRecipes.json()).toEqual([]);
    await page.goto('/recipes');
    await expect.poll(async () => (await readPreparations('gently browned')).length).toBe(1);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/recipes/new');
    await page.getByLabel('Name', { exact: true }).fill('Preparation persisted reference');
    const savedGrid = page.getByRole('table', { name: 'Recipe ingredients', exact: true });
    await savedGrid.getByRole('cell', { name: 'Add ingredient row' }).click();
    const savedIngredient = page.getByRole('combobox', {
      name: 'Ingredient, row 1',
      exact: true,
    });
    await savedIngredient.fill('Preparation desktop ingredient');
    await savedIngredient.press('Enter');
    await savedIngredient.press('Enter');
    await savedGrid.getByRole('cell', { name: 'Preparation, row 1', exact: true }).click();
    const savedPreparation = page.getByRole('combobox', {
      name: 'Preparation, row 1',
      exact: true,
    });
    await savedPreparation.fill('freshly grated');
    await savedPreparation.press('Enter');
    await savedPreparation.press('Enter');
    await page.getByRole('button', { name: 'Save recipe', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Preparation persisted reference' }),
    ).toBeVisible();

    const persistedRecipeUrl = new URL(`${config.apiUrl}/rest/v1/recipes`);
    persistedRecipeUrl.searchParams.set('select', 'id');
    persistedRecipeUrl.searchParams.set('name', 'eq.Preparation persisted reference');
    const persistedRecipeResponse = await request.get(persistedRecipeUrl.toString(), {
      headers: ownerHeaders,
    });
    expect(persistedRecipeResponse.ok()).toBeTruthy();
    const [persistedRecipe] = (await persistedRecipeResponse.json()) as { id: string }[];
    if (!persistedRecipe) throw new Error('Expected the saved Preparation recipe.');

    await page.goto('/settings');
    await page.getByRole('tab', { name: 'Recipe data' }).click();
    const settingsSection = page.getByRole('region', { name: 'Picklists' });
    await settingsSection.getByRole('button', { name: 'Picklists' }).click();
    await settingsSection
      .getByRole('combobox', { name: 'Picklist category' })
      .selectOption('preparation');
    await settingsSection.getByRole('button', { name: 'Delete freshly grated' }).click();
    const deletePane = page.getByRole('region', { name: 'Delete Preparation value' });
    await expect(deletePane.getByText('Used by 1 recipe.')).toBeVisible();
    await expect(deletePane.getByRole('button', { name: 'Delete value' })).toBeDisabled();
    await deletePane.getByRole('checkbox', { name: 'Clear Preparation from recipes' }).check();
    await deletePane.getByRole('button', { name: 'Delete value' }).click();
    await expect(settingsSection.getByRole('status')).toHaveText('Preparation deleted.');
    await expect.poll(async () => (await readPreparations('freshly grated')).length).toBe(0);

    const rewrittenIngredientUrl = new URL(`${config.apiUrl}/rest/v1/recipe_ingredients`);
    rewrittenIngredientUrl.searchParams.set('select', 'preparation');
    rewrittenIngredientUrl.searchParams.set('recipe_id', `eq.${persistedRecipe.id}`);
    const rewrittenIngredientResponse = await request.get(rewrittenIngredientUrl.toString(), {
      headers: ownerHeaders,
    });
    expect(await rewrittenIngredientResponse.json()).toEqual([{ preparation: '' }]);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Settings manages recipe picklist values as an ordered list @e2e @a11y', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.waitForLoadState('networkidle');
    await page.getByRole('tab', { name: 'Recipe data' }).click();

    const section = page.getByRole('region', { name: 'Picklists' });
    await expect(section).toBeVisible();
    const toggle = section.getByRole('button', { name: 'Picklists' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(section.getByRole('list')).toHaveCount(0);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const category = section.getByRole('combobox', { name: 'Picklist category' });
    await expect(category).toContainText('Food Type');
    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations).toEqual([]);

    const addValue = section.getByRole('textbox', { name: 'Add Food Type' });
    await addValue.fill('Weeknight Supper');
    await addValue.press('Enter');
    await expect(section.getByRole('button', { name: 'Edit Weeknight Supper' })).toBeVisible();
    await expect(section.getByRole('status')).toHaveText('Food Type added.');
    await expect
      .poll(() => page.evaluate(() => document.activeElement === document.body))
      .toBe(true);

    await section.getByRole('button', { name: 'Edit Weeknight Supper' }).click();
    await section
      .getByRole('textbox', { name: 'Rename Weeknight Supper' })
      .fill('Outside canceled');
    await page.getByRole('heading', { name: 'Settings' }).click();
    await expect(section.getByRole('button', { name: 'Edit Weeknight Supper' })).toBeVisible();
    await section.getByRole('button', { name: 'Edit Weeknight Supper' }).click();
    await section.getByRole('textbox', { name: 'Rename Weeknight Supper' }).fill('Back canceled');
    await page.goBack();
    await expect(section.getByRole('button', { name: 'Edit Weeknight Supper' })).toBeVisible();
    await section.getByRole('button', { name: 'Edit Weeknight Supper' }).click();
    const renameInput = section.getByRole('textbox', { name: 'Rename Weeknight Supper' });
    await renameInput.fill('Discarded name');
    await renameInput.press('Escape');
    await expect(section.getByRole('button', { name: 'Edit Weeknight Supper' })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.activeElement === document.body))
      .toBe(true);
    await section.getByRole('button', { name: 'Edit Weeknight Supper' }).click();
    await section.getByRole('textbox', { name: 'Rename Weeknight Supper' }).fill('Quick Supper');
    await section.getByRole('textbox', { name: 'Rename Weeknight Supper' }).press('Enter');
    await expect(section.getByRole('button', { name: 'Edit Quick Supper' })).toBeVisible();
    await expect(section.getByRole('status')).toHaveText('Food Type renamed.');

    const picklist = section.getByRole('list', { name: 'Food Type' });
    await picklist.scrollIntoViewIfNeeded();
    const initialListMetrics = await picklist.evaluate((list) => ({
      clientHeight: list.clientHeight,
      scrollHeight: list.scrollHeight,
    }));
    expect(initialListMetrics.clientHeight).toBeLessThanOrEqual(424);
    expect(initialListMetrics.scrollHeight).toBeGreaterThan(initialListMetrics.clientHeight);
    const idleHandle = picklist
      .locator('[data-picklist-row]')
      .nth(7)
      .getByRole('button', { name: /^Reorder/ });
    const idleHandleBounds = await idleHandle.boundingBox();
    if (!idleHandleBounds) throw new Error('Expected the last visible picklist drag handle.');
    const idleListScrollTop = await picklist.evaluate((list) => list.scrollTop);
    const idleWindowScrollY = await page.evaluate(() => window.scrollY);
    await page.mouse.move(
      idleHandleBounds.x + idleHandleBounds.width / 2,
      idleHandleBounds.y + idleHandleBounds.height / 2,
    );
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    expect(await picklist.evaluate((list) => list.scrollTop)).toBe(idleListScrollTop);
    expect(await page.evaluate(() => window.scrollY)).toBe(idleWindowScrollY);

    const firstRow = section.locator('[data-picklist-row]').first();
    const firstReorder = firstRow.getByRole('button', { name: /^Reorder/ });
    const firstValue =
      (await firstRow.getByRole('button', { name: /^Edit/ }).textContent())?.trim() ?? '';
    const secondRow = section.locator('[data-picklist-row]').nth(1);
    const secondValue =
      (await secondRow.getByRole('button', { name: /^Edit/ }).textContent())?.trim() ?? '';
    await firstReorder.scrollIntoViewIfNeeded();
    const firstHandleBounds = await firstReorder.boundingBox();
    const listBounds = await picklist.boundingBox();
    if (!firstHandleBounds || !listBounds)
      throw new Error('Expected visible picklist bounds before drag scrolling.');
    const initialScrollHeight = await picklist.evaluate((list) => list.scrollHeight);
    const initialWindowScrollY = await page.evaluate(() => window.scrollY);
    await page.mouse.move(
      firstHandleBounds.x + firstHandleBounds.width / 2,
      firstHandleBounds.y + firstHandleBounds.height / 2,
    );
    await page.mouse.down();
    const viewportHeight = await page.evaluate(() => window.innerHeight);
    const scrollPointerY = Math.min(listBounds.y + listBounds.height - 4, viewportHeight - 2);
    await page.mouse.move(listBounds.x + listBounds.width / 2, scrollPointerY, { steps: 8 });
    await expect.poll(() => picklist.evaluate((list) => list.scrollTop)).toBeGreaterThan(0);
    await expect
      .poll(() =>
        picklist.evaluate((list) => list.scrollTop + list.clientHeight >= list.scrollHeight - 1),
      )
      .toBe(true);
    expect(await picklist.evaluate((list) => list.scrollHeight)).toBe(initialScrollHeight);
    expect(await page.evaluate(() => window.scrollY)).toBe(initialWindowScrollY);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    if ((page.viewportSize()?.width ?? 0) <= 720) {
      await firstReorder.evaluate((handle) => handle.scrollIntoView({ block: 'center' }));
    } else {
      await firstReorder.scrollIntoViewIfNeeded();
    }
    const reorderBounds = await firstReorder.boundingBox();
    const secondRowBounds = await secondRow.boundingBox();
    expect(firstValue).not.toBe('');
    expect(secondValue).not.toBe('');
    expect(reorderBounds).not.toBeNull();
    expect(secondRowBounds).not.toBeNull();
    await page.mouse.move(
      (reorderBounds?.x ?? 0) + (reorderBounds?.width ?? 0) / 2,
      (reorderBounds?.y ?? 0) + (reorderBounds?.height ?? 0) / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      (secondRowBounds?.x ?? 0) + (secondRowBounds?.width ?? 0) / 2,
      (secondRowBounds?.y ?? 0) + (secondRowBounds?.height ?? 0) / 2,
      { steps: 8 },
    );
    const sourceTopAfterCrossing = await firstRow.evaluate(
      (element) => element.getBoundingClientRect().top,
    );
    await page.mouse.move(
      (secondRowBounds?.x ?? 0) + (secondRowBounds?.width ?? 0) / 2,
      (secondRowBounds?.y ?? 0) + (secondRowBounds?.height ?? 0) / 2 + 8,
    );
    await expect
      .poll(async () =>
        firstRow.evaluate(
          (element, previousTop) => element.getBoundingClientRect().top - previousTop,
          sourceTopAfterCrossing,
        ),
      )
      .toBeGreaterThan(4);
    await page.mouse.up();
    await expect(
      section.locator('[data-picklist-row]').first().getByRole('button', { name: /^Edit/ }),
    ).toHaveText(secondValue);
    await expect(section.getByRole('status')).toHaveText(`${firstValue} moved down.`);
    const draggedReorder = section.getByRole('button', { name: `Reorder ${firstValue}` });
    await expect(draggedReorder).toBeFocused();

    await page.reload();
    const reloadedToggle = page.getByRole('button', { name: 'Picklists' });
    await expect(reloadedToggle).toHaveAttribute('aria-expanded', 'false');
    await reloadedToggle.click();
    await expect(
      section.locator('[data-picklist-row]').first().getByRole('button', { name: /^Edit/ }),
    ).toHaveText(secondValue);
    await expect(
      section.locator('[data-picklist-row]').nth(1).getByRole('button', { name: /^Edit/ }),
    ).toHaveText(firstValue);
    await draggedReorder.focus();
    await page.keyboard.press('Control+ArrowUp');
    await expect(section.getByRole('status')).toHaveText(`${firstValue} moved up.`);

    const valuesBeforeSort = await section
      .locator('[data-picklist-row] button[aria-label^="Edit"] > span:first-child')
      .allTextContents();
    page.once('dialog', (dialog) => dialog.dismiss());
    await section.getByRole('button', { name: 'Sort A–Z' }).click();
    await expect(
      section.locator('[data-picklist-row] button[aria-label^="Edit"] > span:first-child'),
    ).toHaveText(valuesBeforeSort);
    page.once('dialog', async (dialog) => dialog.accept());
    await section.getByRole('button', { name: 'Sort A–Z' }).click();
    await expect(section.getByRole('status')).toHaveText('Food Type sorted A–Z.');
    const sortedValues = await section
      .locator('[data-picklist-row] button[aria-label^="Edit"] > span:first-child')
      .allTextContents();
    expect(sortedValues).toEqual(
      [...sortedValues].sort((left, right) =>
        left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' }),
      ),
    );

    const mergePane = page.getByRole('region', { name: 'Merge Food Type values' });
    await section.getByRole('button', { name: 'Merge Quick Supper' }).click();
    const viewport = page.viewportSize();
    if (viewport && viewport.width <= 760) {
      const selectedRow = section
        .getByRole('button', { name: 'Merge Quick Supper' })
        .locator('xpath=ancestor::li[@data-picklist-row]');
      const paneBounds = await mergePane.boundingBox();
      expect(paneBounds).not.toBeNull();
      expect(paneBounds?.width).toBeLessThan(viewport.width);
      expect(paneBounds?.height).toBeLessThan(viewport.height * 0.85);
      await expectPaneAdjacentToRow(mergePane, selectedRow);
    }
    await page.getByRole('heading', { name: 'Settings' }).click();
    await expect(mergePane).toHaveCount(0);
    await section.getByRole('button', { name: 'Merge Quick Supper' }).click();
    const counterpart = mergePane.getByRole('combobox', { name: 'Merge Quick Supper with' });
    await counterpart.click();
    const mergeMenu = page.getByRole('listbox');
    const casseroleOption = page.getByRole('option', { name: 'Casserole', exact: true });
    await expect(mergeMenu).toHaveCSS('background-color', 'rgb(255, 250, 245)');
    await expect(casseroleOption).toHaveCSS('color', 'rgb(52, 37, 27)');
    await casseroleOption.hover();
    await expect(casseroleOption).toHaveCSS('background-color', 'rgb(243, 223, 210)');
    await casseroleOption.click();
    await counterpart.click();
    await expect(
      page
        .getByRole('option', { name: 'Casserole', exact: true })
        .locator('.single-picklist-check'),
    ).toHaveCSS('color', 'rgb(140, 63, 29)');
    await casseroleOption.click();
    const keepChoices = mergePane.getByRole('group', { name: 'Keep as' });
    await expect(keepChoices.getByRole('button', { name: 'Casserole' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(keepChoices.getByRole('button', { name: 'Quick Supper' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    const mergeButton = mergePane.getByRole('button', { name: 'Merge', exact: true });
    await expect(mergeButton).toBeDisabled();
    await keepChoices.getByRole('button', { name: 'Casserole' }).click();
    await expect(keepChoices.getByRole('button', { name: 'Casserole' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(keepChoices.getByRole('button', { name: 'Quick Supper' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(keepChoices.getByRole('button', { name: 'Quick Supper' })).toHaveCSS(
      'color',
      'rgb(140, 63, 29)',
    );
    await expect(mergeButton).toHaveCSS('background-color', 'rgb(72, 32, 17)');
    await mergeButton.click();
    await expect(section.getByRole('button', { name: 'Edit Quick Supper' })).toHaveCount(0);
    await expect(section.getByRole('status')).toHaveText('Food Type values merged.');

    await addValue.fill('Temporary Food Type');
    await addValue.press('Enter');
    await expect(section.getByRole('button', { name: 'Edit Temporary Food Type' })).toBeVisible();
    await section.getByRole('button', { name: 'Delete Temporary Food Type' }).click();
    const deletePane = page.getByRole('region', { name: 'Delete Food Type value' });
    if (viewport && viewport.width <= 760) {
      const selectedRow = section
        .getByRole('button', { name: 'Delete Temporary Food Type' })
        .locator('xpath=ancestor::li[@data-picklist-row]');
      await expectPaneAdjacentToRow(deletePane, selectedRow);
    }
    await expect(deletePane.getByText(/Used by 0 recipes/)).toBeVisible();
    await expect(
      deletePane.getByText(
        'This value is not used by any recipes and can be deleted without a replacement.',
      ),
    ).toBeVisible();
    await expect(deletePane.getByRole('combobox', { name: 'Replace with' })).toHaveCount(0);
    await page.getByRole('heading', { name: 'Settings' }).click();
    await expect(deletePane).toHaveCount(0);
    await section.getByRole('button', { name: 'Delete Temporary Food Type' }).click();
    await deletePane.getByRole('button', { name: 'Delete value' }).click();
    await expect(section.getByRole('button', { name: 'Edit Temporary Food Type' })).toHaveCount(0);
    await expect(section.getByRole('status')).toHaveText('Food Type deleted.');

    await category.selectOption('unmeasured_phrase');
    const addPhrase = section.getByRole('textbox', { name: 'Add Unmeasured Phrase' });
    await addPhrase.fill('Unused measurement phrase');
    await addPhrase.press('Enter');
    await section.getByRole('button', { name: 'Delete Unused measurement phrase' }).click();
    const unusedMeasurementPane = page.getByRole('region', {
      name: 'Delete Unmeasured Phrase value',
    });
    await expect(unusedMeasurementPane.getByText('Used by 0 recipes.')).toBeVisible();
    await expect(
      unusedMeasurementPane.getByText(
        'This value is not used by any recipes and can be deleted without a replacement.',
      ),
    ).toBeVisible();
    await expect(unusedMeasurementPane.getByRole('button', { name: 'Delete value' })).toBeEnabled();
    await expect(unusedMeasurementPane.getByRole('combobox', { name: 'Replace with' })).toHaveCount(
      0,
    );
    await unusedMeasurementPane.getByRole('button', { name: 'Delete value' }).click();
    await expect(
      section.getByRole('button', { name: 'Edit Unused measurement phrase' }),
    ).toHaveCount(0);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Verdict and Enthusiasm colors are account-scoped and survive picklist changes @e2e @a11y', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(60_000);
  const owner = await createTestUser(request);
  const other = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const headersFor = (accessToken: string) => ({
    apikey: config.anonKey,
    Authorization: `Bearer ${accessToken}`,
  });
  const readColors = async (accessToken: string) => {
    const url = new URL(`${config.apiUrl}/rest/v1/recipe_picklist_values`);
    url.searchParams.set('select', 'id,category,display_value,opinion_color_key');
    url.searchParams.set('category', 'in.(verdict,enthusiasm)');
    const response = await request.get(url.toString(), { headers: headersFor(accessToken) });
    expect(response.ok(), await response.text()).toBeTruthy();
    return (await response.json()) as {
      id: string;
      category: 'verdict' | 'enthusiasm';
      display_value: string;
      opinion_color_key: string | null;
    }[];
  };
  const presets = {
    verdict: {
      Favorite: 'rose',
      Delicious: 'burnt_orange',
      Staple: 'leaf_green',
      'Once-a-year-rich': 'burnt_orange',
      Practice: 'blue',
      'Try again': 'sea_green',
      Occasionally: 'indigo',
      'Specific occasion': 'violet',
      'So-so': 'slate',
      No: 'blue',
      'Hell no': 'deep_red',
      MISTAKE: 'charcoal',
    },
    enthusiasm: {
      Absolutely: 'amber',
      'Sounds good!': 'leaf_green',
      Try: 'burnt_orange',
      'Specific occasion': 'violet',
      Maybe: 'teal',
      Eh: 'slate',
    },
  } as const;
  const verifyPresets = (rows: Awaited<ReturnType<typeof readColors>>) => {
    for (const category of ['verdict', 'enthusiasm'] as const) {
      const actual = Object.fromEntries(
        rows
          .filter((row) => row.category === category)
          .map(({ display_value, opinion_color_key }) => [display_value, opinion_color_key]),
      );
      expect(actual).toEqual(presets[category]);
    }
  };

  try {
    verifyPresets(await readColors(owner.accessToken));
    verifyPresets(await readColors(other.accessToken));

    await signIn(page, owner.email, owner.password);
    await page.goto('/settings');
    await page.getByRole('tab', { name: 'Recipe data' }).click();
    const section = page.getByRole('region', { name: 'Picklists' });
    await section.getByRole('button', { name: 'Picklists' }).click();
    const category = section.getByRole('combobox', { name: 'Picklist category' });

    await category.selectOption('food_type');
    await expect(
      section.getByRole('list', { name: 'Food Type' }).getByRole('button', { name: /^Color for / }),
    ).toHaveCount(0);
    await category.selectOption('enthusiasm');
    const enthusiasmValues = section.getByRole('list', { name: 'Enthusiasm' });
    await expect(
      enthusiasmValues.getByRole('button', { name: 'Color for Maybe: Teal' }),
    ).toBeVisible();
    const lastEnthusiasmColor = enthusiasmValues
      .getByRole('button', { name: /^Color for / })
      .last();
    await lastEnthusiasmColor.click();
    const lastEnthusiasmPalette = section.locator('fieldset[aria-label$="color choices"]');
    await expect(lastEnthusiasmPalette).toBeVisible();
    const desktopPaletteBounds = await lastEnthusiasmPalette.evaluate((palette) => {
      const bounds = palette.getBoundingClientRect();
      return {
        left: bounds.left,
        top: bounds.top,
        right: bounds.right,
        bottom: bounds.bottom,
        width: window.innerWidth,
        height: window.innerHeight,
      };
    });
    expect(desktopPaletteBounds.left).toBeGreaterThanOrEqual(8);
    expect(desktopPaletteBounds.top).toBeGreaterThanOrEqual(8);
    expect(desktopPaletteBounds.right).toBeLessThanOrEqual(desktopPaletteBounds.width - 8);
    expect(desktopPaletteBounds.bottom).toBeLessThanOrEqual(desktopPaletteBounds.height - 8);
    await page.keyboard.press('Escape');
    await expect(lastEnthusiasmColor).toBeFocused();
    await category.selectOption('verdict');
    const verdictValues = section.getByRole('list', { name: 'Verdict' });
    const favoriteTrigger = verdictValues.getByRole('button', {
      name: 'Color for Favorite: Rose',
    });

    await favoriteTrigger.focus();
    await page.keyboard.press('Enter');
    const favoritePalette = section.getByRole('group', { name: 'Favorite color choices' });
    await expect(favoritePalette).toBeVisible();
    const colorGrid = favoritePalette.locator('[data-opinion-color-grid]');
    await expect
      .poll(() =>
        colorGrid.evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length),
      )
      .toBe(4);
    await expect(favoritePalette.getByRole('button')).toHaveCount(16);
    await expect(favoriteTrigger).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(
      favoritePalette.getByRole('button', { name: 'Set Favorite color to Rose' }),
    ).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(
      favoritePalette.getByRole('button', { name: 'Set Favorite color to Red' }),
    ).toBeFocused();
    const paletteAccessibility = await new AxeBuilder({ page }).analyze();
    expect(paletteAccessibility.violations).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath('opinion-color-palette-desktop.png') });
    await page.keyboard.press('Enter');
    const favoriteRed = verdictValues.getByRole('button', {
      name: 'Color for Favorite: Red',
    });
    await expect(favoriteRed).toBeFocused();
    await expect(section.getByRole('status')).toHaveText('Verdict color updated.');

    const addValue = section.getByRole('textbox', { name: 'Add Verdict' });
    await addValue.fill('Color source');
    await addValue.press('Enter');
    await expect(verdictValues.getByRole('button', { name: 'Edit Color source' })).toBeVisible();
    await addValue.fill('Color target');
    await addValue.press('Enter');
    const sourceNone = verdictValues.getByRole('button', { name: 'Color for Color source: None' });
    const targetNone = verdictValues.getByRole('button', { name: 'Color for Color target: None' });
    await expect(sourceNone).toBeVisible();
    await expect(targetNone).toBeVisible();

    const setColor = async (name: string, current: string, color: string) => {
      const trigger = verdictValues.getByRole('button', {
        name: `Color for ${name}: ${current}`,
      });
      await trigger.click();
      const palette = section.getByRole('group', { name: `${name} color choices` });
      await palette.getByRole('button', { name: `Set ${name} color to ${color}` }).click();
      const updatedTrigger = verdictValues.getByRole('button', {
        name: `Color for ${name}: ${color}`,
      });
      await expect(updatedTrigger).toBeFocused();
      await expect(section.getByRole('status')).toHaveText('Verdict color updated.');
    };
    await setColor('Color source', 'None', 'Red');
    await setColor('Color target', 'None', 'Teal');

    await verdictValues.getByRole('button', { name: 'Edit Color target' }).click();
    const renameTarget = section.getByRole('textbox', { name: 'Rename Color target' });
    await renameTarget.fill('Color target renamed');
    await renameTarget.press('Enter');
    const targetTeal = verdictValues.getByRole('button', {
      name: 'Color for Color target renamed: Teal',
    });
    await expect(targetTeal).toBeVisible();
    await expect(section.getByRole('status')).toHaveText('Verdict renamed.');
    const reorderTarget = verdictValues.getByRole('button', {
      name: 'Reorder Color target renamed',
    });
    await expect(reorderTarget).toHaveAttribute('aria-disabled', 'false');
    await reorderTarget.press('Control+ArrowUp');
    await expect(section.getByRole('status')).toHaveText('Color target renamed moved up.');
    await expect(targetTeal).toBeVisible();

    const targetId = await verdictValues
      .getByRole('button', { name: 'Edit Color target renamed' })
      .evaluate(
        (button) => button.closest<HTMLElement>('[data-picklist-row]')?.dataset.picklistRow,
      );
    expect(targetId).toBeTruthy();
    const mergePane = page.getByRole('region', { name: 'Merge Verdict values' });
    const mergeSourceButton = verdictValues.getByRole('button', { name: 'Merge Color source' });
    await expect(mergeSourceButton).toBeEnabled();
    await mergeSourceButton.click();
    await expect(mergePane).toBeVisible();
    const counterpart = mergePane.getByRole('combobox', { name: 'Merge Color source with' });
    await expect(counterpart).toBeVisible();
    await counterpart.click();
    await page.getByRole('option', { name: 'Color target renamed', exact: true }).click();
    const keepChoices = mergePane.getByRole('group', { name: 'Keep as' });
    await keepChoices.getByRole('button', { name: 'Color target renamed' }).click();
    await mergePane.getByRole('button', { name: 'Merge', exact: true }).click();
    await expect(section.getByRole('status')).toHaveText('Verdict values merged.');
    await expect(targetTeal).toBeVisible();
    await expect(verdictValues.getByRole('button', { name: 'Edit Color source' })).toHaveCount(0);

    const historyUrl = new URL(`${config.apiUrl}/rest/v1/recipe_picklist_history`);
    historyUrl.searchParams.set(
      'select',
      'event_type,subject_value_id,before_data,after_data,created_at',
    );
    historyUrl.searchParams.set('category', 'eq.verdict');
    historyUrl.searchParams.set('event_type', 'eq.picklist.color_changed');
    historyUrl.searchParams.set('subject_value_id', `eq.${targetId}`);
    historyUrl.searchParams.set('order', 'created_at.desc');
    const historyResponse = await request.get(historyUrl.toString(), {
      headers: headersFor(owner.accessToken),
    });
    expect(historyResponse.ok(), await historyResponse.text()).toBeTruthy();
    const history = (await historyResponse.json()) as {
      before_data: { id: string; opinion_color_key: string | null }[];
      after_data: { id: string; opinion_color_key: string | null }[];
    }[];
    expect(history[0]?.before_data.find(({ id }) => id === targetId)?.opinion_color_key).toBeNull();
    expect(history[0]?.after_data.find(({ id }) => id === targetId)?.opinion_color_key).toBe(
      'teal',
    );

    const ownerColors = await readColors(owner.accessToken);
    const otherColors = await readColors(other.accessToken);
    expect(
      ownerColors.find(
        ({ category, display_value }) => category === 'verdict' && display_value === 'Favorite',
      )?.opinion_color_key,
    ).toBe('red');
    expect(
      otherColors.find(
        ({ category, display_value }) => category === 'verdict' && display_value === 'Favorite',
      )?.opinion_color_key,
    ).toBe('rose');

    const foodTypeResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_values?select=id&category=eq.food_type&limit=1`,
      { headers: headersFor(owner.accessToken) },
    );
    expect(foodTypeResponse.ok(), await foodTypeResponse.text()).toBeTruthy();
    const [{ id: foodTypeId }] = (await foodTypeResponse.json()) as { id: string }[];
    const revisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_revisions?select=revision&category=eq.food_type`,
      { headers: headersFor(owner.accessToken) },
    );
    expect(revisionResponse.ok(), await revisionResponse.text()).toBeTruthy();
    const [{ revision: foodTypeRevision }] = (await revisionResponse.json()) as {
      revision: number;
    }[];
    const invalidColorUpdate = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_recipe_picklist`,
      {
        headers: headersFor(owner.accessToken),
        data: {
          p_action: 'color',
          p_category: 'food_type',
          p_expected_revision: foodTypeRevision,
          p_value_id: foodTypeId,
          p_value: 'rose',
          p_ordered_ids: [],
          p_source_ids: [],
          p_target_id: null,
          p_replacement_id: null,
          p_clear_optional: false,
        },
      },
    );
    expect(invalidColorUpdate.ok()).toBe(false);

    await page.setViewportSize({ width: 320, height: 844 });
    await favoriteRed.click();
    const mobileFavoritePalette = section.getByRole('group', { name: 'Favorite color choices' });
    const paletteBounds = await mobileFavoritePalette.boundingBox();
    expect(paletteBounds).not.toBeNull();
    if (!paletteBounds) throw new Error('Expected the mobile color palette to have bounds.');
    expect(paletteBounds.x).toBeGreaterThanOrEqual(8);
    expect(paletteBounds.x + paletteBounds.width).toBeLessThanOrEqual(312);
    await page.screenshot({ path: testInfo.outputPath('opinion-color-palette-mobile.png') });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.keyboard.press('Escape');
    await expect(favoriteRed).toBeFocused();

    await category.selectOption('enthusiasm');
    const lastMobileEnthusiasmColor = enthusiasmValues
      .getByRole('button', { name: /^Color for / })
      .last();
    await lastMobileEnthusiasmColor.click();
    const lastMobilePalette = section.locator('fieldset[aria-label$="color choices"]');
    await expect(lastMobilePalette).toBeVisible();
    const mobilePaletteBounds = await lastMobilePalette.evaluate((palette) => {
      const bounds = palette.getBoundingClientRect();
      return {
        left: bounds.left,
        top: bounds.top,
        right: bounds.right,
        bottom: bounds.bottom,
        width: window.innerWidth,
        height: window.innerHeight,
      };
    });
    expect(mobilePaletteBounds.left).toBeGreaterThanOrEqual(8);
    expect(mobilePaletteBounds.top).toBeGreaterThanOrEqual(8);
    expect(mobilePaletteBounds.right).toBeLessThanOrEqual(mobilePaletteBounds.width - 8);
    expect(mobilePaletteBounds.bottom).toBeLessThanOrEqual(mobilePaletteBounds.height - 8);
    await page.keyboard.press('Escape');
    await expect(lastMobileEnthusiasmColor).toBeFocused();
  } finally {
    await deleteTestUser(request, owner);
    await deleteTestUser(request, other);
  }
});

test('picklist management is owner-scoped and keeps protected occasion semantics after rename @e2e', async ({
  page,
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
  const catalogUrl = `${config.apiUrl}/rest/v1/recipe_picklist_values?select=id,category,value,display_value,is_protected`;
  const revisionsUrl = `${config.apiUrl}/rest/v1/recipe_picklist_revisions?select=category,revision`;
  const manageUrl = `${config.apiUrl}/rest/v1/rpc/manage_recipe_picklist`;

  try {
    const ownerCatalogResponse = await request.get(catalogUrl, { headers: ownerHeaders });
    expect(ownerCatalogResponse.ok()).toBeTruthy();
    const ownerCatalog = (await ownerCatalogResponse.json()) as {
      id: string;
      category: string;
      value: string;
      display_value: string;
      is_protected: boolean;
    }[];
    const revisionsResponse = await request.get(revisionsUrl, { headers: ownerHeaders });
    expect(revisionsResponse.ok()).toBeTruthy();
    const ownerRevisions = (await revisionsResponse.json()) as {
      category: string;
      revision: number;
    }[];
    const occasion = ownerCatalog.find(
      (item) =>
        item.category === 'enthusiasm' && item.is_protected && item.value === 'Specific occasion',
    );
    expect(occasion?.is_protected).toBe(true);
    expect(ownerCatalog.some((item) => item.category === 'food_type')).toBe(true);
    expect(ownerRevisions.find((item) => item.category === 'food_type')).toBeDefined();
    const foodTypeRevision = ownerRevisions.find((item) => item.category === 'food_type')?.revision;
    const mealTypeRevision = ownerRevisions.find((item) => item.category === 'meal_type')?.revision;
    const enthusiasmRevision = ownerRevisions.find(
      (item) => item.category === 'enthusiasm',
    )?.revision;
    const unmeasuredRevision = ownerRevisions.find(
      (item) => item.category === 'unmeasured_phrase',
    )?.revision;
    const requiredPhrases = ownerCatalog.filter(
      (item) => item.category === 'unmeasured_phrase' && !item.is_protected,
    );
    const optionalFoodType = ownerCatalog.find(
      (item) => item.category === 'food_type' && !item.is_protected,
    );
    const mealTypeValues = ownerCatalog.filter(
      (item) => item.category === 'meal_type' && !item.is_protected,
    );
    expect(requiredPhrases.length).toBeGreaterThan(1);
    expect(optionalFoodType).toBeDefined();
    expect(mealTypeValues.length).toBeGreaterThan(1);

    const directWrite = await request.post(`${config.apiUrl}/rest/v1/recipe_picklist_values`, {
      headers: { ...ownerHeaders, Prefer: 'return=representation' },
      data: { account_id: owner.id, category: 'food_type', value: 'Direct write' },
    });
    expect(directWrite.ok()).toBe(false);

    const addValue = await request.post(manageUrl, {
      headers: ownerHeaders,
      data: {
        p_action: 'add',
        p_category: 'food_type',
        p_expected_revision: foodTypeRevision,
        p_value_id: null,
        p_value: 'Noodle Bowl',
        p_ordered_ids: [],
        p_source_ids: [],
        p_target_id: null,
        p_replacement_id: null,
        p_clear_optional: false,
      },
    });
    expect(addValue.ok(), await addValue.text()).toBeTruthy();
    const foodTypeRevisionAfterAdd = (await addValue.json()) as number;

    const duplicateValue = await request.post(manageUrl, {
      headers: ownerHeaders,
      data: {
        p_action: 'add',
        p_category: 'food_type',
        p_expected_revision: foodTypeRevisionAfterAdd,
        p_value: '  noodle bowl  ',
        p_ordered_ids: [],
        p_source_ids: [],
        p_target_id: null,
        p_replacement_id: null,
        p_clear_optional: false,
      },
    });
    expect(duplicateValue.ok()).toBe(false);

    const staleWrite = await request.post(manageUrl, {
      headers: ownerHeaders,
      data: {
        p_action: 'add',
        p_category: 'food_type',
        p_expected_revision: foodTypeRevision,
        p_value: 'Stale write must not persist',
        p_ordered_ids: [],
        p_source_ids: [],
        p_target_id: null,
        p_replacement_id: null,
        p_clear_optional: false,
      },
    });
    expect(staleWrite.ok()).toBe(false);

    const otherCatalogResponse = await request.get(catalogUrl, { headers: otherHeaders });
    expect(otherCatalogResponse.ok()).toBeTruthy();
    const otherCatalog = (await otherCatalogResponse.json()) as { value: string }[];
    expect(otherCatalog.some((item) => item.value === 'Noodle Bowl')).toBe(false);

    const currentCatalogResponse = await request.get(catalogUrl, { headers: ownerHeaders });
    const currentCatalog = (await currentCatalogResponse.json()) as typeof ownerCatalog;
    const currentOccasion = currentCatalog.find((item) => item.id === occasion?.id);
    expect(currentOccasion).toBeDefined();

    const renameOccasion = await request.post(manageUrl, {
      headers: ownerHeaders,
      data: {
        p_action: 'rename',
        p_category: 'enthusiasm',
        p_expected_revision: enthusiasmRevision,
        p_value_id: currentOccasion?.id,
        p_value: 'For a special gathering',
        p_ordered_ids: [],
        p_source_ids: [],
        p_target_id: null,
        p_replacement_id: null,
        p_clear_optional: false,
      },
    });
    expect(renameOccasion.ok(), await renameOccasion.text()).toBeTruthy();

    const renamedCatalogResponse = await request.get(catalogUrl, { headers: ownerHeaders });
    const renamedCatalog = (await renamedCatalogResponse.json()) as typeof ownerCatalog;
    const renamedOccasion = renamedCatalog.find((item) => item.id === occasion?.id);
    expect(renamedOccasion?.display_value).toBe('For a special gathering');
    expect(renamedOccasion?.value).toBe('Specific occasion');

    await signIn(page, owner.email, owner.password);
    await page.goto('/recipes/new');
    await page.getByRole('combobox', { name: 'Enthusiasm', exact: true }).click();
    await page.getByRole('option', { name: 'For a special gathering', exact: true }).click();
    await expect(page.locator('input[name="enthusiasm_id"]')).toHaveValue(occasion?.id ?? '');
    await expect(page.getByLabel('Occasion Details')).toBeVisible();

    const occasionRecipe = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
      headers: ownerHeaders,
      data: {
        p_recipe_id: null,
        p_expected_version: null,
        p_name: 'Special gathering recipe',
        p_food_type_id: optionalFoodType?.id,
        p_state: 'want_to_try',
        p_verdict_id: null,
        p_enthusiasm_id: occasion?.id,
        p_occasion_details: 'Shared at a family celebration',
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
        p_ingredient_rows: [],
        p_meal_type_ids: [mealTypeValues[0].id],
        p_cuisine_ids: [],
        p_equipment_ids: [],
      },
    });
    expect(occasionRecipe.ok(), await occasionRecipe.text()).toBeTruthy();
    const [savedOccasionRecipe] = (await occasionRecipe.json()) as { id: string }[];
    const savedOccasionResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=food_type_id,enthusiasm_id,occasion_details,version&id=eq.${savedOccasionRecipe.id}`,
      { headers: ownerHeaders },
    );
    expect(await savedOccasionResponse.json()).toEqual([
      {
        food_type_id: optionalFoodType?.id,
        enthusiasm_id: occasion?.id,
        occasion_details: 'Shared at a family celebration',
        version: 1,
      },
    ]);

    await page.goto('/settings');
    await page.getByRole('tab', { name: 'Recipe data' }).click();
    const settingsSection = page.getByRole('region', { name: 'Picklists' });
    await settingsSection.getByRole('button', { name: 'Picklists' }).click();
    await settingsSection
      .getByRole('button', { name: `Delete ${optionalFoodType?.display_value}` })
      .click();
    const deleteFoodPane = page.getByRole('region', { name: 'Delete Food Type value' });
    await expect(deleteFoodPane.getByText('Used by 1 recipe.')).toBeVisible();
    await expect(
      deleteFoodPane.getByText(
        'Choose a replacement to preserve these recipe references, or clear the optional references.',
      ),
    ).toBeVisible();
    const replacementPicker = deleteFoodPane.getByRole('combobox', { name: 'Replace with' });
    await expect(replacementPicker).toBeVisible();
    await replacementPicker.click();
    await expect(page.getByRole('listbox').getByRole('option').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('heading', { name: 'Settings' }).click();
    await expect(deleteFoodPane).toHaveCount(0);
    await settingsSection
      .getByRole('button', { name: `Delete ${optionalFoodType?.display_value}` })
      .click();
    await deleteFoodPane
      .getByRole('checkbox', { name: 'Clear optional recipe references' })
      .check();
    await deleteFoodPane.getByRole('button', { name: 'Delete value' }).click();
    await expect(settingsSection.getByRole('status')).toHaveText('Food Type deleted.');

    const clearedRecipeResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=food_type_id,version&id=eq.${savedOccasionRecipe.id}`,
      { headers: ownerHeaders },
    );
    expect(await clearedRecipeResponse.json()).toEqual([{ food_type_id: null, version: 2 }]);

    const mergeMealType = await request.post(manageUrl, {
      headers: ownerHeaders,
      data: {
        p_action: 'merge',
        p_category: 'meal_type',
        p_expected_revision: mealTypeRevision,
        p_value_id: null,
        p_value: null,
        p_ordered_ids: [],
        p_source_ids: [mealTypeValues[0].id],
        p_target_id: mealTypeValues[1].id,
        p_replacement_id: null,
        p_clear_optional: false,
      },
    });
    expect(mergeMealType.ok(), await mergeMealType.text()).toBeTruthy();

    const updatedRecipeResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=food_type_id,version&id=eq.${savedOccasionRecipe.id}`,
      { headers: ownerHeaders },
    );
    expect(await updatedRecipeResponse.json()).toEqual([{ food_type_id: null, version: 3 }]);
    const updatedAssignmentsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_assignments?select=picklist_value_id&recipe_id=eq.${savedOccasionRecipe.id}`,
      { headers: ownerHeaders },
    );
    expect(await updatedAssignmentsResponse.json()).toEqual([
      { picklist_value_id: mealTypeValues[1].id },
    ]);

    const protectedDelete = await request.post(manageUrl, {
      headers: ownerHeaders,
      data: {
        p_action: 'delete',
        p_category: 'enthusiasm',
        p_expected_revision: await renameOccasion.json(),
        p_value_id: occasion?.id,
        p_value: null,
        p_ordered_ids: [],
        p_source_ids: [],
        p_target_id: null,
        p_replacement_id: null,
        p_clear_optional: false,
      },
    });
    expect(protectedDelete.ok()).toBe(false);

    const requiredPhrase = requiredPhrases[0];
    const replacementPhrase = requiredPhrases[1];
    const measurementRecipeIds: string[] = [];
    for (const name of ['First measurement fixture', 'Second measurement fixture']) {
      const createMeasurementRecipe = await request.post(
        `${config.apiUrl}/rest/v1/rpc/save_recipe`,
        {
          headers: ownerHeaders,
          data: {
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
            p_ingredient_rows: [
              {
                ingredient_id: null,
                ingredient_name: `${name} ingredient`,
                is_main: true,
                detail: '',
                preparation: '',
                measurements: [
                  {
                    measurement_type: 'unmeasured',
                    amount_min: null,
                    amount_max: null,
                    unit_code: null,
                    picklist_value_id: requiredPhrase.id,
                  },
                ],
              },
            ],
          },
        },
      );
      expect(createMeasurementRecipe.ok(), await createMeasurementRecipe.text()).toBeTruthy();
      const [recipe] = (await createMeasurementRecipe.json()) as { id: string }[];
      measurementRecipeIds.push(recipe.id);
    }

    const clearRequiredPhrase = await request.post(manageUrl, {
      headers: ownerHeaders,
      data: {
        p_action: 'delete',
        p_category: 'unmeasured_phrase',
        p_expected_revision: unmeasuredRevision,
        p_value_id: requiredPhrase.id,
        p_value: null,
        p_ordered_ids: [],
        p_source_ids: [],
        p_target_id: null,
        p_replacement_id: null,
        p_clear_optional: true,
      },
    });
    expect(clearRequiredPhrase.ok()).toBe(false);

    const replaceRequiredPhrase = await request.post(manageUrl, {
      headers: ownerHeaders,
      data: {
        p_action: 'delete',
        p_category: 'unmeasured_phrase',
        p_expected_revision: unmeasuredRevision,
        p_value_id: requiredPhrase.id,
        p_value: null,
        p_ordered_ids: [],
        p_source_ids: [],
        p_target_id: null,
        p_replacement_id: replacementPhrase.id,
        p_clear_optional: false,
      },
    });
    expect(replaceRequiredPhrase.ok(), await replaceRequiredPhrase.text()).toBeTruthy();

    const recipeIngredientsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredients?select=id,recipe_id&recipe_id=in.(${measurementRecipeIds.join(',')})&order=recipe_id.asc`,
      { headers: ownerHeaders },
    );
    const recipeIngredients = (await recipeIngredientsResponse.json()) as {
      id: string;
      recipe_id: string;
    }[];
    const rewrittenMeasurementsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredient_measurements?select=recipe_ingredient_id,picklist_value_id&recipe_ingredient_id=in.(${recipeIngredients.map((row) => row.id).join(',')})`,
      { headers: ownerHeaders },
    );
    const rewrittenMeasurements = await rewrittenMeasurementsResponse.json();
    expect(rewrittenMeasurements).toHaveLength(2);
    expect(rewrittenMeasurements).toEqual(
      expect.arrayContaining(
        recipeIngredients.map((row) => ({
          recipe_ingredient_id: row.id,
          picklist_value_id: replacementPhrase.id,
        })),
      ),
    );

    const rewrittenRecipesResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=id,version&id=in.(${measurementRecipeIds.join(',')})&order=id.asc`,
      { headers: ownerHeaders },
    );
    expect(await rewrittenRecipesResponse.json()).toEqual(
      [...measurementRecipeIds].sort().map((id) => ({ id, version: 2 })),
    );
    const rewriteHistoryResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=record_id,event_type,before_data,after_data&record_id=in.(${measurementRecipeIds.join(',')})&event_type=eq.recipe.updated`,
      { headers: ownerHeaders },
    );
    const rewriteHistory = (await rewriteHistoryResponse.json()) as {
      record_id: string;
      before_data: { ingredients: { measurements: { picklist_value: string }[] }[] };
      after_data: { ingredients: { measurements: { picklist_value: string }[] }[] };
    }[];
    expect(rewriteHistory).toHaveLength(2);
    for (const history of rewriteHistory) {
      expect(history.before_data.ingredients[0].measurements[0].picklist_value).toBe(
        requiredPhrase.value,
      );
      expect(history.after_data.ingredients[0].measurements[0].picklist_value).toBe(
        replacementPhrase.value,
      );
    }
  } finally {
    await deleteTestUser(request, other);
    await deleteTestUser(request, owner);
  }
});
