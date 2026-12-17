import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  createTestUser,
  deleteTestUser,
  getLocalSupabaseConfig,
  type TestUser,
} from '../support/local-supabase';

function ownerHeaders(config: Awaited<ReturnType<typeof getLocalSupabaseConfig>>, user: TestUser) {
  return {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };
}

async function addTag(
  request: import('@playwright/test').APIRequestContext,
  config: Awaited<ReturnType<typeof getLocalSupabaseConfig>>,
  user: TestUser,
  name: string,
) {
  const headers = ownerHeaders(config, user);
  const revisionsResponse = await request.get(
    `${config.apiUrl}/rest/v1/tag_catalog_revisions?select=revision`,
    { headers },
  );
  expect(revisionsResponse.ok(), await revisionsResponse.text()).toBeTruthy();
  const [{ revision }] = (await revisionsResponse.json()) as { revision: number }[];
  const response = await request.post(`${config.apiUrl}/rest/v1/rpc/manage_tag_catalog`, {
    headers,
    data: {
      p_action: 'add',
      p_expected_revision: revision,
      p_tag_id: null,
      p_name: name,
      p_replacement_id: null,
    },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  const catalogResponse = await request.get(
    `${config.apiUrl}/rest/v1/tags?select=id,name,color_key&order=name.asc`,
    { headers },
  );
  expect(catalogResponse.ok(), await catalogResponse.text()).toBeTruthy();
  const catalog = (await catalogResponse.json()) as {
    id: string;
    name: string;
    color_key: string;
  }[];
  const tag = catalog.find((entry) => entry.name === name);
  expect(tag).toBeDefined();
  if (!tag) throw new Error(`Tag ${name} was not created.`);
  return tag;
}

type TagSetType = 'food_type' | 'meal_type' | 'cuisine';

async function addTagToSet(
  request: import('@playwright/test').APIRequestContext,
  config: Awaited<ReturnType<typeof getLocalSupabaseConfig>>,
  user: TestUser,
  tagType: TagSetType,
  name: string,
) {
  const headers = ownerHeaders(config, user);
  const revisionsResponse = await request.get(
    `${config.apiUrl}/rest/v1/tag_catalog_revisions?select=revision`,
    { headers },
  );
  expect(revisionsResponse.ok(), await revisionsResponse.text()).toBeTruthy();
  const [{ revision }] = (await revisionsResponse.json()) as { revision: number }[];
  const response = await request.post(`${config.apiUrl}/rest/v1/rpc/manage_tag_set_value`, {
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
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  const result = (await response.json()) as { tag_id: string };
  const catalogResponse = await request.get(
    `${config.apiUrl}/rest/v1/tags?select=id,name,color_key,tag_type,sort_order&id=eq.${result.tag_id}`,
    { headers },
  );
  expect(catalogResponse.ok(), await catalogResponse.text()).toBeTruthy();
  const [tag] = (await catalogResponse.json()) as {
    id: string;
    name: string;
    color_key: string;
    tag_type: TagSetType;
    sort_order: number;
  }[];
  expect(tag).toBeDefined();
  if (!tag) throw new Error(`Tag ${name} was not added to ${tagType}.`);
  return tag;
}

async function saveRecipeWithTags(
  request: import('@playwright/test').APIRequestContext,
  config: Awaited<ReturnType<typeof getLocalSupabaseConfig>>,
  user: TestUser,
  recipeId: string | null,
  expectedVersion: number | null,
  name: string,
  tagIds: string[],
  publicationId: string | null = null,
) {
  return request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe_with_relationships`, {
    headers: ownerHeaders(config, user),
    data: {
      p_recipe_id: recipeId,
      p_expected_version: expectedVersion,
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
      p_ingredient_rows: [],
      p_instruction_steps: [],
      p_publication_id: publicationId,
      p_publication_page: null,
      p_recipe_url: null,
      p_recipe_relationships: { site_listing: null, pairings: [], references: [] },
      p_tag_ids: tagIds,
    },
  });
}

async function signIn(page: import('@playwright/test').Page, email: string, password: string) {
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/publications$/);
}

test('Settings exposes an accessible Tags catalog section @e2e @a11y', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('tab', { name: 'Recipe data' }).click();
    await page.waitForLoadState('networkidle');

    const section = page.getByRole('region', { name: 'Tags' });
    await expect(section).toBeVisible();
    await expect(section).toHaveCSS('margin-top', '0px');
    const toggle = section.getByRole('button', { name: 'Edit tags' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(
      await toggle.evaluate((button) => {
        const chevron = button.querySelector('svg');
        const label = button.querySelector('span');
        return Boolean(
          chevron &&
            label &&
            chevron.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING,
        );
      }),
    ).toBe(true);
    await toggle.focus();
    await expect(toggle).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const addTag = section.getByRole('textbox', { name: 'Add tag' });
    const tagSearch = section.getByRole('textbox', { name: 'Search tags' });
    await expect(tagSearch.locator('xpath=../../following-sibling::span')).toHaveCSS(
      'margin-left',
      '0px',
    );
    await expect(addTag).toBeVisible();

    await addTag.fill('  Weeknight  ');
    const addWeeknight = section.getByRole('button', { name: 'Add Weeknight' });
    await expect(addWeeknight).toBeVisible();
    await expect(addTag).toHaveCSS('font-style', 'italic');
    await expect(addTag).toHaveCSS('font-size', '17px');
    await expect(addWeeknight).toHaveText('');
    await addWeeknight.click();
    await expect(section.getByRole('button', { name: 'Edit Weeknight' })).toBeVisible();
    await expect(section.getByRole('status')).toContainText(/tag added/i);

    await addTag.fill('a');
    await addTag.press('Enter');
    const tagRows = section.locator('ul[aria-label="Tags"] [data-tag-row]');
    await expect(tagRows).toHaveCount(2);
    await expect(section.locator('ul[aria-label="Tags"]')).toHaveCSS('padding-left', '4px');
    await expect(section.locator('ul[aria-label="Tags"]')).toHaveCSS('padding-right', '4px');
    await expect(tagRows.first().getByRole('button', { name: 'Edit a' })).toBeVisible();
    await expect(tagRows.nth(1).getByRole('button', { name: 'Edit Weeknight' })).toBeVisible();
    const firstTagButton = tagRows.first().getByRole('button', { name: 'Edit a' });
    const wideTagButton = tagRows.nth(1).getByRole('button', { name: 'Edit Weeknight' });
    const firstTagRowBounds = await tagRows.first().boundingBox();
    const firstTagButtonBounds = await firstTagButton.boundingBox();
    await expect(firstTagButton).toHaveCSS('padding', '8px 18px');
    await expect(wideTagButton).toHaveCSS('padding', '8px 14px');
    await expect(firstTagButton).toHaveCSS('text-align', 'left');
    expect(firstTagButtonBounds?.x).toBe(firstTagRowBounds?.x);
    expect(firstTagButtonBounds?.width).toBeLessThan(firstTagRowBounds?.width ?? 0);

    await addTag.fill('Cancelled');
    await addTag.press('Escape');
    await expect(addTag).toHaveValue('');
    await expect(addTag).not.toBeFocused();
    await expect(section.getByRole('button', { name: /^add /i })).toHaveCount(0);

    await addTag.fill('weeknight');
    await addTag.press('Enter');
    await expect(section.getByRole('alert')).toContainText(/already exists/i);
    await expect(tagRows).toHaveCount(2);

    await section.getByRole('button', { name: 'Edit Weeknight' }).click();
    const renameTag = section.getByRole('textbox', { name: 'Rename Weeknight' });
    await expect(renameTag).toBeFocused();
    await tagSearch.click();
    await expect(renameTag).toHaveCount(0);
    await expect(section.getByRole('button', { name: 'Edit Weeknight' })).toBeVisible();
    await section.getByRole('button', { name: 'Edit Weeknight' }).click();
    const activeRenameTag = section.getByRole('textbox', { name: 'Rename Weeknight' });
    await expect(activeRenameTag).toBeFocused();
    await activeRenameTag.fill('Supper');
    await activeRenameTag.press('Enter');
    await expect(section.getByRole('button', { name: 'Edit Supper' })).toBeVisible();

    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations).toEqual([]);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Settings searches tags, adds a search result, and scrolls its 4x4 color catalog @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    for (let index = 1; index <= 12; index += 1) {
      await addTag(request, config, user, `Seasoning ${String(index).padStart(2, '0')}`);
    }

    await signIn(page, user.email, user.password);
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('tab', { name: 'Recipe data' }).click();
    const section = page.getByRole('region', { name: 'Tags' });
    const toggle = section.getByRole('button', { name: 'Edit tags' });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const search = section.getByRole('textbox', { name: 'Search tags' });
    const clearSearch = section.getByRole('button', { name: 'Clear tag search' });
    const searchLayout = await search.locator('xpath=../..').evaluate((controls) => {
      const field = controls.querySelector('label');
      const input = field?.querySelector('input');
      const icon = field?.querySelector('svg');
      const clear = controls.querySelector('button');
      if (!field || !input || !icon || !clear) {
        throw new Error('Expected a search field, magnifier, and separate clear control.');
      }

      const fieldBounds = field.getBoundingClientRect();
      const inputBounds = input.getBoundingClientRect();
      const iconBounds = icon.getBoundingClientRect();
      const clearBounds = clear.getBoundingClientRect();
      return {
        iconFollowsInput: iconBounds.left > inputBounds.right,
        clearIsOutsideField: !field.contains(clear),
        clearFollowsField: clearBounds.left >= fieldBounds.right,
      };
    });
    expect(searchLayout).toEqual({
      iconFollowsInput: true,
      clearIsOutsideField: true,
      clearFollowsField: true,
    });
    await search.fill('11');
    await expect(section.getByText('1 of 12 tags')).toBeVisible();
    await expect(section.getByRole('button', { name: 'Edit Seasoning 11' })).toBeVisible();
    await expect(section.getByRole('button', { name: 'Edit Seasoning 01' })).toHaveCount(0);
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await expect(section.getByText('12 tags')).toBeVisible();
    await search.press('Escape');
    await expect(search).not.toBeFocused();
    await search.fill('11');
    await search.fill('season ');
    await expect(section.getByText('0 of 12 tags')).toBeVisible();
    const addSearchResult = section.getByRole('button', { name: 'add season' });
    await expect(addSearchResult).toBeVisible();
    await expect(addSearchResult.locator('xpath=..')).toHaveCSS('border-top-width', '1px');
    await expect(addSearchResult.locator('xpath=..')).toHaveCSS('border-bottom-width', '1px');
    await expect(addSearchResult.locator('xpath=..')).toHaveCSS(
      'border-top-color',
      'rgb(174, 184, 167)',
    );
    await addSearchResult.click();
    await expect(section.getByRole('button', { name: 'Edit Season' })).toBeVisible();
    await expect(section.getByRole('status')).toHaveText('Tag added.');
    await search.fill('Seasoning ');
    await expect(section.getByText('12 of 13 tags')).toBeVisible();
    await search.fill('Pinch');
    await search.press('Enter');
    await expect(section.getByRole('button', { name: 'Edit Pinch' })).toBeVisible();
    await expect(section.getByRole('status')).toHaveText('Tag added.');

    await clearSearch.click();
    const list = section.locator('ul[aria-label="Tags"]');
    await expect(list.locator('[data-tag-row]')).toHaveCount(14);
    await expect
      .poll(() => list.evaluate((element) => element.scrollHeight > element.clientHeight))
      .toBe(true);
    await expect
      .poll(() => list.evaluate((element) => element.clientHeight))
      .toBeLessThanOrEqual(416);

    await section.getByRole('button', { name: 'Change color for Pinch' }).click();
    const palette = section.getByRole('group', { name: 'Color for Pinch' });
    await expect(palette.getByRole('button')).toHaveCount(16);
    const columns = await palette
      .locator('div')
      .evaluate(
        (element) => getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length,
      );
    expect(columns).toBe(4);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Settings merges a chosen survivor and deletes unused tags without replacement @e2e @a11y', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('tab', { name: 'Recipe data' }).click();
    await page.waitForLoadState('networkidle');
    const section = page.getByRole('region', { name: 'Tags' });
    await section.getByRole('button', { name: 'Edit tags' }).click();
    const addTag = section.getByRole('textbox', { name: 'Add tag' });
    for (const name of ['Merge Source', 'Keep First', 'Keep Second', 'Disposable']) {
      await addTag.fill(name);
      await addTag.press('Enter');
      await expect(section.getByRole('button', { name: `Edit ${name}` })).toBeVisible();
    }

    await section.getByRole('button', { name: 'Merge Merge Source' }).click();
    const mergePane = section.getByRole('region', { name: 'Merge Merge Source' });
    const counterpart = mergePane.getByRole('combobox', { name: 'Merge Merge Source with' });
    await counterpart.selectOption({ label: 'Keep First' });
    const keepChoices = mergePane.getByRole('group', { name: 'Keep as' });
    const keepFirst = keepChoices.getByRole('button', { name: 'Keep First' });
    await expect(keepFirst).toHaveCSS('border-radius', '12px');
    await expect(keepFirst).toHaveCSS('border-color', 'rgb(140, 63, 29)');
    await expect(keepFirst).toHaveCSS('background-color', 'rgb(255, 254, 250)');
    await keepFirst.click();
    await expect(keepFirst).toHaveAttribute('aria-pressed', 'true');
    await expect(keepFirst).toHaveCSS('background-color', 'rgb(140, 63, 29)');
    await counterpart.selectOption({ label: 'Keep Second' });
    await expect(keepChoices.getByRole('button', { name: 'Merge Source' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(keepChoices.getByRole('button', { name: 'Keep Second' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await keepChoices.getByRole('button', { name: 'Keep Second' }).click();
    await mergePane.getByRole('button', { name: 'Merge', exact: true }).click();
    await expect(section.getByRole('button', { name: 'Edit Merge Source' })).toHaveCount(0);
    await expect(section.getByRole('button', { name: 'Edit Keep Second' })).toBeVisible();
    await expect(section.getByRole('status')).toHaveText('Tags merged.');

    await page.setViewportSize({ width: 390, height: 844 });
    await section.getByRole('button', { name: 'Delete Disposable' }).click();
    const deletePane = section.getByRole('region', { name: 'Delete Disposable' });
    await expect(deletePane.getByText('Used by 0 recipes and 0 publications.')).toBeVisible();
    const paneBounds = await deletePane.boundingBox();
    expect(paneBounds).not.toBeNull();
    expect(paneBounds?.y).toBeGreaterThanOrEqual(0);
    expect((paneBounds?.y ?? 0) + (paneBounds?.height ?? 0)).toBeLessThanOrEqual(844);
    await expect(deletePane.getByRole('combobox', { name: 'Replace with' })).toHaveCount(0);
    await expect(deletePane.getByRole('button', { name: 'Delete tag' })).toBeEnabled();
    await deletePane.getByRole('button', { name: 'Delete tag' }).click();
    await expect(section.getByRole('button', { name: 'Edit Disposable' })).toHaveCount(0);
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth,
    }));
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);

    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations).toEqual([]);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('recipes create tags inline and use shared pastel colors @e2e @a11y', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    const tagPicker = page.getByRole('group', { name: 'Tags' });
    const input = tagPicker.getByRole('combobox', { name: 'Add or find a tag' });
    await input.fill('Weeknight');
    await tagPicker.getByRole('option', { name: 'Create tag “Weeknight”' }).click();
    await expect(tagPicker.getByRole('button', { name: 'Remove Weeknight' })).toBeVisible();

    await page.getByLabel('Name').fill('Inline tagged supper');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Inline tagged supper' })).toBeVisible();
    const detailTags = page.getByRole('list', { name: 'Tags' });
    await expect(detailTags.getByRole('listitem').first()).toHaveText('Weeknight');

    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('tab', { name: 'Recipe data' }).click();
    await page.waitForLoadState('networkidle');
    const catalog = page.getByRole('region', { name: 'Tags' });
    await catalog.getByRole('button', { name: 'Edit tags' }).click();
    await catalog.getByRole('button', { name: 'Change color for Weeknight' }).click();
    const palette = catalog.getByRole('group', { name: 'Color for Weeknight' });
    const sageSwatch = palette.getByRole('button', { name: 'Set Weeknight color to Sage' });
    await sageSwatch.scrollIntoViewIfNeeded();
    await expect(sageSwatch).toBeInViewport();
    await sageSwatch.click();
    await expect(catalog.getByRole('status')).toHaveText('Tag color updated.');

    const tagResponse = await request.get(
      `${config.apiUrl}/rest/v1/tags?select=color_key&name=eq.Weeknight`,
      { headers: ownerHeaders(config, user) },
    );
    expect(await tagResponse.json()).toEqual([{ color_key: 'sage' }]);

    await page.goto('/recipes');
    await page.getByRole('link', { name: 'Inline tagged supper', exact: true }).click();
    await expect(page.getByRole('list', { name: 'Tags' }).getByRole('listitem').first()).toHaveText(
      'Weeknight',
    );
    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations).toEqual([]);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('recipes can assign, edit, and remove private tags @e2e @a11y', async ({ page, request }) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const tag = await addTag(request, config, user, 'Weeknight');
    await addTag(request, config, user, 'apricot');
    await addTag(request, config, user, 'Banana');
    await addTag(request, config, user, 'Replacement');
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    const tags = page.getByRole('group', { name: 'Tags' });
    const selectedTagList = tags.getByRole('list', { name: 'Tags' });
    const tagInput = selectedTagList.getByRole('combobox', { name: 'Add or find a tag' });
    await expect(tagInput).toHaveAttribute('placeholder', 'add tag');
    await expect(tagInput).toHaveCSS('font-family', /Georgia/);
    await expect(tagInput).toHaveCSS('font-style', 'italic');
    const initialInputWidth = (await tagInput.boundingBox())?.width ?? 0;
    expect(initialInputWidth).toBeGreaterThanOrEqual(96);
    await tagInput.fill('a');
    const oneCharacterWidth = (await tagInput.boundingBox())?.width ?? 0;
    await tagInput.fill('ab');
    const twoCharacterWidth = (await tagInput.boundingBox())?.width ?? 0;
    expect(twoCharacterWidth - oneCharacterWidth).toBeLessThan(96);
    await tagInput.fill('a considerably longer tag name');
    const longerInputWidth = (await tagInput.boundingBox())?.width ?? 0;
    expect(longerInputWidth).toBeGreaterThan(initialInputWidth);
    expect(longerInputWidth).toBeLessThan(300);
    await tagInput.fill('a');
    const optionLabels = await tags.getByRole('option').allTextContents();
    const labels = optionLabels.map((label) => label.trim());
    expect(labels.slice(0, 3)).toEqual(['American', 'Appetizer', 'apricot']);
    expect(labels).toContain('Bread');
    expect(labels.at(-1)).toBe('Create tag “a”');
    await tagInput.press('ArrowDown');
    await expect(tags.getByRole('option', { name: 'Appetizer' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await tagInput.press('ArrowDown');
    await expect(tags.getByRole('option', { name: 'apricot' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await tagInput.press('Enter');
    await tagInput.fill('Weeknight');
    await tags.getByRole('option', { name: 'Weeknight' }).click();
    await expect(tags.getByRole('button', { name: 'Remove apricot' })).toBeVisible();
    await expect(tags.getByRole('button', { name: 'Remove Weeknight' })).toBeVisible();
    await expect(selectedTagList).toHaveCSS('display', 'flex');
    await expect(selectedTagList).toHaveCSS('flex-wrap', 'wrap');
    await expect(selectedTagList.locator('li[data-tag-type]')).toHaveCount(2);
    await expect(tagInput).toBeVisible();
    const formAccessibility = await new AxeBuilder({ page }).analyze();
    expect(formAccessibility.violations).toEqual([]);
    await page.getByLabel('Name').fill('Tagged supper');
    await page.getByRole('button', { name: 'Save recipe' }).click();

    await expect(page.getByRole('heading', { name: 'Tagged supper' })).toBeVisible();
    await expect(page.getByText('Weeknight', { exact: true })).toBeVisible();
    const detailTags = page.getByRole('list', { name: 'Tags' });
    await expect(detailTags.getByRole('listitem').nth(0)).toHaveText('apricot');
    await expect(detailTags.getByRole('listitem').nth(1)).toHaveText('Weeknight');
    const finalTagBounds = await detailTags.locator('li').nth(1).boundingBox();
    const detailTagsBounds = await detailTags.boundingBox();
    const detailTitleBounds = await page.locator('.recipe-detail-title').boundingBox();
    const detailHeadingBounds = await page.locator('.recipe-detail-heading').boundingBox();
    const detailActions = page.locator('.recipe-detail-heading-actions');
    const detailActionsBounds = await detailActions.boundingBox();
    const breadcrumbBounds = await page
      .getByRole('navigation', { name: 'Breadcrumb' })
      .boundingBox();
    const firstMarkerBounds = await detailActions
      .locator('.recipe-marker-toggle')
      .first()
      .boundingBox();
    expect(detailTagsBounds).not.toBeNull();
    expect(detailTitleBounds).not.toBeNull();
    expect(detailHeadingBounds).not.toBeNull();
    expect(detailActionsBounds).not.toBeNull();
    if ((page.viewportSize()?.width ?? 0) <= 760) {
      expect(detailActionsBounds?.y).toBeGreaterThanOrEqual(
        (finalTagBounds?.y ?? 0) + (finalTagBounds?.height ?? 0),
      );
    } else if (
      detailTitleBounds &&
      detailActionsBounds &&
      detailHeadingBounds &&
      detailTagsBounds
    ) {
      expect(breadcrumbBounds).not.toBeNull();
      expect(firstMarkerBounds).not.toBeNull();
      if (!breadcrumbBounds || !firstMarkerBounds) {
        throw new Error('Expected recipe breadcrumb and marker geometry.');
      }
      expect(breadcrumbBounds.y + breadcrumbBounds.height).toBeLessThanOrEqual(detailTitleBounds.y);
      expect(firstMarkerBounds.y).toBeLessThan(detailTitleBounds.y + detailTitleBounds.height);
      expect(firstMarkerBounds.y + firstMarkerBounds.height).toBeGreaterThan(detailTitleBounds.y);
      expect(detailActionsBounds.x).toBeGreaterThanOrEqual(
        detailTitleBounds.x + detailTitleBounds.width,
      );
      expect(detailTagsBounds.y).toBeGreaterThanOrEqual(
        Math.max(
          detailTitleBounds.y + detailTitleBounds.height,
          detailActionsBounds.y + detailActionsBounds.height,
        ),
      );
      expect(detailActionsBounds.x + detailActionsBounds.width).toBeCloseTo(
        detailHeadingBounds.x + detailHeadingBounds.width,
        0,
      );
    }
    await expect(page.getByRole('link', { name: 'Weeknight' })).toHaveCount(0);
    const recipeId = new URL(page.url()).pathname.split('/').at(-1);
    expect(recipeId).toBeTruthy();
    const assignment = await request.get(
      `${config.apiUrl}/rest/v1/recipe_tags?select=tag_id&tag_id=eq.${tag.id}`,
      { headers: ownerHeaders(config, user) },
    );
    expect(await assignment.json()).toHaveLength(1);

    await page.setViewportSize({ width: 390, height: 844 });
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth,
    }));
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
    await page.goto('/settings');
    await page.getByRole('tab', { name: 'Recipe data' }).click();
    const settingsTags = page.getByRole('region', { name: 'Tags' });
    await settingsTags.getByRole('button', { name: 'Edit tags' }).click();
    await settingsTags.getByRole('button', { name: 'Delete Weeknight' }).click();
    const deletePane = settingsTags.getByRole('region', { name: 'Delete Weeknight' });
    await expect(deletePane.getByText('Used by 1 recipe and 0 publications.')).toBeVisible();
    const replacement = deletePane.getByRole('combobox', { name: 'Replace with' });
    await expect(replacement).toBeVisible();
    const deleteTag = deletePane.getByRole('button', { name: 'Delete tag' });
    await expect(deleteTag).toBeDisabled();
    await replacement.selectOption({ label: 'Replacement' });
    await deleteTag.click();
    await expect(settingsTags.getByRole('button', { name: 'Edit Weeknight' })).toHaveCount(0);
    await expect(settingsTags.getByRole('status')).toHaveText('Tag deleted.');

    await page.goto(`/recipes/${recipeId}`);
    await expect(page.getByText('Replacement', { exact: true })).toBeVisible();
    const restoredTagList = page.getByRole('list', { name: 'Tags' });
    await expect(restoredTagList.getByRole('listitem').nth(0)).toHaveText('apricot');
    await expect(restoredTagList.getByRole('listitem').nth(1)).toHaveText('Replacement');
    await page.getByRole('link', { name: 'Edit' }).click();
    const editTags = page.getByRole('group', { name: 'Tags' });
    await expect(editTags.getByRole('button', { name: 'Remove Replacement' })).toBeVisible();
    await editTags.getByRole('button', { name: 'Remove Replacement' }).click();
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Tagged supper' })).toBeVisible();
    await expect(page.getByText('Replacement', { exact: true })).toHaveCount(0);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('recipe editors use typed tag sets and keep tag assignments staged until Save @e2e @a11y', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const suffix = user.id.slice(0, 8);
    const foodOne = await addTagToSet(request, config, user, 'food_type', `Set food one ${suffix}`);
    const foodTwo = await addTagToSet(request, config, user, 'food_type', `Set food two ${suffix}`);
    const meal = await addTagToSet(request, config, user, 'meal_type', `Set meal ${suffix}`);
    const cuisine = await addTagToSet(request, config, user, 'cuisine', `Set cuisine ${suffix}`);
    const collision = await addTag(request, config, user, `Ordinary collision ${suffix}`);
    const ordinary = await addTag(request, config, user, `Ordinary tag ${suffix}`);
    const recipeResponse = await saveRecipeWithTags(
      request,
      config,
      user,
      null,
      null,
      `Typed tag draft ${suffix}`,
      [],
    );
    expect(recipeResponse.ok(), await recipeResponse.text()).toBeTruthy();
    const [recipe] = (await recipeResponse.json()) as { id: string }[];
    if (!recipe) throw new Error('Expected the recipe draft fixture.');

    await signIn(page, user.email, user.password);
    await page.goto(`/recipes/${recipe.id}/edit`);
    const tags = page.getByRole('group', { name: 'Tags' });
    const foodButton = tags.getByRole('button', { name: 'Add Food Type' });
    const mealButton = tags.getByRole('button', { name: 'Add Meal Type' });
    const cuisineButton = tags.getByRole('button', { name: 'Add Cuisine' });
    await expect(foodButton).toBeVisible();
    await expect(mealButton).toBeVisible();
    await expect(cuisineButton).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Food Type', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Meal Type: Select' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Cuisine: Select' })).toHaveCount(0);
    await expect(
      page.locator(
        'input[name="food_type_id"], input[name="meal_type_ids"], input[name="cuisine_ids"]',
      ),
    ).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await foodButton.click();
    const foodSearch = page.getByRole('combobox', { name: 'Search Food Type' });
    const foodOptions = page.getByRole('listbox', { name: 'Food Type options' });
    await expect(
      foodOptions.getByRole('option', { name: foodOne.name, exact: true }),
    ).toBeVisible();
    await expect(
      foodOptions.getByRole('option', { name: foodTwo.name, exact: true }),
    ).toBeVisible();
    await expect(foodOptions).toHaveCSS('overflow-y', 'auto');
    const foodOptionGeometry = await foodOptions.evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }));
    expect(foodOptionGeometry.scrollHeight).toBeGreaterThan(foodOptionGeometry.clientHeight);
    const picker = foodOptions.locator('xpath=..');
    const [pickerBounds, viewportBounds] = await Promise.all([
      picker.boundingBox(),
      page.evaluate(() => {
        const viewport = window.visualViewport;
        const top = viewport?.offsetTop ?? 0;
        return {
          top,
          bottom: top + (viewport?.height ?? window.innerHeight),
        };
      }),
    ]);
    expect(pickerBounds).not.toBeNull();
    if (pickerBounds) {
      expect(pickerBounds.x).toBeGreaterThanOrEqual(12);
      expect(pickerBounds.x + pickerBounds.width).toBeLessThanOrEqual(378);
      expect(pickerBounds.y).toBeGreaterThanOrEqual(viewportBounds.top);
      expect(pickerBounds.y + pickerBounds.height).toBeLessThanOrEqual(viewportBounds.bottom);
    }
    await expect(picker).toBeInViewport({ ratio: 1 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);

    await foodOptions.getByRole('option', { name: foodOne.name, exact: true }).click();
    await foodButton.click();
    await foodSearch.fill(foodOne.name);
    await expect(foodOptions.getByRole('option', { name: foodOne.name, exact: true })).toHaveCount(
      0,
    );
    await foodSearch.fill(foodTwo.name);
    await expect(
      foodOptions.getByRole('option', { name: foodTwo.name, exact: true }),
    ).toBeVisible();
    await foodSearch.fill(collision.name);
    await expect(foodOptions.getByRole('option', { name: /Add .* to Food Type/ })).toHaveCount(0);
    await expect(
      page.getByRole('status').filter({ hasText: /already belongs to an ordinary tag/i }),
    ).toContainText(/already belongs to an ordinary tag/i);
    await foodSearch.fill('');
    await foodOptions.getByRole('option', { name: foodTwo.name, exact: true }).click();
    await tags.getByRole('button', { name: `Remove ${foodOne.name}` }).click();
    await foodButton.click();
    await expect(
      foodOptions.getByRole('option', { name: foodOne.name, exact: true }),
    ).toBeVisible();
    await foodOptions.getByRole('option', { name: foodOne.name, exact: true }).click();

    const genericTagInput = tags.getByRole('combobox', { name: 'Add or find a tag' });
    await genericTagInput.fill(foodOne.name);
    await expect(tags.getByRole('option', { name: foodOne.name, exact: true })).toHaveCount(0);
    await expect(tags.getByRole('status')).toContainText(/already selected/i);
    await genericTagInput.fill('');

    await foodButton.click();
    await foodSearch.fill(`Fresh food ${suffix}`);
    await page
      .getByRole('option', { name: new RegExp(`Add .*Fresh food ${suffix}.* to Food Type`) })
      .click();
    const freshFoodName = `Fresh food ${suffix}`;
    await expect(tags.getByRole('button', { name: `Remove ${freshFoodName}` })).toBeVisible();
    const freshFoodResponse = await request.get(
      `${config.apiUrl}/rest/v1/tags?select=id,name,tag_type&name=eq.${encodeURIComponent(freshFoodName)}`,
      { headers: ownerHeaders(config, user) },
    );
    expect(freshFoodResponse.ok(), await freshFoodResponse.text()).toBeTruthy();
    const [freshFood] = (await freshFoodResponse.json()) as {
      id: string;
      name: string;
      tag_type: string;
    }[];
    expect(freshFood).toMatchObject({ name: freshFoodName, tag_type: 'food_type' });

    await page.getByRole('link', { name: 'Back to view' }).click();
    await expect(page.getByRole('list', { name: 'Tags' })).toHaveCount(0);
    const canceledAssignments = await request.get(
      `${config.apiUrl}/rest/v1/recipe_tags?select=tag_id&recipe_id=eq.${recipe.id}`,
      { headers: ownerHeaders(config, user) },
    );
    expect(await canceledAssignments.json()).toEqual([]);

    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    const recipeTags = page.getByRole('group', { name: 'Tags' });
    for (const [label, tag] of [
      ['Food Type', freshFood],
      ['Food Type', foodOne],
      ['Food Type', foodTwo],
      ['Meal Type', meal],
      ['Cuisine', cuisine],
    ] as const) {
      const addButton = recipeTags.getByRole('button', { name: `Add ${label}` });
      await addButton.click();
      const search = page.getByRole('combobox', { name: `Search ${label}` });
      const listbox = page.getByRole('listbox', { name: `${label} options` });
      await search.fill(tag.name);
      await listbox.getByRole('option', { name: tag.name, exact: true }).click();
    }
    const ordinaryTagInput = recipeTags.getByRole('combobox', { name: 'Add or find a tag' });
    await ordinaryTagInput.fill(ordinary.name);
    await recipeTags.getByRole('option', { name: ordinary.name, exact: true }).click();
    await expect(
      recipeTags.getByRole('list', { name: 'Tags' }).locator('li[data-tag-type]'),
    ).toHaveText([
      cuisine.name,
      freshFood.name,
      foodOne.name,
      foodTwo.name,
      meal.name,
      ordinary.name,
    ]);
    const formAccessibility = await new AxeBuilder({ page }).analyze();
    expect(formAccessibility.violations).toEqual([]);
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: `Typed tag draft ${suffix}` })).toBeVisible();
    const detailTags = page.getByRole('list', { name: 'Tags' });
    await expect(detailTags.locator('li[data-tag-type]')).toHaveText([
      cuisine.name,
      freshFood.name,
      foodOne.name,
      foodTwo.name,
      meal.name,
      ordinary.name,
    ]);
    await expect(detailTags.locator('li[data-tag-type="food_type"]')).toHaveCount(3);
    await expect(detailTags.locator('li[data-tag-type="meal_type"]')).toHaveCount(1);
    await expect(detailTags.locator('li[data-tag-type="cuisine"]')).toHaveCount(1);
    await expect(detailTags.locator('li[data-tag-type="food_type"]').first()).toHaveCSS(
      'border-width',
      '2px',
    );
    await expect(detailTags.locator('li[data-tag-type="meal_type"]').first()).toHaveCSS(
      'border-width',
      '2px',
    );
    await expect(detailTags.locator('li[data-tag-type="cuisine"]').first()).toHaveCSS(
      'border-width',
      '2px',
    );
    await expect(detailTags.locator('li[data-tag-type="food_type"]').first()).toHaveAttribute(
      'data-border-pattern',
      'dashed',
    );
    await expect(detailTags.locator('li[data-tag-type="food_type"]').first()).toHaveCSS(
      'border-style',
      'dashed',
    );
    await expect(detailTags.locator('li[data-tag-type="meal_type"]').first()).toHaveAttribute(
      'data-border-pattern',
      'dot',
    );
    await expect(detailTags.locator('li[data-tag-type="meal_type"]').first()).toHaveCSS(
      'border-style',
      'dotted',
    );
    await expect(detailTags.locator('li[data-tag-type="cuisine"]').first()).toHaveAttribute(
      'data-border-pattern',
      'solid',
    );
    await expect(detailTags.locator('li[data-tag-type="cuisine"]').first()).toHaveCSS(
      'border-style',
      'solid',
    );
    await expect(detailTags.locator('li[data-tag-type="cuisine"]').first()).toHaveCSS(
      'border-width',
      '2px',
    );
  } finally {
    await deleteTestUser(request, user);
  }
});

test('publication editors can pick typed tags by set or generic search @e2e @a11y', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const suffix = user.id.slice(0, 8);
    const food = await addTagToSet(
      request,
      config,
      user,
      'food_type',
      `Publication food ${suffix}`,
    );
    const meal = await addTagToSet(
      request,
      config,
      user,
      'meal_type',
      `Publication meal ${suffix}`,
    );
    const replacementMeal = await addTagToSet(
      request,
      config,
      user,
      'meal_type',
      `Replacement meal ${suffix}`,
    );
    await signIn(page, user.email, user.password);
    await page.goto('/publications/new');
    await page.getByRole('radio', { name: 'Book' }).check();
    await page.getByLabel('Name', { exact: true }).fill(`Typed publication ${suffix}`);
    const tags = page.getByRole('group', { name: 'Tags' });
    const mealButton = tags.getByRole('button', { name: 'Add Meal Type' });
    await mealButton.click();
    const mealOptions = page.getByRole('listbox', { name: 'Meal Type options' });
    await page.getByRole('combobox', { name: 'Search Meal Type' }).fill(meal.name);
    await mealOptions.getByRole('option', { name: meal.name, exact: true }).click();

    const genericTagInput = tags.getByRole('combobox', { name: 'Add or find a tag' });
    await genericTagInput.fill(food.name);
    await tags.getByRole('option', { name: food.name, exact: true }).click();
    await tags.getByRole('button', { name: 'Add Food Type' }).click();
    const foodOptions = page.getByRole('listbox', { name: 'Food Type options' });
    await page.getByRole('combobox', { name: 'Search Food Type' }).fill(food.name);
    await expect(foodOptions.getByRole('option', { name: food.name, exact: true })).toHaveCount(0);
    await expect(tags.getByRole('button', { name: `Remove ${food.name}` })).toBeVisible();
    await page.getByRole('combobox', { name: 'Search Food Type' }).press('Escape');
    await expect(tags.getByRole('list', { name: 'Tags' }).locator('li[data-tag-type]')).toHaveText([
      food.name,
      meal.name,
    ]);
    const formAccessibility = await new AxeBuilder({ page }).analyze();
    expect(formAccessibility.violations).toEqual([]);

    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('heading', { name: `Typed publication ${suffix}` })).toBeVisible();
    const detailTags = page.getByRole('list', { name: 'Tags', exact: true });
    await expect(detailTags.locator('li[data-tag-type]')).toHaveText([food.name, meal.name]);
    await expect(detailTags.locator('li[data-tag-type="food_type"]')).toHaveCount(1);
    await expect(detailTags.locator('li[data-tag-type="meal_type"]')).toHaveCount(1);

    await page.getByRole('button', { name: 'Edit publication' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit publication' });
    const editTags = dialog.getByRole('group', { name: 'Tags' });
    await editTags.getByRole('button', { name: `Remove ${meal.name}` }).click();
    await editTags.getByRole('button', { name: 'Add Meal Type' }).click();
    const editMealOptions = page.getByRole('listbox', { name: 'Meal Type options' });
    const editPicker = editMealOptions.locator('xpath=..');
    const [editPickerBounds, dialogBounds] = await Promise.all([
      editPicker.boundingBox(),
      dialog.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return {
          left: bounds.left + element.clientLeft,
          right: bounds.left + element.clientLeft + element.clientWidth,
          top: bounds.top + element.clientTop,
          bottom: bounds.top + element.clientTop + element.clientHeight,
        };
      }),
    ]);
    expect(editPickerBounds).not.toBeNull();
    if (editPickerBounds) {
      expect(editPickerBounds.x).toBeGreaterThanOrEqual(dialogBounds.left);
      expect(editPickerBounds.x + editPickerBounds.width).toBeLessThanOrEqual(dialogBounds.right);
      expect(editPickerBounds.y).toBeGreaterThanOrEqual(dialogBounds.top);
      expect(editPickerBounds.y + editPickerBounds.height).toBeLessThanOrEqual(dialogBounds.bottom);
    }
    await page.getByRole('combobox', { name: 'Search Meal Type' }).fill(replacementMeal.name);
    await editMealOptions.getByRole('option', { name: replacementMeal.name, exact: true }).click();
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(detailTags.locator('li[data-tag-type="meal_type"]')).toHaveCount(1);
    await expect(detailTags).toContainText(replacementMeal.name);
    await expect(detailTags).not.toContainText(meal.name);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('private recipe Lists show tags on desktop and keep them private @e2e @a11y', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const tagNames = Array.from(
      { length: 6 },
      (_, index) => `List tag ${index + 1} ${'ingredient'.repeat(2)}`,
    );
    const tags = [];
    for (const tagName of tagNames) {
      tags.push(await addTag(request, config, user, tagName));
    }
    const typedTag = await addTagToSet(request, config, user, 'food_type', 'Typed List tag');
    tags.push(typedTag);
    const expectedTagNames = [
      typedTag.name,
      ...[...tagNames].sort((left, right) => left.localeCompare(right)),
    ];

    const publicationResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/create_publication`,
      {
        headers: ownerHeaders(config, user),
        data: {
          p_name: 'Private List tag source',
          p_publication_type: 'book',
          p_author: null,
          p_edition: null,
          p_isbn: null,
          p_retailer_url: null,
          p_issue: null,
          p_site_url: null,
          p_tag_ids: [],
        },
      },
    );
    expect(publicationResponse.ok(), await publicationResponse.text()).toBeTruthy();
    const publicationId = (await publicationResponse.json()) as string;
    const taggedName = 'Tagged List recipe';
    const untaggedName = 'Untagged List recipe';
    const taggedResponse = await saveRecipeWithTags(
      request,
      config,
      user,
      null,
      null,
      taggedName,
      tags.map(({ id }) => id).reverse(),
      publicationId,
    );
    expect(taggedResponse.ok(), await taggedResponse.text()).toBeTruthy();
    const [taggedRecipe] = (await taggedResponse.json()) as Array<{
      id: string;
      version: number;
    }>;
    if (!taggedRecipe) throw new Error('Expected the tagged recipe to be saved.');
    const markerResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/set_recipe_marker`, {
      headers: ownerHeaders(config, user),
      data: {
        p_recipe_id: taggedRecipe.id,
        p_expected_version: taggedRecipe.version,
        p_marker: 'star',
        p_enabled: true,
      },
    });
    expect(markerResponse.ok(), await markerResponse.text()).toBeTruthy();

    const untaggedResponse = await saveRecipeWithTags(
      request,
      config,
      user,
      null,
      null,
      untaggedName,
      [],
      publicationId,
    );
    expect(untaggedResponse.ok(), await untaggedResponse.text()).toBeTruthy();

    await signIn(page, user.email, user.password);
    const listViews = [
      { path: '/recipes/find?view=list', selector: '.recipe-explorer-simple-list' },
      {
        path: `/publications/${publicationId}?view=list`,
        selector: '.publication-recipe-simple-list',
      },
    ];

    for (const { path, selector } of listViews) {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(path);
      const list = page.locator(selector);
      const taggedRow = list
        .getByRole('link', { name: taggedName, exact: true })
        .locator('xpath=../..');
      const untaggedRow = list
        .getByRole('link', { name: untaggedName, exact: true })
        .locator('xpath=../..');
      await expect(taggedRow.locator('.recipe-explorer-simple-list-row > a')).toHaveText(
        taggedName,
      );
      const tagList = taggedRow.getByRole('list', { name: 'Tags' });
      await expect(tagList).toBeVisible();
      await expect(tagList.locator('li')).toHaveText(expectedTagNames);
      const typedChip = tagList.locator('li[data-tag-type="food_type"]');
      await expect(typedChip).toHaveText(typedTag.name);
      await expect(typedChip).toHaveAttribute('data-border-pattern', 'dashed');
      await expect(typedChip).toHaveCSS('border-style', 'dashed');
      await expect(typedChip).toHaveCSS('border-radius', '999px');
      const ordinaryChip = tagList.locator('li[data-tag-type="ordinary"]');
      await expect(ordinaryChip.first()).toHaveCSS('border-radius', '999px');
      await expect(ordinaryChip.first()).toHaveCSS('border-width', '0px');
      await expect(untaggedRow.getByRole('list', { name: 'Tags' })).toHaveCount(0);
      const signals = taggedRow.locator('.recipe-explorer-list-signals');
      await expect(signals).toBeVisible();
      const [titleBounds, tagBounds, signalBounds] = await Promise.all([
        taggedRow.locator('.recipe-explorer-simple-list-row > a').boundingBox(),
        tagList.boundingBox(),
        signals.boundingBox(),
      ]);
      if (!titleBounds || !tagBounds || !signalBounds) {
        throw new Error('Expected tagged recipe List layout geometry.');
      }
      expect(Math.abs(signalBounds.x - (tagBounds.x + tagBounds.width) - 12)).toBeLessThanOrEqual(
        1,
      );
      const tallestChip = await tagList
        .locator('li')
        .evaluateAll((chips) =>
          Math.max(...chips.map((chip) => chip.getBoundingClientRect().height)),
        );
      expect(tallestChip).toBeLessThanOrEqual(titleBounds.height);
      const previousRow = taggedRow.locator('xpath=preceding-sibling::li[1]');
      const previousRowCount = await previousRow.count();
      const [listBounds, itemBounds, previousRowBounds] = await Promise.all([
        list.boundingBox(),
        taggedRow.boundingBox(),
        previousRowCount > 0 ? previousRow.boundingBox() : Promise.resolve(null),
      ]);
      if (!listBounds || !itemBounds || (previousRowCount > 0 && !previousRowBounds)) {
        throw new Error('Expected tagged row padding geometry.');
      }
      const [topSeparatorWidth, bottomSeparatorWidth] = await Promise.all([
        previousRowCount > 0
          ? previousRow.evaluate((element) => getComputedStyle(element).borderBottomWidth)
          : list.evaluate((element) => getComputedStyle(element).borderTopWidth),
        taggedRow.evaluate((element) => getComputedStyle(element).borderBottomWidth),
      ]);
      const topBoundary =
        previousRowCount > 0 && previousRowBounds
          ? previousRowBounds.y + previousRowBounds.height - Number.parseFloat(topSeparatorWidth)
          : listBounds.y;
      const topGap = tagBounds.y - topBoundary;
      const bottomGap =
        itemBounds.y +
        itemBounds.height -
        Number.parseFloat(bottomSeparatorWidth) -
        (tagBounds.y + tagBounds.height);
      expect(Math.abs(topGap - bottomGap)).toBeLessThanOrEqual(0.5);

      await page.setViewportSize({ width: 720, height: 900 });
      await expect(tagList).toBeHidden();
      await page.setViewportSize({ width: 721, height: 900 });
      await expect(tagList).toBeVisible();
      await page.setViewportSize({ width: 900, height: 900 });
      const chipRows = await tagList.locator('li').evaluateAll((chips) => {
        const tops = chips.map((chip) => Math.round(chip.getBoundingClientRect().top));
        return new Set(tops).size;
      });
      expect(chipRows).toBeGreaterThan(1);
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth,
      }));
      expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
    }

    const recipeResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=public_id,version&id=eq.${taggedRecipe.id}`,
      { headers: ownerHeaders(config, user) },
    );
    expect(recipeResponse.ok(), await recipeResponse.text()).toBeTruthy();
    const [recipe] = (await recipeResponse.json()) as Array<{
      public_id: string;
      version: number;
    }>;
    if (!recipe) throw new Error('Expected the tagged recipe record.');
    const username = `tag-list-${user.id.slice(0, 8)}`;
    const usernameResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/set_public_username`,
      {
        headers: ownerHeaders(config, user),
        data: { p_public_username: username },
      },
    );
    expect(usernameResponse.ok(), await usernameResponse.text()).toBeTruthy();
    const privacyResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/set_recipe_privacy`, {
      headers: ownerHeaders(config, user),
      data: {
        p_recipe_id: taggedRecipe.id,
        p_expected_version: recipe.version,
        p_is_private: false,
        p_public_username: username,
      },
    });
    expect(privacyResponse.ok(), await privacyResponse.text()).toBeTruthy();
    await page.goto(`/r/${recipe.public_id}`);
    await expect(page.getByRole('heading', { name: taggedName })).toBeVisible();
    const publicText = (await page.locator('body').textContent()) ?? '';
    for (const tagName of expectedTagNames) expect(publicText).not.toContain(tagName);
    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations).toEqual([]);

    if (testInfo.project.name !== 'Fold 6') {
      await page.goto(`/recipes/${taggedRecipe.id}`);
      await expect(page.getByRole('heading', { name: taggedName })).toBeVisible();
      const printDownloadPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Print & Download' }).click();
      await page.getByRole('menuitem', { name: 'Download HTML' }).click();
      const printDownload = await printDownloadPromise;
      const printPath = await printDownload.path();
      if (!printPath) throw new Error('Expected the private recipe HTML download to have a path.');
      const printHtml = await readFile(printPath, 'utf8');
      for (const tagName of expectedTagNames) expect(printHtml).not.toContain(tagName);
    }
  } finally {
    await deleteTestUser(request, user);
  }
});

