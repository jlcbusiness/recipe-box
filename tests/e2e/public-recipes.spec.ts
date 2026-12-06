import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import sharp from 'sharp';
import {
  createTestUser,
  deleteTestUser,
  getLocalSupabaseConfig,
  type LocalSupabaseConfig,
  type TestUser,
} from '../support/local-supabase';

function ownerHeaders(config: LocalSupabaseConfig, user: TestUser) {
  return {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };
}

function serviceHeaders(config: LocalSupabaseConfig) {
  return {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
    Prefer: 'return=representation',
  };
}

async function signIn(page: Page, user: TestUser) {
  await page.goto('/');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(?:recipes|publications(?:\/[0-9a-f-]+)?)$/);
}

function publicOutputTrigger(page: Page) {
  return page.locator('.recipe-public-title-actions .recipe-output-trigger');
}

async function requestPublicPrint(page: Page) {
  const printButton = page.getByRole('button', { name: 'Print', exact: true });
  if ((page.viewportSize()?.width ?? 1280) > 640) {
    await printButton.click();
    return;
  }
  await publicOutputTrigger(page).click();
  await page.getByRole('menuitem', { name: 'Print', exact: true }).click();
}

function expectNoStoreOrRevalidation(headers: Record<string, string>) {
  const cacheControl = headers['cache-control'] ?? '';
  expect(cacheControl).toMatch(/no-store|no-cache/);
  if (!/\bno-store\b/i.test(cacheControl)) {
    expect(cacheControl).toMatch(/\bmust-revalidate\b/i);
  }
}

async function expectRenderedCenterCrop(image: Locator) {
  const screenshot = await image.screenshot();
  const { data, info } = await sharp(screenshot)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (const x of [10, info.width - 10]) {
    const pixelOffset = (Math.floor(info.height / 2) * info.width + x) * info.channels;
    expect(data[pixelOffset + 1]).toBeGreaterThan(120);
    expect(data[pixelOffset]).toBeLessThan(140);
    expect(data[pixelOffset + 2]).toBeLessThan(180);
  }
}

async function inspectPrintedRecipePdf(pdfBytes: Buffer) {
  expect(pdfBytes.subarray(0, 5).toString()).toBe('%PDF-');
  const pdfDocument = await getDocument({ data: new Uint8Array(pdfBytes) }).promise;
  try {
    const pages = await Promise.all(
      Array.from({ length: pdfDocument.numPages }, (_, index) => pdfDocument.getPage(index + 1)),
    );
    const firstPage = pages[0];
    if (!firstPage) throw new Error('Expected the printed recipe to contain a page.');
    const viewport = firstPage.getViewport({ scale: 1 });
    const imageOperators = new Set([
      OPS.paintImageXObject,
      OPS.paintInlineImageXObject,
      OPS.paintInlineImageXObjectGroup,
      OPS.paintImageXObjectRepeat,
    ]);
    const pageContent = await Promise.all(
      pages.map(async (page) => {
        const [textContent, operatorList] = await Promise.all([
          page.getTextContent(),
          page.getOperatorList(),
        ]);
        return {
          text: textContent.items.map((item) => ('str' in item ? item.str : '')).join(' '),
          textBounds: textContent.items.flatMap((item) =>
            'str' in item ? [{ text: item.str, x: item.transform[4], width: item.width }] : [],
          ),
          imageOperations: operatorList.fnArray.filter((operator) => imageOperators.has(operator))
            .length,
        };
      }),
    );
    return {
      width: viewport.width,
      height: viewport.height,
      text: pageContent.map((page) => page.text).join(' '),
      textBounds: pageContent.flatMap((page) => page.textBounds),
      imageOperations: pageContent.reduce((count, page) => count + page.imageOperations, 0),
    };
  } finally {
    await pdfDocument.destroy();
  }
}

async function createRecipe(
  request: import('@playwright/test').APIRequestContext,
  config: LocalSupabaseConfig,
  user: TestUser,
  nameOrOptions:
    | string
    | {
        name?: string;
        prepAheadMarkdown?: string | ((ingredientId: string) => string);
      } = 'Guest citrus cake',
  publicationId?: string,
  includeCookingData = false,
  extraIngredientRows: Record<string, unknown>[] = [],
  instructionSuffix = '',
  plainTextSuffix = instructionSuffix,
  makes?: { quantity: number; thing: string },
  publishAutomatically = true,
  equipmentIds: string[] = [],
) {
  const name =
    typeof nameOrOptions === 'string' ? nameOrOptions : (nameOrOptions.name ?? 'Guest citrus cake');
  const prepAheadMarkdown =
    typeof nameOrOptions === 'string' ? '' : (nameOrOptions.prepAheadMarkdown ?? '');
  const ingredientRowId = includeCookingData ? randomUUID() : null;
  const saltRowId = includeCookingData ? randomUUID() : null;
  let resolvedPrepAheadMarkdown = '';
  if (typeof prepAheadMarkdown === 'string') {
    resolvedPrepAheadMarkdown = prepAheadMarkdown;
  } else {
    if (!ingredientRowId) {
      throw new Error('Pre-recipe Prep fixture requires cooking data for its ingredient mention.');
    }
    resolvedPrepAheadMarkdown = prepAheadMarkdown(ingredientRowId);
  }
  const ingredientSetId = randomUUID();
  const timeTypeResponse = await request.get(
    `${config.apiUrl}/rest/v1/recipe_picklist_values?select=id,value&category=eq.time_type`,
    { headers: ownerHeaders(config, user) },
  );
  const timeTypeBody = await timeTypeResponse.text();
  expect(timeTypeResponse.ok(), timeTypeBody).toBeTruthy();
  const timeTypeIds = new Map(
    (JSON.parse(timeTypeBody) as { id: string; value: string }[]).map(({ id, value }) => [
      value,
      id,
    ]),
  );
  const timeEntries = (
    [
      ['Prep', includeCookingData ? 65 : 15],
      ['Cook', 30],
      ['Bake', 35],
      ['Cooling', 20],
    ] as const
  ).map(([type, minutes], position) => {
    const timeTypeId = timeTypeIds.get(type);
    if (!timeTypeId) throw new Error(`Expected the ${type} time type.`);
    return { time_type_id: timeTypeId, minutes, position };
  });
  const response = await request.post(
    `${config.apiUrl}/rest/v1/rpc/save_recipe_with_time_entries`,
    {
      headers: ownerHeaders(config, user),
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
        p_serves: includeCookingData ? 4 : 8,
        p_prep_ahead_markdown: resolvedPrepAheadMarkdown,
        p_notes_markdown: 'Private note sentinel',
        p_meal_type_ids: [],
        p_cuisine_ids: [],
        p_equipment_ids: equipmentIds,
        p_ingredient_rows: ingredientRowId
          ? [
              {
                recipe_ingredient_id: ingredientRowId,
                ingredient_set_id: ingredientSetId,
                ingredient_id: null,
                ingredient_name: 'Flour',
                is_main: true,
                detail: '',
                preparation: '',
                measurements: [
                  {
                    measurement_type: 'volume',
                    amount_min: 250,
                    amount_max: null,
                    unit_code: 'ml',
                    picklist_value_id: null,
                  },
                ],
              },
              {
                recipe_ingredient_id: saltRowId,
                ingredient_set_id: ingredientSetId,
                ingredient_id: null,
                ingredient_name: 'Salt',
                is_main: false,
                detail: '',
                preparation: '',
                measurements: [
                  {
                    measurement_type: 'volume',
                    amount_min: 1 / 16,
                    amount_max: null,
                    unit_code: 'tsp',
                    picklist_value_id: null,
                  },
                ],
              },
              ...extraIngredientRows.map((row) => ({
                ...row,
                ingredient_set_id: ingredientSetId,
              })),
            ]
          : [],
        p_instruction_steps: ingredientRowId
          ? [
              {
                id: randomUUID(),
                position: 0,
                content_markdown: `Fold [[ingredient:${ingredientRowId}|flour]] into batter.${instructionSuffix}`,
                plain_text: `Fold flour into batter.${plainTextSuffix}`,
              },
            ]
          : [],
        p_publication_id: publicationId ?? null,
        p_publication_page: null,
        p_recipe_url: null,
        p_recipe_relationships: { site_listing: null, pairings: [], references: [] },
        p_tag_ids: [],
        p_ingredient_sets: [{ id: ingredientSetId, label: 'Main', position: 0 }],
        p_score: null,
        p_makes_quantity: makes?.quantity ?? null,
        p_makes_thing: makes?.thing ?? null,
        p_nutrition_overrides: {},
        p_time_entries: timeEntries,
      },
    },
  );
  expect(response.ok(), await response.text()).toBeTruthy();
  const [recipe] = (await response.json()) as Array<{ id: string; version: number }>;
  if (!recipe) throw new Error('Expected the recipe save to return a row.');
  if (!publishAutomatically) return recipe;

  const publicUsername = `test-${user.id.slice(0, 8)}`;
  const usernameUpdate = await request.post(`${config.apiUrl}/rest/v1/rpc/set_public_username`, {
    headers: ownerHeaders(config, user),
    data: { p_public_username: publicUsername },
  });
  expect(usernameUpdate.ok(), await usernameUpdate.text()).toBeTruthy();
  const publish = await request.post(`${config.apiUrl}/rest/v1/rpc/set_recipe_privacy`, {
    headers: ownerHeaders(config, user),
    data: {
      p_recipe_id: recipe.id,
      p_expected_version: recipe.version,
      p_is_private: false,
      p_public_username: publicUsername,
    },
  });
  expect(publish.ok(), await publish.text()).toBeTruthy();
  const [publishedRecipe] = (await publish.json()) as Array<{ version: number }>;
  if (!publishedRecipe) throw new Error('Expected the recipe to be published.');
  return { id: recipe.id, version: publishedRecipe.version };
}

async function createPrivateRecipe(
  request: import('@playwright/test').APIRequestContext,
  config: LocalSupabaseConfig,
  user: TestUser,
  name: string,
) {
  return createRecipe(request, config, user, name, undefined, false, [], '', '', undefined, false);
}

