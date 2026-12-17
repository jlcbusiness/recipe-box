import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { defaultRecipeColumnOrder, explorerColumnDefinitions } from '../../src/lib/explorer-state';
import type { TagSetType } from '../../src/lib/recipes/tag-types';
import { captureScreenshot } from '../support/capture-screenshot';
import { createTestUser, deleteTestUser, getLocalSupabaseConfig } from '../support/local-supabase';

async function selectFilterOption(page: Page, row: Locator, label: string, option: string) {
  await row.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

async function selectFilterValue(page: Page, row: Locator, value: string) {
  await row.getByRole('button', { name: /^Value:/ }).click();
  await page
    .getByRole('group', { name: 'Value options' })
    .getByRole('button', { name: value, exact: true })
    .click();
  await page.keyboard.press('Escape');
}

async function createContractRecipe(
  request: import('@playwright/test').APIRequestContext,
  apiUrl: string,
  anonKey: string,
  accessToken: string,
  recipe: {
    name: string;
    state: 'want_to_try' | 'when_needed' | 'tried' | 'will_not_try';
    totalTime: number | null;
    notes: string;
    ingredients?: string[];
    mainIngredients?: string[];
    publicationId?: string;
    verdictId?: string;
    enthusiasmId?: string;
    reason?: string;
    score?: number;
    tagIds?: string[];
  },
): Promise<string> {
  const headers = { apikey: anonKey, Authorization: `Bearer ${accessToken}` };
  const ingredientSetId = randomUUID();
  const timeEntries: { time_type_id: string; minutes: number; position: number }[] = [];
  if (recipe.totalTime !== null) {
    const timeTypeResponse = await request.get(
      `${apiUrl}/rest/v1/recipe_picklist_values?select=id&category=eq.time_type&value=eq.Cook`,
      { headers },
    );
    const timeTypeBody = await timeTypeResponse.text();
    expect(timeTypeResponse.ok(), timeTypeBody).toBeTruthy();
    const [cookTimeType] = JSON.parse(timeTypeBody) as { id: string }[];
    expect(cookTimeType).toBeDefined();
    timeEntries.push({
      time_type_id: cookTimeType.id,
      minutes: recipe.totalTime,
      position: 0,
    });
  }

  const response = await request.post(`${apiUrl}/rest/v1/rpc/save_recipe_with_time_entries`, {
    headers,
    data: {
      p_recipe_id: null,
      p_expected_version: null,
      p_name: recipe.name,
      p_food_type_id: null,
      p_state: recipe.state,
      p_verdict_id: recipe.verdictId ?? null,
      p_enthusiasm_id: recipe.enthusiasmId ?? null,
      p_occasion_details: null,
      p_reason: recipe.reason ?? null,
      p_serves: null,
      p_notes_markdown: recipe.notes,
      p_meal_type_ids: [],
      p_cuisine_ids: [],
      p_equipment_ids: [],
      p_ingredient_rows: (recipe.ingredients ?? []).map((ingredientName) => ({
        recipe_ingredient_id: randomUUID(),
        ingredient_set_id: ingredientSetId,
        ingredient_id: null,
        ingredient_name: ingredientName,
        is_main: recipe.mainIngredients?.includes(ingredientName) ?? false,
        detail: '',
        preparation: '',
        measurements: [],
      })),
      p_instruction_steps: [],
      p_publication_id: recipe.publicationId ?? null,
      p_publication_page: null,
      p_recipe_url: null,
      p_recipe_relationships: { site_listing: null, pairings: [], references: [] },
      p_tag_ids: recipe.tagIds ?? [],
      p_ingredient_sets: [{ id: ingredientSetId, label: 'Main', position: 0 }],
      p_score: recipe.score ?? null,
      p_makes_quantity: null,
      p_makes_thing: null,
      p_nutrition_overrides: {},
      p_time_entries: timeEntries,
    },
  });
  const responseBody = await response.text();
  expect(response.ok(), responseBody).toBeTruthy();
  const [createdRecipe] = JSON.parse(responseBody) as { id: string; version: number }[];
  return createdRecipe.id;
}

async function saveExplorerState(
  request: import('@playwright/test').APIRequestContext,
  config: Awaited<ReturnType<typeof getLocalSupabaseConfig>>,
  user: Awaited<ReturnType<typeof createTestUser>>,
  context: string,
  visibleColumns: string[],
  columnWidths: Record<string, number> = {},
) {
  const response = await request.post(`${config.apiUrl}/rest/v1/rpc/update_explorer_state`, {
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${user.accessToken}`,
    },
    data: {
      p_context_key: context,
      p_state: {
        schema_version: 2,
        display_preferences: { visible_columns: visibleColumns, column_widths: columnWidths },
        column_filters: {},
        filters: [],
        sort: 'name',
        direction: 'asc',
        view: 'details',
      },
    },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
}

async function expectRecipeColumnHeaderSpacing(table: Locator) {
  const headers = table.locator('thead th:visible');
  const geometry = await headers.evaluateAll((elements) => {
    const bounds = (element: Element) => {
      const { left, right } = element.getBoundingClientRect();
      return { left, right };
    };

    return elements.map((header, index) => {
      const heading = header.querySelector('.recipe-list-column-heading');
      const sort = header.querySelector('.recipe-list-sort-header');
      const filter = header.querySelector('.recipe-column-filter-trigger-compact');
      if (!heading || !sort || filter) {
        throw new Error('Expected a sortable Details header without a filter icon.');
      }
      const label = sort.querySelector('.recipe-list-sort-header-label') ?? sort;
      const sortIndicator = sort.querySelector(':scope > svg');

      const cellBounds = bounds(header);
      const headingBounds = bounds(heading);
      const labelBounds = bounds(label);
      const sortIndicatorBounds = bounds(sortIndicator ?? label);
      const previousBounds = index > 0 ? bounds(elements[index - 1]) : null;

      return {
        column: header.getAttribute('data-explorer-column'),
        cellWidth: cellBounds.right - cellBounds.left,
        labelClientWidth: label.clientWidth,
        labelScrollWidth: label.scrollWidth,
        sortWidth: sort.getBoundingClientRect().width,
        leftInset: headingBounds.left - cellBounds.left,
        labelOverflows: label.scrollWidth > label.clientWidth,
        hasSortIndicator: Boolean(sortIndicator),
        indicatorGap: sortIndicator ? sortIndicatorBounds.left - labelBounds.right : 0,
        indicatorRightInset: cellBounds.right - sortIndicatorBounds.right,
        columnGap: previousBounds ? cellBounds.left - previousBounds.right : 0,
      };
    });
  });

  for (const header of geometry) {
    expect(header.leftInset, `${header.column} left inset`).toBeGreaterThanOrEqual(-0.5);
    expect(header.leftInset, `${header.column} left inset`).toBeLessThanOrEqual(4);
    expect(
      header.labelOverflows,
      `${header.column} label should fit (${header.labelScrollWidth}px content in ${header.labelClientWidth}px; ${header.cellWidth}px track, ${header.sortWidth}px sort link)`,
    ).toBe(false);
    if (header.hasSortIndicator) {
      expect(header.indicatorGap, `${header.column} sort-indicator gap`).toBeGreaterThanOrEqual(
        -0.5,
      );
      expect(header.indicatorGap, `${header.column} sort-indicator gap`).toBeLessThanOrEqual(6);
      expect(
        header.indicatorRightInset,
        `${header.column} sort indicator clears the resize target`,
      ).toBeGreaterThanOrEqual(8.5);
    }
    expect(header.columnGap, `${header.column} preceding column gap`).toBeLessThanOrEqual(4);
  }
}

async function createSearchTestPublication(
  request: import('@playwright/test').APIRequestContext,
  config: Awaited<ReturnType<typeof getLocalSupabaseConfig>>,
  user: Awaited<ReturnType<typeof createTestUser>>,
  name: string,
) {
  const response = await request.post(`${config.apiUrl}/rest/v1/rpc/create_publication`, {
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${user.accessToken}`,
    },
    data: {
      p_name: name,
      p_publication_type: 'book',
      p_author: null,
      p_edition: null,
      p_isbn: null,
      p_retailer_url: null,
      p_issue: null,
      p_site_url: null,
    },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  return (await response.json()) as string;
}

async function createSearchTestTag(
  request: import('@playwright/test').APIRequestContext,
  config: Awaited<ReturnType<typeof getLocalSupabaseConfig>>,
  user: Awaited<ReturnType<typeof createTestUser>>,
  name: string,
  tagType?: TagSetType,
) {
  const headers = {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };
  const revisionResponse = await request.get(
    `${config.apiUrl}/rest/v1/tag_catalog_revisions?select=revision`,
    { headers },
  );
  expect(revisionResponse.ok(), await revisionResponse.text()).toBeTruthy();
  const [{ revision }] = (await revisionResponse.json()) as { revision: number }[];
  if (tagType) {
    const addToSetResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_tag_set_value`,
      {
        headers,
        data: {
          p_action: 'add',
          p_expected_revision: revision,
          p_tag_type: tagType,
          p_tag_id: null,
          p_name: name,
          p_ordered_ids: null,
          p_expected_recipe_count: null,
          p_expected_publication_count: null,
        },
      },
    );
    expect(addToSetResponse.ok(), await addToSetResponse.text()).toBeTruthy();
    return ((await addToSetResponse.json()) as { tag_id: string }).tag_id;
  }
  const addResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/manage_tag_catalog`, {
    headers,
    data: {
      p_action: 'add',
      p_expected_revision: revision,
      p_tag_id: null,
      p_name: name,
      p_replacement_id: null,
    },
  });
  expect(addResponse.ok(), await addResponse.text()).toBeTruthy();
  const catalogResponse = await request.get(
    `${config.apiUrl}/rest/v1/tags?select=id,name&name=eq.${encodeURIComponent(name)}`,
    { headers },
  );
  expect(catalogResponse.ok(), await catalogResponse.text()).toBeTruthy();
  const [tag] = (await catalogResponse.json()) as { id: string; name: string }[];
  expect(tag?.name).toBe(name);
  return tag.id;
}

async function setContractRecipePrivacy(
  request: import('@playwright/test').APIRequestContext,
  apiUrl: string,
  anonKey: string,
  accessToken: string,
  recipeId: string,
  isPrivate: boolean,
  publicUsername?: string,
) {
  const headers = { apikey: anonKey, Authorization: `Bearer ${accessToken}` };
  const recipeResponse = await request.get(
    `${apiUrl}/rest/v1/recipes?select=version&id=eq.${recipeId}`,
    { headers },
  );
  const recipeResponseBody = await recipeResponse.text();
  expect(recipeResponse.ok(), recipeResponseBody).toBeTruthy();
  const [{ version }] = JSON.parse(recipeResponseBody) as { version: number }[];
  const privacyResponse = await request.post(`${apiUrl}/rest/v1/rpc/set_recipe_privacy`, {
    headers,
    data: {
      p_recipe_id: recipeId,
      p_expected_version: version,
      p_is_private: isPrivate,
      p_public_username: publicUsername ?? null,
    },
  });
  expect(privacyResponse.ok(), await privacyResponse.text()).toBeTruthy();
}

async function setContractRecipeMarker(
  request: import('@playwright/test').APIRequestContext,
  apiUrl: string,
  anonKey: string,
  accessToken: string,
  recipeId: string,
  marker: 'star' | 'heart',
) {
  const headers = { apikey: anonKey, Authorization: `Bearer ${accessToken}` };
  const recipeResponse = await request.get(
    `${apiUrl}/rest/v1/recipes?select=version&id=eq.${recipeId}`,
    { headers },
  );
  const recipeResponseBody = await recipeResponse.text();
  expect(recipeResponse.ok(), recipeResponseBody).toBeTruthy();
  const [{ version }] = JSON.parse(recipeResponseBody) as { version: number }[];
  const markerResponse = await request.post(`${apiUrl}/rest/v1/rpc/set_recipe_marker`, {
    headers,
    data: {
      p_recipe_id: recipeId,
      p_expected_version: version,
      p_marker: marker,
      p_enabled: true,
    },
  });
  expect(markerResponse.ok(), await markerResponse.text()).toBeTruthy();
}

test('Find Recipes Query shows every selected multi-value option @e2e', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const ingredientNames = Array.from(
    { length: 12 },
    (_, index) => `Selected Ingredient ${String(index + 1).padStart(2, '0')}`,
  );

  try {
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: 'Selected ingredients visibility recipe',
      state: 'want_to_try',
      totalTime: null,
      notes: '',
      ingredients: ingredientNames,
    });

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/recipes/find?tab=query');
    const expectQueryActionAlignment = async () => {
      const [addRuleBounds, applyBounds] = await Promise.all([
        page.getByRole('button', { name: 'Add rule' }).boundingBox(),
        page.getByRole('button', { name: 'apply', exact: true }).boundingBox(),
      ]);
      if (!addRuleBounds || !applyBounds) {
        throw new Error('The Query action controls should be measurable.');
      }
      expect(
        Math.abs(
          addRuleBounds.y + addRuleBounds.height / 2 - (applyBounds.y + applyBounds.height / 2),
        ),
      ).toBeLessThanOrEqual(1);
    };
    await expectQueryActionAlignment();
    await page.getByRole('button', { name: 'Add rule' }).click();

    const row = page.locator('.recipe-filter-row').first();
    await expect(row.locator('.recipe-filter-rule-number')).toHaveText('1.');
    await expect(row.locator('.recipe-filter-mobile-toggle')).toBeHidden();
    await expect(row.getByRole('combobox', { name: 'Operator' })).toBeDisabled();
    await expect(row.getByLabel('Value')).toBeDisabled();
    await selectFilterOption(page, row, 'Field', 'Ingredient');
    const value = row.getByRole('button', { name: /^Value:/ });
    await expect(row.getByRole('combobox', { name: 'Operator' })).toBeEnabled();
    await expect(value).toBeEnabled();
    await expect(value).toContainText('Select');
    await row.getByRole('combobox', { name: 'Operator' }).click();
    await expect(page.getByRole('option', { name: 'Is', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await value.click();
    const options = page.getByRole('group', { name: 'Value options' });
    for (const ingredientName of ingredientNames) {
      await options.getByRole('button', { name: ingredientName, exact: true }).click();
    }
    await page.keyboard.press('Escape');

    await expect(value).toContainText(ingredientNames.join(', '));
    await expect(value).toHaveAccessibleName(`Value: ${ingredientNames.join(', ')}`);
    await expect(value.locator('.recipe-picklist-trigger-label [aria-hidden="true"]')).toHaveCount(
      0,
    );

    const expectMobileInlineLayout = async (valueControl: Locator) => {
      const [rowBounds, numberBounds, fieldBounds, operatorBounds, valueBounds, removeBounds] =
        await Promise.all([
          row.boundingBox(),
          row.locator('.recipe-filter-mobile-toggle').boundingBox(),
          row.getByLabel('Field').boundingBox(),
          row.getByLabel('Operator').boundingBox(),
          valueControl.boundingBox(),
          row.getByRole('button', { name: 'Remove filter 1' }).boundingBox(),
        ]);
      if (
        !rowBounds ||
        !numberBounds ||
        !fieldBounds ||
        !operatorBounds ||
        !valueBounds ||
        !removeBounds
      ) {
        throw new Error('The mobile Query controls should be measurable.');
      }
      const controlCenters = [fieldBounds, operatorBounds, valueBounds, removeBounds].map(
        ({ y, height }) => y + height / 2,
      );
      expect(Math.max(...controlCenters) - Math.min(...controlCenters)).toBeLessThanOrEqual(1);
      expect(numberBounds.x).toBeCloseTo(rowBounds.x, 0);
      expect(fieldBounds.x - numberBounds.x - numberBounds.width).toBeCloseTo(96 / 25.4, 0);
      expect(fieldBounds.width).toBeGreaterThan(operatorBounds.width);
      const numberValue = await valueControl.evaluate((control) =>
        control.classList.contains('recipe-filter-number-value-control'),
      );
      if (numberValue) {
        expect(operatorBounds.width).toBeGreaterThan(30);
        expect(operatorBounds.width).toBeLessThan(38);
        expect(valueBounds.width).toBeLessThan(80);
      } else {
        expect(operatorBounds.width).toBeGreaterThan(40);
        expect(operatorBounds.width).toBeLessThan(48);
      }
      expect(operatorBounds.x - fieldBounds.x - fieldBounds.width).toBeCloseTo(96 / 25.4, 0);
      expect(valueBounds.x - operatorBounds.x - operatorBounds.width).toBeCloseTo(96 / 25.4, 0);
      const clearance = removeBounds.x - valueBounds.x - valueBounds.width;
      if (Math.abs(clearance - 96 / 25.4) > 0.5) {
        throw new Error(
          `Expected 1mm clearance between Value and Remove: ${JSON.stringify({
            rowBounds,
            fieldBounds,
            operatorBounds,
            valueBounds,
            removeBounds,
            clearance,
          })}`,
        );
      }
      expect(removeBounds.width).toBe(16);
      expect(removeBounds.x + removeBounds.width).toBeLessThanOrEqual(
        rowBounds.x + rowBounds.width + 1,
      );
    };

    for (const width of [352, 390]) {
      await page.setViewportSize({ width, height: 820 });
      await expectQueryActionAlignment();

      if (width === 352) {
        await value.click();
        await expect(options).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(value).toContainText(ingredientNames[0]);
        const mobileValueBounds = await value.boundingBox();
        if (!mobileValueBounds) {
          throw new Error('The mobile Query value field should be measurable.');
        }
        expect(mobileValueBounds.height).toBeLessThanOrEqual(40);
        await expectMobileInlineLayout(value);
        const expandRule = row.getByRole('button', { name: 'Expand filter 1' });
        await expect(expandRule).toHaveText('1');
        await expect(expandRule.locator('svg')).toHaveAttribute('aria-hidden', 'true');
        await expect(expandRule.locator('svg')).toHaveCSS('transform', 'none');
        await expandRule.click();
        await expect(row).toHaveAttribute('data-mobile-expanded', 'true');
        const collapseRule = row.getByRole('button', { name: 'Collapse filter 1' });
        await expect(collapseRule).toHaveText('1');
        await expect(collapseRule.locator('svg')).toHaveCSS(
          'transform',
          'matrix(0, 1, -1, 0, 0, 0)',
        );
        const [
          expandedValueBounds,
          expandedOperatorBounds,
          expandedRemoveBounds,
          expandedRowMetrics,
        ] = await Promise.all([
          value.boundingBox(),
          row.getByLabel('Operator').boundingBox(),
          row.getByRole('button', { name: 'Remove filter 1' }).boundingBox(),
          row.evaluate((element) => {
            const rowElement = element as HTMLElement;
            return { clientWidth: rowElement.clientWidth, scrollWidth: rowElement.scrollWidth };
          }),
        ]);
        if (!expandedValueBounds || !expandedOperatorBounds || !expandedRemoveBounds) {
          throw new Error('The expanded mobile Query controls should be measurable.');
        }
        await expect(value).toHaveAccessibleName(`Value: ${ingredientNames.join(', ')}`);
        expect(expandedValueBounds.width).toBeGreaterThan(mobileValueBounds.width);
        const expandedOperatorPadding = await row.getByLabel('Operator').evaluate((control) => {
          const style = getComputedStyle(control);
          return [Number.parseFloat(style.paddingLeft), Number.parseFloat(style.paddingRight)];
        });
        for (const padding of expandedOperatorPadding) {
          expect(padding).toBeGreaterThanOrEqual(96 / 25.4);
        }
        const expandedValueMetrics = await value.evaluate((trigger) => {
          const label = trigger.querySelector('.recipe-picklist-trigger-label');
          const summary = label?.querySelector('span:last-child');
          return {
            text: summary?.textContent,
            width: summary?.clientWidth,
            scrollWidth: summary?.scrollWidth,
            whiteSpace: summary ? getComputedStyle(summary).whiteSpace : null,
            height: trigger.getBoundingClientRect().height,
          };
        });
        expect(expandedValueBounds.height, JSON.stringify(expandedValueMetrics)).toBeGreaterThan(
          mobileValueBounds.height,
        );
        expect(expandedValueBounds.y).toBeGreaterThan(
          expandedOperatorBounds.y + expandedOperatorBounds.height,
        );
        expect(
          expandedRemoveBounds.x - expandedValueBounds.x - expandedValueBounds.width,
        ).toBeCloseTo(96 / 25.4, 0);
        expect(
          Math.abs(
            expandedRemoveBounds.y +
              expandedRemoveBounds.height / 2 -
              (expandedValueBounds.y + expandedValueBounds.height / 2),
          ),
        ).toBeLessThanOrEqual(1);
        expect(expandedRowMetrics.scrollWidth).toBeLessThanOrEqual(expandedRowMetrics.clientWidth);
        await collapseRule.click();
        await expect(row).toHaveAttribute('data-mobile-expanded', 'false');
        expect((await value.boundingBox())?.height).toBeLessThanOrEqual(40);
        await expectMobileInlineLayout(value);

        await value.click();
        await expect(options).toBeVisible();
        const [optionsBounds, optionsScrollMetrics] = await Promise.all([
          options.boundingBox(),
          options.evaluate((element) => {
            const menu = element as HTMLElement;
            return { clientHeight: menu.clientHeight, scrollHeight: menu.scrollHeight };
          }),
        ]);
        if (!optionsBounds) {
          throw new Error('The mobile Query value menu should be measurable.');
        }
        expect(optionsBounds.width).toBeLessThanOrEqual(320);
        expect(optionsBounds.x + optionsBounds.width).toBeLessThanOrEqual(width + 1);
        expect(optionsBounds.height).toBeLessThanOrEqual(280);
        expect(optionsScrollMetrics.scrollHeight).toBeGreaterThan(
          optionsScrollMetrics.clientHeight,
        );
        await page.mouse.move(
          optionsBounds.x + optionsBounds.width / 2,
          optionsBounds.y + optionsBounds.height / 2,
        );
        await page.mouse.wheel(0, 180);
        await expect
          .poll(() => options.evaluate((element) => (element as HTMLElement).scrollTop))
          .toBeGreaterThan(0);
        await expect(options).toBeVisible();
        await page.keyboard.press('Escape');
      }

      await selectFilterOption(page, row, 'Field', 'Publication Author');
      if (width === 352) {
        const fieldControl = row.getByLabel('Field');
        const collapsedFieldBounds = await fieldControl.boundingBox();
        if (!collapsedFieldBounds)
          throw new Error('The mobile Field control should be measurable.');
        await row.getByRole('button', { name: 'Expand filter 1' }).click();
        const [expandedFieldBounds, expandedOperatorBounds, expandedRowBounds] = await Promise.all([
          fieldControl.boundingBox(),
          row.getByLabel('Operator').boundingBox(),
          row.boundingBox(),
        ]);
        if (!expandedFieldBounds || !expandedOperatorBounds || !expandedRowBounds)
          throw new Error('The expanded Field and Operator controls should be measurable.');
        expect(expandedFieldBounds.width).toBeGreaterThan(collapsedFieldBounds.width);
        expect(expandedFieldBounds.width).toBeLessThan(expandedRowBounds.width * 0.6);
        expect(expandedOperatorBounds.width).toBeLessThan(expandedRowBounds.width * 0.3);
        await row.getByRole('button', { name: 'Collapse filter 1' }).click();
      }
      const textValue = row.getByLabel('Value');
      await textValue.fill('representative mobile query value');
      await expect(row.getByLabel('Operator')).toContainText('Has');
      await expect(row.getByLabel('Operator')).toHaveAttribute('title', 'Contains');
      await expectMobileInlineLayout(textValue);
      if (width === 352) {
        const collapsedTextBounds = await textValue.boundingBox();
        if (!collapsedTextBounds) throw new Error('The mobile text Value should be measurable.');
        await row.getByRole('button', { name: 'Expand filter 1' }).click();
        const expandedTextBounds = await textValue.boundingBox();
        const expandedTextRowMetrics = await row.evaluate((element) => {
          const rowElement = element as HTMLElement;
          return { clientWidth: rowElement.clientWidth, scrollWidth: rowElement.scrollWidth };
        });
        if (!expandedTextBounds) throw new Error('The expanded text Value should be measurable.');
        expect(expandedTextBounds.width).toBeGreaterThan(collapsedTextBounds.width);
        expect(expandedTextBounds.y).toBeGreaterThan(collapsedTextBounds.y);
        expect(expandedTextRowMetrics.scrollWidth).toBeLessThanOrEqual(
          expandedTextRowMetrics.clientWidth,
        );
        await row.getByRole('button', { name: 'Collapse filter 1' }).click();
        await textValue.fill('e');
        await row.getByRole('button', { name: 'Expand filter 1' }).click();
        expect((await textValue.boundingBox())?.width).toBeLessThan(48);
        await row.getByRole('button', { name: 'Collapse filter 1' }).click();
      }

      await selectFilterOption(page, row, 'Field', 'Total Time');
      await selectFilterOption(page, row, 'Operator', 'Between');
      const numberValue = row.getByLabel('Value');
      const throughValue = row.getByLabel('Through');
      await numberValue.fill('8888');
      await throughValue.fill('8888');
      await expect(row.getByLabel('Operator')).toContainText('Rng');
      await expect(row.getByLabel('Operator')).toHaveAttribute('title', 'Between');
      await expect(numberValue).toHaveClass(/recipe-filter-number-value-control/);
      await expect(throughValue).toHaveClass(/recipe-filter-number-value-to-control/);
      await expectMobileInlineLayout(numberValue);
      const [numberValueBounds, throughValueBounds, betweenRowBounds] = await Promise.all([
        numberValue.boundingBox(),
        throughValue.boundingBox(),
        row.boundingBox(),
      ]);
      if (!numberValueBounds || !throughValueBounds || !betweenRowBounds) {
        throw new Error('The mobile Between values should be measurable.');
      }
      expect(throughValueBounds.y).toBeGreaterThan(numberValueBounds.y + numberValueBounds.height);
      expect(throughValueBounds.x).toBeGreaterThanOrEqual(betweenRowBounds.x);
      expect(throughValueBounds.x + throughValueBounds.width).toBeLessThanOrEqual(
        betweenRowBounds.x + betweenRowBounds.width + 1,
      );

      await selectFilterOption(page, row, 'Field', 'Calories');
      await numberValue.fill('123.5');
      await expect(numberValue).toHaveClass(/recipe-filter-number-value-control/);
      await expectMobileInlineLayout(numberValue);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBeTruthy();
    }
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find Recipes limits search and query criteria to main ingredients @e2e', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const headers = { apikey: config.anonKey, Authorization: `Bearer ${user.accessToken}` };
  const mainRecipeName = 'Zephyr chicken supper';
  const supportingRecipeName = 'Zephyr rice with chicken stock';

  try {
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: mainRecipeName,
      state: 'want_to_try',
      totalTime: null,
      notes: '',
      ingredients: ['Zephyr chicken thighs', 'Zephyr lemon'],
      mainIngredients: ['Zephyr chicken thighs'],
    });
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: supportingRecipeName,
      state: 'want_to_try',
      totalTime: null,
      notes: '',
      ingredients: ['Zephyr rice', 'Zephyr chicken stock'],
      mainIngredients: ['Zephyr rice'],
    });

    const searchNames = async (query: string | null, filters: unknown[]) => {
      const response = await request.post(`${config.apiUrl}/rest/v1/rpc/search_recipes`, {
        headers,
        data: { p_query: query, p_filters: filters, p_sort_key: 'name', p_limit: 50, p_offset: 0 },
      });
      expect(response.ok(), await response.text()).toBeTruthy();
      return ((await response.json()) as { recipe_name: string }[]).map(
        ({ recipe_name }) => recipe_name,
      );
    };
    const mainText = (value: string) => ({
      field: 'main_ingredient_text',
      operator: 'matches',
      value,
    });

    expect(await searchNames('zephyr chicken', [])).toEqual([mainRecipeName, supportingRecipeName]);
    expect(await searchNames('zephyr chicken', [mainText('zephyr chicken')])).toEqual([
      mainRecipeName,
    ]);
    expect(await searchNames('zephyr rice', [mainText('zephyr rice')])).toEqual([
      supportingRecipeName,
    ]);
    expect(await searchNames('zephyr stock', [mainText('zephyr stock')])).toEqual([]);

    const invalidText = await request.post(`${config.apiUrl}/rest/v1/rpc/search_recipes`, {
      headers,
      data: { p_filters: [{ ...mainText('zephyr'), operator: 'contains' }] },
    });
    expect(invalidText.status()).toBe(400);

    const ingredientsResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id,name`,
      { headers },
    );
    expect(ingredientsResponse.ok(), await ingredientsResponse.text()).toBeTruthy();
    const ingredientIds = new Map(
      ((await ingredientsResponse.json()) as { id: string; name: string }[]).map(({ id, name }) => [
        name.toLowerCase(),
        id,
      ]),
    );
    const chickenId = ingredientIds.get('zephyr chicken thighs');
    const stockId = ingredientIds.get('zephyr chicken stock');
    expect(chickenId && stockId).toBeTruthy();
    expect(
      await searchNames(null, [
        { field: 'main_ingredient', operator: 'contains_any', value: [chickenId, stockId] },
      ]),
    ).toEqual([mainRecipeName]);
    expect(
      await searchNames(null, [
        { field: 'ingredient', operator: 'contains_any', value: [chickenId, stockId] },
      ]),
    ).toEqual([mainRecipeName, supportingRecipeName]);
    expect(
      await searchNames(null, [
        { field: 'main_ingredient', operator: 'does_not_contain', value: [chickenId] },
      ]),
    ).toEqual([supportingRecipeName]);

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/recipes/find?tab=search&q=zephyr+chicken&sort=name&direction=asc');
    await expect(page.getByText('2 recipes found')).toBeVisible();
    const mainOnly = page.getByRole('checkbox', { name: 'Main ingredients only' });
    await expect(mainOnly).not.toBeChecked();
    await mainOnly.check();
    await expect(page).toHaveURL(/[?&]main=1(?:&|$)/);
    await expect(page.getByText('1 recipe found')).toBeVisible();
    await expect(page.getByRole('link', { name: mainRecipeName })).toBeVisible();
    await expect(mainOnly).toBeChecked();

    await page.getByRole('link', { name: 'Sort by Name descending' }).click();
    await expect(page).toHaveURL(/direction=desc/);
    await expect(page).toHaveURL(/[?&]main=1(?:&|$)/);
    await expect(page.getByText('1 recipe found')).toBeVisible();

    await mainOnly.uncheck();
    await expect(page).not.toHaveURL(/[?&]main=1(?:&|$)/);
    await expect(page.getByText('2 recipes found')).toBeVisible();

    await page.getByRole('tab', { name: 'Query' }).click();
    await expect(page).not.toHaveURL(/[?&](?:q|main)=/);
    await page.getByRole('button', { name: 'add rule' }).click();
    await page
      .locator('.recipe-filter-row')
      .first()
      .getByRole('combobox', { name: 'Field' })
      .click();
    await expect(page.getByRole('option', { name: 'Main Ingredient', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');

    const mainFilter = JSON.stringify({
      field: 'main_ingredient',
      operator: 'contains_any',
      value: [chickenId, stockId],
    });
    await page.goto(
      `/recipes/find?filter=${encodeURIComponent(mainFilter)}&tab=query&sort=name&direction=asc`,
    );
    await expect(page.getByText('1 recipe found')).toBeVisible();
    await expect(page.getByRole('link', { name: mainRecipeName })).toBeVisible();
    await expect(page.locator('.recipe-filter-row').first()).toContainText('Main Ingredient');

    const queryUrl = `/recipes/find?filter=${encodeURIComponent(mainFilter)}&tab=query&sort=name&direction=asc`;
    const preferences = page.locator('.explorer-list-preferences');
    await page.setViewportSize({ width: 346, height: 547 });
    const valueTrigger = page.locator('.recipe-filter-value-trigger');
    await expect(valueTrigger).toHaveAttribute(
      'aria-label',
      /zephyr chicken stock, zephyr chicken thighs/i,
    );
    expect(
      await valueTrigger.evaluate((trigger) => {
        const label = trigger.querySelector('.recipe-picklist-trigger-label');
        const value = label?.querySelector('span:last-child');
        return {
          whiteSpace: label ? getComputedStyle(label).whiteSpace : null,
          textOverflow: value ? getComputedStyle(value).textOverflow : null,
        };
      }),
    ).toEqual({ whiteSpace: 'nowrap', textOverflow: 'ellipsis' });
    expect((await valueTrigger.boundingBox())?.height).toBeLessThanOrEqual(40);
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(preferences).not.toHaveAttribute('data-visible-columns', /main_ingredients/u);
    const autoSelect = page.getByRole('checkbox', { name: "Don't auto-select columns" });
    await expect(autoSelect).not.toBeChecked();
    const [clearAllBounds, applyBounds, autoSelectBounds] = await Promise.all([
      page.locator('.recipe-filter-clear-all').boundingBox(),
      page.locator('.recipe-filter-apply').boundingBox(),
      autoSelect.boundingBox(),
    ]);
    if (!clearAllBounds || !applyBounds || !autoSelectBounds) {
      throw new Error('Expected the Query actions to be measurable.');
    }
    expect(autoSelectBounds.y).toBeGreaterThanOrEqual(
      Math.max(clearAllBounds.y + clearAllBounds.height, applyBounds.y + applyBounds.height),
    );
    await autoSelect.check();
    await page.locator('.recipe-filter-apply').click();
    await expect(preferences).not.toHaveAttribute('data-visible-columns', /main_ingredients/u);
    await expect(page).not.toHaveURL(/[?&]auto_select_columns=/u);

    await page.goto(`${queryUrl}&auto_select_columns=1`);
    await expect(preferences).toHaveAttribute('data-visible-columns', /main_ingredients/u);
    await expect(page).not.toHaveURL(/[?&]auto_select_columns=/u);
    await page.getByRole('button', { name: 'Choose List columns' }).click();
    const mainIngredientsColumn = page.getByRole('checkbox', {
      name: 'Main Ingredients',
      exact: true,
    });
    await expect(mainIngredientsColumn).toBeChecked();
    const popoverBounds = await page.locator('.explorer-list-preferences-popover').boundingBox();
    if (!popoverBounds) throw new Error('Column chooser must be visible');
    const viewport = await page.evaluate(() => ({
      height: window.innerHeight,
      width: window.innerWidth,
    }));
    expect(popoverBounds.x).toBeGreaterThanOrEqual(0);
    expect(popoverBounds.x + popoverBounds.width).toBeLessThanOrEqual(viewport.width);
    expect(popoverBounds.y).toBeGreaterThanOrEqual(0);
    expect(popoverBounds.y + popoverBounds.height).toBeLessThanOrEqual(viewport.height);
    const initialScrollY = await page.evaluate(() => window.scrollY);
    await page.evaluate(() => {
      document.body.style.minHeight = '150vh';
    });
    await page.evaluate(() => window.scrollBy(0, 100));
    const scrolledY = await page.evaluate(() => window.scrollY);
    expect(scrolledY).toBeGreaterThan(initialScrollY);
    const scrolledPopoverBounds = await page
      .locator('.explorer-list-preferences-popover')
      .boundingBox();
    if (!scrolledPopoverBounds)
      throw new Error('Column chooser must remain visible while scrolling');
    expect(Math.abs(scrolledPopoverBounds.x - popoverBounds.x)).toBeLessThanOrEqual(1);
    expect(
      Math.abs(popoverBounds.y - scrolledPopoverBounds.y - (scrolledY - initialScrollY)),
    ).toBeLessThanOrEqual(1);
    await page.evaluate((scrollY) => window.scrollTo(0, scrollY), initialScrollY);
    await mainIngredientsColumn.scrollIntoViewIfNeeded({ timeout: 5_000 });
    const preferenceSave = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/recipes/find',
    );
    await mainIngredientsColumn.uncheck({ timeout: 5_000 });
    expect((await preferenceSave).ok()).toBe(true);
    await expect(preferences).not.toHaveAttribute('data-visible-columns', /main_ingredients/u);
    await page.keyboard.press('Escape');
    await page.goto(queryUrl);
    await expect(preferences).not.toHaveAttribute('data-visible-columns', /main_ingredients/u);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find Recipes exposes and filters recipe visibility @e2e', async ({ page, request }) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const linkableRecipeName = 'Linkable visibility filter recipe';
    const privateRecipeName = 'Private visibility filter recipe';
    const linkableRecipeId = await createContractRecipe(
      request,
      config.apiUrl,
      config.anonKey,
      user.accessToken,
      {
        name: linkableRecipeName,
        state: 'want_to_try',
        totalTime: null,
        notes: '',
      },
    );
    await setContractRecipePrivacy(
      request,
      config.apiUrl,
      config.anonKey,
      user.accessToken,
      linkableRecipeId,
      false,
      `link-${randomUUID().slice(0, 8)}`,
    );
    const privateRecipeId = await createContractRecipe(
      request,
      config.apiUrl,
      config.anonKey,
      user.accessToken,
      { name: privateRecipeName, state: 'want_to_try', totalTime: null, notes: '' },
    );
    await setContractRecipePrivacy(
      request,
      config.apiUrl,
      config.anonKey,
      user.accessToken,
      privateRecipeId,
      true,
    );

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/recipes/find?column_visibility=private&sort=name&direction=asc&view=details');
    await expect(page.getByText('1 recipe found')).toBeVisible();
    await page.getByRole('button', { name: 'Choose List columns' }).click();
    await page.getByRole('checkbox', { name: 'Visibility' }).uncheck();
    await expect(page.locator('.explorer-list-preferences')).not.toHaveAttribute(
      'data-visible-columns',
      /(?:^|\s)visibility(?:\s|$)/,
    );
    await expect(
      page.locator('.find-recipes-list thead [data-explorer-column="visibility"]'),
    ).toHaveCSS('display', 'none');
    const privateRow = page
      .locator('.find-recipes-list tbody tr')
      .filter({ has: page.getByRole('link', { name: privateRecipeName }) });
    await expect(privateRow.locator('[data-explorer-column="visibility"]')).toHaveCSS(
      'display',
      'none',
    );
    const visibleCellTops = await privateRow
      .locator('td:visible')
      .evaluateAll((cells) => [
        ...new Set(cells.map((cell) => Math.round(cell.getBoundingClientRect().top))),
      ]);
    expect(visibleCellTops).toHaveLength(1);
    const [headerGeometry, cellGeometry] = await Promise.all([
      page.locator('.find-recipes-list thead th:visible').evaluateAll((cells) =>
        cells.map((cell) => {
          const { x, y, width } = cell.getBoundingClientRect();
          return { x, top: Math.round(y), width };
        }),
      ),
      privateRow.locator('td:visible').evaluateAll((cells) =>
        cells.map((cell) => {
          const { x, y, width } = cell.getBoundingClientRect();
          return { x, top: Math.round(y), width };
        }),
      ),
    ]);
    expect(new Set(headerGeometry.map(({ top }) => top)).size).toBe(1);
    expect(headerGeometry).toHaveLength(cellGeometry.length);
    for (const [index, header] of headerGeometry.entries()) {
      expect(Math.abs(header.x - cellGeometry[index].x)).toBeLessThanOrEqual(1);
      expect(Math.abs(header.width - cellGeometry[index].width)).toBeLessThanOrEqual(1);
    }
    await expect(privateRow.locator('[data-explorer-column="visibility"]')).toHaveText('Private');
    await expect(page.getByRole('link', { name: linkableRecipeName, exact: true })).toHaveCount(0);

    await page.goto('/recipes/find?tab=query&sort=name&direction=asc&view=details');
    await page.getByRole('button', { name: 'Add rule' }).click();
    const visibilityRule = page.locator('.recipe-filter-row').first();
    await selectFilterOption(page, visibilityRule, 'Field', 'Visibility');
    await selectFilterValue(page, visibilityRule, 'Linkable');
    await visibilityRule.getByRole('button', { name: 'Value: Linkable' }).press('Enter');
    await expect(page.getByText('1 recipe found')).toBeVisible();
    const linkableRow = page
      .locator('.find-recipes-list tbody tr')
      .filter({ has: page.getByRole('link', { name: linkableRecipeName }) });
    await expect(linkableRow.locator('[data-explorer-column="visibility"]')).toHaveText('Linkable');
    await expect(page.getByRole('link', { name: privateRecipeName, exact: true })).toHaveCount(0);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find and publication Will not try visibility toggle is on when included @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const prefix = `Will-not-try filter ${randomUUID()}`;
    const publicationResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/create_publication`,
      {
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
        },
        data: {
          p_name: `${prefix} publication`,
          p_publication_type: 'book',
          p_author: null,
          p_edition: null,
          p_isbn: null,
          p_retailer_url: null,
          p_issue: null,
          p_site_url: null,
        },
      },
    );
    const publicationBody = await publicationResponse.text();
    expect(publicationResponse.ok(), publicationBody).toBeTruthy();
    const publicationId = JSON.parse(publicationBody) as string;
    const recipes = [
      { suffix: 'want', state: 'want_to_try' as const },
      { suffix: 'needed', state: 'when_needed' as const },
      { suffix: 'tried', state: 'tried' as const },
      { suffix: 'excluded', state: 'will_not_try' as const },
    ];
    for (const recipe of recipes) {
      await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
        name: `${prefix} ${recipe.suffix}`,
        state: recipe.state,
        totalTime: null,
        notes: '',
        publicationId,
      });
    }
    const outsideRecipeName = `${prefix} outside`;
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: outsideRecipeName,
      state: 'will_not_try',
      totalTime: null,
      notes: '',
    });

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 900 });

    const searchUrl = `/recipes/find?tab=search&q=${encodeURIComponent(prefix)}&sort=name&direction=asc&view=list`;
    await page.goto(searchUrl);
    await expect(page.getByRole('button', { name: 'Filter recipes by Star' })).toBeVisible();
    const expectMarkerFilterOrder = async (expected: string[]) => {
      const filters = page.locator('.recipe-marker-filters');
      await expect(filters).toHaveCSS(
        'flex-direction',
        expected[0] === 'will-not-try' ? 'row-reverse' : 'row',
      );
      const layout = await filters.evaluate((element) => ({
        direction: getComputedStyle(element).direction,
        display: getComputedStyle(element).display,
        flexDirection: getComputedStyle(element).flexDirection,
        viewportWidth: window.innerWidth,
        buttons: Array.from(element.querySelectorAll('.recipe-marker-filter-toggle')).map(
          (button) => ({
            left: button.getBoundingClientRect().left,
            marker: button.getAttribute('data-marker') ?? '',
          }),
        ),
      }));
      const order = [...layout.buttons]
        .sort((first, second) => first.left - second.left)
        .map(({ marker }) => marker);
      expect(order, JSON.stringify(layout)).toEqual(expected);
    };
    await expectMarkerFilterOrder(['will-not-try', 'hearted', 'starred']);
    await page.setViewportSize({ width: 721, height: 900 });
    await expectMarkerFilterOrder(['will-not-try', 'hearted', 'starred']);
    await page.setViewportSize({ width: 720, height: 900 });
    await expectMarkerFilterOrder(['starred', 'hearted', 'will-not-try']);
    await page.setViewportSize({ width: 390, height: 844 });
    await expectMarkerFilterOrder(['starred', 'hearted', 'will-not-try']);

    const includeButton = page.getByRole('button', {
      name: 'Include Will not try recipes',
    });
    await expect(includeButton).toBeVisible();
    const includeButtonIcon = includeButton.locator('.recipe-will-not-try-icon');
    await expect(includeButton.locator('.recipe-will-not-try-pot')).toHaveCount(1);
    const includeButtonPot = includeButton.locator('.recipe-will-not-try-pot');
    const includeButtonX = includeButton.locator('.recipe-made-unavailable-x');
    await expect(includeButtonX).toHaveText('✘');
    await expect(includeButton).toHaveAttribute('aria-pressed', 'true');
    await expect(includeButtonIcon).toHaveCSS('fill', 'none');
    await expect(includeButtonPot).toHaveCSS('fill', 'none');
    await expect(includeButtonX).toHaveCSS('fill', 'rgb(180, 62, 50)');
    await expect(page.getByText('5 recipes found')).toBeVisible();
    for (const recipe of [...recipes.map(({ suffix }) => suffix), 'outside']) {
      await expect(
        page.getByRole('link', { name: `${prefix} ${recipe}`, exact: true }),
      ).toBeVisible();
    }

    await includeButton.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(includeButton).toBeFocused();
    await expect(includeButton).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Enter');
    await expect(includeButton).toHaveAttribute('aria-pressed', 'false');
    await page.mouse.move(0, 0);
    await includeButton.evaluate((button) => button.blur());
    await expect(includeButtonIcon).toHaveCSS('fill', 'none');
    await expect(includeButtonPot).toHaveCSS('fill', 'none');
    await expect(includeButtonX).toHaveCSS('fill', 'rgb(36, 40, 32)');
    await expect(page.getByText('3 recipes found')).toBeVisible();
    for (const suffix of ['want', 'needed', 'tried']) {
      await expect(
        page.getByRole('link', { name: `${prefix} ${suffix}`, exact: true }),
      ).toBeVisible();
    }
    for (const suffix of ['excluded', 'outside']) {
      await expect(
        page.getByRole('link', { name: `${prefix} ${suffix}`, exact: true }),
      ).toHaveCount(0);
    }
    await expect(page).toHaveURL((url) => {
      const filter = url.searchParams
        .getAll('filter')
        .map((item) => JSON.parse(item) as { field: string; operator: string; value: string[] })
        .find(({ field }) => field === 'state');
      return (
        url.searchParams.get('q') === prefix &&
        url.searchParams.get('sort') === 'name' &&
        url.searchParams.get('view') === 'list' &&
        filter?.operator === 'not_in' &&
        filter.value.includes('will_not_try')
      );
    });
    await page.reload();
    await expect(page.getByText('3 recipes found')).toBeVisible();
    await expect(includeButton).toHaveAttribute('aria-pressed', 'false');
    for (const width of [320, 352, 390]) {
      await page.setViewportSize({ width, height: 844 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    }

    await page.getByRole('button', { name: 'Clear all filters', exact: true }).click();
    await expect(page.getByText('5 recipes found')).toBeVisible();
    await expect(page).toHaveURL((url) => url.searchParams.get('q') === prefix);
    await expect(includeButton).toHaveAttribute('aria-pressed', 'true');
    await expect(includeButtonPot).toHaveCSS('fill', 'none');
    await page.reload();
    await expect(page.getByText('5 recipes found')).toBeVisible();
    await expect(includeButton).toHaveAttribute('aria-pressed', 'true');

    await page.goto(`/publications/${publicationId}?view=list`);
    const publicationIncludeButton = page.getByRole('button', {
      name: 'Include Will not try recipes',
    });
    const publicationIncludeButtonIcon = publicationIncludeButton.locator(
      '.recipe-will-not-try-icon',
    );
    const publicationIncludeButtonPot = publicationIncludeButton.locator(
      '.recipe-will-not-try-pot',
    );
    const publicationIncludeButtonX = publicationIncludeButton.locator(
      '.recipe-made-unavailable-x',
    );
    await expect(page.getByText('4 recipes found')).toBeVisible();
    await expectMarkerFilterOrder(['starred', 'hearted', 'will-not-try']);
    await page.setViewportSize({ width: 1280, height: 900 });
    await expectMarkerFilterOrder(['will-not-try', 'hearted', 'starred']);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('link', { name: `${prefix} outside`, exact: true })).toHaveCount(0);
    await expect(publicationIncludeButton).toHaveAttribute('aria-pressed', 'true');
    await expect(publicationIncludeButtonIcon).toHaveCSS('fill', 'none');
    await expect(publicationIncludeButtonPot).toHaveCSS('fill', 'none');
    await expect(publicationIncludeButtonX).toHaveCSS('fill', 'rgb(180, 62, 50)');

    const documentTimeOrigin = await page.evaluate(() => performance.timeOrigin);
    for (const [label, field] of [
      ['Star', 'starred'],
      ['Heart', 'hearted'],
    ]) {
      const markerButton = page.getByRole('button', { name: `Filter recipes by ${label}` });
      await markerButton.click();
      await expect(page.getByText('0 recipes found')).toBeVisible();
      await expect(page).toHaveURL((url) =>
        url.searchParams.getAll('filter').some((serialized) => {
          const filter = JSON.parse(serialized) as { field: string };
          return filter.field === field;
        }),
      );
      expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentTimeOrigin);
      await markerButton.click();
      await expect(page.getByText('4 recipes found')).toBeVisible();
      await expect(page).toHaveURL((url) =>
        url.searchParams.getAll('filter').every((serialized) => {
          const filter = JSON.parse(serialized) as { field: string };
          return filter.field !== field;
        }),
      );
      expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentTimeOrigin);
    }

    await publicationIncludeButton.click();
    await expect(publicationIncludeButton).toHaveAttribute('aria-pressed', 'false');
    await page.mouse.move(0, 0);
    await publicationIncludeButton.evaluate((button) => button.blur());
    await expect(publicationIncludeButtonIcon).toHaveCSS('fill', 'none');
    await expect(publicationIncludeButtonPot).toHaveCSS('fill', 'none');
    await expect(publicationIncludeButtonX).toHaveCSS('fill', 'rgb(36, 40, 32)');
    await expect(page.getByText('3 recipes found')).toBeVisible();
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentTimeOrigin);
    await expect(page.getByRole('link', { name: `${prefix} excluded`, exact: true })).toHaveCount(
      0,
    );
    await page.reload();
    await expect(page.getByText('3 recipes found')).toBeVisible();
    await expect(publicationIncludeButton).toHaveAttribute('aria-pressed', 'false');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find Query offers Tag Type with set-membership operators @e2e @a11y', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await page.goto('/recipes/find?tab=query');
    await page.getByRole('button', { name: 'Add rule' }).click();

    const row = page.locator('.recipe-filter-row').first();
    await selectFilterOption(page, row, 'Field', 'Tag Type');
    const operator = row.getByRole('combobox', { name: 'Operator' });
    await operator.click();
    for (const label of ['Has Any', 'Has All', "Doesn't Have"]) {
      await expect(page.getByRole('option', { name: label, exact: true })).toBeVisible();
    }
    await expect(page.getByRole('option', { name: 'Is', exact: true })).toHaveCount(0);
    await expect(page.getByRole('option', { name: "Isn't", exact: true })).toHaveCount(0);
    await page.getByRole('option', { name: 'Has Any', exact: true }).click();

    const value = row.getByRole('button', { name: /^Value:/ });
    await value.click();
    const options = page.getByRole('group', { name: 'Value options' });
    for (const label of ['Food Type', 'Meal Type', 'Cuisine', 'Ordinary', 'None']) {
      await expect(options.getByRole('button', { name: label, exact: true })).toBeVisible();
    }
    await options.getByRole('button', { name: 'Food Type', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page).not.toHaveURL(/filter=/);

    await page.getByRole('button', { name: 'apply', exact: true }).click();
    await expect
      .poll(() => {
        const filter = new URL(page.url()).searchParams.getAll('filter').map((value) => {
          try {
            return JSON.parse(value) as { field: string; operator: string; value: string[] };
          } catch {
            return null;
          }
        });
        return filter.find((item) => item?.field === 'tag_type');
      })
      .toMatchObject({
        field: 'tag_type',
        operator: 'contains_any',
        value: ['food_type'],
      });
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Tag Type filters match typed, ordinary, and untagged recipes @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const prefix = `Tag Type ${randomUUID()}`;
    const foodTagId = await createSearchTestTag(
      request,
      config,
      user,
      `${prefix} food`,
      'food_type',
    );
    const mealTagId = await createSearchTestTag(
      request,
      config,
      user,
      `${prefix} meal`,
      'meal_type',
    );
    const ordinaryTagId = await createSearchTestTag(request, config, user, `${prefix} ordinary`);
    const names = {
      food: `${prefix} food recipe`,
      foodMeal: `${prefix} food and meal`,
      mealOrdinary: `${prefix} meal and ordinary`,
      ordinary: `${prefix} ordinary recipe`,
      none: `${prefix} no tags`,
    };
    for (const recipe of [
      { name: names.food, tagIds: [foodTagId] },
      { name: names.foodMeal, tagIds: [foodTagId, mealTagId] },
      { name: names.mealOrdinary, tagIds: [mealTagId, ordinaryTagId] },
      { name: names.ordinary, tagIds: [ordinaryTagId] },
      { name: names.none, tagIds: [] },
    ]) {
      await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
        ...recipe,
        state: 'tried',
        totalTime: null,
        notes: '',
      });
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();

    const expectTypes = async (operator: string, types: string[], expected: string[]) => {
      const params = new URLSearchParams({
        tab: 'query',
        query_submitted: '1',
        sort: 'name',
        direction: 'asc',
        view: 'details',
      });
      params.set('filter', JSON.stringify({ field: 'tag_type', operator, value: types }));
      await page.goto(`/recipes/find?${params.toString()}`);
      const namesInResults = await page
        .locator('.find-recipes-list tbody td[data-explorer-column="name"]')
        .locator('.find-recipes-mobile-title')
        .allTextContents();
      expect(namesInResults.map((name) => name.trim()).sort()).toEqual([...expected].sort());
    };

    await expectTypes('contains_any', ['food_type'], [names.food, names.foodMeal]);
    await expectTypes('contains_all', ['food_type', 'meal_type'], [names.foodMeal]);
    await expectTypes('contains_all', ['meal_type', 'ordinary'], [names.mealOrdinary]);
    await expectTypes(
      'does_not_contain',
      ['food_type'],
      [names.mealOrdinary, names.ordinary, names.none],
    );
    await expectTypes(
      'contains_any',
      ['none', 'food_type'],
      [names.food, names.foodMeal, names.none],
    );
    await expectTypes('contains_all', ['none', 'food_type'], []);
    await expectTypes(
      'does_not_contain',
      ['none'],
      [names.food, names.foodMeal, names.mealOrdinary, names.ordinary],
    );
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Publication recipe results offer a dedicated staged Tag Type filter @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const expectWithinViewport = async (popover: Locator) => {
    const bounds = await popover.boundingBox();
    const viewport = page.viewportSize();
    if (!bounds || !viewport) {
      throw new Error('The Tag Type filter should be measurable.');
    }
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);
  };

  try {
    const prefix = `Publication Tag Type ${randomUUID()}`;
    const publicationId = await createSearchTestPublication(request, config, user, prefix);
    const foodTagId = await createSearchTestTag(
      request,
      config,
      user,
      `${prefix} food`,
      'food_type',
    );
    const mealTagId = await createSearchTestTag(
      request,
      config,
      user,
      `${prefix} meal`,
      'meal_type',
    );
    const foodRecipeName = `${prefix} food recipe`;
    const mealRecipeName = `${prefix} meal recipe`;
    for (const recipe of [
      { name: foodRecipeName, tagIds: [foodTagId] },
      { name: mealRecipeName, tagIds: [mealTagId] },
    ]) {
      await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
        ...recipe,
        state: 'tried',
        totalTime: null,
        notes: '',
        publicationId,
      });
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await page.goto(`/publications/${publicationId}?view=details&sort=name&direction=asc`);
    await expect(page.getByRole('button', { name: 'Filter by tag type' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add rule' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Filter by tag type' }).click();
    const filter = page.locator('.recipe-tag-type-filter-popover');
    await expect(filter).toBeVisible();
    await expectWithinViewport(filter);
    await filter.getByRole('checkbox', { name: 'Food Type', exact: true }).check();
    await filter.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(page.locator('.publication-recipe-list tbody tr')).toHaveCount(1);
    await expect(page.locator('.publication-recipe-list tbody tr')).toContainText(foodRecipeName);
    await expect
      .poll(() =>
        new URL(page.url()).searchParams
          .getAll('filter')
          .some((value) => JSON.parse(value).field === 'tag_type'),
      )
      .toBe(true);
    await expect(
      page.getByText('Explorer preference could not be saved.', { exact: true }),
    ).toHaveCount(0);
    const persistedStateUrl = `${config.apiUrl}/rest/v1/explorer_state?select=state&context_key=eq.${encodeURIComponent(`publication-recipes:${publicationId}`)}`;
    const readPersistedFilters = async () => {
      const response = await request.get(persistedStateUrl, {
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
        },
      });
      if (!response.ok()) return [];
      const [row] = (await response.json()) as { state: { filters?: unknown[] } }[];
      return row?.state.filters ?? [];
    };
    await expect.poll(readPersistedFilters).toContainEqual({
      field: 'tag_type',
      operator: 'contains_any',
      value: ['food_type'],
    });

    await page.setViewportSize({ width: 390, height: 844 });
    const tagTypeTrigger = page.getByRole('button', { name: 'Filter by tag type' });
    await tagTypeTrigger.click();
    const mobileFilter = page.locator('.recipe-tag-type-filter-popover');
    await expect(mobileFilter).toBeVisible();
    await expectWithinViewport(mobileFilter);
    await page.keyboard.press('Escape');
    await expect(mobileFilter).toHaveCount(0);
    await expect(tagTypeTrigger).toBeFocused();
    await tagTypeTrigger.click();
    const reopenedFilter = page.locator('.recipe-tag-type-filter-popover');
    await reopenedFilter.getByRole('checkbox', { name: 'Food Type', exact: true }).uncheck();
    await reopenedFilter.getByRole('checkbox', { name: 'Meal Type', exact: true }).check();
    await reopenedFilter.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(page.locator('.publication-recipe-list tbody tr')).toHaveCount(1);
    await expect(page.locator('.publication-recipe-list tbody tr')).toContainText(mealRecipeName);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Tag column scopes preserve selected values and hide Blank outside All @e2e', async ({
  page,
  request,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 1280) <= 720,
    'Desktop column-scope interaction is checked at a wide viewport.',
  );
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const prefix = `Tag scope ${randomUUID()}`;
    const publicationId = await createSearchTestPublication(request, config, user, prefix);
    const foodName = `${prefix} food`;
    const mealName = `${prefix} meal`;
    const cuisineName = `${prefix} cuisine`;
    const ordinaryName = `${prefix} ordinary`;
    const foodTagId = await createSearchTestTag(request, config, user, foodName, 'food_type');
    const mealTagId = await createSearchTestTag(request, config, user, mealName, 'meal_type');
    const cuisineTagId = await createSearchTestTag(request, config, user, cuisineName, 'cuisine');
    const ordinaryTagId = await createSearchTestTag(request, config, user, ordinaryName);
    const taggedRecipeName = `${prefix} all types`;
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: taggedRecipeName,
      state: 'tried',
      totalTime: null,
      notes: '',
      publicationId,
      tagIds: [foodTagId, mealTagId, cuisineTagId, ordinaryTagId],
    });
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: `${prefix} blank`,
      state: 'tried',
      totalTime: null,
      notes: '',
      publicationId,
    });
    await saveExplorerState(request, config, user, 'recipes-find', ['tags']);
    await saveExplorerState(request, config, user, `publication-recipes:${publicationId}`, [
      'tags',
    ]);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();

    const findParams = new URLSearchParams({
      q: prefix,
      sort: 'name',
      direction: 'asc',
      view: 'details',
      column_tags: ordinaryName,
    });
    const contexts = [
      {
        table: '.find-recipes-list',
        url: `/recipes/find?${findParams.toString()}`,
      },
      {
        table: '.publication-recipe-list',
        url: `/publications/${publicationId}?view=details&sort=name&direction=asc&column_tags=${encodeURIComponent(ordinaryName)}`,
      },
    ];

    for (const context of contexts) {
      await page.goto(context.url);
      const table = page.locator(context.table);
      const rows = table.locator('tbody tr');
      await expect(rows).toHaveCount(1);
      const tagHeader = table.locator('thead th[data-explorer-column="tags"]');
      await tagHeader.scrollIntoViewIfNeeded();
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      await tagHeader.locator('.recipe-list-sort-header').click({ button: 'right' });
      const filter = tagHeader.locator('.recipe-column-filter-popover');
      await expect(filter).toBeVisible();
      const scope = filter.getByRole('combobox', { name: 'Tag type scope' });
      await scope.click();
      await page.getByRole('option', { name: 'Food Type', exact: true }).click();
      await expect(filter.getByRole('checkbox', { name: foodName, exact: true })).toBeVisible();
      await expect(filter.getByRole('checkbox', { name: foodName, exact: true })).not.toBeChecked();
      await expect(filter.getByRole('checkbox', { name: ordinaryName, exact: true })).toBeChecked();
      await expect(filter.getByRole('checkbox', { name: mealName, exact: true })).toHaveCount(0);
      await expect(filter.getByRole('checkbox', { name: cuisineName, exact: true })).toHaveCount(0);
      await expect(filter.getByRole('checkbox', { name: 'Blank', exact: true })).toHaveCount(0);
      await expect(rows).toHaveCount(1);

      await filter.getByRole('button', { name: 'Select all' }).click();
      await expect(filter.getByRole('checkbox', { name: foodName, exact: true })).toBeChecked();
      await expect(filter.getByRole('checkbox', { name: ordinaryName, exact: true })).toBeChecked();
      await filter.getByRole('button', { name: 'Deselect all' }).click();
      await expect(filter.getByRole('checkbox', { name: foodName, exact: true })).not.toBeChecked();
      await expect(filter.getByRole('checkbox', { name: ordinaryName, exact: true })).toBeChecked();
      await filter.getByRole('button', { name: 'Select all' }).click();
      await expect(filter.getByRole('checkbox', { name: foodName, exact: true })).toBeChecked();
      await expect(filter.getByRole('checkbox', { name: ordinaryName, exact: true })).toBeChecked();

      await filter.getByRole('checkbox', { name: foodName, exact: true }).check();
      await filter.getByRole('button', { name: 'Apply', exact: true }).click();
      await expect(rows).toHaveCount(1);
      await expect(rows).toContainText(taggedRecipeName);

      await tagHeader.scrollIntoViewIfNeeded();
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      await tagHeader.locator('.recipe-list-sort-header').click({ button: 'right' });
      const allScopeFilter = tagHeader.locator('.recipe-column-filter-popover');
      await expect(allScopeFilter).toBeVisible();
      await allScopeFilter.getByRole('combobox', { name: 'Tag type scope' }).click();
      await page.getByRole('option', { name: 'All', exact: true }).click();
      await expect(
        allScopeFilter.getByRole('checkbox', { name: 'Blank', exact: true }),
      ).toBeVisible();
      await expect(
        allScopeFilter.getByRole('checkbox', { name: mealName, exact: true }),
      ).toBeVisible();
    }
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find Recipes Query filters by Starred and Hearted @e2e', async ({ page, request }) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const markedRecipeName = 'Query marker fixture';
    const unmarkedRecipeName = 'Query unmarked fixture';
    const markedRecipeId = await createContractRecipe(
      request,
      config.apiUrl,
      config.anonKey,
      user.accessToken,
      {
        name: markedRecipeName,
        state: 'want_to_try',
        totalTime: null,
        notes: '',
      },
    );
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: unmarkedRecipeName,
      state: 'want_to_try',
      totalTime: null,
      notes: '',
    });
    for (const marker of ['star', 'heart'] as const) {
      await setContractRecipeMarker(
        request,
        config.apiUrl,
        config.anonKey,
        user.accessToken,
        markedRecipeId,
        marker,
      );
    }

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/recipes/find?tab=query&sort=name&direction=asc&view=details');
    await expect(page.locator('.recipe-marker-filters')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Filter recipes by Star' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Filter recipes by Heart' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Include Will not try recipes' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Add rule' }).click();
    const starredRule = page.locator('.recipe-filter-row').first();
    await selectFilterOption(page, starredRule, 'Field', 'Starred');
    await selectFilterOption(page, starredRule, 'Operator', 'Is');
    await starredRule.getByRole('combobox', { name: 'Value' }).click();
    await expect(page.getByRole('option', { name: 'Yes', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: 'No', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await selectFilterOption(page, starredRule, 'Value', 'Yes');
    const applyButton = page.getByRole('button', { name: 'apply', exact: true });
    await expect(applyButton).toBeEnabled();
    await expect(page.getByText('2 recipes found')).toBeVisible();
    await expect(page.getByRole('link', { name: markedRecipeName })).toBeVisible();
    await expect(page.getByRole('link', { name: unmarkedRecipeName })).toBeVisible();
    expect(new URL(page.url()).searchParams.getAll('filter')).toHaveLength(0);
    await applyButton.click();

    await expect(page.getByText('1 recipe found')).toBeVisible();
    await expect(starredRule.getByRole('combobox', { name: 'Field' })).toContainText('Starred');
    await expect(page.getByRole('link', { name: markedRecipeName })).toBeVisible();
    await expect(page).toHaveURL((url) => url.searchParams.getAll('filter').length === 1);
    await expect(page.getByRole('link', { name: unmarkedRecipeName })).toHaveCount(0);

    await page.getByRole('button', { name: 'Add rule' }).click();
    await expect(applyButton).toBeDisabled();
    const heartedRule = page.locator('.recipe-filter-row').nth(1);
    await selectFilterOption(page, heartedRule, 'Field', 'Hearted');
    await selectFilterOption(page, heartedRule, 'Operator', 'Is');
    await selectFilterOption(page, heartedRule, 'Value', 'Yes');
    expect(new URL(page.url()).searchParams.getAll('filter')).toHaveLength(1);
    await expect(page.getByText('1 recipe found')).toBeVisible();
    await applyButton.click();

    await expect(page.getByText('1 recipe found')).toBeVisible();
    await expect(starredRule.getByRole('combobox', { name: 'Field' })).toContainText('Starred');
    await expect(heartedRule.getByRole('combobox', { name: 'Field' })).toContainText('Hearted');
    await expect(page.getByRole('link', { name: markedRecipeName })).toBeVisible();
    expect(new URL(page.url()).searchParams.getAll('filter')).toHaveLength(2);
    await expect(page).toHaveURL((url) => url.searchParams.getAll('filter').length === 2);

    await page.getByRole('button', { name: 'Clear all filters', exact: true }).click();
    await expect(page.locator('.recipe-filter-row')).toHaveCount(0);
    await expect(page.getByText('2 recipes found')).toBeVisible();
    expect(new URL(page.url()).searchParams.getAll('filter')).toHaveLength(0);
    await expect(page).toHaveURL((url) => url.searchParams.getAll('filter').length === 0);

    await page.getByRole('button', { name: 'Add rule' }).click();
    const resetRule = page.locator('.recipe-filter-row').first();
    await selectFilterOption(page, resetRule, 'Field', 'Starred');
    await selectFilterOption(page, resetRule, 'Operator', 'Is');
    await selectFilterOption(page, resetRule, 'Value', 'Yes');
    await applyButton.click();
    await expect(page.getByText('1 recipe found')).toBeVisible();
    await expect(page).toHaveURL((url) => url.searchParams.getAll('filter').length === 1);

    await page.getByRole('tab', { name: 'Search' }).click();
    await expect(page).toHaveURL((url) => {
      const params = url.searchParams;
      return params.get('tab') === 'search' && !params.has('filter') && !params.has('q');
    });
    await expect(page.locator('.recipe-marker-filters')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Filter recipes by Star' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Filter recipes by Heart' })).toBeVisible();
    await expect(page.getByText('2 recipes found')).toBeVisible();
    await expect(page.locator('.recipe-filter-row')).toHaveCount(0);

    const searchInput = page.locator('#recipe-search');
    await searchInput.fill(markedRecipeName);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByText('1 recipe found')).toBeVisible();
    await page.getByRole('tab', { name: 'Query' }).click();
    await expect(page).toHaveURL((url) => {
      const params = url.searchParams;
      return params.get('tab') === 'query' && !params.has('filter') && !params.has('q');
    });
    await expect(searchInput).toHaveValue('');
    await expect(page.getByText('2 recipes found')).toBeVisible();
    await expect(page.locator('.recipe-filter-row')).toHaveCount(0);

    await page.getByRole('button', { name: 'Switch to List view' }).click();
    const markerIndicators = page.locator('.recipe-explorer-simple-list .recipe-marker-indicators');
    await expect(markerIndicators).toHaveCount(1);
    const queryMarkerPadding = await markerIndicators.evaluate((element) =>
      Number.parseFloat(getComputedStyle(element).paddingRight),
    );
    expect(queryMarkerPadding).toBeGreaterThanOrEqual(7.5);

    await page.getByRole('tab', { name: 'Search' }).click();
    await expect(markerIndicators).toHaveCount(1);
    const searchMarkerPadding = await markerIndicators.evaluate((element) =>
      Number.parseFloat(getComputedStyle(element).paddingRight),
    );
    expect(searchMarkerPadding).toBeGreaterThanOrEqual(7.5);

    await page.getByRole('tab', { name: 'Query' }).click();
    await expect(page.locator('.recipe-marker-filters')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Filter recipes by Star' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Filter recipes by Heart' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Include Will not try recipes' })).toHaveCount(0);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find Recipes Query filters signed Rating values and Rating existence @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const ratedRecipeName = 'Query negative Rating fixture';
    const unratedRecipeName = 'Query missing Rating fixture';
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: ratedRecipeName,
      state: 'tried',
      totalTime: null,
      notes: '',
      score: -3,
    });
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: unratedRecipeName,
      state: 'tried',
      totalTime: null,
      notes: '',
    });

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/recipes/find?tab=query&sort=name&direction=asc&view=details');

    await page.getByRole('button', { name: 'Add rule' }).click();
    const ratingRule = page.locator('.recipe-filter-row').first();
    await selectFilterOption(page, ratingRule, 'Field', 'Rating');
    await selectFilterOption(page, ratingRule, 'Operator', '=');
    const ratingValue = ratingRule.getByLabel('Value');
    await expect(ratingValue).toHaveAttribute('type', 'text');
    await expect(ratingValue).toHaveAttribute('inputmode', 'text');
    await ratingValue.fill('-1 * 6');
    await expect(ratingValue).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#recipe-filter-number-error')).toBeVisible();
    await expect(page.getByRole('button', { name: 'apply', exact: true })).toBeDisabled();
    await ratingValue.fill('-1 * 3');
    await ratingValue.press('Tab');
    await expect(ratingValue).toHaveValue('-3');
    await page.getByRole('button', { name: 'apply', exact: true }).click();

    await expect(page.getByText('1 recipe found')).toBeVisible();
    await expect(page.getByRole('link', { name: ratedRecipeName })).toBeVisible();
    await expect(page.getByRole('link', { name: unratedRecipeName })).toHaveCount(0);

    await selectFilterOption(page, ratingRule, 'Operator', 'Exists');
    await expect(ratingRule.getByLabel('Value')).toHaveCount(0);
    await page.getByRole('button', { name: 'apply', exact: true }).click();

    await expect(page.getByText('1 recipe found')).toBeVisible();
    await expect(page.getByRole('link', { name: ratedRecipeName })).toBeVisible();
    await expect(page.getByRole('link', { name: unratedRecipeName })).toHaveCount(0);
    const existsFilter = JSON.parse(new URL(page.url()).searchParams.get('filter') ?? '{}');
    expect(existsFilter).toMatchObject({ field: 'score', operator: 'is_not_empty' });
    expect(existsFilter).not.toHaveProperty('value');

    await selectFilterOption(page, ratingRule, 'Operator', "Doesn't Exist");
    await expect(ratingRule.getByLabel('Value')).toHaveCount(0);
    await page.getByRole('button', { name: 'apply', exact: true }).click();

    await expect(page.getByText('1 recipe found')).toBeVisible();
    await expect(page.getByRole('link', { name: ratedRecipeName })).toHaveCount(0);
    await expect(page.getByRole('link', { name: unratedRecipeName })).toBeVisible();
    const missingFilter = JSON.parse(new URL(page.url()).searchParams.get('filter') ?? '{}');
    expect(missingFilter).toMatchObject({ field: 'score', operator: 'is_empty' });
    expect(missingFilter).not.toHaveProperty('value');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find Recipes centers and resizes Rating and marker columns in Search and Query @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const recipeId = await createContractRecipe(
      request,
      config.apiUrl,
      config.anonKey,
      user.accessToken,
      {
        name: `Marker column layout ${randomUUID()}`,
        state: 'want_to_try',
        totalTime: null,
        notes: '',
      },
    );
    for (const marker of ['star', 'heart'] as const) {
      await setContractRecipeMarker(
        request,
        config.apiUrl,
        config.anonKey,
        user.accessToken,
        recipeId,
        marker,
      );
    }

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/recipes/find?tab=query&view=details');

    await page.getByRole('button', { name: 'Choose List columns' }).click();
    await page.getByRole('checkbox', { name: 'Rating', exact: true }).check();
    await expect(page.locator('th[data-explorer-column="score"]')).toBeVisible();
    await page.keyboard.press('Escape');

    const table = page.locator('.find-recipes-list');
    const row = table.locator('tbody tr').filter({ hasText: /Marker column layout/ });
    await expect(row).toHaveCount(1);
    await expect(table.locator('thead tr')).toHaveCSS('border-bottom-width', '1px');
    await expect(table.locator('thead th').first()).toHaveCSS('border-bottom-width', '0px');
    await expect(row).toHaveCSS('border-bottom-width', '1px');
    await expect(row.locator('td').first()).toHaveCSS('border-bottom-width', '0px');

    const expectCentered = async (
      column: string,
      cell: Locator,
      content: Locator,
      measureCellText = false,
    ) => {
      const [cellBounds, measuredTextBounds] = await Promise.all([
        cell.boundingBox(),
        measureCellText
          ? cell.evaluate((element) => {
              const range = document.createRange();
              range.selectNodeContents(element);
              const { x, y, width, height } = range.getBoundingClientRect();
              return { x, y, width, height };
            })
          : Promise.resolve(null),
      ]);
      const contentBounds = measuredTextBounds ?? (await content.boundingBox());
      if (!cellBounds || !contentBounds) {
        throw new Error('Expected the Find Recipe column content to be measurable.');
      }
      const { expectedTrackCenter, visibleCenter } = await table.evaluate((element, columnKey) => {
        const preferences = element.closest<HTMLElement>('.explorer-list-preferences');
        const visibleColumns = preferences?.dataset.visibleColumns?.split(' ') ?? [];
        const columnWidths = getComputedStyle(element)
          .gridTemplateColumns.trim()
          .split(/\s+/)
          .map(Number.parseFloat);
        const columnIndex = visibleColumns.indexOf(columnKey);
        if (columnIndex < 0 || columnWidths[columnIndex] === undefined) {
          throw new Error(`The ${columnKey} column must have a rendered grid track.`);
        }
        const gap = Number.parseFloat(getComputedStyle(element).columnGap) || 0;
        const offset = columnWidths
          .slice(0, columnIndex)
          .reduce((total, width) => total + width + gap, 0);
        const trackCenter =
          element.getBoundingClientRect().left + offset + columnWidths[columnIndex] / 2;
        return { expectedTrackCenter: trackCenter, visibleCenter: trackCenter - gap / 2 };
      }, column);
      expect(
        Math.abs(cellBounds.x + cellBounds.width / 2 - expectedTrackCenter),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(visibleCenter - (contentBounds.x + contentBounds.width / 2)),
      ).toBeLessThanOrEqual(1);
      const verticalOffset =
        cellBounds.y + cellBounds.height / 2 - (contentBounds.y + contentBounds.height / 2);
      expect(
        Math.abs(verticalOffset),
        `${column} content vertical center offset: ${verticalOffset}px`,
      ).toBeLessThanOrEqual(1);
    };
    const expectResizeHandleCentered = async (column: string) => {
      const header = table.locator(`th[data-explorer-column="${column}"]`);
      const handle = header.locator(`[data-explorer-resize-column="${column}"]`);
      await header.scrollIntoViewIfNeeded();
      const [headerBounds, handleBounds] = await Promise.all([
        header.boundingBox(),
        handle.boundingBox(),
      ]);
      if (!headerBounds || !handleBounds) {
        throw new Error(`Expected the ${column} column resize handle to be measurable.`);
      }
      expect(
        Math.abs(handleBounds.x + handleBounds.width / 2 - (headerBounds.x + headerBounds.width)),
      ).toBeLessThanOrEqual(1);
    };

    const expectColumnsCentered = async () => {
      await expect(table.locator('th[data-explorer-column="score"]')).toContainText('Rtg');
      await expectResizeHandleCentered('score');
      await expectCentered(
        'score',
        table.locator('th[data-explorer-column="score"]'),
        table.locator('th[data-explorer-column="score"] abbr'),
      );
      await expectCentered(
        'score',
        row.locator('td[data-explorer-column="score"]'),
        row.locator('td[data-explorer-column="score"]').getByText('—', { exact: true }),
        true,
      );
      for (const [column, marker] of [
        ['starred', 'star'],
        ['hearted', 'heart'],
      ] as const) {
        await expectResizeHandleCentered(column);
        await expectCentered(
          column,
          table.locator(`th[data-explorer-column="${column}"]`),
          table.locator(`th[data-explorer-column="${column}"] .recipe-marker-column-heading`),
        );
        await expectCentered(
          column,
          row.locator(`td[data-explorer-column="${column}"]`),
          row.locator(`td[data-explorer-column="${column}"] .recipe-marker-stamp`),
        );
        await expect(table.locator(`th[data-explorer-column="${column}"]`)).toContainText(
          marker === 'star' ? 'Star' : 'Heart',
        );
      }
    };

    await expectColumnsCentered();

    for (const [column, minWidth, maxWidth] of [
      ['score', 64, 120],
      ['starred', 56, 96],
      ['hearted', 56, 96],
    ] as const) {
      const header = table.locator(`th[data-explorer-column="${column}"]`);
      const handle = header.locator(`[data-explorer-resize-column="${column}"]`);
      await header.scrollIntoViewIfNeeded();
      for (const width of [maxWidth, minWidth]) {
        const [headerBounds, handleBounds] = await Promise.all([
          header.boundingBox(),
          handle.boundingBox(),
        ]);
        if (!headerBounds || !handleBounds) {
          throw new Error(`Expected the ${column} column and resize handle to be measurable.`);
        }
        const startX = Math.min(
          handleBounds.x + handleBounds.width / 2,
          headerBounds.x + headerBounds.width - 1,
        );
        const centerY = handleBounds.y + handleBounds.height / 2;
        const resizeHandleAtPointer = await page.evaluate(
          ({ x, y }) =>
            document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-explorer-resize-column]')
              ?.dataset.explorerResizeColumn ?? null,
          { x: startX, y: centerY },
        );
        expect(resizeHandleAtPointer).toBe(column);
        await page.mouse.move(startX, centerY);
        await page.mouse.down();
        await page.mouse.move(startX + width - headerBounds.width, centerY, { steps: 6 });
        await page.mouse.up();
        await expect
          .poll(async () => Math.round((await header.boundingBox())?.width ?? 0))
          .toBe(width);
      }
    }

    await expect
      .poll(async () => {
        const response = await request.get(
          `${config.apiUrl}/rest/v1/explorer_state?select=state&context_key=eq.recipes-find`,
          {
            headers: {
              apikey: config.anonKey,
              Authorization: `Bearer ${user.accessToken}`,
            },
          },
        );
        expect(response.ok(), await response.text()).toBeTruthy();
        const [saved] = (await response.json()) as {
          state: { display_preferences: { column_widths: Record<string, number> } };
        }[];
        return saved?.state.display_preferences.column_widths;
      })
      .toMatchObject({ score: 64, starred: 56, hearted: 56 });

    await page.goto('/recipes/find?tab=search&view=details');
    await expect(row).toHaveCount(1);
    await expectColumnsCentered();
    await expect(page.locator('.recipe-marker-filters')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Filter recipes by Star' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Filter recipes by Heart' })).toBeVisible();
    await expect(table.locator('th[data-explorer-column="starred"]')).toHaveCSS('width', '56px');
    await expect(table.locator('th[data-explorer-column="hearted"]')).toHaveCSS('width', '56px');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find Details honors column minimums and scrolls instead of compressing @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: `Column minimums ${randomUUID()}`,
      state: 'want_to_try',
      totalTime: null,
      notes: '',
    });

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/recipes/find?view=details');
    await expect(page.locator('.find-recipes-list tbody tr')).toContainText('Column minimums');
    await expect(page.locator('.recipe-list-scroll-hint')).toHaveCount(0);

    await page.getByRole('button', { name: 'Choose List columns' }).click();
    for (const column of [
      'Makes',
      'Visibility',
      'Total Time',
      'Date Added',
      'Date Changed',
      'Calories',
      'Main Ingredients',
      'Pairs With',
    ]) {
      await page.getByRole('checkbox', { name: column, exact: true }).check();
    }
    await page.keyboard.press('Escape');

    const table = page.locator('.find-recipes-list');
    await expect(table.locator('tbody tr')).toContainText('Column minimums');
    const layout = await table.evaluate((element) => {
      const container = element.parentElement;
      return {
        widths: Object.fromEntries(
          [...element.querySelectorAll('thead th')].map((header) => [
            header.getAttribute('data-explorer-column'),
            header.getBoundingClientRect().width,
          ]),
        ),
        scrollWidth: container?.scrollWidth ?? 0,
        clientWidth: container?.clientWidth ?? 0,
      };
    });
    for (const column of [
      'name',
      'publication',
      'visibility',
      'main_ingredients',
      'makes',
      'created_at',
      'updated_at',
    ]) {
      expect(layout.widths[column], column).toBeGreaterThanOrEqual(40);
    }
    expect(layout.scrollWidth).toBeGreaterThan(layout.clientWidth);

    const [nameBounds, publicationBounds] = await Promise.all([
      table.locator('th[data-explorer-column="name"]').boundingBox(),
      table.locator('th[data-explorer-column="publication"]').boundingBox(),
    ]);
    if (!nameBounds || !publicationBounds) {
      throw new Error('Expected the Name and Publication headers to be measurable.');
    }
    expect(nameBounds.x + nameBounds.width).toBeLessThanOrEqual(publicationBounds.x);
    const scrollHint = page.locator('.recipe-list-scroll-hint');
    await expect(scrollHint).toContainText('More columns are offscreen');
    const [scrollHintBounds, tableBounds] = await Promise.all([
      scrollHint.boundingBox(),
      table.boundingBox(),
    ]);
    if (!scrollHintBounds || !tableBounds) {
      throw new Error('The overflow hint and recipe table should be measurable.');
    }
    expect(scrollHintBounds.y + scrollHintBounds.height).toBeLessThanOrEqual(tableBounds.y);
    await expect(page.locator('.recipe-list-scroll')).toHaveCSS('overflow-x', 'auto');
    await expect(page.locator('.recipe-list-scroll')).toHaveAttribute('tabindex', '0');
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileLayout = await page.locator('.recipe-list-scroll').evaluate((element) => {
      const row = element.querySelector('.find-recipes-list tbody tr');
      const bounds = element.getBoundingClientRect();
      return {
        overflows: element.scrollWidth > element.clientWidth + 1,
        rowFlexWrap: row ? getComputedStyle(row).flexWrap : null,
        visibleCellsFit: [...(row?.querySelectorAll('td') ?? [])]
          .filter((cell) => getComputedStyle(cell).display !== 'none')
          .every((cell) => {
            const cellBounds = cell.getBoundingClientRect();
            return cellBounds.left >= bounds.left - 1 && cellBounds.right <= bounds.right + 1;
          }),
      };
    });
    expect(mobileLayout.rowFlexWrap).toBe('wrap');
    expect(mobileLayout.overflows).toBe(false);
    expect(mobileLayout.visibleCellsFit).toBe(true);
    await expect(scrollHint).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBeTruthy();
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(scrollHint).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBeTruthy();

    for (const column of ['visibility', 'main_ingredients']) {
      const heading = table.locator(
        `th[data-explorer-column="${column}"] .recipe-list-column-heading`,
      );
      const dimensions = await heading.evaluate((element) => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
      }));
      expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
    }

    for (const column of ['starred', 'hearted']) {
      const markerHeader = table.locator(`th[data-explorer-column="${column}"]`);
      await markerHeader.scrollIntoViewIfNeeded();
      await expect(markerHeader).toBeInViewport();
    }
    expect(
      await table.evaluate((element) => element.parentElement?.scrollLeft ?? 0),
    ).toBeGreaterThan(0);

    const publicationHeader = table.locator('th[data-explorer-column="publication"]');
    expect((await publicationHeader.boundingBox())?.width).toBeGreaterThanOrEqual(40);
    const publicationHeading = await publicationHeader
      .locator('.recipe-list-column-heading')
      .evaluate((heading) => ({
        clientWidth: heading.clientWidth,
        scrollWidth: heading.scrollWidth,
      }));
    expect(publicationHeading.scrollWidth).toBeLessThanOrEqual(publicationHeading.clientWidth);

    const makesHeader = table.locator('th[data-explorer-column="makes"]');
    await makesHeader.scrollIntoViewIfNeeded();
    const [headerBounds, handleBounds] = await Promise.all([
      makesHeader.boundingBox(),
      makesHeader.locator('[data-explorer-resize-column="makes"]').boundingBox(),
    ]);
    if (!headerBounds || !handleBounds) {
      throw new Error('Expected the Makes column and resize handle to be measurable.');
    }
    const startX = Math.min(
      handleBounds.x + handleBounds.width / 2,
      headerBounds.x + headerBounds.width - 1,
    );
    const centerY = handleBounds.y + handleBounds.height / 2;
    await page.mouse.move(startX, centerY);
    await page.mouse.down();
    await page.mouse.move(startX + 96 - headerBounds.width, centerY, { steps: 6 });
    await page.mouse.up();
    await expect
      .poll(async () => Math.round((await makesHeader.boundingBox())?.width ?? 0))
      .toBe(96);
    const makesHeading = await makesHeader
      .locator('.recipe-list-column-heading')
      .evaluate((heading) => ({
        clientWidth: heading.clientWidth,
        scrollWidth: heading.scrollWidth,
      }));
    expect(makesHeading.scrollWidth).toBeLessThanOrEqual(makesHeading.clientWidth);

    await page.setViewportSize({ width: 768, height: 900 });
    await page.getByRole('button', { name: 'Choose List columns' }).click();
    const columnOptions = page.getByRole('group', { name: 'List columns' }).locator('label');
    const selectedColumns = new Set(['Publication', 'State', 'Visibility']);
    for (const option of await columnOptions.all()) {
      const checkbox = option.locator('input[type="checkbox"]');
      if (await checkbox.isDisabled()) continue;
      const label = ((await option.textContent()) ?? '').replace('Always shown', '').trim();
      const shouldBeVisible = selectedColumns.has(label);
      if ((await checkbox.isChecked()) !== shouldBeVisible) {
        if (shouldBeVisible) {
          await checkbox.check();
        } else {
          await checkbox.uncheck();
        }
      }
    }
    await page.keyboard.press('Escape');

    const hiddenMarkerLayout = await table.evaluate((element) => {
      const visibleHeaders = [...element.querySelectorAll('thead th')].filter(
        (header) => getComputedStyle(header).display !== 'none',
      );
      const container = element.parentElement;
      return {
        visibleKeys: visibleHeaders.map((header) => header.getAttribute('data-explorer-column')),
        headerTops: visibleHeaders.map((header) => header.getBoundingClientRect().top),
        widths: Object.fromEntries(
          visibleHeaders.map((header) => [
            header.getAttribute('data-explorer-column'),
            Math.round(header.getBoundingClientRect().width),
          ]),
        ),
        scrollerClientWidth: container?.clientWidth ?? 0,
        scrollerScrollWidth: container?.scrollWidth ?? 0,
        pageClientWidth: document.documentElement.clientWidth,
        pageScrollWidth: document.documentElement.scrollWidth,
      };
    });
    expect(hiddenMarkerLayout.visibleKeys).toEqual(['name', 'publication', 'state', 'visibility']);
    expect(new Set(hiddenMarkerLayout.headerTops).size).toBe(1);
    for (const column of ['name', 'publication', 'state', 'visibility']) {
      expect(hiddenMarkerLayout.widths[column], column).toBeGreaterThanOrEqual(40);
      const heading = table.locator(
        `th[data-explorer-column="${column}"] .recipe-list-column-heading`,
      );
      const dimensions = await heading.evaluate((element) => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
      }));
      expect(dimensions.scrollWidth, column).toBeLessThanOrEqual(dimensions.clientWidth);
    }
    expect(hiddenMarkerLayout.scrollerScrollWidth).toBeLessThanOrEqual(
      hiddenMarkerLayout.scrollerClientWidth + 1,
    );
    expect(hiddenMarkerLayout.pageScrollWidth).toBeLessThanOrEqual(
      hiddenMarkerLayout.pageClientWidth,
    );
    for (const [key, label] of [
      ['score', /Rating/],
      ['starred', /Star/],
      ['hearted', /Heart/],
    ] as const) {
      await expect(table.locator(`th[data-explorer-column="${key}"]`)).toBeHidden();
      await expect(table.locator(`td[data-explorer-column="${key}"]`)).toBeHidden();
      await expect(table.getByRole('columnheader', { name: label })).toHaveCount(0);
    }

    for (const width of [760, 761]) {
      await page.setViewportSize({ width, height: 900 });
      const boundaryLayout = await table.evaluate((element) => {
        const headers = [...element.querySelectorAll('thead th')].filter(
          (header) => getComputedStyle(header).display !== 'none',
        );
        return {
          headerTops: headers.map((header) => header.getBoundingClientRect().top),
          pageClientWidth: document.documentElement.clientWidth,
          pageScrollWidth: document.documentElement.scrollWidth,
        };
      });
      expect(new Set(boundaryLayout.headerTops).size).toBe(1);
      expect(boundaryLayout.pageScrollWidth).toBeLessThanOrEqual(boundaryLayout.pageClientWidth);
    }

    await page.getByRole('button', { name: 'Choose List columns' }).click();
    await page.getByRole('checkbox', { name: 'Makes', exact: true }).check();
    await page.keyboard.press('Escape');
    await expect
      .poll(async () =>
        Math.round(
          (await table.locator('th[data-explorer-column="makes"]').boundingBox())?.width ?? 0,
        ),
      )
      .toBe(96);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find mobile Details aligns active markers with recipe titles @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const recipeName = `Mobile marker title ${randomUUID()} ${'long recipe name '.repeat(5)}`;
    const ratingOnlyRecipeName = `Grid rating only ${randomUUID()}`;
    const heartOnlyRecipeName = `Grid heart only ${randomUUID()}`;
    const twoSignalRecipeName = `Grid two signals ${randomUUID()}`;
    const recipeId = await createContractRecipe(
      request,
      config.apiUrl,
      config.anonKey,
      user.accessToken,
      {
        name: recipeName,
        state: 'tried',
        totalTime: null,
        notes: '',
        score: -3,
      },
    );
    for (const marker of ['star', 'heart'] as const) {
      await setContractRecipeMarker(
        request,
        config.apiUrl,
        config.anonKey,
        user.accessToken,
        recipeId,
        marker,
      );
    }
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: ratingOnlyRecipeName,
      state: 'tried',
      totalTime: null,
      notes: '',
      score: 2,
    });
    const heartOnlyRecipeId = await createContractRecipe(
      request,
      config.apiUrl,
      config.anonKey,
      user.accessToken,
      {
        name: heartOnlyRecipeName,
        state: 'want_to_try',
        totalTime: null,
        notes: '',
      },
    );
    await setContractRecipeMarker(
      request,
      config.apiUrl,
      config.anonKey,
      user.accessToken,
      heartOnlyRecipeId,
      'heart',
    );
    const twoSignalRecipeId = await createContractRecipe(
      request,
      config.apiUrl,
      config.anonKey,
      user.accessToken,
      {
        name: twoSignalRecipeName,
        state: 'tried',
        totalTime: null,
        notes: '',
        score: 0,
      },
    );
    await setContractRecipeMarker(
      request,
      config.apiUrl,
      config.anonKey,
      user.accessToken,
      twoSignalRecipeId,
      'star',
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await page.goto('/recipes/find?tab=search&view=details');

    const listColumnsButton = page.getByRole('button', { name: 'Choose List columns' });
    const expectColumnChooserConnected = async () => {
      const viewControls = page.locator('.recipe-explorer-view-controls');
      await expect(listColumnsButton).toBeVisible();
      await expect(viewControls).toBeVisible();
      const geometry = await page.evaluate(() => {
        const chooser = document.querySelector('.explorer-list-preferences-trigger');
        const controls = document.querySelector('.recipe-explorer-view-controls');
        if (!chooser || !controls) return null;
        const chooserBounds = chooser.getBoundingClientRect();
        const controlsBounds = controls.getBoundingClientRect();
        return {
          chooser: {
            x: chooserBounds.x,
            y: chooserBounds.y,
            width: chooserBounds.width,
          },
          controls: {
            x: controlsBounds.x,
            y: controlsBounds.y,
            width: controlsBounds.width,
          },
        };
      });
      if (!geometry) throw new Error('Expected mobile view and column control geometry.');
      expect(Math.abs(geometry.chooser.y - geometry.controls.y)).toBeLessThanOrEqual(1);
      const chooserBeforeControls =
        Math.abs(geometry.chooser.x + geometry.chooser.width - geometry.controls.x) <= 1;
      const controlsBeforeChooser =
        Math.abs(geometry.controls.x + geometry.controls.width - geometry.chooser.x) <= 1;
      expect(chooserBeforeControls || controlsBeforeChooser).toBe(true);
      await expect(listColumnsButton).toHaveCSS(
        chooserBeforeControls ? 'border-right-width' : 'border-left-width',
        '0px',
      );
    };
    const expectColumnPopoverWithinViewport = async () => {
      await listColumnsButton.click();
      const popover = page.locator('.explorer-list-preferences-popover');
      await expect(popover).toBeVisible();
      const [bounds, viewportWidth] = await Promise.all([
        popover.boundingBox(),
        page.evaluate(() => document.documentElement.clientWidth),
      ]);
      if (!bounds) throw new Error('Expected the Find List columns chooser to be measurable.');
      expect(bounds.x).toBeGreaterThanOrEqual(8);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewportWidth - 8);
      await page.keyboard.press('Escape');
    };

    await expect(listColumnsButton).toHaveCSS('width', '40px');
    await expect(listColumnsButton).toHaveCSS('height', '40px');
    await expectColumnChooserConnected();
    await page.addStyleTag({ content: 'html { scrollbar-gutter: stable; }' });
    await page.setViewportSize({ width: 300, height: 675 });
    await expectColumnPopoverWithinViewport();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('tab', { name: 'Query' }).click();
    await expect(page.locator('.recipe-marker-filters')).toHaveCount(0);
    await expect(listColumnsButton).toHaveCSS('width', '40px');
    await expect(listColumnsButton).toHaveCSS('height', '40px');
    await expectColumnChooserConnected();
    await page.getByRole('tab', { name: 'Search' }).click();
    await expect(page.locator('.recipe-marker-filters')).toBeVisible();

    const table = page.locator('.find-recipes-list');
    const row = table.locator('tbody tr').filter({ hasText: recipeName });
    await expect(row).toHaveCount(1);
    await expect(row.locator('td[data-explorer-column="score"]')).toBeHidden();
    const titleBounds = await row.locator('.find-recipes-mobile-title').boundingBox();
    const titleRowBounds = await row.locator('.mobile-details-title-row').boundingBox();
    const markerGroupBounds = await row.locator('.mobile-details-title-markers').boundingBox();
    const starStampBounds = await row
      .locator(
        '.mobile-details-title-markers [data-explorer-column="starred"] .recipe-marker-stamp',
      )
      .boundingBox();
    const heartStampBounds = await row
      .locator(
        '.mobile-details-title-markers [data-explorer-column="hearted"] .recipe-marker-stamp',
      )
      .boundingBox();
    const mobileRating = row.locator('.mobile-details-title-rating');
    const ratingBounds = await mobileRating.boundingBox();
    const ratingTextBounds = await mobileRating
      .locator(':scope > span:not(.visually-hidden)')
      .boundingBox();
    const starIconBounds = await row
      .locator(
        '.mobile-details-title-markers [data-explorer-column="starred"] .recipe-marker-stamp svg',
      )
      .boundingBox();
    const heartIconBounds = await row
      .locator(
        '.mobile-details-title-markers [data-explorer-column="hearted"] .recipe-marker-stamp svg',
      )
      .boundingBox();
    const metadataBounds = await row.locator('.find-recipes-mobile-metadata').boundingBox();
    const titleOverflow = await row.locator('.find-recipes-mobile-title').evaluate((element) => ({
      clientWidth: element.clientWidth,
      overflow: getComputedStyle(element).overflow,
      scrollWidth: element.scrollWidth,
      textOverflow: getComputedStyle(element).textOverflow,
    }));
    const viewControlsBounds = await page.locator('.recipe-explorer-view-controls').boundingBox();
    const markerFiltersBounds = await page.locator('.recipe-marker-filters').boundingBox();
    const starFilterBounds = await page
      .getByRole('button', { name: 'Filter recipes by Star' })
      .boundingBox();
    const rowBounds = await row.boundingBox();

    await expect(row.locator('.mobile-details-title-markers')).toBeVisible();
    await expect(mobileRating.locator('.visually-hidden')).toHaveText('Rating ');
    await expect(mobileRating.locator('.recipe-score-negative')).toHaveText('-3');
    await expect(mobileRating.locator('.recipe-score-negative')).toHaveCSS(
      'color',
      'rgb(180, 62, 50)',
    );
    await expect(row.locator('.find-recipes-mobile-metadata')).not.toContainText('Rating');
    await expect(row.locator('.find-recipes-mobile-metadata .recipe-marker-stamp')).toHaveCount(0);
    await expect(row.locator('td[data-explorer-column="starred"]')).toBeHidden();
    await expect(row.locator('td[data-explorer-column="hearted"]')).toBeHidden();
    expect(titleBounds).not.toBeNull();
    expect(titleRowBounds).not.toBeNull();
    expect(titleOverflow.scrollWidth).toBeGreaterThan(titleOverflow.clientWidth);
    expect(titleOverflow.overflow).toBe('hidden');
    expect(titleOverflow.textOverflow).toBe('ellipsis');
    expect(markerGroupBounds).not.toBeNull();
    expect(ratingBounds).not.toBeNull();
    expect(ratingTextBounds).not.toBeNull();
    expect(starStampBounds).not.toBeNull();
    expect(heartStampBounds).not.toBeNull();
    expect(starIconBounds).not.toBeNull();
    expect(heartIconBounds).not.toBeNull();
    expect(metadataBounds).not.toBeNull();
    expect(viewControlsBounds).not.toBeNull();
    expect(markerFiltersBounds).not.toBeNull();
    expect(starFilterBounds).not.toBeNull();
    expect(rowBounds).not.toBeNull();
    if (
      !titleBounds ||
      !titleRowBounds ||
      !markerGroupBounds ||
      !ratingBounds ||
      !ratingTextBounds ||
      !starStampBounds ||
      !heartStampBounds ||
      !starIconBounds ||
      !heartIconBounds ||
      !metadataBounds ||
      !viewControlsBounds ||
      !markerFiltersBounds ||
      !starFilterBounds ||
      !rowBounds
    ) {
      throw new Error('Expected mobile Find title, marker, metadata, and toolbar geometry.');
    }
    const titleCenterY = titleBounds.y + titleBounds.height / 2;
    const starCenterY = starStampBounds.y + starStampBounds.height / 2;
    const heartCenterY = heartStampBounds.y + heartStampBounds.height / 2;
    const ratingCenterY = ratingBounds.y + ratingBounds.height / 2;
    expect(Math.abs(titleCenterY - ratingCenterY)).toBeLessThanOrEqual(1);
    expect(Math.abs(titleCenterY - starCenterY)).toBeLessThanOrEqual(1);
    expect(Math.abs(titleCenterY - heartCenterY)).toBeLessThanOrEqual(1);
    expect(
      Math.abs(titleCenterY - (starIconBounds.y + starIconBounds.height / 2) - 2),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(titleCenterY - (heartIconBounds.y + heartIconBounds.height / 2) - 2),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(
        starIconBounds.x -
          ratingTextBounds.x -
          ratingTextBounds.width -
          (heartIconBounds.x - starIconBounds.x - starIconBounds.width),
      ),
    ).toBeLessThanOrEqual(1);
    expect(starStampBounds.x + starStampBounds.width).toBeLessThan(heartStampBounds.x);
    expect(ratingBounds.x + ratingBounds.width).toBeLessThan(starStampBounds.x);
    expect(heartStampBounds.x + heartStampBounds.width).toBeLessThanOrEqual(
      titleRowBounds.x + titleRowBounds.width - 7,
    );
    expect(
      Math.abs(
        markerGroupBounds.x + markerGroupBounds.width - (titleRowBounds.x + titleRowBounds.width),
      ),
    ).toBeLessThanOrEqual(1);
    expect(metadataBounds.y).toBeGreaterThanOrEqual(titleRowBounds.y + titleRowBounds.height);
    expect(
      Math.abs(
        markerFiltersBounds.y +
          markerFiltersBounds.height / 2 -
          (viewControlsBounds.y + viewControlsBounds.height / 2),
      ),
    ).toBeLessThanOrEqual(1);
    expect(markerFiltersBounds.x + markerFiltersBounds.width).toBeLessThanOrEqual(
      viewControlsBounds.x,
    );
    expect(starFilterBounds.width).toBe(40);
    expect(starFilterBounds.height).toBe(40);
    expect(
      Math.abs(titleRowBounds.x + titleRowBounds.width - (rowBounds.x + rowBounds.width)),
    ).toBeLessThanOrEqual(1);

    await page.getByRole('tab', { name: 'Query' }).click();
    await expect(row.locator('.mobile-details-title-rating .recipe-score-negative')).toHaveText(
      '-3',
    );
    await expect(page.locator('.recipe-marker-filters')).toHaveCount(0);
    const queryTitleBounds = await row.locator('.mobile-details-title-text').boundingBox();
    const queryRatingBounds = await row.locator('.mobile-details-title-rating').boundingBox();
    const queryStarBounds = await row
      .locator(
        '.mobile-details-title-markers [data-explorer-column="starred"] .recipe-marker-stamp',
      )
      .boundingBox();
    const queryHeartBounds = await row
      .locator(
        '.mobile-details-title-markers [data-explorer-column="hearted"] .recipe-marker-stamp',
      )
      .boundingBox();
    const queryRatingTextBounds = await row
      .locator('.mobile-details-title-rating > span:not(.visually-hidden)')
      .boundingBox();
    const queryStarIconBounds = await row
      .locator(
        '.mobile-details-title-markers [data-explorer-column="starred"] .recipe-marker-stamp svg',
      )
      .boundingBox();
    const queryHeartIconBounds = await row
      .locator(
        '.mobile-details-title-markers [data-explorer-column="hearted"] .recipe-marker-stamp svg',
      )
      .boundingBox();
    expect(queryTitleBounds).not.toBeNull();
    expect(queryRatingBounds).not.toBeNull();
    expect(queryStarBounds).not.toBeNull();
    expect(queryHeartBounds).not.toBeNull();
    expect(queryRatingTextBounds).not.toBeNull();
    expect(queryStarIconBounds).not.toBeNull();
    expect(queryHeartIconBounds).not.toBeNull();
    if (
      !queryTitleBounds ||
      !queryRatingBounds ||
      !queryStarBounds ||
      !queryHeartBounds ||
      !queryRatingTextBounds ||
      !queryStarIconBounds ||
      !queryHeartIconBounds
    ) {
      throw new Error('Expected mobile Query Details title, Rating, and marker geometry.');
    }
    const queryTitleCenterY = queryTitleBounds.y + queryTitleBounds.height / 2;
    expect(
      Math.abs(queryTitleCenterY - (queryRatingBounds.y + queryRatingBounds.height / 2)),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(queryTitleCenterY - (queryStarBounds.y + queryStarBounds.height / 2)),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(queryTitleCenterY - (queryHeartBounds.y + queryHeartBounds.height / 2)),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(queryTitleCenterY - (queryStarIconBounds.y + queryStarIconBounds.height / 2) - 2),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(queryTitleCenterY - (queryHeartIconBounds.y + queryHeartIconBounds.height / 2) - 2),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(
        queryStarIconBounds.x -
          queryRatingTextBounds.x -
          queryRatingTextBounds.width -
          (queryHeartIconBounds.x - queryStarIconBounds.x - queryStarIconBounds.width),
      ),
    ).toBeLessThanOrEqual(1);

    for (const tab of ['search', 'query'] as const) {
      for (const viewport of [
        { width: 1280, height: 900 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(viewport);
        await page.goto(`/recipes/find?tab=${tab}&view=grid`);
        const gridPillFixtures = [
          { name: recipeName, markerCount: 2, hasRating: true },
          ...(tab === 'search' && viewport.width === 390
            ? [
                { name: ratingOnlyRecipeName, markerCount: 0, hasRating: true },
                { name: heartOnlyRecipeName, markerCount: 1, hasRating: false },
                { name: twoSignalRecipeName, markerCount: 1, hasRating: true },
              ]
            : []),
        ];
        for (const fixture of gridPillFixtures) {
          const card = page.locator('.find-recipes-grid li').filter({ hasText: fixture.name });
          const gridStack = card.locator('.recipe-grid-marker-indicators');
          const gridContent = gridStack.locator('.recipe-grid-marker-content');
          const markerStack = gridStack.locator('.recipe-marker-indicators');
          const gridRating = gridStack.locator('.recipe-grid-rating-indicator');
          await expect(card).toHaveCount(1);
          await expect(card).toHaveAttribute('data-stripe-cell', /^(odd|even)$/);
          await expect(gridStack).toBeVisible();
          await expect(gridStack).toHaveCSS('border-radius', '9999px');
          await expect(gridStack).toHaveCSS('min-height', '32px');
          await expect(gridStack).toHaveCSS('min-width', '32px');
          await expect(card.locator('.find-recipes-grid-metadata')).not.toContainText('Rating');
          await expect(markerStack.locator('svg')).toHaveCount(fixture.markerCount);
          await expect(gridRating).toHaveCount(fixture.hasRating ? 1 : 0);
          const [gridStackBounds, gridContentBounds] = await Promise.all([
            gridStack.boundingBox(),
            gridContent.boundingBox(),
          ]);
          const gridRatingBounds = fixture.hasRating ? await gridRating.boundingBox() : null;
          expect(gridStackBounds).not.toBeNull();
          expect(gridContentBounds).not.toBeNull();
          if (!gridStackBounds || !gridContentBounds) {
            throw new Error('Expected the Grid pill and its content to have measurable bounds.');
          }
          const [pillBackground, cardBackground] = await Promise.all([
            gridStack.evaluate((element) => getComputedStyle(element).backgroundColor),
            card.evaluate((element) => getComputedStyle(element).backgroundColor),
          ]);
          expect(pillBackground).not.toBe('rgba(0, 0, 0, 0)');
          expect(pillBackground).toBe(cardBackground);
          expect(gridStackBounds.width).toBe(32);
          expect(gridStackBounds.height).toBeGreaterThanOrEqual(32);
          expect(gridStackBounds.height).toBeCloseTo(gridContentBounds.height + 8, 0);
          expect(
            Math.abs(
              gridStackBounds.y +
                gridStackBounds.height / 2 -
                (gridContentBounds.y + gridContentBounds.height / 2),
            ),
          ).toBeLessThanOrEqual(1);
          expect(gridContentBounds.width).toBe(24);
          const signalBounds = await gridContent
            .locator('svg, .recipe-grid-rating-indicator')
            .evaluateAll((signals) =>
              signals.map((signal) => {
                const bounds = signal.getBoundingClientRect();
                return { y: bounds.y, height: bounds.height };
              }),
            );
          expect(signalBounds).toHaveLength(fixture.markerCount + (fixture.hasRating ? 1 : 0));
          expect(signalBounds.every(({ height }) => height === 16)).toBe(true);
          for (const [index, signal] of signalBounds.entries()) {
            const previousSignal = signalBounds[index - 1];
            if (previousSignal) {
              expect(signal.y - previousSignal.y).toBeCloseTo(21, 0);
            }
          }
          if (fixture.hasRating) {
            expect(gridRatingBounds).not.toBeNull();
            if (!gridRatingBounds) {
              throw new Error('Expected the Grid Rating to have measurable bounds.');
            }
            await expect(gridRating).toHaveCSS('width', '24px');
            await expect(gridRating).toHaveCSS('height', '16px');
          }
          if (fixture.name === recipeName) {
            await expect(markerStack).toHaveAttribute('aria-label', 'Starred, Hearted');
            await expect(gridRating.locator('.visually-hidden')).toHaveText('Rating ');
            await expect(gridRating).toHaveClass(/recipe-score-negative/);
            await expect(gridRating).toContainText('-3');
            await expect(gridRating).toHaveCSS('color', 'rgb(180, 62, 50)');
            expect(gridRatingBounds).not.toBeNull();
            if (!gridRatingBounds) {
              throw new Error('Expected the negative Grid Rating to have measurable bounds.');
            }
            const markerStackBounds = await markerStack.boundingBox();
            expect(markerStackBounds).not.toBeNull();
            if (!markerStackBounds) {
              throw new Error('Expected the Grid markers to have measurable bounds.');
            }
            expect(gridStackBounds.y).toBeLessThan(markerStackBounds.y);
            expect(gridStackBounds.y + gridStackBounds.height).toBeGreaterThan(
              markerStackBounds.y + markerStackBounds.height,
            );
            expect(gridRatingBounds.y).toBeGreaterThanOrEqual(
              markerStackBounds.y + markerStackBounds.height,
            );
          }
        }
      }
    }
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find Recipes updates mobile metadata when columns are toggled @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: 'Mobile column visibility recipe',
      state: 'want_to_try',
      totalTime: 20,
      notes: '',
    });

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/publications$/);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/recipes/find?sort=name&direction=asc&page=1&view=details');
    await expect(page.locator('.explorer-list-preferences-toolbar')).toHaveAttribute(
      'data-find-hand',
      'right',
    );

    const recipeRow = page
      .locator('.find-recipes-list tbody tr')
      .filter({ has: page.getByRole('link', { name: 'Mobile column visibility recipe' }) });
    const metadata = recipeRow.locator('.find-recipes-mobile-metadata');
    const stateSegment = metadata.locator('[data-explorer-column="state"]');
    const stateOption = page.getByRole('checkbox', { name: 'State', exact: true });
    const totalTimeOption = page.getByRole('checkbox', { name: 'Total Time', exact: true });
    const columnsButton = page.getByRole('button', { name: 'Choose List columns' });

    await columnsButton.click();
    await stateOption.check();
    await totalTimeOption.check();
    await expect(stateSegment).toBeVisible();
    await expect
      .poll(() => metadata.evaluate((element) => (element as HTMLElement).textContent?.trim()))
      .toBe('Recipe Tin ~ Want to try ~ 20 min');
    await stateOption.uncheck();
    await expect(stateSegment).toBeHidden();
    await expect
      .poll(() => metadata.evaluate((element) => (element as HTMLElement).textContent?.trim()))
      .toBe('Recipe Tin ~ 20 min');
    await stateOption.check();
    await expect(stateSegment).toBeVisible();
    await expect
      .poll(() => metadata.evaluate((element) => (element as HTMLElement).textContent?.trim()))
      .toBe('Recipe Tin ~ Want to try ~ 20 min');
    await page.keyboard.press('Escape');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find mobile column filter stays open while scrolling its values @e2e', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    for (let index = 1; index <= 10; index += 1) {
      await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
        name: `Scrollable column facet ${String(index).padStart(2, '0')}`,
        state: 'want_to_try',
        totalTime: null,
        notes: '',
      });
    }

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/publications$/);
    await page.setViewportSize({ width: 390, height: 576 });
    await page.goto('/recipes/find?view=details');

    const filterButton = page.getByRole('button', { name: 'Filter Name' });
    await expect(filterButton).toBeVisible();
    await filterButton.click();
    const values = page.getByRole('group', { name: 'Name values' });
    await expect(values).toBeVisible();
    const popover = page.locator('.recipe-column-filter-popover');
    const deselectAll = popover.getByRole('button', { name: 'Deselect all' });
    const apply = popover.getByRole('button', { name: 'Apply', exact: true });
    await expect(deselectAll).toBeVisible();
    await expect(apply).toBeVisible();
    const [popoverBounds, deselectAllBounds, applyBounds, popoverScrollMetrics] = await Promise.all(
      [
        popover.boundingBox(),
        deselectAll.boundingBox(),
        apply.boundingBox(),
        popover.evaluate((element) => {
          const menu = element as HTMLElement;
          return { clientHeight: menu.clientHeight, scrollHeight: menu.scrollHeight };
        }),
      ],
    );
    if (!popoverBounds || !deselectAllBounds || !applyBounds) {
      throw new Error('The mobile column-filter actions should be measurable.');
    }
    expect(Math.abs(deselectAllBounds.y - applyBounds.y)).toBeLessThanOrEqual(1);
    expect(deselectAllBounds.x + deselectAllBounds.width).toBeLessThanOrEqual(applyBounds.x);
    expect(popoverScrollMetrics.scrollHeight).toBeLessThanOrEqual(
      popoverScrollMetrics.clientHeight + 1,
    );
    expect(applyBounds.y).toBeGreaterThanOrEqual(popoverBounds.y);
    expect(applyBounds.y + applyBounds.height).toBeLessThanOrEqual(
      popoverBounds.y + popoverBounds.height + 1,
    );
    expect(applyBounds.y + applyBounds.height).toBeLessThanOrEqual(576);
    const initialScrollMetrics = await values.evaluate((element) => {
      const list = element as HTMLElement;
      return { clientHeight: list.clientHeight, scrollHeight: list.scrollHeight };
    });
    expect(initialScrollMetrics.scrollHeight).toBeGreaterThan(initialScrollMetrics.clientHeight);

    const valuesBounds = await values.boundingBox();
    if (!valuesBounds) {
      throw new Error('The mobile column-filter values should be measurable.');
    }
    await page.mouse.move(
      valuesBounds.x + valuesBounds.width / 2,
      valuesBounds.y + valuesBounds.height / 2,
    );
    await page.mouse.wheel(0, 180);
    await expect
      .poll(() => values.evaluate((element) => (element as HTMLElement).scrollTop))
      .toBeGreaterThan(0);
    await expect(page.locator('.recipe-column-filter-popover')).toBeVisible();
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find mobile column filters use a picker and Clear all preserves search @e2e', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const searchTerm = `mobile filter ${randomUUID().replaceAll('-', '').slice(0, 8)}`;
    const selectedRecipeName = `${searchTerm} target`;
    const otherRecipeName = `${searchTerm} other`;
    const formatIngredientName = (value: string) =>
      value.replace(/\b[a-z]/gu, (letter) => letter.toUpperCase());
    const targetIngredient = formatIngredientName(`${searchTerm} target ingredient`);
    const otherIngredient = formatIngredientName(`${searchTerm} other ingredient`);
    for (const [name, ingredient] of [
      [selectedRecipeName, targetIngredient],
      [otherRecipeName, otherIngredient],
    ]) {
      await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
        name,
        state: 'want_to_try',
        totalTime: null,
        notes: '',
        ingredients: [ingredient],
        mainIngredients: [ingredient],
      });
    }

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/publications$/);
    await page.setViewportSize({ width: 390, height: 844 });
    const params = new URLSearchParams({
      q: searchTerm,
      sort: 'name',
      direction: 'asc',
      page: '1',
      view: 'details',
    });
    await page.goto(`/recipes/find?${params}`);

    const filters = page.getByRole('navigation', { name: 'Filter recipe columns' });
    const columnPicker = filters.getByRole('combobox', { name: 'Column to filter' });
    const clearAll = page.getByRole('button', { name: 'Clear all filters' });
    const filterButton = filters.getByRole('button', { name: 'Filter Name' });
    const targetLink = page.getByRole('link', { name: selectedRecipeName });
    const otherLink = page.getByRole('link', { name: otherRecipeName });
    await expect(targetLink).toBeVisible();
    await expect(otherLink).toBeVisible();
    await expect(clearAll).toHaveCount(0);
    await expect(columnPicker).toBeVisible();

    const [controlRowBounds, filterButtonBounds, pickerBounds] = await Promise.all([
      filters.locator('.find-recipes-mobile-filter-controls').boundingBox(),
      filterButton.boundingBox(),
      columnPicker.boundingBox(),
    ]);
    expect(controlRowBounds).not.toBeNull();
    expect(filterButtonBounds).not.toBeNull();
    expect(pickerBounds).not.toBeNull();
    if (!controlRowBounds || !filterButtonBounds || !pickerBounds) {
      throw new Error('Expected the mobile filter controls to have measurable bounds.');
    }
    const controlCenters = [filterButtonBounds, pickerBounds].map(
      ({ y, height }) => y + height / 2,
    );
    expect(Math.max(...controlCenters) - Math.min(...controlCenters)).toBeLessThanOrEqual(1);
    expect(filterButtonBounds.x + filterButtonBounds.width).toBeLessThanOrEqual(pickerBounds.x);
    expect(pickerBounds.x + pickerBounds.width).toBeLessThanOrEqual(
      controlRowBounds.x + controlRowBounds.width + 1,
    );

    await filterButton.click();
    const nameValues = page.getByRole('group', { name: 'Name values' });
    await expect(nameValues.getByRole('checkbox', { name: selectedRecipeName })).toBeVisible();
    await filters.getByRole('button', { name: 'Deselect all' }).click();
    await nameValues.getByRole('checkbox', { name: selectedRecipeName }).check();
    await filters.getByRole('button', { name: 'Apply', exact: true }).click();

    await expect(targetLink).toBeVisible();
    await expect(otherLink).toHaveCount(0);

    await expect(clearAll).toBeVisible();
    const mobileFilterControls = filters.locator('.find-recipes-mobile-filter-controls');
    const mobileColumnPicklist = filters.locator('.find-recipes-mobile-filter-picklist');
    const [activeFilterRowBounds, mobileClearBounds, mobileFilterButtonBounds] = await Promise.all([
      mobileFilterControls.boundingBox(),
      clearAll.boundingBox(),
      page.locator('.find-recipes-mobile-filters .recipe-column-filter-trigger').boundingBox(),
    ]);
    if (!activeFilterRowBounds || !mobileClearBounds || !mobileFilterButtonBounds) {
      throw new Error('The active mobile Details clear action should be measurable.');
    }
    expect(mobileClearBounds.height).toBe(mobileFilterButtonBounds.height);
    await expect(clearAll).toHaveCSS(
      'border-top-color',
      await mobileColumnPicklist.evaluate((picklist) => getComputedStyle(picklist).borderTopColor),
    );
    expect(mobileClearBounds.x).toBeGreaterThan(activeFilterRowBounds.x);
    expect(mobileClearBounds.x + mobileClearBounds.width).toBeLessThanOrEqual(
      activeFilterRowBounds.x + activeFilterRowBounds.width + 1,
    );
    const listUrl = new URL(page.url());
    listUrl.searchParams.set('view', 'list');
    await page.goto(listUrl.toString());
    await expect(clearAll).toBeVisible();
    await expect(clearAll).toHaveCSS('height', '40px');
    await expect(page.locator('.recipe-explorer-view-controls button').first()).toHaveCSS(
      'height',
      '40px',
    );
    const gridUrl = new URL(page.url());
    gridUrl.searchParams.set('view', 'grid');
    await page.goto(gridUrl.toString());
    await expect(clearAll).toBeVisible();
    await expect(clearAll).toHaveCSS('height', '40px');
    await clearAll.click();

    await expect(targetLink).toBeVisible();
    await expect(otherLink).toBeVisible();
    const clearedUrl = new URL(page.url());
    expect(clearedUrl.searchParams.get('q')).toBe(searchTerm);
    expect(clearedUrl.searchParams.has('column_name')).toBe(false);
    expect(clearedUrl.searchParams.get('view')).toBe('grid');
    await expect(clearAll).toHaveCount(0);
    const detailsUrl = new URL(page.url());
    detailsUrl.searchParams.set('view', 'details');
    await page.goto(detailsUrl.toString());

    await page.getByRole('button', { name: 'Choose List columns' }).click();
    await page.getByRole('checkbox', { name: 'Main Ingredients', exact: true }).check();
    await page.keyboard.press('Escape');
    await columnPicker.click();
    const mainIngredientsOption = page.getByRole('option', {
      name: 'Main Ingredients',
      exact: true,
    });
    await expect(mainIngredientsOption).toBeVisible();
    await mainIngredientsOption.click();
    const mainIngredientsFilter = filters.getByRole('button', {
      name: 'Filter Main Ingredients',
    });
    await mainIngredientsFilter.click();
    const mainIngredientsValues = page.getByRole('group', {
      name: 'Main Ingredients values',
    });
    await expect(
      mainIngredientsValues.getByRole('checkbox', { name: targetIngredient, exact: true }),
    ).toBeVisible();
    await filters.getByRole('button', { name: 'Deselect all' }).click();
    await mainIngredientsValues
      .getByRole('checkbox', { name: targetIngredient, exact: true })
      .check();
    await filters.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(targetLink).toBeVisible();
    await expect(otherLink).toHaveCount(0);
    expect(new URL(page.url()).searchParams.getAll('column_main_ingredients')).toContain(
      targetIngredient,
    );
    await page.reload();
    await expect(targetLink).toBeVisible();
    await expect(otherLink).toHaveCount(0);
    await expect(clearAll).toBeEnabled();
    await Promise.all([
      page.waitForURL((url) => !url.searchParams.has('column_main_ingredients')),
      clearAll.click(),
    ]);
    await expect(targetLink).toBeVisible();
    await expect(otherLink).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 900 });
    const scoreFilter = JSON.stringify({ field: 'score', operator: 'greater_than', value: 1 });
    const desktopParams = new URLSearchParams({
      filter: scoreFilter,
      tab: 'query',
      sort: 'name',
      direction: 'asc',
      view: 'grid',
    });
    await page.goto(`/recipes/find?${desktopParams}`);
    await expect(clearAll).toBeVisible();
    await expect(clearAll).toHaveCSS('height', '40px');
    const toolbar = page.locator('.explorer-list-preferences-toolbar');
    const [toolbarBounds, clearBounds] = await Promise.all([
      toolbar.boundingBox(),
      clearAll.boundingBox(),
    ]);
    if (!toolbarBounds || !clearBounds) {
      throw new Error('The desktop clear-filter action should be measurable.');
    }
    expect(
      Math.abs(clearBounds.x + clearBounds.width - toolbarBounds.x - toolbarBounds.width),
    ).toBeLessThanOrEqual(1);
    await clearAll.hover();
    await expect(clearAll).toHaveCSS('background-color', 'rgb(237, 244, 233)');
    await expect(clearAll).toHaveCSS('color', 'rgb(56, 96, 68)');
    await Promise.all([
      page.waitForURL((url) => !url.searchParams.has('filter')),
      clearAll.click(),
    ]);
    const clearedDesktopUrl = new URL(page.url());
    expect(clearedDesktopUrl.searchParams.has('filter')).toBe(false);
    expect(clearedDesktopUrl.searchParams.get('tab')).toBe('query');
    expect(clearedDesktopUrl.searchParams.get('view')).toBe('grid');
    await expect(clearAll).toHaveCount(0);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('List column preferences do not change recipe Grid cards @e2e', async ({ page, request }) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const missingKeyWarnings: string[] = [];
  page.on('console', (message) => {
    if (
      message.type() === 'error' &&
      message.text().includes('Each child in a list should have a unique "key" prop')
    ) {
      missingKeyWarnings.push(message.text());
    }
  });

  try {
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: 'Grid preference isolation recipe',
      state: 'tried',
      totalTime: 20,
      notes: '',
    });

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/publications$/);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/recipes/find?view=details');

    const nameResizeHandle = page.locator(
      '.find-recipes-list [data-explorer-resize-column="name"]',
    );
    await expect(nameResizeHandle).toBeVisible();
    await expect(nameResizeHandle).toHaveAttribute('aria-hidden', 'true');
    expect(await nameResizeHandle.evaluate((element) => (element as HTMLElement).tabIndex)).toBe(
      -1,
    );

    const cards = page.locator('.find-recipes-grid li');
    const metadata = cards.locator('.find-recipes-grid-metadata');
    await page.getByRole('button', { name: 'Switch to List view' }).click();
    await page.getByRole('button', { name: 'Switch to Grid view' }).click();
    await expect(cards).toHaveCount(1);
    await expect(metadata.locator('.find-recipes-grid-find-publication')).toHaveText('Recipe Tin');
    await expect(metadata.locator('.find-recipes-grid-state')).toHaveText('Tried');
    await expect(metadata.locator('.find-recipes-grid-find-time')).toHaveText('20 min');
    await expect(metadata).toHaveCSS('color', 'rgb(36, 40, 32)');

    await page.getByRole('button', { name: 'Switch to Details view' }).click();
    await page.getByRole('button', { name: 'Choose List columns' }).click();
    await page.getByRole('checkbox', { name: 'Publication', exact: true }).uncheck();
    await page.getByRole('checkbox', { name: 'State', exact: true }).uncheck();
    await page.getByRole('checkbox', { name: 'Total Time', exact: true }).uncheck();
    await expect(page.locator('.explorer-list-preferences')).toHaveAttribute(
      'data-visible-columns',
      'name visibility score starred hearted',
    );

    await page.getByRole('button', { name: 'Switch to List view' }).click();
    await page.getByRole('button', { name: 'Switch to Grid view' }).click();
    await expect(cards).toHaveCount(1);
    await expect(metadata.locator('.find-recipes-grid-find-publication')).toHaveText('Recipe Tin');
    await expect(metadata.locator('.find-recipes-grid-state')).toHaveText('Tried');
    await expect(metadata.locator('.find-recipes-grid-find-time')).toHaveText('20 min');

    const tinResponse = await request.get(
      `${config.apiUrl}/rest/v1/publications?select=id&publication_type=eq.collection`,
      {
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
        },
      },
    );
    expect(tinResponse.ok(), await tinResponse.text()).toBeTruthy();
    const [{ id: tinId }] = (await tinResponse.json()) as { id: string }[];
    await page.goto(`/publications/${tinId}?view=grid`);
    const tinMetadata = page.locator('.find-recipes-grid-metadata').first();
    await expect(tinMetadata.locator('.find-recipes-grid-state')).toHaveText('Tried');
    await expect(tinMetadata).toContainText('20 min');
    await expect(tinMetadata).toHaveCSS('color', 'rgb(36, 40, 32)');
    expect(missingKeyWarnings).toEqual([]);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find Grid appends recipes near the end and retries failed batches @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const prefix = `Find Grid sizing ${randomUUID()}`;
  const filter = encodeURIComponent(
    JSON.stringify({ field: 'name', operator: 'contains', value: prefix }),
  );
  const findUrl = `/recipes/find?tab=query&query_submitted=1&filter=${filter}&sort=name&direction=asc&view=grid&page=4&grid_size=10`;
  const requests: { offset: number; pageSize: number }[] = [];
  let failNextBatch = true;

  try {
    const unauthenticatedResponse = await request.post('/api/find-recipes/grid', { data: {} });
    expect(unauthenticatedResponse.status()).toBe(401);

    for (let index = 1; index <= 12; index += 1) {
      await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
        name: `${prefix} ${String(index).padStart(2, '0')}`,
        state: 'tried',
        totalTime: null,
        notes: '',
      });
    }

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/publications$/);

    page.on('request', (browserRequest) => {
      if (
        browserRequest.url().endsWith('/api/find-recipes/grid') &&
        browserRequest.method() === 'POST'
      ) {
        const body = browserRequest.postDataJSON() as { offset: number; pageSize: number };
        requests.push({ offset: body.offset, pageSize: body.pageSize });
      }
    });
    await page.route('**/api/find-recipes/grid', async (route) => {
      const body = route.request().postDataJSON() as { offset: number };
      if (body.offset > 0 && failNextBatch) {
        failNextBatch = false;
        await new Promise((resolve) => setTimeout(resolve, 600));
        await route.fulfill({ status: 503, body: 'Temporary failure' });
        return;
      }
      await route.continue();
    });

    await page.setViewportSize({ width: 390, height: 844 });
    const gridResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/find-recipes/grid') && response.request().method() === 'POST',
    );
    await page.goto(findUrl);
    const response = await gridResponse;
    expect(response.ok(), await response.text()).toBeTruthy();

    const cards = page.locator('.find-recipes-grid li');
    await expect(page.getByText('12 recipes found')).toBeVisible();
    await expect(cards).toHaveCount(10);
    await expect(page.locator('.find-recipes-pagination')).toHaveCount(0);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toEqual({ offset: 0, pageSize: 10 });
    const initialRequestSize = await page
      .locator('[data-find-grid-measurement]')
      .evaluate((element) => {
        const { top, width } = element.getBoundingClientRect();
        const columns = Math.floor((width + 12) / (220 + 12));
        const rows = Math.floor((Math.max(0, window.innerHeight - Math.max(0, top)) + 12) / 246);
        return Math.min(100, Math.max(10, columns * rows));
      });
    expect(requests[0]?.pageSize).toBe(initialRequestSize);

    await page.setViewportSize({ width: 400, height: 850 });
    await page.waitForTimeout(400);
    await expect(cards).toHaveCount(10);
    expect(requests).toHaveLength(1);

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect.poll(() => requests.length).toBe(2);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(50);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(50);
    expect(requests).toHaveLength(2);
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    await expect(cards).toHaveCount(10);
    expect(
      (await new AxeBuilder({ page }).include('.find-recipes-grid-loading').analyze()).violations,
    ).toEqual([]);
    expect(requests[1]).toEqual({ offset: 10, pageSize: 10 });
    await page.waitForTimeout(400);
    expect(requests).toHaveLength(2);
    await page.setViewportSize({ width: 1920, height: 1800 });
    await page.waitForTimeout(400);
    expect(requests).toHaveLength(2);
    await page.getByRole('button', { name: 'Retry' }).focus();
    await expect(page.getByRole('button', { name: 'Retry' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(cards).toHaveCount(12);
    expect(requests).toHaveLength(3);
    expect(requests[2]?.offset).toBe(10);
    expect(requests[2]?.pageSize).toBeGreaterThan(10);
    await expect(cards.first()).toContainText(`${prefix} 01`);
    await expect(cards.last()).toContainText(`${prefix} 12`);
    await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);
    await expect(page.getByText('All recipes loaded.')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.waitForTimeout(350);
    expect(requests).toHaveLength(3);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    await page.getByRole('link', { name: 'Sort descending' }).click();
    await expect(cards).toHaveCount(10);
    await expect(cards.first()).toContainText(`${prefix} 12`);
    await expect.poll(() => requests.length).toBe(4);
    expect(requests[3]).toEqual({ offset: 0, pageSize: 10 });
    await cards.last().scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await cards.last().getByRole('link').click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]+$/u);
    await page.goBack();
    await expect(cards).toHaveCount(10);
    await expect(cards.first()).toContainText(`${prefix} 12`);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.getByRole('button', { name: 'Load more' }).evaluate((button: HTMLButtonElement) => {
      button.focus({ preventScroll: true });
    });
    await page.keyboard.press('Enter');
    await expect(cards).toHaveCount(12);
    const invalidOffset = await page.request.post('/api/find-recipes/grid', {
      data: {
        query: '',
        filters: [],
        sortKey: 'name',
        sortDirection: 'asc',
        offset: -1,
        pageSize: 10,
      },
    });
    expect(invalidOffset.status()).toBe(400);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Grid cards show active opinions in private desktop explorers @e2e', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(60_000);
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const headers = {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };
  const prefix = `Grid Enthusiasm ${randomUUID()}`;
  const publicationName = 'Grid Fixture';
  const enthusiasmValue = `Looking forward to sharing a memorable meal with friends and family ${prefix}`;

  try {
    const publicationResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/create_publication`,
      {
        headers,
        data: {
          p_name: publicationName,
          p_publication_type: 'book',
          p_author: null,
          p_edition: null,
          p_isbn: null,
          p_retailer_url: null,
          p_issue: null,
          p_site_url: null,
        },
      },
    );
    const publicationBody = await publicationResponse.text();
    expect(publicationResponse.ok(), publicationBody).toBeTruthy();
    const publicationId = JSON.parse(publicationBody) as string;

    const revisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_revisions?select=revision&category=eq.enthusiasm`,
      { headers },
    );
    expect(revisionResponse.ok(), await revisionResponse.text()).toBeTruthy();
    const [{ revision }] = (await revisionResponse.json()) as { revision: number }[];
    const addValueResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_recipe_picklist`,
      {
        headers,
        data: {
          p_action: 'add',
          p_category: 'enthusiasm',
          p_expected_revision: revision,
          p_value_id: null,
          p_value: enthusiasmValue,
          p_ordered_ids: [],
          p_source_ids: [],
          p_target_id: null,
          p_replacement_id: null,
          p_clear_optional: false,
        },
      },
    );
    expect(addValueResponse.ok(), await addValueResponse.text()).toBeTruthy();
    const enthusiasmRevision = (await addValueResponse.json()) as number;

    const enthusiasmUrl = new URL(`${config.apiUrl}/rest/v1/recipe_picklist_values`);
    enthusiasmUrl.searchParams.set('select', 'id');
    enthusiasmUrl.searchParams.set('category', 'eq.enthusiasm');
    enthusiasmUrl.searchParams.set('display_value', `eq.${enthusiasmValue}`);
    const enthusiasmResponse = await request.get(enthusiasmUrl.toString(), { headers });
    expect(enthusiasmResponse.ok(), await enthusiasmResponse.text()).toBeTruthy();
    const [{ id: enthusiasmId }] = (await enthusiasmResponse.json()) as { id: string }[];
    const specificOccasionUrl = new URL(`${config.apiUrl}/rest/v1/recipe_picklist_values`);
    specificOccasionUrl.searchParams.set('select', 'id');
    specificOccasionUrl.searchParams.set('category', 'eq.enthusiasm');
    specificOccasionUrl.searchParams.set('display_value', 'eq.Specific occasion');
    const specificOccasionResponse = await request.get(specificOccasionUrl.toString(), { headers });
    expect(specificOccasionResponse.ok(), await specificOccasionResponse.text()).toBeTruthy();
    const [{ id: specificOccasionId }] = (await specificOccasionResponse.json()) as {
      id: string;
    }[];
    const colorEnthusiasmResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_recipe_picklist`,
      {
        headers,
        data: {
          p_action: 'color',
          p_category: 'enthusiasm',
          p_expected_revision: enthusiasmRevision,
          p_value_id: enthusiasmId,
          p_value: 'leaf_green',
          p_ordered_ids: [],
          p_source_ids: [],
          p_target_id: null,
          p_replacement_id: null,
          p_clear_optional: false,
        },
      },
    );
    expect(colorEnthusiasmResponse.ok(), await colorEnthusiasmResponse.text()).toBeTruthy();

    const favoriteUrl = new URL(`${config.apiUrl}/rest/v1/recipe_picklist_values`);
    favoriteUrl.searchParams.set('select', 'id');
    favoriteUrl.searchParams.set('category', 'eq.verdict');
    favoriteUrl.searchParams.set('display_value', 'eq.Favorite');
    const favoriteResponse = await request.get(favoriteUrl.toString(), { headers });
    expect(favoriteResponse.ok(), await favoriteResponse.text()).toBeTruthy();
    const [{ id: favoriteId }] = (await favoriteResponse.json()) as { id: string }[];
    const verdictRevisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_revisions?select=revision&category=eq.verdict`,
      { headers },
    );
    expect(verdictRevisionResponse.ok(), await verdictRevisionResponse.text()).toBeTruthy();
    const [{ revision: verdictRevision }] = (await verdictRevisionResponse.json()) as {
      revision: number;
    }[];
    const colorVerdictResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_recipe_picklist`,
      {
        headers,
        data: {
          p_action: 'color',
          p_category: 'verdict',
          p_expected_revision: verdictRevision,
          p_value_id: favoriteId,
          p_value: 'plum',
          p_ordered_ids: [],
          p_source_ids: [],
          p_target_id: null,
          p_replacement_id: null,
          p_clear_optional: false,
        },
      },
    );
    expect(colorVerdictResponse.ok(), await colorVerdictResponse.text()).toBeTruthy();

    const recipes = [
      {
        suffix: 'with enthusiasm',
        state: 'want_to_try' as const,
        enthusiasmId,
        totalTime: 20,
      },
      { suffix: 'without enthusiasm', state: 'want_to_try' as const, totalTime: null },
      {
        suffix: 'specific occasion',
        state: 'want_to_try' as const,
        enthusiasmId: specificOccasionId,
        totalTime: null,
      },
      { suffix: 'when needed', state: 'when_needed' as const, totalTime: null },
      {
        suffix: 'tried',
        state: 'tried' as const,
        verdictId: favoriteId,
        score: 3,
        totalTime: null,
      },
      { suffix: 'tried without verdict', state: 'tried' as const, totalTime: null },
      {
        suffix: 'tried zero time',
        state: 'tried' as const,
        verdictId: favoriteId,
        totalTime: 0,
      },
      {
        suffix: 'will not try',
        state: 'will_not_try' as const,
        reason: 'Too spicy for this household',
        totalTime: null,
      },
    ];
    for (const recipe of recipes) {
      await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
        name: `${prefix} ${recipe.suffix}`,
        state: recipe.state,
        totalTime: recipe.totalTime,
        notes: '',
        publicationId,
        ...(recipe.enthusiasmId ? { enthusiasmId: recipe.enthusiasmId } : {}),
        ...(recipe.verdictId ? { verdictId: recipe.verdictId } : {}),
        ...('reason' in recipe ? { reason: recipe.reason } : {}),
        ...('score' in recipe ? { score: recipe.score } : {}),
      });
    }

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await page.setViewportSize({ width: 721, height: 900 });
    const nameFilter = JSON.stringify({
      field: 'name',
      operator: 'contains',
      value: prefix,
    });
    for (const tab of ['search', 'query'] as const) {
      await page.setViewportSize({ width: 721, height: 900 });
      const findUrl =
        tab === 'search'
          ? `/recipes/find?tab=search&sort=name&direction=asc&view=grid`
          : `/recipes/find?tab=query&filter=${encodeURIComponent(nameFilter)}&sort=name&direction=asc&view=grid`;
      await page.goto(findUrl);

      const cards = page.locator('.find-recipes-grid li');
      const enthusiasmCard = cards.filter({ hasText: `${prefix} with enthusiasm` });
      const metadata = enthusiasmCard.locator('.find-recipes-grid-find-metadata');
      const publicationLine = metadata.locator('.find-recipes-grid-find-publication');
      const context = metadata.locator('.find-recipes-grid-find-context');
      const enthusiasmState = context.locator('.find-recipes-grid-state');
      const enthusiasm = context.locator('.find-recipes-grid-opinion');
      const enthusiasmTime = metadata.locator('.find-recipes-grid-find-time');
      const opinionSeparator = context.locator('[aria-hidden="true"]');

      await expect(publicationLine).toHaveText(publicationName);
      await expect(enthusiasmState).toHaveText('Try');
      await expect(enthusiasmState).toHaveCSS('font-style', 'italic');
      await expect(context).toHaveText(`Try ~ Enthusiasm: ${enthusiasmValue}`);
      await expect(enthusiasm).toHaveCSS('color', 'rgb(44, 101, 61)');
      await expect(enthusiasmCard.getByRole('link')).toHaveAccessibleName(
        new RegExp(enthusiasmValue),
      );
      await expect(enthusiasmTime).toHaveText('20 min');

      await page.setViewportSize({ width: 1280, height: 900 });
      await expect(enthusiasmCard.locator('.find-recipes-card-image')).toHaveCount(0);
      const publicationOffset = await enthusiasmCard.evaluate((card) => {
        const publication = card.querySelector('.find-recipes-grid-find-publication');
        const title = card.querySelector('strong');
        if (!title || !publication) {
          throw new Error('Find card should have a title and publication.');
        }
        const publicationStyle = getComputedStyle(publication);
        const metadata = publication.parentElement;
        if (!metadata) {
          throw new Error('Find publication should have a metadata container.');
        }
        const publicationBounds = publication.getBoundingClientRect();
        const publicationText = document.createRange();
        publicationText.selectNodeContents(publication);
        const publicationTextBounds = publicationText.getBoundingClientRect();
        return {
          transformY: new DOMMatrixReadOnly(publicationStyle.transform).m42,
          textClearance: publicationTextBounds.top - title.getBoundingClientRect().bottom,
          textFitsLineBox:
            publicationTextBounds.top >= publicationBounds.top &&
            publicationTextBounds.bottom <= publicationBounds.bottom,
          metadataOverflow: getComputedStyle(metadata).overflow,
        };
      });
      expect(publicationOffset.transformY).toBeCloseTo(-6.5, 1);
      expect(publicationOffset.textClearance).toBeGreaterThanOrEqual(1);
      expect(publicationOffset.textFitsLineBox).toBe(true);
      expect(publicationOffset.metadataOverflow).toBe('visible');
      await page.setViewportSize({ width: 721, height: 900 });

      const layout = await metadata.evaluate((element) => {
        const firstLine = element.children.item(0);
        const secondLine = element.children.item(1);
        const link = element.closest('a');
        const time = element.querySelector('.find-recipes-grid-find-time');
        if (!firstLine || !secondLine || !link || !time) {
          throw new Error('Find metadata should have two lines and a positive time.');
        }
        const linkStyles = getComputedStyle(link);
        const publication = firstLine;
        return {
          fontSize: getComputedStyle(element).fontSize,
          lineHeight: getComputedStyle(element).lineHeight,
          rowGap: getComputedStyle(element).rowGap,
          publicationTransformY: new DOMMatrixReadOnly(getComputedStyle(publication).transform).m42,
          firstLineTop:
            firstLine.getBoundingClientRect().top +
            Number.parseFloat(getComputedStyle(firstLine).paddingTop),
          secondLineTop: secondLine.getBoundingClientRect().top,
          publicationFits: firstLine.scrollWidth <= firstLine.clientWidth,
          bottomPadding: linkStyles.paddingBottom,
          timeRight: time.getBoundingClientRect().right,
          contentRight:
            link.getBoundingClientRect().right - Number.parseFloat(linkStyles.paddingRight),
        };
      });
      expect(layout.publicationTransformY).toBeCloseTo(-6.5, 1);
      expect(layout.fontSize).toBe('13px');
      expect(layout.lineHeight).toBe('13px');
      expect(layout.rowGap).toBe('0px');
      expect(layout.secondLineTop - layout.firstLineTop).toBeCloseTo(19.5, 0);
      expect(layout.publicationFits).toBe(true);
      expect(layout.bottomPadding).toBe('8px');
      expect(Math.abs(layout.timeRight - layout.contentRight)).toBeLessThanOrEqual(1);

      const triedCard = cards.filter({
        has: page.getByText(`${prefix} tried`, { exact: true }),
      });
      const triedContext = triedCard.locator('.find-recipes-grid-find-context');
      const triedOpinion = triedContext.locator('.find-recipes-grid-opinion');
      await expect(triedContext).toHaveText('Tried ~ Verdict: Favorite');
      await expect(triedOpinion).toHaveCSS('color', 'rgb(117, 44, 98)');
      await expect(triedCard.getByRole('link')).toHaveAccessibleName(/Verdict: Favorite/);

      const withoutEnthusiasm = cards.filter({
        hasText: `${prefix} without enthusiasm`,
      });
      await expect(withoutEnthusiasm.locator('.find-recipes-grid-find-context')).toHaveText('Try');
      await expect(withoutEnthusiasm.locator('.find-recipes-grid-opinion')).toHaveCount(0);
      await expect(withoutEnthusiasm.locator('.find-recipes-grid-find-publication')).toHaveCSS(
        'transform',
        'matrix(1, 0, 0, 1, 0, -6.5)',
      );
      const triedWithoutVerdict = cards.filter({
        hasText: `${prefix} tried without verdict`,
      });
      await expect(triedWithoutVerdict.locator('.find-recipes-grid-find-context')).toHaveText(
        'Tried',
      );
      await expect(triedWithoutVerdict.locator('.find-recipes-grid-opinion')).toHaveCount(0);

      const zeroTimeCard = cards.filter({ hasText: `${prefix} tried zero time` });
      await expect(zeroTimeCard.locator('.find-recipes-grid-find-context')).toHaveText(
        'Tried ~ Verdict: Favorite',
      );
      await expect(zeroTimeCard.locator('.find-recipes-grid-find-time')).toHaveCount(0);

      if (tab === 'search') {
        await enthusiasmCard.screenshot({
          path: testInfo.outputPath('find-search-grid-opinion-desktop.png'),
        });
      }

      await page.setViewportSize({ width: 720, height: 844 });
      await expect(enthusiasm).toHaveCSS('position', 'absolute');
      await expect(enthusiasm).toHaveCSS('width', '1px');
      await expect(enthusiasm).toHaveCSS('height', '1px');
      await expect(enthusiasm).toHaveCSS('clip-path', 'inset(50%)');
      await expect(opinionSeparator).toBeHidden();
      await expect(enthusiasmState).toBeVisible();
      await expect(enthusiasmTime).toBeVisible();
      await expect(publicationLine).toBeVisible();
      await expect(publicationLine).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, -6.5)');
      const mobilePublicationLayout = await publicationLine.evaluate((publication) => {
        const lineBounds = publication.getBoundingClientRect();
        const text = document.createRange();
        text.selectNodeContents(publication);
        const textBounds = text.getBoundingClientRect();
        const metadata = publication.parentElement;
        const title = publication.closest('a')?.querySelector('strong');
        if (!metadata || !title) {
          throw new Error('Find publication should have a metadata container and title.');
        }
        return {
          metadataOverflow: getComputedStyle(metadata).overflow,
          textClearance: textBounds.top - title.getBoundingClientRect().bottom,
          textFitsLineBox:
            textBounds.top >= lineBounds.top && textBounds.bottom <= lineBounds.bottom,
        };
      });
      expect(mobilePublicationLayout.textClearance).toBeGreaterThanOrEqual(1);
      expect(mobilePublicationLayout.textFitsLineBox).toBe(true);
      expect(mobilePublicationLayout.metadataOverflow).toBe('visible');
      await expect(context).toBeVisible();
      await expect(enthusiasmCard.locator('a')).toHaveCSS('padding-bottom', '8px');

      await page.setViewportSize({ width: 390, height: 844 });
      await expect(publicationLine).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, -6.5)');
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      if (tab === 'search') {
        await enthusiasmCard.screenshot({
          path: testInfo.outputPath('find-search-grid-opinion-mobile.png'),
        });
      }
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/publications/${publicationId}?view=grid`);
    await page.setViewportSize({ width: 721, height: 900 });
    const publicationCard = page
      .locator('.find-recipes-grid li')
      .filter({ hasText: `${prefix} with enthusiasm` });
    const publicationState = publicationCard.locator('.find-recipes-grid-state');
    const publicationSpecificOccasionCard = page
      .locator('.find-recipes-grid li')
      .filter({ hasText: `${prefix} specific occasion` });
    const publicationSpecificOccasion = publicationSpecificOccasionCard.locator(
      '.find-recipes-grid-opinion',
    );
    await expect(publicationSpecificOccasion).toHaveText('Enthusiasm: Specific occasion');
    const publicationSpecificOccasionLayout = await publicationSpecificOccasion.evaluate(
      (element) => ({
        clientWidth: element.clientWidth,
        maxWidth: getComputedStyle(element).maxWidth,
        metadataWidth: element.parentElement?.getBoundingClientRect().width,
        scrollWidth: element.scrollWidth,
      }),
    );
    expect(
      publicationSpecificOccasionLayout.scrollWidth <=
        publicationSpecificOccasionLayout.clientWidth,
      `Specific occasion should fit without ellipsis: ${JSON.stringify(publicationSpecificOccasionLayout)}`,
    ).toBe(true);
    await expect(publicationState).toHaveText('Try');
    await expect(publicationState).toHaveCSS('font-style', 'italic');
    await expect(publicationCard.locator('.find-recipes-grid-context')).toHaveText(
      `Try ~ Enthusiasm: ${enthusiasmValue}`,
    );
    const publicationTime = publicationCard.locator('.publication-recipes-grid-time');
    await expect(publicationTime).toHaveText('20 min');
    const publicationTimeAlignment = await publicationTime.evaluate((element) => {
      const link = element.closest('a');
      if (!link) throw new Error('Total Time should be inside the recipe card link.');
      const linkStyles = getComputedStyle(link);
      return {
        timeRight: element.getBoundingClientRect().right,
        contentRight:
          link.getBoundingClientRect().right - Number.parseFloat(linkStyles.paddingRight),
      };
    });
    expect(
      Math.abs(publicationTimeAlignment.timeRight - publicationTimeAlignment.contentRight),
    ).toBeLessThanOrEqual(1);
    await expect(publicationCard.locator('.find-recipes-grid-opinion')).toHaveText(
      `Enthusiasm: ${enthusiasmValue}`,
    );
    await expect(publicationCard.locator('.find-recipes-grid-opinion')).toHaveCSS(
      'color',
      'rgb(44, 101, 61)',
    );
    await expect(publicationCard.getByRole('link')).toHaveAccessibleName(
      new RegExp(`Enthusiasm: ${enthusiasmValue}`),
    );
    await publicationCard.screenshot({
      path: testInfo.outputPath('publication-grid-enthusiasm-desktop.png'),
    });
    const publicationTriedCard = page.locator('.find-recipes-grid li').filter({
      has: page.getByText(`${prefix} tried`, { exact: true }),
    });
    const publicationTriedState = publicationTriedCard.locator('.find-recipes-grid-state');
    await expect(publicationTriedState).toHaveText('Tried');
    await expect(publicationTriedState).toHaveCSS('font-style', 'normal');
    const publicationTriedContext = publicationTriedCard.locator('.find-recipes-grid-context');
    await expect(publicationTriedContext).toHaveText('Tried ~ Verdict: Favorite');
    const publicationTriedOpinion = publicationTriedCard.locator('.find-recipes-grid-opinion');
    await expect(publicationTriedOpinion).toHaveCSS('color', 'rgb(117, 44, 98)');
    await expect(publicationTriedCard.locator('.publication-recipes-grid-time')).toHaveCount(0);
    await expect(publicationTriedCard.getByRole('link')).toHaveAccessibleName(/Verdict: Favorite/);
    await publicationTriedCard.screenshot({
      path: testInfo.outputPath('publication-grid-verdict-desktop.png'),
    });
    const publicationTriedWithoutVerdict = page
      .locator('.find-recipes-grid li')
      .filter({ hasText: `${prefix} tried without verdict` });
    await expect(publicationTriedWithoutVerdict.locator('.find-recipes-grid-context')).toHaveText(
      'Tried',
    );
    await expect(publicationTriedWithoutVerdict.locator('.find-recipes-grid-opinion')).toHaveCount(
      0,
    );
    await expect(
      publicationTriedWithoutVerdict.locator('.publication-recipes-grid-time'),
    ).toHaveCount(0);
    const publicationZeroTimeCard = page
      .locator('.find-recipes-grid li')
      .filter({ hasText: `${prefix} tried zero time` });
    await expect(publicationZeroTimeCard.locator('.find-recipes-grid-context')).toHaveText(
      'Tried ~ Verdict: Favorite',
    );
    await expect(publicationZeroTimeCard.locator('.publication-recipes-grid-time')).toHaveCount(0);
    const publicationWhenNeededCard = page
      .locator('.find-recipes-grid li')
      .filter({ hasText: `${prefix} when needed` });
    await expect(publicationWhenNeededCard.locator('.find-recipes-grid-context')).toHaveText(
      'When needed',
    );
    await expect(publicationWhenNeededCard.locator('.publication-recipes-grid-time')).toHaveCount(
      0,
    );
    await expect(
      publicationSpecificOccasionCard.locator('.publication-recipes-grid-time'),
    ).toHaveCount(0);
    const publicationOpinionSeparator = publicationSpecificOccasionCard.locator(
      '.publication-recipes-grid-context > span[aria-hidden="true"]',
    );
    const publicationTriedSeparator = publicationTriedCard.locator(
      '.publication-recipes-grid-context > span[aria-hidden="true"]',
    );
    await page.setViewportSize({ width: 720, height: 844 });
    await expect(publicationOpinionSeparator).toBeHidden();
    await expect(publicationSpecificOccasion).toHaveCSS('position', 'absolute');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(publicationState).toHaveText('Try');
    await expect(publicationState).toHaveCSS('font-style', 'italic');
    await expect(publicationSpecificOccasion).toHaveCSS('position', 'absolute');
    await expect(publicationTriedOpinion).toHaveCSS('position', 'absolute');
    await expect(publicationOpinionSeparator).toHaveCount(1);
    await expect(publicationOpinionSeparator).toBeHidden();
    await expect(publicationTriedSeparator).toHaveCount(1);
    await expect(publicationTriedSeparator).toBeHidden();
    await publicationCard.screenshot({
      path: testInfo.outputPath('publication-grid-enthusiasm-mobile.png'),
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);

    await page.goto('/recipes/find?view=details&sort=name&direction=asc');
    const triedRow = page.getByRole('row').filter({
      has: page.getByText(`${prefix} tried`, { exact: true }),
    });
    const verdictOpinion = triedRow.locator('td[data-explorer-column="opinion"]');
    await expect(verdictOpinion).toHaveText('Favorite');
    await expect(verdictOpinion).toHaveCSS('color', 'rgb(117, 44, 98)');
    const reasonRow = page.getByRole('row').filter({ hasText: `${prefix} will not try` });
    const reasonOpinion = reasonRow.locator('td[data-explorer-column="opinion"]');
    await expect(reasonOpinion).toHaveText('Too spicy for this household');
    await expect(reasonOpinion).not.toHaveAttribute('style', /color/);

    await page.goto(`/publications/${publicationId}?view=details&sort=name&direction=asc`);
    const publicationTriedRow = page.getByRole('row').filter({
      has: page.getByText(`${prefix} tried`, { exact: true }),
    });
    const publicationVerdict = publicationTriedRow.locator('td[data-explorer-column="opinion"]');
    await expect(publicationVerdict).toHaveText('Favorite');
    await expect(publicationVerdict).toHaveCSS('color', 'rgb(117, 44, 98)');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find Recipes searches indexed sources and isolates accounts @e2e', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  page.setDefaultTimeout(10_000);
  const user = await createTestUser(request);
  const otherUser = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const longRecipeName =
    `Apricot roast ${'with a very long title that wraps on a narrow screen '.repeat(3)}`.trim();

  try {
    const publicationResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/create_publication`,
      {
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
        },
        data: {
          p_name: 'Search Source Magazine',
          p_publication_type: 'magazine',
          p_author: null,
          p_edition: null,
          p_isbn: null,
          p_retailer_url: null,
          p_issue: null,
          p_site_url: null,
        },
      },
    );
    expect(publicationResponse.ok(), await publicationResponse.text()).toBeTruthy();
    const publicationId = (await publicationResponse.json()) as string;

    const cookTimeTypeResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_values?select=id&category=eq.time_type&value=eq.Cook`,
      {
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
        },
      },
    );
    const cookTimeTypeBody = await cookTimeTypeResponse.text();
    expect(cookTimeTypeResponse.ok(), cookTimeTypeBody).toBeTruthy();
    const [cookTimeType] = JSON.parse(cookTimeTypeBody) as { id: string }[];
    expect(cookTimeType).toBeDefined();
    const ingredientSetId = randomUUID();

    const recipeResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/save_recipe_with_time_entries`,
      {
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
        },
        data: {
          p_recipe_id: null,
          p_expected_version: null,
          p_name: 'Searchable saffron rice',
          p_food_type_id: null,
          p_state: 'want_to_try',
          p_verdict_id: null,
          p_enthusiasm_id: null,
          p_occasion_details: null,
          p_reason: null,
          p_serves: null,
          p_notes_markdown: 'A distinctive cardamom notesearch marker.',
          p_meal_type_ids: [],
          p_cuisine_ids: [],
          p_equipment_ids: [],
          p_ingredient_rows: [
            {
              recipe_ingredient_id: randomUUID(),
              ingredient_set_id: ingredientSetId,
              ingredient_id: null,
              ingredient_name: 'Searchable coriander ingredient',
              is_main: true,
              detail: 'toasted source marker',
              preparation: '',
              measurements: [],
            },
          ],
          p_instruction_steps: [
            {
              id: randomUUID(),
              position: 0,
              content_markdown: 'Fold the toasted spice into the rice.',
              plain_text: 'Fold in the saffroninstruction marker.',
            },
          ],
          p_publication_id: publicationId,
          p_publication_page: '42',
          p_recipe_url: null,
          p_recipe_relationships: {
            site_listing: null,
            pairings: [],
            references: [
              {
                id: randomUUID(),
                reference_type: 'printed_citation',
                display_text: 'The Saffron Kitchen, page 42',
                linked_recipe_id: null,
                publication_id: null,
                url: null,
              },
            ],
          },
          p_tag_ids: [],
          p_ingredient_sets: [{ id: ingredientSetId, label: 'Main', position: 0 }],
          p_score: null,
          p_makes_quantity: null,
          p_makes_thing: null,
          p_nutrition_overrides: {},
          p_time_entries: [{ time_type_id: cookTimeType.id, minutes: 20, position: 0 }],
        },
      },
    );
    expect(recipeResponse.ok(), await recipeResponse.text()).toBeTruthy();

    const secondRecipeResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/save_recipe_with_time_entries`,
      {
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
        },
        data: {
          p_recipe_id: null,
          p_expected_version: null,
          p_name: longRecipeName,
          p_food_type_id: null,
          p_state: 'tried',
          p_verdict_id: null,
          p_enthusiasm_id: null,
          p_occasion_details: null,
          p_reason: null,
          p_serves: null,
          p_notes_markdown: '',
          p_meal_type_ids: [],
          p_cuisine_ids: [],
          p_equipment_ids: [],
          p_ingredient_rows: [],
          p_instruction_steps: [],
          p_publication_id: publicationId,
          p_publication_page: null,
          p_recipe_url: 'https://source.example.test/apricot-roast',
          p_recipe_relationships: { site_listing: null, pairings: [], references: [] },
          p_tag_ids: [],
          p_ingredient_sets: [{ id: randomUUID(), label: 'Main', position: 0 }],
          p_score: null,
          p_makes_quantity: null,
          p_makes_thing: null,
          p_nutrition_overrides: {},
          p_time_entries: [],
        },
      },
    );
    expect(secondRecipeResponse.ok(), await secondRecipeResponse.text()).toBeTruthy();

    for (const query of ['coriander ingredient', 'saffroninstruction marker']) {
      const searchResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/search_recipes`, {
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
        },
        data: { p_query: query, p_limit: 50, p_offset: 0 },
      });
      expect(searchResponse.ok(), await searchResponse.text()).toBeTruthy();
      const searchResults = (await searchResponse.json()) as { recipe_name: string }[];
      expect(searchResults.map(({ recipe_name }) => recipe_name)).toContain(
        'Searchable saffron rice',
      );
    }

    const ingredientOptionsResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id,name`,
      {
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
        },
      },
    );
    expect(ingredientOptionsResponse.ok(), await ingredientOptionsResponse.text()).toBeTruthy();
    const ingredientOptions = (await ingredientOptionsResponse.json()) as {
      id: string;
      name: string;
    }[];
    expect(
      ingredientOptions.map(({ name }) => name),
      'Authenticated ingredient catalog response',
    ).toContain('Searchable Coriander Ingredient');
    const ingredientId = ingredientOptions.find(
      ({ name }) => name.toLowerCase() === 'searchable coriander ingredient',
    )?.id;
    expect(ingredientId).toBeTruthy();

    const ingredientFilter = await request.post(`${config.apiUrl}/rest/v1/rpc/search_recipes`, {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${user.accessToken}`,
      },
      data: {
        p_query: null,
        p_filters: [{ field: 'ingredient', operator: 'contains_any', value: [ingredientId] }],
        p_sort_key: 'name',
        p_limit: 50,
        p_offset: 0,
      },
    });
    expect(ingredientFilter.ok(), await ingredientFilter.text()).toBeTruthy();
    expect(
      ((await ingredientFilter.json()) as { recipe_name: string }[]).map(
        ({ recipe_name }) => recipe_name,
      ),
    ).toEqual(['Searchable saffron rice']);

    const exactIngredientFilters = [
      {
        operator: 'is',
        value: [ingredientId],
        expectedNames: ['Searchable saffron rice'],
      },
      {
        operator: 'is',
        value: [ingredientId, 'unassigned-ingredient'],
        expectedNames: [],
      },
      {
        operator: 'is_not',
        value: [ingredientId],
        expectedNames: [longRecipeName],
      },
    ];
    for (const exactFilter of exactIngredientFilters) {
      const exactIngredientSearch = await request.post(
        `${config.apiUrl}/rest/v1/rpc/search_recipes`,
        {
          headers: {
            apikey: config.anonKey,
            Authorization: `Bearer ${user.accessToken}`,
          },
          data: {
            p_query: null,
            p_filters: [
              {
                field: 'ingredient',
                operator: exactFilter.operator,
                value: exactFilter.value,
              },
            ],
            p_sort_key: 'name',
            p_limit: 50,
            p_offset: 0,
          },
        },
      );
      expect(exactIngredientSearch.ok(), await exactIngredientSearch.text()).toBeTruthy();
      expect(
        ((await exactIngredientSearch.json()) as { recipe_name: string }[]).map(
          ({ recipe_name }) => recipe_name,
        ),
      ).toEqual(exactFilter.expectedNames);
    }

    const filteredSearch = await request.post(`${config.apiUrl}/rest/v1/rpc/search_recipes`, {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${user.accessToken}`,
      },
      data: {
        p_query: 'saffron rice',
        p_filters: [
          { field: 'state', operator: 'in', value: ['want_to_try'] },
          { field: 'total_time_minutes', operator: 'between', value: 10, value_to: 30 },
        ],
        p_sort_key: 'total_time_minutes',
        p_sort_direction: 'asc',
        p_limit: 50,
        p_offset: 0,
      },
    });
    expect(filteredSearch.ok(), await filteredSearch.text()).toBeTruthy();
    expect(
      ((await filteredSearch.json()) as { recipe_name: string }[]).map(
        ({ recipe_name }) => recipe_name,
      ),
    ).toEqual(['Searchable saffron rice']);

    const sourceCases = [
      {
        field: 'publication_page',
        value: '42',
        expectedName: 'Searchable saffron rice',
        expectedFacet: [
          { facet_value: '42', facet_label: '42', recipe_count: 1 },
          { facet_value: '__blank__', facet_label: 'No page', recipe_count: 1 },
        ],
      },
      {
        field: 'recipe_url',
        value: 'https://source.example.test/apricot-roast',
        expectedName: longRecipeName,
        expectedFacet: [
          {
            facet_value: '__blank__',
            facet_label: 'No URL',
            recipe_count: 1,
          },
          {
            facet_value: 'https://source.example.test/apricot-roast',
            facet_label: 'https://source.example.test/apricot-roast',
            recipe_count: 1,
          },
        ],
      },
      {
        field: 'citation',
        value: 'The Saffron Kitchen, page 42',
        expectedName: 'Searchable saffron rice',
        expectedFacet: [
          {
            facet_value: '__blank__',
            facet_label: 'No citation',
            recipe_count: 1,
          },
          {
            facet_value: 'The Saffron Kitchen, page 42',
            facet_label: 'The Saffron Kitchen, page 42',
            recipe_count: 1,
          },
        ],
      },
    ] as const;

    for (const sourceCase of sourceCases) {
      const sourceFilter = await request.post(`${config.apiUrl}/rest/v1/rpc/search_recipes`, {
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
        },
        data: {
          p_query: null,
          p_filters: [{ field: sourceCase.field, operator: 'in', value: [sourceCase.value] }],
          p_sort_key: 'name',
          p_limit: 50,
          p_offset: 0,
        },
      });
      expect(sourceFilter.ok(), await sourceFilter.text()).toBeTruthy();
      expect(
        ((await sourceFilter.json()) as { recipe_name: string }[]).map(
          ({ recipe_name }) => recipe_name,
        ),
      ).toEqual([sourceCase.expectedName]);

      const sourceFacets = await request.post(
        `${config.apiUrl}/rest/v1/rpc/recipe_search_facet_values`,
        {
          headers: {
            apikey: config.anonKey,
            Authorization: `Bearer ${user.accessToken}`,
          },
          data: { p_query: null, p_filters: [], p_facet_field: sourceCase.field },
        },
      );
      expect(sourceFacets.ok(), await sourceFacets.text()).toBeTruthy();
      expect(await sourceFacets.json()).toEqual(sourceCase.expectedFacet);
    }

    const firstPage = await request.post(`${config.apiUrl}/rest/v1/rpc/search_recipes`, {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${user.accessToken}`,
      },
      data: {
        p_query: null,
        p_filters: [],
        p_sort_key: 'name',
        p_sort_direction: 'asc',
        p_limit: 1,
        p_offset: 0,
      },
    });
    expect(firstPage.ok(), await firstPage.text()).toBeTruthy();
    const firstPageResults = (await firstPage.json()) as {
      recipe_name: string;
      total_count: number;
    }[];
    expect(firstPageResults.map(({ recipe_name }) => recipe_name)).toEqual([longRecipeName]);
    expect(firstPageResults[0]?.total_count).toBe(2);

    const secondPage = await request.post(`${config.apiUrl}/rest/v1/rpc/search_recipes`, {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${user.accessToken}`,
      },
      data: {
        p_query: null,
        p_filters: [],
        p_sort_key: 'name',
        p_sort_direction: 'asc',
        p_limit: 1,
        p_offset: 1,
      },
    });
    expect(secondPage.ok(), await secondPage.text()).toBeTruthy();
    expect(
      ((await secondPage.json()) as { recipe_name: string }[]).map(
        ({ recipe_name }) => recipe_name,
      ),
    ).toEqual(['Searchable saffron rice']);

    const isolatedSearch = await request.post(`${config.apiUrl}/rest/v1/rpc/search_recipes`, {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${otherUser.accessToken}`,
      },
      data: { p_query: 'cardamom notesearch', p_limit: 50, p_offset: 0 },
    });
    expect(isolatedSearch.ok(), await isolatedSearch.text()).toBeTruthy();
    expect(await isolatedSearch.json()).toEqual([]);

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/publications$/);
    await page.goto('/publications');
    const searchLink = page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: 'Search' });
    await expect(searchLink).toBeVisible();
    const mainLinks = await page
      .getByRole('navigation', { name: 'Main navigation' })
      .locator('.private-nav-links a')
      .allTextContents();
    expect(mainLinks.indexOf('Search')).toBe(mainLinks.indexOf('Library') + 1);
    await searchLink.click();
    await expect(page).toHaveURL(/\/recipes\/find$/);
    await expect(
      page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', {
        name: 'Search',
      }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('searchbox', { name: 'Search recipes' })).toBeVisible();
    await expect(page.getByText('YOUR COLLECTION', { exact: true })).toHaveCount(0);

    const searchTab = page.getByRole('tab', { name: 'Search' });
    const queryTab = page.getByRole('tab', { name: 'Query' });
    await queryTab.click();
    await expect(queryTab).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL((url) => url.searchParams.get('tab') === 'query');
    await searchTab.click();
    await expect(searchTab).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL((url) => url.searchParams.get('tab') === 'search');

    const searchInput = page.getByRole('searchbox', { name: 'Search recipes' });
    await searchInput.fill('cardamom notesearch');
    await expect(searchInput).toHaveValue('cardamom notesearch');
    await expect(searchInput).toHaveAttribute('name', 'q');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page).toHaveURL((url) => url.searchParams.get('q') === 'cardamom notesearch');

    await expect(page.getByRole('link', { name: 'Searchable saffron rice' })).toBeVisible();
    await expect(page.getByText('1 recipe found')).toBeVisible();
    await expect(page.getByRole('button', { name: 'clear all', exact: true })).toHaveCount(0);
    await expect(searchTab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel', { name: 'Search' })).toBeVisible();
    await expect(page.getByRole('tabpanel', { name: 'Query' })).toBeHidden();
    await searchTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(queryTab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('searchbox', { name: 'Search recipes' })).toHaveCount(0);
    await expect(page.getByRole('tabpanel', { name: 'Query' })).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(searchTab).toHaveAttribute('aria-selected', 'true');
    const searchGeometry = await page.evaluate(() => {
      const searchInput = document.querySelector('#recipe-search');
      const searchButton = document.querySelector('.find-recipes-form-controls button');
      const controls = document.querySelector('.find-recipes-form-controls');
      const tabs = document.querySelector('.find-recipes-tabs');
      const searchPanel = document.querySelector('.find-recipes-tabpanel-search');
      if (!searchInput || !searchButton || !controls || !tabs || !searchPanel) return null;
      const inputBounds = searchInput.getBoundingClientRect();
      const buttonBounds = searchButton.getBoundingClientRect();
      const controlsBounds = controls.getBoundingClientRect();
      const tabsBounds = tabs.getBoundingClientRect();
      const searchPanelBounds = searchPanel.getBoundingClientRect();
      return {
        inputButtonGap: buttonBounds.left - inputBounds.right,
        tabPanelGap: searchPanelBounds.top - tabsBounds.bottom,
        searchHeight: inputBounds.height,
        buttonHeight: buttonBounds.height,
        controlsTop: controlsBounds.top,
      };
    });
    expect(searchGeometry).not.toBeNull();
    expect(searchGeometry?.inputButtonGap).toBe(18);
    expect(searchGeometry?.tabPanelGap).toBe(18);
    expect(searchGeometry?.buttonHeight).toBe(searchGeometry?.searchHeight);
    await queryTab.click();
    await page.getByRole('button', { name: 'Add rule' }).click();
    const initialRule = page.locator('.recipe-filter-row').first();
    await selectFilterOption(page, initialRule, 'Field', 'Publication Name');
    await initialRule.getByRole('combobox', { name: 'Operator' }).click();
    await expect(page.getByRole('option', { name: 'Is', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: "Isn't", exact: true })).toBeVisible();
    const selectedOperatorCheck = page
      .getByRole('option', { name: 'Is', exact: true })
      .locator('.single-picklist-check');
    await expect(selectedOperatorCheck).toHaveText('✓');
    await expect(selectedOperatorCheck).toHaveCSS('font-size', '16px');
    await expect(selectedOperatorCheck).toHaveCSS('border-radius', '0px');
    await page.keyboard.press('Escape');
    await initialRule.getByRole('button', { name: /^Value:/ }).click();
    await expect(
      page.getByRole('group', { name: 'Value options' }).getByRole('button', {
        name: 'Recipe Tin',
        exact: true,
      }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await selectFilterOption(page, initialRule, 'Field', 'Name');
    await initialRule.getByRole('combobox', { name: 'Operator' }).click();
    await expect(page.getByRole('option', { name: 'Contains no', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: "Isn't Empty", exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await initialRule.getByLabel('Value').fill('saffron');
    await page.getByRole('button', { name: 'Add rule' }).click();
    const secondInitialRule = page.locator('.recipe-filter-row').nth(1);
    await selectFilterOption(page, secondInitialRule, 'Field', 'State');
    await selectFilterValue(page, secondInitialRule, 'Want to Try');
    await expect(secondInitialRule.locator('.recipe-filter-value-trigger')).toContainText(
      'Want to Try',
    );
    await searchTab.click();
    await expect(page.locator('.recipe-filter-row')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'clear all', exact: true })).toHaveCount(0);
    await expect(page.getByRole('searchbox', { name: 'Search recipes' })).toHaveValue('');
    await queryTab.click();
    await expect(page.locator('.recipe-filter-row')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'clear all', exact: true })).toHaveCount(0);
    await searchTab.click();
    await expect(page.locator('#recipe-search')).toHaveValue('');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page).toHaveURL((url) => {
      const params = new URL(url).searchParams;
      return (
        !params.has('q') && params.getAll('filter').length === 0 && params.get('tab') === 'search'
      );
    });
    await expect(page.getByText('2 recipes found')).toBeVisible();

    await queryTab.click();
    await expect(page.locator('.recipe-filter-row')).toHaveCount(0);
    await page.getByRole('button', { name: 'Add rule' }).click();
    const independentRule = page.locator('.recipe-filter-row').first();
    await selectFilterOption(page, independentRule, 'Field', 'Name');
    await independentRule.getByLabel('Value').fill('saffron');
    await page.getByRole('button', { name: 'Add rule' }).click();
    const independentStateRule = page.locator('.recipe-filter-row').nth(1);
    await selectFilterOption(page, independentStateRule, 'Field', 'State');
    await selectFilterValue(page, independentStateRule, 'Want to Try');
    await page.getByRole('button', { name: 'clear all', exact: true }).click();
    await page.getByRole('button', { name: 'apply' }).click();
    await expect(page).toHaveURL((url) => {
      const searchParams = new URL(url).searchParams;
      return (
        !searchParams.has('q') &&
        searchParams.getAll('filter').length === 0 &&
        searchParams.get('tab') === 'query'
      );
    });
    await expect(page.getByText('2 recipes found')).toBeVisible();
    await searchTab.click();
    await expect(page.locator('.recipe-filter-row')).toHaveCount(0);
    await expect(page.getByRole('searchbox', { name: 'Search recipes' })).toHaveValue('');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByText('2 recipes found')).toBeVisible();
    const secondRecipeRow = page.locator('.find-recipes-list tbody tr').nth(1);
    if ((page.viewportSize()?.width ?? 0) <= 720) {
      await expect(secondRecipeRow).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      await expect(secondRecipeRow.locator('td').first()).toHaveCSS(
        'background-color',
        'rgba(0, 0, 0, 0)',
      );
    } else {
      await expect(secondRecipeRow.locator('td').first()).toHaveCSS(
        'background-color',
        'rgba(0, 0, 0, 0)',
      );
    }

    if ((page.viewportSize()?.width ?? 0) > 720) {
      const nameHeader = page.locator(
        '.find-recipes-list th[data-explorer-column="name"] .recipe-list-sort-header',
      );
      await nameHeader.scrollIntoViewIfNeeded();
      await nameHeader.click({ button: 'right' });
      await expect(page.getByRole('group', { name: 'Name values' })).toBeVisible();
      await expect(page.getByLabel('Searchable saffron rice')).toBeChecked();
      await page.getByLabel(longRecipeName).uncheck();
      await page
        .locator('.recipe-column-filter-popover')
        .getByRole('button', { name: 'Apply' })
        .click();
      await expect(page.getByText('1 recipe found')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Searchable saffron rice' })).toBeVisible();
      await expect(page.getByRole('link', { name: longRecipeName })).toHaveCount(0);

      await nameHeader.click({ button: 'right' });
      await page.getByRole('button', { name: 'Deselect all' }).click();
      await page.getByRole('button', { name: 'Select all' }).click();
      await expect(page.getByLabel(longRecipeName)).toBeChecked();
      await expect(page.getByLabel('Searchable saffron rice')).toBeChecked();
      await page.getByRole('button', { name: 'Apply', exact: true }).click();
      await expect(page.getByText('2 recipes found')).toBeVisible();
    }

    await queryTab.click();
    await page.getByRole('button', { name: 'Add rule' }).click();
    const filterRows = page.locator('.recipe-filter-row');
    await expect(filterRows.nth(0).getByLabel('Field')).toBeFocused();
    await expect(filterRows.nth(0).locator('legend')).toHaveCount(0);
    await expect(filterRows.nth(0).getByLabel('Value')).toBeVisible();
    await expect(filterRows.nth(0).getByLabel('Value')).toBeDisabled();
    for (const labelClass of [
      '.recipe-filter-field-label',
      '.recipe-filter-operator-label',
      '.recipe-filter-value-label',
    ]) {
      await expect(filterRows.nth(0).locator(labelClass)).toHaveCSS('position', 'absolute');
      await expect(filterRows.nth(0).locator(labelClass)).toHaveCSS('clip-path', 'inset(50%)');
    }
    await selectFilterOption(page, filterRows.nth(0), 'Field', 'State');
    await selectFilterValue(page, filterRows.nth(0), 'Want to Try');
    await page.getByRole('button', { name: 'Add rule' }).click();
    await expect(filterRows.nth(1).getByLabel('Field')).toBeFocused();
    await selectFilterOption(page, filterRows.nth(1), 'Field', 'Total Time');
    await selectFilterOption(page, filterRows.nth(1), 'Operator', 'Between');
    await filterRows.nth(1).getByLabel('Value').fill('10');
    await filterRows.nth(1).getByLabel('Through').fill('30');
    await page.getByRole('button', { name: 'Add rule' }).click();
    await selectFilterOption(page, filterRows.nth(2), 'Field', 'Ingredient');
    await filterRows.nth(2).getByRole('combobox', { name: 'Operator' }).click();
    await expect(page.getByRole('option', { name: 'Is', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: "Isn't", exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Has', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Has Any', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: "Doesn't Have", exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await filterRows
      .nth(2)
      .getByRole('button', { name: /^Value:/ })
      .click();
    const ingredientValueOptions = page.getByRole('group', { name: 'Value options' });
    const valueOptionStyles = await ingredientValueOptions
      .getByText('Searchable Coriander Ingredient', { exact: true })
      .evaluate((element) => {
        const styles = getComputedStyle(element);
        return { fontSize: styles.fontSize, fontWeight: styles.fontWeight };
      });
    expect(valueOptionStyles).toEqual({ fontSize: '16px', fontWeight: '400' });
    await ingredientValueOptions
      .getByRole('button', { name: 'Searchable Coriander Ingredient' })
      .click();
    await page.keyboard.press('Escape');
    await page.mouse.move(0, 0);
    const lastRule = filterRows.nth(2);
    if ((page.viewportSize()?.width ?? 0) <= 700) {
      await lastRule.getByRole('button', { name: 'Expand filter 3' }).click();
      await expect(lastRule).toHaveAttribute('data-mobile-expanded', 'true');
    }
    const [
      ruleBounds,
      removeBounds,
      fieldBounds,
      operatorBounds,
      valueBounds,
      actionsBounds,
      addRuleBounds,
      clearAllBounds,
      applyBounds,
    ] = await Promise.all([
      lastRule.boundingBox(),
      lastRule.getByRole('button', { name: 'Remove filter 3' }).boundingBox(),
      lastRule.getByLabel('Field').boundingBox(),
      lastRule.getByLabel('Operator').boundingBox(),
      lastRule.getByRole('button', { name: /^Value:/ }).boundingBox(),
      page.locator('.recipe-filter-actions').boundingBox(),
      page.getByRole('button', { name: 'Add rule' }).boundingBox(),
      page.getByRole('button', { name: 'clear all', exact: true }).boundingBox(),
      page.getByRole('button', { name: 'apply', exact: true }).boundingBox(),
    ]);
    const [removeStrokeWidth, addRuleFontSize, rowBorder] = await Promise.all([
      lastRule
        .getByRole('button', { name: 'Remove filter 3' })
        .locator('svg')
        .getAttribute('stroke-width'),
      page
        .getByRole('button', { name: 'Add rule' })
        .evaluate((button) => getComputedStyle(button).fontSize),
      lastRule.evaluate((row) => getComputedStyle(row).borderTopWidth),
    ]);
    const [clearAllStyle, applyStyle] = await Promise.all([
      page.getByRole('button', { name: 'clear all', exact: true }).evaluate((button) => {
        const styles = getComputedStyle(button);
        return {
          backgroundColor: styles.backgroundColor,
          borderRadius: styles.borderRadius,
          color: styles.color,
          fontFamily: styles.fontFamily,
          fontSize: styles.fontSize,
          fontStyle: styles.fontStyle,
          fontWeight: styles.fontWeight,
          height: styles.height,
        };
      }),
      page.getByRole('button', { name: 'apply', exact: true }).evaluate((button) => {
        const styles = getComputedStyle(button);
        return {
          backgroundColor: styles.backgroundColor,
          borderRadius: styles.borderRadius,
          color: styles.color,
          fontFamily: styles.fontFamily,
          fontSize: styles.fontSize,
          fontStyle: styles.fontStyle,
          fontWeight: styles.fontWeight,
          height: styles.height,
        };
      }),
    ]);
    if (
      !ruleBounds ||
      !removeBounds ||
      !fieldBounds ||
      !operatorBounds ||
      !valueBounds ||
      !actionsBounds ||
      !addRuleBounds ||
      !clearAllBounds ||
      !applyBounds
    ) {
      throw new Error('The final query rule controls must be measurable.');
    }
    expect(removeBounds.x).toBeGreaterThanOrEqual(valueBounds.x + valueBounds.width);
    expect(Math.abs(addRuleBounds.y - clearAllBounds.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(clearAllBounds.y - applyBounds.y)).toBeLessThanOrEqual(1);
    expect(addRuleBounds.width).toBeLessThan(actionsBounds.width / 2);
    expect(
      Math.abs(applyBounds.x + applyBounds.width - actionsBounds.x - actionsBounds.width),
    ).toBeLessThanOrEqual(1);
    expect(Math.abs(addRuleBounds.x - actionsBounds.x)).toBeLessThanOrEqual(1);
    expect(clearAllBounds.x).toBeLessThan(applyBounds.x);
    expect(clearAllStyle.backgroundColor).toBe(applyStyle.color);
    expect(clearAllStyle.color).toBe(applyStyle.backgroundColor);
    expect(clearAllStyle.borderRadius).toBe(applyStyle.borderRadius);
    expect(clearAllStyle.fontFamily).toBe(applyStyle.fontFamily);
    expect(clearAllStyle.fontSize).toBe(applyStyle.fontSize);
    expect(applyStyle.fontStyle).toBe('italic');
    expect(applyStyle.fontFamily).toContain('Georgia');
    expect(clearAllStyle.fontStyle).toBe(applyStyle.fontStyle);
    expect(clearAllStyle.fontWeight).toBe(applyStyle.fontWeight);
    expect(clearAllStyle.height).toBe(applyStyle.height);
    await expect(page.getByRole('button', { name: 'apply', exact: true })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'clear all', exact: true })).toHaveCSS(
      'text-decoration-line',
      'none',
    );
    expect(fieldBounds.height).toBe(36);
    expect(operatorBounds.height).toBe(36);
    expect(valueBounds.height).toBeGreaterThanOrEqual(36);
    const multiValueButton = lastRule.getByRole('button', {
      name: 'Value: Searchable Coriander Ingredient',
    });
    await expect(multiValueButton).toContainText('Searchable Coriander Ingredient');
    await expect(multiValueButton.locator('.recipe-picklist-trigger-label')).toHaveCSS(
      'white-space',
      'normal',
    );
    const controlsCenterY = valueBounds.y + valueBounds.height / 2;
    if ((page.viewportSize()?.width ?? 0) <= 700) {
      expect(
        Math.abs(removeBounds.y + removeBounds.height / 2 - controlsCenterY),
      ).toBeLessThanOrEqual(6);
    } else {
      expect(
        Math.abs(
          removeBounds.y + removeBounds.height / 2 - (fieldBounds.y + fieldBounds.height / 2),
        ),
      ).toBeLessThanOrEqual(2);
    }
    expect(removeStrokeWidth).toBe('1.35');
    expect(addRuleFontSize).toBe('16px');
    expect(rowBorder).toBe('0px');
    await page.getByRole('button', { name: 'Add rule' }).hover();
    await expect(page.getByRole('button', { name: 'Add rule' })).toHaveCSS(
      'text-decoration-line',
      'underline',
    );
    await page
      .getByRole('button', { name: /^Value:/ })
      .last()
      .press('Enter');
    const appliedUrl = new URL(page.url());
    expect(appliedUrl.searchParams.get('q')?.trim() ?? '').toBe('');
    expect(
      appliedUrl.searchParams.getAll('filter').some((value) => JSON.parse(value).field === 'state'),
    ).toBe(true);
    await expect(page.getByText('1 recipe found')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Searchable saffron rice' })).toBeVisible();
    await expect(page).not.toHaveURL((url) => url.searchParams.has('auto_select_columns'));

    const listColumnsButton = page.getByRole('button', { name: 'Choose List columns' });
    await listColumnsButton.click({ timeout: 5_000 });
    await expect(listColumnsButton).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('checkbox', { name: 'Date Added', exact: true }).check();
    await page.keyboard.press('Escape');
    if ((page.viewportSize()?.width ?? 0) > 720) {
      await page.getByRole('link', { name: 'Sort by Date Added ascending' }).click();
      await expect(page).toHaveURL(/sort=created_at/);
    } else {
      const sortedUrl = new URL(page.url());
      sortedUrl.searchParams.set('sort', 'created_at');
      sortedUrl.searchParams.set('direction', 'asc');
      await page.goto(sortedUrl.toString());
    }
    await expect(page.getByRole('button', { name: 'Switch to List view' })).toBeVisible();
    if ((page.viewportSize()?.width ?? 0) <= 720) {
      await expect(page.locator('.explorer-list-preferences-toolbar')).toHaveAttribute(
        'data-find-hand',
        'right',
      );
    }
    await page.getByRole('button', { name: 'Switch to List view' }).click();
    await expect(page.locator('.recipe-explorer-simple-list')).toBeVisible();
    await expect(page.locator('.recipe-explorer-simple-list img')).toHaveCount(0);
    await page.getByRole('button', { name: 'Switch to Grid view' }).click();
    await expect(page.locator('.find-recipes-grid')).toBeVisible();
    const findGridMetadata = page.locator('.find-recipes-grid-metadata').first();
    await expect(findGridMetadata.locator('.find-recipes-grid-find-publication')).toHaveText(
      'Search Source Magazine',
    );
    await expect(findGridMetadata.locator('.find-recipes-grid-context')).toHaveText('Try');
    await expect(findGridMetadata.locator('.find-recipes-grid-find-time')).toHaveText('20 min');
    await page.reload();
    await expect(page.getByText('1 recipe found')).toBeVisible();
    await expect(page.locator('.find-recipes-grid')).toBeVisible();
    await expect(page).toHaveURL((url) => {
      const params = new URL(url).searchParams;
      return (
        params.get('sort') === 'created_at' &&
        params.get('view') === 'grid' &&
        params.get('tab') === 'query' &&
        params.getAll('filter').length === 3
      );
    });
    await expect(page.getByRole('button', { name: 'Switch to Details view' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByRole('button', { name: 'Switch to Details view' }).click();

    for (const width of [352, 390]) {
      await page.setViewportSize({ width, height: 820 });
      await expect(page.locator('.find-recipes-mobile-filters')).toHaveCSS('display', 'flex');
      await expect(page.locator('.find-recipes-list thead')).toHaveCSS('display', 'none');
      await expect(page.locator('.find-recipes-mobile-label')).toHaveCount(0);
      await expect(page.locator('.find-recipes-mobile-metadata')).toHaveText(
        'Search Source Magazine ~ Want to try ~ 20 min',
      );
      const mobileListRowBackgrounds = await page
        .locator('.find-recipes-list tbody tr')
        .evaluateAll((rows) =>
          rows.slice(0, 2).map((row) => getComputedStyle(row).backgroundColor),
        );
      expect(mobileListRowBackgrounds[0]).not.toBe(mobileListRowBackgrounds[1]);
      await expect(page.locator('.find-recipes-list tbody tr').first()).toHaveCSS(
        'display',
        'flex',
      );
      const mobileRule = page.locator('.recipe-filter-row').last();
      const mobileControlBounds = await Promise.all([
        mobileRule.getByRole('combobox', { name: 'Field' }).boundingBox(),
        mobileRule.getByRole('combobox', { name: 'Operator' }).boundingBox(),
        mobileRule.getByRole('button', { name: /^Value:/ }).boundingBox(),
        mobileRule.getByRole('button', { name: 'Remove filter 3' }).boundingBox(),
      ]);
      expect(mobileControlBounds.every(Boolean)).toBeTruthy();
      const [mobileField, mobileOperator, mobileValue, mobileRemove] = mobileControlBounds;
      if (!mobileField || !mobileOperator || !mobileValue || !mobileRemove) {
        throw new Error('The mobile Query controls should be measurable.');
      }
      const mobileControlCenters = [mobileField, mobileOperator, mobileValue].map(
        ({ y, height }) => y + height / 2,
      );
      expect(
        Math.max(...mobileControlCenters) - Math.min(...mobileControlCenters),
      ).toBeLessThanOrEqual(1);
      const oneMillimeter = 96 / 25.4;
      expect(mobileOperator.x - mobileField.x - mobileField.width).toBeCloseTo(oneMillimeter, 1);
      expect(mobileValue.x - mobileOperator.x - mobileOperator.width).toBeCloseTo(oneMillimeter, 1);
      expect(mobileRemove.x - mobileValue.x - mobileValue.width).toBeCloseTo(oneMillimeter, 1);

      const betweenRule = page.locator('.recipe-filter-row').nth(1);
      const [betweenField, betweenOperator] = await Promise.all([
        betweenRule.getByRole('combobox', { name: 'Field' }).boundingBox(),
        betweenRule.getByRole('combobox', { name: 'Operator' }).boundingBox(),
      ]);
      if (!betweenField || !betweenOperator) {
        throw new Error('The mobile Between filter controls should be measurable.');
      }
      await expect(betweenRule.getByRole('combobox', { name: 'Operator' })).toContainText('Rng');
      await expect(betweenRule.getByRole('combobox', { name: 'Operator' })).toHaveAttribute(
        'title',
        'Between',
      );
      expect(betweenField.width).toBeGreaterThan(betweenOperator.width);

      const navItems = await page.locator('.private-nav').evaluate((nav) =>
        Array.from(
          nav.querySelectorAll<HTMLElement>(
            '.private-nav-links a, .private-nav-utility-link, .account-menu-trigger',
          ),
          (item) => {
            const { x, y, width: itemWidth, height: itemHeight } = item.getBoundingClientRect();
            return { x, y, width: itemWidth, height: itemHeight };
          },
        ),
      );
      expect(new Set(navItems.map(({ y }) => y)).size).toBe(1);
      expect(
        new Set(
          navItems.map(({ width: itemWidth, height: itemHeight }) => `${itemWidth}x${itemHeight}`),
        ),
      ).toEqual(new Set(['44x44']));
      const toolbarRows = await page
        .locator('.recipe-explorer-toolbar')
        .evaluate((toolbar) =>
          Array.from(
            toolbar.querySelectorAll<HTMLElement>(
              '.recipe-explorer-sort-picklist, .recipe-explorer-view-controls > a, .recipe-explorer-view-controls > button',
            ),
            (item) => item.getBoundingClientRect().y,
          ),
        );
      expect(toolbarRows.length).toBeGreaterThan(0);
      expect(new Set(toolbarRows).size).toBe(1);
      await expect(
        page.locator('.find-recipes-list tbody td[data-explorer-column="state"]'),
      ).toHaveCSS('white-space', 'normal');
      await expect(
        page.locator('.find-recipes-list tbody td[data-explorer-column="total_time_minutes"]'),
      ).toHaveCSS('white-space', 'normal');
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBeTruthy();
      await page.keyboard.press('Escape');
    }

    await page.goto('/recipes/find?sort=name&direction=asc&page=1&view=grid');
    const gridCards = page.locator('.find-recipes-grid li');
    await expect(gridCards).toHaveCount(2);
    await expect(gridCards.first()).toHaveAttribute('data-stripe-cell', 'odd');
    await expect(gridCards.nth(1)).toHaveAttribute('data-stripe-cell', 'even');
    const gridCardBackgrounds = await page
      .locator('.find-recipes-grid li')
      .evaluateAll((cards) =>
        cards.slice(0, 2).map((card) => getComputedStyle(card).backgroundColor),
      );
    expect(gridCardBackgrounds[0]).not.toBe(gridCardBackgrounds[1]);
    await expect(page.locator('.find-recipes-grid li').first()).toHaveCSS(
      'box-shadow',
      'rgba(36, 40, 32, 0.18) 0px 4px 12px 0px',
    );
    const noTimeGridCard = page
      .locator('.find-recipes-grid li')
      .filter({ hasText: longRecipeName });
    const gridCardHeights = await page
      .locator('.find-recipes-grid li')
      .evaluateAll((cards) => cards.map((card) => Math.round(card.getBoundingClientRect().height)));
    expect(new Set(gridCardHeights).size).toBeGreaterThan(1);
    const noTimeMetadata = noTimeGridCard.locator('.find-recipes-grid-metadata');
    await expect(noTimeMetadata.locator('.find-recipes-grid-find-publication')).toHaveText(
      'Search Source Magazine',
    );
    await expect(noTimeMetadata.locator('.find-recipes-grid-context')).toHaveText('Tried');
    await expect(noTimeMetadata.locator('.find-recipes-grid-find-time')).toHaveCount(0);
    const noImageTitleHeight = await noTimeGridCard
      .locator('strong')
      .evaluate((title) => title.getBoundingClientRect().height);
    expect(noImageTitleHeight).toBeGreaterThan(24);
    await page.goto('/recipes/find?sort=name&direction=asc&page=1&view=details');
    await expect(page.locator('.find-recipes-list thead')).toHaveCSS('display', 'none');
    await expect(page.locator('.find-recipes-mobile-link img')).toHaveCount(0);
    await expect(
      page.locator('.find-recipes-list tbody tr').first().locator('.find-recipes-mobile-metadata'),
    ).toHaveText('Search Source Magazine ~ Tried');
    const clippedTitle = page
      .locator('.find-recipes-list:visible .find-recipes-mobile-title:visible')
      .filter({ hasText: longRecipeName });
    await expect(clippedTitle).toHaveCount(1);
    await expect(clippedTitle).toBeVisible();
    await expect(clippedTitle).toHaveCSS('white-space', 'nowrap');
    await expect(clippedTitle).toHaveCSS('text-overflow', 'ellipsis');
    const clippedTitleWidths = await clippedTitle.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));
    expect(clippedTitleWidths.scrollWidth).toBeGreaterThan(clippedTitleWidths.clientWidth);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBeTruthy();

    await page.setViewportSize({ width: 1280, height: 900 });
    const firstHeader = page.locator('.find-recipes-list thead th').first();
    await expect(firstHeader).toHaveCSS('font-size', '16px');
    await expect(firstHeader).toHaveCSS('text-transform', 'none');
    await expect(firstHeader).toHaveCSS('text-align', 'left');
    await expect(page.locator('.find-recipes-list')).toHaveCSS('display', 'grid');
    await expect(
      page.locator('.find-recipes-list tbody td[data-explorer-column="name"]').first(),
    ).toHaveCSS('white-space', 'nowrap');
    const firstColumnShare = await firstHeader.evaluate((header) => {
      const tableWidth = header.closest('table')?.getBoundingClientRect().width ?? 0;
      return header.getBoundingClientRect().width / tableWidth;
    });
    expect(firstColumnShare).toBeLessThanOrEqual(0.55);
    const columnStartOffsets = await page
      .locator('.find-recipes-list thead th:visible')
      .evaluateAll((headers) =>
        headers.flatMap((header) => {
          const column = header.getAttribute('data-explorer-column');
          if (column === 'score' || column === 'starred' || column === 'hearted') return [];
          const sortLink = header.querySelector('.recipe-list-sort-header');
          const cell = Array.from(
            header.closest('table')?.querySelectorAll('tbody tr:first-child td') ?? [],
          ).find((candidate) => candidate.getAttribute('data-explorer-column') === column);
          if (!sortLink || !cell) return [];
          const headerRange = document.createRange();
          headerRange.selectNodeContents(sortLink);
          const cellRange = document.createRange();
          cellRange.selectNodeContents(cell);
          return [
            {
              column,
              offset:
                headerRange.getBoundingClientRect().left - cellRange.getBoundingClientRect().left,
              expectedOffset:
                Number.parseFloat(getComputedStyle(header).paddingLeft) -
                Number.parseFloat(getComputedStyle(cell).paddingLeft),
            },
          ];
        }),
      );
    expect(
      columnStartOffsets.every(
        ({ offset, expectedOffset }) =>
          Number.isFinite(offset) && Math.abs(offset - expectedOffset) < 2,
      ),
      JSON.stringify(columnStartOffsets),
    ).toBe(true);
    await expect(
      page.locator('.find-recipes-list tbody tr').first().locator('td').first(),
    ).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(
      page.locator('.find-recipes-list tbody tr').first().locator('td:first-child a'),
    ).toHaveCSS('font-weight', '400');
    await captureScreenshot(page, 'find-recipes-populated-list');
    await page.setViewportSize({ width: 390, height: 844 });
    await captureScreenshot(page, 'find-recipes-populated-list-mobile');
    await page.setViewportSize({ width: 1280, height: 900 });
    await page
      .locator('.find-recipes-list th[data-explorer-column="publication"] .recipe-list-sort-header')
      .click({ button: 'right' });
    const filterOptionLabel = page
      .locator('.recipe-column-filter-popover .recipe-column-filter-option span')
      .first();
    await expect(filterOptionLabel).toHaveCSS('font-size', '16px');
    await expect(filterOptionLabel).toHaveCSS('text-transform', 'none');

    for (const index of [3, 4, 5, 6, 7, 8]) {
      await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
        name: `Grid stripe recipe ${index}`,
        state: 'want_to_try',
        totalTime: 10 + index,
        notes: '',
      });
    }

    await page.goto('/recipes/find?sort=name&direction=asc&page=1&view=grid');
    const desktopGridCards = page.locator('.find-recipes-grid li');
    await expect(desktopGridCards).toHaveCount(8);
    const desktopGridCardHeights = await desktopGridCards.evaluateAll((cards) =>
      cards.map((card) => Math.round(card.getBoundingClientRect().height)),
    );
    expect(new Set(desktopGridCardHeights).size).toBe(1);
    await expect(desktopGridCards.first()).toHaveCSS('height', '234px');
    await expect(desktopGridCards.first()).toHaveAttribute('data-stripe-cell', 'odd');
    await expect(desktopGridCards.nth(1)).toHaveAttribute('data-stripe-cell', 'even');
    const desktopGridStripeColors = await desktopGridCards.evaluateAll((cards) =>
      cards.slice(0, 2).map((card) => getComputedStyle(card).backgroundColor),
    );
    expect(desktopGridStripeColors[0]).not.toBe(desktopGridStripeColors[1]);
    await expect(desktopGridCards.first()).toHaveCSS(
      'box-shadow',
      'rgba(36, 40, 32, 0.18) 0px 4px 12px 0px',
    );

    async function checkGridRowStarts(
      columnCount: number,
      candidateWidths = [
        760, 800, 840, 880, 920, 960, 1000, 1040, 1080, 1120, 1160, 1200, 1240, 1280, 1360, 1500,
      ],
    ) {
      let matchedColumns = false;
      for (const width of candidateWidths) {
        await page.setViewportSize({ width, height: 900 });
        const actualColumns = await desktopGridCards.evaluateAll((cards) => {
          const firstTop = cards[0]?.getBoundingClientRect().top;
          if (firstTop === undefined) return 0;
          return cards.filter((card) => Math.abs(card.getBoundingClientRect().top - firstTop) < 1)
            .length;
        });
        if (actualColumns !== columnCount) continue;
        matchedColumns = true;
        break;
      }

      expect(matchedColumns).toBe(true);
      const secondRowStart = desktopGridCards.nth(columnCount);
      const secondRowNextCard = desktopGridCards.nth(columnCount + 1);
      await expect(desktopGridCards.first()).toHaveAttribute('data-stripe-cell', 'odd');
      await expect(desktopGridCards.nth(1)).toHaveAttribute('data-stripe-cell', 'even');
      await expect(secondRowStart).toHaveAttribute('data-stripe-cell', 'even');
      await expect(secondRowNextCard).toHaveAttribute('data-stripe-cell', 'odd');
      const stripeColors = await Promise.all(
        [desktopGridCards.first(), desktopGridCards.nth(1), secondRowStart, secondRowNextCard].map(
          (card) => card.evaluate((element) => getComputedStyle(element).backgroundColor),
        ),
      );
      expect(stripeColors[0]).not.toBe(stripeColors[1]);
      expect(stripeColors[2]).toBe(stripeColors[1]);
      expect(stripeColors[3]).toBe(stripeColors[0]);
      await expect(desktopGridCards.first().locator('.find-recipes-grid-metadata')).toHaveCSS(
        'color',
        'rgb(36, 40, 32)',
      );
      await expect(desktopGridCards.nth(1).locator('.find-recipes-grid-metadata')).toHaveCSS(
        'color',
        'rgb(36, 40, 32)',
      );
      if (columnCount === 3) {
        await expect(desktopGridCards.nth(6)).toHaveAttribute('data-stripe-cell', 'odd');
        await expect(desktopGridCards.nth(7)).toHaveAttribute('data-stripe-cell', 'even');
        const thirdRowStripeColors = await Promise.all(
          [desktopGridCards.nth(6), desktopGridCards.nth(7)].map((card) =>
            card.evaluate((element) => getComputedStyle(element).backgroundColor),
          ),
        );
        expect(thirdRowStripeColors).toEqual(stripeColors.slice(0, 2));
      }
    }

    await checkGridRowStarts(3);
    await checkGridRowStarts(4);
    await checkGridRowStarts(5, [1414]);
    await checkGridRowStarts(5, [1440]);
    await checkGridRowStarts(5, [1920]);
    await page.setViewportSize({ width: 1280, height: 900 });
    await captureScreenshot(page, 'find-recipes-populated-grid');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(desktopGridCards).toHaveCount(8);
    await captureScreenshot(page, 'find-recipes-populated-grid-mobile');
    await page.setViewportSize({ width: 1280, height: 900 });
    await desktopGridCards.first().locator('a').hover();
    await expect(desktopGridCards.first().locator('strong')).toHaveCSS(
      'text-decoration-line',
      'underline',
    );

    const emptyQuery = `no-matching-recipe-${randomUUID()}`;
    await page.goto(
      `/recipes/find?q=${encodeURIComponent(emptyQuery)}&sort=name&direction=asc&view=list`,
    );
    await expect(page.getByText('0 recipes found')).toBeVisible();
    await expect(page.getByText('No recipes match these search criteria.')).toBeVisible();
    await captureScreenshot(page, 'find-recipes-empty-list');
    await page.setViewportSize({ width: 390, height: 844 });
    await captureScreenshot(page, 'find-recipes-empty-list-mobile');
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(
      `/recipes/find?q=${encodeURIComponent(emptyQuery)}&sort=name&direction=asc&view=grid`,
    );
    await expect(page.getByText('No recipes match these search criteria.')).toBeVisible();
    await captureScreenshot(page, 'find-recipes-empty-grid');
    await page.setViewportSize({ width: 390, height: 844 });
    await captureScreenshot(page, 'find-recipes-empty-grid-mobile');
  } finally {
    await Promise.all([deleteTestUser(request, user), deleteTestUser(request, otherUser)]);
  }
});