test('publications can create, reuse, edit, and remove private tags @e2e @a11y', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    await addTag(request, config, user, 'Reference');
    await signIn(page, user.email, user.password);
    await page.getByRole('link', { name: 'Library' }).click();
    await page.getByRole('link', { name: 'Add publication' }).click();
    await page.waitForLoadState('networkidle');
    await page.getByRole('radio', { name: 'Book' }).check();
    await page.getByLabel('Name', { exact: true }).fill('Tagged collection');
    const tags = page.getByRole('group', { name: 'Tags' });
    const tagInput = tags.getByRole('combobox', { name: 'Add or find a tag' });
    await tagInput.fill('reference');
    await tags.getByRole('option', { name: 'Reference' }).click();
    await tagInput.fill('Collected');
    await tags.getByRole('option', { name: 'Create tag “Collected”' }).click();
    await expect(tags.getByRole('button', { name: 'Remove Reference' })).toBeVisible();
    await expect(tags.getByRole('button', { name: 'Remove Collected' })).toBeVisible();
    const formAccessibility = await new AxeBuilder({ page }).analyze();
    expect(formAccessibility.violations).toEqual([]);
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Tagged collection' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Tags', exact: true })).toHaveText(
      'CollectedReference',
    );
    await expect(page.getByRole('link', { name: 'Reference' })).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth,
    }));
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
    await page.getByRole('button', { name: 'Edit publication' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit publication' });
    const editTags = dialog.getByRole('group', { name: 'Tags' });
    await expect(editTags.getByRole('button', { name: 'Remove Reference' })).toBeVisible();
    await editTags.getByRole('button', { name: 'Remove Reference' }).click();
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Tagged collection' })).toBeVisible();
    await expect(dialog).toBeHidden();
    const detailTags = page
      .locator('.publication-detail-heading')
      .getByRole('list', { name: 'Tags', exact: true });
    await expect(detailTags).toHaveText('Collected');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('tag catalog is owner-scoped and rejects direct writes @e2e', async ({ request }) => {
  const owner = await createTestUser(request);
  const other = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const catalogUrl = `${config.apiUrl}/rest/v1/tags?select=id,account_id,name&order=name.asc`;
  const revisionsUrl = `${config.apiUrl}/rest/v1/tag_catalog_revisions?select=revision`;
  const manageUrl = `${config.apiUrl}/rest/v1/rpc/manage_tag_catalog`;
  const ownerHeaders = {
    apikey: config.anonKey,
    Authorization: `Bearer ${owner.accessToken}`,
  };
  const otherHeaders = {
    apikey: config.anonKey,
    Authorization: `Bearer ${other.accessToken}`,
  };

  try {
    const ownerCatalogResponse = await request.get(catalogUrl, { headers: ownerHeaders });
    expect(ownerCatalogResponse.ok(), await ownerCatalogResponse.text()).toBeTruthy();
    const ownerCatalog = (await ownerCatalogResponse.json()) as {
      id: string;
      account_id: string;
      name: string;
    }[];
    expect(ownerCatalog.length).toBeGreaterThan(0);
    expect(ownerCatalog.every((tag) => tag.account_id === owner.id)).toBe(true);
    expect(ownerCatalog.some((tag) => tag.name === 'wEeKnIgHt')).toBe(false);
    const ownerRevisionResponse = await request.get(revisionsUrl, { headers: ownerHeaders });
    expect(ownerRevisionResponse.ok(), await ownerRevisionResponse.text()).toBeTruthy();
    expect(await ownerRevisionResponse.json()).toEqual([{ revision: 1 }]);

    const addTag = await request.post(manageUrl, {
      headers: ownerHeaders,
      data: {
        p_action: 'add',
        p_expected_revision: 1,
        p_tag_id: null,
        p_name: '  wEeKnIgHt  ',
        p_replacement_id: null,
      },
    });
    expect(addTag.ok(), await addTag.text()).toBeTruthy();
    expect(await addTag.json()).toBe(2);

    const directWrite = await request.post(`${config.apiUrl}/rest/v1/tags`, {
      headers: { ...ownerHeaders, Prefer: 'return=representation' },
      data: { account_id: owner.id, name: 'Direct write must be rejected' },
    });
    expect(directWrite.ok()).toBe(false);

    const duplicateTag = await request.post(manageUrl, {
      headers: ownerHeaders,
      data: {
        p_action: 'add',
        p_expected_revision: 2,
        p_tag_id: null,
        p_name: 'WEEKnight',
        p_replacement_id: null,
      },
    });
    expect(duplicateTag.ok()).toBe(false);

    const staleTag = await request.post(manageUrl, {
      headers: ownerHeaders,
      data: {
        p_action: 'add',
        p_expected_revision: 1,
        p_tag_id: null,
        p_name: 'Stale tag',
        p_replacement_id: null,
      },
    });
    expect(staleTag.ok()).toBe(false);

    const longTag = await request.post(manageUrl, {
      headers: ownerHeaders,
      data: {
        p_action: 'add',
        p_expected_revision: 2,
        p_tag_id: null,
        p_name: 'x'.repeat(161),
        p_replacement_id: null,
      },
    });
    expect(longTag.ok()).toBe(false);

    const ownerCatalogAfterAdd = await request.get(catalogUrl, { headers: ownerHeaders });
    const ownerTagsAfterAdd = (await ownerCatalogAfterAdd.json()) as {
      id: string;
      account_id: string;
      name: string;
    }[];
    expect(ownerTagsAfterAdd).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: expect.any(String),
          account_id: owner.id,
          name: 'wEeKnIgHt',
        }),
      ]),
    );
    expect(ownerTagsAfterAdd.every((tag) => tag.account_id === owner.id)).toBe(true);
    const ownerHistoryResponse = await request.get(
      `${config.apiUrl}/rest/v1/tag_catalog_history?select=actor_user_id,event_type,before_data,after_data&order=created_at.asc`,
      { headers: ownerHeaders },
    );
    expect(ownerHistoryResponse.ok(), await ownerHistoryResponse.text()).toBeTruthy();
    const ownerHistory = (await ownerHistoryResponse.json()) as {
      actor_user_id: string;
      event_type: string;
      after_data: { name: string }[];
    }[];
    expect(
      ownerHistory.some(
        (event) =>
          event.actor_user_id === owner.id &&
          event.event_type === 'tag.added' &&
          event.after_data.some((tag) => tag.name === 'wEeKnIgHt'),
      ),
    ).toBe(true);

    const otherCatalogResponse = await request.get(catalogUrl, { headers: otherHeaders });
    expect(otherCatalogResponse.ok(), await otherCatalogResponse.text()).toBeTruthy();
    const otherCatalog = (await otherCatalogResponse.json()) as {
      id: string;
      account_id: string;
      name: string;
    }[];
    expect(otherCatalog.length).toBeGreaterThan(0);
    expect(otherCatalog.every((tag) => tag.account_id === other.id)).toBe(true);
    expect(
      otherCatalog.some((tag) => ownerTagsAfterAdd.some((ownerTag) => ownerTag.id === tag.id)),
    ).toBe(false);
    const otherRevisionResponse = await request.get(revisionsUrl, { headers: otherHeaders });
    expect(await otherRevisionResponse.json()).toEqual([{ revision: 1 }]);
  } finally {
    await deleteTestUser(request, owner);
    await deleteTestUser(request, other);
  }
});