async function createPublication(
  request: import('@playwright/test').APIRequestContext,
  config: LocalSupabaseConfig,
  user: TestUser,
  name: string,
) {
  const response = await request.post(`${config.apiUrl}/rest/v1/rpc/create_publication`, {
    headers: ownerHeaders(config, user),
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

async function getPublicId(
  request: import('@playwright/test').APIRequestContext,
  config: LocalSupabaseConfig,
  recipeId: string,
) {
  const response = await request.get(
    `${config.apiUrl}/rest/v1/recipes?select=public_id&id=eq.${recipeId}`,
    { headers: serviceHeaders(config) },
  );
  expect(response.ok(), await response.text()).toBeTruthy();
  const [recipe] = (await response.json()) as Array<{ public_id: string }>;
  expect(recipe?.public_id).toBeTruthy();
  return recipe.public_id;
}

test('public links respect privacy and lifecycle HTTP status @e2e', async ({ request }) => {
  const user = await createTestUser(request);
  let otherUser: TestUser | null = null;
  const config = await getLocalSupabaseConfig();
  let tombstoneId: string | null = null;

  try {
    const privateByDefault = await request.post(`${config.apiUrl}/rest/v1/recipes`, {
      headers: {
        ...serviceHeaders(config),
        Prefer: 'return=representation',
      },
      data: {
        account_id: user.id,
        name: 'Private by default',
        state: 'want_to_try',
      },
    });

    expect(privateByDefault.ok(), await privateByDefault.text()).toBeTruthy();
    const [privateRecipe] = (await privateByDefault.json()) as Array<{
      public_id: string;
      is_private: boolean;
    }>;
    expect(privateRecipe?.is_private).toBe(true);
    expect((await request.get(`/r/${privateRecipe.public_id}`)).status()).toBe(404);

    const recipe = await createRecipe(request, config, user, {
      prepAheadMarkdown: 'Marinate overnight.',
    });
    const publicId = await getPublicId(request, config, recipe.id);

    const publicResponse = await request.get(`/r/${publicId}`);
    expect(publicResponse.status()).toBe(200);
    expectNoStoreOrRevalidation(publicResponse.headers());
    const publicHtml = await publicResponse.text();
    expect(publicHtml).toContain('Guest citrus cake');
    expect(publicHtml).toContain('Marinate overnight.');
    expect(publicHtml).not.toContain('Private note sentinel');
    expect(publicHtml).not.toContain(recipe.id);
    expect(publicHtml).not.toContain(user.email);
    expect(publicHtml).not.toContain('Main navigation');
    expect(publicHtml).toContain(`test-${user.id.slice(0, 8)}`);

    otherUser = await createTestUser(request);
    const nonOwnerPrivacyChange = await request.post(
      `${config.apiUrl}/rest/v1/rpc/set_recipe_privacy`,
      {
        headers: ownerHeaders(config, otherUser),
        data: {
          p_recipe_id: recipe.id,
          p_expected_version: recipe.version,
          p_is_private: true,
        },
      },
    );
    expect(nonOwnerPrivacyChange.ok()).toBe(false);
    const unchangedRecipe = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=is_private,version&id=eq.${recipe.id}`,
      { headers: ownerHeaders(config, user) },
    );
    expect(unchangedRecipe.ok(), await unchangedRecipe.text()).toBeTruthy();
    expect(await unchangedRecipe.json()).toEqual([{ is_private: false, version: recipe.version }]);

    const privatize = await request.post(`${config.apiUrl}/rest/v1/rpc/set_recipe_privacy`, {
      headers: ownerHeaders(config, user),
      data: {
        p_recipe_id: recipe.id,
        p_expected_version: recipe.version,
        p_is_private: true,
      },
    });
    expect(privatize.ok(), await privatize.text()).toBeTruthy();

    const privateResponse = await request.get(`/r/${publicId}`);
    expect(privateResponse.status()).toBe(404);
    expectNoStoreOrRevalidation(privateResponse.headers());
    const privateHtml = await privateResponse.text();
    expect(privateHtml).toContain('This recipe is currently unavailable.');
    expect(privateHtml).not.toContain('Guest citrus cake');

    const restoreLink = await request.post(`${config.apiUrl}/rest/v1/rpc/set_recipe_privacy`, {
      headers: ownerHeaders(config, user),
      data: {
        p_recipe_id: recipe.id,
        p_expected_version: recipe.version + 1,
        p_is_private: false,
      },
    });
    expect(restoreLink.ok(), await restoreLink.text()).toBeTruthy();

    const trash = await request.post(`${config.apiUrl}/rest/v1/rpc/trash_recipe`, {
      headers: ownerHeaders(config, user),
      data: { p_recipe_id: recipe.id, p_expected_version: recipe.version + 2 },
    });
    expect(trash.ok(), await trash.text()).toBeTruthy();
    const trashedResponse = await request.get(`/r/${publicId}`);
    expect(trashedResponse.status()).toBe(404);
    expectNoStoreOrRevalidation(trashedResponse.headers());
    expect(await trashedResponse.text()).toContain('This recipe is currently unavailable.');
    expect(await trashedResponse.text()).not.toContain('Guest citrus cake');

    const restoreTrashedRecipe = await request.post(`${config.apiUrl}/rest/v1/rpc/restore_recipe`, {
      headers: ownerHeaders(config, user),
      data: { p_recipe_id: recipe.id, p_expected_version: recipe.version + 3 },
    });
    expect(restoreTrashedRecipe.ok(), await restoreTrashedRecipe.text()).toBeTruthy();
    expect((await request.get(`/r/${publicId}`)).status()).toBe(200);
    const trashAgain = await request.post(`${config.apiUrl}/rest/v1/rpc/trash_recipe`, {
      headers: ownerHeaders(config, user),
      data: { p_recipe_id: recipe.id, p_expected_version: recipe.version + 4 },
    });
    expect(trashAgain.ok(), await trashAgain.text()).toBeTruthy();
    expect((await request.get(`/r/${publicId}`)).status()).toBe(404);

    const unknownResponse = await request.get(`/r/${randomUUID()}`);
    expect(unknownResponse.status()).toBe(404);
    expectNoStoreOrRevalidation(unknownResponse.headers());
    expect(await unknownResponse.text()).toContain('This recipe is currently unavailable.');

    const historyResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=event_type,after_data&record_id=eq.${recipe.id}&order=created_at.asc`,
      { headers: serviceHeaders(config) },
    );
    expect(historyResponse.ok(), await historyResponse.text()).toBeTruthy();
    const history = (await historyResponse.json()) as Array<{
      event_type: string;
      after_data: { is_private?: boolean } | null;
    }>;
    expect(history.map((event) => event.event_type)).toContain('recipe.updated');
    expect(history.some((event) => event.after_data?.is_private === true)).toBe(true);

    tombstoneId = publicId;
    const purge = await request.post(`${config.apiUrl}/rest/v1/rpc/purge_trashed_item`, {
      headers: ownerHeaders(config, user),
      data: {
        p_item_type: 'recipe',
        p_item_id: recipe.id,
        p_expected_version: recipe.version + 5,
        p_recipe_disposition: null,
      },
    });
    expect(purge.ok(), await purge.text()).toBeTruthy();

    const goneResponse = await request.get(`/r/${tombstoneId}`);
    expect(goneResponse.status()).toBe(410);
    expectNoStoreOrRevalidation(goneResponse.headers());
    expect(await goneResponse.text()).not.toContain('Guest citrus cake');
  } finally {
    if (otherUser) {
      await deleteTestUser(request, otherUser);
    }
    if (tombstoneId) {
      await request.delete(
        `${config.apiUrl}/rest/v1/purged_recipe_public_ids?public_id=eq.${tombstoneId}`,
        {
          headers: serviceHeaders(config),
        },
      );
    }
    await deleteTestUser(request, user);
  }
});

test('shared recipe resolves Pre-recipe Prep ingredient references @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const recipe = await createRecipe(
      request,
      config,
      user,
      {
        name: 'Shared prep reference',
        prepAheadMarkdown: (ingredientId) =>
          `Freeze [[ingredient:${ingredientId}|flour]] before baking.`,
      },
      undefined,
      true,
    );
    const publicId = await getPublicId(request, config, recipe.id);

    await page.goto(`/r/${publicId}`);
    const callout = page.locator('.recipe-prep-ahead-callout');
    const mention = callout.locator('.recipe-instruction-mention');
    await expect(callout).toBeVisible();
    await expect(mention).toHaveText('flour');
    await mention.hover();
    await expect(page.getByRole('tooltip')).toHaveText('250 ml');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('shared recipe header distinguishes its account and publication source @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const publicationId = await createPublication(request, config, user, 'AllRecipes');
    const recipe = await createRecipe(
      request,
      config,
      user,
      'Publication attribution',
      publicationId,
    );
    const publicId = await getPublicId(request, config, recipe.id);

    await page.goto(`/r/${publicId}`);
    await expect(page.locator('.recipe-public-author')).toHaveText('By unknown author');
    await expect(page.locator('.recipe-public-context')).toHaveText(
      `In test-${user.id.slice(0, 8)}'s recipes`,
    );
    await expect(page.locator('.recipe-attribution')).toHaveText('From AllRecipes');

    async function setAuthor(author: string | null) {
      const update = await request.patch(`${config.apiUrl}/rest/v1/recipes?id=eq.${recipe.id}`, {
        headers: {
          apikey: config.serviceRoleKey,
          Authorization: `Bearer ${config.serviceRoleKey}`,
        },
        data: { author_override: author },
      });
      expect(update.ok(), await update.text()).toBeTruthy();
    }

    await setAuthor(`test-${user.id.slice(0, 8)}`);
    await page.reload();
    await expect(page.locator('.recipe-public-author')).toHaveText(
      `By test-${user.id.slice(0, 8)}`,
    );
    await expect(page.locator('.recipe-public-context')).toHaveCount(0);
    await setAuthor('Grandma Alice');
    await page.reload();
    await expect(page.locator('.recipe-public-author')).toHaveText('By Grandma Alice');
    await expect(page.locator('.recipe-public-context')).toHaveText(
      `In test-${user.id.slice(0, 8)}'s recipes`,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('signed-in users visiting the home page are sent to their recipe library @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user);
    await page.goto('/');
    await expect(page).toHaveURL(/\/publications\/[0-9a-f-]+$/i);
    await expect(page.getByRole('heading', { name: 'Recipe Tin' })).toBeVisible();
  } finally {
    await deleteTestUser(request, user);
  }
});

test('a signed-in user can save one active copy while preserving trashed copies @e2e', async ({
  page,
  request,
}) => {
  const sourceUser = await createTestUser(request);
  let destinationUser: TestUser | null = null;
  const config = await getLocalSupabaseConfig();

  try {
    const sourceRecipe = await createRecipe(request, config, sourceUser, {
      name: 'Public copy source',
      prepAheadMarkdown: 'Soak and chill overnight.',
    });
    const sourceAuthorUpdate = await request.patch(
      `${config.apiUrl}/rest/v1/recipes?id=eq.${sourceRecipe.id}`,
      {
        headers: serviceHeaders(config),
        data: {
          author_override: 'Grandma Alice',
          makes_quantity: 1.5,
          makes_thing: 'small cakes',
        },
      },
    );
    expect(sourceAuthorUpdate.ok(), await sourceAuthorUpdate.text()).toBeTruthy();
    const publicId = await getPublicId(request, config, sourceRecipe.id);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/r/${publicId}`);
    await expect(page.getByRole('button', { name: 'Save to Recipe Tin' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /sign in/i })).toHaveCount(0);

    destinationUser = await createTestUser(request);
    await signIn(page, destinationUser);
    await page.goto(`/r/${publicId}`);
    const saveButton = page.getByRole('button', { name: 'Save to Recipe Tin' });
    const mobileOutputButton = publicOutputTrigger(page);
    const mobileSettingsButton = page.getByRole('button', { name: 'Page settings' });
    await expect(saveButton).toBeVisible();
    await expect(saveButton).toHaveAttribute('title', 'Save to Recipe Tin');
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    const [mobileOutputBox, mobileSaveBox, mobileSettingsBox] = await Promise.all([
      mobileOutputButton.boundingBox(),
      saveButton.boundingBox(),
      mobileSettingsButton.boundingBox(),
    ]);
    if (!mobileOutputBox || !mobileSaveBox || !mobileSettingsBox) {
      throw new Error('Expected the mobile public action grid to have bounds.');
    }
    const mobileHeading = page.locator('.recipe-page-heading.recipe-detail-heading');
    const mobileHeadingBoxBeforeSave = await mobileHeading.boundingBox();
    if (!mobileHeadingBoxBeforeSave) {
      throw new Error('Expected the mobile public recipe heading to have bounds.');
    }
    expect(mobileSaveBox.x + mobileSaveBox.width).toBeLessThanOrEqual(mobileOutputBox.x);
    expect(mobileOutputBox.y).toBeCloseTo(mobileSaveBox.y, 0);
    expect(mobileSettingsBox.x).toBeCloseTo(mobileOutputBox.x, 0);
    expect(mobileSettingsBox.y).toBeGreaterThan(mobileSaveBox.y);
    await saveButton.focus();
    await page.keyboard.press('Tab');
    await expect(mobileOutputButton).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(mobileSettingsButton).toBeFocused();
    await saveButton.focus();
    await page.getByRole('button', { name: 'Save to Recipe Tin' }).click();

    const savedCopyLink = page.getByRole('link', { name: 'Open your saved copy' });
    await expect(savedCopyLink).toBeVisible();
    await expect(savedCopyLink).toHaveCSS('text-decoration-line', 'underline');
    await expect(page.locator('.recipe-public-save-feedback')).toHaveCSS('overflow-y', 'visible');
    await expect(savedCopyLink.locator('.recipe-public-save-status-compact')).toHaveCSS(
      'text-decoration-line',
      'underline',
    );
    await expect(savedCopyLink).toHaveCSS('border-bottom-style', 'solid');
    await expect(savedCopyLink).toHaveCSS('border-bottom-width', '1px');
    const savedRecipePath = await savedCopyLink.getAttribute('href');
    expect(savedRecipePath).toMatch(/^\/recipes\/[0-9a-f-]+$/i);
    const savedRecipeId = savedRecipePath?.split('/').at(-1);
    if (!savedRecipeId) throw new Error('Expected the saved copy to have a recipe ID.');
    if (!destinationUser) throw new Error('Expected the destination account to be available.');
    const copiedAuthorResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=author_override,makes_quantity,makes_thing&id=eq.${savedRecipeId}`,
      { headers: ownerHeaders(config, destinationUser) },
    );
    expect(copiedAuthorResponse.ok(), await copiedAuthorResponse.text()).toBeTruthy();
    expect(await copiedAuthorResponse.json()).toEqual([
      {
        author_override: 'Grandma Alice',
        makes_quantity: 1.5,
        makes_thing: 'small cakes',
      },
    ]);
    const copiedTimeEntriesResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_time_entries?select=time_type_id,minutes,position&recipe_id=eq.${savedRecipeId}&order=position.asc`,
      { headers: ownerHeaders(config, destinationUser) },
    );
    expect(copiedTimeEntriesResponse.ok(), await copiedTimeEntriesResponse.text()).toBeTruthy();
    const copiedTimeEntries = (await copiedTimeEntriesResponse.json()) as {
      time_type_id: string;
      minutes: number;
      position: number;
    }[];
    const copiedTimeTypesResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_values?select=id,value&account_id=eq.${destinationUser.id}&category=eq.time_type`,
      { headers: ownerHeaders(config, destinationUser) },
    );
    expect(copiedTimeTypesResponse.ok(), await copiedTimeTypesResponse.text()).toBeTruthy();
    const copiedTimeTypes = (await copiedTimeTypesResponse.json()) as {
      id: string;
      value: string;
    }[];
    const copiedTimeTypeNames = new Map(copiedTimeTypes.map(({ id, value }) => [id, value]));
    expect(
      copiedTimeEntries.map(({ time_type_id, minutes, position }) => [
        copiedTimeTypeNames.get(time_type_id),
        minutes,
        position,
      ]),
    ).toEqual([
      ['Prep', 15, 0],
      ['Cook', 30, 1],
      ['Bake', 35, 2],
      ['Cooling', 20, 3],
    ]);
    const copiedTimeTotalResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=total_time_minutes&id=eq.${savedRecipeId}`,
      { headers: ownerHeaders(config, destinationUser) },
    );
    expect(copiedTimeTotalResponse.ok(), await copiedTimeTotalResponse.text()).toBeTruthy();
    expect(await copiedTimeTotalResponse.json()).toEqual([{ total_time_minutes: 100 }]);
    const savedIndicator = page.getByRole('button', { name: 'Saved to Recipe Tin' });
    await expect(savedIndicator).toBeVisible();
    await expect(savedIndicator).toBeDisabled();
    const [savedActionBox, savedControlsBox, savedStatusBox, savedSettingsBox, savedHeadingBox] =
      await Promise.all([
        savedIndicator.boundingBox(),
        page.locator('.recipe-public-title-actions').boundingBox(),
        page.locator('.recipe-public-save-status').boundingBox(),
        mobileSettingsButton.boundingBox(),
        mobileHeading.boundingBox(),
      ]);
    if (
      !savedActionBox ||
      !savedControlsBox ||
      !savedStatusBox ||
      !savedSettingsBox ||
      !savedHeadingBox
    ) {
      throw new Error('Expected the saved public recipe header to have bounds.');
    }
    expect(savedActionBox.x).toBeCloseTo(mobileSaveBox.x, 1);
    expect(savedActionBox.y).toBeCloseTo(mobileSaveBox.y, 1);
    expect(savedControlsBox.width).toBeCloseTo(96, 0);
    const mobileStatusRightGap = savedSettingsBox.x - (savedStatusBox.x + savedStatusBox.width);
    expect(mobileStatusRightGap).toBeGreaterThanOrEqual(5);
    expect(mobileStatusRightGap).toBeLessThanOrEqual(10);
    expect(
      Math.abs(
        savedStatusBox.y +
          savedStatusBox.height / 2 -
          (savedSettingsBox.y + savedSettingsBox.height / 2),
      ),
    ).toBeLessThanOrEqual(1.5);
    expect(savedHeadingBox.height).toBeCloseTo(mobileHeadingBoxBeforeSave.height, 1);
    const savedTitleTextRects = await page.locator('.recipe-detail-title').evaluate((element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const textRects: Array<{ x: number; y: number; width: number; height: number }> = [];
      while (walker.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(walker.currentNode);
        textRects.push(
          ...Array.from(range.getClientRects(), ({ x, y, width, height }) => ({
            x,
            y,
            width,
            height,
          })),
        );
      }
      return textRects;
    });
    const mobileSuccessOverlapsTitle = savedTitleTextRects.some(
      (titleText) =>
        savedStatusBox.x < titleText.x + titleText.width &&
        savedStatusBox.x + savedStatusBox.width > titleText.x &&
        savedStatusBox.y < titleText.y + titleText.height &&
        savedStatusBox.y + savedStatusBox.height > titleText.y,
    );
    expect(mobileSuccessOverlapsTitle).toBe(false);

    const copiedRecipeResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=id,account_id,is_private,name,version,prep_ahead_markdown&id=eq.${savedRecipeId}`,
      { headers: serviceHeaders(config) },
    );
    expect(copiedRecipeResponse.ok(), await copiedRecipeResponse.text()).toBeTruthy();
    const savedRecipes = (await copiedRecipeResponse.json()) as Array<{
      id: string;
      account_id: string;
      is_private: boolean;
      name: string;
      version: number;
      prep_ahead_markdown: string;
    }>;
    expect(savedRecipes).toHaveLength(1);
    const savedRecipe = savedRecipes[0];
    if (!savedRecipe) throw new Error('Expected the saved recipe record.');
    expect(savedRecipe).toMatchObject({
      id: savedRecipeId,
      account_id: destinationUser.id,
      is_private: true,
      name: 'Public copy source',
      prep_ahead_markdown: 'Soak and chill overnight.',
    });

    const referenceResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_references?select=display_text,url,is_protected_source,source_public_id&recipe_id=eq.${savedRecipeId}`,
      { headers: serviceHeaders(config) },
    );
    expect(referenceResponse.ok(), await referenceResponse.text()).toBeTruthy();
    const copiedReferences = (await referenceResponse.json()) as Array<{
      display_text: string;
      url: string;
      is_protected_source: boolean;
      source_public_id: string;
    }>;
    expect(copiedReferences).toHaveLength(1);
    expect(copiedReferences[0]).toMatchObject({
      display_text: `test-${sourceUser.id.slice(0, 8)}'s Public copy source`,
      is_protected_source: true,
      source_public_id: publicId,
    });
    expect(copiedReferences[0]?.url).toMatch(new RegExp(`/r/${publicId}$`));

    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(savedCopyLink).toHaveCSS('text-decoration-line', 'underline');
    await expect(savedCopyLink.locator('.recipe-public-save-status-full')).toHaveCSS(
      'text-decoration-line',
      'underline',
    );
    const [
      desktopSavedIndicator,
      desktopSavedActions,
      desktopSavedStatus,
      desktopSavedSettings,
      desktopSavedHeading,
    ] = await Promise.all([
      page.getByRole('button', { name: 'Saved to Recipe Tin' }).boundingBox(),
      page.locator('.recipe-public-title-actions').boundingBox(),
      page.locator('.recipe-public-save-status').boundingBox(),
      page.getByRole('button', { name: 'Page settings' }).boundingBox(),
      page.locator('.recipe-page-heading.recipe-detail-heading').boundingBox(),
    ]);
    if (
      !desktopSavedIndicator ||
      !desktopSavedActions ||
      !desktopSavedStatus ||
      !desktopSavedSettings ||
      !desktopSavedHeading
    ) {
      throw new Error('Expected the desktop saved recipe header to have bounds.');
    }
    const desktopStatusRightGap =
      desktopSavedSettings.x - (desktopSavedStatus.x + desktopSavedStatus.width);
    expect(desktopStatusRightGap).toBeGreaterThanOrEqual(5);
    expect(desktopStatusRightGap).toBeLessThanOrEqual(10);
    expect(
      Math.abs(
        desktopSavedStatus.y +
          desktopSavedStatus.height / 2 -
          (desktopSavedSettings.y + desktopSavedSettings.height / 2),
      ),
    ).toBeLessThanOrEqual(1.5);
    expect(desktopSavedIndicator.y).toBeCloseTo(desktopSavedActions.y, 0);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Save to Recipe Tin' })).toBeVisible();
    const desktopHeadingAfterReload = await page
      .locator('.recipe-page-heading.recipe-detail-heading')
      .boundingBox();
    if (!desktopHeadingAfterReload) {
      throw new Error('Expected the desktop public recipe heading to have bounds after reload.');
    }
    expect(desktopHeadingAfterReload.height).toBeCloseTo(desktopSavedHeading.height, 1);
    const desktopPrintButton = page.getByRole('button', { name: 'Print', exact: true });
    const desktopDownloadButton = page.getByRole('button', { name: 'Download', exact: true });
    const desktopSaveButton = page.getByRole('button', { name: 'Save to Recipe Tin' });
    const desktopSettingsButton = page.getByRole('button', { name: 'Page settings' });
    const [desktopPrintBox, desktopDownloadBox, desktopSaveBox, desktopSettingsBox] =
      await Promise.all([
        desktopPrintButton.boundingBox(),
        desktopDownloadButton.boundingBox(),
        desktopSaveButton.boundingBox(),
        desktopSettingsButton.boundingBox(),
      ]);
    if (!desktopPrintBox || !desktopDownloadBox || !desktopSaveBox || !desktopSettingsBox) {
      throw new Error('Expected the desktop public action grid to have bounds.');
    }
    expect(desktopSaveBox.x + desktopSaveBox.width).toBeLessThanOrEqual(desktopDownloadBox.x);
    expect(desktopDownloadBox.x + desktopDownloadBox.width).toBeLessThanOrEqual(desktopPrintBox.x);
    expect(desktopPrintBox.y).toBeCloseTo(desktopDownloadBox.y, 0);
    expect(desktopDownloadBox.y).toBeCloseTo(desktopSaveBox.y, 0);
    expect(desktopSettingsBox.x).toBeCloseTo(desktopPrintBox.x, 0);
    expect(desktopSettingsBox.y).toBeGreaterThan(desktopSaveBox.y);
    await desktopSaveButton.focus();
    await page.keyboard.press('Tab');
    await expect(desktopDownloadButton).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(desktopPrintButton).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(desktopSettingsButton).toBeFocused();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    await page.getByRole('button', { name: 'Save to Recipe Tin' }).click();
    const existingCopyDialog = page.getByRole('dialog', { name: 'Already in your Recipe Tin' });
    await expect(existingCopyDialog).toBeVisible();
    await expect(existingCopyDialog).toContainText('Public copy source');
    await expect(existingCopyDialog.getByRole('link', { name: 'Open saved copy' })).toHaveAttribute(
      'href',
      savedRecipePath ?? '',
    );
    await existingCopyDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(existingCopyDialog).not.toBeVisible();

    const trashCopyResponse = await request.post(`${config.apiUrl}/rest/v1/rpc/trash_recipe`, {
      headers: ownerHeaders(config, destinationUser),
      data: {
        p_recipe_id: savedRecipeId,
        p_expected_version: savedRecipe.version,
      },
    });
    expect(trashCopyResponse.ok(), await trashCopyResponse.text()).toBeTruthy();
    await page.goto(`/r/${publicId}`);
    await page.getByRole('button', { name: 'Save to Recipe Tin' }).click();
    const replacementCopyLink = page.getByRole('link', { name: 'Open your saved copy' });
    await expect(replacementCopyLink).toBeVisible();
    const replacementRecipePath = await replacementCopyLink.getAttribute('href');
    expect(replacementRecipePath).toMatch(/^\/recipes\/[0-9a-f-]+$/i);
    const replacementRecipeId = replacementRecipePath?.split('/').at(-1);
    if (!replacementRecipeId || !replacementRecipePath) {
      throw new Error('Expected the replacement copy to have a recipe ID and path.');
    }
    expect(replacementRecipeId).not.toBe(savedRecipeId);

    const copiesResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=id,trashed_at&account_id=eq.${destinationUser.id}&id=in.(${savedRecipeId},${replacementRecipeId})`,
      { headers: serviceHeaders(config) },
    );
    expect(copiesResponse.ok(), await copiesResponse.text()).toBeTruthy();
    const copies = (await copiesResponse.json()) as Array<{
      id: string;
      trashed_at: string | null;
    }>;
    expect(copies).toHaveLength(2);
    expect(copies.find(({ id }) => id === savedRecipeId)?.trashed_at).not.toBeNull();
    expect(copies.find(({ id }) => id === replacementRecipeId)?.trashed_at).toBeNull();

    const sourceCopiesResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_references?select=recipe_id&account_id=eq.${destinationUser.id}&source_public_id=eq.${publicId}&is_protected_source=eq.true`,
      { headers: serviceHeaders(config) },
    );
    expect(sourceCopiesResponse.ok(), await sourceCopiesResponse.text()).toBeTruthy();
    const sourceCopies = (await sourceCopiesResponse.json()) as Array<{ recipe_id: string }>;
    expect(sourceCopies).toHaveLength(2);
    expect(sourceCopies.map(({ recipe_id }) => recipe_id)).toEqual(
      expect.arrayContaining([savedRecipeId, replacementRecipeId]),
    );

    await page.goto(`/r/${publicId}`);
    await page.getByRole('button', { name: 'Save to Recipe Tin' }).click();
    const replacementCopyDialog = page.getByRole('dialog', {
      name: 'Already in your Recipe Tin',
    });
    await expect(replacementCopyDialog).toContainText('Public copy source');
    await expect(
      replacementCopyDialog.getByRole('link', { name: 'Open saved copy' }),
    ).toHaveAttribute('href', replacementRecipePath);
    await replacementCopyDialog.getByRole('button', { name: 'Cancel' }).click();

    await page.goto(replacementRecipePath);
    const sourceReference = page.getByRole('link', {
      name: `test-${sourceUser.id.slice(0, 8)}'s Public copy source`,
    });
    await expect(sourceReference.locator('..')).toHaveText(
      `test-${sourceUser.id.slice(0, 8)}'s Public copy source (protected source)`,
    );
  } finally {
    if (destinationUser) {
      await deleteTestUser(request, destinationUser);
    }
    await deleteTestUser(request, sourceUser);
  }
});

test('a User cannot save their own public recipe as a duplicate @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const recipe = await createRecipe(request, config, user, 'My public recipe');
    const publicId = await getPublicId(request, config, recipe.id);
    await signIn(page, user);

    for (const width of [1280, 641, 640, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`/r/${publicId}`);

      const saveButton = page.getByRole('button', { name: 'Save to Recipe Tin' });
      const heading = page.locator('.recipe-page-heading.recipe-detail-heading');
      await expect(saveButton).toBeVisible();
      const [saveBoxBefore, headingBoxBefore] = await Promise.all([
        saveButton.boundingBox(),
        heading.boundingBox(),
      ]);
      if (!saveBoxBefore || !headingBoxBefore) {
        throw new Error('Expected the own public recipe header to have bounds.');
      }

      await saveButton.click();
      const ownerMessage = page.locator('.recipe-public-save-error');
      await expect(ownerMessage).toContainText(
        'You already have this recipe. Use "copy" if you wish a duplicate.',
      );
      await expect(ownerMessage).toBeVisible();
      await expect(
        ownerMessage.locator(
          width <= 640 ? '.recipe-public-save-error-compact' : '.recipe-public-save-error-full',
        ),
      ).toBeVisible();
      await expect(saveButton).toBeEnabled();
      const [saveBoxAfter, headingBoxAfter] = await Promise.all([
        saveButton.boundingBox(),
        heading.boundingBox(),
      ]);
      if (!saveBoxAfter || !headingBoxAfter) {
        throw new Error('Expected the owner feedback to preserve header bounds.');
      }
      expect(saveBoxAfter).toEqual(saveBoxBefore);
      expect(headingBoxAfter.height).toBeCloseTo(headingBoxBefore.height, 1);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
        .toBe(true);
    }

    const copiesResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=id&account_id=eq.${user.id}&saved_from_public_id=eq.${publicId}`,
      { headers: serviceHeaders(config) },
    );
    expect(copiesResponse.ok(), await copiesResponse.text()).toBeTruthy();
    expect(await copiesResponse.json()).toEqual([]);
    const sourceReferencesResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_references?select=id&account_id=eq.${user.id}&source_public_id=eq.${publicId}&is_protected_source=eq.true`,
      { headers: serviceHeaders(config) },
    );
    expect(sourceReferencesResponse.ok(), await sourceReferencesResponse.text()).toBeTruthy();
    expect(await sourceReferencesResponse.json()).toEqual([]);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('public save errors appear beside settings without shifting the header @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  let publicId: string | null = null;

  try {
    const recipe = await createRecipe(
      request,
      config,
      user,
      'A long recipe title that remains independent from the public action controls',
    );
    publicId = await getPublicId(request, config, recipe.id);
    await signIn(page, user);
    await page.route(`**/api/public-recipes/${publicId}/copy`, (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Unable to save this recipe. Please try again.' }),
      }),
    );
    await page.goto(`/r/${publicId}`);
    const saveError = page.locator('.recipe-public-save-error[role="alert"]');

    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.reload();
      const saveButton = page.getByRole('button', { name: 'Save to Recipe Tin' });
      await expect(saveButton).toBeVisible();
      const heading = page.locator('.recipe-page-heading.recipe-detail-heading');
      const titleHeading = page.getByRole('heading', { level: 1 });
      const titleBlock = page.locator('.recipe-detail-title');
      const errorText = 'Unable to save this recipe. Please try again.';
      const [headingBefore, titleBefore] = await Promise.all([
        heading.boundingBox(),
        titleHeading.boundingBox(),
      ]);
      if (!headingBefore || !titleBefore) {
        throw new Error('Expected the public recipe heading to have bounds before saving.');
      }

      await saveButton.click();
      await expect(saveError.locator('.recipe-public-save-error-full')).toHaveText(errorText);
      if (viewport.width <= 640) {
        await expect(saveError.locator('.recipe-public-save-error-compact')).toHaveText(
          'Not saved',
        );
      }
      await expect(page.locator('.recipe-public-title-actions [role="alert"]')).toHaveCount(0);
      const [title, controls, error, settings, headingAfter, titleAfter] = await Promise.all([
        titleBlock.boundingBox(),
        page.locator('.recipe-public-title-actions').boundingBox(),
        saveError.boundingBox(),
        page.getByRole('button', { name: 'Page settings' }).boundingBox(),
        heading.boundingBox(),
        titleHeading.boundingBox(),
      ]);
      if (!title || !controls || !error || !settings || !headingAfter || !titleAfter) {
        throw new Error('Expected the public header and save error to have bounds.');
      }
      const controlWidth = await page
        .locator('.recipe-public-title-actions')
        .evaluate((element) => {
          const bounds = Array.from(element.children, (child) =>
            child.getBoundingClientRect(),
          ).filter((rect) => rect.width > 0);
          if (bounds.length === 0) return 0;
          const left = Math.min(...bounds.map((rect) => rect.left));
          const right = Math.max(...bounds.map((rect) => rect.right));
          return right - left;
        });
      expect(title.width).toBeGreaterThan(controlWidth);
      expect(controls.x).toBeGreaterThan(title.x);
      expect(controls.y).toBeCloseTo(title.y, 0);
      const errorRightGap = settings.x - (error.x + error.width);
      expect(errorRightGap).toBeGreaterThanOrEqual(5);
      expect(errorRightGap).toBeLessThanOrEqual(10);
      expect(
        Math.abs(error.y + error.height / 2 - (settings.y + settings.height / 2)),
      ).toBeLessThanOrEqual(1.5);
      expect(headingAfter.height).toBeCloseTo(headingBefore.height, 1);
      expect(titleAfter.x).toBeCloseTo(titleBefore.x, 1);
      expect(titleAfter.y).toBeCloseTo(titleBefore.y, 1);
      expect(titleAfter.width).toBeCloseTo(titleBefore.width, 1);
      expect(titleAfter.height).toBeCloseTo(titleBefore.height, 1);
      const titleTextRects = await titleBlock.evaluate((element) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        const textRects: Array<{ x: number; y: number; width: number; height: number }> = [];
        while (walker.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(walker.currentNode);
          textRects.push(
            ...Array.from(range.getClientRects(), ({ x, y, width, height }) => ({
              x,
              y,
              width,
              height,
            })),
          );
        }
        return textRects;
      });
      const overlapsTitle = titleTextRects.some(
        (titleText) =>
          error.x < titleText.x + titleText.width &&
          error.x + error.width > titleText.x &&
          error.y < titleText.y + titleText.height &&
          error.y + error.height > titleText.y,
      );
      expect(
        overlapsTitle,
        `Save feedback overlaps the title at ${viewport.width}px: ${JSON.stringify({
          title,
          error,
          settings,
          titleTextRects,
        })}`,
      ).toBe(false);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
        .toBe(true);
    }
  } finally {
    await deleteTestUser(request, user);
    if (publicId) {
      await request.delete(
        `${config.apiUrl}/rest/v1/purged_recipe_public_ids?public_id=eq.${publicId}`,
        { headers: serviceHeaders(config) },
      );
    }
  }
});