test('Find Recipes shows a recoverable query error and preserves filters @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const filter = JSON.stringify({ field: 'unsupported_field', operator: 'contains', value: 'x' });

  try {
    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/publications$/);
    await page.goto(`/recipes/find?filter=${encodeURIComponent(filter)}&tab=query&view=grid`);

    await expect(
      page.getByRole('alert').filter({ hasText: 'Unable to search recipes.' }),
    ).toHaveText('Unable to search recipes. Your query refinements are preserved. Try again.');
    await expect(page.getByRole('searchbox', { name: 'Search recipes' })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'Query' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.recipe-empty-state')).toHaveCount(0);
    await expect(page).toHaveURL((url) => {
      const params = new URL(url).searchParams;
      return !params.has('q') && params.get('filter') === filter && params.get('tab') === 'query';
    });
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find Details exposes filter and sort controls for every visible recipe column @e2e', async ({
  page,
  request,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 1280) <= 720,
    'Details table column controls are desktop-only.',
  );
  test.setTimeout(90_000);
  const user = await createTestUser(request);

  try {
    const config = await getLocalSupabaseConfig();
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: 'Visible column coverage recipe',
      state: 'want_to_try',
      totalTime: null,
      notes: '',
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/publications$/);
    const table = page.locator('.find-recipes-list');
    const findVisibleColumns = defaultRecipeColumnOrder.filter((key) => key !== 'name');
    const findColumnGroups = [findVisibleColumns.slice(0, 30), findVisibleColumns.slice(30)];
    for (const visibleColumns of findColumnGroups) {
      await saveExplorerState(request, config, user, 'recipes-find', visibleColumns);
      await page.goto(
        '/recipes/find?q=Visible%20column%20coverage&sort=name&direction=asc&view=details',
      );
      await expect(table.locator('tbody tr')).toHaveCount(1);
      const visibleColumnKeys = new Set(
        (
          (await page.locator('.explorer-list-preferences').getAttribute('data-visible-columns')) ??
          ''
        ).split(/\s+/),
      );
      const displayedColumns = explorerColumnDefinitions['recipes-find'].filter(({ key }) =>
        visibleColumnKeys.has(key),
      );
      await expect(table.locator('thead th:visible')).toHaveCount(displayedColumns.length);
      for (const { key, label } of displayedColumns) {
        const header = table.locator(`thead th[data-explorer-column="${key}"]:visible`);
        await expect(header).toBeVisible();
        await expect(header.locator('.recipe-column-filter-trigger-compact')).toHaveCount(0);
        await expect(header.getByRole('button', { name: `Filter ${label}` })).toHaveCount(0);
        await expect(header.getByRole('link', { name: `Sort by ${label} ` })).toHaveCount(1);
        await expect(header.locator('.recipe-column-filter')).toHaveCount(1);
        await header.scrollIntoViewIfNeeded();
        await page.evaluate(
          () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
            ),
        );
        await header.locator('.recipe-list-sort-header').click({ button: 'right' });
        const filterPopover = header.locator('.recipe-column-filter-popover');
        await expect(filterPopover).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(filterPopover).toHaveCount(0);
      }
      await expectRecipeColumnHeaderSpacing(table);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    }
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find Details header labels wrap only between words @e2e', async ({ page, request }) => {
  test.skip(
    (page.viewportSize()?.width ?? 1280) <= 720,
    'Details table header wrapping is desktop-only.',
  );
  const user = await createTestUser(request);

  try {
    const config = await getLocalSupabaseConfig();
    await saveExplorerState(request, config, user, 'recipes-find', ['main_ingredients']);
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: 'Header word wrap recipe',
      state: 'want_to_try',
      totalTime: null,
      notes: '',
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/publications$/);
    await page.goto('/recipes/find?q=Header%20word%20wrap&sort=name&direction=asc&view=details');

    const label = page.locator(
      '.find-recipes-list th[data-explorer-column="main_ingredients"] .recipe-list-sort-header-label',
    );
    const metrics = await label.evaluate((element) => {
      const textNode = element.firstChild;
      if (!textNode || textNode.nodeType !== Node.TEXT_NODE) {
        throw new Error('Expected the Main Ingredients header label to be plain text.');
      }
      const text = textNode.textContent ?? '';
      const matches = [...text.matchAll(/\S+/gu)];
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (!context || matches.length < 2) throw new Error('Expected a measurable multiword label.');
      const sortLink = element.closest('.recipe-list-sort-header');
      if (!sortLink) throw new Error('Expected a sortable header link.');
      context.font = getComputedStyle(element).font;
      const wordWidths = matches.map((match) => context.measureText(match[0]).width);
      const longestWordWidth = Math.max(...wordWidths);
      const fullTextWidth = context.measureText(text).width;
      const probe = element.cloneNode(true) as HTMLSpanElement;
      probe.style.position = 'fixed';
      probe.style.left = '-10000px';
      probe.style.top = '0';
      probe.style.display = 'block';
      probe.style.minWidth = '0';
      probe.style.font = getComputedStyle(element).font;
      document.body.append(probe);
      const probeTextNode = probe.firstChild;
      if (!probeTextNode || probeTextNode.nodeType !== Node.TEXT_NODE) {
        probe.remove();
        throw new Error('Expected the cloned header label to contain plain text.');
      }
      const lineCount = () => {
        const range = document.createRange();
        range.selectNodeContents(probe);
        return range.getClientRects().length;
      };
      const wordFragmentCounts = () =>
        matches.map((match) => {
          const start = match.index ?? 0;
          const range = document.createRange();
          range.setStart(probeTextNode, start);
          range.setEnd(probeTextNode, start + match[0].length);
          return range.getClientRects().length;
        });

      const wrapWidth = (longestWordWidth + fullTextWidth) / 2;
      probe.style.width = `${wrapWidth}px`;
      const wrapsAtSpace = lineCount() > 1;
      const spaceWrapWordFragments = wordFragmentCounts();

      const narrowWidth = Math.max(1, longestWordWidth / 2);
      probe.style.width = `${narrowWidth}px`;
      const narrowWordFragments = wordFragmentCounts();
      probe.remove();

      return { wrapsAtSpace, spaceWrapWordFragments, narrowWordFragments };
    });
    expect(metrics.wrapsAtSpace).toBe(true);
    expect(metrics.spaceWrapWordFragments.every((count) => count === 1)).toBe(true);
    expect(metrics.narrowWordFragments.every((count) => count === 1)).toBe(true);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find and publication Details keep headers sticky and fit visible cells @e2e', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const publicationId = await createSearchTestPublication(
    request,
    config,
    user,
    `Auto-fit viewport publication ${randomUUID()}`,
  );
  const visibleNames = Array.from(
    { length: 12 },
    (_, index) => `Auto-fit viewport row ${String(index).padStart(2, '0')}`,
  );
  const offscreenLongName = `Auto-fit viewport row ZZ ${'W'.repeat(100)}`;

  try {
    for (const name of [...visibleNames, offscreenLongName]) {
      await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
        name,
        state: 'want_to_try',
        totalTime: null,
        notes: '',
        publicationId,
      });
    }

    await page.setViewportSize({ width: 721, height: 540 });
    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();

    const horizontalWidths: Record<string, number> = {
      publication: 320,
      publication_page: 320,
      recipe_url: 320,
    };
    const sharedVisibleColumns = [
      'state',
      'makes',
      'equipment',
      'recipe_url',
      'occasion_details',
      'serves',
      'food_type',
      'meal_type',
      'cuisine',
      'tags',
      'main_ingredients',
      'publication_page',
    ];
    const contexts = [
      {
        key: 'recipes-find',
        path: '/recipes/find?q=Auto-fit%20viewport&sort=name&direction=asc&view=details',
        tableSelector: '.recipe-list-scroll > .find-recipes-list',
        visibleColumns: ['publication', ...sharedVisibleColumns],
      },
      {
        key: `publication-recipes:${publicationId}`,
        path: `/publications/${publicationId}?view=details&sort=name&direction=asc`,
        tableSelector: '.recipe-list-scroll > .publication-recipe-list',
        visibleColumns: sharedVisibleColumns,
      },
    ];

    for (const context of contexts) {
      const narrowWidths = Object.fromEntries(
        context.visibleColumns.map((column) => [column, horizontalWidths[column] ?? 40]),
      );
      await saveExplorerState(
        request,
        config,
        user,
        context.key,
        context.visibleColumns,
        narrowWidths,
      );
      const persistedStateResponse = await request.get(
        `${config.apiUrl}/rest/v1/explorer_state?select=state&context_key=eq.${encodeURIComponent(context.key)}`,
        {
          headers: {
            apikey: config.anonKey,
            Authorization: `Bearer ${user.accessToken}`,
          },
        },
      );
      expect(persistedStateResponse.ok(), await persistedStateResponse.text()).toBeTruthy();
      const [savedExplorerState] = (await persistedStateResponse.json()) as {
        state: { display_preferences: { visible_columns: string[] } };
      }[];
      expect(savedExplorerState?.state.display_preferences.visible_columns).toContain('makes');
      await page.goto(context.path);
      const table = page.locator(context.tableSelector);
      const rows = table.locator('tbody tr');
      await expect(rows).toHaveCount(visibleNames.length + 1);
      await expect(table.locator('thead th[data-explorer-column="makes"]')).toBeVisible();

      const originalHeaderRow = table.locator('thead tr');
      await originalHeaderRow.scrollIntoViewIfNeeded();
      const headerDocumentTop = await originalHeaderRow.evaluate(
        (element) => element.getBoundingClientRect().top + window.scrollY,
      );
      await page.evaluate((top) => window.scrollTo(0, top), headerDocumentTop);
      await page.evaluate(() => window.scrollBy(0, 80));
      const stickyHeaderOverlay = page.locator('.recipe-list-sticky-header');
      const stickyHeader = stickyHeaderOverlay.locator('thead tr');
      await expect(stickyHeader).toBeVisible();
      const stickyHeaderTabIndexes = await stickyHeaderOverlay
        .locator('a[href], button, input, select, textarea, [tabindex]')
        .evaluateAll((elements) => elements.map((element) => (element as HTMLElement).tabIndex));
      expect(stickyHeaderTabIndexes.every((tabIndex) => tabIndex < 0)).toBe(true);
      await expect
        .poll(async () => Math.round((await stickyHeader.boundingBox())?.y ?? -999))
        .toBe(0);

      const firstRowTop = (await rows.first().boundingBox())?.y;
      if (firstRowTop === undefined)
        throw new Error('Expected the first recipe row to be visible.');
      await page.evaluate(() => window.scrollBy(0, 80));
      await expect
        .poll(async () => Math.round((await stickyHeader.boundingBox())?.y ?? -999))
        .toBe(0);
      expect((await originalHeaderRow.boundingBox())?.y ?? 0).toBeLessThan(0);
      const scrolledRowTop = (await rows.first().boundingBox())?.y;
      if (scrolledRowTop === undefined)
        throw new Error('Expected recipe rows to remain measurable.');
      expect(firstRowTop - scrolledRowTop).toBeGreaterThanOrEqual(70);

      const longRow = rows.filter({ hasText: offscreenLongName });
      await expect(longRow).toHaveCount(1);
      expect((await longRow.boundingBox())?.y ?? 0).toBeGreaterThan(
        page.viewportSize()?.height ?? 0,
      );

      await expectRecipeColumnHeaderSpacing(table);
      const headerInsets = await table.locator('thead th:visible').evaluateAll((headers) =>
        headers.map((header) => {
          const style = getComputedStyle(header);
          return {
            left: Number.parseFloat(style.paddingLeft),
            right: Number.parseFloat(style.paddingRight),
          };
        }),
      );
      expect(headerInsets.every(({ left, right }) => Math.abs(left - right) <= 0.5)).toBe(true);
      const horizontalScroller = page.locator('.recipe-list-scroll');
      const scrollGeometry = await horizontalScroller.evaluate((element) => {
        const table = element.querySelector<HTMLElement>('table');
        return {
          scrollWidth: element.scrollWidth,
          clientWidth: element.clientWidth,
          tableWidth: table?.getBoundingClientRect().width,
          gridTemplateColumns: table ? getComputedStyle(table).gridTemplateColumns : null,
          displayedColumns: Array.from(
            table?.querySelectorAll<HTMLElement>('thead th[data-explorer-column]') ?? [],
            (header) => header.dataset.explorerColumn,
          ),
        };
      });
      expect(
        scrollGeometry.scrollWidth,
        JSON.stringify({ context: context.key, ...scrollGeometry }),
      ).toBeGreaterThan(scrollGeometry.clientWidth);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        page.viewportSize()?.width ?? 0,
      );
      const stickyNameHeader = stickyHeaderOverlay.locator('th[data-explorer-column="name"]');
      const initialNameLeft = (await stickyNameHeader.boundingBox())?.x;
      if (initialNameLeft === undefined)
        throw new Error('Expected the sticky Name header to be measurable.');
      await horizontalScroller.evaluate((element) => {
        element.scrollLeft = 80;
      });
      await expect
        .poll(() => horizontalScroller.evaluate((element) => element.scrollLeft))
        .toBeGreaterThan(0);
      const horizontalScrollLeft = await horizontalScroller.evaluate(
        (element) => element.scrollLeft,
      );
      await expect
        .poll(async () => Math.round((await stickyNameHeader.boundingBox())?.x ?? -999))
        .toBe(Math.round(initialNameLeft - horizontalScrollLeft));
      await horizontalScroller.evaluate((element) => {
        element.scrollLeft = 0;
      });
      await expect
        .poll(async () => Math.round((await stickyNameHeader.boundingBox())?.x ?? -999))
        .toBe(Math.round(initialNameLeft));

      const nameHeader = stickyNameHeader;
      const nameResizeHandle = nameHeader.locator('[data-explorer-resize-column="name"]');
      const initialNameWidth = (await nameHeader.boundingBox())?.width;
      if (initialNameWidth === undefined)
        throw new Error('Expected the Name header to be measurable.');
      await nameResizeHandle.dblclick();
      await expect
        .poll(async () => Math.round((await nameHeader.boundingBox())?.width ?? 0))
        .toBeGreaterThan(Math.round(initialNameWidth));
      expect(Math.round((await nameHeader.boundingBox())?.width ?? 0)).toBeLessThan(300);

      const stateHeader = stickyHeaderOverlay.locator('th[data-explorer-column="state"]');
      const initialStateWidth = (await stateHeader.boundingBox())?.width;
      if (initialStateWidth === undefined)
        throw new Error('Expected the State header to be measurable.');
      const fitAllHandle = nameHeader.locator('[data-explorer-fit-all-columns]');
      await expect(fitAllHandle).toBeVisible();
      await fitAllHandle.dblclick();
      await expect
        .poll(async () => Math.round((await stateHeader.boundingBox())?.width ?? 0))
        .toBeGreaterThan(Math.round(initialStateWidth));
      const stateCell = rows.first().locator(':scope > td[data-explorer-column="state"]');
      await expect(stateCell).toHaveCount(1);
      const minimumStateWidth = await stateCell.evaluate((cell) => {
        const style = getComputedStyle(cell);
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Expected a canvas context to measure State content.');
        context.font = style.font;
        const contentWidth = context.measureText(cell.textContent?.trim() ?? '').width;
        const horizontalSpace =
          Number.parseFloat(style.paddingLeft) +
          Number.parseFloat(style.paddingRight) +
          Number.parseFloat(style.borderLeftWidth) +
          Number.parseFloat(style.borderRightWidth);
        return Math.ceil(contentWidth + horizontalSpace);
      });
      const fittedStateWidth = (await stateHeader.boundingBox())?.width;
      if (fittedStateWidth === undefined)
        throw new Error('Expected the fitted State column to be measurable.');
      expect(fittedStateWidth).toBeGreaterThanOrEqual(minimumStateWidth);

      await longRow.scrollIntoViewIfNeeded();
      const longRowBounds = await longRow.boundingBox();
      expect(longRowBounds?.y).toBeLessThan(page.viewportSize()?.height ?? 0);
      expect((longRowBounds?.y ?? 0) + (longRowBounds?.height ?? 0)).toBeGreaterThan(0);
      await fitAllHandle.dblclick();
      await expect
        .poll(async () => Math.round((await nameHeader.boundingBox())?.width ?? 0))
        .toBe(720);
      const nextColumn = context.key === 'recipes-find' ? 'publication' : 'state';
      const nextHeader = stickyHeaderOverlay.locator(`th[data-explorer-column="${nextColumn}"]`);
      await expect(nextHeader).toHaveCount(1);
      await horizontalScroller.evaluate((scroller) => {
        const name = scroller.querySelector<HTMLElement>('th[data-explorer-column="name"]');
        if (!name) throw new Error('Expected the Name header inside the horizontal scroller.');
        const scrollerBounds = scroller.getBoundingClientRect();
        const nameBounds = name.getBoundingClientRect();
        scroller.scrollLeft += nameBounds.right - (scrollerBounds.right - 20);
      });
      await expect
        .poll(() => horizontalScroller.evaluate((element) => element.scrollLeft))
        .toBeGreaterThan(0);
      const originalNameHeader = table.locator('th[data-explorer-column="name"]');
      await expect
        .poll(async () => {
          const [originalBounds, stickyBounds] = await Promise.all([
            originalNameHeader.boundingBox(),
            nameHeader.boundingBox(),
          ]);
          if (!originalBounds || !stickyBounds) return null;
          return Math.round(originalBounds.x - stickyBounds.x);
        })
        .toBe(0);
      const [nameBounds, nameHandleBounds, nextBounds, scrollerBounds] = await Promise.all([
        nameHeader.boundingBox(),
        nameResizeHandle.boundingBox(),
        nextHeader.boundingBox(),
        horizontalScroller.boundingBox(),
      ]);
      if (!nameBounds || !nameHandleBounds || !nextBounds || !scrollerBounds) {
        throw new Error('Expected the Name divider and following column to be measurable.');
      }
      expect(
        Math.abs(
          nameHandleBounds.x + nameHandleBounds.width / 2 - (nameBounds.x + nameBounds.width),
        ),
      ).toBeLessThanOrEqual(1);
      expect(nextBounds.x).toBeGreaterThanOrEqual(nameBounds.x + nameBounds.width);
      expect(nameHandleBounds.x).toBeGreaterThanOrEqual(scrollerBounds.x - 1);
      expect(nameHandleBounds.x + nameHandleBounds.width).toBeLessThanOrEqual(
        scrollerBounds.x + scrollerBounds.width + 1,
      );
      await page.mouse.move(
        nameHandleBounds.x + nameHandleBounds.width / 2 - 2,
        nameHandleBounds.y + nameHandleBounds.height / 2,
      );
      await page.mouse.down();
      await page.mouse.move(
        nameHandleBounds.x + nameHandleBounds.width / 2 - 42,
        nameHandleBounds.y + nameHandleBounds.height / 2,
        { steps: 4 },
      );
      await page.mouse.up();
      await expect
        .poll(async () => Math.round((await nameHeader.boundingBox())?.width ?? 0))
        .toBe(680);
      await horizontalScroller.evaluate((element) => {
        element.scrollLeft = 0;
      });
      await expect
        .poll(async () => horizontalScroller.evaluate((element) => element.scrollLeft))
        .toBe(0);
      await expect
        .poll(async () => {
          const [originalBounds, stickyBounds] = await Promise.all([
            originalNameHeader.boundingBox(),
            nameHeader.boundingBox(),
          ]);
          if (!originalBounds || !stickyBounds) return null;
          return Math.round(originalBounds.x - stickyBounds.x);
        })
        .toBe(0);
      await fitAllHandle.dblclick();
      await expect
        .poll(async () => Math.round((await nameHeader.boundingBox())?.width ?? 0))
        .toBe(720);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        page.viewportSize()?.width ?? 0,
      );

      const stateUrl = `${config.apiUrl}/rest/v1/explorer_state?select=state&context_key=eq.${encodeURIComponent(context.key)}`;
      const stateHeaders = {
        apikey: config.anonKey,
        Authorization: `Bearer ${user.accessToken}`,
      };
      await expect
        .poll(
          async () => {
            const response = await request.get(stateUrl, { headers: stateHeaders });
            expect(response.ok(), await response.text()).toBeTruthy();
            const [savedState] = (await response.json()) as {
              state: { display_preferences: { column_widths: Record<string, number> } };
            }[];
            return savedState.state.display_preferences.column_widths.name;
          },
          { timeout: 10_000 },
        )
        .toBe(720);
      const stateResponse = await request.get(stateUrl, { headers: stateHeaders });
      expect(stateResponse.ok(), await stateResponse.text()).toBeTruthy();
      const [savedState] = (await stateResponse.json()) as {
        state: { display_preferences: { column_widths: Record<string, number> } };
      }[];
      expect(savedState.state.display_preferences.column_widths.name).toBe(720);
    }

    await page.setViewportSize({ width: 720, height: 540 });
    await expect(page.locator('.recipe-list-sticky-header')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()?.width ?? 0,
    );
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Publication Details keeps the edit action clear of recipe names @e2e', async ({
  page,
  request,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 1280) <= 720,
    'Publication Details uses mobile rows at this viewport.',
  );
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const publicationId = await createSearchTestPublication(
    request,
    config,
    user,
    `Edit action width publication ${randomUUID()}`,
  );
  const recipeName = 'Crisp Chickpea Flatbread';

  try {
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: recipeName,
      state: 'want_to_try',
      totalTime: null,
      notes: '',
      publicationId,
    });
    await saveExplorerState(request, config, user, `publication-recipes:${publicationId}`, [], {
      name: 40,
    });

    await page.setViewportSize({ width: 721, height: 540 });
    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await page.goto(`/publications/${publicationId}?view=details&sort=name&direction=asc`);

    const nameCell = page
      .locator('.publication-recipe-list tbody tr')
      .filter({ hasText: recipeName })
      .locator('td[data-explorer-column="name"]');
    await expect(nameCell).toBeVisible();
    const geometry = await nameCell.evaluate((cell) => {
      const actions = cell.querySelector<HTMLElement>('.publication-recipe-title-actions');
      const title = cell.querySelector<HTMLElement>('.mobile-details-title-text');
      const edit = cell.querySelector<HTMLElement>('.publication-recipe-edit-link');
      const titleText = title?.textContent?.trim() ?? '';
      const measurementContext = document.createElement('canvas').getContext('2d');
      if (!actions || !title || !edit || !measurementContext) {
        throw new Error('Expected the Name cell title and edit controls to be measurable.');
      }

      measurementContext.font = getComputedStyle(title).font;
      const longestWordWidth = Math.max(
        ...titleText.split(/\s+/).map((word) => measurementContext.measureText(word).width),
      );
      const cellStyle = getComputedStyle(cell);
      const cellPadding =
        Number.parseFloat(cellStyle.paddingLeft) + Number.parseFloat(cellStyle.paddingRight);
      const columnWidth = cell.getBoundingClientRect().width;
      const editBounds = edit.getBoundingClientRect();

      return {
        columnWidth,
        requiredWidth:
          cellPadding +
          editBounds.width +
          Number.parseFloat(getComputedStyle(actions).columnGap) +
          longestWordWidth,
        editLeft: editBounds.left,
        textRight: title.getBoundingClientRect().right,
      };
    });

    expect(geometry.columnWidth).toBeGreaterThanOrEqual(geometry.requiredWidth - 1);
    expect(geometry.textRight).toBeLessThanOrEqual(geometry.editLeft + 1);

    await page.setViewportSize({ width: 720, height: 540 });
    const mobileGeometry = await nameCell.evaluate((cell) => {
      const title = cell.querySelector<HTMLElement>('.mobile-details-title-text');
      const edit = cell.querySelector<HTMLElement>('.publication-recipe-edit-link');
      if (!title || !edit) {
        throw new Error('Expected the mobile Name cell title and edit controls.');
      }
      const editBounds = edit.getBoundingClientRect();
      return {
        textRight: title.getBoundingClientRect().right,
        editLeft: editBounds.left,
        editWidth: editBounds.width,
        editHeight: editBounds.height,
      };
    });
    expect(mobileGeometry.editWidth).toBeGreaterThanOrEqual(44);
    expect(mobileGeometry.editHeight).toBeGreaterThanOrEqual(44);
    expect(mobileGeometry.textRight).toBeLessThanOrEqual(mobileGeometry.editLeft + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      720,
    );
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Publication Details lets users clear columns and preserves other filters @e2e', async ({
  page,
  request,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 1280) <= 720,
    'Publication Details desktop toolbar controls are desktop-only.',
  );
  test.setTimeout(60_000);
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const publicationId = await createSearchTestPublication(
      request,
      config,
      user,
      `Clear columns publication ${randomUUID()}`,
    );
    const starredRecipeName = `Clear columns starred ${randomUUID()}`;
    const unstarredRecipeName = `Clear columns unstarred ${randomUUID()}`;
    const starredRecipeId = await createContractRecipe(
      request,
      config.apiUrl,
      config.anonKey,
      user.accessToken,
      {
        name: starredRecipeName,
        state: 'want_to_try',
        totalTime: null,
        notes: '',
        publicationId,
      },
    );
    await setContractRecipeMarker(
      request,
      config.apiUrl,
      config.anonKey,
      user.accessToken,
      starredRecipeId,
      'star',
    );
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: unstarredRecipeName,
      state: 'want_to_try',
      totalTime: null,
      notes: '',
      publicationId,
    });

    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 900 });

    const starredFilter = { field: 'starred', operator: 'is', value: ['true'] };
    const params = new URLSearchParams({
      column_name: '__none__',
      filter: JSON.stringify(starredFilter),
      sort: 'state',
      direction: 'desc',
      page: '3',
      view: 'details',
    });
    const filteredPath = `/publications/${publicationId}?${params.toString()}`;
    await page.goto(filteredPath);

    await page.setViewportSize({ width: 641, height: 900 });
    await page.getByRole('button', { name: 'Choose List columns' }).click();
    await expect(page.getByRole('group', { name: 'List columns' })).toBeVisible();
    const columnChooserLayers = await page.evaluate(() => {
      const navigation = document.querySelector<HTMLElement>('.private-nav');
      const controls = document.querySelector<HTMLElement>('.explorer-list-preferences-controls');
      const chooser = document.querySelector<HTMLElement>('.explorer-list-preferences-popover');
      if (!navigation || !controls || !chooser) return null;
      const navigationBounds = navigation.getBoundingClientRect();
      const chooserBounds = chooser.getBoundingClientRect();
      const overlapsNavigation =
        chooserBounds.left < navigationBounds.right &&
        chooserBounds.right > navigationBounds.left &&
        chooserBounds.top < navigationBounds.bottom &&
        chooserBounds.bottom > navigationBounds.top;
      const overlapPoint = {
        x: Math.max(chooserBounds.left, navigationBounds.left) + 10,
        y: Math.max(chooserBounds.top, navigationBounds.top) + 20,
      };
      const topmostAtOverlap = document.elementFromPoint(overlapPoint.x, overlapPoint.y);
      return {
        controlsZIndex: Number.parseInt(getComputedStyle(controls).zIndex, 10),
        navigationZIndex: Number.parseInt(getComputedStyle(navigation).zIndex, 10),
        overlapsNavigation,
        topmostAtOverlapIsChooser: Boolean(topmostAtOverlap && chooser.contains(topmostAtOverlap)),
      };
    });
    if (!columnChooserLayers) throw new Error('Expected navigation and column chooser layers.');
    expect(columnChooserLayers.controlsZIndex).toBeGreaterThan(
      columnChooserLayers.navigationZIndex,
    );
    expect(columnChooserLayers.overlapsNavigation).toBe(true);
    expect(columnChooserLayers.topmostAtOverlapIsChooser).toBe(true);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 900 });

    await expect(page.getByText('0 recipes found')).toBeVisible();
    await expect(page.getByText('No recipes match these column filters.')).toBeVisible();

    const desktopClear = page.getByRole('link', { name: 'Clear columns', exact: true });
    await expect(desktopClear).toBeVisible();
    await desktopClear.focus();
    await expect(desktopClear).toBeFocused();
    await page.keyboard.press('Enter');

    const expectOnlyStarredRecipe = async () => {
      await expect(page.getByText('1 recipe found')).toBeVisible();
      await expect(page.getByText(starredRecipeName, { exact: true })).toBeVisible();
      await expect(page.getByText(unstarredRecipeName, { exact: true })).toHaveCount(0);
      const currentUrl = new URL(page.url());
      expect(currentUrl.pathname).toBe(`/publications/${publicationId}`);
      expect(currentUrl.searchParams.has('column_name')).toBe(false);
      expect(currentUrl.searchParams.get('filter')).toBe(JSON.stringify(starredFilter));
      expect(currentUrl.searchParams.get('sort')).toBe('state');
      expect(currentUrl.searchParams.get('direction')).toBe('desc');
      expect(currentUrl.searchParams.get('page') ?? '1').toBe('1');
      expect(currentUrl.searchParams.get('view')).toBe('details');
    };
    await expectOnlyStarredRecipe();
    await expect(page.getByRole('link', { name: 'Clear columns', exact: true })).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(filteredPath);
    const mobileFilters = page.getByRole('navigation', {
      name: 'Filter publication recipe columns',
    });
    await expect(
      mobileFilters.getByRole('button', { name: 'Clear columns', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Clear columns', exact: true })).toBeHidden();
    await mobileFilters.getByRole('button', { name: 'Clear columns', exact: true }).click();
    await expectOnlyStarredRecipe();
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Publication Details filters visible columns and sorts by Tags @e2e', async ({
  page,
  request,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 1280) <= 720,
    'Details table column controls are desktop-only.',
  );
  test.setTimeout(90_000);
  const user = await createTestUser(request);

  try {
    const config = await getLocalSupabaseConfig();
    const publicationId = await createSearchTestPublication(
      request,
      config,
      user,
      'Visible column publication',
    );
    const alphabeticTagId = await createSearchTestTag(request, config, user, 'Aardvark');
    const zebraTagId = await createSearchTestTag(request, config, user, 'Zebra');
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: 'Tag Sort Alpha Name',
      state: 'want_to_try',
      totalTime: null,
      notes: '',
      publicationId,
      tagIds: [zebraTagId],
    });
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: 'Tag Sort Zulu Name',
      state: 'want_to_try',
      totalTime: null,
      notes: '',
      publicationId,
      tagIds: [alphabeticTagId],
    });
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: 'Tag Sort Outside Name',
      state: 'want_to_try',
      totalTime: null,
      notes: '',
      tagIds: [alphabeticTagId],
    });
    const publicationContext = `publication-recipes:${publicationId}`;
    const publicationVisibleColumns = defaultRecipeColumnOrder.filter(
      (key) => key !== 'publication' && key !== 'name',
    );
    const publicationColumnGroups = [
      publicationVisibleColumns.slice(0, 30),
      publicationVisibleColumns.slice(30),
    ];
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/publications$/);
    const table = page.locator('.publication-recipe-list');
    const rows = table.locator('tbody tr');
    for (const visibleColumns of publicationColumnGroups) {
      await saveExplorerState(request, config, user, publicationContext, visibleColumns);
      await page.goto(`/publications/${publicationId}?view=details&sort=name&direction=asc`);
      await expect(rows).toHaveCount(2);
      const visibleColumnKeys = new Set(
        (
          (await page.locator('.explorer-list-preferences').getAttribute('data-visible-columns')) ??
          ''
        ).split(/\s+/),
      );
      for (const key of ['score', 'starred', 'hearted']) {
        if (!visibleColumnKeys.has(key)) {
          await expect(table.locator(`thead th[data-explorer-column="${key}"]`)).toBeHidden();
        }
      }
      const publicationColumns = explorerColumnDefinitions['publication-recipes'].filter(
        ({ key }) => visibleColumnKeys.has(key),
      );
      await expect(table.locator('thead th:visible')).toHaveCount(publicationColumns.length);
      for (const { key, label } of publicationColumns) {
        const header = table.locator(`thead th[data-explorer-column="${key}"]:visible`);
        await expect(header).toBeVisible();
        await expect(header.locator('.recipe-column-filter-trigger-compact')).toHaveCount(0);
        await expect(header.getByRole('button', { name: `Filter ${label}` })).toHaveCount(0);
        await expect(header.getByRole('link', { name: `Sort by ${label} ` })).toHaveCount(1);
        await expect(header.locator('.recipe-column-filter')).toHaveCount(1);
        await header.scrollIntoViewIfNeeded();
        await page.evaluate(
          () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
            ),
        );
        await header.locator('.recipe-list-sort-header').click({ button: 'right' });
        const filterPopover = header.locator('.recipe-column-filter-popover');
        await expect(filterPopover).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(filterPopover).toHaveCount(0);
      }
      await expectRecipeColumnHeaderSpacing(table);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    }

    await saveExplorerState(
      request,
      config,
      user,
      publicationContext,
      publicationVisibleColumns.slice(0, 30),
    );
    await page.goto(`/publications/${publicationId}?view=details&sort=name&direction=asc`);
    const firstRecipeName = () =>
      rows.first().locator('.publication-recipe-title-link').textContent();
    await page.getByRole('link', { name: 'Sort by Tags ascending' }).click();
    await expect(page).toHaveURL(/[?&]sort=tags(?:&|$)/);
    await expect.poll(firstRecipeName).toBe('Tag Sort Zulu Name');
    await page.getByRole('link', { name: 'Sort by Tags descending' }).click();
    await expect(page).toHaveURL(/[?&]direction=desc(?:&|$)/);
    await expect.poll(firstRecipeName).toBe('Tag Sort Alpha Name');

    const tagHeader = table.locator('thead th[data-explorer-column="tags"]');
    await tagHeader.locator('.recipe-list-sort-header').click({ button: 'right' });
    const tagFilter = tagHeader.locator('.recipe-column-filter-popover');
    await expect(tagFilter.getByRole('checkbox', { name: 'Zebra' })).toBeChecked();
    await tagFilter.getByRole('checkbox', { name: 'Zebra' }).uncheck();
    await expect(rows).toHaveCount(2);
    await tagFilter.getByRole('button', { name: 'Apply' }).click();
    await expect(page).toHaveURL(/[?&]column_tags=Aardvark(?:&|$)/);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Tag Sort Zulu Name');
    await expect(rows.first()).not.toContainText('Tag Sort Outside Name');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Tag column filters use individual values and match recipe membership @e2e', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  test.skip(
    (page.viewportSize()?.width ?? 1280) <= 720,
    'Details table column controls are desktop-only.',
  );
  const user = await createTestUser(request);

  try {
    const config = await getLocalSupabaseConfig();
    const publicationId = await createSearchTestPublication(
      request,
      config,
      user,
      'Tag membership publication',
    );
    const tagAId = await createSearchTestTag(request, config, user, 'Aardvark');
    const tagBId = await createSearchTestTag(request, config, user, 'Blueberry');
    const tagCId = await createSearchTestTag(request, config, user, 'Clementine');
    const recipes = [
      { name: 'Tag facet A only', tagIds: [tagAId] },
      { name: 'Tag facet A and B', tagIds: [tagAId, tagBId] },
      { name: 'Tag facet C only', tagIds: [tagCId] },
      { name: 'Tag facet no tags', tagIds: [] },
    ];
    for (const recipe of recipes) {
      await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
        ...recipe,
        state: 'want_to_try',
        totalTime: null,
        notes: '',
        publicationId,
      });
    }

    const facetResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/recipe_search_column_facet_values`,
      {
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
        },
        data: {
          p_query: 'Tag facet',
          p_filters: [],
          p_column_keys: ['tags'],
          p_publication_id: publicationId,
        },
      },
    );
    expect(facetResponse.ok(), await facetResponse.text()).toBeTruthy();
    const tagFacetCounts = Object.fromEntries(
      (
        (await facetResponse.json()) as {
          facet_value: string;
          recipe_count: number;
        }[]
      ).map(({ facet_value, recipe_count }) => [facet_value, recipe_count]),
    );
    expect(tagFacetCounts).toEqual({
      Aardvark: 2,
      Blueberry: 1,
      Clementine: 1,
      __blank__: 1,
    });

    await saveExplorerState(request, config, user, 'recipes-find', ['tags']);
    await saveExplorerState(request, config, user, `publication-recipes:${publicationId}`, [
      'tags',
    ]);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/publications$/);

    const contexts = [
      {
        tableSelector: '.find-recipes-list',
        url: '/recipes/find?q=Tag%20facet&sort=name&direction=asc&view=details',
      },
      {
        tableSelector: '.publication-recipe-list',
        url: `/publications/${publicationId}?view=details&sort=name&direction=asc`,
      },
    ];
    for (const { tableSelector, url } of contexts) {
      await page.goto(url);
      const table = page.locator(tableSelector);
      const rows = table.locator('tbody tr');
      await expect(rows).toHaveCount(4);
      const taggedOnlyRow = rows.filter({ hasText: 'Tag facet A only' });
      const tagChips = taggedOnlyRow.locator(
        'td[data-explorer-column="tags"] > ul[aria-label="Tags"]',
      );
      await expect(tagChips.locator('li')).toHaveText(['Aardvark']);

      const tagHeader = table.locator('thead th[data-explorer-column="tags"]');
      await expect
        .poll(async () => (await tagHeader.boundingBox())?.width ?? 0)
        .toBeGreaterThan(40);
      await tagHeader.scrollIntoViewIfNeeded();
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      await tagHeader.locator('.recipe-list-sort-header').click({ button: 'right' });
      const tagFilter = tagHeader.locator('.recipe-column-filter-popover');
      expect(
        (await new AxeBuilder({ page }).include('.recipe-column-filter-popover').analyze())
          .violations,
      ).toEqual([]);
      const tagTypeScope = tagFilter.getByRole('combobox', { name: 'Tag type scope' });
      const tagResult = tagFilter.getByRole('combobox', { name: 'Result' });
      const [scopeBounds, resultBounds] = await Promise.all([
        tagTypeScope.boundingBox(),
        tagResult.boundingBox(),
      ]);
      if (!scopeBounds || !resultBounds) {
        throw new Error('Expected tag filter controls to have measurable bounds.');
      }
      expect(Math.abs(scopeBounds.y - resultBounds.y)).toBeLessThan(1);
      expect(Math.abs(scopeBounds.width - resultBounds.width)).toBeLessThan(1);
      await expect(tagResult).toContainText('Any');
      for (const tag of ['Aardvark', 'Blueberry', 'Clementine']) {
        await expect(tagFilter.getByRole('checkbox', { name: tag, exact: true })).toBeChecked();
      }
      await expect(tagFilter.getByRole('checkbox', { name: 'Blank', exact: true })).toBeChecked();
      await expect(
        tagFilter.getByRole('checkbox', { name: 'Aardvark, Blueberry', exact: true }),
      ).toHaveCount(0);
      await tagFilter.getByRole('checkbox', { name: 'Blueberry', exact: true }).uncheck();
      await tagFilter.getByRole('checkbox', { name: 'Clementine', exact: true }).uncheck();
      await tagFilter.getByRole('checkbox', { name: 'Blank', exact: true }).uncheck();
      await expect(rows).toHaveCount(4);
      expect(new URL(page.url()).searchParams.has('column_tags')).toBe(false);
      await tagFilter.getByRole('button', { name: 'Apply' }).click();

      await expect(page).toHaveURL(/[?&]column_tags=Aardvark(?:&|$)/);
      await expect(rows).toHaveCount(2);
      await expect(rows.filter({ hasText: 'Tag facet A only' })).toHaveCount(1);
      await expect(rows.filter({ hasText: 'Tag facet A and B' })).toHaveCount(1);
      await expect(rows.filter({ hasText: 'Tag facet C only' })).toHaveCount(0);

      await expect
        .poll(async () => (await tagHeader.boundingBox())?.width ?? 0)
        .toBeGreaterThan(40);
      await tagHeader.locator('.recipe-list-sort-header').click({ button: 'right' });
      const multipleTagFilter = tagHeader.locator('.recipe-column-filter-popover');
      await expect(
        multipleTagFilter.getByRole('checkbox', { name: 'Aardvark', exact: true }),
      ).toBeChecked();
      await expect(
        multipleTagFilter.getByRole('checkbox', { name: 'Blueberry', exact: true }),
      ).not.toBeChecked();
      await expect(
        multipleTagFilter.getByRole('checkbox', { name: 'Clementine', exact: true }),
      ).not.toBeChecked();
      await expect(
        multipleTagFilter.getByRole('checkbox', { name: 'Blank', exact: true }),
      ).not.toBeChecked();
      await multipleTagFilter.getByRole('checkbox', { name: 'Clementine', exact: true }).check();
      await multipleTagFilter.getByRole('button', { name: 'Apply' }).click();
      await expect(rows).toHaveCount(3);

      await tagHeader.locator('.recipe-list-sort-header').click({ button: 'right' });
      const allTagFilter = tagHeader.locator('.recipe-column-filter-popover');
      await allTagFilter.getByRole('checkbox', { name: 'Blueberry', exact: true }).check();
      await allTagFilter.getByRole('checkbox', { name: 'Clementine', exact: true }).uncheck();
      await selectFilterOption(page, allTagFilter, 'Result', 'All');
      await allTagFilter.getByRole('button', { name: 'Apply' }).click();
      let appliedParams = new URL(page.url()).searchParams;
      expect(appliedParams.get('column_tags_result')).toBe('all');
      expect(appliedParams.getAll('column_tags')).toEqual(['Aardvark', 'Blueberry']);
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toContainText('Tag facet A and B');

      await tagHeader.locator('.recipe-list-sort-header').click({ button: 'right' });
      const anyTagFilter = tagHeader.locator('.recipe-column-filter-popover');
      await selectFilterOption(page, anyTagFilter, 'Result', 'Any');
      await anyTagFilter.getByRole('checkbox', { name: 'Blank', exact: true }).check();
      await anyTagFilter.getByRole('button', { name: 'Apply' }).click();
      await expect(rows).toHaveCount(3);

      await tagHeader.locator('.recipe-list-sort-header').click({ button: 'right' });
      const keepTagsFilter = tagHeader.locator('.recipe-column-filter-popover');
      await selectFilterOption(page, keepTagsFilter, 'Result', 'All');
      const keepTagsDialog = page.getByRole('dialog', { name: 'Choose tags for All results' });
      await expect(keepTagsDialog).toBeVisible();
      await expect(
        keepTagsDialog.getByRole('button', { name: 'Keep selected tags' }),
      ).toBeFocused();
      await keepTagsDialog.getByRole('button', { name: 'Keep selected tags' }).click();
      await expect(
        keepTagsFilter.getByRole('checkbox', { name: 'Blank', exact: true }),
      ).not.toBeChecked();
      await keepTagsFilter.getByRole('button', { name: 'Apply' }).click();
      appliedParams = new URL(page.url()).searchParams;
      expect(appliedParams.get('column_tags_result')).toBe('all');
      expect(appliedParams.getAll('column_tags')).toEqual(['Aardvark', 'Blueberry']);
      await expect(rows).toHaveCount(1);

      await tagHeader.locator('.recipe-list-sort-header').click({ button: 'right' });
      const keepBlankAnyFilter = tagHeader.locator('.recipe-column-filter-popover');
      await selectFilterOption(page, keepBlankAnyFilter, 'Result', 'Any');
      await keepBlankAnyFilter.getByRole('checkbox', { name: 'Blank', exact: true }).check();
      await keepBlankAnyFilter.getByRole('button', { name: 'Apply' }).click();
      await expect(rows).toHaveCount(3);

      await tagHeader.locator('.recipe-list-sort-header').click({ button: 'right' });
      const keepBlankFilter = tagHeader.locator('.recipe-column-filter-popover');
      await selectFilterOption(page, keepBlankFilter, 'Result', 'All');
      const keepBlankDialog = page.getByRole('dialog', { name: 'Choose tags for All results' });
      await expect(keepBlankDialog).toBeVisible();
      await expect(
        keepBlankDialog.getByRole('button', { name: 'Keep selected tags' }),
      ).toBeFocused();
      await keepBlankDialog.getByRole('button', { name: 'Keep Blank' }).click();
      await expect(
        keepBlankFilter.getByRole('checkbox', { name: 'Blank', exact: true }),
      ).toBeChecked();
      await expect(
        keepBlankFilter.getByRole('checkbox', { name: 'Aardvark', exact: true }),
      ).toBeDisabled();
      await keepBlankFilter.getByRole('button', { name: 'Apply' }).click();
      appliedParams = new URL(page.url()).searchParams;
      expect(appliedParams.get('column_tags_result')).toBe('all');
      expect(appliedParams.getAll('column_tags')).toEqual(['__blank__']);
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toContainText('Tag facet no tags');

      await tagHeader.locator('.recipe-list-sort-header').click({ button: 'right' });
      const cancelPromptFilter = tagHeader.locator('.recipe-column-filter-popover');
      await selectFilterOption(page, cancelPromptFilter, 'Result', 'Any');
      await cancelPromptFilter.getByRole('checkbox', { name: 'Aardvark', exact: true }).check();
      await selectFilterOption(page, cancelPromptFilter, 'Result', 'All');
      const cancelDialog = page.getByRole('dialog', { name: 'Choose tags for All results' });
      await expect(cancelDialog).toBeVisible();
      expect((await new AxeBuilder({ page }).include('dialog[open]').analyze()).violations).toEqual(
        [],
      );
      await expect(cancelDialog.getByRole('button', { name: 'Keep selected tags' })).toBeFocused();
      await cancelDialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(cancelPromptFilter.getByRole('combobox', { name: 'Result' })).toContainText(
        'Any',
      );
      await expect(cancelPromptFilter.getByRole('combobox', { name: 'Result' })).toBeFocused();
      await expect(
        cancelPromptFilter.getByRole('checkbox', { name: 'Blank', exact: true }),
      ).toBeChecked();
      await expect(
        cancelPromptFilter.getByRole('checkbox', { name: 'Aardvark', exact: true }),
      ).toBeChecked();
      await selectFilterOption(page, cancelPromptFilter, 'Result', 'All');
      await expect(cancelDialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(cancelDialog).toBeHidden();
      await expect(cancelPromptFilter.getByRole('combobox', { name: 'Result' })).toContainText(
        'Any',
      );
      await expect(cancelPromptFilter.getByRole('combobox', { name: 'Result' })).toBeFocused();
      await cancelPromptFilter.getByRole('button', { name: 'Apply' }).click();
      appliedParams = new URL(page.url()).searchParams;
      expect(appliedParams.has('column_tags_result')).toBe(false);
      expect(appliedParams.getAll('column_tags')).toEqual(['__blank__', 'Aardvark']);
      await expect(rows).toHaveCount(3);

      const clearModeUrl = new URL(page.url());
      clearModeUrl.searchParams.delete('column_tags');
      clearModeUrl.searchParams.append('column_tags', 'Aardvark');
      clearModeUrl.searchParams.set('column_tags_result', 'all');
      await page.goto(clearModeUrl.toString());
      const activeModeParams = new URL(page.url()).searchParams;
      expect(activeModeParams.get('column_tags_result')).toBe('all');
      expect(activeModeParams.getAll('column_tags')).toEqual(['Aardvark']);
      const clearModeControl = url.startsWith('/recipes/find')
        ? page.getByRole('button', { name: 'Clear all filters', exact: true })
        : page.getByRole('link', { name: 'Clear columns', exact: true });
      await expect(clearModeControl).toBeVisible();
      await Promise.all([
        page.waitForURL((nextUrl) => !nextUrl.searchParams.has('column_tags_result')),
        clearModeControl.click(),
      ]);
      const clearedModeParams = new URL(page.url()).searchParams;
      expect(clearedModeParams.has('column_tags_result')).toBe(false);
      expect(clearedModeParams.has('column_tags')).toBe(false);
    }
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Tag result controls fit the mobile filter row in Find and publication recipes @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const publicationId = await createSearchTestPublication(
      request,
      config,
      user,
      'Mobile tag result publication',
    );
    const tagId = await createSearchTestTag(request, config, user, 'Mobile sample tag');
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: 'Mobile tag result recipe',
      state: 'want_to_try',
      totalTime: null,
      notes: '',
      publicationId,
      tagIds: [tagId],
    });
    await saveExplorerState(request, config, user, 'recipes-find', ['tags']);
    await saveExplorerState(request, config, user, `publication-recipes:${publicationId}`, [
      'tags',
    ]);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/publications$/);

    for (const path of [
      '/recipes/find?view=details',
      `/publications/${publicationId}?view=details`,
    ]) {
      await page.goto(path);
      const mobileFilters = page.locator('.find-recipes-mobile-filter-controls');
      await expect(mobileFilters).toBeVisible();
      await selectFilterOption(page, mobileFilters, 'Column to filter', 'Tags');
      await mobileFilters.getByRole('button', { name: 'Filter Tags' }).click();
      const tagFilter = mobileFilters.locator('.recipe-column-filter-popover');
      await expect(
        tagFilter.getByRole('checkbox', { name: 'Mobile sample tag', exact: true }),
      ).toBeVisible();
      const [scopeBounds, resultBounds] = await Promise.all([
        tagFilter.getByRole('combobox', { name: 'Tag type scope' }).boundingBox(),
        tagFilter.getByRole('combobox', { name: 'Result' }).boundingBox(),
      ]);
      if (!scopeBounds || !resultBounds) {
        throw new Error('Expected mobile tag filter controls to have measurable bounds.');
      }
      expect(Math.abs(scopeBounds.y - resultBounds.y)).toBeLessThan(1);
      expect(Math.abs(scopeBounds.width - resultBounds.width)).toBeLessThan(1);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await page.keyboard.press('Escape');

      const allModeUrl = new URL(page.url());
      allModeUrl.searchParams.set('column_tags_result', 'all');
      allModeUrl.searchParams.set('column_tags', 'Mobile sample tag');
      await page.goto(allModeUrl.toString());
      const clearColumns = path.startsWith('/recipes/find')
        ? page.getByRole('button', { name: 'Clear all filters', exact: true })
        : page.getByRole('button', { name: 'Clear columns', exact: true });
      await expect(clearColumns).toBeVisible();
      await Promise.all([
        page.waitForURL((nextUrl) => !nextUrl.searchParams.has('column_tags_result')),
        clearColumns.click(),
      ]);
      expect(new URL(page.url()).searchParams.has('column_tags')).toBe(false);
    }
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Find Recipes sorts Details headers, toggles direction, and vertically centers headings @e2e', async ({
  page,
  request,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 1280) <= 720,
    'Details table header sorting is desktop-only.',
  );
  test.setTimeout(90_000);
  const user = await createTestUser(request);

  try {
    const config = await getLocalSupabaseConfig();
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: 'Column sort Alpha',
      state: 'want_to_try',
      totalTime: 10,
      notes: '',
    });
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: 'Column sort Bravo',
      state: 'tried',
      totalTime: 20,
      notes: '',
    });
    await page.goto('/');
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/publications$/);
    await page.goto('/recipes/find?q=Column%20sort&sort=name&direction=asc&view=details');

    const table = page.locator('.find-recipes-list');
    const rows = table.locator('tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(page.getByRole('combobox', { name: /Sort by/u })).toHaveCount(0);
    const firstRecipeName = () => rows.first().locator('.find-recipes-mobile-title').textContent();
    await expect.poll(firstRecipeName).toBe('Column sort Alpha');
    const headerOffsets = await table.locator('thead th:visible').evaluateAll((headers) =>
      headers.map((header) => {
        const content = header.querySelector('.recipe-list-column-heading');
        if (!content) throw new Error('Expected a recipe column heading.');
        const cellBounds = header.getBoundingClientRect();
        const contentBounds = content.getBoundingClientRect();
        return Math.abs(
          cellBounds.top + cellBounds.height / 2 - (contentBounds.top + contentBounds.height / 2),
        );
      }),
    );
    expect(headerOffsets.every((offset) => offset < 1.5)).toBe(true);

    await page.getByRole('link', { name: 'Sort by Name descending' }).click();
    await expect(page).toHaveURL(/sort=name.*direction=desc/u);
    await expect.poll(firstRecipeName).toBe('Column sort Bravo');
    await page.getByRole('link', { name: 'Sort by Name ascending' }).click();
    await expect(page).toHaveURL(/sort=name.*direction=asc/u);
    await expect.poll(firstRecipeName).toBe('Column sort Alpha');

    await page.getByRole('link', { name: 'Sort by Star ascending' }).click();
    await expect(page).toHaveURL(/sort=starred.*direction=asc/u);
    await expect(
      page.getByRole('alert').filter({ hasText: 'Unable to search recipes.' }),
    ).toHaveCount(0);
    await page.getByRole('link', { name: 'Sort by Star descending' }).click();
    await expect(page).toHaveURL(/sort=starred.*direction=desc/u);
    await page.getByRole('link', { name: 'Sort by Heart ascending' }).click();
    await expect(page).toHaveURL(/sort=hearted.*direction=asc/u);
    await page.getByRole('link', { name: 'Sort by Rating ascending' }).click();
    await expect(page).toHaveURL(/sort=score.*direction=asc/u);

    const nameHeader = table.locator('thead th[data-explorer-column="name"]');
    const nameSortLink = nameHeader.locator('.recipe-list-sort-header');
    const nameFilter = nameHeader.locator('.recipe-column-filter-popover');
    const originalUrl = page.url();
    await nameSortLink.focus();
    await page.keyboard.press('Shift+F10');
    await expect(nameFilter).toBeVisible();
    await expect(page).toHaveURL(originalUrl);
    await page.keyboard.press('Escape');
    await expect(nameSortLink).toBeFocused();

    const nameSortBounds = await nameSortLink.boundingBox();
    if (!nameSortBounds) throw new Error('Expected the Name sort link to be measurable.');
    const pointer = {
      pointerId: 77,
      pointerType: 'touch',
      isPrimary: true,
      button: 0,
      clientX: nameSortBounds.x + nameSortBounds.width / 2,
      clientY: nameSortBounds.y + nameSortBounds.height / 2,
    };
    await nameSortLink.dispatchEvent('pointerdown', pointer);
    await nameSortLink.dispatchEvent('pointermove', {
      ...pointer,
      clientX: pointer.clientX + 20,
    });
    await page.waitForTimeout(600);
    await expect(nameFilter).toHaveCount(0);
    await nameSortLink.dispatchEvent('pointerup', pointer);

    await nameSortLink.dispatchEvent('pointerdown', pointer);
    await page.waitForTimeout(600);
    await expect(nameFilter).toBeVisible();
    await nameSortLink.dispatchEvent('pointerup', pointer);
    await nameSortLink.dispatchEvent('click');
    await expect(page).toHaveURL(originalUrl);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Choose List columns' }).click();
    const opinionColumn = page.getByRole('checkbox', { name: 'Opinion' });
    await opinionColumn.scrollIntoViewIfNeeded({ timeout: 5_000 });
    await opinionColumn.check({ timeout: 5_000 });
    await expect(page.locator('.explorer-list-preferences')).toHaveAttribute(
      'data-visible-columns',
      /(^|\s)opinion(\s|$)/u,
    );
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'Sort by Opinion ascending' }).click();
    await expect(page).toHaveURL(/sort=opinion/u);
    await expect(
      page.getByRole('alert').filter({ hasText: 'Unable to search recipes.' }),
    ).toHaveCount(0);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('recipe search RPC honors typed filters, ranking, stable sorting, and page boundaries @e2e', async ({
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const headers = {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };

  const search = async (
    options: {
      query?: string | null;
      filters?: Record<string, unknown>[];
      sort?: string;
      direction?: 'asc' | 'desc';
      limit?: number;
      offset?: number;
    } = {},
  ) => {
    const response = await request.post(`${config.apiUrl}/rest/v1/rpc/search_recipes`, {
      headers,
      data: {
        p_query: options.query ?? null,
        p_filters: options.filters ?? [],
        p_sort_key: options.sort ?? null,
        p_sort_direction: options.direction ?? 'asc',
        p_limit: options.limit ?? 50,
        p_offset: options.offset ?? 0,
      },
    });
    expect(response.ok(), await response.text()).toBeTruthy();
    return (await response.json()) as {
      recipe_name: string;
      rank: number;
      total_count: number;
    }[];
  };
  const names = async (options: Parameters<typeof search>[0] = {}) =>
    (await search(options)).map(({ recipe_name }) => recipe_name);

  try {
    const alphaName = 'Contract Alpha Rankmarker';
    const betaName = 'Contract Beta';
    const gammaName = 'Contract Gamma';
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: alphaName,
      state: 'want_to_try',
      totalTime: 10,
      notes: '',
      ingredients: ['Contract Ingredient A', 'Contract Ingredient B'],
    });
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: betaName,
      state: 'tried',
      totalTime: null,
      notes: 'Rankmarker body-only',
      ingredients: ['Contract Ingredient A', 'Contract Ingredient C'],
    });
    await createContractRecipe(request, config.apiUrl, config.anonKey, user.accessToken, {
      name: gammaName,
      state: 'want_to_try',
      totalTime: 30,
      notes: '',
    });

    const ingredientResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id,name`,
      { headers },
    );
    expect(ingredientResponse.ok(), await ingredientResponse.text()).toBeTruthy();
    const ingredients = (await ingredientResponse.json()) as { id: string; name: string }[];
    const ingredientIds = new Map(ingredients.map(({ id, name }) => [name, id]));
    const ingredientA = ingredientIds.get('Contract Ingredient A');
    const ingredientB = ingredientIds.get('Contract Ingredient B');
    expect(ingredientA).toBeTruthy();
    expect(ingredientB).toBeTruthy();

    const textCases = [
      { operator: 'contains', value: 'CONTRACT', expected: [alphaName, betaName, gammaName] },
      { operator: 'does_not_contain', value: 'beta', expected: [alphaName, gammaName] },
      { operator: 'equals', value: alphaName.toLowerCase(), expected: [alphaName] },
      { operator: 'starts_with', value: 'contract beta', expected: [betaName] },
    ];
    for (const textCase of textCases) {
      expect(
        await names({
          sort: 'name',
          filters: [{ field: 'name', operator: textCase.operator, value: textCase.value }],
        }),
      ).toEqual(textCase.expected);
    }
    expect(
      await names({
        sort: 'name',
        filters: [{ field: 'notes_markdown', operator: 'is_empty' }],
      }),
    ).toEqual([alphaName, gammaName]);
    expect(
      await names({
        sort: 'name',
        filters: [{ field: 'notes_markdown', operator: 'is_not_empty' }],
      }),
    ).toEqual([betaName]);

    const setCases = [
      {
        operator: 'contains_any',
        value: [ingredientA, ingredientB],
        expected: [alphaName, betaName],
      },
      { operator: 'contains_all', value: [ingredientA, ingredientB], expected: [alphaName] },
      { operator: 'does_not_contain', value: [ingredientA], expected: [gammaName] },
      { operator: 'is', value: [ingredientA, ingredientB], expected: [alphaName] },
      { operator: 'is_not', value: [ingredientA, ingredientB], expected: [betaName, gammaName] },
    ];
    for (const setCase of setCases) {
      expect(
        await names({
          sort: 'name',
          filters: [{ field: 'ingredient', operator: setCase.operator, value: setCase.value }],
        }),
      ).toEqual(setCase.expected);
    }

    const numericCases = [
      { operator: 'equals', value: 10, expected: [alphaName] },
      { operator: 'not_equals', value: 10, expected: [betaName, gammaName] },
      { operator: 'greater_than', value: 10, expected: [gammaName] },
      { operator: 'less_than', value: 30, expected: [alphaName, betaName] },
      { operator: 'at_least', value: 30, expected: [gammaName] },
      { operator: 'at_most', value: 10, expected: [alphaName, betaName] },
      { operator: 'between', value: 10, value_to: 30, expected: [alphaName, gammaName] },
    ];
    for (const numericCase of numericCases) {
      expect(
        await names({
          sort: 'name',
          filters: [
            {
              field: 'total_time_minutes',
              operator: numericCase.operator,
              value: numericCase.value,
              ...(numericCase.value_to === undefined ? {} : { value_to: numericCase.value_to }),
            },
          ],
        }),
      ).toEqual(numericCase.expected);
    }
    expect(
      await names({
        sort: 'name',
        filters: [{ field: 'state', operator: 'not_in', value: ['tried'] }],
      }),
    ).toEqual([alphaName, gammaName]);

    const ranked = await search({ query: 'Rankmarker' });
    expect(ranked.map(({ recipe_name }) => recipe_name)).toEqual([alphaName, betaName]);
    expect(ranked[0]?.rank).toBeGreaterThan(ranked[1]?.rank ?? 0);

    expect(await names({ sort: 'total_time_minutes', direction: 'asc' })).toEqual([
      betaName,
      alphaName,
      gammaName,
    ]);
    expect(await names({ sort: 'total_time_minutes', direction: 'desc' })).toEqual([
      gammaName,
      alphaName,
      betaName,
    ]);
    const stablePages = await Promise.all(
      [0, 1, 2].map((offset) => search({ sort: 'state', limit: 1, offset })),
    );
    expect(stablePages.map(([recipe]) => recipe?.recipe_name)).toEqual([
      betaName,
      alphaName,
      gammaName,
    ]);
    expect(stablePages.flat().map(({ total_count }) => total_count)).toEqual([3, 3, 3]);
    expect(await search({ sort: 'state', limit: 1, offset: 3 })).toEqual([]);
    for (const sort of defaultRecipeColumnOrder) {
      expect(await names({ sort, direction: 'asc' }), `Ascending ${sort} sort`).toHaveLength(3);
      expect(await names({ sort, direction: 'desc' }), `Descending ${sort} sort`).toHaveLength(3);
    }
  } finally {
    await deleteTestUser(request, user);
  }
});