test('recipe and publication tag assignments are versioned, private, and included in history @e2e', async ({
  request,
}) => {
  const owner = await createTestUser(request);
  const other = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const ownerHeadersForUser = ownerHeaders(config, owner);
  const otherTag = await addTag(request, config, other, 'Other account');

  try {
    const ownerTag = await addTag(request, config, owner, 'Weeknight');
    const createRecipe = await saveRecipeWithTags(
      request,
      config,
      owner,
      null,
      null,
      'Tagged recipe',
      [ownerTag.id],
    );
    expect(createRecipe.ok(), await createRecipe.text()).toBeTruthy();
    const [recipe] = (await createRecipe.json()) as { id: string; version: number }[];
    expect(recipe.version).toBe(1);

    const recipeHistoryResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=event_type,after_data&record_id=eq.${recipe.id}&order=created_at.asc`,
      { headers: ownerHeadersForUser },
    );
    expect(recipeHistoryResponse.ok(), await recipeHistoryResponse.text()).toBeTruthy();
    expect(await recipeHistoryResponse.json()).toEqual([
      {
        event_type: 'recipe.created',
        after_data: expect.objectContaining({
          tags: expect.arrayContaining([
            expect.objectContaining({ id: ownerTag.id, name: 'Weeknight' }),
          ]),
        }),
      },
    ]);

    const updateRecipe = await saveRecipeWithTags(
      request,
      config,
      owner,
      recipe.id,
      1,
      'Updated tagged recipe',
      [],
    );
    expect(updateRecipe.ok(), await updateRecipe.text()).toBeTruthy();
    expect(await updateRecipe.json()).toEqual([{ id: recipe.id, version: 2 }]);

    const staleRecipe = await saveRecipeWithTags(
      request,
      config,
      owner,
      recipe.id,
      1,
      'Stale recipe save',
      [otherTag.id],
    );
    expect(staleRecipe.ok()).toBe(false);
    const recipeAssignments = await request.get(
      `${config.apiUrl}/rest/v1/recipe_tags?select=tag_id&recipe_id=eq.${recipe.id}`,
      { headers: ownerHeadersForUser },
    );
    expect(await recipeAssignments.json()).toEqual([]);
    const updatedRecipeHistoryResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=event_type,before_data,after_data&record_id=eq.${recipe.id}&order=created_at.asc`,
      { headers: ownerHeadersForUser },
    );
    const updatedRecipeHistory = (await updatedRecipeHistoryResponse.json()) as {
      event_type: string;
      before_data: { tags: { id: string; name: string }[] } | null;
      after_data: { tags: { id: string; name: string }[] };
    }[];
    expect(updatedRecipeHistoryResponse.ok()).toBeTruthy();
    expect(updatedRecipeHistory).toHaveLength(2);
    expect(updatedRecipeHistory[1]).toMatchObject({
      event_type: 'recipe.updated',
      before_data: { tags: [{ id: ownerTag.id, name: 'Weeknight' }] },
      after_data: { tags: [] },
    });

    const crossAccountRecipe = await saveRecipeWithTags(
      request,
      config,
      owner,
      null,
      null,
      'Cross-account tag must fail',
      [otherTag.id],
    );
    expect(crossAccountRecipe.ok()).toBe(false);
    const rejectedRecipe = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=id&name=eq.${encodeURIComponent('Cross-account tag must fail')}`,
      { headers: ownerHeadersForUser },
    );
    expect(rejectedRecipe.ok(), await rejectedRecipe.text()).toBeTruthy();
    expect(await rejectedRecipe.json()).toEqual([]);

    const crossAccountPublication = await request.post(
      `${config.apiUrl}/rest/v1/rpc/create_publication`,
      {
        headers: ownerHeadersForUser,
        data: {
          p_name: 'Cross-account tagged publication must fail',
          p_publication_type: 'book',
          p_author: null,
          p_edition: null,
          p_isbn: null,
          p_retailer_url: null,
          p_issue: null,
          p_site_url: null,
          p_tag_ids: [otherTag.id],
        },
      },
    );
    expect(crossAccountPublication.ok()).toBe(false);
    const rejectedPublication = await request.get(
      `${config.apiUrl}/rest/v1/publications?select=id&name=eq.${encodeURIComponent('Cross-account tagged publication must fail')}`,
      { headers: ownerHeadersForUser },
    );
    expect(rejectedPublication.ok(), await rejectedPublication.text()).toBeTruthy();
    expect(await rejectedPublication.json()).toEqual([]);

    const createPublication = await request.post(
      `${config.apiUrl}/rest/v1/rpc/create_publication`,
      {
        headers: ownerHeadersForUser,
        data: {
          p_name: 'Tagged Cookbook',
          p_publication_type: 'book',
          p_author: null,
          p_edition: null,
          p_isbn: null,
          p_retailer_url: null,
          p_issue: null,
          p_site_url: null,
          p_tag_ids: [ownerTag.id],
        },
      },
    );
    expect(createPublication.ok(), await createPublication.text()).toBeTruthy();
    const publicationId = (await createPublication.json()) as string;

    const publicationHistoryResponse = await request.get(
      `${config.apiUrl}/rest/v1/publication_history?select=event_type,after_data&record_id=eq.${publicationId}&order=created_at.asc`,
      { headers: ownerHeadersForUser },
    );
    expect(publicationHistoryResponse.ok(), await publicationHistoryResponse.text()).toBeTruthy();
    expect(await publicationHistoryResponse.json()).toEqual([
      {
        event_type: 'publication.created',
        after_data: expect.objectContaining({
          tags: expect.arrayContaining([
            expect.objectContaining({ id: ownerTag.id, name: 'Weeknight' }),
          ]),
        }),
      },
    ]);

    const updatePublication = await request.post(
      `${config.apiUrl}/rest/v1/rpc/update_publication`,
      {
        headers: ownerHeadersForUser,
        data: {
          p_publication_id: publicationId,
          p_expected_version: 1,
          p_name: 'Tagged Cookbook',
          p_author: null,
          p_edition: null,
          p_isbn: null,
          p_retailer_url: null,
          p_site_url: null,
          p_tag_ids: [],
        },
      },
    );
    expect(updatePublication.ok(), await updatePublication.text()).toBeTruthy();
    expect(await updatePublication.json()).toEqual([{ id: publicationId, version: 2 }]);
    const updatedPublicationHistoryResponse = await request.get(
      `${config.apiUrl}/rest/v1/publication_history?select=event_type,before_data,after_data&record_id=eq.${publicationId}&order=created_at.asc`,
      { headers: ownerHeadersForUser },
    );
    const updatedPublicationHistory = (await updatedPublicationHistoryResponse.json()) as {
      event_type: string;
      before_data: { tags: { id: string; name: string }[] } | null;
      after_data: { tags: { id: string; name: string }[] };
    }[];
    expect(updatedPublicationHistoryResponse.ok()).toBeTruthy();
    expect(updatedPublicationHistory).toHaveLength(2);
    expect(updatedPublicationHistory[1]).toMatchObject({
      event_type: 'publication.updated',
      before_data: { tags: [{ id: ownerTag.id, name: 'Weeknight' }] },
      after_data: { tags: [] },
    });

    const stalePublication = await request.post(`${config.apiUrl}/rest/v1/rpc/update_publication`, {
      headers: ownerHeadersForUser,
      data: {
        p_publication_id: publicationId,
        p_expected_version: 1,
        p_name: 'Stale tagged publication',
        p_author: null,
        p_edition: null,
        p_isbn: null,
        p_retailer_url: null,
        p_site_url: null,
        p_tag_ids: [otherTag.id],
      },
    });
    expect(stalePublication.ok()).toBe(false);
    const publicationAssignments = await request.get(
      `${config.apiUrl}/rest/v1/publication_tags?select=tag_id&publication_id=eq.${publicationId}`,
      { headers: ownerHeadersForUser },
    );
    expect(await publicationAssignments.json()).toEqual([]);
  } finally {
    await deleteTestUser(request, other);
    await deleteTestUser(request, owner);
  }
});

test('tag merge and deletion preserve assignments without duplicates @e2e', async ({ request }) => {
  const owner = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const headers = ownerHeaders(config, owner);

  try {
    const survivor = await addTag(request, config, owner, 'Primary');
    const absorbed = await addTag(request, config, owner, 'Secondary');
    const createRecipe = await saveRecipeWithTags(
      request,
      config,
      owner,
      null,
      null,
      'Recipe with duplicate merge tags',
      [survivor.id, absorbed.id],
    );
    expect(createRecipe.ok(), await createRecipe.text()).toBeTruthy();
    const [recipe] = (await createRecipe.json()) as { id: string; version: number }[];
    const createPublication = await request.post(
      `${config.apiUrl}/rest/v1/rpc/create_publication`,
      {
        headers,
        data: {
          p_name: 'Merge fixture publication',
          p_publication_type: 'book',
          p_author: null,
          p_edition: null,
          p_isbn: null,
          p_retailer_url: null,
          p_issue: null,
          p_site_url: null,
          p_tag_ids: [survivor.id, absorbed.id],
        },
      },
    );
    expect(createPublication.ok(), await createPublication.text()).toBeTruthy();
    const publicationId = (await createPublication.json()) as string;

    const merge = await request.post(`${config.apiUrl}/rest/v1/rpc/manage_tag_catalog`, {
      headers,
      data: {
        p_action: 'merge',
        p_expected_revision: 3,
        p_tag_id: absorbed.id,
        p_name: null,
        p_replacement_id: survivor.id,
      },
    });
    expect(merge.ok(), await merge.text()).toBeTruthy();
    expect(await merge.json()).toBe(4);

    const mergedAssignments = await request.get(
      `${config.apiUrl}/rest/v1/recipe_tags?select=tag_id&recipe_id=eq.${recipe.id}`,
      { headers },
    );
    expect(await mergedAssignments.json()).toEqual([{ tag_id: survivor.id }]);
    const mergedRecipe = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=version&id=eq.${recipe.id}`,
      { headers },
    );
    expect(await mergedRecipe.json()).toEqual([{ version: 2 }]);
    const mergedRecipeHistory = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=event_type,before_data,after_data&record_id=eq.${recipe.id}&order=created_at.asc`,
      { headers },
    );
    expect(await mergedRecipeHistory.json()).toMatchObject([
      {
        event_type: 'recipe.created',
        after_data: {
          tags: expect.arrayContaining([
            expect.objectContaining({ id: survivor.id, name: 'Primary' }),
            expect.objectContaining({ id: absorbed.id, name: 'Secondary' }),
          ]),
        },
      },
      {
        event_type: 'recipe.updated',
        before_data: {
          tags: expect.arrayContaining([
            expect.objectContaining({ id: survivor.id, name: 'Primary' }),
            expect.objectContaining({ id: absorbed.id, name: 'Secondary' }),
          ]),
        },
        after_data: {
          tags: expect.arrayContaining([
            expect.objectContaining({ id: survivor.id, name: 'Primary' }),
          ]),
        },
      },
    ]);
    const mergedPublicationAssignments = await request.get(
      `${config.apiUrl}/rest/v1/publication_tags?select=tag_id&publication_id=eq.${publicationId}`,
      { headers },
    );
    expect(await mergedPublicationAssignments.json()).toEqual([{ tag_id: survivor.id }]);
    const mergedPublication = await request.get(
      `${config.apiUrl}/rest/v1/publications?select=version&id=eq.${publicationId}`,
      { headers },
    );
    expect(await mergedPublication.json()).toEqual([{ version: 2 }]);
    const publicationHistory = await request.get(
      `${config.apiUrl}/rest/v1/publication_history?select=event_type,after_data&record_id=eq.${publicationId}&order=created_at.asc`,
      { headers },
    );
    expect(await publicationHistory.json()).toEqual([
      expect.objectContaining({
        event_type: 'publication.created',
        after_data: expect.objectContaining({
          tags: expect.arrayContaining([
            expect.objectContaining({ id: survivor.id, name: 'Primary' }),
            expect.objectContaining({ id: absorbed.id, name: 'Secondary' }),
          ]),
        }),
      }),
      expect.objectContaining({
        event_type: 'publication.updated',
        after_data: expect.objectContaining({
          tags: expect.arrayContaining([
            expect.objectContaining({ id: survivor.id, name: 'Primary' }),
          ]),
        }),
      }),
    ]);

    const rejectAssignedDelete = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_tag_catalog`,
      {
        headers,
        data: {
          p_action: 'delete',
          p_expected_revision: 4,
          p_tag_id: survivor.id,
          p_name: null,
          p_replacement_id: null,
        },
      },
    );
    expect(rejectAssignedDelete.ok()).toBe(false);

    const replacement = await addTag(request, config, owner, 'Replacement');
    const replaceAndDelete = await request.post(`${config.apiUrl}/rest/v1/rpc/manage_tag_catalog`, {
      headers,
      data: {
        p_action: 'delete',
        p_expected_revision: 5,
        p_tag_id: survivor.id,
        p_name: null,
        p_replacement_id: replacement.id,
      },
    });
    expect(replaceAndDelete.ok(), await replaceAndDelete.text()).toBeTruthy();
    expect(await replaceAndDelete.json()).toBe(6);
    const replacementAssignments = await request.get(
      `${config.apiUrl}/rest/v1/recipe_tags?select=tag_id&recipe_id=eq.${recipe.id}`,
      { headers },
    );
    expect(await replacementAssignments.json()).toEqual([{ tag_id: replacement.id }]);
    const publicationReplacementAssignments = await request.get(
      `${config.apiUrl}/rest/v1/publication_tags?select=tag_id&publication_id=eq.${publicationId}`,
      { headers },
    );
    expect(await publicationReplacementAssignments.json()).toEqual([{ tag_id: replacement.id }]);
    const replacedRecipe = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=version&id=eq.${recipe.id}`,
      { headers },
    );
    expect(await replacedRecipe.json()).toEqual([{ version: 3 }]);
    const replacedPublication = await request.get(
      `${config.apiUrl}/rest/v1/publications?select=version&id=eq.${publicationId}`,
      { headers },
    );
    expect(await replacedPublication.json()).toEqual([{ version: 3 }]);
    const replacedRecipeHistory = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=event_type,before_data,after_data&record_id=eq.${recipe.id}&order=created_at.asc`,
      { headers },
    );
    const replacedRecipeEvents = (await replacedRecipeHistory.json()) as {
      event_type: string;
      before_data: { tags: { id: string; name: string }[] };
      after_data: { tags: { id: string; name: string }[] };
    }[];
    expect(replacedRecipeEvents.at(-1)).toMatchObject({
      event_type: 'recipe.updated',
      before_data: { tags: [{ id: survivor.id, name: 'Primary' }] },
      after_data: { tags: [{ id: replacement.id, name: 'Replacement' }] },
    });
    const replacedPublicationHistory = await request.get(
      `${config.apiUrl}/rest/v1/publication_history?select=event_type,before_data,after_data&record_id=eq.${publicationId}&order=created_at.asc`,
      { headers },
    );
    const replacedPublicationEvents = (await replacedPublicationHistory.json()) as {
      event_type: string;
      before_data: { tags: { id: string; name: string }[] };
      after_data: { tags: { id: string; name: string }[] };
    }[];
    expect(replacedPublicationEvents.at(-1)).toMatchObject({
      event_type: 'publication.updated',
      before_data: { tags: [{ id: survivor.id, name: 'Primary' }] },
      after_data: { tags: [{ id: replacement.id, name: 'Replacement' }] },
    });

    const catalogHistoryResponse = await request.get(
      `${config.apiUrl}/rest/v1/tag_catalog_history?select=actor_user_id,event_type,tag_id,replacement_id,affected_recipe_ids,affected_publication_ids,before_data,after_data&order=created_at.asc`,
      { headers },
    );
    expect(catalogHistoryResponse.ok(), await catalogHistoryResponse.text()).toBeTruthy();
    const catalogHistory = (await catalogHistoryResponse.json()) as {
      actor_user_id: string;
      event_type: string;
      tag_id: string | null;
      replacement_id: string | null;
      affected_recipe_ids: string[];
      affected_publication_ids: string[];
      before_data: {
        id: string;
        name: string;
        color_key: string;
        tag_type: string;
        sort_order: number;
      }[];
      after_data: {
        id: string;
        name: string;
        color_key: string;
        tag_type: string;
        sort_order: number;
      }[];
    }[];
    const mergedEvent = catalogHistory.find((event) => event.event_type === 'tag.merged');
    expect(mergedEvent).toMatchObject({
      actor_user_id: owner.id,
      tag_id: absorbed.id,
      replacement_id: survivor.id,
      affected_recipe_ids: [recipe.id],
      affected_publication_ids: [publicationId],
    });
    expect(mergedEvent?.before_data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: survivor.id,
          name: 'Primary',
          color_key: survivor.color_key,
          tag_type: 'ordinary',
          sort_order: expect.any(Number),
        }),
        expect.objectContaining({
          id: absorbed.id,
          name: 'Secondary',
          color_key: absorbed.color_key,
          tag_type: 'ordinary',
          sort_order: expect.any(Number),
        }),
      ]),
    );
    expect(mergedEvent?.after_data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: survivor.id,
          name: 'Primary',
          color_key: survivor.color_key,
          tag_type: 'ordinary',
          sort_order: expect.any(Number),
        }),
      ]),
    );
    const deletedSurvivorEvent = catalogHistory.find(
      (event) => event.event_type === 'tag.deleted' && event.tag_id === survivor.id,
    );
    expect(deletedSurvivorEvent).toMatchObject({
      actor_user_id: owner.id,
      replacement_id: replacement.id,
      affected_recipe_ids: [recipe.id],
      affected_publication_ids: [publicationId],
    });
    expect(deletedSurvivorEvent?.before_data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: survivor.id,
          name: 'Primary',
          color_key: survivor.color_key,
          tag_type: 'ordinary',
          sort_order: expect.any(Number),
        }),
        expect.objectContaining({
          id: replacement.id,
          name: 'Replacement',
          color_key: replacement.color_key,
          tag_type: 'ordinary',
          sort_order: expect.any(Number),
        }),
      ]),
    );
    expect(deletedSurvivorEvent?.after_data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: replacement.id,
          name: 'Replacement',
          color_key: replacement.color_key,
          tag_type: 'ordinary',
          sort_order: expect.any(Number),
        }),
      ]),
    );

    const unusedTag = await addTag(request, config, owner, 'Unused');
    const deleteUnused = await request.post(`${config.apiUrl}/rest/v1/rpc/manage_tag_catalog`, {
      headers,
      data: {
        p_action: 'delete',
        p_expected_revision: 7,
        p_tag_id: unusedTag.id,
        p_name: null,
        p_replacement_id: null,
      },
    });
    expect(deleteUnused.ok(), await deleteUnused.text()).toBeTruthy();
    expect(await deleteUnused.json()).toBe(8);
  } finally {
    await deleteTestUser(request, owner);
  }
});