test('copying a private recipe requires confirmation and a valid first username @e2e', async ({
  context,
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const recipe = await createPrivateRecipe(request, config, user, 'First public recipe');
    const publicId = await getPublicId(request, config, recipe.id);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await signIn(page, user);
    await page.goto(`/recipes/${recipe.id}`);

    await page.getByRole('button', { name: 'Copy share link' }).click();
    const publishDialog = page.getByRole('dialog', { name: 'Publish this recipe?' });
    await expect(publishDialog).toBeVisible();
    const [dialogBounds, viewport] = await Promise.all([
      publishDialog.boundingBox(),
      page.evaluate(() => ({
        width: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
      })),
    ]);
    if (!dialogBounds) throw new Error('Expected the publishing dialog to have visible bounds.');
    expect(dialogBounds.x).toBeGreaterThanOrEqual(0);
    expect(dialogBounds.x + dialogBounds.width).toBeLessThanOrEqual(viewport.width);
    expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.width);
    await expect(
      publishDialog.getByRole('heading', { name: 'Publish this recipe?' }),
    ).toBeFocused();
    await expect(publishDialog).toContainText('Publishing First public recipe');
    await expect(publishDialog).toContainText('read and save a private copy');
    await expect(publishDialog.getByLabel('Public username')).toBeVisible();
    const dialogAccessibility = await new AxeBuilder({ page }).analyze();
    expect(dialogAccessibility.violations).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(publishDialog).toBeHidden();
    await expect(page.getByRole('button', { name: 'Copy share link' })).toBeFocused();

    await page.getByRole('button', { name: 'Copy share link' }).click();
    const canceledDialog = page.getByRole('dialog', { name: 'Publish this recipe?' });
    await canceledDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(canceledDialog).toBeHidden();
    const privateState = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=is_private&id=eq.${recipe.id}`,
      { headers: ownerHeaders(config, user) },
    );
    expect(await privateState.json()).toEqual([{ is_private: true }]);

    await page.getByRole('button', { name: 'Copy share link' }).click();
    const retryDialog = page.getByRole('dialog', { name: 'Publish this recipe?' });
    const usernameInput = retryDialog.getByLabel('Public username');
    await usernameInput.fill('-bad');
    await retryDialog.getByRole('button', { name: 'Publish & copy link' }).click();
    await expect(retryDialog.getByRole('alert')).toContainText(
      'Use 3–30 letters, numbers, or hyphens',
    );
    await expect(usernameInput).toHaveValue('-bad');
    await expect(usernameInput).toHaveAttribute('aria-invalid', 'true');

    await usernameInput.fill('first-publisher');
    await retryDialog.getByRole('button', { name: 'Publish & copy link' }).click();
    await expect(retryDialog).toBeHidden();
    await expect(page.getByRole('status')).toContainText('Link copied!');
    const [savedAccount] = (await (
      await request.get(
        `${config.apiUrl}/rest/v1/accounts?select=public_username&id=eq.${user.id}`,
        { headers: ownerHeaders(config, user) },
      )
    ).json()) as Array<{ public_username: string }>;
    expect(savedAccount?.public_username).toBe('first-publisher');
    expect((await request.get(`/r/${publicId}`)).status()).toBe(200);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('first-time direct publishing collects a username, then reuses and edits it @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  let otherUser: TestUser | null = null;

  try {
    const firstRecipe = await createPrivateRecipe(
      request,
      config,
      user,
      'Directly published recipe',
    );
    const secondRecipe = await createPrivateRecipe(request, config, user, 'Reused public username');
    const firstPublicId = await getPublicId(request, config, firstRecipe.id);
    await signIn(page, user);
    await page.goto(`/recipes/${firstRecipe.id}`);

    await page.getByRole('switch', { name: 'Make linkable' }).click();
    const usernameDialog = page.getByRole('dialog', { name: 'Choose a public username' });
    await expect(usernameDialog).toBeVisible();
    await expect(usernameDialog).not.toContainText('Anyone with this link can read');
    await usernameDialog.getByLabel('Public username').fill('toggle-publisher');
    await usernameDialog.getByRole('button', { name: 'Save username & publish' }).click();
    await expect(usernameDialog).toBeHidden();
    await expect(page.getByRole('switch', { name: 'Make private' })).toBeVisible();
    await page.getByRole('button', { name: 'Copy share link' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.goto(`/recipes/${secondRecipe.id}`);
    await page.getByRole('switch', { name: 'Make linkable' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('switch', { name: 'Make private' })).toBeVisible();

    otherUser = await createTestUser(request);
    await createRecipe(request, config, otherUser, 'Username collision');
    await page.goto('/account/username');
    const usernameInput = page.getByRole('textbox', { name: 'Username' });
    await expect(usernameInput).toHaveValue('toggle-publisher');
    await usernameInput.fill(`test-${otherUser.id.slice(0, 8)}`);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.public-username-error')).toContainText('already in use');
    await expect(usernameInput).toHaveValue(`test-${otherUser.id.slice(0, 8)}`);
    await expect(usernameInput).toHaveAttribute('aria-invalid', 'true');

    await usernameInput.fill('Updated-Publisher');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Username saved.', { exact: true })).toBeVisible();
    await expect(usernameInput).toHaveValue('updated-publisher');
    await page.goto(`/r/${firstPublicId}`);
    await expect(page.getByText('By unknown author', { exact: true })).toBeVisible();
    await expect(
      page.getByText("In updated-publisher's recipes", { exact: true }).locator('..'),
    ).not.toHaveRole('link');
  } finally {
    await deleteTestUser(request, user);
    if (otherUser) await deleteTestUser(request, otherUser);
  }
});

test('clipboard failure reports that publication succeeded @e2e', async ({ page, request }) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const recipe = await createPrivateRecipe(request, config, user, 'Clipboard failure recipe');
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async () => {
            throw new DOMException('Clipboard access denied.', 'NotAllowedError');
          },
        },
      });
    });
    await signIn(page, user);
    await page.goto(`/recipes/${recipe.id}`);
    await page.getByRole('button', { name: 'Copy share link' }).click();
    const dialog = page.getByRole('dialog', { name: 'Publish this recipe?' });
    await dialog.getByLabel('Public username').fill('clipboard-publisher');
    await dialog.getByRole('button', { name: 'Publish & copy link' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByRole('status')).toContainText(
      'Published, but the share link could not be copied.',
    );
    const [publishedRecipe] = (await (
      await request.get(`${config.apiUrl}/rest/v1/recipes?select=is_private&id=eq.${recipe.id}`, {
        headers: ownerHeaders(config, user),
      })
    ).json()) as Array<{ is_private: boolean }>;
    expect(publishedRecipe?.is_private).toBe(false);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('every bulk and publication purge preserves public-link lifecycle status @e2e', async ({
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const publicIds: string[] = [];

  try {
    const bulkRecipe = await createRecipe(request, config, user, 'Bulk-purged recipe');
    const bulkPublicId = await getPublicId(request, config, bulkRecipe.id);
    publicIds.push(bulkPublicId);
    const trashBulkRecipe = await request.post(`${config.apiUrl}/rest/v1/rpc/trash_recipe`, {
      headers: ownerHeaders(config, user),
      data: { p_recipe_id: bulkRecipe.id, p_expected_version: bulkRecipe.version },
    });
    expect(trashBulkRecipe.ok(), await trashBulkRecipe.text()).toBeTruthy();
    const purgeAll = await request.post(`${config.apiUrl}/rest/v1/rpc/purge_all_trashed`, {
      headers: ownerHeaders(config, user),
      data: {},
    });
    expect(purgeAll.ok(), await purgeAll.text()).toBeTruthy();
    expect((await request.get(`/r/${bulkPublicId}`)).status()).toBe(410);

    const expiredRecipe = await createRecipe(request, config, user, 'Expired recipe purge');
    const expiredRecipePublicId = await getPublicId(request, config, expiredRecipe.id);
    publicIds.push(expiredRecipePublicId);
    const trashExpiredRecipe = await request.post(`${config.apiUrl}/rest/v1/rpc/trash_recipe`, {
      headers: ownerHeaders(config, user),
      data: { p_recipe_id: expiredRecipe.id, p_expected_version: expiredRecipe.version },
    });
    expect(trashExpiredRecipe.ok(), await trashExpiredRecipe.text()).toBeTruthy();
    const purgeExpiredRecipe = await request.post(
      `${config.apiUrl}/rest/v1/rpc/purge_expired_recipes`,
      {
        headers: serviceHeaders(config),
        data: { p_cutoff: '2100-01-01T00:00:00.000Z' },
      },
    );
    expect(purgeExpiredRecipe.ok(), await purgeExpiredRecipe.text()).toBeTruthy();
    expect((await request.get(`/r/${expiredRecipePublicId}`)).status()).toBe(410);

    const expiredPublicationId = await createPublication(
      request,
      config,
      user,
      'Expired publication purge',
    );
    const expiredPublicationRecipe = await createRecipe(
      request,
      config,
      user,
      'Expired publication recipe',
      expiredPublicationId,
    );
    const expiredPublicationPublicId = await getPublicId(
      request,
      config,
      expiredPublicationRecipe.id,
    );
    publicIds.push(expiredPublicationPublicId);
    const trashExpiredPublication = await request.post(
      `${config.apiUrl}/rest/v1/rpc/trash_publication`,
      {
        headers: ownerHeaders(config, user),
        data: {
          p_publication_id: expiredPublicationId,
          p_expected_version: 1,
          p_recipe_disposition: 'delete',
          p_destination_publication_id: null,
        },
      },
    );
    expect(trashExpiredPublication.ok(), await trashExpiredPublication.text()).toBeTruthy();
    const purgeExpiredPublication = await request.post(
      `${config.apiUrl}/rest/v1/rpc/purge_expired_publications`,
      {
        headers: serviceHeaders(config),
        data: { p_cutoff: '2100-01-01T00:00:00.000Z' },
      },
    );
    expect(purgeExpiredPublication.ok(), await purgeExpiredPublication.text()).toBeTruthy();
    expect((await request.get(`/r/${expiredPublicationPublicId}`)).status()).toBe(410);

    for (const disposition of ['all', 'deleted_with_publication', 'keep'] as const) {
      const publicationId = await createPublication(
        request,
        config,
        user,
        `Public-link purge ${disposition}`,
      );
      const recipe = await createRecipe(
        request,
        config,
        user,
        `Public-link purge recipe ${disposition}`,
        publicationId,
      );
      const publicId = await getPublicId(request, config, recipe.id);
      publicIds.push(publicId);

      const trashPublication = await request.post(
        `${config.apiUrl}/rest/v1/rpc/trash_publication`,
        {
          headers: ownerHeaders(config, user),
          data: {
            p_publication_id: publicationId,
            p_expected_version: 1,
            p_recipe_disposition: 'delete',
            p_destination_publication_id: null,
          },
        },
      );
      expect(trashPublication.ok(), await trashPublication.text()).toBeTruthy();

      const purgePublication = await request.post(
        `${config.apiUrl}/rest/v1/rpc/purge_trashed_item`,
        {
          headers: ownerHeaders(config, user),
          data: {
            p_item_type: 'publication',
            p_item_id: publicationId,
            p_expected_version: 2,
            p_recipe_disposition: disposition,
          },
        },
      );
      expect(purgePublication.ok(), await purgePublication.text()).toBeTruthy();
      expect((await request.get(`/r/${publicId}`)).status()).toBe(
        disposition === 'keep' ? 404 : 410,
      );
    }
  } finally {
    await deleteTestUser(request, user);
    for (const publicId of publicIds) {
      await request.delete(
        `${config.apiUrl}/rest/v1/purged_recipe_public_ids?public_id=eq.${publicId}`,
        { headers: serviceHeaders(config) },
      );
    }
  }
});

test('an owner can switch a recipe between linkable and private @e2e', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  let publicId: string | null = null;

  try {
    const recipe = await createRecipe(request, config, user);
    publicId = await getPublicId(request, config, recipe.id);

    await signIn(page, user);
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await page.goto(`/recipes/${recipe.id}`);

    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Copy share link' }).click();
    const copyStatus = page.getByRole('status');
    await expect(copyStatus).toHaveText('Link copied!');
    await expect(copyStatus).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      `${new URL(page.url()).origin}/r/${publicId}`,
    );

    const makePrivateToggle = page.getByRole('switch', { name: 'Make private' });
    await expect(makePrivateToggle).toHaveAttribute('aria-checked', 'true');
    const [shareBox, toggleBox, printBox, settingsBox, exportBox, editBox] = await Promise.all([
      page.getByRole('button', { name: 'Copy share link' }).boundingBox(),
      makePrivateToggle.boundingBox(),
      page.getByRole('button', { name: 'Print & Download' }).boundingBox(),
      page.getByRole('button', { name: 'Page settings' }).boundingBox(),
      page.getByRole('button', { name: 'Export recipe' }).boundingBox(),
      page.getByRole('link', { name: 'Edit' }).boundingBox(),
    ]);
    if (!shareBox || !toggleBox || !printBox || !settingsBox || !exportBox || !editBox) {
      throw new Error('Recipe visibility toolbar actions are not visible.');
    }
    const copyStatusBox = await copyStatus.boundingBox();
    expect(copyStatusBox).not.toBeNull();
    expect(copyStatusBox?.x).toBeCloseTo(shareBox.x, 1);
    expect(copyStatusBox?.y).toBeGreaterThan(shareBox.y + shareBox.height);
    await page.locator('main h1').click();
    await expect(copyStatus).toBeHidden();
    if (testInfo.project.name === 'chromium') {
      for (const actionBox of [toggleBox, printBox, settingsBox, exportBox, editBox]) {
        expect(actionBox.y).toBeCloseTo(shareBox.y, 1);
      }
      expect(shareBox.x).toBeLessThan(toggleBox.x);
      expect(toggleBox.x).toBeLessThan(settingsBox.x);
      expect(settingsBox.x).toBeLessThan(printBox.x);
      expect(printBox.x).toBeLessThan(exportBox.x);
      expect(exportBox.x).toBeLessThan(editBox.x);
    } else {
      for (const actionBox of [toggleBox, printBox, settingsBox, exportBox, editBox]) {
        expect(actionBox.y).toBeCloseTo(shareBox.y, 1);
      }
      expect(shareBox.x).toBeLessThan(toggleBox.x);
      expect(toggleBox.x).toBeLessThan(printBox.x);
      expect(printBox.x).toBeLessThan(exportBox.x);
      expect(exportBox.x).toBeLessThan(settingsBox.x);
      expect(exportBox.x).toBeLessThan(editBox.x);
      const viewportWidth = page.viewportSize()?.width;
      if (!viewportWidth) {
        throw new Error('The mobile viewport width is unavailable.');
      }
      for (const actionBox of [shareBox, toggleBox, printBox, settingsBox, exportBox, editBox]) {
        expect(actionBox.x).toBeGreaterThanOrEqual(12);
        expect(actionBox.x + actionBox.width).toBeLessThanOrEqual(viewportWidth - 12);
      }
    }
    if (testInfo.project.name === 'chromium') {
      await expect(makePrivateToggle.locator('.recipe-privacy-toggle-state-full')).toHaveText(
        'Linkable',
      );
    } else {
      await expect(makePrivateToggle.locator('.recipe-privacy-toggle-state-compact')).toBeVisible();
      expect(
        await makePrivateToggle
          .locator('.recipe-privacy-toggle-state-compact')
          .evaluate((element) => element.textContent),
      ).toBe('CanLink');
    }
    await expect(makePrivateToggle.locator('.recipe-privacy-toggle-track')).toHaveCSS(
      'background-color',
      'rgb(67, 143, 75)',
    );
    await makePrivateToggle.click();
    const makeLinkableToggle = page.getByRole('switch', { name: 'Make linkable' });
    await expect(makeLinkableToggle).toHaveAttribute('aria-checked', 'false');
    if (testInfo.project.name === 'chromium') {
      await expect(makeLinkableToggle.locator('.recipe-privacy-toggle-state-full')).toHaveText(
        'Private',
      );
    } else {
      const privateLabel = makeLinkableToggle.locator('.recipe-privacy-toggle-state-compact');
      await expect(privateLabel).toBeVisible();
      expect(await privateLabel.evaluate((element) => element.textContent)).toBe('Private');
    }
    expect((await request.get(`/r/${publicId}`)).status()).toBe(404);

    await makeLinkableToggle.click();
    await expect(page.getByRole('switch', { name: 'Make private' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    if (testInfo.project.name === 'chromium') {
      await expect(page.locator('.recipe-privacy-toggle-state-full')).toHaveText('Linkable');
    } else {
      await expect(page.locator('.recipe-privacy-toggle-state-compact')).toBeVisible();
    }
    expect((await request.get(`/r/${publicId}`)).status()).toBe(200);
  } finally {
    await deleteTestUser(request, user);
    if (publicId) {
      await request.delete(
        `${config.apiUrl}/rest/v1/purged_recipe_public_ids?public_id=eq.${publicId}`,
        { headers: serviceHeaders(config) },
      );
    }
  }
});

test('private and shared Ingredient-first readers match text and Cook-mode spacing @e2e', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const zucchiniRowId = randomUUID();
  let publicId: string | null = null;

  try {
    const recipe = await createRecipe(
      request,
      config,
      user,
      'Reader parity visual target',
      undefined,
      true,
      [
        {
          recipe_ingredient_id: zucchiniRowId,
          ingredient_id: null,
          ingredient_name: 'Zucchini',
          is_main: false,
          detail: 'fresh',
          alternate_note: 'or summer squash',
          preparation: '',
          measurements: [],
        },
        {
          recipe_ingredient_id: randomUUID(),
          ingredient_id: null,
          ingredient_name: 'Long ingredient name for narrow viewport wrapping',
          is_main: false,
          detail: '',
          preparation: '',
          measurements: [],
        },
      ],
    );
    publicId = await getPublicId(request, config, recipe.id);

    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: {
          request: async () => {
            throw new Error('Wake Lock unavailable in this test.');
          },
        },
      });
    });
    await signIn(page, user);

    const routes = [
      { name: 'private', path: `/recipes/${recipe.id}` },
      { name: 'shared', path: `/r/${publicId}` },
    ];
    for (const width of [1280, 390, 320]) {
      let privateIngredientCellSpacing: {
        paddingTop: string;
        paddingRight: string;
        paddingBottom: string;
        paddingLeft: string;
      } | null = null;
      let privateFirstAmountCellLineHeight: string | null = null;
      let privateFirstStripeRowHeight: number | null = null;
      let privateZucchiniRowHeight: number | null = null;
      let privateZucchiniRowHeightAfterCook: number | null = null;
      for (const route of routes) {
        await page.setViewportSize({ width, height: width <= 390 ? 844 : 900 });
        await page.goto(route.path);
        await expect(
          page.getByRole('heading', { name: /Reader parity visual target/ }),
        ).toBeVisible();

        if (route.name === 'private' && width === 1280) {
          await page
            .getByRole('button', { name: /Ingredient view:.*Activate for Ingredient-first/ })
            .click();
        }
        const table = page.locator('.recipe-ingredient-first-table');
        await expect(table).toBeVisible();
        const firstStripeRow = table.locator('tbody tr[data-ingredient-stripe="odd"]').first();
        const firstStripeRowHeight = (await firstStripeRow.boundingBox())?.height ?? null;
        const unitTriggerHeight = await firstStripeRow
          .locator('.recipe-reader-unit-trigger:visible')
          .first()
          .evaluate((trigger) => trigger.getBoundingClientRect().height);
        if (width <= 760) {
          expect(unitTriggerHeight).toBeGreaterThanOrEqual(48);
        } else {
          expect(unitTriggerHeight).toBeLessThan(48);
        }
        if (route.name === 'private') {
          privateFirstStripeRowHeight = firstStripeRowHeight;
        } else {
          expect(firstStripeRowHeight).toBe(privateFirstStripeRowHeight);
        }
        const zucchiniRow = table.locator('tbody tr').filter({ hasText: 'Zucchini' }).first();
        await expect(zucchiniRow.locator('.recipe-reader-alternative-note')).toHaveText(
          'or summer squash',
        );
        const rowHeightBeforeCook = (await zucchiniRow.boundingBox())?.height ?? null;
        if (route.name === 'private') {
          privateZucchiniRowHeight = rowHeightBeforeCook;
        } else {
          expect(rowHeightBeforeCook).toBe(privateZucchiniRowHeight);
        }
        await page.getByRole('switch', { name: 'Cook mode' }).click();
        await expect(page.getByRole('status')).toContainText('wake lock could not be acquired');
        await page.getByRole('button', { name: 'Dismiss screen lock warning' }).click();
        const checkbox = page.getByRole('checkbox', { name: 'Mark Zucchini complete' });
        await expect(checkbox).toBeVisible();
        await expect(table.locator('.recipe-reader-specifics')).toContainText('fresh');
        const verticalAlignments = await zucchiniRow
          .locator('th, td')
          .evaluateAll((cells) => cells.map((cell) => getComputedStyle(cell).verticalAlign));
        expect(verticalAlignments.length).toBeGreaterThan(0);
        expect(verticalAlignments.every((alignment) => alignment === 'middle')).toBe(true);

        const ingredientCell = zucchiniRow.locator('.recipe-ingredient-column-ingredient');
        const ingredientCellSpacing = await ingredientCell.evaluate((cell) => {
          const style = getComputedStyle(cell);
          return {
            paddingTop: style.paddingTop,
            paddingRight: style.paddingRight,
            paddingBottom: style.paddingBottom,
            paddingLeft: style.paddingLeft,
          };
        });
        expect(ingredientCellSpacing.paddingTop, `${route.name} at ${width}px`).toBe('4px');
        expect(ingredientCellSpacing.paddingBottom).toBe('4px');
        expect(ingredientCellSpacing.paddingLeft).toBe('0px');
        const firstAmountCellLineHeight = await firstStripeRow
          .locator('td:not(.recipe-cook-checkbox-cell):not(:last-child)')
          .first()
          .evaluate((cell) => getComputedStyle(cell).lineHeight);
        if (route.name === 'private') {
          privateIngredientCellSpacing = ingredientCellSpacing;
          privateFirstAmountCellLineHeight = firstAmountCellLineHeight;
        } else {
          expect(ingredientCellSpacing).toEqual(privateIngredientCellSpacing);
          expect(firstAmountCellLineHeight).toBe(privateFirstAmountCellLineHeight);
        }

        const stripeBorders = await table.evaluate((element) => {
          const oddCell = element.querySelector<HTMLElement>(
            'tbody tr[data-ingredient-stripe="odd"] > th.recipe-ingredient-column-ingredient',
          );
          const evenCell = element.querySelector<HTMLElement>(
            'tbody tr[data-ingredient-stripe="even"] > th.recipe-ingredient-column-ingredient',
          );
          if (!oddCell || !evenCell) {
            throw new Error('Expected odd and even Ingredient-first stripe rows.');
          }
          const oddStyle = getComputedStyle(oddCell);
          const evenStyle = getComputedStyle(evenCell);
          return {
            oddTop: [oddStyle.borderTopWidth, oddStyle.borderTopStyle],
            oddBottom: [oddStyle.borderBottomWidth, oddStyle.borderBottomStyle],
            evenTop: [evenStyle.borderTopWidth, evenStyle.borderTopStyle],
            evenBottom: [evenStyle.borderBottomWidth, evenStyle.borderBottomStyle],
          };
        });
        expect(stripeBorders).toEqual({
          oddTop: ['1px', 'solid'],
          oddBottom: ['1px', 'solid'],
          evenTop: ['0px', 'none'],
          evenBottom: ['0px', 'none'],
        });

        const geometry = await table.evaluate((element) => {
          const row = Array.from(element.querySelectorAll('tbody tr')).find((candidate) =>
            candidate
              .querySelector('.recipe-reader-table-name')
              ?.textContent?.trim()
              .toLowerCase()
              .includes('zucchini'),
          );
          const name = row?.querySelector<HTMLElement>('.recipe-reader-table-name');
          const specifics = row?.querySelector<HTMLElement>('.recipe-reader-specifics');
          const cell = row?.querySelector<HTMLElement>('.recipe-cook-checkbox-cell');
          const target = row?.querySelector<HTMLElement>('.recipe-cook-checkbox');
          const input = row?.querySelector<HTMLInputElement>(
            '.recipe-cook-checkbox input[type="checkbox"]',
          );
          if (!name || !specifics || !cell || !target || !input) {
            throw new Error('Expected the Zucchini row to expose Cook-mode layout elements.');
          }
          const checkboxBounds = input.getBoundingClientRect();
          const nameBounds = name.getBoundingClientRect();
          const targetBounds = target.getBoundingClientRect();
          const cellBounds = cell.getBoundingClientRect();
          const tableBounds = element.getBoundingClientRect();
          return {
            nameFontSize: getComputedStyle(name).fontSize,
            specificsFontSize: getComputedStyle(specifics).fontSize,
            leftGap: checkboxBounds.left - tableBounds.left,
            rightGap: nameBounds.left - checkboxBounds.right,
            checkboxWidth: checkboxBounds.width,
            targetHeight: targetBounds.height,
            targetWidth: targetBounds.width,
            cellWidth: cellBounds.width,
            hasNoHorizontalOverflow: document.documentElement.scrollWidth <= window.innerWidth,
          };
        });

        expect(Math.abs(geometry.leftGap - 3)).toBeLessThanOrEqual(1);
        expect(Math.abs(geometry.rightGap - 6), JSON.stringify(geometry)).toBeLessThanOrEqual(1);
        if (width <= 760) {
          expect(geometry.targetHeight).toBeGreaterThanOrEqual(48);
          const rowHeightAfterCook = (await zucchiniRow.boundingBox())?.height ?? null;
          expect(rowHeightAfterCook).not.toBeNull();
          if (rowHeightAfterCook !== null) {
            expect(rowHeightAfterCook).toBeGreaterThanOrEqual(48);
          }
          if (route.name === 'private') {
            privateZucchiniRowHeightAfterCook = rowHeightAfterCook;
          } else {
            expect(rowHeightAfterCook).toBe(privateZucchiniRowHeightAfterCook);
          }
        } else {
          expect(geometry.targetHeight).toBeLessThan(48);
          const rowHeightAfterCook = (await zucchiniRow.boundingBox())?.height ?? null;
          expect(rowHeightBeforeCook).not.toBeNull();
          expect(rowHeightAfterCook).not.toBeNull();
          if (rowHeightBeforeCook !== null && rowHeightAfterCook !== null) {
            expect(Math.abs(rowHeightAfterCook - rowHeightBeforeCook)).toBeLessThanOrEqual(1);
          }
        }
        expect(Math.abs(geometry.targetWidth - geometry.checkboxWidth - 9)).toBeLessThanOrEqual(1);
        expect(Math.abs(geometry.cellWidth - geometry.targetWidth)).toBeLessThanOrEqual(1);
        if (width === 1280) {
          expect(geometry.nameFontSize).toBe('19.8px');
          expect(Number.parseFloat(geometry.specificsFontSize)).toBeCloseTo(14.4, 2);
        }
        if (width <= 390) {
          expect(geometry.hasNoHorizontalOverflow).toBe(true);
          const [tableBounds, ingredientsBounds] = await Promise.all([
            table.boundingBox(),
            page.getByRole('region', { name: 'Ingredients', exact: true }).boundingBox(),
          ]);
          expect(tableBounds).not.toBeNull();
          expect(ingredientsBounds).not.toBeNull();
          if (tableBounds && ingredientsBounds) {
            expect(Math.abs(tableBounds.x - ingredientsBounds.x)).toBeLessThanOrEqual(1);
          }
          const longIngredientName = table.getByText(
            'long ingredient name for narrow viewport wrapping',
            { exact: true },
          );
          const nameGeometry = await longIngredientName.evaluate((element) => ({
            height: element.getBoundingClientRect().height,
            fontSize: Number.parseFloat(getComputedStyle(element).fontSize),
          }));
          expect(nameGeometry.height).toBeGreaterThan(nameGeometry.fontSize);
        }

        await table
          .locator('tbody tr')
          .filter({ hasText: 'Zucchini' })
          .first()
          .screenshot({
            path: testInfo.outputPath(`${route.name}-${width}.png`),
          });
        await checkbox.check();
        await expect(checkbox).toBeChecked();
      }
    }
  } finally {
    await deleteTestUser(request, user);
    if (publicId) {
      await request.delete(
        `${config.apiUrl}/rest/v1/purged_recipe_public_ids?public_id=eq.${publicId}`,
        { headers: serviceHeaders(config) },
      );
    }
  }
});

test('public Equipment labels lowercase without changing picklist values @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const equipmentName = 'Medium skillet';

  try {
    const picklistQuery = new URLSearchParams({
      select: 'id,value',
      account_id: `eq.${user.id}`,
      category: 'eq.equipment',
      value: `eq.${equipmentName}`,
    });
    const picklistResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_values?${picklistQuery}`,
      { headers: ownerHeaders(config, user) },
    );
    expect(picklistResponse.ok(), await picklistResponse.text()).toBeTruthy();
    const [equipment] = (await picklistResponse.json()) as Array<{ id: string; value: string }>;
    if (!equipment) throw new Error('Expected the seeded Equipment picklist value.');
    expect(equipment.value).toBe(equipmentName);

    const recipe = await createRecipe(
      request,
      config,
      user,
      {
        name: 'Public equipment casing',
        prepAheadMarkdown: 'Thaw overnight.\n\n- Drain any liquid.\n- Pat dry.',
      },
      undefined,
      false,
      [],
      '',
      '',
      undefined,
      true,
      [equipment.id],
    );
    const publicId = await getPublicId(request, config, recipe.id);
    await page.addInitScript(() => {
      window.print = () => {
        const metadata = document.querySelector<HTMLElement>('.recipe-output-metadata');
        const equipmentLabel = Array.from(metadata?.querySelectorAll('dt') ?? []).find(
          (label) => label.textContent?.trim() === 'Equipment',
        );
        const equipmentValue =
          equipmentLabel?.parentElement?.querySelector('dd')?.textContent?.trim() ?? '';
        window.top?.document.documentElement.setAttribute('data-print-equipment', equipmentValue);
        const prepAhead = document.querySelector<HTMLElement>('.recipe-prep-ahead-callout');
        window.top?.document.documentElement.setAttribute(
          'data-print-prep-ahead',
          prepAhead?.textContent?.trim() ?? '',
        );
        window.top?.document.documentElement.setAttribute(
          'data-print-prep-ahead-count',
          String(document.querySelectorAll('.recipe-prep-ahead-callout').length),
        );
        window.top?.document.documentElement.setAttribute('data-print-requested', 'true');
      };
    });
    await page.goto(`/r/${publicId}`);
    const prepAheadCallout = page.locator('.recipe-prep-ahead-callout');
    await expect(prepAheadCallout).toContainText('Thaw overnight.');
    await expect(prepAheadCallout.locator('ul > li')).toHaveText(['Drain any liquid.', 'Pat dry.']);
    const prepAheadAccessibility = await new AxeBuilder({ page })
      .include('.recipe-prep-ahead-callout')
      .analyze();
    expect(prepAheadAccessibility.violations).toEqual([]);
    const equipmentSection = page.getByRole('region', { name: 'Equipment', exact: true });
    await expect(equipmentSection.getByRole('listitem')).toHaveText('medium skillet');
    await requestPublicPrint(page);
    await expect(page.locator('html')).toHaveAttribute('data-print-equipment', 'medium skillet');
    await expect(page.locator('html')).toHaveAttribute('data-print-prep-ahead-count', '1');
    await expect(page.locator('html')).toHaveAttribute(
      'data-print-prep-ahead',
      /Thaw overnight.*Drain any liquid.*Pat dry/u,
    );

    const htmlDownloadPromise = page.waitForEvent('download');
    await publicOutputTrigger(page).click();
    await page.getByRole('menuitem', { name: 'Download HTML' }).click();
    const htmlDownload = await htmlDownloadPromise;
    const htmlPath = await htmlDownload.path();
    if (!htmlPath) throw new Error('Expected the public HTML download to have a file path.');
    const standalone = await page.context().newPage();
    try {
      await standalone.setContent(await readFile(htmlPath, 'utf8'));
      const equipmentValue = standalone
        .locator('.recipe-output-metadata dt')
        .filter({ hasText: 'Equipment' })
        .locator('..')
        .locator('dd');
      await expect(equipmentValue).toHaveText('medium skillet');
      await expect(standalone.locator('.recipe-prep-ahead-callout')).toContainText(
        'Thaw overnight.',
      );
      await expect(standalone.locator('.recipe-prep-ahead-callout ul > li')).toHaveText([
        'Drain any liquid.',
        'Pat dry.',
      ]);
      await expect(standalone.locator('.recipe-output-metadata')).not.toContainText(
        'Medium skillet',
      );
    } finally {
      await standalone.close();
    }

    const storedPicklistResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_values?${picklistQuery}`,
      { headers: ownerHeaders(config, user) },
    );
    expect(storedPicklistResponse.ok(), await storedPicklistResponse.text()).toBeTruthy();
    const [storedEquipment] = (await storedPicklistResponse.json()) as Array<{
      id: string;
      value: string;
    }>;
    expect(storedEquipment).toEqual(equipment);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('public recipe output actions create standalone files and keep settings transient @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    await page.addInitScript(() => {
      window.print = () => {
        const topDocument = window.top?.document;
        const photo = document.querySelector('.recipe-instruction-photo');
        const unit = document.querySelector('.recipe-reader-unit-trigger');
        topDocument?.documentElement.setAttribute(
          'data-print-page-count',
          String(document.querySelectorAll('.recipe-output-page').length),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-reader-layout',
          String(Boolean(document.querySelector('.recipe-reading-layout'))),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-photo-float',
          photo ? getComputedStyle(photo).float : 'none',
        );
        topDocument?.documentElement.setAttribute(
          'data-print-unit-cursor',
          unit ? getComputedStyle(unit).cursor : 'default',
        );
        topDocument?.documentElement.setAttribute('data-print-requested', 'true');
        window.top?.dispatchEvent(new Event('afterprint'));
      };
    });
    const recipe = await createRecipe(
      request,
      config,
      user,
      'Standalone output view',
      undefined,
      true,
      [
        {
          recipe_ingredient_id: randomUUID(),
          ingredient_id: null,
          ingredient_name: 'Coconut milk',
          is_main: false,
          detail: 'full-fat',
          alternate_note: 'or half and half',
          preparation: '',
          measurements: [],
        },
      ],
      ' Bake at F!350 for =45m=.',
      ' Bake at 350°F for 45m.',
    );
    const publicId = await getPublicId(request, config, recipe.id);
    await page.addInitScript(() => {
      window.print = () => {
        const topDocument = window.top?.document;
        const emphasisTokens = Array.from(
          document.querySelectorAll(
            '.recipe-instruction-mention, .recipe-instruction-duration, .recipe-instruction-temperature',
          ),
        );
        const ingredientColumn = document.querySelector('.recipe-output-ingredient-column');
        const groupHeadingOffsets = Array.from(
          document.querySelectorAll(
            '.recipe-output-ingredient-column .recipe-ingredient-set-divider h3',
          ),
        ).map((heading) => {
          if (!ingredientColumn) return Number.NaN;
          return Math.round(
            heading.getBoundingClientRect().left - ingredientColumn.getBoundingClientRect().left,
          );
        });
        const metadata = document.querySelector<HTMLElement>('.recipe-output-metadata');
        const attribution = document.querySelector<HTMLElement>('.recipe-output-attribution');
        const metadataRow = metadata?.firstElementChild;
        const metadataLabel = metadata?.querySelector('dt');
        const metadataValue = metadata?.querySelector('dd');
        const ingredientName = document.querySelector<HTMLElement>(
          '.recipe-output-ingredient-column .recipe-reader-table-name',
        );
        const ingredientDetails = document.querySelector<HTMLElement>(
          '.recipe-output-ingredient-column .recipe-reader-specifics',
        );
        const ingredientAlternativeNote = document.querySelector<HTMLElement>(
          '.recipe-output-ingredient-column .recipe-reader-alternative-note',
        );
        const groupHeading = document.querySelector<HTMLElement>(
          '.recipe-output-ingredient-column .recipe-ingredient-set-divider h3',
        );
        topDocument?.documentElement.setAttribute(
          'data-print-emphasis-colors',
          emphasisTokens.map((token) => getComputedStyle(token).color).join('|'),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-emphasis-weights',
          emphasisTokens.map((token) => getComputedStyle(token).fontWeight).join('|'),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-ingredient-group-heading-offsets',
          groupHeadingOffsets.join(','),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-metadata-margin',
          metadata ? getComputedStyle(metadata).marginTop : '',
        );
        topDocument?.documentElement.setAttribute(
          'data-print-metadata-attribution-gap',
          metadata && attribution
            ? String(
                Math.round(
                  metadata.getBoundingClientRect().top - attribution.getBoundingClientRect().bottom,
                ),
              )
            : '',
        );
        topDocument?.documentElement.setAttribute(
          'data-print-metadata-alignment',
          metadata ? getComputedStyle(metadata).alignItems : '',
        );
        topDocument?.documentElement.setAttribute(
          'data-print-metadata-row-alignment',
          metadataRow instanceof HTMLElement ? getComputedStyle(metadataRow).alignItems : '',
        );
        topDocument?.documentElement.setAttribute(
          'data-print-metadata-label-size',
          metadataLabel ? getComputedStyle(metadataLabel).fontSize : '',
        );
        topDocument?.documentElement.setAttribute(
          'data-print-metadata-value-size',
          metadataValue ? getComputedStyle(metadataValue).fontSize : '',
        );
        topDocument?.documentElement.setAttribute(
          'data-print-ingredient-details-style',
          ingredientDetails
            ? `${getComputedStyle(ingredientDetails).display},${getComputedStyle(ingredientDetails).marginTop}`
            : '',
        );
        topDocument?.documentElement.setAttribute(
          'data-print-ingredient-alternative-note',
          ingredientAlternativeNote?.textContent?.trim() ?? '',
        );
        topDocument?.documentElement.setAttribute(
          'data-print-ingredient-name-weight',
          ingredientName ? getComputedStyle(ingredientName).fontWeight : '',
        );
        topDocument?.documentElement.setAttribute(
          'data-print-group-heading-style',
          groupHeading
            ? `${getComputedStyle(groupHeading).fontFamily},${getComputedStyle(groupHeading).fontStyle},${getComputedStyle(groupHeading).fontSize}`
            : '',
        );
        topDocument?.documentElement.setAttribute('data-print-requested', 'true');
        window.top?.dispatchEvent(new Event('afterprint'));
      };
    });
    await page.goto(`/r/${publicId}`);
    await expect(
      page.getByRole('heading', { name: 'Standalone output view - serves 4' }),
    ).toBeVisible();
    await expect(page.locator('.recipe-instruction-list')).toContainText('Fold flour into batter.');
    const outputButton = publicOutputTrigger(page);
    const isMobileOutput = (page.viewportSize()?.width ?? 1280) <= 640;
    await expect(outputButton.locator('svg.lucide-download')).toBeVisible();
    await expect(outputButton).toHaveAttribute(
      'aria-label',
      isMobileOutput ? 'Print & Download' : 'Download',
    );
    const settingsButton = page.getByRole('button', { name: 'Page settings' });
    await expect(page.getByRole('button', { name: 'Export recipe' })).toHaveCount(0);
    if (!isMobileOutput) {
      const [desktopOutputBox, desktopSettingsBox] = await Promise.all([
        outputButton.boundingBox(),
        settingsButton.boundingBox(),
      ]);
      if (!desktopOutputBox || !desktopSettingsBox) {
        throw new Error('Expected the desktop public output controls to have bounds.');
      }
      expect(desktopOutputBox.x + desktopOutputBox.width).toBeLessThanOrEqual(desktopSettingsBox.x);
      expect(desktopOutputBox.y).toBeCloseTo(desktopSettingsBox.y, 0);
    }

    await outputButton.click();
    const outputMenu = page.getByRole('menu', {
      name: isMobileOutput ? 'Print and download actions' : 'Download formats',
    });
    await expect(outputMenu.getByRole('menuitem')).toHaveCount(isMobileOutput ? 4 : 3);
    await expect(outputMenu.getByRole('menuitem', { name: 'Print', exact: true })).toHaveCount(
      isMobileOutput ? 1 : 0,
    );
    if (!isMobileOutput) {
      await expect(page.getByRole('button', { name: 'Print', exact: true })).toBeVisible();
    }
    await page.keyboard.press('Escape');
    await expect(outputMenu).toBeHidden();
    await expect(outputButton).toBeFocused();

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileOutputButton = publicOutputTrigger(page);
    const mobileOutputMenu = page.getByRole('menu', { name: 'Print and download actions' });
    const mobileSettingsButton = page.getByRole('button', { name: 'Page settings' });
    await expect(mobileOutputButton).toHaveAttribute('title', 'Download');
    await expect(mobileOutputButton.locator('svg.lucide-download')).toBeVisible();
    const [mobileTriggerBox, mobileSettingsBox] = await Promise.all([
      mobileOutputButton.boundingBox(),
      mobileSettingsButton.boundingBox(),
    ]);
    if (!mobileTriggerBox || !mobileSettingsBox) {
      throw new Error('Expected the mobile output controls to have layout bounds.');
    }
    expect(mobileTriggerBox.x + mobileTriggerBox.width).toBeLessThanOrEqual(mobileSettingsBox.x);
    expect(mobileTriggerBox.y).toBeCloseTo(mobileSettingsBox.y, 0);
    expect(mobileTriggerBox.width).toBe(36);
    expect(mobileTriggerBox.height).toBe(36);
    expect(mobileSettingsBox.width).toBe(36);
    expect(mobileSettingsBox.height).toBe(36);
    await mobileOutputButton.click();
    await expect(mobileOutputMenu.getByRole('menuitem')).toHaveCount(4);
    await expect(
      mobileOutputMenu.getByRole('menuitem', { name: 'Print', exact: true }),
    ).toBeVisible();
    const mobileMenuBox = await mobileOutputMenu.boundingBox();
    const viewport = page.viewportSize();
    if (!mobileTriggerBox || !mobileMenuBox || !viewport) {
      throw new Error('Expected the mobile output trigger and menu to have layout bounds.');
    }
    expect(mobileMenuBox.x).toBeGreaterThanOrEqual(0);
    expect(mobileMenuBox.x + mobileMenuBox.width).toBeLessThanOrEqual(viewport.width);
    expect(mobileMenuBox.y).toBeGreaterThanOrEqual(mobileTriggerBox.y + mobileTriggerBox.height);
    await page.keyboard.press('Escape');
    await expect(mobileOutputButton).toBeFocused();
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(outputButton).toBeVisible();

    await settingsButton.click();
    const settingsPanel = page.getByRole('dialog', { name: 'Page settings' });
    const repeatIngredients = settingsPanel.getByRole('checkbox', {
      name: 'Repeat ingredients on each page',
    });
    const includePhotos = settingsPanel.getByRole('checkbox', {
      name: 'Include instruction photos',
    });
    const useEmphasisColors = settingsPanel.getByRole('checkbox', {
      name: 'Use emphasis colors',
    });
    await expect(
      settingsPanel.getByRole('checkbox', { name: 'Include private-only details' }),
    ).toHaveCount(0);
    await expect(repeatIngredients).toBeChecked();
    await expect(includePhotos).toBeChecked();
    await expect(useEmphasisColors).toBeChecked();
    await repeatIngredients.uncheck();
    await includePhotos.uncheck();
    await useEmphasisColors.uncheck();
    await expect(page.locator('main.recipes-main')).toHaveClass(/no-instruction-photos/);
    await expect(page.locator('main.recipes-main')).toHaveClass(/no-instruction-emphasis/);
    await page.reload();
    await settingsButton.click();
    await expect(
      page.getByRole('checkbox', { name: 'Repeat ingredients on each page' }),
    ).toBeChecked();
    await expect(page.getByRole('checkbox', { name: 'Include instruction photos' })).toBeChecked();
    await expect(page.getByRole('checkbox', { name: 'Use emphasis colors' })).toBeChecked();

    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const title = document.querySelector<HTMLElement>('.recipe-detail-title');
      const summary = document.querySelector<HTMLElement>('.recipe-public-summary');
      const step = document.querySelector<HTMLElement>(
        'main.recipes-main .recipe-instruction-list > li',
      );
      const ingredientTable = document.querySelector<HTMLTableElement>(
        '[aria-labelledby="ingredients-title"] .recipe-ingredient-first-table',
      );
      const ingredientTableBody = ingredientTable?.tBodies.item(0);
      if (!title || !summary || !step || !ingredientTable || !ingredientTableBody) {
        throw new Error(
          'Expected the recipe title, summary, ingredient table, and instruction list to be available.',
        );
      }
      const groupRow = document.createElement('tr');
      groupRow.className = 'recipe-ingredient-set-divider';
      const groupCell = document.createElement('th');
      groupCell.colSpan = ingredientTable.tHead?.rows[0]?.cells.length ?? 2;
      const groupHeading = document.createElement('h3');
      groupHeading.textContent = 'Test ingredient group';
      groupCell.append(groupHeading);
      groupRow.append(groupCell);
      ingredientTableBody.prepend(groupRow);
      const ingredientName = ingredientTableBody.querySelector<HTMLElement>(
        'tr:not(.recipe-ingredient-set-divider) > th',
      );
      if (!ingredientName) throw new Error('Expected an ingredient name cell.');
      const ingredientDetails = document.createElement('span');
      ingredientDetails.className = 'recipe-reader-specifics';
      ingredientDetails.textContent = 'fresh';
      ingredientName.append(ingredientDetails);
      const attribution = document.createElement('p');
      attribution.className = 'recipe-attribution';
      attribution.classList.add('recipe-output-attribution');
      const from = document.createElement('span');
      from.textContent = 'From ';
      const publicationLink = document.createElement('a');
      publicationLink.href = 'https://pantry-fieldnotes.test/publications/pantry-fieldnotes';
      const publicationName = document.createElement('cite');
      publicationName.textContent = 'Pantry Fieldnotes';
      publicationLink.append(publicationName);
      const recipeLink = document.createElement('a');
      recipeLink.className = 'recipe-source-link';
      recipeLink.href = 'https://pantry-fieldnotes.test/recipes/standalone';
      recipeLink.textContent = recipeLink.href;
      attribution.append(from, publicationLink, recipeLink);
      title.append(attribution);

      const equipmentSection = document.createElement('section');
      equipmentSection.className = 'recipe-detail-section';
      const equipmentHeading = document.createElement('h2');
      equipmentHeading.textContent = 'Equipment';
      const equipmentList = document.createElement('ul');
      equipmentList.className = 'recipe-relationship-list';
      for (const item of ['Chef knife', 'Blender', 'Small pan']) {
        const row = document.createElement('li');
        row.textContent = item;
        equipmentList.append(row);
      }
      equipmentSection.append(equipmentHeading, equipmentList);
      summary.append(equipmentSection);

      const photo = document.createElement('span');
      photo.className = 'recipe-instruction-photo is-left';
      photo.style.cssText = 'float:left;width:120px;height:80px;background:#d5d7d1;';
      step.append(photo);
    });
    const htmlDownloadPromise = page.waitForEvent('download');
    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Download HTML' }).click();
    await expect(page.locator('.recipe-output-feedback-success')).toHaveText(
      'HTML download started.',
    );
    const sharedFeedback = page.locator('.recipe-action-feedback-region');
    await expect(sharedFeedback).toBeVisible();
    await expect(sharedFeedback).toHaveClass(/export-action-feedback/);
    const sharedFeedbackBox = await sharedFeedback.boundingBox();
    const viewportWidth = await page.evaluate(() => document.documentElement.clientWidth);
    expect(sharedFeedbackBox?.x).toBeGreaterThanOrEqual(0);
    expect((sharedFeedbackBox?.x ?? 0) + (sharedFeedbackBox?.width ?? 0)).toBeLessThanOrEqual(
      viewportWidth,
    );
    const htmlDownload = await htmlDownloadPromise;
    expect(htmlDownload.suggestedFilename()).toBe('Standalone output view - Recipe.html');
    const htmlPath = await htmlDownload.path();
    if (!htmlPath) throw new Error('Expected the HTML output download to have a file path.');
    expect(
      await page
        .locator('.recipe-output-feedback')
        .evaluate((element) => getComputedStyle(element).pointerEvents),
    ).toBe('none');
    await settingsButton.click();
    await expect(settingsPanel).toBeVisible();
    await expect(page.locator('.recipe-output-feedback')).toBeHidden();
    await page.keyboard.press('Escape');
    const html = await readFile(htmlPath, 'utf8');
    expect(html).toContain('<title>Standalone output view</title>');
    expect(html).toContain('class="recipe-reading-layout');
    expect(html).not.toContain('recipe-output-page');
    expect(html).not.toMatch(/<link[^>]+rel="stylesheet"/i);
    expect(html).toContain('Fold ');
    expect(html).toContain('flour');
    expect(html).toContain(' into batter.');
    expect(html).toContain('or half and half');
    expect(html).toContain('350°F');
    expect(html).not.toContain('Private note sentinel');
    expect(html).not.toContain('Time Breakdown');
    expect(html).not.toMatch(/<link[^>]+href=["']https?:/i);
    const standalonePage = await page.context().newPage();
    try {
      await standalonePage.setContent(html);
      await standalonePage.setViewportSize({ width: 1280, height: 900 });
      const standaloneReader = standalonePage.locator('.recipe-reading-layout');
      await expect(standaloneReader).toBeVisible();
      await expect(standalonePage.locator('.recipe-instruction-list')).toContainText(
        'Fold flour into batter.',
      );
      await expect(standalonePage.locator('.recipe-reader-alternative-note')).toHaveText(
        'or half and half',
      );
      expect(await standaloneReader.evaluate((element) => getComputedStyle(element).display)).toBe(
        'grid',
      );
      const layout = await standalonePage.evaluate(() => {
        const title = document.querySelector('.recipe-detail-heading');
        const details = document.querySelector('.recipe-output-metadata');
        const reader = document.querySelector('.recipe-reading-layout');
        const overview = document.querySelector('.recipe-public-overview');
        const photo = document.querySelector('.recipe-instruction-photo');
        const attribution = document.querySelector('.recipe-attribution');
        const unit = document.querySelector('.recipe-reader-unit-trigger');
        const unitLabel = unit?.querySelector('.recipe-reader-unit-label');
        const metadataRows = Array.from(details?.children ?? []);
        const metadataLabel = details?.querySelector('dt');
        const metadataValue = details?.querySelector('dd');
        const ingredientDetails = document.querySelector('.recipe-reader-specifics');
        return {
          titleX: title?.getBoundingClientRect().x,
          detailsX: details?.getBoundingClientRect().x,
          readerX: reader?.getBoundingClientRect().x,
          overviewX: overview?.getBoundingClientRect().x,
          overviewDisplay: overview ? getComputedStyle(overview).display : null,
          metadataDisplay: details ? getComputedStyle(details).display : null,
          metadataLabels: metadataRows.map((row) => row.querySelector('dt')?.textContent?.trim()),
          metadataLineCount: new Set(
            metadataRows.map((row) => Math.round(row.getBoundingClientRect().top)),
          ).size,
          metadataMarginTop: details ? getComputedStyle(details).marginTop : null,
          metadataAlignment: details ? getComputedStyle(details).alignItems : null,
          metadataRowAlignment:
            metadataRows[0] instanceof HTMLElement
              ? getComputedStyle(metadataRows[0]).alignItems
              : null,
          metadataLabelSize: metadataLabel ? getComputedStyle(metadataLabel).fontSize : null,
          metadataValueSize: metadataValue ? getComputedStyle(metadataValue).fontSize : null,
          ingredientDetailsDisplay: ingredientDetails
            ? getComputedStyle(ingredientDetails).display
            : null,
          ingredientDetailsMarginTop: ingredientDetails
            ? getComputedStyle(ingredientDetails).marginTop
            : null,
          attributionColumnGap: attribution ? getComputedStyle(attribution).columnGap : null,
          photoFloat: photo ? getComputedStyle(photo).float : null,
          unitCursor: unit ? getComputedStyle(unit).cursor : null,
          unitDecoration: unitLabel ? getComputedStyle(unitLabel).textDecorationLine : null,
        };
      });
      if (
        layout.titleX === undefined ||
        layout.detailsX === undefined ||
        layout.readerX === undefined ||
        layout.overviewX === undefined
      ) {
        throw new Error('Expected the standalone recipe heading and content to be measurable.');
      }
      expect(layout.detailsX).toBeCloseTo(layout.overviewX, 0);
      expect(layout.overviewDisplay).toBe('block');
      expect(layout.metadataDisplay).toBe('flex');
      expect(layout.metadataLabels).toContain('Prep');
      expect(layout.metadataLabels).toContain('Equipment');
      expect(layout.metadataLineCount).toBe(1);
      expect(layout.metadataMarginTop).toBe('8px');
      expect(['flex-start', 'flow-start']).toContain(layout.metadataAlignment);
      expect(layout.metadataRowAlignment).toBe('baseline');
      expect(layout.metadataLabelSize).toBe('13px');
      expect(layout.metadataValueSize).toBe('14px');
      expect(layout.ingredientDetailsDisplay).toBe('block');
      expect(layout.ingredientDetailsMarginTop).toBe('2px');
      expect(layout.attributionColumnGap).toBe('6px');
      expect(layout.photoFloat).toBe('none');
      expect(layout.unitCursor).toBe('default');
      expect(layout.unitDecoration).toBe('none');
      await standalonePage.setViewportSize({ width: 390, height: 844 });
      expect(await standaloneReader.evaluate((element) => getComputedStyle(element).display)).toBe(
        'block',
      );
      expect(
        await standalonePage.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);
    } finally {
      await standalonePage.close();
    }

    const pngDownloadPromise = page.waitForEvent('download');
    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Download PNG' }).click();
    await expect(page.locator('.recipe-output-feedback-success')).toHaveText(
      'PNG download started.',
    );
    const pngDownload = await pngDownloadPromise;
    expect(pngDownload.suggestedFilename()).toBe('Standalone output view - Recipe.png');
    const pngPath = await pngDownload.path();
    if (!pngPath) throw new Error('Expected the PNG output download to have a file path.');
    const png = await sharp(await readFile(pngPath)).metadata();
    expect(png.format).toBe('png');
    expect(png.width).toBe(3300);
    expect(png.height).toBe(2550);

    const pdfDownloadPromise = page.waitForEvent('download');
    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Download PDF' }).click();
    await expect(page.locator('.recipe-output-feedback-success')).toHaveText(
      'PDF download started.',
    );
    const pdfDownload = await pdfDownloadPromise;
    expect(pdfDownload.suggestedFilename()).toBe('Standalone output view - Recipe.pdf');
    const pdfPath = await pdfDownload.path();
    if (!pdfPath) throw new Error('Expected the PDF output download to have a file path.');
    const pdfDocument = await getDocument({
      data: new Uint8Array(await readFile(pdfPath)),
    }).promise;
    try {
      expect(pdfDocument.numPages).toBe(1);
      const viewport = await pdfDocument
        .getPage(1)
        .then((outputPage) => outputPage.getViewport({ scale: 1 }));
      expect(viewport.width).toBe(792);
      expect(viewport.height).toBe(612);
    } finally {
      await pdfDocument.destroy();
    }
    await expect(page.locator('.recipe-output-feedback')).toBeHidden({ timeout: 6_000 });

    let styleProbeRequested = false;
    await page.route('**/recipe-output-style-probe.png', async (route) => {
      styleProbeRequested = true;
      await route.fulfill({ status: 404, body: '' });
    });
    const styleProbe = await page.addStyleTag({
      content:
        '.recipe-output-standalone-style-probe { background-image: url("/recipe-output-style-probe.png"); }',
    });
    await requestPublicPrint(page);
    const preparedPrintFrame = page.locator('iframe[title="Recipe print document"]');
    await expect(page.locator('html')).toHaveAttribute('data-print-requested', 'true');
    await expect(page.locator('.recipe-output-feedback-success')).toHaveText('Print request sent.');
    await expect(preparedPrintFrame).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Open print dialog' })).toHaveCount(0);
    expect(styleProbeRequested).toBe(false);
    await styleProbe.evaluate((element) => element.parentNode?.removeChild(element));
    await page.unroute('**/recipe-output-style-probe.png');
    await expect(outputButton).toBeEnabled();
    await settingsButton.click();
    await expect(settingsPanel).toBeVisible();
    await page.keyboard.press('Escape');
    const expectedEmphasisColors = await page
      .locator(
        '.recipe-instruction-mention, .recipe-instruction-duration, .recipe-instruction-temperature',
      )
      .evaluateAll((tokens) => tokens.map((token) => getComputedStyle(token).color).join('|'));
    await expect(page.locator('html')).toHaveAttribute(
      'data-print-emphasis-colors',
      expectedEmphasisColors,
    );
    await expect(page.locator('html')).toHaveAttribute(
      'data-print-emphasis-weights',
      '700|700|700',
    );
    const groupHeadingOffsets = (
      (await page.locator('html').getAttribute('data-print-ingredient-group-heading-offsets')) ?? ''
    )
      .split(',')
      .map(Number);
    expect(groupHeadingOffsets.length).toBeGreaterThan(0);
    expect(groupHeadingOffsets.every((offset) => offset >= 0)).toBe(true);
    await expect(page.locator('html')).toHaveAttribute('data-print-metadata-margin', '8px');
    await expect(page.locator('html')).toHaveAttribute('data-print-metadata-attribution-gap', '8');
    await expect(page.locator('html')).toHaveAttribute(
      'data-print-metadata-alignment',
      /^(?:flex-start|flow-start)$/u,
    );
    await expect(page.locator('html')).toHaveAttribute(
      'data-print-metadata-row-alignment',
      'baseline',
    );
    await expect(page.locator('html')).toHaveAttribute('data-print-metadata-label-size', '10px');
    await expect(page.locator('html')).toHaveAttribute('data-print-metadata-value-size', '10px');
    await expect(page.locator('html')).toHaveAttribute(
      'data-print-ingredient-details-style',
      'block,2px',
    );
    await expect(page.locator('html')).toHaveAttribute(
      'data-print-ingredient-alternative-note',
      'or half and half',
    );
    await expect(page.locator('html')).toHaveAttribute('data-print-ingredient-name-weight', '500');
    await expect(page.locator('html')).toHaveAttribute(
      'data-print-group-heading-style',
      /Georgia.*italic.*12px/,
    );

    await settingsButton.click();
    await repeatIngredients.uncheck();
    await includePhotos.uncheck();
    await useEmphasisColors.uncheck();
    await page.keyboard.press('Escape');
    await page
      .locator('html')
      .evaluate((element) => element.removeAttribute('data-print-requested'));
    await requestPublicPrint(page);
    await expect(page.locator('html')).toHaveAttribute('data-print-requested', 'true');
    await expect(page.locator('.recipe-output-feedback-success')).toHaveText('Print request sent.');
    const neutralEmphasisColors = (
      (await page.locator('html').getAttribute('data-print-emphasis-colors')) ?? ''
    ).split('|');
    expect(neutralEmphasisColors.length).toBe(3);
    expect(neutralEmphasisColors.every((color) => color === 'rgb(23, 25, 20)')).toBe(true);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('multi-page recipe output contains separated instruction photos and creates a PNG archive @e2e', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    await page.addInitScript(() => {
      window.print = () => {
        const topDocument = window.top?.document;
        const photo = document.querySelector('.recipe-instruction-photo');
        const unit = document.querySelector('.recipe-reader-unit-trigger');
        const metadata = document.querySelector('.recipe-output-metadata');
        const metadataRows = Array.from(metadata?.children ?? []);
        const outputPages = Array.from(
          document.querySelectorAll<HTMLElement>('.recipe-output-page'),
        );
        const stepNumbers = Array.from(
          document.querySelectorAll<HTMLElement>('.recipe-output-page .recipe-output-step-number'),
          (stepNumber) => Number.parseInt(stepNumber.textContent?.replace(/\.$/u, '') ?? '', 10),
        );
        const ingredientPageTexts = outputPages.map(
          (page) =>
            page
              .querySelector('.recipe-output-ingredient-column')
              ?.textContent?.replace(/\s+/g, ' ')
              .trim() ?? '',
        );
        const pageNumbers = outputPages.map(
          (page) => page.querySelector('.recipe-output-footer')?.textContent?.trim() ?? '',
        );
        const columnOverflow = outputPages.flatMap((page) =>
          Array.from(
            page.querySelectorAll<HTMLElement>('.recipe-output-column'),
            (column) => column.scrollHeight > column.clientHeight,
          ),
        );
        const recipeTextSizes = outputPages.flatMap((page) =>
          Array.from(page.querySelectorAll<HTMLElement>('.recipe-output-column *'))
            .filter((element) => Boolean(element.textContent?.trim()))
            .map((element) => Number.parseFloat(getComputedStyle(element).fontSize)),
        );
        const minimumRecipeTextSize = Math.min(...recipeTextSizes);
        const photoStyle = photo ? getComputedStyle(photo) : null;
        topDocument?.documentElement.setAttribute(
          'data-print-page-count',
          String(document.querySelectorAll('.recipe-output-page').length),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-reader-layout',
          String(Boolean(document.querySelector('.recipe-reading-layout'))),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-photo-float',
          photo ? getComputedStyle(photo).float : 'none',
        );
        topDocument?.documentElement.setAttribute(
          'data-print-photo-margins',
          photoStyle ? `${photoStyle.marginTop},${photoStyle.marginBottom}` : '',
        );
        topDocument?.documentElement.setAttribute(
          'data-print-photo-line-height',
          photo?.parentElement ? getComputedStyle(photo.parentElement).lineHeight : '',
        );
        topDocument?.documentElement.setAttribute('data-print-step-numbers', stepNumbers.join(','));
        topDocument?.documentElement.setAttribute(
          'data-print-ingredient-page-texts',
          JSON.stringify(ingredientPageTexts),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-page-numbers',
          JSON.stringify(pageNumbers),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-column-overflow',
          JSON.stringify(columnOverflow),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-minimum-recipe-text-size',
          String(minimumRecipeTextSize),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-metadata-labels',
          Array.from(metadata?.querySelectorAll('dt') ?? [])
            .map((term) => term.textContent?.trim())
            .join(','),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-metadata-line-count',
          String(
            new Set(metadataRows.map((row) => Math.round(row.getBoundingClientRect().top))).size,
          ),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-unit-cursor',
          unit ? getComputedStyle(unit).cursor : 'default',
        );
        topDocument?.documentElement.setAttribute('data-print-requested', 'true');
        window.dispatchEvent(new Event('afterprint'));
      };
    });
    const recipe = await createRecipe(
      request,
      config,
      user,
      'Paginated output view',
      undefined,
      true,
    );
    const publicId = await getPublicId(request, config, recipe.id);
    await page.goto(`/r/${publicId}`);
    await expect(
      page.getByRole('heading', { name: 'Paginated output view - serves 4' }),
    ).toBeVisible();
    await page.evaluate(() => {
      const list = document.querySelector<HTMLOListElement>(
        'main.recipes-main .recipe-instruction-list',
      );
      const firstStep = list?.firstElementChild;
      if (!(list instanceof HTMLOListElement) || !(firstStep instanceof HTMLLIElement)) {
        throw new Error('Expected the recipe instruction list to be available.');
      }

      const photo = document.createElement('span');
      photo.className = 'recipe-instruction-photo is-topspace';
      photo.style.cssText = 'width:120px;height:280px;background:#d5d7d1;';
      const paragraph = firstStep.querySelector('p');
      (paragraph ?? firstStep).append(photo);
      const summary = document.querySelector<HTMLElement>('.recipe-public-summary');
      if (!summary) throw new Error('Expected the public timing summary to be available.');
      const equipmentSection = document.createElement('section');
      equipmentSection.className = 'recipe-detail-section';
      const equipmentHeading = document.createElement('h2');
      equipmentHeading.textContent = 'Equipment';
      const equipmentList = document.createElement('ul');
      equipmentList.className = 'recipe-relationship-list';
      for (const item of ['Chef knife', 'Blender', 'Small pan']) {
        const row = document.createElement('li');
        row.textContent = item;
        equipmentList.append(row);
      }
      equipmentSection.append(equipmentHeading, equipmentList);
      summary.append(equipmentSection);

      for (let index = 2; index <= 16; index += 1) {
        const step = document.createElement('li');
        step.textContent = `Additional instruction ${index}: stir gently while scraping the bottom and sides of the pan, then check the texture before serving.`;
        list.append(step);
      }
    });

    const outputButton = publicOutputTrigger(page);
    const htmlDownloadPromise = page.waitForEvent('download');
    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Download HTML' }).click();
    await expect(page.locator('.recipe-output-feedback-success')).toHaveText(
      'HTML download started.',
    );
    const htmlDownload = await htmlDownloadPromise;
    const htmlPath = await htmlDownload.path();
    if (!htmlPath) throw new Error('Expected the paginated HTML output to have a file path.');
    const html = await readFile(htmlPath, 'utf8');
    expect(htmlDownload.suggestedFilename()).toBe('Paginated output view - Recipe.html');
    expect(html).toContain('class="recipe-reading-layout');
    expect(html).not.toContain('recipe-output-page');
    expect(html).not.toMatch(/<link[^>]+rel="stylesheet"/i);
    const standalonePage = await page.context().newPage();
    try {
      await standalonePage.setContent(html);
      await expect(standalonePage.locator('.recipe-reading-layout')).toBeVisible();
      const standalonePhoto = standalonePage.locator('.recipe-instruction-photo.is-topspace');
      await expect(standalonePhoto).toHaveCount(1);
      const standalonePhotoGeometry = await standalonePhoto.evaluate((photo) => {
        const instruction = photo.parentElement;
        if (!instruction) throw new Error('Expected the photo to have an instruction parent.');
        return {
          lineHeight: Number.parseFloat(getComputedStyle(instruction).lineHeight),
          marginTop: Number.parseFloat(getComputedStyle(photo).marginTop),
        };
      });
      expect(standalonePhotoGeometry.marginTop).toBeCloseTo(standalonePhotoGeometry.lineHeight, 1);
      expect(
        await standalonePage.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);
    } finally {
      await standalonePage.close();
    }
    for (let index = 2; index <= 16; index += 1) {
      expect(html).toContain(`Additional instruction ${index}`);
    }

    const pngDownloadPromise = page.waitForEvent('download');
    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Download PNG' }).click();
    await expect(page.locator('.recipe-output-feedback-success')).toHaveText(
      'PNG download started.',
    );
    const pngDownload = await pngDownloadPromise;
    expect(pngDownload.suggestedFilename()).toBe('Paginated output view - Recipe Pages.zip');
    const pngPath = await pngDownload.path();
    if (!pngPath) throw new Error('Expected the PNG archive to have a file path.');
    const pngFiles = unzipSync(await readFile(pngPath));
    expect(Object.keys(pngFiles)).toEqual(['page-01.png', 'page-02.png']);
    const firstPng = pngFiles['page-01.png'];
    if (!firstPng) throw new Error('Expected the PNG archive to contain its first page.');
    const png = await sharp(Buffer.from(firstPng)).metadata();
    expect(png.format).toBe('png');
    expect(png.width).toBe(3300);
    expect(png.height).toBe(2550);

    const pdfDownloadPromise = page.waitForEvent('download');
    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Download PDF' }).click();
    await expect(page.locator('.recipe-output-feedback-success')).toHaveText(
      'PDF download started.',
    );
    const pdfDownload = await pdfDownloadPromise;
    expect(pdfDownload.suggestedFilename()).toBe('Paginated output view - Recipe.pdf');
    const pdfPath = await pdfDownload.path();
    if (!pdfPath) throw new Error('Expected the PDF output to have a file path.');
    const pdfDocument = await getDocument({
      data: new Uint8Array(await readFile(pdfPath)),
    }).promise;
    try {
      expect(pdfDocument.numPages).toBe(2);
      for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber += 1) {
        const pdfPage = await pdfDocument.getPage(pageNumber);
        const viewport = pdfPage.getViewport({ scale: 1 });
        expect(viewport.width).toBe(792);
        expect(viewport.height).toBe(612);
        const operatorList = await pdfPage.getOperatorList();
        expect(operatorList.fnArray).toContain(OPS.paintImageXObject);
      }
    } finally {
      await pdfDocument.destroy();
    }

    await requestPublicPrint(page);
    await expect(page.locator('html')).toHaveAttribute('data-print-requested', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-print-page-count', '2');
    await expect(page.locator('html')).toHaveAttribute(
      'data-print-step-numbers',
      '1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16',
    );
    const printedIngredientPages = JSON.parse(
      (await page.locator('html').getAttribute('data-print-ingredient-page-texts')) ?? '[]',
    ) as string[];
    expect(printedIngredientPages).toHaveLength(2);
    expect(
      printedIngredientPages.every((ingredients) =>
        ingredients.toLocaleLowerCase().includes('flour'),
      ),
    ).toBe(true);
    expect(
      JSON.parse((await page.locator('html').getAttribute('data-print-page-numbers')) ?? '[]'),
    ).toEqual(['Page 1 of 2', 'Page 2 of 2']);
    expect(
      JSON.parse((await page.locator('html').getAttribute('data-print-column-overflow')) ?? '[]'),
    ).toEqual([false, false, false, false]);
    expect(
      Number(await page.locator('html').getAttribute('data-print-minimum-recipe-text-size')),
    ).toBeGreaterThanOrEqual((96 * 3) / 25.4 - 0.01);
    const outputPhotoMargins = (
      (await page.locator('html').getAttribute('data-print-photo-margins')) ?? ''
    )
      .split(',')
      .map((value) => Number.parseFloat(value));
    const outputPhotoLineHeight = Number.parseFloat(
      (await page.locator('html').getAttribute('data-print-photo-line-height')) ?? '',
    );
    expect(outputPhotoMargins[0]).toBeCloseTo(outputPhotoLineHeight, 1);
    expect(outputPhotoMargins[1]).toBe(12);
    await expect(page.locator('html')).toHaveAttribute(
      'data-print-metadata-labels',
      /Prep.*Cook.*Equipment/,
    );
    await expect(page.locator('html')).toHaveAttribute('data-print-metadata-line-count', '1');
    await expect(page.locator('html')).toHaveAttribute('data-print-reader-layout', 'false');
    await expect(page.locator('html')).toHaveAttribute('data-print-photo-float', 'right');
    await expect(page.locator('html')).toHaveAttribute('data-print-unit-cursor', 'default');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('print expands instruction-only pages after ingredient pagination @e2e', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const recipe = await createRecipe(
      request,
      config,
      user,
      'Print overflow layout',
      undefined,
      true,
    );
    const publicId = await getPublicId(request, config, recipe.id);

    await page.addInitScript(() => {
      window.print = () => {
        const topDocument = window.top?.document;
        const outputPages = Array.from(
          document.querySelectorAll<HTMLElement>('.recipe-output-page'),
        );
        const ingredientTexts = outputPages.map(
          (outputPage) =>
            outputPage
              .querySelector('.recipe-output-ingredient-column')
              ?.textContent?.replace(/\s+/g, ' ')
              .trim() ?? '',
        );
        const instructionWidthRatios = outputPages.map((outputPage) => {
          const columns = outputPage.querySelector<HTMLElement>('.recipe-output-columns');
          const instructions = outputPage.querySelector<HTMLElement>(
            '.recipe-output-instruction-column',
          );
          if (!columns || !instructions) return 0;
          return instructions.getBoundingClientRect().width / columns.getBoundingClientRect().width;
        });
        const stepItemDisplays = Array.from(
          document.querySelectorAll<HTMLElement>(
            '.recipe-output-page ol.recipe-instruction-list > li',
          ),
          (step) => getComputedStyle(step).display,
        );
        const listStyles = Array.from(
          document.querySelectorAll<HTMLOListElement>(
            '.recipe-output-page ol.recipe-instruction-list',
          ),
          (list) => getComputedStyle(list).listStyleType,
        );
        const visibleStepNumbers = Array.from(
          document.querySelectorAll<HTMLElement>('.recipe-output-page .recipe-output-step-number'),
          (stepNumber) => stepNumber.textContent?.trim() ?? '',
        );
        topDocument?.documentElement.setAttribute(
          'data-print-ingredient-pages',
          JSON.stringify(ingredientTexts),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-instruction-width-ratios',
          JSON.stringify(instructionWidthRatios),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-step-item-displays',
          JSON.stringify(stepItemDisplays),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-instruction-list-styles',
          JSON.stringify(listStyles),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-visible-step-numbers',
          JSON.stringify(visibleStepNumbers),
        );
        topDocument?.documentElement.setAttribute('data-print-requested', 'true');
        window.dispatchEvent(new Event('afterprint'));
      };
    });

    await page.goto(`/r/${publicId}`);
    await expect(
      page.getByRole('heading', { name: 'Print overflow layout - serves 4' }),
    ).toBeVisible();
    await page.evaluate(() => {
      const ingredients = document.querySelector<HTMLElement>(
        'main.recipes-main [aria-labelledby="ingredients-title"]',
      );
      const list = ingredients?.querySelector<HTMLOListElement>('ol.recipe-ingredient-list');
      const tableBody = ingredients?.querySelector<HTMLTableSectionElement>(
        '.recipe-ingredient-first-table tbody',
      );
      if (!ingredients || (!list && !tableBody)) {
        throw new Error('Expected the recipe ingredient list to be available.');
      }

      for (let index = 1; index <= 18; index += 1) {
        const label = `Print layout ingredient ${index} with a long preparation note that wraps at the minimum readable text size`;
        if (list) {
          const item = document.createElement('li');
          item.textContent = label;
          list.append(item);
        } else if (tableBody) {
          const row = document.createElement('tr');
          const name = document.createElement('th');
          name.scope = 'row';
          name.textContent = label;
          row.append(
            name,
            document.createElement('td'),
            document.createElement('td'),
            document.createElement('td'),
            document.createElement('td'),
          );
          tableBody.append(row);
        }
      }

      const instructionList = document.querySelector<HTMLOListElement>(
        'main.recipes-main .recipe-instruction-list',
      );
      if (!instructionList) {
        throw new Error('Expected the recipe instruction list to be available.');
      }
      for (let index = 2; index <= 60; index += 1) {
        const step = document.createElement('li');
        step.textContent = `Additional instruction ${index}: stir gently while scraping the bottom and sides of the pan, then check the texture before serving.`;
        instructionList.append(step);
      }
    });

    await requestPublicPrint(page);
    await expect(page.locator('html')).toHaveAttribute('data-print-requested', 'true');

    const ingredientPages = JSON.parse(
      (await page.locator('html').getAttribute('data-print-ingredient-pages')) ?? '[]',
    ) as string[];
    const ingredientPageCount = ingredientPages.filter(Boolean).length;
    expect(ingredientPageCount).toBeGreaterThan(1);
    expect(ingredientPages.length).toBeGreaterThan(ingredientPageCount);

    const instructionWidthRatios = JSON.parse(
      (await page.locator('html').getAttribute('data-print-instruction-width-ratios')) ?? '[]',
    ) as number[];
    for (const [index, ingredientText] of ingredientPages.entries()) {
      if (!ingredientText) expect(instructionWidthRatios[index]).toBeGreaterThanOrEqual(0.99);
    }

    const stepItemDisplays = JSON.parse(
      (await page.locator('html').getAttribute('data-print-step-item-displays')) ?? '[]',
    ) as string[];
    expect(stepItemDisplays.length).toBeGreaterThan(1);
    expect(stepItemDisplays.every((display) => display === 'block')).toBe(true);

    const listStyles = JSON.parse(
      (await page.locator('html').getAttribute('data-print-instruction-list-styles')) ?? '[]',
    ) as string[];
    expect(listStyles.length).toBeGreaterThan(1);
    expect(listStyles.every((listStyle) => listStyle === 'none')).toBe(true);
    expect(
      JSON.parse(
        (await page.locator('html').getAttribute('data-print-visible-step-numbers')) ?? '[]',
      ),
    ).toEqual(Array.from({ length: 60 }, (_, index) => `${index + 1}.`));
  } finally {
    await deleteTestUser(request, user);
  }
});

test('print continues an oversized ingredient column while standalone formats fail clearly @e2e', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    await page.addInitScript(() => {
      window.print = () => {
        const topDocument = window.top?.document;
        const pages = Array.from(document.querySelectorAll<HTMLElement>('.recipe-output-page'));
        const ingredientItems = pages.flatMap((outputPage) =>
          Array.from(
            outputPage.querySelectorAll<HTMLElement>('[data-output-test-ingredient="true"]'),
            (item) => item.textContent?.replace(/\s+/g, ' ').trim() ?? '',
          ),
        );
        const instructionTexts = pages.flatMap((outputPage) =>
          Array.from(
            outputPage.querySelectorAll('.recipe-output-instruction-column li'),
            (item) => {
              const content = item.cloneNode(true) as HTMLElement;
              content.querySelector('.recipe-output-step-number')?.remove();
              return content.textContent?.replace(/\s+/g, ' ').trim() ?? '';
            },
          ),
        );
        const pageNumbers = pages.map(
          (outputPage) =>
            outputPage.querySelector('.recipe-output-footer')?.textContent?.trim() ?? '',
        );
        const columnsFit = pages.flatMap((outputPage) =>
          Array.from(
            outputPage.querySelectorAll<HTMLElement>('.recipe-output-column'),
            (column) => column.scrollHeight <= column.clientHeight,
          ),
        );
        const textSizes = pages.flatMap((outputPage) =>
          Array.from(outputPage.querySelectorAll<HTMLElement>('.recipe-output-column *'))
            .filter((element) => Boolean(element.textContent?.trim()))
            .map((element) => Number.parseFloat(getComputedStyle(element).fontSize)),
        );
        topDocument?.documentElement.setAttribute('data-print-page-count', String(pages.length));
        topDocument?.documentElement.setAttribute(
          'data-print-overflow-ingredients',
          JSON.stringify(ingredientItems),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-overflow-instructions',
          JSON.stringify(instructionTexts),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-overflow-page-numbers',
          JSON.stringify(pageNumbers),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-overflow-columns-fit',
          JSON.stringify(columnsFit),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-font-loaded',
          String(
            Array.from(document.fonts).some(
              (font) => font.family === 'DM Sans Variable' && font.status === 'loaded',
            ),
          ),
        );
        topDocument?.documentElement.setAttribute(
          'data-print-overflow-minimum-text-size',
          String(Math.min(...textSizes)),
        );
        topDocument?.documentElement.setAttribute('data-print-requested', 'true');
        window.dispatchEvent(new Event('afterprint'));
      };
    });

    const recipe = await createRecipe(
      request,
      config,
      user,
      'Overflowing ingredient column',
      undefined,
      true,
    );
    const publicId = await getPublicId(request, config, recipe.id);
    await page.goto(`/r/${publicId}`);
    await expect(
      page.getByRole('heading', { name: 'Overflowing ingredient column - serves 4' }),
    ).toBeVisible();
    await page.evaluate(() => {
      const ingredients = document.querySelector<HTMLElement>(
        'main.recipes-main [aria-labelledby="ingredients-title"]',
      );
      const list = ingredients?.querySelector<HTMLOListElement>('ol.recipe-ingredient-list');
      const tableBody = ingredients?.querySelector<HTMLTableSectionElement>(
        '.recipe-ingredient-first-table tbody',
      );
      if (!ingredients || (!list && !tableBody)) {
        throw new Error('Expected the recipe ingredient list to be available.');
      }

      for (let index = 1; index <= 70; index += 1) {
        const label = `Overflow ingredient ${String(index).padStart(2, '0')} with a long preparation note that wraps at the minimum readable text size`;
        if (list) {
          const item = document.createElement('li');
          item.dataset.outputTestIngredient = 'true';
          item.textContent = label;
          list.append(item);
        } else if (tableBody) {
          const row = document.createElement('tr');
          row.dataset.outputTestIngredient = 'true';
          const name = document.createElement('th');
          name.scope = 'row';
          name.textContent = label;
          row.append(
            name,
            document.createElement('td'),
            document.createElement('td'),
            document.createElement('td'),
            document.createElement('td'),
          );
          tableBody.append(row);
        }
      }

      const instructionList = document.querySelector<HTMLOListElement>(
        'main.recipes-main .recipe-instruction-list',
      );
      if (!instructionList)
        throw new Error('Expected the recipe instruction list to be available.');
      for (let index = 2; index <= 5; index += 1) {
        const step = document.createElement('li');
        step.textContent = `Overflow test instruction ${index}`;
        instructionList.append(step);
      }
    });

    const outputButton = publicOutputTrigger(page);
    const errorFeedback = page.locator('.recipe-output-feedback-error');
    for (const format of ['Download HTML', 'Download PNG', 'Download PDF']) {
      await outputButton.click();
      await page.getByRole('menuitem', { name: format }).click();
      await expect(errorFeedback).toContainText(
        'The complete ingredients column cannot fit at the minimum 3 mm text size.',
      );
    }

    await requestPublicPrint(page);
    await expect(page.locator('html')).toHaveAttribute('data-print-requested', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-print-font-loaded', 'true');
    await expect(page.locator('html')).toHaveText(/Print request sent\./);
    const printedIngredients = JSON.parse(
      (await page.locator('html').getAttribute('data-print-overflow-ingredients')) ?? '[]',
    ) as string[];
    expect(printedIngredients).toHaveLength(70);
    expect(printedIngredients[0]).toContain('Overflow ingredient 01');
    expect(printedIngredients.at(-1)).toContain('Overflow ingredient 70');
    expect(new Set(printedIngredients).size).toBe(70);

    const printedInstructions = JSON.parse(
      (await page.locator('html').getAttribute('data-print-overflow-instructions')) ?? '[]',
    ) as string[];
    expect(printedInstructions[0]).toContain('Fold flour into batter.');
    expect(printedInstructions.slice(-4)).toEqual([
      'Overflow test instruction 2',
      'Overflow test instruction 3',
      'Overflow test instruction 4',
      'Overflow test instruction 5',
    ]);

    const printedPageNumbers = JSON.parse(
      (await page.locator('html').getAttribute('data-print-overflow-page-numbers')) ?? '[]',
    ) as string[];
    expect(printedPageNumbers.length).toBeGreaterThan(1);
    expect(printedPageNumbers).toEqual(
      printedPageNumbers.map((_, index) => `Page ${index + 1} of ${printedPageNumbers.length}`),
    );
    expect(
      JSON.parse(
        (await page.locator('html').getAttribute('data-print-overflow-columns-fit')) ?? '[]',
      ),
    ).toEqual(Array(printedPageNumbers.length * 2).fill(true));
    expect(
      Number(await page.locator('html').getAttribute('data-print-overflow-minimum-text-size')),
    ).toBeGreaterThanOrEqual((96 * 3) / 25.4 - 0.01);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('standalone output reports unavailable photos, supports retry, and aborts image fetches @e2e', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  let downloadCount = 0;

  try {
    page.on('download', () => {
      downloadCount += 1;
    });
    const recipe = await createRecipe(
      request,
      config,
      user,
      'Output image failure',
      undefined,
      true,
    );
    const publicId = await getPublicId(request, config, recipe.id);
    await page.goto(`/r/${publicId}`);
    await expect(
      page.getByRole('heading', { name: 'Output image failure - serves 4' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Page settings' }).click();
    await page.getByRole('checkbox', { name: 'Include instruction photos' }).check();
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const state = window as Window & {
        __outputFetchAborted?: boolean;
        __outputFetchStarted?: boolean;
      };
      state.__outputFetchAborted = false;
      state.__outputFetchStarted = false;
      const nativeFetch = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.includes('output-failure-image.png')) {
          return Promise.resolve(new Response('missing image', { status: 404 }));
        }
        if (url.includes('output-cancel-image.png')) {
          state.__outputFetchStarted = true;
          return new Promise<Response>((_resolve, reject) => {
            const signal = init?.signal;
            if (!signal) return;
            const abort = () => {
              state.__outputFetchAborted = true;
              reject(new DOMException('Canceled.', 'AbortError'));
            };
            if (signal.aborted) abort();
            else signal.addEventListener('abort', abort, { once: true });
          });
        }
        return nativeFetch(input, init);
      };
    });
    await page.evaluate(() => {
      const firstStep = document.querySelector<HTMLElement>(
        'main.recipes-main .recipe-instruction-list > li',
      );
      if (!firstStep) throw new Error('Expected the first instruction to be available.');
      const state = window as Window & {
        __outputFetchAborted?: boolean;
        __outputFetchStarted?: boolean;
      };
      state.__outputFetchAborted = false;
      state.__outputFetchStarted = false;
      const image = document.createElement('img');
      image.className = 'recipe-instruction-photo';
      image.dataset.outputTestImage = 'true';
      image.src = new URL('/output-failure-image.png', window.location.origin).href;
      firstStep.append(image);
    });

    const outputButton = publicOutputTrigger(page);
    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Download PDF' }).click();
    await expect(page.locator('.recipe-output-feedback-error')).toContainText(
      'An instruction photo could not be loaded. Check the connection and retry.',
    );

    await page.locator('[data-output-test-image="true"]').evaluate((image) => image.remove());
    const retryDownload = page.waitForEvent('download');
    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Download PDF' }).click();
    await expect(page.locator('.recipe-output-feedback-success')).toHaveText(
      'PDF download started.',
    );
    await retryDownload;

    await page.evaluate(() => {
      const firstStep = document.querySelector<HTMLElement>(
        'main.recipes-main .recipe-instruction-list > li',
      );
      if (!firstStep) throw new Error('Expected the first instruction to be available.');
      const image = document.createElement('img');
      image.className = 'recipe-instruction-photo';
      image.dataset.outputTestImage = 'true';
      image.src = new URL('/output-cancel-image.png', window.location.origin).href;
      firstStep.append(image);
    });
    const downloadCountBeforeCancel = downloadCount;
    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Download PDF' }).click();
    await page.waitForFunction(() => {
      const state = window as Window & { __outputFetchStarted?: boolean };
      return state.__outputFetchStarted;
    });
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('.recipe-output-feedback-cancelled')).toHaveText(
      'Output generation canceled.',
    );
    await page.waitForFunction(() => {
      const state = window as Window & { __outputFetchAborted?: boolean };
      return state.__outputFetchAborted;
    });
    expect(downloadCount).toBe(downloadCountBeforeCancel);

    await page.evaluate(() => {
      const state = window as Window & {
        __outputFetchAborted?: boolean;
        __outputFetchStarted?: boolean;
      };
      state.__outputFetchAborted = false;
      state.__outputFetchStarted = false;
      window.addEventListener(
        'pagehide',
        () =>
          window.sessionStorage.setItem(
            'recipe-output-aborted-on-navigation',
            String(state.__outputFetchAborted),
          ),
        { once: true },
      );
    });
    const downloadCountBeforeNavigation = downloadCount;
    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Download PDF' }).click();
    await page.waitForFunction(() => {
      const state = window as Window & { __outputFetchStarted?: boolean };
      return state.__outputFetchStarted;
    });
    await page.goto('/');
    expect(
      await page.evaluate(() =>
        window.sessionStorage.getItem('recipe-output-aborted-on-navigation'),
      ),
    ).toBe('true');
    expect(downloadCount).toBe(downloadCountBeforeNavigation);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('public outputs omit private Rating and marker data @e2e', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const recipe = await createRecipe(request, config, user, 'Public signal output');
    const signalUpdate = await request.patch(
      `${config.apiUrl}/rest/v1/recipes?id=eq.${recipe.id}&account_id=eq.${user.id}`,
      {
        headers: serviceHeaders(config),
        data: { state: 'tried', score: -5, is_starred: true, is_hearted: true },
      },
    );
    expect(signalUpdate.ok(), await signalUpdate.text()).toBeTruthy();

    const publicId = await getPublicId(request, config, recipe.id);
    await page.goto(`/r/${publicId}`);
    await expect(page.getByRole('heading', { name: 'Public signal output' })).toBeVisible();
    await expect(
      page.locator(
        '.recipe-detail-score, .recipe-marker-actions, [data-marker="star"], [data-marker="heart"]',
      ),
    ).toHaveCount(0);
    await expect(page.locator('.recipe-public-main')).not.toContainText(/\b-5\b/u);

    const outputButton = publicOutputTrigger(page);
    if (testInfo.project.name !== 'Fold 6') {
      const htmlDownloadPromise = page.waitForEvent('download');
      await outputButton.click();
      await page.getByRole('menuitem', { name: 'Download HTML' }).click();
      const htmlDownload = await htmlDownloadPromise;
      const htmlPath = await htmlDownload.path();
      if (!htmlPath) throw new Error('Expected the public HTML output to have a file path.');
      const html = await readFile(htmlPath, 'utf8');
      expect(html).not.toContain('>-5</');

      const standalonePage = await page.context().newPage();
      try {
        await standalonePage.setContent(html);
        await expect(
          standalonePage.locator(
            '.recipe-public-main .recipe-detail-score, .recipe-public-main .recipe-marker-actions, .recipe-public-main [data-marker="star"], .recipe-public-main [data-marker="heart"]',
          ),
        ).toHaveCount(0);
        await expect(standalonePage.locator('.recipe-public-main')).not.toContainText(/\b-5\b/u);
      } finally {
        await standalonePage.close();
      }

      const pngDownloadPromise = page.waitForEvent('download');
      await outputButton.click();
      await page.getByRole('menuitem', { name: 'Download PNG' }).click();
      const pngDownload = await pngDownloadPromise;
      const pngPath = await pngDownload.path();
      if (!pngPath) throw new Error('Expected the public PNG output to have a file path.');
      expect((await sharp(await readFile(pngPath)).metadata()).format).toBe('png');

      const pdfDownloadPromise = page.waitForEvent('download');
      await outputButton.click();
      await page.getByRole('menuitem', { name: 'Download PDF' }).click();
      const pdfDownload = await pdfDownloadPromise;
      const pdfPath = await pdfDownload.path();
      if (!pdfPath) throw new Error('Expected the public PDF output to have a file path.');
      const downloadedPdf = await inspectPrintedRecipePdf(await readFile(pdfPath));
      expect(downloadedPdf.text).not.toContain('-5');
      expect(downloadedPdf.text).not.toContain('Star recipe');
      expect(downloadedPdf.text).not.toContain('Heart recipe');
    }

    const printedPdf = await inspectPrintedRecipePdf(await page.pdf({ preferCSSPageSize: true }));
    expect(printedPdf.text).not.toMatch(/\b-5\b/u);
    expect(printedPdf.text).not.toContain('Star recipe');
    expect(printedPdf.text).not.toContain('Heart recipe');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Guest public recipes do not expose private measure equivalents @e2e', async ({
  browser,
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const ingredientName = `Public equivalent projection ${randomUUID()}`;
  let guestPage: Page | null = null;

  try {
    const picklistsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_values?select=id,display_value&account_id=eq.${user.id}&category=eq.informal_unit&value=eq.Bunch`,
      { headers: ownerHeaders(config, user) },
    );
    expect(picklistsResponse.ok(), await picklistsResponse.text()).toBeTruthy();
    const [bunch] = (await picklistsResponse.json()) as {
      id: string;
      display_value: string;
    }[];
    expect(bunch?.id).toBeTruthy();

    const revisionResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredient_catalog_revisions?select=revision&account_id=eq.${user.id}`,
      { headers: ownerHeaders(config, user) },
    );
    expect(revisionResponse.ok(), await revisionResponse.text()).toBeTruthy();
    const [catalogRevision] = (await revisionResponse.json()) as { revision: number }[];
    expect(catalogRevision?.revision).toBeTruthy();

    const addIngredient = await request.post(
      `${config.apiUrl}/rest/v1/rpc/manage_ingredient_catalog`,
      {
        headers: ownerHeaders(config, user),
        data: {
          p_action: 'add',
          p_expected_revision: catalogRevision.revision,
          p_name: ingredientName,
        },
      },
    );
    expect(addIngredient.ok(), await addIngredient.text()).toBeTruthy();
    const ingredientResponse = await request.get(
      `${config.apiUrl}/rest/v1/ingredients?select=id,name&account_id=eq.${user.id}`,
      { headers: ownerHeaders(config, user) },
    );
    expect(ingredientResponse.ok(), await ingredientResponse.text()).toBeTruthy();
    const ingredients = (await ingredientResponse.json()) as { id: string; name: string }[];
    const ingredient = ingredients.find(
      (row) => row.name.toLocaleLowerCase() === ingredientName.toLocaleLowerCase(),
    );
    if (!ingredient?.id) throw new Error('Expected the new ingredient to be returned.');

    await signIn(page, user);
    await page.goto('/settings');
    await page.getByRole('tab', { name: 'Recipe data' }).click();
    const ingredientSection = page.getByRole('region', { name: 'Ingredients' });
    await ingredientSection.getByRole('button', { name: 'Ingredients', exact: true }).click();
    await ingredientSection
      .getByRole('button', { name: `Measure equivalent for ${ingredientName}` })
      .click();
    const equivalentDialog = page.locator('dialog').filter({ hasText: 'Average measures' });
    await equivalentDialog.getByRole('combobox', { name: 'Recipe measurement' }).click();
    await page.getByRole('option', { name: 'Things', exact: true }).click();
    await equivalentDialog.getByRole('combobox', { name: 'Things unit' }).click();
    await page.getByRole('option', { name: 'Bunch', exact: true }).click();
    await equivalentDialog.getByLabel('Average volume amount').fill('43.21');
    await equivalentDialog.getByLabel('Average weight amount').fill('31586.51');
    await expect(equivalentDialog.getByLabel('Average volume amount')).not.toHaveAttribute(
      'readonly',
    );
    await expect(equivalentDialog.getByLabel('Average weight amount')).not.toHaveAttribute(
      'readonly',
    );
    await equivalentDialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(ingredientSection.getByRole('status')).toHaveText('Measure equivalent saved.');

    const ingredientRowId = randomUUID();
    const recipe = await createRecipe(
      request,
      config,
      user,
      'Private equivalents stay private',
      undefined,
      true,
      [
        {
          recipe_ingredient_id: ingredientRowId,
          ingredient_id: ingredient.id,
          ingredient_name: null,
          is_main: true,
          detail: '',
          preparation: '',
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
    );
    const publicId = await getPublicId(request, config, recipe.id);

    const publicResponse = await request.get(`/r/${publicId}`);
    expect(publicResponse.status()).toBe(200);
    const publicHtml = await publicResponse.text();
    expect(publicHtml).not.toContain('43.21');
    expect(publicHtml).not.toContain('31586.51');

    guestPage = await browser.newPage({ viewport: page.viewportSize() ?? undefined });
    await guestPage.goto(`/r/${publicId}`);
    await expect(
      guestPage.getByRole('heading', { name: 'Private equivalents stay private' }),
    ).toBeVisible();
    const publicIngredient = guestPage
      .locator('.recipe-ingredient-list li, .recipe-ingredient-first-table tbody tr')
      .filter({ hasText: ingredientName })
      .first();
    await expect(publicIngredient).toContainText('1');
    await expect(publicIngredient).toContainText('bunch');
    await expect(publicIngredient).not.toContainText('43.21');
    await expect(publicIngredient).not.toContainText('31586.51');
    await expect(publicIngredient).not.toContainText('cup');
    await expect(guestPage.getByRole('combobox', { name: /quantity measure/i })).toHaveCount(0);
  } finally {
    await guestPage?.close();
    await deleteTestUser(request, user);
  }
});

test('private recipe details align with the reader below a photo @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const recipe = await createRecipe(
      request,
      config,
      user,
      'Photo summary details alignment',
      undefined,
      true,
      [],
      '',
      '',
      undefined,
      false,
    );
    await signIn(page, user);
    await page.goto(`/recipes/${recipe.id}/edit`);
    await page.getByRole('button', { name: 'Manage recipe photos' }).click();
    const photoDialog = page.getByRole('dialog', { name: 'Manage recipe photos' });
    await photoDialog.getByLabel('Upload from device').setInputFiles({
      name: 'private-summary-layout.png',
      mimeType: 'image/png',
      buffer: await sharp({
        create: {
          width: 120,
          height: 90,
          channels: 3,
          background: { r: 126, g: 154, b: 116 },
        },
      })
        .png()
        .toBuffer(),
    });
    await expect(photoDialog.locator('.recipe-photo-grid-item')).toHaveCount(1);
    await photoDialog.getByRole('button', { name: 'Done', exact: true }).click();
    await page.goto(`/recipes/${recipe.id}`);
    await expect(page.locator('.recipe-photo-feature-image')).toBeVisible();
    await expect(page.locator('.recipe-reading-layout')).toBeVisible();

    await page.setViewportSize({ width: 1600, height: 1000 });
    const [headingBounds, galleryBounds, detailsBounds, readerBounds] = await Promise.all([
      page.locator('.recipe-detail-heading').boundingBox(),
      page.locator('.recipe-photo-gallery').boundingBox(),
      page
        .locator('.recipe-summary-layout-with-detail-heading > .recipe-detail-section')
        .boundingBox(),
      page.locator('.recipe-reading-layout').boundingBox(),
    ]);
    if (!headingBounds || !galleryBounds || !detailsBounds || !readerBounds) {
      throw new Error('Expected the desktop recipe summary and reader to have layout bounds.');
    }
    expect(detailsBounds.x).toBeCloseTo(readerBounds.x, 1);
    expect(detailsBounds.x + detailsBounds.width).toBeCloseTo(
      readerBounds.x + readerBounds.width,
      1,
    );
    expect(detailsBounds.y).toBeCloseTo(
      Math.max(headingBounds.y + headingBounds.height, galleryBounds.y + galleryBounds.height) + 8,
      0,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    const [mobileDetailsBounds, mobileGalleryBounds, mobileReaderBounds] = await Promise.all([
      page
        .locator('.recipe-summary-layout-with-detail-heading > .recipe-detail-section')
        .boundingBox(),
      page.locator('.recipe-photo-gallery').boundingBox(),
      page.locator('.recipe-reading-layout').boundingBox(),
    ]);
    if (!mobileDetailsBounds || !mobileGalleryBounds || !mobileReaderBounds) {
      throw new Error('Expected the mobile recipe summary and reader to have layout bounds.');
    }
    expect(mobileDetailsBounds.x).toBeCloseTo(mobileReaderBounds.x, 1);
    expect(mobileDetailsBounds.y).toBeGreaterThan(mobileGalleryBounds.y);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('a guest can scale, switch units, and print the public recipe @e2e', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const carrotRowId = randomUUID();
  let publicId: string | null = null;

  try {
    const recipe = await createRecipe(
      request,
      config,
      user,
      'Public cooking view',
      undefined,
      true,
      [
        {
          recipe_ingredient_id: carrotRowId,
          ingredient_id: null,
          ingredient_name: 'Carrot',
          is_main: false,
          detail: '',
          preparation: 'cubed',
          portion_one_ratio: 0.25,
          size_value: 1.25,
          size_unit: 'in',
          measurements: [
            {
              measurement_type: 'count',
              amount_min: 4,
              amount_max: null,
              unit_code: null,
              picklist_value_id: null,
            },
          ],
        },
      ],
      ' Bake at F!350 for =45m=.',
      ' Bake at 350°F for 45m.',
      { quantity: 3, thing: 'baby cakes' },
    );
    publicId = await getPublicId(request, config, recipe.id);
    const carrotUpdate = await request.patch(
      `${config.apiUrl}/rest/v1/recipe_ingredients?id=eq.${carrotRowId}`,
      {
        headers: serviceHeaders(config),
        data: { portion_one_ratio: 0.25, size_value: 1.25, size_unit: 'in' },
      },
    );
    expect(carrotUpdate.ok(), await carrotUpdate.text()).toBeTruthy();

    await signIn(page, user);
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await page.goto(`/recipes/${recipe.id}`);
    await expect(page.getByRole('heading', { name: 'Public cooking view' })).toBeVisible();
    const privateCarrot = page
      .locator('.recipe-ingredient-list li, .recipe-ingredient-table tbody tr')
      .filter({ hasText: 'Carrot' })
      .first();
    await expect(privateCarrot).toContainText('divided');
    await expect(privateCarrot).toContainText('1 : 3');
    await page.getByRole('link', { name: 'Edit' }).click();
    await expect(page).toHaveURL(`/recipes/${recipe.id}/edit`);
    await expect(page.getByLabel('Makes quantity')).toHaveValue('3');
    await expect(page.getByLabel('Makes thing')).toHaveValue('baby cakes');
    await page.getByRole('button', { name: 'Manage recipe photos' }).click();
    const photoDialog = page.getByRole('dialog', { name: 'Manage recipe photos' });
    const photoPattern = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="900"><rect width="2400" height="900" fill="#68a07f"/><rect width="300" height="900" fill="#df321d"/><rect x="2100" width="300" height="900" fill="#2668dc"/></svg>',
    );
    const photoBuffer = await sharp(photoPattern).png().toBuffer();
    await photoDialog.getByLabel('Upload from device').setInputFiles({
      name: 'public-recipe-photo.png',
      mimeType: 'image/png',
      buffer: photoBuffer,
    });
    await expect(photoDialog.locator('.recipe-photo-grid-item')).toHaveCount(1);
    await photoDialog.getByRole('button', { name: 'Adjust framing for photo 1' }).click();
    await page.getByRole('combobox', { name: 'Aspect ratio' }).click();
    await page.getByRole('option', { name: '4:3' }).click();
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(photoDialog.locator('.media-manager-status:visible')).toHaveText(
      'Photo framing saved.',
    );
    const framedPhotoResponse = await request.get(
      `${config.apiUrl}/rest/v1/media_assets?select=crop,width,height,display_width,display_height,full_path,source_full_path&recipe_id=eq.${recipe.id}&status=eq.ready`,
      { headers: ownerHeaders(config, user) },
    );
    expect(framedPhotoResponse.ok(), await framedPhotoResponse.text()).toBeTruthy();
    const [framedPhoto] = (await framedPhotoResponse.json()) as {
      crop: { left: number; top: number; width: number; height: number } | null;
      width: number;
      height: number;
      display_width: number;
      display_height: number;
      full_path: string;
      source_full_path: string;
    }[];
    const savedCrop = framedPhoto.crop;
    expect(savedCrop).not.toBeNull();
    if (!savedCrop) throw new Error('Expected saved public recipe framing.');
    expect(framedPhoto.full_path).not.toBe(framedPhoto.source_full_path);
    const savedCropAspectRatio =
      (savedCrop.width * framedPhoto.width) / (savedCrop.height * framedPhoto.height);
    expect(savedCrop.left).toBeGreaterThan(300 / 2400);
    expect(savedCrop.left + savedCrop.width).toBeLessThan(2100 / 2400);
    await photoDialog.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('link', { name: 'Back to view' }).click();
    await expect(page).toHaveURL(`/recipes/${recipe.id}`);
    const cachedGalleryImage = page.locator('.recipe-photo-feature-image');
    await expect(cachedGalleryImage).toBeVisible();
    expect(await cachedGalleryImage.evaluate((image) => image.tagName)).toBe('IMG');
    await expect(cachedGalleryImage).toHaveAttribute('width', String(framedPhoto.display_width));
    await expect(cachedGalleryImage).toHaveAttribute('height', String(framedPhoto.display_height));
    const galleryBounds = await cachedGalleryImage.boundingBox();
    expect(galleryBounds).not.toBeNull();
    if (!galleryBounds) throw new Error('Expected the cropped gallery image to have bounds.');
    expect(galleryBounds.width / galleryBounds.height).toBeCloseTo(savedCropAspectRatio, 2);
    await page.getByRole('link', { name: 'Edit' }).click();
    await expect(page).toHaveURL(`/recipes/${recipe.id}/edit`);
    const instruction = page.getByRole('textbox', { name: 'Instruction step 1' });
    await instruction.focus();
    await instruction.evaluate((element) => {
      if (!(element instanceof HTMLTextAreaElement)) {
        throw new Error('Expected the instruction editor to be a textarea.');
      }
      const position = element.value.indexOf(' into batter');
      if (position < 0) throw new Error('Expected the instruction to contain batter text.');
      element.setSelectionRange(position, position);
    });
    await instruction.press('Shift+Enter');
    await instruction.pressSequentially('+p');
    await page
      .getByRole('button', { name: /^Insert photo \d{2}$/u })
      .first()
      .click();
    await expect(instruction).toHaveValue(/\+photo\d{2}/u);
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page).toHaveURL(`/recipes/${recipe.id}`);
    const savedStepsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_steps?select=content_markdown&recipe_id=eq.${recipe.id}`,
      { headers: ownerHeaders(config, user) },
    );
    expect(savedStepsResponse.ok(), await savedStepsResponse.text()).toBeTruthy();
    const savedSteps = (await savedStepsResponse.json()) as { content_markdown: string }[];
    expect(savedSteps.some((step) => step.content_markdown.includes('[[photo:'))).toBe(true);
    const privateGalleryImage = page.locator('.recipe-photo-feature-image');
    await expect(privateGalleryImage).toBeVisible();
    await expect(privateGalleryImage).toHaveAttribute('width', String(framedPhoto.display_width));
    await expect(privateGalleryImage).toHaveAttribute('height', String(framedPhoto.display_height));
    await expectRenderedCenterCrop(privateGalleryImage);
    await page.setViewportSize({ width: 1600, height: 1000 });
    const [
      privateMainBounds,
      privateHeadingBounds,
      privateTitleBounds,
      privateTitleTextBounds,
      privateActionsBounds,
      privateSummaryBounds,
      privateReaderBounds,
      privateDetailsBounds,
      privateGalleryBounds,
    ] = await Promise.all([
      page.locator('main.recipes-main').boundingBox(),
      page.locator('.recipe-detail-heading').boundingBox(),
      page.locator('.recipe-detail-title').boundingBox(),
      page.locator('.recipe-detail-title-row h1').boundingBox(),
      page.locator('.recipe-detail-heading-actions').boundingBox(),
      page.locator('.recipe-summary-layout').boundingBox(),
      page.locator('.recipe-reading-layout').boundingBox(),
      page
        .locator('.recipe-summary-layout-with-detail-heading > .recipe-detail-section')
        .boundingBox(),
      page
        .locator('.recipe-summary-layout-with-detail-heading > .recipe-photo-gallery')
        .boundingBox(),
    ]);
    if (
      !privateMainBounds ||
      !privateHeadingBounds ||
      !privateTitleBounds ||
      !privateTitleTextBounds ||
      !privateActionsBounds ||
      !privateSummaryBounds ||
      !privateReaderBounds ||
      !privateDetailsBounds ||
      !privateGalleryBounds
    ) {
      throw new Error('Expected private recipe content sections to have layout boxes.');
    }
    for (const bounds of [privateSummaryBounds, privateReaderBounds]) {
      expect(bounds.x).toBeCloseTo(privateMainBounds.x, 1);
      expect(bounds.x + bounds.width).toBeCloseTo(privateMainBounds.x + privateMainBounds.width, 1);
    }
    expect(privateGalleryBounds.x).toBeCloseTo(privateMainBounds.x, 1);
    const privateBreadcrumbBounds = await page
      .getByRole('navigation', { name: 'Breadcrumb' })
      .boundingBox();
    const privateFirstMarkerBounds = await page
      .locator('.recipe-detail-heading-actions .recipe-marker-toggle')
      .first()
      .boundingBox();
    expect(privateBreadcrumbBounds).not.toBeNull();
    expect(privateFirstMarkerBounds).not.toBeNull();
    if (!privateBreadcrumbBounds || !privateFirstMarkerBounds) {
      throw new Error('Expected private breadcrumb and marker geometry.');
    }
    expect(privateBreadcrumbBounds.y + privateBreadcrumbBounds.height).toBeLessThanOrEqual(
      privateTitleTextBounds.y,
    );
    expect(privateFirstMarkerBounds.y).toBeLessThan(
      privateTitleTextBounds.y + privateTitleTextBounds.height,
    );
    expect(privateFirstMarkerBounds.y + privateFirstMarkerBounds.height).toBeGreaterThan(
      privateTitleTextBounds.y,
    );
    expect(privateActionsBounds.x).toBeGreaterThanOrEqual(
      privateTitleBounds.x + privateTitleBounds.width,
    );
    expect(privateReaderBounds.x).toBeCloseTo(privateDetailsBounds.x, 1);
    expect(privateReaderBounds.x + privateReaderBounds.width).toBeCloseTo(
      privateDetailsBounds.x + privateDetailsBounds.width,
      1,
    );
    const privateFirstRowBottom = Math.max(
      privateHeadingBounds.y + privateHeadingBounds.height,
      privateGalleryBounds.y + privateGalleryBounds.height,
    );
    expect(Math.abs(privateDetailsBounds.y - privateFirstRowBottom - 8)).toBeLessThanOrEqual(1);
    expect(privateGalleryBounds.x + privateGalleryBounds.width + 32).toBeLessThanOrEqual(
      privateHeadingBounds.x + 1,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    const [mobileHeadingBounds, mobileGalleryBounds, mobileDetailsBounds] = await Promise.all([
      page.locator('.recipe-detail-heading').boundingBox(),
      page
        .locator('.recipe-summary-layout-with-detail-heading > .recipe-photo-gallery')
        .boundingBox(),
      page
        .locator('.recipe-summary-layout-with-detail-heading > .recipe-detail-section')
        .boundingBox(),
    ]);
    if (!mobileHeadingBounds || !mobileGalleryBounds || !mobileDetailsBounds) {
      throw new Error('Expected the mobile recipe summary to have layout boxes.');
    }
    expect(mobileGalleryBounds.y).toBeGreaterThan(mobileHeadingBounds.y);
    expect(mobileDetailsBounds.y).toBeGreaterThan(mobileGalleryBounds.y);
    expect(
      Math.abs(mobileDetailsBounds.y - (mobileGalleryBounds.y + mobileGalleryBounds.height) - 16),
    ).toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 1600, height: 1000 });
    const privateDefaultPdf = await inspectPrintedRecipePdf(
      await page.pdf({ preferCSSPageSize: true }),
    );
    expect(privateDefaultPdf.width).toBeGreaterThan(privateDefaultPdf.height);
    expect(privateDefaultPdf.imageOperations).toBe(1);
    expect(privateDefaultPdf.text).toContain('divided');
    expect(privateDefaultPdf.text).toContain('1 : 3');
    for (const { x, width, text } of privateDefaultPdf.textBounds.filter(
      ({ text }) => text.trim().length > 0,
    )) {
      expect(
        x,
        `Printed text "${text}" should stay inside the left page margin.`,
      ).toBeGreaterThanOrEqual(17);
      expect(
        x + width,
        `Printed text "${text}" should stay inside the right page margin.`,
      ).toBeLessThanOrEqual(privateDefaultPdf.width - 17);
    }
    const printedPageNumber = privateDefaultPdf.textBounds.find(({ text }) =>
      /^Page \d+ of \d+$/u.test(text),
    );
    if (!printedPageNumber) throw new Error('Expected the printed page number to be visible.');
    expect(printedPageNumber.x + printedPageNumber.width).toBeLessThanOrEqual(
      privateDefaultPdf.width - 17,
    );
    const printedTitle = privateDefaultPdf.textBounds.find(({ text }) =>
      text.includes('Public cooking view'),
    );
    expect(printedTitle?.x).toBeCloseTo(18, 0);
    const printedMetadata = privateDefaultPdf.textBounds.find(({ text }) => text === 'State');
    expect(printedMetadata?.x).toBeCloseTo(18, 0);
    const printedIngredients = privateDefaultPdf.textBounds.find(
      ({ text }) => text === 'Ingredients',
    );
    expect(printedIngredients?.x).toBeCloseTo(18, 0);

    await page.goto('/settings');
    await page
      .getByRole('checkbox', {
        name: 'Omit instruction photos in print and downloads',
      })
      .check();
    await expect(page.getByRole('status')).toHaveText('Saved.');
    await page.goto(`/recipes/${recipe.id}`);
    const privateInstructionPhoto = page.locator('.recipe-instruction-photo');
    await expect(privateGalleryImage).toBeVisible();
    await expect(privateInstructionPhoto).toBeVisible();
    const privateNoPhotosPdf = await inspectPrintedRecipePdf(
      await page.pdf({ preferCSSPageSize: true }),
    );
    expect(privateNoPhotosPdf.width).toBeGreaterThan(privateNoPhotosPdf.height);
    expect(privateNoPhotosPdf.imageOperations).toBe(0);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.recipe-photo-gallery')).toBeHidden();
    await expect(privateInstructionPhoto).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
    await expect(privateGalleryImage).toBeVisible();
    await expect(privateInstructionPhoto).toBeVisible();

    await page.goto(`/recipes/${recipe.id}/edit`);
    await page.getByRole('button', { name: 'Manage recipe photos' }).click();
    const publicPhotoDialog = page.getByRole('dialog', { name: 'Manage recipe photos' });
    await publicPhotoDialog.getByLabel('Upload from device').setInputFiles({
      name: 'public-recipe-photo-2.png',
      mimeType: 'image/png',
      buffer: photoBuffer,
    });
    await expect(publicPhotoDialog.locator('.recipe-photo-grid-item')).toHaveCount(2);
    await publicPhotoDialog.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('link', { name: 'Back to view' }).click();
    await expect(page).toHaveURL(`/recipes/${recipe.id}`);

    await page.goto(`/r/${publicId}`);
    const outputButton = page.getByRole('button', {
      name: /^(?:Print & )?Download$/u,
    });
    await expect(
      page.getByRole('heading', {
        name: 'Public cooking view - serves 4 · Makes 3 baby cakes',
      }),
    ).toBeVisible();
    await expect(page).toHaveTitle('Recipe Box - Public cooking view');
    await expect(page.locator('.recipe-public-makes-inline')).toContainText('Makes 3 baby cakes');
    await expect(page.locator('.recipe-public-serves-inline')).toHaveCSS('font-size', '16px');
    await expect(page.locator('.recipe-public-serves-inline')).toHaveCSS('font-weight', '400');
    const publicCarrot = page
      .locator('.recipe-ingredient-list li, .recipe-ingredient-first-table tbody tr')
      .filter({ hasText: 'Carrot' })
      .first();
    await expect(publicCarrot).toContainText('divided');
    await expect(publicCarrot).toContainText('1 : 3');
    const publicScaleButton = page.getByRole('button', { name: 'Scale recipe' });
    await publicScaleButton.click();
    const publicScalePane = page.getByRole('dialog', { name: 'Scale recipe' });
    await publicScalePane.getByLabel('To').fill('8');
    await publicScalePane.getByRole('button', { name: 'Submit' }).click();
    await expect(page.locator('.recipe-public-makes-inline')).toContainText('Makes 6 baby cakes');
    await publicScaleButton.click();
    await publicScalePane.getByRole('button', { name: 'Reset' }).click();
    await expect(page.locator('.recipe-public-makes-inline')).toContainText('Makes 3 baby cakes');
    await publicScaleButton.click();
    await expect(page.locator('.recipe-instruction-temperature')).toHaveText('350°F');
    await expect(page.getByText('Fold flour into batter.')).toBeVisible();
    const instructionPhoto = page.locator('.recipe-instruction-photo .framed-media-image');
    await expect(instructionPhoto).toBeVisible();
    await expect(instructionPhoto).toHaveAttribute('aria-hidden', 'true');
    const instructionPhotoBounds = await instructionPhoto.boundingBox();
    expect(instructionPhotoBounds).not.toBeNull();
    if (!instructionPhotoBounds) {
      throw new Error('Expected the cropped instruction photo to have bounds.');
    }
    expect(instructionPhotoBounds.width / instructionPhotoBounds.height).toBeCloseTo(
      savedCropAspectRatio,
      2,
    );
    await expectRenderedCenterCrop(instructionPhoto);
    await expect(instructionPhoto).toHaveAttribute('width', String(framedPhoto.display_width));
    await expect(instructionPhoto).toHaveAttribute('height', String(framedPhoto.display_height));
    const publicHtmlDownloadPromise = page.waitForEvent('download');
    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Download HTML' }).click();
    const publicHtmlDownload = await publicHtmlDownloadPromise;
    const publicHtmlPath = await publicHtmlDownload.path();
    if (!publicHtmlPath) throw new Error('Expected the public HTML download to have a file path.');
    const publicHtml = await readFile(publicHtmlPath, 'utf8');
    expect(publicHtml).toMatch(/<img[^>]+src="data:image\/[^;]+;base64,/u);
    expect(publicHtml).not.toContain('storage/v1/object/sign');
    expect(publicHtml).not.toContain('Private note sentinel');
    expect(publicHtml).toContain('recipe-public-makes-inline');
    expect(publicHtml).toContain('3 baby cakes');
    expect(publicHtml).toContain('divided');
    expect(publicHtml.replaceAll('<!-- -->', '')).toContain('1 : 3');

    const publicPngDownloadPromise = page.waitForEvent('download');
    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Download PNG' }).click();
    const publicPngDownload = await publicPngDownloadPromise;
    const publicPngPath = await publicPngDownload.path();
    if (!publicPngPath) throw new Error('Expected the public PNG download to have a file path.');
    const publicPng = await sharp(await readFile(publicPngPath)).metadata();
    expect(publicPng.format).toBe('png');
    expect(publicPng.width).toBe(3300);
    expect(publicPng.height).toBe(2550);

    const instructionViewer = page.locator('.image-viewer-dialog').nth(1);
    await instructionPhoto.click();
    await expect(instructionViewer).toHaveJSProperty('open', true);
    await expect(instructionViewer.locator('.image-viewer-full-image')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(instructionViewer).toHaveJSProperty('open', false);
    const embeddedPhotoBounds = await page.locator('.recipe-instruction-photo').boundingBox();
    const instructionBlockBounds = await page
      .locator('.recipe-instruction-with-photo')
      .boundingBox();
    const leadingInstructionBounds = await page
      .locator('.recipe-instruction-with-photo')
      .evaluate((element) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        let textNode = walker.nextNode();
        while (textNode) {
          const text = textNode.textContent ?? '';
          const start = text.indexOf('Fold');
          if (start >= 0) {
            const range = document.createRange();
            range.setStart(textNode, start);
            range.setEnd(textNode, start + 'Fold'.length);
            const bounds = range.getBoundingClientRect();
            return { y: bounds.y, right: bounds.right };
          }
          textNode = walker.nextNode();
        }
        throw new Error('Expected leading public instruction text.');
      });
    const followingInstructionBounds = await page
      .locator('.recipe-instruction-with-photo')
      .evaluate((element) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        let textNode = walker.nextNode();
        while (textNode) {
          const text = textNode.textContent ?? '';
          const start = text.indexOf('into batter.');
          if (start >= 0) {
            const range = document.createRange();
            range.setStart(textNode, start);
            range.setEnd(textNode, start + 'into batter.'.length);
            const bounds = range.getBoundingClientRect();
            return { y: bounds.y, right: bounds.right };
          }
          textNode = walker.nextNode();
        }
        throw new Error('Expected trailing public instruction text.');
      });
    if (!embeddedPhotoBounds || !instructionBlockBounds) {
      throw new Error('Expected the public instruction image and block to have layout boxes.');
    }
    const viewportWidth = page.viewportSize()?.width ?? 0;
    expect(embeddedPhotoBounds.width).toBeCloseTo(Math.min(200, instructionBlockBounds.width), 0);
    const photoMarginBottom = await page
      .locator('.recipe-instruction-photo')
      .evaluate((element) => Number.parseFloat(getComputedStyle(element).marginBottom));
    expect(photoMarginBottom).toBeGreaterThanOrEqual(96 / 25.4);
    if (viewportWidth <= 640) {
      expect(leadingInstructionBounds.y).toBeLessThan(embeddedPhotoBounds.y);
      expect(followingInstructionBounds.y).toBeGreaterThanOrEqual(
        embeddedPhotoBounds.y + embeddedPhotoBounds.height - 1,
      );
    } else {
      expect(leadingInstructionBounds.y).toBeLessThan(embeddedPhotoBounds.y);
      expect(leadingInstructionBounds.right).toBeLessThanOrEqual(embeddedPhotoBounds.x);
      expect(followingInstructionBounds.right).toBeLessThanOrEqual(embeddedPhotoBounds.x);
    }
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await expect(page.locator('.recipe-public-main')).toHaveCSS('padding-left', '96px');
    await expect(page.locator('.recipe-public-main')).toHaveCSS('padding-right', '96px');
    const settingsButton = page.getByRole('button', { name: 'Page settings' });
    await settingsButton.click();
    const noEmphasisToggle = page.getByRole('checkbox', { name: 'Use emphasis colors' });
    const noPhotosToggle = page.getByRole('checkbox', { name: 'Include instruction photos' });
    await expect(noEmphasisToggle).toBeChecked();
    await expect(noPhotosToggle).toBeChecked();
    await expect(instructionPhoto).toBeVisible();
    await page.keyboard.press('Escape');
    await page.emulateMedia({ media: 'print' });
    const publicDefaultPdf = await inspectPrintedRecipePdf(
      await page.pdf({ preferCSSPageSize: true }),
    );
    expect(publicDefaultPdf.width).toBeGreaterThan(publicDefaultPdf.height);
    expect(publicDefaultPdf.imageOperations).toBe(1);
    expect(publicDefaultPdf.text).toContain('Public cooking view');
    expect(publicDefaultPdf.text).toContain('divided');
    expect(publicDefaultPdf.text).toContain('1 : 3');
    expect(publicDefaultPdf.text).not.toContain('No instruction photos');
    await page.emulateMedia({ media: 'screen' });
    await settingsButton.click();
    await page.keyboard.press('Tab');
    await expect(noPhotosToggle).toBeFocused();
    expect(await noPhotosToggle.evaluate((element) => element.matches(':focus-visible'))).toBe(
      true,
    );
    await page.keyboard.press('Space');
    await expect(noPhotosToggle).not.toBeChecked();
    await expect(instructionPhoto).toBeHidden();
    await page.reload();
    await expect(page.locator('.image-viewer-dialog').first()).toHaveCount(1);
    await settingsButton.click();
    await expect(page.getByRole('checkbox', { name: 'Include instruction photos' })).toBeChecked();
    await expect(instructionPhoto).toBeVisible();
    await page.keyboard.press('Escape');
    const saveButton = page.getByRole('button', { name: 'Save to Recipe Tin' });
    await expect(saveButton).toBeVisible();
    const [titleBox, actionsBox, printBox, toggleBox] = await Promise.all([
      page.getByRole('heading', { name: 'Public cooking view - serves 4' }).boundingBox(),
      page.locator('.recipe-public-title-actions').boundingBox(),
      outputButton.boundingBox(),
      settingsButton.boundingBox(),
    ]);
    if (!titleBox || !actionsBox || !printBox || !toggleBox) {
      throw new Error('Expected the public title and actions to be visible.');
    }
    const saveBox = await saveButton.boundingBox();
    if (!saveBox) throw new Error('Expected the public save action to have bounds.');
    const getPublicContentRightEdge = () =>
      page.locator('.recipe-public-main').evaluate((main) => {
        const bounds = main.getBoundingClientRect();
        return bounds.right - Number.parseFloat(getComputedStyle(main).paddingRight);
      });
    expect(actionsBox.x + actionsBox.width).toBeCloseTo(await getPublicContentRightEdge(), 1);
    if ((page.viewportSize()?.width ?? 0) <= 640) {
      expect(actionsBox.width).toBe(96);
      expect(toggleBox.x + toggleBox.width).toBeCloseTo(actionsBox.x + actionsBox.width - 6, 1);
      expect(saveBox.x + saveBox.width).toBeLessThanOrEqual(printBox.x);
      expect(printBox.y).toBeCloseTo(saveBox.y, 0);
      expect(toggleBox.x).toBeCloseTo(printBox.x, 0);
      expect(toggleBox.y).toBeGreaterThan(saveBox.y);
      expect(printBox.width).toBe(36);
      expect(printBox.height).toBe(36);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
        .toBe(true);
    } else {
      if (!actionsBox) {
        throw new Error('Expected the desktop public title actions to have bounds.');
      }
      const desktopPrintBox = await page
        .getByRole('button', { name: 'Print', exact: true })
        .boundingBox();
      if (!desktopPrintBox) throw new Error('Expected the desktop print action to have bounds.');
      expect(saveBox.x + saveBox.width).toBeLessThanOrEqual(printBox.x);
      expect(printBox.x + printBox.width).toBeLessThanOrEqual(desktopPrintBox.x);
      expect(desktopPrintBox.y).toBeCloseTo(saveBox.y, 0);
      expect(printBox.y).toBeCloseTo(saveBox.y, 0);
      expect(toggleBox.x).toBeCloseTo(desktopPrintBox.x, 0);
      expect(toggleBox.y).toBeGreaterThan(saveBox.y);
      expect(toggleBox.x + toggleBox.width).toBeCloseTo(actionsBox.x + actionsBox.width, 1);
      expect(Math.max(titleBox.y, actionsBox.y)).toBeLessThan(
        Math.min(titleBox.y + titleBox.height, actionsBox.y + actionsBox.height),
      );
    }
    const originalViewport = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('.recipe-public-title-actions')).toHaveCSS(
      'grid-template-columns',
      '48px 48px',
    );
    const [narrowActionsBox, narrowPrintBox, narrowSaveBox, narrowToggleBox] = await Promise.all([
      page.locator('.recipe-public-title-actions').boundingBox(),
      outputButton.boundingBox(),
      saveButton.boundingBox(),
      settingsButton.boundingBox(),
    ]);
    if (!narrowActionsBox || !narrowPrintBox || !narrowSaveBox || !narrowToggleBox) {
      throw new Error('Expected the narrow public title and actions to be visible.');
    }
    expect(narrowActionsBox.width).toBe(96);
    expect(narrowActionsBox.x + narrowActionsBox.width).toBeCloseTo(
      await getPublicContentRightEdge(),
      1,
    );
    expect(narrowToggleBox.x + narrowToggleBox.width).toBeCloseTo(
      narrowActionsBox.x + narrowActionsBox.width - 6,
      1,
    );
    expect(narrowSaveBox.x + narrowSaveBox.width).toBeLessThanOrEqual(narrowPrintBox.x);
    expect(narrowPrintBox.y).toBeCloseTo(narrowSaveBox.y, 0);
    expect(narrowToggleBox.x).toBeCloseTo(narrowPrintBox.x, 0);
    expect(narrowToggleBox.y).toBeGreaterThan(narrowSaveBox.y);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    await page.setViewportSize({ width: 1600, height: 1000 });
    const [widePublicMain, widePublicReader] = await Promise.all([
      page.locator('.recipe-public-main').boundingBox(),
      page.locator('.recipe-reading-layout').boundingBox(),
    ]);
    if (!widePublicMain || !widePublicReader) {
      throw new Error('Expected the wide public recipe layout to have bounds.');
    }
    expect(widePublicMain.width).toBeCloseTo(1600, 0);
    expect(widePublicReader.width).toBeCloseTo(widePublicMain.width - 2 * 96, 0);
    expect(widePublicReader.x - widePublicMain.x).toBeCloseTo(96, 0);
    if (originalViewport) await page.setViewportSize(originalViewport);
    const emphasisTokens = [
      page.locator('.recipe-instruction-mention').first(),
      page.locator('.recipe-instruction-temperature').first(),
      page.locator('.recipe-instruction-duration').first(),
    ];
    await settingsButton.click();
    await expect(noEmphasisToggle).toBeChecked();
    for (const token of emphasisTokens) await expect(token).toBeVisible();
    const getEmphasisColors = () =>
      Promise.all(
        emphasisTokens.map((token) => token.evaluate((element) => getComputedStyle(element).color)),
      );
    const coloredTokenColors = await getEmphasisColors();
    expect(new Set(coloredTokenColors).size).toBe(3);
    const coloredTokenWeights = await Promise.all(
      emphasisTokens.map((token) =>
        token.evaluate((element) => getComputedStyle(element).fontWeight),
      ),
    );
    expect(coloredTokenWeights).toEqual(['700', '700', '700']);
    await noEmphasisToggle.uncheck();
    const neutralTokenStyles = await Promise.all(
      emphasisTokens.map((token) =>
        token.evaluate((element) => ({
          color: getComputedStyle(element).color,
          fontWeight: getComputedStyle(element).fontWeight,
          parentColor: element.parentElement ? getComputedStyle(element.parentElement).color : null,
          parentFontWeight: element.parentElement
            ? getComputedStyle(element.parentElement).fontWeight
            : null,
        })),
      ),
    );
    expect(
      neutralTokenStyles.every(
        ({ color, fontWeight, parentColor, parentFontWeight }) =>
          color === parentColor && fontWeight === parentFontWeight,
      ),
    ).toBe(true);
    await noEmphasisToggle.check();
    expect(await getEmphasisColors()).toEqual(coloredTokenColors);
    await noEmphasisToggle.uncheck();
    const summary = page.locator('.recipe-public-summary');
    await expect(summary).not.toContainText('serves 4');
    await expect(summary.getByRole('heading', { name: 'Time Breakdown' })).toBeVisible();
    await expect(summary.locator('.recipe-time-list')).toContainText('1 hr 5 min');
    await expect(summary.locator('.recipe-time-list')).toContainText('2 hr 30 min');
    const timeList = summary.locator('.recipe-time-list');
    const totalTimeEntry = timeList.locator('.recipe-total-time');
    await expect(timeList.locator('dt').first()).toHaveText('Total time');
    const summaryViewport = page.viewportSize();
    await page.setViewportSize({ width: 1280, height: 900 });
    expect(
      await totalTimeEntry.evaluate((element) => getComputedStyle(element, '::after').display),
    ).toBe('block');
    const publicDividerGeometry = await totalTimeEntry.evaluate((element) => {
      const next = element.nextElementSibling;
      if (!next) return null;

      const bounds = element.getBoundingClientRect();
      const nextBounds = next.getBoundingClientRect();
      const style = getComputedStyle(element, '::after');
      const paddingRight = Number.parseFloat(getComputedStyle(element).paddingRight);
      const dividerCenter =
        bounds.right - Number.parseFloat(style.right) - Number.parseFloat(style.width) / 2;
      const fieldGapCenter = (bounds.right - paddingRight + nextBounds.left) / 2;
      return { dividerCenter, fieldGapCenter };
    });
    expect(publicDividerGeometry).not.toBeNull();
    if (!publicDividerGeometry) {
      throw new Error('Expected the public Total Time divider to have a following component time.');
    }
    expect(
      Math.abs(publicDividerGeometry.dividerCenter - publicDividerGeometry.fieldGapCenter),
    ).toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(totalTimeEntry).toHaveCSS('flex-basis', '100%');
    expect(
      await totalTimeEntry.evaluate((element) => getComputedStyle(element, '::after').display),
    ).toBe('none');
    const [publicTotalTimeBounds, publicFirstComponentBounds] = await Promise.all([
      totalTimeEntry.boundingBox(),
      timeList.locator('> div').nth(1).boundingBox(),
    ]);
    expect(publicTotalTimeBounds).not.toBeNull();
    expect(publicFirstComponentBounds).not.toBeNull();
    if (publicTotalTimeBounds && publicFirstComponentBounds) {
      expect(publicFirstComponentBounds.y).toBeGreaterThanOrEqual(
        publicTotalTimeBounds.y + publicTotalTimeBounds.height,
      );
    }
    if (summaryViewport) await page.setViewportSize(summaryViewport);
    const publicGallery = page.locator('.recipe-public-overview-split .recipe-photo-gallery');
    const publicPhoto = publicGallery.locator('.recipe-photo-feature-image');
    await expect(publicPhoto).toBeVisible();
    await expect(publicGallery.locator('.recipe-photo-feature-image')).toHaveCount(1);
    await expect(publicGallery.locator('.recipe-photo-thumbnail-button')).toHaveCount(2);
    const firstPhotoThumbnail = publicGallery.getByRole('button', { name: 'Show photo 1' });
    const secondPhotoThumbnail = publicGallery.getByRole('button', { name: 'Show photo 2' });
    await expect(firstPhotoThumbnail).toHaveAttribute('aria-pressed', 'true');
    const primaryPhotoId = await publicPhoto.getAttribute('data-photo-id');
    if (!primaryPhotoId) throw new Error('Expected the public primary photo to have an id.');
    await secondPhotoThumbnail.click();
    await expect(secondPhotoThumbnail).toHaveAttribute('aria-pressed', 'true');
    await expect(publicPhoto).not.toHaveAttribute('data-photo-id', primaryPhotoId);
    const [summaryBox, ingredientsBox, galleryBox, photoBox] = await Promise.all([
      summary.boundingBox(),
      page.getByRole('region', { name: 'Ingredients', exact: true }).boundingBox(),
      publicGallery.boundingBox(),
      publicPhoto.boundingBox(),
    ]);
    if (!summaryBox || !ingredientsBox || !galleryBox || !photoBox) {
      throw new Error('Expected the public photo, summary, and ingredients to be visible.');
    }
    expect(summaryBox.y + summaryBox.height).toBeLessThan(ingredientsBox.y);
    await expect(page.locator('.recipe-ingredient-list, .recipe-ingredient-table')).toContainText(
      '250 ml',
    );
    await expect(page.locator('.recipe-ingredient-list, .recipe-ingredient-table')).toContainText(
      'pinch',
    );
    await expect(page.locator('.recipe-ingredient-list, .recipe-ingredient-table')).toContainText(
      'salt',
    );
    await expect(page.locator('.recipe-ingredient-list, .recipe-ingredient-table')).toContainText(
      'cubed 1 ¼"',
    );
    await expect(page.locator('.recipe-ingredient-list, .recipe-ingredient-table')).toContainText(
      '1 : 3',
    );
    expect(photoBox.width).toBeLessThanOrEqual(420);
    expect(photoBox.height).toBeLessThanOrEqual(281);
    if ((page.viewportSize()?.width ?? 0) > 760) {
      expect(galleryBox.x + galleryBox.width).toBeLessThan(summaryBox.x);
      expect(Math.abs(galleryBox.y - summaryBox.y)).toBeLessThanOrEqual(1);
    } else {
      expect(summaryBox.y).toBeGreaterThanOrEqual(galleryBox.y + galleryBox.height);
    }
    const publicGalleryViewer = page.locator('.image-viewer-dialog').first();
    await publicPhoto.click();
    await expect(publicGalleryViewer).toHaveJSProperty('open', true);
    const publicFullSizeImage = publicGalleryViewer.locator('.image-viewer-full-image');
    await expect(publicFullSizeImage).toBeVisible();
    const publicImageBounds = await publicFullSizeImage.boundingBox();
    expect(publicImageBounds).not.toBeNull();
    if (!publicImageBounds) {
      throw new Error('Expected the public full-size photo to be visible.');
    }
    expect(publicImageBounds.width).toBeLessThanOrEqual(page.viewportSize()?.width ?? Infinity);
    expect(publicImageBounds.height).toBeLessThanOrEqual(page.viewportSize()?.height ?? Infinity);
    await publicGalleryViewer.getByRole('button', { name: 'Close image viewer' }).click();
    await expect(publicGalleryViewer).toHaveJSProperty('open', false);
    const publicPhotoUrl = await publicPhoto.getAttribute('src');
    if (!publicPhotoUrl) throw new Error('Expected the public photo to have an application URL.');
    expect(publicPhotoUrl).toContain(`/api/public-recipes/${publicId}/photos/`);
    expect(publicPhotoUrl).not.toContain('/storage/v1/object/');
    const recipeVersionResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=version&id=eq.${recipe.id}`,
      { headers: ownerHeaders(config, user) },
    );
    expect(recipeVersionResponse.ok(), await recipeVersionResponse.text()).toBeTruthy();
    const [currentRecipe] = (await recipeVersionResponse.json()) as Array<{ version: number }>;
    if (!currentRecipe) throw new Error('Expected the public recipe version.');
    const makePrivate = await request.post(`${config.apiUrl}/rest/v1/rpc/set_recipe_privacy`, {
      headers: ownerHeaders(config, user),
      data: {
        p_recipe_id: recipe.id,
        p_expected_version: currentRecipe.version,
        p_is_private: true,
      },
    });
    expect(makePrivate.ok(), await makePrivate.text()).toBeTruthy();
    const revokedPhoto = await request.get(new URL(publicPhotoUrl, page.url()).toString(), {
      timeout: 10_000,
    });
    expect(revokedPhoto.status()).toBe(404);
    expectNoStoreOrRevalidation(revokedPhoto.headers());
    expect((await revokedPhoto.body()).byteLength).toBe(0);
    const restorePublic = await request.post(`${config.apiUrl}/rest/v1/rpc/set_recipe_privacy`, {
      headers: ownerHeaders(config, user),
      data: {
        p_recipe_id: recipe.id,
        p_expected_version: currentRecipe.version + 1,
        p_is_private: false,
      },
    });
    expect(restorePublic.ok(), await restorePublic.text()).toBeTruthy();
    const galleryViewport = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    const [mobileGalleryBox, mobileSummaryBox] = await Promise.all([
      publicGallery.boundingBox(),
      summary.boundingBox(),
    ]);
    if (!mobileGalleryBox || !mobileSummaryBox) {
      throw new Error('Expected the mobile public gallery and summary to have bounds.');
    }
    expect(mobileSummaryBox.y).toBeGreaterThanOrEqual(mobileGalleryBox.y + mobileGalleryBox.height);
    if (galleryViewport) await page.setViewportSize(galleryViewport);

    await page.getByRole('button', { name: 'Scale recipe' }).focus();
    await page.keyboard.press('Enter');
    const scaleDialog = page.getByRole('dialog', { name: 'Scale recipe' });
    await scaleDialog.getByLabel('To').fill('8');
    await scaleDialog.getByRole('button', { name: 'Submit' }).click();
    const ingredientContent = page.locator('.recipe-ingredient-list, .recipe-ingredient-table');
    await expect(ingredientContent).toContainText('500 ml');

    await page.getByRole('combobox', { name: 'Change Flour volume unit' }).click();
    await page.getByRole('option', { name: 'TBSP' }).click();
    await expect(ingredientContent).toContainText('33.81 TBSP');

    await page.addInitScript(() => {
      window.print = () => {
        window.top?.document.documentElement.setAttribute('data-printed', 'true');
        window.dispatchEvent(new Event('afterprint'));
      };
    });
    await settingsButton.click();
    await noPhotosToggle.uncheck();
    await expect(instructionPhoto).toBeHidden();
    await requestPublicPrint(page);
    await expect(page.locator('html')).toHaveAttribute('data-printed', 'true');
    await page.emulateMedia({ media: 'print' });
    await expect(ingredientContent).toContainText('33.81 TBSP');
    await expect(summary.locator('.recipe-time-list')).toContainText('1 hr 5 min');
    await expect(summary.locator('.recipe-time-list')).toContainText('2 hr 30 min');
    await expect(outputButton).toBeHidden();
    await expect(settingsButton).toBeHidden();
    await expect(page.locator('.recipe-photo-gallery')).toBeHidden();
    await expect(instructionPhoto).toBeHidden();
    const printedTokenColors = await Promise.all(
      emphasisTokens.map((token) =>
        token.evaluate((element) => ({
          color: getComputedStyle(element).color,
          parentColor: element.parentElement ? getComputedStyle(element.parentElement).color : null,
        })),
      ),
    );
    expect(printedTokenColors.every(({ color, parentColor }) => color === parentColor)).toBe(true);
    await expect(ingredientContent).toContainText('cubed 1 ¼"');
    await expect(ingredientContent).toContainText('2 : 6');
    const publicNoPhotosPdf = await inspectPrintedRecipePdf(
      await page.pdf({ preferCSSPageSize: true }),
    );
    expect(publicNoPhotosPdf.width).toBeGreaterThan(publicNoPhotosPdf.height);
    expect(publicNoPhotosPdf.imageOperations).toBe(0);
    expect(publicNoPhotosPdf.text).toContain('33.81 TBSP');
    expect(publicNoPhotosPdf.text).not.toContain('No instruction photos');

    await page.emulateMedia({ media: 'screen' });
    const longRecipeName =
      'A very long recipe title that wraps across multiple lines on a narrow screen';
    const renameResponse = await request.patch(
      `${config.apiUrl}/rest/v1/recipes?id=eq.${recipe.id}`,
      { headers: serviceHeaders(config), data: { name: longRecipeName } },
    );
    expect(renameResponse.ok(), await renameResponse.text()).toBeTruthy();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/r/${publicId}`);
    await expect(publicOutputTrigger(page)).toHaveAccessibleName('Print & Download');
    const longTitle = page.getByRole('heading', { name: longRecipeName });
    const authorByline = page.getByText('By unknown author', { exact: true });
    const [
      longTitleBox,
      longTitleRowBox,
      longTitleActionsBox,
      longTitlePrintBox,
      longTitleSettingsBox,
    ] = await Promise.all([
      longTitle.boundingBox(),
      page.locator('.recipe-detail-title-row').boundingBox(),
      page.locator('.recipe-public-title-actions').boundingBox(),
      publicOutputTrigger(page).boundingBox(),
      page.getByRole('button', { name: 'Page settings' }).boundingBox(),
    ]);
    if (
      !longTitleBox ||
      !longTitleRowBox ||
      !longTitleActionsBox ||
      !longTitlePrintBox ||
      !longTitleSettingsBox
    ) {
      throw new Error('Expected the long public title and actions to have layout bounds.');
    }
    const bylineBox = await authorByline.boundingBox();
    if (!bylineBox) throw new Error('Expected the public author byline to have layout bounds.');
    expect(bylineBox.y).toBeGreaterThanOrEqual(longTitleBox.y + longTitleBox.height);
    expect(longTitleSettingsBox.x).toBeCloseTo(longTitlePrintBox.x, 0);
    expect(longTitleSettingsBox.y).toBeGreaterThan(longTitlePrintBox.y);
    expect(longTitleSettingsBox.x + longTitleSettingsBox.width).toBeCloseTo(
      longTitleActionsBox.x + longTitleActionsBox.width - 6,
      1,
    );
    expect(longTitleActionsBox.x + longTitleActionsBox.width).toBeCloseTo(
      await getPublicContentRightEdge(),
      1,
    );
    expect(longTitlePrintBox.width).toBeCloseTo(36, 0);
    expect(longTitlePrintBox.height).toBeCloseTo(36, 0);
    expect(longTitleSettingsBox.width).toBeCloseTo(36, 0);
    expect(longTitleSettingsBox.height).toBeCloseTo(36, 0);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
  } finally {
    await deleteTestUser(request, user);
    if (publicId) {
      await request.delete(
        `${config.apiUrl}/rest/v1/purged_recipe_public_ids?public_id=eq.${publicId}`,
        { headers: serviceHeaders(config) },
      );
    }
  }
});

test('the public recipe page has no automated accessibility violations @a11y', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  let publicId: string | null = null;

  try {
    const recipe = await createRecipe(request, config, user);
    publicId = await getPublicId(request, config, recipe.id);
    await page.goto(`/r/${publicId}`);
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveCount(0);

    const accessibilityScan = await new AxeBuilder({ page }).analyze();
    expect(accessibilityScan.violations).toEqual([]);
  } finally {
    await deleteTestUser(request, user);
    if (publicId) {
      await request.delete(
        `${config.apiUrl}/rest/v1/purged_recipe_public_ids?public_id=eq.${publicId}`,
        { headers: serviceHeaders(config) },
      );
    }
  }
});