test('Settings manages typed tag sets, ordering, colors, and assignments @e2e @a11y', async ({
  page,
  request,
}, testInfo) => {
  const owner = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const headers = ownerHeaders(config, owner);
  const candidate = await addTag(request, config, owner, 'Set conversion candidate');
  const alternateCandidate = await addTag(request, config, owner, 'Set alternate candidate');

  try {
    const recipeResponse = await saveRecipeWithTags(
      request,
      config,
      owner,
      null,
      null,
      'Typed set assignment fixture',
      [candidate.id],
    );
    expect(recipeResponse.ok(), await recipeResponse.text()).toBeTruthy();
    const [recipe] = (await recipeResponse.json()) as { id: string; version: number }[];

    await signIn(page, owner.email, owner.password);
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('tab', { name: 'Recipe data' }).click();
    await page.waitForLoadState('networkidle');

    const tagsSection = page.getByRole('region', { name: 'Tags' });
    await tagsSection.getByRole('button', { name: 'Edit tags' }).click();
    const foodSet = tagsSection.getByRole('region', { name: 'Food Type tag set' });
    const foodToggle = foodSet.getByRole('button', { name: 'Food Type', exact: true });
    await expect(foodToggle).toHaveAttribute('aria-expanded', 'false');
    await foodToggle.click();
    await expect(foodToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(foodSet).toHaveAttribute('data-border-pattern', 'dashed');
    await expect(foodSet).toHaveCSS('border-top-color', 'rgb(216, 187, 135)');
    const foodValues = foodSet.getByRole('region', { name: 'Food Type values' });
    await foodValues.focus();
    await expect(foodValues).toBeFocused();
    await page.keyboard.press('End');
    await expect.poll(() => foodValues.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await page.keyboard.press('Home');
    await expect.poll(() => foodValues.evaluate((element) => element.scrollTop)).toBe(0);

    await foodSet.getByRole('button', { name: 'Add existing tag to Food Type' }).click();
    await foodSet
      .getByRole('combobox', { name: 'Ordinary tag to add to Food Type' })
      .selectOption(candidate.id);
    await expect(foodSet).toContainText('1 recipe');
    await expect(foodSet).toContainText('0 publications');
    await foodSet.getByRole('button', { name: 'Confirm adding existing tag' }).click();
    await expect(tagsSection.getByRole('status')).toContainText(
      'Set conversion candidate added to Food Type.',
    );

    const readTag = async (id: string) => {
      const response = await request.get(
        `${config.apiUrl}/rest/v1/tags?select=id,name,tag_type,sort_order,color_key&id=eq.${id}`,
        { headers },
      );
      expect(response.ok(), await response.text()).toBeTruthy();
      const [tag] = (await response.json()) as {
        id: string;
        name: string;
        tag_type: string;
        sort_order: number;
        color_key: string;
      }[];
      expect(tag).toBeDefined();
      return tag;
    };

    expect(await readTag(candidate.id)).toMatchObject({
      id: candidate.id,
      tag_type: 'food_type',
    });
    const preservedAssignment = await request.get(
      `${config.apiUrl}/rest/v1/recipe_tags?select=tag_id&recipe_id=eq.${recipe.id}`,
      { headers },
    );
    expect(await preservedAssignment.json()).toEqual([{ tag_id: candidate.id }]);
    await foodSet.getByRole('button', { name: 'Add existing tag to Food Type' }).click();
    const availableFoodTags = foodSet.getByRole('combobox', {
      name: 'Ordinary tag to add to Food Type',
    });
    await expect(availableFoodTags.locator(`option[value="${candidate.id}"]`)).toHaveCount(0);
    await expect(availableFoodTags.locator(`option[value="${alternateCandidate.id}"]`)).toHaveCount(
      1,
    );
    await foodSet.getByRole('button', { name: 'Cancel', exact: true }).click();

    const addSetValue = async (set: import('@playwright/test').Locator, name: string) => {
      const input = set.getByRole('textbox', { name: 'Add Food Type' });
      await input.fill(name);
      await set.getByRole('button', { name: `Add ${name}` }).click();
      await expect(tagsSection.getByRole('status')).toContainText(`${name} added to Food Type.`);
      const response = await request.get(
        `${config.apiUrl}/rest/v1/tags?select=id,name,tag_type,sort_order,color_key&name=eq.${encodeURIComponent(name)}`,
        { headers },
      );
      expect(response.ok(), await response.text()).toBeTruthy();
      const [tag] = (await response.json()) as {
        id: string;
        name: string;
        tag_type: string;
        sort_order: number;
        color_key: string;
      }[];
      expect(tag).toMatchObject({ name, tag_type: 'food_type' });
      return tag;
    };

    const valueA = await addSetValue(foodSet, 'SetValueA');
    const valueB = await addSetValue(foodSet, 'SetValueB');
    await expect(foodSet.getByRole('button', { name: 'Edit SetValueA' })).toHaveCSS(
      'border-top-style',
      'dashed',
    );
    await foodSet.getByRole('button', { name: 'Move SetValueB up' }).click();
    await expect
      .poll(async () => {
        const [first, second] = await Promise.all([readTag(valueA.id), readTag(valueB.id)]);
        return second.sort_order < first.sort_order;
      })
      .toBe(true);

    await foodSet.getByRole('button', { name: 'Change Food Type color' }).click();
    await foodSet
      .getByRole('group', { name: 'Color for Food Type' })
      .getByRole('button', { name: 'Set Food Type color to Mint' })
      .click();
    await expect(tagsSection.getByRole('status')).toContainText('Tag set color updated.');
    for (const tagId of [candidate.id, valueA.id, valueB.id]) {
      await expect.poll(async () => (await readTag(tagId)).color_key).toBe('mint');
    }

    const mealSet = tagsSection.getByRole('region', { name: 'Meal Type tag set' });
    await expect(mealSet).toHaveAttribute('data-border-pattern', 'dot');
    await mealSet.getByRole('button', { name: 'Meal Type', exact: true }).click();
    const duplicateInput = mealSet.getByRole('textbox', { name: 'Add Meal Type' });
    await duplicateInput.fill('SetValueA');
    await mealSet.getByRole('button', { name: 'Add SetValueA' }).click();
    await expect(tagsSection.getByRole('alert')).toContainText(
      /already belongs to another tag set/i,
    );
    await duplicateInput.fill('MealOnly');
    await mealSet.getByRole('button', { name: 'Add MealOnly' }).click();
    await expect(tagsSection.getByRole('status')).toContainText('MealOnly added to Meal Type.');
    const mealTagResponse = await request.get(
      `${config.apiUrl}/rest/v1/tags?select=id,name,tag_type&name=eq.MealOnly`,
      { headers },
    );
    const [mealTag] = (await mealTagResponse.json()) as {
      id: string;
      name: string;
      tag_type: string;
    }[];
    expect(mealTag).toMatchObject({ name: 'MealOnly', tag_type: 'meal_type' });
    await expect(mealSet.getByRole('button', { name: 'Edit MealOnly' })).toHaveCSS(
      'border-top-width',
      '1px',
    );
    await expect(mealSet.getByRole('button', { name: 'Edit MealOnly' })).toHaveCSS(
      'border-top-style',
      'dotted',
    );
    const cuisineSet = tagsSection.getByRole('region', { name: 'Cuisine tag set' });
    await cuisineSet.getByRole('button', { name: 'Cuisine', exact: true }).click();
    await expect(cuisineSet).toHaveAttribute('data-border-pattern', 'solid');
    const cuisineValue = cuisineSet
      .getByRole('region', { name: 'Cuisine values' })
      .locator('[data-tag-row]')
      .first();
    await expect(cuisineValue.getByRole('button', { name: /^Edit / })).toHaveCSS(
      'border-top-style',
      'solid',
    );
    await expect(cuisineValue.getByRole('button', { name: /^Edit / })).toHaveCSS(
      'border-top-width',
      '2px',
    );

    await foodSet
      .getByRole('button', { name: 'Remove Set conversion candidate from Food Type' })
      .click();
    const removePane = tagsSection.getByRole('region', {
      name: 'Remove Set conversion candidate from Food Type',
    });
    await expect(removePane).toContainText(/assignments will stay on this tag/i);
    await removePane.getByRole('button', { name: 'Confirm removal from set' }).click();
    await expect(tagsSection.getByRole('status')).toContainText('Tag removed from set.');
    expect(await readTag(candidate.id)).toMatchObject({
      id: candidate.id,
      tag_type: 'ordinary',
      color_key: 'mint',
    });
    const retainedAssignment = await request.get(
      `${config.apiUrl}/rest/v1/recipe_tags?select=tag_id&recipe_id=eq.${recipe.id}`,
      { headers },
    );
    expect(await retainedAssignment.json()).toEqual([{ tag_id: candidate.id }]);
    await foodSet.getByRole('button', { name: 'Add existing tag to Food Type' }).click();
    const availableFoodTagsAfterRemoval = foodSet.getByRole('combobox', {
      name: 'Ordinary tag to add to Food Type',
    });
    await expect(
      availableFoodTagsAfterRemoval.locator(`option[value="${candidate.id}"]`),
    ).toHaveCount(1);
    await expect(
      availableFoodTagsAfterRemoval.locator(`option[value="${alternateCandidate.id}"]`),
    ).toHaveCount(1);
    await foodSet.getByRole('button', { name: 'Cancel', exact: true }).click();

    const revisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/tag_catalog_revisions?select=revision`,
      { headers },
    );
    const [{ revision }] = (await revisionResponse.json()) as { revision: number }[];
    const crossSetMerge = await request.post(`${config.apiUrl}/rest/v1/rpc/manage_tag_catalog`, {
      headers,
      data: {
        p_action: 'merge',
        p_expected_revision: revision,
        p_tag_id: valueA.id,
        p_name: null,
        p_replacement_id: mealTag.id,
      },
    });
    expect(crossSetMerge.ok()).toBe(false);
    expect(await crossSetMerge.text()).toMatch(/different sets/i);

    const desktopValue = foodSet.getByRole('button', { name: 'Edit SetValueA' });
    const desktopValueBounds = await desktopValue.boundingBox();
    expect(desktopValueBounds?.height).toBeLessThan(60);
    await page.screenshot({
      path: testInfo.outputPath('typed-tag-sets-desktop.png'),
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    const mobileValue = foodSet.getByRole('button', { name: 'Edit SetValueA' });
    await expect(mobileValue).toBeVisible();
    const mobileValueBounds = await mobileValue.boundingBox();
    expect(mobileValueBounds?.height).toBeLessThan(60);
    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations).toEqual([]);
    await foodValues.evaluate((element) => {
      element.scrollTop = 0;
    });
    await foodToggle.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: testInfo.outputPath('typed-tag-sets-mobile-viewport.png'),
    });
  } finally {
    await deleteTestUser(request, owner);
  }
});
