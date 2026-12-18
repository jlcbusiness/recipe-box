import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, test } from '@playwright/test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import sharp from 'sharp';
import {
  createTestUser,
  deleteTestUser,
  getLocalSupabaseConfig,
  type LocalSupabaseConfig,
  type TestUser,
} from '../support/local-supabase';

function requireValue<T>(value: T | null | undefined, label: string): T {
  if (value === null || value === undefined) throw new Error(`Expected ${label}.`);
  return value;
}

async function signIn(page: import('@playwright/test').Page, email: string, password: string) {
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/(?:app|recipes|publications(?:\/[0-9a-f-]+)?)(?:\?.*)?$/);
}

function relativeLuminance(color: string) {
  const channels = color
    .match(/\d+(?:\.\d+)?/g)
    ?.slice(0, 3)
    .map(Number);
  if (channels?.length !== 3) throw new Error(`Unexpected computed color: ${color}`);
  const isSrgb = color.startsWith('color(srgb ');
  const linear = channels.map((channel) => {
    const value = isSrgb ? channel : channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}

function contrastRatio(first: string, second: string) {
  const values = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test('recipe Author follows publication defaults and stages Recipe Tin bylines @e2e @a11y', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const userHeaders = {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    const author = page.getByRole('textbox', { name: 'Author' });
    await expect(author).toHaveValue('Unknown author');
    const inheritedColors = await author.evaluate((element) => {
      const styles = getComputedStyle(element);
      return { background: styles.backgroundColor, text: styles.color };
    });
    await author.fill('Temporary Author Override');
    const overrideColor = await author.evaluate((element) => getComputedStyle(element).color);
    expect(contrastRatio(inheritedColors.text, overrideColor)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(inheritedColors.text, inheritedColors.background)).toBeGreaterThanOrEqual(
      4.5,
    );
    await author.fill('');
    await page.getByLabel('Name').focus();
    await expect(author).toHaveValue('Unknown author');
    await expect(page.locator('.recipe-author-by-username')).toHaveCount(0);
    await expect(
      page.getByText('Set a public username in Settings to use this option.'),
    ).toBeVisible();
    await expect(
      page.locator('#recipe-form').getByRole('link', { name: 'Settings' }),
    ).toHaveAttribute('href', '/account/username');
    const authorControlAccessibility = await new AxeBuilder({ page })
      .include('.recipe-author-control')
      .analyze();
    expect(authorControlAccessibility.violations).toEqual([]);

    async function createPublication(
      name: string,
      publicationAuthor: string,
      publicationType: 'book' | 'site' = 'book',
    ) {
      const response = await request.post(`${config.apiUrl}/rest/v1/rpc/create_publication`, {
        headers: userHeaders,
        data: {
          p_name: name,
          p_publication_type: publicationType,
          p_author: publicationAuthor,
          p_edition: null,
          p_isbn: null,
          p_retailer_url: null,
          p_issue: null,
          p_site_url: publicationType === 'site' ? 'https://example.test/recipes' : null,
          p_tag_ids: [],
        },
      });
      expect(response.ok(), await response.text()).toBeTruthy();
      const publicationId = await response.json();
      if (typeof publicationId !== 'string') {
        throw new Error('Expected publication creation to return its ID.');
      }
      return publicationId;
    }

    const firstPublicationId = await createPublication(
      `Author source A ${user.id.slice(0, 8)}`,
      'Ada Baker',
    );
    await createPublication(`Author source B ${user.id.slice(0, 8)}`, 'Grace Cook');
    await page.goto(`/recipes/new?publication=${firstPublicationId}`);
    await expect(author).toHaveValue('Ada Baker');
    await expect(page.locator('#recipe-author-hint')).toHaveText(
      `Default from Author source A ${user.id.slice(0, 8)}: Ada Baker.`,
    );
    const publication = page.getByRole('combobox', { name: 'Publication' });
    await publication.fill(`Author source B ${user.id.slice(0, 8)}`);
    await page
      .getByRole('option', { name: new RegExp(`Author source B ${user.id.slice(0, 8)}`) })
      .click();
    await expect(author).toHaveValue('Grace Cook');
    await author.fill('Grandma Alice');
    await publication.fill(`Author source A ${user.id.slice(0, 8)}`);
    await page
      .getByRole('option', { name: new RegExp(`Author source A ${user.id.slice(0, 8)}`) })
      .click();
    await expect(author).toHaveValue('Grandma Alice');
    await author.fill('');
    await page.getByLabel('Name').focus();
    await expect(author).toHaveValue('Ada Baker');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);

    const sitePublicationId = await createPublication(
      `Author site ${user.id.slice(0, 8)}`,
      'Site Author',
      'site',
    );
    await page.goto(`/recipes/new?publication=${sitePublicationId}`);
    await expect(author).toHaveValue('Site Author');
    await author.fill('Custom Site Author');
    await expect(page.getByRole('button', { name: 'Use default', exact: true })).toHaveCount(0);

    await author.fill('');
    await page.getByLabel('Name').focus();
    await expect(author).toHaveValue('Site Author');
    await expect(page.getByRole('button', { name: 'Use default', exact: true })).toHaveCount(0);

    async function expectAuthorUrlVerticalSpacing(viewportWidth: number) {
      const publicationBounds = await page
        .getByRole('combobox', { name: 'Publication' })
        .boundingBox();
      const authorHintBounds = await page.locator('#recipe-author-hint').boundingBox();
      const urlLabelBounds = await page
        .locator('label[for="recipe-publication-url"]')
        .boundingBox();
      const urlBounds = await page.getByRole('textbox', { name: 'Url' }).boundingBox();
      const stateFieldsBounds = await page.locator('.recipe-state-fields').boundingBox();
      if (
        !publicationBounds ||
        !authorHintBounds ||
        !urlLabelBounds ||
        !urlBounds ||
        !stateFieldsBounds
      ) {
        throw new Error('Expected the Author, Url, and State fields to be visible.');
      }

      const topGap =
        viewportWidth > 640
          ? urlLabelBounds.y - publicationBounds.y - publicationBounds.height
          : urlLabelBounds.y - authorHintBounds.y - authorHintBounds.height;
      const expectedTopGap = viewportWidth > 640 ? 8 : 2;
      expect(Math.abs(topGap - expectedTopGap)).toBeLessThan(1);
      expect(Math.abs(stateFieldsBounds.y - urlBounds.y - urlBounds.height - 8)).toBeLessThan(1);
      expect(urlBounds.y - authorHintBounds.y - authorHintBounds.height).toBeGreaterThanOrEqual(-1);
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await expectAuthorUrlVerticalSpacing(1280);
    const publicationInput = page.getByRole('combobox', { name: 'Publication' });
    const urlInput = page.getByRole('textbox', { name: 'Url' });
    const publicationBounds = await publicationInput.boundingBox();
    const authorBounds = await author.boundingBox();
    const urlBounds = await urlInput.boundingBox();
    if (!publicationBounds || !authorBounds || !urlBounds) {
      throw new Error('Expected Publication, Author, and Url fields to be visible.');
    }
    expect(authorBounds.x).toBeGreaterThan(publicationBounds.x);
    expect(Math.abs(authorBounds.y - publicationBounds.y)).toBeLessThan(1);
    expect(urlBounds.y).toBeGreaterThan(authorBounds.y);

    await page.setViewportSize({ width: 641, height: 844 });
    await expectAuthorUrlVerticalSpacing(641);
    const boundaryPublicationBounds = await publicationInput.boundingBox();
    const boundaryAuthorBounds = await author.boundingBox();
    const boundaryUrlBounds = await urlInput.boundingBox();
    if (!boundaryPublicationBounds || !boundaryAuthorBounds || !boundaryUrlBounds) {
      throw new Error('Expected the fields to remain visible above the mobile breakpoint.');
    }
    expect(boundaryAuthorBounds.x).toBeGreaterThan(boundaryPublicationBounds.x);
    expect(Math.abs(boundaryAuthorBounds.y - boundaryPublicationBounds.y)).toBeLessThan(1);
    expect(boundaryUrlBounds.y).toBeGreaterThan(boundaryAuthorBounds.y);

    await page.setViewportSize({ width: 640, height: 844 });
    await expectAuthorUrlVerticalSpacing(640);
    const stackedPublicationBounds = await publicationInput.boundingBox();
    const stackedAuthorBounds = await author.boundingBox();
    const stackedUrlBounds = await urlInput.boundingBox();
    if (!stackedPublicationBounds || !stackedAuthorBounds || !stackedUrlBounds) {
      throw new Error('Expected the fields to remain visible at the mobile breakpoint.');
    }
    expect(stackedAuthorBounds.x).toBe(stackedPublicationBounds.x);
    expect(stackedAuthorBounds.y).toBeGreaterThan(stackedPublicationBounds.y);
    expect(stackedUrlBounds.y).toBeGreaterThan(stackedAuthorBounds.y);

    await page.setViewportSize({ width: 390, height: 844 });
    await expectAuthorUrlVerticalSpacing(390);
    const mobilePublicationBounds = await publicationInput.boundingBox();
    const mobileAuthorBounds = await author.boundingBox();
    const mobileUrlBounds = await urlInput.boundingBox();
    if (!mobilePublicationBounds || !mobileAuthorBounds || !mobileUrlBounds) {
      throw new Error('Expected mobile Publication, Author, and Url fields to be visible.');
    }
    expect(mobileAuthorBounds.x).toBe(mobilePublicationBounds.x);
    expect(mobileAuthorBounds.y).toBeGreaterThan(mobilePublicationBounds.y);
    expect(mobileUrlBounds.y).toBeGreaterThan(mobileAuthorBounds.y);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);

    const username = `test-${user.id.slice(0, 8)}`;
    const usernameResponse = await request.post(
      `${config.apiUrl}/rest/v1/rpc/set_public_username`,
      {
        headers: userHeaders,
        data: { p_public_username: username },
      },
    );
    expect(usernameResponse.ok(), await usernameResponse.text()).toBeTruthy();
    await page.goto('/recipes/new');
    await expect(author).toHaveValue('Unknown author');
    const byUsername = page.getByRole('checkbox', { name: `By ${username}` });
    await expect(byUsername).not.toBeChecked();
    const usernameControlAccessibility = await new AxeBuilder({ page })
      .include('.recipe-author-control')
      .analyze();
    expect(usernameControlAccessibility.violations).toEqual([]);
    await byUsername.focus();
    await page.keyboard.press('Space');
    await expect(author).toHaveValue(username);
    await page.keyboard.press('Space');
    await expect(author).toHaveValue('Unknown author');
    await page.keyboard.press('Space');
    await author.fill('Grandma Alice');
    await expect(byUsername).not.toBeChecked();
    await page.getByLabel('Name').fill('Recipe author persistence');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]+$/);

    const recipeId = new URL(page.url()).pathname.split('/')[2];
    if (!recipeId) {
      throw new Error('Expected the saved recipe route to include its ID.');
    }
    const savedRecipeResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=author_override&id=eq.${recipeId}`,
      {
        headers: {
          apikey: config.serviceRoleKey,
          Authorization: `Bearer ${config.serviceRoleKey}`,
        },
      },
    );
    expect(savedRecipeResponse.ok(), await savedRecipeResponse.text()).toBeTruthy();
    await expect(savedRecipeResponse.json()).resolves.toMatchObject([
      { author_override: 'Grandma Alice' },
    ]);

    await page.goto(`/recipes/${recipeId}/edit`);
    await expect(page.getByRole('textbox', { name: 'Author' })).toHaveValue('Grandma Alice');
    await expect(page.getByRole('checkbox', { name: `By ${username}` })).not.toBeChecked();
  } finally {
    await deleteTestUser(request, user);
  }
});

async function getVisibleInkBounds(locator: Locator) {
  const bounds = await locator.boundingBox();
  if (!bounds) {
    throw new Error('Expected a visible toolbar glyph component.');
  }

  const image = await locator.screenshot();
  const { data, info } = await sharp(image)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const backgroundRed = data[0];
  const backgroundGreen = data[1];
  const backgroundBlue = data[2];
  if (
    info.width === 0 ||
    info.height === 0 ||
    backgroundRed === undefined ||
    backgroundGreen === undefined ||
    backgroundBlue === undefined
  ) {
    throw new Error('Expected rendered toolbar glyph pixels.');
  }

  let minX = info.width;
  let maxX = -1;
  let minY = info.height;
  let maxY = -1;
  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      const offset = (y * info.width + x) * info.channels;
      const red = data[offset];
      const green = data[offset + 1];
      const blue = data[offset + 2];
      if (red === undefined || green === undefined || blue === undefined) {
        throw new Error('Expected complete toolbar glyph pixel data.');
      }

      if (
        Math.max(
          Math.abs(red - backgroundRed),
          Math.abs(green - backgroundGreen),
          Math.abs(blue - backgroundBlue),
        ) > 35
      ) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    throw new Error('Expected visible ink in a toolbar glyph component.');
  }

  const pixelsPerCssPixelX = info.width / bounds.width;
  const pixelsPerCssPixelY = info.height / bounds.height;
  return {
    left: bounds.x + minX / pixelsPerCssPixelX,
    right: bounds.x + (maxX + 1) / pixelsPerCssPixelX,
    top: bounds.y + minY / pixelsPerCssPixelY,
    bottom: bounds.y + (maxY + 1) / pixelsPerCssPixelY,
  };
}

async function getVisibleInkBoundsForSelectors(toolbar: Locator, selectors: string[]) {
  const components = await Promise.all(
    selectors.map(async (selector) => {
      const locator = toolbar.locator(selector);
      if ((await locator.count()) === 0 || !(await locator.isVisible())) {
        return null;
      }

      return getVisibleInkBounds(locator);
    }),
  );
  const visibleComponents = components.filter(
    (component): component is NonNullable<typeof component> => component !== null,
  );
  if (visibleComponents.length === 0) {
    throw new Error('Expected visible ink for every toolbar glyph.');
  }

  return {
    left: Math.min(...visibleComponents.map((component) => component.left)),
    right: Math.max(...visibleComponents.map((component) => component.right)),
    top: Math.min(...visibleComponents.map((component) => component.top)),
    bottom: Math.max(...visibleComponents.map((component) => component.bottom)),
  };
}

async function expectRecipeToolbarGapsToBe16px(page: import('@playwright/test').Page) {
  const toolbar = page.locator('.recipe-detail-heading-actions');
  const hasRating = (await toolbar.locator('.recipe-rating-action-form').count()) > 0;
  const glyphSelectors = [
    ['.recipe-marker-toggle[data-marker="star"] svg'],
    ['.recipe-marker-toggle[data-marker="heart"] svg'],
    ...(hasRating ? [['.recipe-rating-action-trigger > svg', '.recipe-rating-number']] : []),
    [
      '.recipe-made-pot',
      '.recipe-made-pot-closed-lid',
      '.recipe-made-count',
      '.recipe-made-unavailable-x',
    ],
    ['.recipe-share-copy-action button'],
  ];
  const frameSelectors = [
    '.recipe-marker-toggle[data-marker="star"]',
    '.recipe-marker-toggle[data-marker="heart"]',
    ...(hasRating ? ['.recipe-rating-action-form'] : []),
    '.recipe-made-action-form',
    '.recipe-share-copy-action button',
  ];
  const bounds = await Promise.all(
    glyphSelectors.map((selectors) => getVisibleInkBoundsForSelectors(toolbar, selectors)),
  );
  const frames = await Promise.all(
    frameSelectors.map(async (selector) => {
      const rect = await toolbar.locator(selector).boundingBox();
      if (!rect) {
        throw new Error(`Expected an action frame for ${selector}.`);
      }

      return { left: rect.x, right: rect.x + rect.width, width: rect.width };
    }),
  );
  const gaps = bounds.slice(1).map((current, index) => current.left - bounds[index].right);

  expect(gaps.length).toBeGreaterThanOrEqual(3);
  expect(
    gaps.every((gap) => Math.abs(gap - 16) <= 1),
    `Expected 16px visible toolbar gaps, ending at the Share button border; received [${gaps.map((gap) => gap.toFixed(2)).join(', ')}].`,
  ).toBe(true);
  for (const [index, frame] of frames.entries()) {
    expect(frame.width).toBe(36);
    if (index > 0) {
      const previousFrame = frames[index - 1];
      if (!previousFrame) {
        throw new Error('Expected the previous toolbar action frame.');
      }

      expect(frame.left).toBeGreaterThanOrEqual(previousFrame.right);
    }
  }
}

async function selectSinglePicklist(
  page: import('@playwright/test').Page,
  label: string,
  option: string,
) {
  await page.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

async function getPicklistId(
  request: import('@playwright/test').APIRequestContext,
  config: LocalSupabaseConfig,
  user: TestUser,
  category: string,
  value: string,
) {
  const response = await request.get(
    `${config.apiUrl}/rest/v1/recipe_picklist_values?select=id&account_id=eq.${user.id}&category=eq.${category}&value=eq.${encodeURIComponent(value)}`,
    {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${user.accessToken}`,
      },
    },
  );
  const responseBody = await response.text();
  expect(response.ok(), responseBody).toBeTruthy();
  const [picklistValue] = JSON.parse(responseBody) as { id: string }[];
  if (!picklistValue) throw new Error(`Expected the ${value} ${category} picklist value.`);
  return picklistValue.id;
}

async function getTagId(
  request: import('@playwright/test').APIRequestContext,
  config: LocalSupabaseConfig,
  user: TestUser,
  tagType: string,
  name: string,
) {
  const response = await request.get(
    `${config.apiUrl}/rest/v1/tags?select=id&account_id=eq.${user.id}&tag_type=eq.${tagType}&name=eq.${encodeURIComponent(name)}`,
    {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${user.accessToken}`,
      },
    },
  );
  const responseBody = await response.text();
  expect(response.ok(), responseBody).toBeTruthy();
  const [tag] = JSON.parse(responseBody) as { id: string }[];
  if (!tag) throw new Error(`Expected the ${name} ${tagType} tag.`);
  return tag.id;
}

test('private recipe detail aligns actions by title width and stacks Last made below controls @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const shortTitle = 'Crisp Chickpea Flatbread';
  const longTitle = 'Crisp Chickpea Flatbread with Roasted Garlic, Lemon, and Herbed Yogurt';

  try {
    await signIn(page, user.email, user.password);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill(shortTitle);
    await page.getByRole('button', { name: 'Manage recipe photos' }).click();
    const photoDialog = page.getByRole('dialog', { name: 'Manage recipe photos' });
    await photoDialog.getByLabel('Choose recipe photos').setInputFiles({
      name: 'title-width-layout.png',
      mimeType: 'image/png',
      buffer: await sharp({
        create: {
          width: 120,
          height: 180,
          channels: 3,
          background: { r: 126, g: 154, b: 116 },
        },
      })
        .png()
        .toBuffer(),
    });
    await photoDialog.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: shortTitle })).toBeVisible();
    await expect(page.locator('.recipe-photo-feature-image')).toBeVisible();

    const title = page.locator('.recipe-detail-title h1');
    const byline = page.locator('.recipe-detail-author');
    const actions = page.locator('.recipe-detail-heading-actions .recipe-marker-actions');
    const lastMade = page.locator('.recipe-made-last-made');
    await expect(byline).toHaveText('By unknown author');
    await page.locator('.recipe-made-action-trigger').click();
    await expect(page.locator('.recipe-made-count')).toHaveText('1');
    await expect(lastMade).toContainText('Last made:');

    const [titleBounds, bylineBounds, actionsBounds, initialLastMadeBounds] = await Promise.all([
      title.boundingBox(),
      byline.boundingBox(),
      actions.boundingBox(),
      lastMade.boundingBox(),
    ]);
    if (!titleBounds || !bylineBounds || !actionsBounds || !initialLastMadeBounds) {
      throw new Error(
        'Expected the private title, byline, marker actions, and Last made to have bounds.',
      );
    }
    expect(actionsBounds.x).toBeGreaterThan(titleBounds.x + titleBounds.width);
    expect(
      Math.abs(actionsBounds.y + actionsBounds.height - (titleBounds.y + titleBounds.height)),
    ).toBeLessThanOrEqual(1);
    expect(initialLastMadeBounds.y).toBeLessThan(actionsBounds.y);
    const heading = page.locator('.recipe-detail-heading');
    await expect(heading).toHaveAttribute('data-actions-stacked', 'false');
    await page.setViewportSize({ width: 872, height: 900 });
    await expect(heading).toHaveAttribute('data-actions-stacked', 'true');
    const [narrowTitleBounds, narrowToolbarBounds, narrowTitleLineCount] = await Promise.all([
      title.boundingBox(),
      page.locator('.recipe-detail-heading-actions').boundingBox(),
      title.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getClientRects().length;
      }),
    ]);
    if (!narrowTitleBounds || !narrowToolbarBounds) {
      throw new Error('Expected the narrow title and toolbar to have bounds.');
    }
    expect(narrowTitleLineCount).toBe(1);
    expect(narrowToolbarBounds.y).toBeGreaterThanOrEqual(
      narrowTitleBounds.y + narrowTitleBounds.height,
    );
    await page.setViewportSize({ width: 614, height: 900 });
    await expect(heading).toHaveAttribute('data-actions-stacked', 'true');
    await page.setViewportSize({ width: 872, height: 900 });
    await expect(heading).toHaveAttribute('data-actions-stacked', 'true');
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(heading).toHaveAttribute('data-actions-stacked', 'false');
    const inlineBylineGap = bylineBounds.y - titleBounds.y - titleBounds.height;
    expect(inlineBylineGap).toBeGreaterThanOrEqual(0);
    expect(inlineBylineGap).toBeLessThanOrEqual(8);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);

    await page.getByRole('link', { name: 'Edit' }).click();
    await expect(page.getByLabel('Name')).toHaveValue(shortTitle);
    await page.getByLabel('Name').fill(longTitle);
    await page.getByRole('button', { name: 'Save recipe', exact: true }).click();
    await expect(page.getByRole('heading', { name: longTitle })).toBeVisible();

    const [longTitleBounds, longBylineBounds, stackedToolbarBounds, lastMadeBounds] =
      await Promise.all([
        title.boundingBox(),
        byline.boundingBox(),
        page.locator('.recipe-detail-heading-actions').boundingBox(),
        lastMade.boundingBox(),
      ]);
    if (!longTitleBounds || !longBylineBounds || !stackedToolbarBounds || !lastMadeBounds) {
      throw new Error('Expected the long-title recipe header and Last made text to have bounds.');
    }
    expect(longBylineBounds.y).toBeGreaterThanOrEqual(longTitleBounds.y + longTitleBounds.height);
    expect(longBylineBounds.y - (longTitleBounds.y + longTitleBounds.height)).toBeLessThanOrEqual(
      8,
    );
    expect(stackedToolbarBounds.y).toBeGreaterThanOrEqual(
      longBylineBounds.y + longBylineBounds.height,
    );

    const visibleActions = page.locator(
      '.recipe-detail-heading-actions button:visible, .recipe-detail-heading-actions a:visible',
    );
    const visibleActionBottoms = await visibleActions.evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().bottom),
    );
    expect(visibleActionBottoms.length).toBeGreaterThan(0);
    expect(lastMadeBounds.y).toBeGreaterThanOrEqual(Math.max(...visibleActionBottoms) - 1);

    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    const mobileLastMadeBounds = await lastMade.boundingBox();
    const mobileActionBottoms = await visibleActions.evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().bottom),
    );
    if (!mobileLastMadeBounds || mobileActionBottoms.length === 0) {
      throw new Error('Expected mobile actions and Last made text to have bounds.');
    }
    expect(mobileLastMadeBounds.y).toBeGreaterThanOrEqual(Math.max(...mobileActionBottoms) - 1);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('recipe time entries calculate, validate, and save in order @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes');
    await expect(page).toHaveURL(/\/publications\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { name: 'Recipe Tin' })).toBeVisible();
    await expect(page).toHaveTitle('Recipe Box - Recipe Tin');
    await page.getByRole('link', { name: 'Add Recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Add Recipe' })).toBeVisible();
    const timeSection = page.locator('.recipe-time-fieldset');
    const addTimeButton = timeSection.getByRole('button', { name: 'Add time' });
    const totalTime = page.locator('#total-time');
    const saveButton = page
      .locator('.recipe-form-save-row')
      .getByRole('button', { name: 'Save recipe', exact: true });
    await expect(saveButton).toHaveText('Save');
    await expect(page.getByRole('button', { name: 'Save recipe', exact: true })).toHaveCount(1);
    await expect(timeSection.locator('.recipe-time-total-row').getByRole('button')).toHaveCount(0);
    await expect(addTimeButton).toBeVisible();
    await expect(addTimeButton).toHaveCSS('font-style', 'italic');
    await expect(totalTime).toHaveText('0');
    await expect(page.getByRole('button', { name: 'Calculate total time' })).toHaveCount(0);
    await expect(timeSection.getByRole('group')).toHaveCount(0);
    await expect(timeSection.locator('.recipe-time-entry-headers')).toHaveCount(0);

    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 384, height: 915 },
    ]) {
      await page.setViewportSize(viewport);
      const saveBounds = await saveButton.boundingBox();
      const instructionsBounds = await page
        .locator('.recipe-instruction-section:not(.recipe-pre-instruction-section)')
        .boundingBox();
      const timeSectionBounds = await timeSection.boundingBox();
      const pairingBounds = await page
        .locator('#recipe-form > fieldset')
        .filter({ has: page.getByText('Pairs With', { exact: true }) })
        .boundingBox();
      const notesBounds = await page
        .locator('#recipe-form > fieldset')
        .filter({ has: page.getByText('Notes', { exact: true }) })
        .boundingBox();

      expect(saveBounds).not.toBeNull();
      expect(instructionsBounds).not.toBeNull();
      expect(timeSectionBounds).not.toBeNull();
      expect(pairingBounds).not.toBeNull();
      expect(notesBounds).not.toBeNull();
      expect(saveBounds?.y).toBeGreaterThanOrEqual(
        (instructionsBounds?.y ?? 0) + (instructionsBounds?.height ?? 0),
      );
      expect((saveBounds?.y ?? 0) + (saveBounds?.height ?? 0)).toBeLessThanOrEqual(
        timeSectionBounds?.y ?? 0,
      );
      expect(pairingBounds?.y).toBeGreaterThanOrEqual(
        (timeSectionBounds?.y ?? 0) + (timeSectionBounds?.height ?? 0),
      );
      expect(notesBounds?.y).toBeGreaterThanOrEqual(
        (timeSectionBounds?.y ?? 0) + (timeSectionBounds?.height ?? 0),
      );
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        viewport.width,
      );
    }

    await page.getByLabel('Name').fill('Quick add recipe test');
    await addTimeButton.click();
    const firstEntry = timeSection.getByRole('group', { name: 'Time entry 1' });
    const firstMinutes = firstEntry.getByRole('textbox', { name: 'Minutes' });
    const firstTimeType = firstEntry.getByRole('combobox', { name: 'Time Type' });
    const initialTimeType = await firstTimeType.inputValue();
    expect(initialTimeType).not.toBe('');
    await expect(firstMinutes).toHaveValue('');
    await firstTimeType.focus();
    const timeTypeMenu = page.getByRole('listbox');
    await expect(timeTypeMenu.getByRole('option')).toHaveCount(9);
    const menuHeight = await timeTypeMenu.evaluate((menu) => menu.getBoundingClientRect().height);
    expect(menuHeight).toBeGreaterThan(0);
    await page.evaluate(() => window.scrollBy(0, 60));
    await expect
      .poll(() => timeTypeMenu.evaluate((menu) => menu.getBoundingClientRect().height))
      .toBe(menuHeight);
    await firstTimeType.fill('Coo');
    await expect(timeTypeMenu.getByRole('option', { name: 'Cook', exact: true })).toBeVisible();
    await expect(timeTypeMenu.getByRole('option', { name: 'Cooling', exact: true })).toBeVisible();
    await expect(
      timeTypeMenu.getByRole('option', { name: 'Add "Coo"', exact: true }),
    ).toBeVisible();
    await firstTimeType.fill('Cook');
    await firstTimeType.press('Enter');
    await expect(timeSection.getByRole('group')).toHaveCount(1);
    await expect(firstTimeType).toHaveValue('Cook');
    await firstTimeType.press('Enter');
    await expect(timeSection.getByRole('group')).toHaveCount(2);
    await expect(timeSection.locator('.recipe-time-entry-headers')).toBeVisible();
    await expect(timeSection.locator('.recipe-time-entry-headers')).toContainText('Minutes');
    await expect(timeSection.locator('.recipe-time-entry-headers')).toContainText('Time Type');
    const secondEntry = timeSection.getByRole('group', { name: 'Time entry 2' });
    const secondMinutes = secondEntry.getByRole('textbox', { name: 'Minutes' });
    const secondTimeType = secondEntry.getByRole('combobox', { name: 'Time Type' });
    await expect(secondTimeType).toHaveValue(initialTimeType);
    await expect(secondMinutes).toHaveValue('');
    await expect(secondMinutes).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Add Recipe' })).toBeVisible();
    await expect(page).toHaveURL(/\/recipes\/new(?:\?.*)?$/);
    await firstMinutes.fill('20 / 3');
    await firstMinutes.press('Tab');
    await expect(firstMinutes).toHaveValue('7');
    await expect(totalTime).toHaveText('7');

    await secondTimeType.fill('Stea');
    await secondTimeType.press('Tab');
    await expect(timeSection.getByRole('group')).toHaveCount(2);
    await expect(secondTimeType).toHaveValue('Stea');
    await expect(
      secondEntry.getByText('Choose a Time Type or select its Add suggestion.', { exact: true }),
    ).toBeVisible();
    await secondTimeType.focus();
    await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(9);
    await secondTimeType.fill('Steam');
    await expect(page.getByRole('option', { name: 'Add "Steam"', exact: true })).toBeVisible();
    await page.getByRole('option', { name: 'Add "Steam"', exact: true }).click();
    await expect(secondTimeType).toHaveValue('Steam');
    await secondTimeType.fill('Cook');
    await secondTimeType.press('Tab');
    await expect(secondTimeType).toHaveValue('Cook');
    await expect(timeSection.getByRole('group')).toHaveCount(2);
    await secondTimeType.fill('Steam');
    await secondTimeType.evaluate((input: HTMLInputElement) => input.blur());
    await expect(secondTimeType).toHaveValue('Steam');
    await expect(timeSection.getByRole('group')).toHaveCount(2);
    await secondMinutes.fill('8 * (3 + 2)');
    await secondMinutes.press('Tab');
    await expect(secondMinutes).toHaveValue('40');
    await expect(totalTime).toHaveText('47');
    const timeRows = timeSection.locator('.recipe-time-entry-row');
    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 384, height: 915 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(timeRows).toHaveCount(2);
      const timeHeaders = timeSection.locator('.recipe-time-entry-headers > span');
      const firstTimeRow = timeRows.first();
      const minuteHeaderBounds = await timeHeaders.nth(1).boundingBox();
      const typeHeaderBounds = await timeHeaders.nth(2).boundingBox();
      const firstMinutes = firstTimeRow.getByRole('textbox', { name: 'Minutes' });
      const firstTimeType = firstTimeRow.getByRole('combobox', { name: 'Time Type' });
      const minuteInputBounds = await firstMinutes.boundingBox();
      const typeInputBounds = await firstTimeType.boundingBox();
      const totalBounds = await totalTime.boundingBox();
      const removeButtonBounds = await firstTimeRow
        .getByRole('button', { name: 'Remove time entry 1' })
        .boundingBox();
      const totalLabel = timeSection.locator('.recipe-time-total-row .recipe-time-field > span');
      expect(minuteHeaderBounds).not.toBeNull();
      expect(typeHeaderBounds).not.toBeNull();
      expect(minuteInputBounds).not.toBeNull();
      expect(typeInputBounds).not.toBeNull();
      expect(totalBounds).not.toBeNull();
      expect(removeButtonBounds).not.toBeNull();
      expect(minuteHeaderBounds?.x).toBeCloseTo(minuteInputBounds?.x ?? 0, 0);
      expect(typeHeaderBounds?.x).toBeCloseTo(typeInputBounds?.x ?? 0, 0);
      expect(totalBounds?.x).toBeCloseTo(minuteInputBounds?.x ?? 0, 0);
      expect(totalBounds?.width).toBeCloseTo(minuteInputBounds?.width ?? 0, 0);
      expect(minuteInputBounds?.width ?? 0).toBeLessThan(48);
      expect(
        Math.abs(
          (minuteInputBounds?.y ?? 0) +
            (minuteInputBounds?.height ?? 0) / 2 -
            ((typeInputBounds?.y ?? 0) + (typeInputBounds?.height ?? 0) / 2),
        ),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(
          (removeButtonBounds?.x ?? 0) -
            ((typeInputBounds?.x ?? 0) + (typeInputBounds?.width ?? 0)) -
            8,
        ),
      ).toBeLessThanOrEqual(1);
      await expect(firstTimeType).toHaveAttribute('size', '8');
      await expect(totalLabel).toHaveCSS('text-align', 'left');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        viewport.width,
      );
    }

    await page.setViewportSize({ width: 384, height: 915 });
    const secondHandle = secondEntry.getByRole('button', { name: 'Reorder time entry 2' });
    const secondHandleBounds = await secondHandle.boundingBox();
    const firstRowBounds = await timeRows.nth(0).boundingBox();
    if (!secondHandleBounds || !firstRowBounds) {
      throw new Error('Time rows must be visible for drag reordering.');
    }
    await page.mouse.move(
      secondHandleBounds.x + secondHandleBounds.width / 2,
      secondHandleBounds.y + secondHandleBounds.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      firstRowBounds.x + firstRowBounds.width / 2,
      firstRowBounds.y + firstRowBounds.height / 2,
      { steps: 4 },
    );
    await expect(
      page.locator('.recipe-time-entry-row[data-reorder-state="displaced"]'),
    ).toHaveCount(1);
    await page.mouse.up();
    await expect(timeRows.nth(0).getByRole('textbox', { name: 'Minutes' })).toHaveValue('40');
    await expect(timeRows.nth(1).getByRole('textbox', { name: 'Minutes' })).toHaveValue('7');
    await expect(timeSection.locator('p[role="status"]')).toHaveText(
      'Time entry moved to position 1.',
    );

    await timeRows
      .nth(0)
      .getByRole('button', { name: 'Reorder time entry 1' })
      .press('Control+ArrowDown');
    await expect(timeRows.nth(0).getByRole('textbox', { name: 'Minutes' })).toHaveValue('7');
    await expect(timeSection.locator('p[role="status"]')).toHaveText(
      'Time entry moved to position 2.',
    );
    await timeRows
      .nth(1)
      .getByRole('button', { name: 'Reorder time entry 2' })
      .press('Control+ArrowUp');
    await expect(timeRows.nth(0).getByRole('textbox', { name: 'Minutes' })).toHaveValue('40');
    await expect(timeSection.locator('p[role="status"]')).toHaveText(
      'Time entry moved to position 1.',
    );

    await addTimeButton.click();
    const invalidEntry = timeSection.getByRole('group', { name: 'Time entry 3' });
    const invalidMinutes = invalidEntry.getByRole('textbox', { name: 'Minutes' });
    await invalidMinutes.fill('5 / 0');
    await invalidMinutes.press('Tab');
    await expect(invalidEntry.getByRole('alert')).toBeVisible();
    await saveButton.click();
    await expect(page).toHaveURL(/\/recipes\/new(?:\?.*)?$/);
    await expect(invalidEntry.getByRole('alert')).toBeVisible();
    await invalidEntry.getByRole('button', { name: 'Remove time entry 3' }).click();

    await saveButton.click();
    await expect(page.getByRole('heading', { name: 'Quick add recipe test' })).toBeVisible();
    await expect(page.getByText('Total time', { exact: true })).toBeVisible();
    await expect(page.getByText('47 min', { exact: true })).toBeVisible();

    const recipeId = new URL(page.url()).pathname.split('/').at(-1);
    expect(recipeId).toBeTruthy();
    if (!recipeId) {
      throw new Error('Expected the saved recipe ID in the detail URL.');
    }
    const savedTimes = await request.get(
      `${config.apiUrl}/rest/v1/recipe_time_entries?select=minutes,position&recipe_id=eq.${recipeId}&order=position.asc`,
      {
        headers: {
          apikey: config.serviceRoleKey,
          Authorization: `Bearer ${config.serviceRoleKey}`,
        },
      },
    );
    expect(savedTimes.ok(), await savedTimes.text()).toBeTruthy();
    expect(await savedTimes.json()).toEqual([
      { minutes: 40, position: 0 },
      { minutes: 7, position: 1 },
    ]);

    const savedRecipe = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=total_time_minutes&id=eq.${recipeId}`,
      {
        headers: {
          apikey: config.serviceRoleKey,
          Authorization: `Bearer ${config.serviceRoleKey}`,
        },
      },
    );
    expect(savedRecipe.ok(), await savedRecipe.text()).toBeTruthy();
    expect(await savedRecipe.json()).toEqual([{ total_time_minutes: 47 }]);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Serves and Makes accept arithmetic and show invalid input @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await expect(page.getByRole('heading', { name: 'Add Recipe' })).toBeVisible();
    await page.getByLabel('Name').fill('Arithmetic metadata recipe');

    const serves = page.getByLabel('Serves');
    await expect(serves).toHaveAttribute('inputmode', 'text');
    await serves.fill('1 +');
    await expect(serves).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#serves-error')).toContainText(
      'Serves must be a whole number greater than zero.',
    );
    await page
      .locator('.recipe-form-save-row')
      .getByRole('button', { name: 'Save recipe' })
      .click();
    await expect(page).toHaveURL(/\/recipes\/new$/);

    await serves.fill('1 + 3');
    await serves.press('Tab');
    await expect(serves).toHaveValue('4');
    const makesQuantity = page.getByLabel('Makes quantity');
    await makesQuantity.fill('(1 + 4) / 2');
    await page.getByLabel('Makes thing').fill('cookies');
    await expect(makesQuantity).toHaveValue('2.5');

    await page
      .locator('.recipe-form-save-row')
      .getByRole('button', { name: 'Save recipe' })
      .click();
    await expect(page.getByRole('heading', { name: 'Arithmetic metadata recipe' })).toBeVisible();
    await expect(page.locator('.recipe-serves-value')).toContainText('Serves 4');
    await expect(page.locator('.recipe-makes-value')).toHaveText('2 ½ cookies');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('recipe save shortcuts keep create and edit forms open @e2e', async ({ page, request }) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    const nameField = page.getByLabel('Name');

    await nameField.fill('');
    const controlSavePrevented = await nameField.evaluate((input) => {
      const event = new KeyboardEvent('keydown', {
        key: 's',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(controlSavePrevented).toBe(false);
    await page.keyboard.press('Control+s');
    await expect(page).toHaveURL(/\/recipes\/new$/);
    expect(
      await nameField.evaluate(
        (element) => element instanceof HTMLInputElement && !element.validity.valid,
      ),
    ).toBe(true);
    const metaSavePrevented = await nameField.evaluate((input) => {
      const event = new KeyboardEvent('keydown', {
        key: 's',
        metaKey: true,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(metaSavePrevented).toBe(false);
    await page.keyboard.press('Meta+s');

    await nameField.fill('Keyboard shortcut recipe');
    const recipeSection = page.locator('.recipe-metadata-section');
    await page.keyboard.press('Control+Alt+Shift+s');
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]+\/edit(?:\?[^#]*)?$/);
    await expect(page.getByRole('heading', { name: 'Edit Recipe' })).toBeVisible();
    const saveStatus = page.locator('.recipe-form-save-status');
    await expect(saveStatus).toHaveText('Saved.');
    const sectionAfterSave = await recipeSection.boundingBox();
    if (!sectionAfterSave) {
      throw new Error('Expected the recipe section after the shortcut save.');
    }
    const statusBounds = await saveStatus.boundingBox();
    const viewportWidth = page.viewportSize()?.width ?? 0;
    expect(statusBounds).not.toBeNull();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewportWidth,
    );
    if (statusBounds) {
      expect(statusBounds.x).toBeGreaterThanOrEqual(0);
      expect(statusBounds.x + statusBounds.width).toBeLessThanOrEqual(viewportWidth);
    }

    const recipeId = new URL(page.url()).pathname.split('/').at(-2);
    expect(recipeId).toBeTruthy();
    await page.getByLabel('Name').fill('Keyboard shortcut recipe updated');
    await expect(saveStatus).toHaveCount(0);
    const sectionAfterNoticeClears = await recipeSection.boundingBox();
    if (!sectionAfterNoticeClears) {
      throw new Error('Expected the recipe section after the status clears.');
    }
    expect(Math.abs(sectionAfterNoticeClears.y - sectionAfterSave.y)).toBeLessThanOrEqual(1);
    await page.getByPlaceholder('Add instruction…').fill('Stir until combined.');
    const sectionBeforeRepeatSave = await recipeSection.boundingBox();
    if (!sectionBeforeRepeatSave) {
      throw new Error('Expected the recipe section after changing an instruction.');
    }
    await page.keyboard.press('Meta+Alt+Shift+s');
    await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}/edit(?:\\?[^#]*)?$`));
    await expect(saveStatus).toHaveText('Saved.');
    const sectionAfterRepeatSave = await recipeSection.boundingBox();
    if (!sectionAfterRepeatSave) {
      throw new Error('Expected the recipe section after the repeat save.');
    }
    expect(Math.abs(sectionAfterRepeatSave.y - sectionBeforeRepeatSave.y)).toBeLessThanOrEqual(1);

    const savedRecipes = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=id,name,version&id=eq.${recipeId}`,
      {
        headers: {
          apikey: config.serviceRoleKey,
          Authorization: `Bearer ${config.serviceRoleKey}`,
        },
      },
    );
    expect(savedRecipes.ok(), await savedRecipes.text()).toBeTruthy();
    expect(await savedRecipes.json()).toEqual([
      { id: recipeId, name: 'Keyboard shortcut recipe updated', version: 2 },
    ]);

    await page.getByLabel('Name').fill('Visible Save button keeps its redirect');
    await page.getByRole('button', { name: 'Save recipe', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}$`));
    await expect(
      page.getByRole('heading', { name: 'Visible Save button keeps its redirect' }),
    ).toBeVisible();
  } finally {
    await deleteTestUser(request, user);
  }
});

test('private navigation links to Settings and keeps Units out of the nav @e2e @a11y', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);

    const privateNavigation = page.getByRole('navigation', { name: 'Main navigation' });
    const settingsLink = privateNavigation.getByRole('link', { name: 'Settings' });
    await expect(settingsLink).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(privateNavigation.getByLabel('Units', { exact: true })).toHaveCount(0);
    const trashLink = page.getByRole('link', { name: 'Trash' });
    await expect(trashLink).toBeVisible();
    if (testInfo.project.name === 'Fold 6') {
      const viewport = page.viewportSize();
      const navigationBounds = await privateNavigation.boundingBox();
      if (!viewport || !navigationBounds) {
        throw new Error('Expected the mobile private navigation to have bounds.');
      }
      expect(navigationBounds.x).toBeGreaterThanOrEqual(0);
      expect(navigationBounds.width).toBeCloseTo(viewport.width, 0);
      expect(navigationBounds.x + navigationBounds.width).toBeLessThanOrEqual(viewport.width + 1);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
        .toBe(true);
    }
    const utilityLabels = page.locator('.private-nav-utility-label');
    await expect(utilityLabels).toHaveCount(2);

    if (testInfo.project.name === 'Fold 6') {
      await expect(utilityLabels.nth(0)).toBeHidden();
      await expect(utilityLabels.nth(1)).toBeHidden();
      expect((await trashLink.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      const [navigationBackground, pageBackground] = await Promise.all([
        privateNavigation.evaluate((element) => getComputedStyle(element).backgroundColor),
        page.evaluate(() => getComputedStyle(document.body).backgroundColor),
      ]);
      expect(navigationBackground).toBe('color(srgb 0.219608 0.376471 0.266667 / 0.5)');
      expect(pageBackground).not.toBe(navigationBackground);
    } else {
      await expect(utilityLabels.nth(0)).toBeVisible();
      await expect(utilityLabels.nth(1)).toBeVisible();
      await page.evaluate(() => {
        const content = document.querySelector<HTMLElement>('.private-content');
        if (content) content.style.minHeight = '200vh';
        window.scrollTo(0, 300);
      });
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      expect((await privateNavigation.boundingBox())?.y).toBe(0);
      await page.evaluate(() => window.scrollTo(0, 0));
    }

    const navigationA11y = await new AxeBuilder({ page }).analyze();
    expect(navigationA11y.violations).toEqual([]);

    await settingsLink.click();
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Personal preferences' })).toBeVisible();
  } finally {
    await deleteTestUser(request, user);
  }
});

test('an owner can create, view, edit, and reload a Recipe Tin recipe @e2e', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    await signIn(page, user.email, user.password);
    await expect(page.getByRole('link', { name: 'Workspace' })).toHaveCount(0);
    const trashNavLink = page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', {
        name: 'Trash',
      });
    await expect(trashNavLink).toBeVisible();
    const trashNavBounds = await trashNavLink.boundingBox();
    const accountMenuBounds = await page.locator('.account-menu-trigger').boundingBox();
    if (testInfo.project.name === 'Fold 6') {
      expect((trashNavBounds?.x ?? 0) + (trashNavBounds?.width ?? 0)).toBeLessThan(
        accountMenuBounds?.x ?? 0,
      );
    } else {
      expect((trashNavBounds?.y ?? 0) + (trashNavBounds?.height ?? 0)).toBeLessThan(
        accountMenuBounds?.y ?? 0,
      );
    }
    await page.getByRole('link', { name: 'Recipe Tin' }).click();
    await expect(page.getByRole('heading', { name: 'Recipe Tin' })).toBeVisible();
    await expect(page.getByText('No recipes in this publication yet.')).toBeVisible();
    const addRecipeLink = page.getByRole('link', { name: 'Add Recipe' });
    const recipeTinId = new URL(
      (await addRecipeLink.getAttribute('href')) ?? '',
      page.url(),
    ).searchParams.get('publication');
    if (!recipeTinId) {
      throw new Error('The Recipe Tin route must identify its publication.');
    }
    const isMobile = (page.viewportSize()?.width ?? 1280) <= 720;
    await expect(addRecipeLink).toHaveCSS('background-color', 'rgb(56, 96, 68)');
    await addRecipeLink.hover();
    await expect(addRecipeLink).toHaveCSS(
      'background-color',
      isMobile ? 'rgb(36, 40, 32)' : 'rgb(56, 96, 68)',
    );
    if (testInfo.project.name === 'Fold 6') {
      expect(Math.round((await addRecipeLink.boundingBox())?.width ?? 0)).toBe(40);
    }
    await addRecipeLink.click();
    await expect(page.getByRole('heading', { name: 'Add Recipe' })).toBeVisible();
    const emptyIngredientPrompt =
      testInfo.project.name === 'Fold 6'
        ? page.locator('.recipe-ingredient-mobile-value .recipe-ingredient-empty-prompt')
        : page.locator('.recipe-ingredient-value-cell.is-empty .recipe-ingredient-empty-prompt');
    await expect(emptyIngredientPrompt).toHaveText('add ingredient');
    await expect(emptyIngredientPrompt).toHaveCSS('font-style', 'italic');
    await expect(emptyIngredientPrompt).toHaveCSS('text-align', 'left');
    expect(
      await emptyIngredientPrompt.evaluate((element) => getComputedStyle(element).fontFamily),
    ).toContain('Georgia');
    const titleFontSize = Number.parseFloat(
      await page
        .getByRole('heading', { name: 'Add Recipe' })
        .evaluate((element) => getComputedStyle(element).fontSize),
    );
    expect(titleFontSize).toBeGreaterThanOrEqual(21);
    expect(titleFontSize).toBeLessThanOrEqual(22);
    await expect(
      page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', {
        name: 'Recipe Tin',
        exact: true,
      }),
    ).toHaveAttribute('href', `/publications/${recipeTinId}`);
    await page.getByLabel('Name').fill('Sunday tomato soup');
    await page.getByLabel('Makes quantity').fill('3');
    await page.getByLabel('Makes thing').fill('baby cakes');
    await expect(page.getByLabel('Makes quantity')).toHaveAttribute('placeholder', 'Qty');
    await page.getByLabel('Serves').fill('1200');
    await expect(page.getByLabel('Serves')).toHaveValue('1200');
    await expect(page.getByLabel('State')).toBeVisible();
    await expect(page.locator('input[name="state"]')).toHaveValue('want_to_try');
    const nameBounds = await page.getByLabel('Name').boundingBox();
    const publicationBounds = await page
      .getByRole('combobox', { name: 'Publication' })
      .boundingBox();
    const stateBounds = await page.getByLabel('State').boundingBox();
    const tagsGroup = page.getByRole('group', { name: 'Tags' });
    const foodTypeBounds = await tagsGroup
      .getByRole('button', { name: 'Add Food Type' })
      .boundingBox();
    const enthusiasmBounds = await page
      .getByRole('combobox', { name: 'Enthusiasm', exact: true })
      .boundingBox();
    const stateEquipmentBounds = await page
      .getByRole('button', { name: 'Equipment: Select' })
      .boundingBox();
    if (
      !nameBounds ||
      !publicationBounds ||
      !stateBounds ||
      !foodTypeBounds ||
      !enthusiasmBounds ||
      !stateEquipmentBounds
    ) {
      throw new Error('Recipe metadata controls must have measurable bounds.');
    }
    const singlePicklistLabel = page.locator('.recipe-single-picklist > span').first();
    const multiPicklistLabel = page.getByRole('group', { name: 'Equipment' }).locator('legend');
    const tagsLabel = tagsGroup.locator('legend');
    await expect(singlePicklistLabel).toHaveCSS('font-size', '13px');
    await expect(multiPicklistLabel).toHaveCSS('font-size', '13px');
    await expect(tagsLabel).toHaveCSS('font-size', '14px');
    await expect(singlePicklistLabel).toHaveCSS('font-weight', '400');
    await expect(multiPicklistLabel).toHaveCSS('font-weight', '400');
    await expect(page.getByRole('combobox', { name: 'State', exact: true })).toHaveCSS(
      'font-weight',
      '400',
    );
    expect(stateBounds.y).toBeGreaterThan(nameBounds.y);
    expect(publicationBounds.height).toBe(nameBounds.height);
    expect(stateBounds.height).toBe(nameBounds.height);
    if (testInfo.project.name === 'Fold 6') {
      expect(enthusiasmBounds.y).toBeGreaterThan(stateBounds.y);
    } else {
      expect(Math.abs(stateBounds.y - enthusiasmBounds.y)).toBeLessThanOrEqual(1);
    }
    const servesBounds = await page.getByLabel('Serves').boundingBox();
    const makesFieldBounds = await page.locator('.recipe-makes-field').boundingBox();
    const makesQuantityBounds = await page.getByLabel('Makes quantity').boundingBox();
    const makesThingBounds = await page.getByLabel('Makes thing').boundingBox();
    expect(servesBounds?.height).toBe(stateBounds.height);
    expect(makesFieldBounds).not.toBeNull();
    expect(makesQuantityBounds).not.toBeNull();
    expect(makesThingBounds).not.toBeNull();
    if (makesFieldBounds && makesQuantityBounds && makesThingBounds) {
      expect(Math.abs(makesQuantityBounds.y - makesThingBounds.y)).toBeLessThanOrEqual(1);
      expect(makesQuantityBounds.width).toBeLessThanOrEqual(40);
      expect(
        Math.abs(
          makesThingBounds.x +
            makesThingBounds.width -
            (makesFieldBounds.x + makesFieldBounds.width),
        ),
      ).toBeLessThanOrEqual(1);
      for (const inputBounds of [makesQuantityBounds, makesThingBounds]) {
        expect(inputBounds.x).toBeGreaterThanOrEqual(makesFieldBounds.x);
        expect(inputBounds.y).toBeGreaterThanOrEqual(makesFieldBounds.y);
        expect(inputBounds.x + inputBounds.width).toBeLessThanOrEqual(
          makesFieldBounds.x + makesFieldBounds.width,
        );
        expect(inputBounds.y + inputBounds.height).toBeLessThanOrEqual(
          makesFieldBounds.y + makesFieldBounds.height,
        );
      }
    }
    await expect(page.getByLabel('Serves')).toHaveCSS('text-align', 'center');
    await expect(page.getByLabel('Makes quantity')).toHaveCSS('text-align', 'center');
    if (testInfo.project.name === 'Fold 6') {
      expect(servesBounds?.y).toBeGreaterThan(stateBounds.y);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        352,
      );
    } else {
      expect(Math.abs((servesBounds?.y ?? 0) - stateBounds.y)).toBeLessThanOrEqual(4);
      expect(Math.abs(stateEquipmentBounds.y - stateBounds.y)).toBeLessThanOrEqual(4);
      expect(stateEquipmentBounds.x).toBeGreaterThan(servesBounds?.x ?? 0);
    }
    await expect(page.getByLabel('Serves')).toHaveAttribute('name', 'serves');
    await expect(page.getByRole('combobox', { name: 'Enthusiasm', exact: true })).toContainText(
      'What am I feeling?',
    );
    const formBounds = await page.locator('.recipe-form').boundingBox();
    const notesBounds = await page.getByLabel('Notes (Markdown)').boundingBox();
    expect(Math.abs((notesBounds?.width ?? 0) - (formBounds?.width ?? 0))).toBeLessThanOrEqual(1);
    await expect(page.locator('.recipe-form-fields').first()).toHaveCSS('display', 'flex');
    await tagsGroup.getByRole('button', { name: 'Add Food Type' }).click();
    await page.getByRole('option', { name: 'Soup', exact: true }).click();
    await expect(tagsGroup.getByRole('button', { name: 'Remove Soup' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Times (min)' })).toBeVisible();
    await expect(page.getByLabel('Serves')).toBeVisible();
    for (const integerInput of await page
      .locator('.recipe-form input[inputmode="numeric"]')
      .all()) {
      await expect(integerInput).toHaveCSS('text-align', 'center');
    }
    await expect(page.locator('.recipe-form label[for="serves"] > span')).toHaveCSS(
      'text-align',
      'center',
    );
    await expect(page.locator('.recipe-time-total-row .recipe-time-field > span')).toHaveCSS(
      'text-align',
      'left',
    );
    await expect(page.locator('.recipe-time-fields')).toHaveCSS('display', 'flex');
    const timeSection = page.locator('.recipe-time-fieldset');
    const addTimeButton = timeSection.getByRole('button', { name: 'Add time' });
    const totalTime = page.locator('#total-time');
    await expect(addTimeButton).toBeVisible();
    await expect(totalTime).toHaveText('0');
    await expect(timeSection.getByRole('group')).toHaveCount(0);

    const mealButton = tagsGroup.getByRole('button', { name: 'Add Meal Type' });
    await mealButton.click();
    const dinnerOption = page.getByRole('option', { name: 'Dinner', exact: true });
    const mealMenuBounds = await page
      .getByRole('listbox', { name: 'Meal Type options' })
      .boundingBox();
    const viewportWidth = page.viewportSize()?.width ?? 0;
    expect(mealMenuBounds?.x).toBeGreaterThanOrEqual(0);
    expect(mealMenuBounds?.width).toBeLessThanOrEqual(viewportWidth);
    expect((mealMenuBounds?.x ?? 0) + (mealMenuBounds?.width ?? 0)).toBeLessThanOrEqual(
      viewportWidth,
    );
    await dinnerOption.click();
    await expect(tagsGroup.getByRole('button', { name: 'Remove Dinner' })).toBeVisible();
    await tagsGroup.getByRole('button', { name: 'Add Cuisine' }).click();
    await page.getByRole('option', { name: 'Italian', exact: true }).click();
    await expect(tagsGroup.getByRole('button', { name: 'Remove Italian' })).toBeVisible();
    await selectSinglePicklist(page, 'State', 'Want to Try');
    await selectSinglePicklist(page, 'Enthusiasm', 'Absolutely');
    await expect(page.getByLabel('Serves')).toHaveValue('1,200');
    for (const [index, timeEntry] of [
      { type: 'Prep', minutes: '1015' },
      { type: 'Mixing', minutes: '10' },
      { type: 'Cook', minutes: '30' },
    ].entries()) {
      await addTimeButton.click();
      const entry = timeSection.getByRole('group', { name: `Time entry ${index + 1}` });
      await entry.getByRole('textbox', { name: 'Minutes' }).fill(timeEntry.minutes);
      await entry.getByRole('combobox', { name: 'Time Type' }).click();
      await page.getByRole('option', { name: timeEntry.type, exact: true }).click();
    }
    await expect(totalTime).toHaveText('1,055');
    const lastTimeEntryBounds = await timeSection
      .getByRole('group', { name: 'Time entry 3' })
      .boundingBox();
    const totalTimeBounds = await totalTime.boundingBox();
    expect(lastTimeEntryBounds).not.toBeNull();
    expect(totalTimeBounds?.y).toBeGreaterThanOrEqual(
      (lastTimeEntryBounds?.y ?? 0) + (lastTimeEntryBounds?.height ?? 0),
    );
    await expect(page.getByRole('button', { name: 'Calculate total time' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Equipment: Select' }).click();
    await page.getByRole('button', { name: 'Medium skillet', exact: true }).click();
    await page.getByLabel('Notes (Markdown)').fill('Add **fresh** basil at the end.');

    const cookEntry = timeSection.getByRole('group', { name: 'Time entry 3' });
    await cookEntry.getByRole('textbox', { name: 'Minutes' }).fill('31');
    await cookEntry.getByRole('textbox', { name: 'Minutes' }).press('Tab');
    await expect(totalTime).toHaveText('1,056');
    await expect(page.getByLabel('Makes quantity')).toHaveValue('3');
    await page.getByRole('button', { name: 'Save recipe' }).click();

    await expect(page.getByRole('heading', { name: 'Sunday tomato soup' })).toBeVisible();
    await expect(page.locator('.recipe-serves-value')).toContainText('Serves 1,200');
    await expect(page.locator('.recipe-makes-value')).toHaveText('3 baby cakes');
    await expect(page.locator('.recipe-time-list > div:not(.recipe-total-time) dd')).toHaveText([
      '16 hr 55 min',
      '10 min',
      '31 min',
    ]);
    const timeList = page.locator('.recipe-time-list');
    const totalTimeEntry = timeList.locator('.recipe-total-time');
    await expect(timeList.locator('dt')).toHaveText(['Total time', 'Prep', 'Mixing', 'Cook']);
    await expect(totalTimeEntry).toContainText('17 hr 36 min');
    if (await page.evaluate(() => window.matchMedia('(max-width: 640px)').matches)) {
      await expect(totalTimeEntry).toHaveCSS('flex-basis', '100%');
      expect(
        await totalTimeEntry.evaluate((element) => getComputedStyle(element, '::after').display),
      ).toBe('none');
      const [totalTimeBounds, firstComponentBounds] = await Promise.all([
        totalTimeEntry.boundingBox(),
        timeList.locator('> div').nth(1).boundingBox(),
      ]);
      expect(totalTimeBounds).not.toBeNull();
      expect(firstComponentBounds).not.toBeNull();
      if (totalTimeBounds && firstComponentBounds) {
        expect(firstComponentBounds.y).toBeGreaterThanOrEqual(
          totalTimeBounds.y + totalTimeBounds.height,
        );
      }
    } else {
      expect(
        await totalTimeEntry.evaluate((element) => getComputedStyle(element, '::after').display),
      ).toBe('block');
    }
    const detailsAfterPhotoFreeHeading = page.locator(
      '.recipe-summary-layout-with-detail-heading > .recipe-detail-section',
    );
    await expect(detailsAfterPhotoFreeHeading).toHaveCount(1);
    await expect(detailsAfterPhotoFreeHeading).toHaveCSS('margin-top', '0px');
    await page.setViewportSize({ width: 1600, height: 1000 });
    const desktopDetailHeadingBounds = await page.locator('.recipe-detail-heading').boundingBox();
    const desktopDetailsBounds = await detailsAfterPhotoFreeHeading.boundingBox();
    const desktopEditLink = page.getByRole('link', { name: 'Edit' });
    await expect(desktopEditLink.locator('svg')).toBeVisible();
    await expect(desktopEditLink).toHaveAttribute('title', 'Edit recipe');
    const desktopEditBounds = await desktopEditLink.boundingBox();
    const desktopTitleBounds = await page
      .getByRole('heading', { name: 'Sunday tomato soup' })
      .boundingBox();
    const desktopFirstMarkerBounds = await page
      .locator('.recipe-detail-heading-actions .recipe-marker-toggle')
      .first()
      .boundingBox();
    const desktopActionsBounds = await page.locator('.recipe-detail-heading-actions').boundingBox();
    const desktopActionsStacked = await page
      .locator('.recipe-detail-heading')
      .getAttribute('data-actions-stacked');
    const desktopTitleContentBounds = await page.locator('.recipe-detail-title').boundingBox();
    expect(desktopDetailHeadingBounds).not.toBeNull();
    expect(desktopDetailsBounds).not.toBeNull();
    expect(desktopEditBounds?.height).toBe(36);
    expect(desktopTitleBounds).not.toBeNull();
    expect(desktopFirstMarkerBounds).not.toBeNull();
    expect(desktopActionsBounds).not.toBeNull();
    expect(desktopActionsStacked).toMatch(/^(true|false)$/);
    expect(desktopTitleBounds).not.toBeNull();
    expect(desktopTitleContentBounds).not.toBeNull();
    if (
      desktopDetailHeadingBounds &&
      desktopDetailsBounds &&
      desktopFirstMarkerBounds &&
      desktopActionsBounds &&
      desktopActionsStacked &&
      desktopTitleBounds &&
      desktopTitleContentBounds
    ) {
      expect(
        Math.abs(
          desktopDetailsBounds.y -
            (desktopDetailHeadingBounds.y + desktopDetailHeadingBounds.height) -
            8,
        ),
      ).toBeLessThanOrEqual(1);
      if (desktopActionsStacked === 'true') {
        expect(desktopActionsBounds.y).toBeGreaterThanOrEqual(
          desktopTitleContentBounds.y + desktopTitleContentBounds.height,
        );
        expect(desktopActionsBounds.x + desktopActionsBounds.width).toBeCloseTo(
          desktopDetailHeadingBounds.x + desktopDetailHeadingBounds.width,
          0,
        );
      } else {
        expect(desktopFirstMarkerBounds.y).toBeLessThan(
          desktopTitleBounds.y + desktopTitleBounds.height,
        );
        expect(desktopFirstMarkerBounds.y + desktopFirstMarkerBounds.height).toBeGreaterThan(
          desktopTitleBounds.y,
        );
        expect(desktopActionsBounds.x).toBeGreaterThanOrEqual(
          desktopTitleContentBounds.x + desktopTitleContentBounds.width,
        );
      }
    }
    const detailTitleSize = Number.parseFloat(
      await page
        .getByRole('heading', { name: 'Sunday tomato soup' })
        .evaluate((element) => getComputedStyle(element).fontSize),
    );
    const sectionTitleSize = Number.parseFloat(
      await page
        .getByRole('heading', { name: 'Recipe details' })
        .evaluate((element) => getComputedStyle(element).fontSize),
    );
    expect(detailTitleSize).toBeGreaterThanOrEqual(21);
    expect(detailTitleSize).toBeLessThanOrEqual(22);
    expect(sectionTitleSize).toBeGreaterThanOrEqual(21);
    expect(sectionTitleSize).toBeLessThanOrEqual(22);
    expect(
      (await page.locator('.recipe-detail-section').first().boundingBox())?.width,
    ).toBeGreaterThanOrEqual(1000);
    await expect(page.getByRole('main').getByRole('link', { name: 'Recipe Tin' })).toBeVisible();
    await expect(page.locator('.recipe-attribution')).toHaveCount(0);
    const detailLabels = await page
      .locator('.recipe-metadata:not(.recipe-time-list) dt:visible')
      .allTextContents();
    const detailMetadata = page.locator('.recipe-metadata:not(.recipe-time-list)').first();
    await expect(detailMetadata).toHaveCSS('display', 'flex');
    await expect(detailMetadata).toHaveCSS('flex-wrap', 'wrap');
    await expect(detailMetadata).toHaveCSS('row-gap', '11px');
    const savedTagList = page.getByRole('list', { name: 'Tags' });
    await expect(savedTagList).toContainText('Soup');
    await expect(savedTagList).toContainText('Dinner');
    await expect(savedTagList).toContainText('Italian');
    await expect(page.locator('.recipe-detail-times')).toHaveCSS('margin-top', '11px');
    await expect(page.locator('.recipe-time-list')).toHaveCSS('margin-top', '0px');
    await expect(page.locator('.recipe-time-list > div dt')).toHaveText([
      'Total time',
      'Prep',
      'Mixing',
      'Cook',
    ]);
    const timeDividerGeometry = await page.locator('.recipe-total-time').evaluate((element) => {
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
    expect(timeDividerGeometry).not.toBeNull();
    if (!timeDividerGeometry) {
      throw new Error('Expected the Total Time divider to have a following component time.');
    }
    expect(
      Math.abs(timeDividerGeometry.dividerCenter - timeDividerGeometry.fieldGapCenter),
    ).toBeLessThanOrEqual(1);
    expect(detailLabels).toEqual(['Serves', 'Makes', 'Equipment']);
    await expect(page.getByRole('heading', { name: 'Time Breakdown', exact: true })).toBeHidden();
    const mobileViewportWidth = testInfo.project.name === 'Fold 6' ? 307 : 390;
    await page.setViewportSize({ width: mobileViewportWidth, height: 844 });
    const mobileDetailHeadingBounds = await page.locator('.recipe-detail-heading').boundingBox();
    const mobileDetailsBounds = await detailsAfterPhotoFreeHeading.boundingBox();
    const mobileSummaryTitleBounds = await page.locator('.recipe-detail-title').boundingBox();
    const mobileSummaryActionsBounds = await page
      .locator('.recipe-detail-heading-actions')
      .boundingBox();
    expect(mobileDetailHeadingBounds).not.toBeNull();
    expect(mobileDetailsBounds).not.toBeNull();
    expect(mobileSummaryTitleBounds).not.toBeNull();
    expect(mobileSummaryActionsBounds).not.toBeNull();
    if (
      mobileDetailHeadingBounds &&
      mobileDetailsBounds &&
      mobileSummaryTitleBounds &&
      mobileSummaryActionsBounds
    ) {
      expect(
        Math.abs(
          mobileDetailsBounds.y -
            (mobileDetailHeadingBounds.y + mobileDetailHeadingBounds.height) -
            8,
        ),
      ).toBeLessThanOrEqual(1);
      expect(mobileSummaryActionsBounds.y).toBeGreaterThanOrEqual(
        mobileSummaryTitleBounds.y + mobileSummaryTitleBounds.height,
      );
    }
    const timesSection = page.locator('.recipe-detail-times');
    const timesHeading = page.getByRole('heading', { name: 'Time Breakdown', exact: true });
    await expect(timesHeading).toBeVisible();
    await expect(timesHeading).toHaveCSS('font-size', '18px');
    await expect(timesHeading).toHaveCSS('color', 'rgb(4, 31, 85)');
    await expect(timesHeading).toHaveCSS('font-variant-caps', 'all-small-caps');
    await expect(timesSection).toHaveCSS('border-top-width', '1px');
    await expect(timesSection).toHaveCSS('border-top-style', 'solid');
    await expect(timesSection).toContainText('Prep');
    await expect(timesSection).toContainText('Total time');
    await expect(
      page.locator('.recipe-metadata:not(.recipe-time-list) dt').filter({ hasText: 'Total time' }),
    ).toHaveCount(0);
    await expect(page.locator('.recipe-total-time')).toHaveCSS('flex-basis', '100%');
    expect(
      await page
        .locator('.recipe-total-time')
        .evaluate((element) => getComputedStyle(element, '::after').display),
    ).toBe('none');
    const [mobileTotalTimeBounds, mobileFirstComponentBounds] = await Promise.all([
      page.locator('.recipe-total-time').boundingBox(),
      page.locator('.recipe-time-list > div').nth(1).boundingBox(),
    ]);
    expect(mobileTotalTimeBounds).not.toBeNull();
    expect(mobileFirstComponentBounds).not.toBeNull();
    if (mobileTotalTimeBounds && mobileFirstComponentBounds) {
      expect(mobileFirstComponentBounds.y).toBeGreaterThanOrEqual(
        mobileTotalTimeBounds.y + mobileTotalTimeBounds.height,
      );
    }
    await expect(page.getByText('Add fresh basil at the end.')).toBeVisible();
    await page.setViewportSize({ width: 1600, height: 1000 });

    const recipeId = new URL(page.url()).pathname.split('/').at(-1);
    expect(recipeId).toBeTruthy();
    const headers = {
      apikey: config.anonKey,
      Authorization: `Bearer ${user.accessToken}`,
    };
    const recipeResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=id,publication_id,version,total_time_minutes,serves,makes_quantity,makes_thing&id=eq.${recipeId}`,
      { headers },
    );
    expect(await recipeResponse.json()).toEqual([
      {
        id: recipeId,
        publication_id: recipeTinId,
        version: 1,
        total_time_minutes: 1056,
        serves: 1200,
        makes_quantity: 3,
        makes_thing: 'baby cakes',
      },
    ]);

    const createHistory = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=event_type,actor_user_id&record_id=eq.${recipeId}`,
      { headers },
    );
    expect(await createHistory.json()).toEqual([
      { event_type: 'recipe.created', actor_user_id: user.id },
    ]);

    await page.goto('/recipes');
    await expect(page.getByRole('heading', { name: 'Recipe Tin', level: 1 })).toBeVisible();
    const recipeTinMain = page.locator('main.recipes-main');
    await expect(recipeTinMain).toBeVisible();
    expect((await recipeTinMain.boundingBox())?.width).toBeGreaterThanOrEqual(1150);
    await page.getByRole('button', { name: 'Choose List columns' }).click();
    const opinionColumn = page.getByRole('checkbox', { name: 'Opinion', exact: true });
    await opinionColumn.focus();
    await opinionColumn.press('Space');
    await expect(opinionColumn).toBeChecked();
    await page.getByRole('button', { name: 'Choose List columns' }).click();
    await expect(page.getByRole('columnheader', { name: 'Opinion' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Last saved' })).toHaveCount(0);
    const recipeRow = page.getByRole('row', { name: /Sunday tomato soup/ });
    await expect(recipeRow).toContainText('Absolutely');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('columnheader', { name: 'Food Type' })).toBeHidden();
    await expect(page.getByRole('columnheader', { name: 'State' })).toBeHidden();
    await expect(recipeRow.locator('td[data-explorer-column="publication"]')).toHaveCount(0);
    for (const column of ['name', 'visibility', 'opinion']) {
      await expect(recipeRow.locator(`td[data-explorer-column="${column}"]`)).toBeVisible();
    }
    await expect(recipeRow.locator('td[data-explorer-column="total_time_minutes"]')).toBeHidden();
    await recipeRow.getByRole('link', { name: 'Sunday tomato soup', exact: true }).click();

    await expect(
      page.locator('.recipe-summary-layout-with-detail-heading > .recipe-detail-section'),
    ).toHaveCSS('margin-top', '0px');
    const mobileEditLink = page.getByRole('link', { name: 'Edit' });
    await expect(mobileEditLink.locator('svg')).toBeVisible();
    await expect(mobileEditLink).toHaveAttribute('title', 'Edit recipe');
    const mobileEditBounds = await mobileEditLink.boundingBox();
    const mobileActionsBounds = await page.locator('.recipe-detail-heading-actions').boundingBox();
    const mobileTitleContentBounds = await page.locator('.recipe-detail-title').boundingBox();
    const mobileHeadingBounds = await page.locator('.recipe-detail-heading').boundingBox();
    expect(mobileEditBounds?.height).toBe(36);
    expect(mobileActionsBounds).not.toBeNull();
    expect(mobileTitleContentBounds).not.toBeNull();
    expect(mobileHeadingBounds).not.toBeNull();
    if (mobileActionsBounds && mobileTitleContentBounds && mobileHeadingBounds) {
      expect(mobileActionsBounds.y).toBeGreaterThanOrEqual(
        mobileTitleContentBounds.y + mobileTitleContentBounds.height,
      );
      expect(mobileActionsBounds.x + mobileActionsBounds.width).toBeCloseTo(
        mobileHeadingBounds.x + mobileHeadingBounds.width,
        0,
      );
    }
    await expect(mobileEditLink).toHaveCSS('position', 'relative');
    await expect(mobileEditLink).toHaveCSS('height', '36px');
    const mobileEditHitArea = await mobileEditLink.evaluate((element) =>
      getComputedStyle(element, '::before'),
    );
    expect(mobileEditHitArea.position).toBe('absolute');
    expect(mobileEditHitArea.top).toBe('-8px');
    expect(mobileEditHitArea.bottom).toBe('-8px');
    await mobileEditLink.click();
    await expect(page.getByLabel('Serves')).toHaveValue('1,200');
    const prepEntry = timeSection.getByRole('group', { name: 'Time entry 1' });
    const mixingEntry = timeSection.getByRole('group', { name: 'Time entry 2' });
    await expect(prepEntry.getByRole('textbox', { name: 'Minutes' })).toHaveValue('1,015');
    await expect(mixingEntry.getByRole('textbox', { name: 'Minutes' })).toHaveValue('10');
    await expect(cookEntry.getByRole('textbox', { name: 'Minutes' })).toHaveValue('31');
    await expect(page.locator('#total-time')).toHaveText('1,056');
    const mobileNameBounds = await page.getByLabel('Name').boundingBox();
    const mobilePublicationBounds = await page
      .getByRole('combobox', { name: 'Publication' })
      .boundingBox();
    const mobileTagsGroup = page.getByRole('group', { name: 'Tags' });
    const tagsBounds = await mobileTagsGroup.boundingBox();
    expect(mobilePublicationBounds?.height).toBe(mobileNameBounds?.height);
    expect(tagsBounds?.x).toBeGreaterThanOrEqual(0);
    expect((tagsBounds?.x ?? 0) + (tagsBounds?.width ?? 0)).toBeLessThanOrEqual(390);
    await expect(mobileTagsGroup.locator('legend')).toHaveCSS('font-size', '14px');
    await expect(mobileTagsGroup.getByRole('button', { name: 'Remove Soup' })).toBeVisible();
    await expect(mobileTagsGroup.getByRole('button', { name: 'Remove Dinner' })).toBeVisible();
    await expect(mobileTagsGroup.getByRole('button', { name: 'Remove Italian' })).toBeVisible();
    const mobileStateBounds = await page
      .getByRole('combobox', { name: 'State', exact: true })
      .boundingBox();
    const mobileServesBounds = await page.getByLabel('Serves').boundingBox();
    expect(mobileServesBounds?.height).toBe(mobileStateBounds?.height);
    await selectSinglePicklist(page, 'State', 'Tried');
    await selectSinglePicklist(page, 'Verdict', 'Favorite');
    await page.getByLabel('Name').fill('Sunday tomato and basil soup');
    await prepEntry.getByRole('textbox', { name: 'Minutes' }).fill('15');
    await cookEntry.getByRole('textbox', { name: 'Minutes' }).fill('45');
    await cookEntry.getByRole('textbox', { name: 'Minutes' }).press('Tab');
    await expect(page.locator('#total-time')).toHaveText('70');
    await page.getByRole('button', { name: 'Save recipe' }).click();

    await expect(page.getByRole('heading', { name: 'Sunday tomato and basil soup' })).toBeVisible();
    await page.goto('/recipes');
    await expect(page.getByRole('row', { name: /Sunday tomato and basil soup/ })).toContainText(
      'Favorite',
    );
    await page
      .getByRole('row', { name: /Sunday tomato and basil soup/ })
      .getByRole('link', { name: 'Sunday tomato and basil soup', exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}$`));
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Sunday tomato and basil soup' })).toBeVisible();
    const triedDetailLabels = await page
      .locator('.recipe-metadata:not(.recipe-time-list) dt:visible')
      .allTextContents();
    expect(triedDetailLabels).not.toContain('State');
    expect(triedDetailLabels).not.toContain('Verdict');

    const updatedRecipe = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=id,version,total_time_minutes&id=eq.${recipeId}`,
      { headers },
    );
    expect(await updatedRecipe.json()).toEqual([
      { id: recipeId, version: 2, total_time_minutes: 70 },
    ]);
    const history = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=event_type,actor_user_id&record_id=eq.${recipeId}&order=created_at.asc`,
      { headers },
    );
    expect(await history.json()).toEqual([
      { event_type: 'recipe.created', actor_user_id: user.id },
      { event_type: 'recipe.updated', actor_user_id: user.id },
    ]);

    await page.getByRole('link', { name: 'Edit' }).click();
    await selectSinglePicklist(page, 'State', 'Will not try');
    await page.getByLabel('Reason').fill('Contains an ingredient I avoid.');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Sunday tomato and basil soup' })).toBeVisible();
    await expect(page.locator('.recipe-metadata').first()).toContainText('Will not try');
    await expect(page.locator('.recipe-metadata').first()).toContainText(
      'Contains an ingredient I avoid.',
    );
    const willNotTryLabels = await page
      .locator('.recipe-metadata:not(.recipe-time-list) dt:visible')
      .allTextContents();
    expect(willNotTryLabels).toContain('State');
    expect(willNotTryLabels).toContain('Reason');
    expect(willNotTryLabels).not.toContain('Food Type');
    expect(willNotTryLabels).not.toContain('Meal Type');
    expect(willNotTryLabels).not.toContain('Cuisine');
    await page.goto('/recipes');
    await expect(page.getByRole('row', { name: /Sunday tomato and basil soup/ })).toContainText(
      'Contains an ingredient I avoid.',
    );
  } finally {
    await deleteTestUser(request, user);
  }
});

test('private recipe detail hides evaluation metadata except for Will not try @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Metadata visibility fixture');
    await page.getByLabel('Serves').fill('4');
    const tagGroup = page.getByRole('group', { name: 'Tags' });
    for (const [setName, tagName] of [
      ['Food Type', 'Soup'],
      ['Meal Type', 'Dinner'],
      ['Cuisine', 'Italian'],
    ]) {
      await tagGroup.getByRole('button', { name: `Add ${setName}` }).click();
      await page.getByRole('option', { name: tagName, exact: true }).click();
    }
    await selectSinglePicklist(page, 'Enthusiasm', 'Specific occasion');
    await page.getByLabel('Occasion Details').fill('Sunday brunch');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Metadata visibility fixture' })).toBeVisible();

    async function expectHiddenMetadata(labels: string[]) {
      const visibleLabels = await page
        .locator('.recipe-metadata:not(.recipe-time-list) dt:visible')
        .allTextContents();
      for (const label of labels) expect(visibleLabels).not.toContain(label);
      await expect(page.locator('.recipe-detail-classification')).toHaveCount(0);
    }

    await expectHiddenMetadata(['State', 'Enthusiasm', 'Occasion Details']);
    const detailTags = page.getByRole('list', { name: 'Tags' });
    await expect(detailTags).toContainText('Soup');
    await expect(detailTags).toContainText('Dinner');
    await expect(detailTags).toContainText('Italian');
    const wantToTryLabels = await page
      .locator('.recipe-metadata:not(.recipe-time-list) dt:visible')
      .allTextContents();
    expect(wantToTryLabels).toContain('Serves');
    async function expectDetailFits(width: number) {
      await page.setViewportSize({ width, height: 844 });
      if (width <= 761) {
        await expect(page.locator('.recipe-detail-heading')).toHaveAttribute(
          'data-actions-stacked',
          'true',
        );
      }
      const bounds = await page.locator('.recipe-print-metadata').boundingBox();
      const documentSize = await page.evaluate(() => ({
        content: document.documentElement.scrollWidth,
        viewport: document.documentElement.clientWidth,
      }));
      expect(bounds).not.toBeNull();
      if (bounds) {
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      }
      expect(documentSize.content).toBeLessThanOrEqual(documentSize.viewport);
    }

    await expectDetailFits(1280);
    await expectDetailFits(761);
    await expectDetailFits(760);
    await expectDetailFits(390);

    await page.getByRole('link', { name: 'Edit' }).click();
    const editTags = page.getByRole('group', { name: 'Tags' });
    await expect(editTags.getByRole('button', { name: 'Remove Soup' })).toBeVisible();
    await expect(editTags.getByRole('button', { name: 'Remove Dinner' })).toBeVisible();
    await expect(editTags.getByRole('button', { name: 'Remove Italian' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Enthusiasm', exact: true })).toContainText(
      'Specific occasion',
    );
    await expect(page.getByLabel('Occasion Details')).toHaveValue('Sunday brunch');

    await selectSinglePicklist(page, 'State', 'Tried');
    await selectSinglePicklist(page, 'Verdict', 'Favorite');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Metadata visibility fixture' })).toBeVisible();
    await expectHiddenMetadata(['State', 'Verdict']);

    await page.getByRole('link', { name: 'Edit' }).click();
    await selectSinglePicklist(page, 'State', 'Will not try');
    await page.getByLabel('Reason').fill('Contains an ingredient I avoid.');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Metadata visibility fixture' })).toBeVisible();
    const unavailableMadeAction = page.locator(
      '.recipe-made-action-trigger[data-state="will-not-try"]',
    );
    await expect(unavailableMadeAction).toBeDisabled();
    await expect(unavailableMadeAction.locator('.recipe-will-not-try-icon')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    await expect(unavailableMadeAction.locator('.recipe-made-pot')).toBeVisible();
    await expect(unavailableMadeAction.locator('.recipe-made-unavailable-x')).toHaveText('✘');
    expect(
      (await unavailableMadeAction.locator('.recipe-will-not-try-icon').boundingBox())?.width,
    ).toBe(36);
    const visibleLabels = await page
      .locator('.recipe-metadata:not(.recipe-time-list) dt:visible')
      .allTextContents();
    expect(visibleLabels).toContain('State');
    expect(visibleLabels).toContain('Reason');
    for (const label of [
      'Verdict',
      'Enthusiasm',
      'Occasion Details',
      'Food Type',
      'Meal Type',
      'Cuisine',
    ]) {
      expect(visibleLabels).not.toContain(label);
    }
    await expect(page.locator('.recipe-metadata').first()).toContainText('Will not try');
    await expect(page.locator('.recipe-metadata').first()).toContainText(
      'Contains an ingredient I avoid.',
    );
    await expectDetailFits(1280);
    await expectDetailFits(761);
    await expectDetailFits(760);
    await expectDetailFits(390);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Rating is edited from detail with labeled choices and remains numeric in lists @e2e @a11y', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const recipeName =
    'Negative rating layout with a title that should truncate before its numeric rating and recipe markers in narrow mobile lists';

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill(recipeName);
    await selectSinglePicklist(page, 'State', 'Tried');
    await page.getByLabel('Serves').fill('4');
    await expect(page.getByRole('combobox', { name: 'Rating', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Manage recipe photos' }).click();
    const photoDialog = page.getByRole('dialog', { name: 'Manage recipe photos' });
    await photoDialog.getByLabel('Choose recipe photos').setInputFiles({
      name: 'rating-feedback-layout.png',
      mimeType: 'image/png',
      buffer: await sharp({
        create: {
          width: 120,
          height: 180,
          channels: 3,
          background: { r: 126, g: 154, b: 116 },
        },
      })
        .png()
        .toBuffer(),
    });
    await photoDialog.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: recipeName })).toBeVisible();
    await expect(page.locator('.recipe-photo-feature-image')).toBeVisible();
    const recipeId = new URL(page.url()).pathname.split('/').at(-1);
    expect(recipeId).toBeTruthy();
    const rating = page.locator('.recipe-rating-action-trigger');
    const recipeDetailsHeading = page.getByRole('heading', { name: 'Recipe details' });
    const detailsHeadingBeforeRating = await recipeDetailsHeading.boundingBox();
    expect(detailsHeadingBeforeRating).not.toBeNull();
    if (!detailsHeadingBeforeRating) {
      throw new Error('Expected the Recipe details heading to have visible bounds.');
    }
    const detailsHeadingBeforeRatingScrollY = await page.evaluate(() => window.scrollY);
    await expect(rating).toHaveAccessibleName('Rating: Unrated');
    await expect(page.locator('.recipe-detail-rating-metadata')).toHaveCount(0);

    async function expectRatingNumberInPalm(gesture: 'palm-down' | 'thumbs-down' | 'thumbs-up') {
      const viewport = page.viewportSize();
      expect(viewport).not.toBeNull();
      if (!viewport) {
        throw new Error('Expected the Rating test page to have a viewport size.');
      }
      const mobileOffset = viewport.width <= 640 ? 1 : 0;
      const [numberBounds, numberTextBounds, palmBounds, handBounds, triggerBounds] =
        await Promise.all([
          rating.locator('.recipe-rating-number').boundingBox(),
          rating.locator('.recipe-rating-number').evaluate((element) => {
            const range = document.createRange();
            range.selectNodeContents(element);
            const bounds = range.getBoundingClientRect();
            return { x: bounds.x, width: bounds.width };
          }),
          rating.locator('.recipe-rating-palm').boundingBox(),
          rating.locator('.recipe-rating-hand').boundingBox(),
          rating.boundingBox(),
        ]);
      expect(numberBounds).not.toBeNull();
      expect(palmBounds).not.toBeNull();
      expect(handBounds).not.toBeNull();
      expect(triggerBounds).not.toBeNull();
      expect(numberTextBounds.width).toBeGreaterThan(0);
      if (!numberBounds || !palmBounds || !handBounds || !triggerBounds) {
        throw new Error('Expected the Rating number, palm area, and hand artwork.');
      }

      if (gesture === 'thumbs-down') {
        expect(triggerBounds.width).toBe(36);
        expect(triggerBounds.height).toBe(36);
        expect(Math.abs(handBounds.y - triggerBounds.y - 12 - mobileOffset)).toBeLessThanOrEqual(1);
        expect(Math.abs(palmBounds.y - triggerBounds.y - 16 - mobileOffset)).toBeLessThanOrEqual(1);
      }
      if (gesture === 'thumbs-up') {
        expect(triggerBounds.width).toBe(36);
        expect(triggerBounds.height).toBe(36);
        expect(Math.abs(handBounds.y - triggerBounds.y - 1 - mobileOffset)).toBeLessThanOrEqual(1);
        expect(Math.abs(palmBounds.y - triggerBounds.y - 17 - mobileOffset)).toBeLessThanOrEqual(1);
      }

      const expectedPalmCenter = {
        'palm-down': { x: 24, y: 19 },
        'thumbs-down': { x: 16, y: 12 },
        'thumbs-up': { x: 20, y: 24 },
      }[gesture];
      const numberCenterX = numberBounds.x + numberBounds.width / 2;
      const numberCenterY = numberBounds.y + numberBounds.height / 2;
      const numberTextCenterX = numberTextBounds.x + numberTextBounds.width / 2;
      const palmCenterX = palmBounds.x + palmBounds.width / 2;
      const palmCenterY = palmBounds.y + palmBounds.height / 2;
      expect(palmBounds.x).toBeGreaterThanOrEqual(handBounds.x);
      expect(palmBounds.x + palmBounds.width).toBeLessThanOrEqual(handBounds.x + handBounds.width);
      expect(palmBounds.y).toBeGreaterThanOrEqual(handBounds.y);
      expect(palmBounds.y + palmBounds.height).toBeLessThanOrEqual(
        handBounds.y + handBounds.height,
      );
      expect(Math.abs(numberCenterX - palmCenterX)).toBeLessThanOrEqual(1);
      expect(Math.abs(numberCenterY - palmCenterY)).toBeLessThanOrEqual(1);
      expect(Math.abs(numberTextCenterX - palmCenterX)).toBeLessThanOrEqual(1);
      expect(Math.abs(palmCenterX - (handBounds.x + expectedPalmCenter.x))).toBeLessThanOrEqual(1);
      expect(Math.abs(palmCenterY - (handBounds.y + expectedPalmCenter.y))).toBeLessThanOrEqual(1);
      const filledShape = rating.locator('.recipe-rating-hand > path:first-child');
      await expect(filledShape).not.toHaveCSS('fill', 'none');
    }

    async function expectDesktopMarkersCenteredOnPalm() {
      const viewport = page.viewportSize();
      expect(viewport).not.toBeNull();
      if (!viewport) {
        throw new Error('Expected the Rating test page to have a viewport size.');
      }
      if (viewport.width < 641) {
        return;
      }

      const starToggle = page.getByRole('button', { name: 'Star recipe' });
      const heartToggle = page.getByRole('button', { name: 'Heart recipe' });
      const [
        starButtonBounds,
        heartButtonBounds,
        starIconBounds,
        heartIconBounds,
        palmBounds,
        ratingBounds,
      ] = await Promise.all([
        starToggle.boundingBox(),
        heartToggle.boundingBox(),
        starToggle.locator('svg').boundingBox(),
        heartToggle.locator('svg').boundingBox(),
        rating.locator('.recipe-rating-palm[data-gesture="thumbs-up"]').boundingBox(),
        rating.boundingBox(),
      ]);
      expect(starButtonBounds).not.toBeNull();
      expect(heartButtonBounds).not.toBeNull();
      expect(starIconBounds).not.toBeNull();
      expect(heartIconBounds).not.toBeNull();
      expect(palmBounds).not.toBeNull();
      expect(ratingBounds).not.toBeNull();
      if (
        !starButtonBounds ||
        !heartButtonBounds ||
        !starIconBounds ||
        !heartIconBounds ||
        !palmBounds ||
        !ratingBounds
      ) {
        throw new Error('Expected the Rating, Star, and Heart controls to have visible bounds.');
      }

      expect(starButtonBounds.width).toBe(36);
      expect(starButtonBounds.height).toBe(36);
      expect(heartButtonBounds.width).toBe(36);
      expect(heartButtonBounds.height).toBe(36);
      expect(Math.abs(starButtonBounds.y - ratingBounds.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(heartButtonBounds.y - ratingBounds.y)).toBeLessThanOrEqual(1);
      const palmCenterY = palmBounds.y + palmBounds.height / 2;
      expect(
        Math.abs(starIconBounds.y + starIconBounds.height / 2 - palmCenterY),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(heartIconBounds.y + heartIconBounds.height / 2 - palmCenterY),
      ).toBeLessThanOrEqual(1);
    }

    async function expectClearGlyph() {
      const hand = rating.locator('.recipe-rating-hand');
      const palm = rating.locator('.recipe-rating-palm[data-gesture="clear"]');
      const question = palm.locator('.recipe-rating-question');
      await expect(hand).toHaveAttribute('data-gesture', 'clear');
      await expect(question).toHaveText('?');
      await expect(hand.locator('path:first-child')).toHaveCSS('fill', 'none');

      const [handBounds, palmBounds, questionBounds, triggerBounds] = await Promise.all([
        hand.boundingBox(),
        palm.boundingBox(),
        question.boundingBox(),
        rating.boundingBox(),
      ]);
      expect(handBounds).not.toBeNull();
      expect(palmBounds).not.toBeNull();
      expect(questionBounds).not.toBeNull();
      expect(triggerBounds).not.toBeNull();
      if (!handBounds || !palmBounds || !questionBounds || !triggerBounds) {
        throw new Error('Expected the cleared Rating glyph to have visible bounds.');
      }

      expect(triggerBounds.width).toBe(36);
      expect(triggerBounds.height).toBe(36);
      const viewport = page.viewportSize();
      expect(viewport).not.toBeNull();
      if (!viewport) {
        throw new Error('Expected the Rating test page to have a viewport size.');
      }
      const mobileOffset = viewport.width <= 640 ? 1 : 0;
      expect(Math.abs(handBounds.y - triggerBounds.y - 1 - mobileOffset)).toBeLessThanOrEqual(1);
      expect(Math.abs(palmBounds.y - triggerBounds.y - 17 - mobileOffset)).toBeLessThanOrEqual(1);
      const palmCenterX = palmBounds.x + palmBounds.width / 2;
      const palmCenterY = palmBounds.y + palmBounds.height / 2;
      expect(Math.abs(palmCenterX - (handBounds.x + 20))).toBeLessThanOrEqual(1);
      expect(
        Math.abs(questionBounds.x + questionBounds.width / 2 - palmCenterX),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(questionBounds.y + questionBounds.height / 2 - palmCenterY),
      ).toBeLessThanOrEqual(1);
    }

    async function expectRatingFeedbackRightAligned(message: string) {
      const feedback = page.locator('.recipe-action-feedback-region');
      const actionRow = page.locator('.recipe-detail-heading-actions');
      const status = feedback.getByRole('status');
      await expect(status).toHaveText(message);

      const [
        feedbackBounds,
        actionBounds,
        statusBounds,
        visibleControlBottom,
        feedbackTop,
        paddingTop,
        textBounds,
        paddingRight,
        lastMadeBounds,
        actionsStacked,
      ] = await Promise.all([
        feedback.boundingBox(),
        actionRow.boundingBox(),
        status.boundingBox(),
        actionRow
          .locator('button:visible, a:visible')
          .evaluateAll((elements) =>
            Math.max(...elements.map((element) => element.getBoundingClientRect().bottom)),
          ),
        feedback.evaluate((element) => getComputedStyle(element).top),
        feedback.evaluate((element) => getComputedStyle(element).paddingTop),
        status.evaluate((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const bounds = range.getBoundingClientRect();
          return { right: bounds.right };
        }),
        feedback.evaluate((element) => getComputedStyle(element).paddingRight),
        actionRow.locator('.recipe-made-last-made').boundingBox(),
        page.locator('.recipe-detail-heading').getAttribute('data-actions-stacked'),
      ]);
      expect(feedbackBounds).not.toBeNull();
      expect(actionBounds).not.toBeNull();
      expect(statusBounds).not.toBeNull();
      if (!feedbackBounds || !actionBounds || !statusBounds) {
        throw new Error('Expected the Rating feedback and action row to have visible bounds.');
      }

      expect(feedbackBounds.width).toBeLessThan(160);
      expect(
        Math.abs(feedbackBounds.x + feedbackBounds.width - actionBounds.x - actionBounds.width),
      ).toBeLessThanOrEqual(1);
      const buttonToTextGap = statusBounds.y - visibleControlBottom;
      const viewport = page.viewportSize();
      expect(
        buttonToTextGap,
        `Expected 4px between controls and text; got ${buttonToTextGap}px ` +
          `(status y ${statusBounds.y}, controls bottom ${visibleControlBottom}, ` +
          `feedback y ${feedbackBounds.y}, action bottom ${actionBounds.y + actionBounds.height}, ` +
          `feedback top ${feedbackTop}, padding top ${paddingTop}, viewport width ${viewport?.width}, ` +
          `Last Made ${JSON.stringify(lastMadeBounds)}, stacked ${actionsStacked})`,
      ).toBeCloseTo(4, 0);
      expect(
        Math.abs(
          textBounds.right -
            (feedbackBounds.x + feedbackBounds.width - Number.parseFloat(paddingRight)),
        ),
      ).toBeLessThanOrEqual(1);
      if (lastMadeBounds && (actionsStacked === 'true' || (viewport && viewport.width <= 640))) {
        expect(statusBounds.y + statusBounds.height).toBeLessThanOrEqual(lastMadeBounds.y);
      }
    }

    async function expectRecipePhotoBelowRatingFeedback() {
      const feedbackText = page.locator('.recipe-action-feedback-region').getByRole('status');
      const photo = page.locator('.recipe-photo-feature-image');
      await expect(feedbackText).toHaveText('Rating cleared.');
      await expect(photo).toBeVisible();
      await expect(page.locator('.recipe-action-feedback-region')).toHaveCSS(
        'background-color',
        'rgba(0, 0, 0, 0)',
      );

      const [textBounds, photoBounds, lastMadeBounds] = await Promise.all([
        feedbackText.evaluate((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const bounds = range.getBoundingClientRect();
          return { bottom: bounds.bottom };
        }),
        photo.boundingBox(),
        page.locator('.recipe-made-last-made').boundingBox(),
      ]);
      expect(photoBounds).not.toBeNull();
      if (!photoBounds) {
        throw new Error('Expected the recipe photo to have visible bounds.');
      }

      const gap =
        photoBounds.y -
        (lastMadeBounds ? lastMadeBounds.y + lastMadeBounds.height : textBounds.bottom);
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThanOrEqual(lastMadeBounds ? 16 : 3);
    }

    await expectClearGlyph();
    const clearGlyphViewport = page.viewportSize();
    expect(clearGlyphViewport).not.toBeNull();
    if (!clearGlyphViewport) {
      throw new Error('Expected the clear-glyph test page to have a viewport size.');
    }
    await page.setViewportSize({ width: 320, height: clearGlyphViewport.height });
    await expectClearGlyph();
    await page.setViewportSize(clearGlyphViewport);
    await rating.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu', { name: 'Rating choices' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitemradio')).toHaveCount(9);
    await expect(menu.locator('.recipe-rating-choice-value')).toHaveText([
      '5',
      '4',
      '3',
      '2',
      '1',
      '0',
      '-1',
      '-3',
      '-5',
    ]);
    await expect(menu.locator('.recipe-rating-choice-label')).toHaveText([
      'Amazing',
      'Great',
      'Good',
      'Decent',
      'Okay',
      'Eh',
      'Needs work',
      'Bad',
      'NO',
    ]);
    const positiveChoice = menu.getByRole('menuitemradio', { name: '5, Amazing' });
    const neutralChoice = menu.getByRole('menuitemradio', { name: '0, Eh' });
    const negativeChoice = menu.getByRole('menuitemradio', { name: '-5, NO' });
    const positiveValue = positiveChoice.locator('.recipe-rating-choice-value');
    const neutralValue = neutralChoice.locator('.recipe-rating-choice-value');
    const negativeValue = negativeChoice.locator('.recipe-rating-choice-value');
    const positiveLabel = positiveChoice.locator('.recipe-rating-choice-label');
    const neutralLabel = neutralChoice.locator('.recipe-rating-choice-label');
    const negativeLabel = negativeChoice.locator('.recipe-rating-choice-label');
    await expect(positiveChoice).toHaveAttribute('data-tone', 'positive');
    await expect(neutralChoice).toHaveAttribute('data-tone', 'neutral');
    await expect(negativeChoice).toHaveAttribute('data-tone', 'negative');
    const positiveToneColor = 'color(srgb 0.276078 0.473725 0.235294)';
    const neutralToneColor = 'color(srgb 0.486275 0.385882 0.0470588)';
    const negativeToneColor = 'color(srgb 0.592941 0.225882 0.181961)';
    await expect(positiveValue).toHaveCSS('color', positiveToneColor);
    await expect(positiveLabel).toHaveCSS('color', positiveToneColor);
    await expect(neutralValue).toHaveCSS('color', neutralToneColor);
    await expect(neutralLabel).toHaveCSS('color', neutralToneColor);
    await expect(negativeValue).toHaveCSS('color', negativeToneColor);
    await expect(negativeLabel).toHaveCSS('color', negativeToneColor);
    await expect(positiveValue).toHaveCSS('justify-self', 'end');
    await expect(negativeValue).toHaveCSS('justify-self', 'end');
    await expect(positiveLabel).toHaveCSS('justify-self', 'center');
    await expect(negativeLabel).toHaveCSS('justify-self', 'center');
    const [positiveValueBounds, negativeValueBounds, positiveLabelBounds, negativeLabelBounds] =
      await Promise.all([
        positiveValue.boundingBox(),
        negativeValue.boundingBox(),
        positiveLabel.boundingBox(),
        negativeLabel.boundingBox(),
      ]);
    expect(positiveValueBounds).not.toBeNull();
    expect(negativeValueBounds).not.toBeNull();
    expect(positiveLabelBounds).not.toBeNull();
    expect(negativeLabelBounds).not.toBeNull();
    if (
      !positiveValueBounds ||
      !negativeValueBounds ||
      !positiveLabelBounds ||
      !negativeLabelBounds
    ) {
      throw new Error('Expected Rating values and labels to have visible bounds.');
    }
    expect(
      Math.abs(
        positiveValueBounds.x +
          positiveValueBounds.width -
          negativeValueBounds.x -
          negativeValueBounds.width,
      ),
    ).toBeLessThanOrEqual(1);
    expect(
      positiveLabelBounds.x - (positiveValueBounds.x + positiveValueBounds.width),
    ).toBeGreaterThanOrEqual(4);
    expect(
      negativeLabelBounds.x - (negativeValueBounds.x + negativeValueBounds.width),
    ).toBeGreaterThanOrEqual(4);
    await expect(menu.getByRole('menuitem')).toHaveCount(1);
    const clearItem = menu.getByRole('menuitem').last();
    await expect(clearItem).toHaveText('Clear');
    await expect(clearItem.locator('.recipe-rating-hand')).toHaveCount(0);
    const clearLabel = clearItem.locator('.recipe-rating-clear-label');
    await expect(clearLabel).toHaveCSS('color', neutralToneColor);
    const [
      menuBounds,
      ratingBounds,
      clearBounds,
      clearLabelBounds,
      menuPadding,
      menuMarginLeft,
      choicePadding,
    ] = await Promise.all([
      menu.boundingBox(),
      rating.boundingBox(),
      clearItem.boundingBox(),
      clearLabel.boundingBox(),
      menu.evaluate((element) => getComputedStyle(element).paddingLeft),
      menu.evaluate((element) => getComputedStyle(element).marginLeft),
      menu
        .getByRole('menuitemradio')
        .first()
        .evaluate((element) => getComputedStyle(element).paddingLeft),
    ]);
    const needsWorkLabel = await menu
      .getByRole('menuitemradio', { name: '-1, Needs work' })
      .locator('.recipe-rating-choice-label')
      .boundingBox();
    const centeredLabel = await menu
      .getByRole('menuitemradio', { name: '-3, Bad' })
      .locator('.recipe-rating-choice-label')
      .boundingBox();
    expect(menuBounds).not.toBeNull();
    expect(ratingBounds).not.toBeNull();
    expect(clearBounds).not.toBeNull();
    expect(clearLabelBounds).not.toBeNull();
    if (
      !menuBounds ||
      !ratingBounds ||
      !clearBounds ||
      !clearLabelBounds ||
      !needsWorkLabel ||
      !centeredLabel
    ) {
      throw new Error('Expected the Rating menu and Clear action to have visible bounds.');
    }
    expect(menuBounds.width).toBeLessThan(150);
    expect(needsWorkLabel.height).toBeLessThan(30);
    expect(menuPadding).toBe('5px');
    expect(menuMarginLeft).toBe('10px');
    expect(choicePadding).toBe('0px');
    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();
    if (!viewport) {
      throw new Error('Expected the Rating picker test page to have a viewport size.');
    }
    if (viewport.width <= 640) {
      expect(
        Math.abs(menuBounds.x + menuBounds.width / 2 - (ratingBounds.x + ratingBounds.width / 2)),
      ).toBeLessThanOrEqual(1);
    } else {
      expect(Math.abs(menuBounds.x - ratingBounds.x - 10)).toBeLessThanOrEqual(1);
    }
    expect(
      Math.abs(
        clearLabelBounds.x + clearLabelBounds.width / 2 - centeredLabel.x - centeredLabel.width / 2,
      ),
    ).toBeLessThanOrEqual(1);
    expect(clearBounds.y + clearBounds.height).toBeLessThanOrEqual(
      menuBounds.y + menuBounds.height,
    );
    await positiveChoice.click();
    await expect(rating).toHaveAccessibleName('Rating: 5, Amazing');
    await expectRatingNumberInPalm('thumbs-up');
    await expectDesktopMarkersCenteredOnPalm();
    const toolbarViewport = page.viewportSize();
    expect(toolbarViewport).not.toBeNull();
    if (!toolbarViewport) {
      throw new Error('Expected the Rating test page to have a viewport size.');
    }
    if (toolbarViewport.width > 640) {
      await expectRecipeToolbarGapsToBe16px(page);
    }
    await rating.click();
    await menu.getByRole('menuitem', { name: 'Clear' }).click();
    await expect(rating).toHaveAccessibleName('Rating: Unrated');
    await expectClearGlyph();
    await rating.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowUp');
    await expect(menu.getByRole('menuitemradio', { name: '-5, NO' })).toBeFocused();
    const headingBeforeFeedback = await page.locator('.recipe-detail-heading').boundingBox();
    const photoBeforeFeedback = await page.locator('.recipe-photo-feature-image').boundingBox();
    await page.keyboard.press('Enter');
    await expect(rating).toHaveAccessibleName('Rating: -5, NO');
    await expect(rating).toBeFocused();
    await expectRatingNumberInPalm('thumbs-down');
    await expectRatingFeedbackRightAligned('Rating saved.');
    const headingAfterFeedback = await page.locator('.recipe-detail-heading').boundingBox();
    const photoAfterFeedback = await page.locator('.recipe-photo-feature-image').boundingBox();
    if (
      !headingBeforeFeedback ||
      !headingAfterFeedback ||
      !photoBeforeFeedback ||
      !photoAfterFeedback
    ) {
      throw new Error('Expected the heading and photo to remain visible while saving Rating.');
    }
    expect(headingAfterFeedback.y).toBeCloseTo(headingBeforeFeedback.y, 0);
    expect(photoAfterFeedback.y).toBeCloseTo(photoBeforeFeedback.y, 0);
    const originalViewport = page.viewportSize();
    expect(originalViewport).not.toBeNull();
    if (!originalViewport) {
      throw new Error('Expected the Rating test page to have a viewport size.');
    }
    await page.setViewportSize({ width: 320, height: originalViewport.height });
    await expectRatingNumberInPalm('thumbs-down');
    await expectRatingFeedbackRightAligned('Rating saved.');
    await page.setViewportSize(originalViewport);
    const savedFeedbackId = await rating.getAttribute('aria-describedby');
    expect(savedFeedbackId).not.toBeNull();
    if (!savedFeedbackId) {
      throw new Error('Expected the Rating trigger to reference its feedback status.');
    }
    const savedStatus = page.locator(`[id="${savedFeedbackId}"]`);
    await expect(savedStatus).toBeVisible();
    await expect(savedStatus).toHaveClass(/visually-hidden/, { timeout: 6_500 });
    await expect(savedStatus).toHaveText('Rating saved.');
    await expect(savedStatus).toHaveAttribute('role', 'status');
    await expect(page.locator('.recipe-action-feedback-region')).toHaveCount(0);
    const detailsHeadingAfterRating = await recipeDetailsHeading.boundingBox();
    expect(detailsHeadingAfterRating).not.toBeNull();
    if (!detailsHeadingAfterRating) {
      throw new Error('Expected the Recipe details heading to remain visible.');
    }
    const detailsHeadingAfterRatingScrollY = await page.evaluate(() => window.scrollY);
    expect(
      Math.abs(
        detailsHeadingAfterRating.y +
          detailsHeadingAfterRatingScrollY -
          detailsHeadingBeforeRating.y -
          detailsHeadingBeforeRatingScrollY,
      ),
    ).toBeLessThanOrEqual(1);
    await expect(rating.locator('.recipe-rating-number')).toHaveText('-5');
    await expect(rating.locator('.recipe-rating-hand')).toHaveAttribute('data-tone', 'negative');
    await expect(rating.locator('.recipe-rating-hand')).toHaveAttribute(
      'data-gesture',
      'thumbs-down',
    );

    await page.keyboard.press('Enter');
    await page.keyboard.press('End');
    await expect(menu.getByRole('menuitem', { name: 'Clear' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(rating).toHaveAccessibleName('Rating: Unrated');
    await expect(rating).toBeFocused();
    await expectClearGlyph();
    await expectRatingFeedbackRightAligned('Rating cleared.');
    await page.setViewportSize({ width: 320, height: originalViewport.height });
    await expectRatingFeedbackRightAligned('Rating cleared.');
    await expectRecipePhotoBelowRatingFeedback();
    await page.setViewportSize(originalViewport);

    await rating.click();
    await menu.getByRole('menuitemradio', { name: '-1, Needs work' }).click();
    await expect(rating).toHaveAccessibleName('Rating: -1, Needs work');
    await rating.click();
    const needsWorkChoice = menu.getByRole('menuitemradio', { name: '-1, Needs work' });
    await expect(needsWorkChoice).toHaveAttribute('aria-checked', 'true');
    await expect(needsWorkChoice.locator('.recipe-rating-choice-check')).toHaveText('✓');
    const measureText = (selector: string) =>
      needsWorkChoice.locator(selector).evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const bounds = range.getBoundingClientRect();
        return { x: bounds.x, width: bounds.width };
      });
    const [needsWorkValueBounds, needsWorkTextBounds, needsWorkCheckBounds] = await Promise.all([
      measureText('.recipe-rating-choice-value'),
      measureText('.recipe-rating-choice-label'),
      measureText('.recipe-rating-choice-check'),
    ]);
    const valueToLabelGap =
      needsWorkTextBounds.x - (needsWorkValueBounds.x + needsWorkValueBounds.width);
    const labelToCheckGap =
      needsWorkCheckBounds.x - (needsWorkTextBounds.x + needsWorkTextBounds.width);
    expect(Math.abs(valueToLabelGap - labelToCheckGap)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
    await rating.click();
    await menu.getByRole('menuitemradio', { name: '0, Eh' }).click();
    await expect(rating).toHaveAccessibleName('Rating: 0, Eh');
    await expectRatingNumberInPalm('palm-down');
    await expect(rating.locator('.recipe-rating-hand')).toHaveAttribute(
      'data-gesture',
      'palm-down',
    );
    await expect(rating.locator('.recipe-rating-hand-fill')).not.toHaveCSS('fill', 'none');

    await rating.click();
    await menu.getByRole('menuitemradio', { name: '5, Amazing' }).click();
    await expect(rating).toHaveAccessibleName('Rating: 5, Amazing');
    await expect(rating.locator('.recipe-rating-hand')).toHaveAttribute('data-tone', 'positive');
    await expect(rating.locator('.recipe-rating-hand')).toHaveAttribute(
      'data-gesture',
      'thumbs-up',
    );
    await expectRatingNumberInPalm('thumbs-up');
    await rating.click();
    await menu.getByRole('menuitem', { name: 'Clear' }).click();
    await expect(rating).toHaveAccessibleName('Rating: Unrated');
    await expect(rating).toBeFocused();
    await expectClearGlyph();
    await expect(rating.locator('.recipe-rating-number')).toHaveCount(0);

    await rating.click();
    await menu.getByRole('menuitemradio', { name: '-5, NO' }).click();
    await expect(rating).toHaveAccessibleName('Rating: -5, NO');
    const headers = {
      apikey: config.anonKey,
      Authorization: `Bearer ${user.accessToken}`,
    };
    const recipeResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=score,version&id=eq.${recipeId}`,
      { headers },
    );
    const recipeResponseText = await recipeResponse.text();
    expect(recipeResponse.ok(), recipeResponseText).toBeTruthy();
    const [savedRecipe] = JSON.parse(recipeResponseText) as {
      score: number | null;
      version: number;
    }[];
    expect(savedRecipe).toMatchObject({ score: -5 });
    expect(savedRecipe?.version).toBeGreaterThan(1);

    await page.getByRole('button', { name: 'Page settings' }).click();
    const privateOutputSetting = page.getByRole('checkbox', {
      name: 'Include private-only details',
    });
    await privateOutputSetting.check();
    await expect(privateOutputSetting).toBeChecked();
    await page.keyboard.press('Escape');

    const printAndDownloadButton = page.getByRole('button', { name: 'Print & Download' });
    const ratingHtmlDownloadPromise = page.waitForEvent('download');
    await printAndDownloadButton.click();
    await page.getByRole('menuitem', { name: 'Download HTML' }).click();
    const ratingHtmlDownload = await ratingHtmlDownloadPromise;
    const ratingHtmlPath = await ratingHtmlDownload.path();
    if (!ratingHtmlPath) {
      throw new Error('Expected the private Rating HTML download to have a file path.');
    }
    const ratingHtml = await readFile(ratingHtmlPath, 'utf8');
    expect(ratingHtml).toContain('Rating');
    expect(ratingHtml).toContain('-5');

    const star = page.getByRole('button', { name: 'Star recipe' });
    const heart = page.getByRole('button', { name: 'Heart recipe' });
    const share = page.getByRole('button', { name: 'Copy share link' });
    const duplicate = page.getByRole('button', { name: 'Duplicate recipe' });
    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 390, height: 844 },
      { width: 320, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      const [
        ratingBounds,
        starBounds,
        heartBounds,
        shareBounds,
        duplicateBounds,
        ratingHandBounds,
      ] = await Promise.all([
        rating.boundingBox(),
        star.boundingBox(),
        heart.boundingBox(),
        share.boundingBox(),
        duplicate.boundingBox(),
        rating.locator('.recipe-rating-hand').boundingBox(),
      ]);
      expect(ratingBounds).not.toBeNull();
      expect(starBounds).not.toBeNull();
      expect(heartBounds).not.toBeNull();
      expect(shareBounds).not.toBeNull();
      expect(duplicateBounds).not.toBeNull();
      expect(ratingHandBounds).not.toBeNull();
      if (
        !ratingBounds ||
        !starBounds ||
        !heartBounds ||
        !shareBounds ||
        !duplicateBounds ||
        !ratingHandBounds
      ) {
        throw new Error('Expected Rating, marker, Share, and Duplicate toolbar controls.');
      }
      expect(starBounds.x + starBounds.width).toBeLessThanOrEqual(heartBounds.x);
      expect(heartBounds.x + heartBounds.width).toBeLessThanOrEqual(ratingBounds.x);
      if (viewport.width > 640) {
        expect(ratingBounds.x + ratingBounds.width).toBeLessThanOrEqual(shareBounds.x);
      } else {
        expect(ratingBounds.x + ratingBounds.width).toBeLessThanOrEqual(duplicateBounds.x);
      }
      expect(ratingHandBounds.width).toBe(starBounds.width);
      expect(ratingHandBounds.height).toBe(starBounds.height);
      expect(ratingBounds.y + ratingBounds.height / 2).toBeCloseTo(
        heartBounds.y + heartBounds.height / 2,
        0,
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await rating.click();
      await expect(menu).toBeVisible();
      const responsiveMenuBounds = await menu.boundingBox();
      expect(responsiveMenuBounds).not.toBeNull();
      if (!responsiveMenuBounds) {
        throw new Error('Expected the responsive Rating picker to have visible bounds.');
      }
      expect(responsiveMenuBounds.x).toBeGreaterThanOrEqual(0);
      expect(responsiveMenuBounds.x + responsiveMenuBounds.width).toBeLessThanOrEqual(
        viewport.width,
      );
      await page.keyboard.press('Escape');
    }

    const publicationPath = await page
      .getByRole('navigation', { name: 'Breadcrumb' })
      .getByRole('link', { name: 'Recipe Tin' })
      .getAttribute('href');
    expect(publicationPath).not.toBeNull();
    if (!publicationPath) {
      throw new Error('Expected the saved recipe to remain in its publication.');
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    for (const path of [
      `/recipes/find?tab=search&view=list&q=${encodeURIComponent(recipeName)}`,
      '/recipes/find?tab=query&view=list',
    ]) {
      await page.goto(path);
      const findRow = page
        .locator('.recipe-explorer-simple-list-row')
        .filter({ has: page.getByRole('link', { name: recipeName, exact: true }) });
      const findRating = findRow.locator('.recipe-score-indicator');
      const [rowBounds, scoreBounds] = await Promise.all([
        findRow.boundingBox(),
        findRating.boundingBox(),
      ]);
      await expect(findRow).toHaveCount(1);
      expect(
        await findRating.evaluate((element) =>
          Number.parseFloat(getComputedStyle(element).paddingRight),
        ),
      ).toBeGreaterThanOrEqual(7.5);
      expect(rowBounds).not.toBeNull();
      expect(scoreBounds).not.toBeNull();
      if (!rowBounds || !scoreBounds) {
        throw new Error('Expected desktop Find Rating list geometry.');
      }
      expect(
        Math.abs(rowBounds.y + rowBounds.height / 2 - (scoreBounds.y + scoreBounds.height / 2)),
      ).toBeLessThanOrEqual(1);
    }

    await page.setViewportSize({ width: 352, height: 844 });
    await page.goto(`${publicationPath}?view=list`);
    const expectListRowToTruncate = async (row: Locator) => {
      const geometry = await row.evaluate((element) => {
        const link = element.querySelector('a');
        const signals = element.querySelector('.recipe-explorer-list-signals');
        const rowBounds = element.getBoundingClientRect();
        const linkBounds = link?.getBoundingClientRect();
        const signalsBounds = signals?.getBoundingClientRect();
        return {
          viewportWidth: window.innerWidth,
          pageWidth: document.documentElement.scrollWidth,
          linkClientWidth: link?.clientWidth ?? 0,
          linkScrollWidth: link?.scrollWidth ?? 0,
          textOverflow: link ? getComputedStyle(link).textOverflow : '',
          overflow: link ? getComputedStyle(link).overflow : '',
          rowRight: rowBounds.right,
          linkRight: linkBounds?.right ?? Infinity,
          signalsRight: signalsBounds?.right ?? Infinity,
        };
      });
      expect(geometry.pageWidth).toBeLessThanOrEqual(geometry.viewportWidth);
      expect(geometry.linkScrollWidth).toBeGreaterThan(geometry.linkClientWidth);
      expect(geometry.textOverflow).toBe('ellipsis');
      expect(geometry.overflow).toBe('hidden');
      expect(geometry.linkRight).toBeLessThanOrEqual(geometry.signalsRight + 1);
      expect(geometry.signalsRight).toBeLessThanOrEqual(geometry.rowRight + 1);
    };
    const publicationRow = page
      .locator('.recipe-explorer-simple-list-row')
      .filter({ has: page.getByRole('link', { name: recipeName, exact: true }) });
    const listRating = publicationRow.locator('.recipe-score-indicator');
    await expect(publicationRow).toHaveCount(1);
    await expect(listRating).toHaveCount(1);
    await expect(listRating.locator('.visually-hidden')).toHaveText('Rating ');
    await expect(listRating.locator('.recipe-score-negative')).toHaveText('-5');
    await expect(listRating.locator('.recipe-score-negative')).toHaveCSS(
      'color',
      'rgb(180, 62, 50)',
    );
    await expectListRowToTruncate(publicationRow);

    for (const path of [
      `/recipes/find?tab=search&view=list&q=${encodeURIComponent(recipeName)}`,
      '/recipes/find?tab=query&view=list',
    ]) {
      await page.goto(path);
      const findRow = page
        .locator('.recipe-explorer-simple-list-row')
        .filter({ has: page.getByRole('link', { name: recipeName, exact: true }) });
      await expect(findRow).toHaveCount(1);
      const findRating = findRow.locator('.recipe-score-indicator');
      await expect(findRating.locator('.visually-hidden')).toHaveText('Rating ');
      await expect(findRating.locator('.recipe-score-negative')).toHaveText('-5');
      await expectListRowToTruncate(findRow);
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/recipes/${recipeId}`);
    await expect(page.locator('.recipe-detail-heading')).toHaveAttribute(
      'data-actions-stacked',
      'true',
    );
    const staleRating = page.locator('.recipe-rating-action-trigger');
    const staleDetailsHeading = page.getByRole('heading', { name: 'Recipe details' });
    const detailsHeadingBeforeConflict = await staleDetailsHeading.boundingBox();
    expect(detailsHeadingBeforeConflict).not.toBeNull();
    if (!detailsHeadingBeforeConflict) {
      throw new Error('Expected the Recipe details heading to have visible bounds.');
    }
    await expect(staleRating).toHaveAccessibleName('Rating: -5, NO');
    const concurrentUpdate = await request.post(`${config.apiUrl}/rest/v1/rpc/set_recipe_rating`, {
      headers,
      data: {
        p_recipe_id: recipeId,
        p_expected_version: savedRecipe.version,
        p_score: 4,
      },
    });
    const concurrentUpdateText = await concurrentUpdate.text();
    expect(concurrentUpdate.ok(), concurrentUpdateText).toBeTruthy();

    await staleRating.click();
    const staleMenu = page.getByRole('menu', { name: 'Rating choices' });
    await staleMenu.getByRole('menuitemradio', { name: '3, Good' }).click();
    await expect(staleRating).toHaveAccessibleName('Rating: -5, NO');
    const ratingFeedback = page.locator('.recipe-action-feedback-region');
    await expect(ratingFeedback.getByRole('alert')).toHaveText(
      'This recipe changed in another session. Reload before changing its Rating.',
    );
    await expect(page.locator('.recipe-rating-action-status')).toHaveCount(0);
    const detailsHeadingAfterConflict = await staleDetailsHeading.boundingBox();
    expect(detailsHeadingAfterConflict).not.toBeNull();
    if (!detailsHeadingAfterConflict) {
      throw new Error('Expected the Recipe details heading to remain visible.');
    }
    expect(
      Math.abs(detailsHeadingAfterConflict.y - detailsHeadingBeforeConflict.y),
    ).toBeLessThanOrEqual(1);
    await expect(staleRating).toBeFocused();
    await page.setViewportSize({ width: 320, height: 900 });
    const [errorBounds, lastMadeBounds] = await Promise.all([
      ratingFeedback.getByRole('alert').boundingBox(),
      page.locator('.recipe-made-last-made').boundingBox(),
    ]);
    if (!errorBounds || !lastMadeBounds) {
      throw new Error('Expected the Rating error and Last Made to have visible bounds.');
    }
    expect(errorBounds.y + errorBounds.height).toBeLessThanOrEqual(lastMadeBounds.y);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();
    await expect(staleRating).toHaveAccessibleName('Rating: 4, Great');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('mobile Made status and toolbar order stay aligned with the recipe photo @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const recipeName = 'Mobile Made feedback layout';

  try {
    await signIn(page, user.email, user.password);
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill(recipeName);
    await page.getByRole('button', { name: 'Manage recipe photos' }).click();
    const photoDialog = page.getByRole('dialog', { name: 'Manage recipe photos' });
    await photoDialog.getByLabel('Choose recipe photos').setInputFiles({
      name: 'made-feedback-layout.png',
      mimeType: 'image/png',
      buffer: await sharp({
        create: {
          width: 120,
          height: 180,
          channels: 3,
          background: { r: 126, g: 154, b: 116 },
        },
      })
        .png()
        .toBuffer(),
    });
    await photoDialog.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: recipeName })).toBeVisible();
    await expect(page.locator('.recipe-photo-feature-image')).toBeVisible();

    const toolbar = page.locator('.recipe-detail-heading-actions');
    const madeButtonBefore = await toolbar
      .getByRole('button', { name: /Record Made/ })
      .boundingBox();
    await toolbar.getByRole('button', { name: /Record Made/ }).click();
    const feedback = toolbar.locator('.recipe-action-feedback-region');
    const status = feedback.getByRole('status');
    await expect(status).toHaveText('Made recorded for today.');

    const [
      toolbarBounds,
      feedbackBounds,
      photoBounds,
      lastMadeBounds,
      visibleControlBottom,
      madeButtonAfter,
    ] = await Promise.all([
      toolbar.boundingBox(),
      feedback.boundingBox(),
      page.locator('.recipe-photo-feature-image').boundingBox(),
      toolbar.locator('.recipe-made-last-made').boundingBox(),
      toolbar
        .locator('button:visible, a:visible')
        .evaluateAll((elements) =>
          Math.max(...elements.map((element) => element.getBoundingClientRect().bottom)),
        ),
      toolbar.locator('.recipe-made-action-trigger').boundingBox(),
    ]);
    expect(toolbarBounds).not.toBeNull();
    expect(feedbackBounds).not.toBeNull();
    expect(photoBounds).not.toBeNull();
    expect(lastMadeBounds).not.toBeNull();
    if (
      !toolbarBounds ||
      !feedbackBounds ||
      !photoBounds ||
      !lastMadeBounds ||
      !madeButtonBefore ||
      !madeButtonAfter
    ) {
      throw new Error('Expected the mobile toolbar, Made status, and recipe photo to be visible.');
    }

    const statusTextBounds = await status.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const bounds = range.getBoundingClientRect();
      return { top: bounds.top, right: bounds.right, bottom: bounds.bottom };
    });
    const toolbarRight = toolbarBounds.x + toolbarBounds.width;
    expect(Math.abs(feedbackBounds.x - toolbarBounds.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(feedbackBounds.x + feedbackBounds.width - toolbarRight)).toBeLessThanOrEqual(1);
    expect(Math.abs(statusTextBounds.right - toolbarRight)).toBeLessThanOrEqual(1);
    expect(lastMadeBounds.y).toBeGreaterThanOrEqual(visibleControlBottom);
    expect(statusTextBounds.top).toBeGreaterThanOrEqual(
      lastMadeBounds.y + lastMadeBounds.height - 1,
    );
    expect(madeButtonAfter.y).toBeCloseTo(madeButtonBefore.y, 0);
    expect(
      statusTextBounds.bottom,
      `Made status text ends at ${statusTextBounds.bottom}px; ` +
        `photo starts at ${photoBounds.y}px, controls end at ${visibleControlBottom}px, ` +
        `toolbar ends at ${toolbarBounds.y + toolbarBounds.height}px.`,
    ).toBeLessThanOrEqual(photoBounds.y + 1);

    await page.reload();
    await expect(page.getByRole('heading', { name: recipeName })).toBeVisible();
    const ratingForm = toolbar.locator('.recipe-rating-action-form');
    await expect(ratingForm).toHaveCount(1);
    const star = page.getByRole('button', { name: 'Star recipe' });
    const heart = page.getByRole('button', { name: 'Heart recipe' });
    const madeForm = toolbar.locator('.recipe-made-action-form');
    const madeButton = madeForm.getByRole('button');
    const ratingButton = ratingForm.getByRole('button');
    const duplicateButton = page.getByRole('button', { name: 'Duplicate recipe' });
    const editButton = toolbar.getByRole('link', { name: 'Edit' });

    await page.setViewportSize({ width: 1280, height: 900 });
    const [desktopHeartBounds, desktopMadeBounds, desktopRatingBounds] = await Promise.all([
      heart.boundingBox(),
      madeForm.boundingBox(),
      ratingForm.boundingBox(),
    ]);
    expect(desktopHeartBounds).not.toBeNull();
    expect(desktopMadeBounds).not.toBeNull();
    expect(desktopRatingBounds).not.toBeNull();
    if (!desktopHeartBounds || !desktopMadeBounds || !desktopRatingBounds) {
      throw new Error('Expected the desktop Heart, Made, and Rating controls to be visible.');
    }

    expect(desktopMadeBounds.x).toBeGreaterThanOrEqual(
      desktopRatingBounds.x + desktopRatingBounds.width,
    );

    await page.setViewportSize({ width: 320, height: 844 });
    const [
      starBounds,
      heartBounds,
      madeBounds,
      madeButtonBounds,
      ratingBounds,
      duplicateBounds,
      editBounds,
    ] = await Promise.all([
      star.boundingBox(),
      heart.boundingBox(),
      madeForm.boundingBox(),
      madeButton.boundingBox(),
      ratingButton.boundingBox(),
      duplicateButton.boundingBox(),
      editButton.boundingBox(),
    ]);
    expect(starBounds).not.toBeNull();
    expect(heartBounds).not.toBeNull();
    expect(madeBounds).not.toBeNull();
    expect(madeButtonBounds).not.toBeNull();
    expect(ratingBounds).not.toBeNull();
    expect(duplicateBounds).not.toBeNull();
    expect(editBounds).not.toBeNull();
    if (
      !starBounds ||
      !heartBounds ||
      !madeBounds ||
      !madeButtonBounds ||
      !ratingBounds ||
      !duplicateBounds ||
      !editBounds
    ) {
      throw new Error(
        'Expected the mobile Star, Heart, Made, Rating, Duplicate, and Edit controls.',
      );
    }

    expect(madeBounds.width).toBe(48);
    expect(madeBounds.height).toBe(48);
    expect(heartBounds.x - (starBounds.x + starBounds.width)).toBe(4);
    expect(madeButtonBounds.x - (heartBounds.x + heartBounds.width)).toBe(4);
    expect(ratingBounds.x - (madeButtonBounds.x + madeButtonBounds.width)).toBe(4);
    expect(duplicateBounds.x).toBe(editBounds.x);
    const [
      heartControlBounds,
      madePotBounds,
      madeGlyphBounds,
      ratingGlyphBounds,
      ratingHandBounds,
      ratingPalmBounds,
    ] = await Promise.all([
      getVisibleInkBoundsForSelectors(toolbar, ['.recipe-marker-toggle[data-marker="heart"]']),
      getVisibleInkBoundsForSelectors(toolbar, ['.recipe-made-pot']),
      getVisibleInkBoundsForSelectors(toolbar, [
        '.recipe-made-pot',
        '.recipe-made-pot-closed-lid',
        '.recipe-made-count',
        '.recipe-made-unavailable-x',
      ]),
      getVisibleInkBoundsForSelectors(toolbar, [
        '.recipe-rating-action-trigger > svg',
        '.recipe-rating-number',
      ]),
      ratingButton.locator('.recipe-rating-hand').boundingBox(),
      ratingButton.locator('.recipe-rating-palm[data-gesture="clear"]').boundingBox(),
    ]);
    const heartToMadeGap = madeGlyphBounds.left - heartControlBounds.right;
    const madeToRatingGap = ratingGlyphBounds.left - madeGlyphBounds.right;
    expect(
      Math.abs(heartToMadeGap - madeToRatingGap),
      `Expected equal visible gaps around Made; Heart→Made is ${heartToMadeGap.toFixed(2)}px and Made→Rating is ${madeToRatingGap.toFixed(2)}px.`,
    ).toBeLessThanOrEqual(1);
    expect(ratingBounds.width).toBe(36);
    expect(ratingBounds.height).toBe(36);
    expect(ratingHandBounds).not.toBeNull();
    expect(ratingPalmBounds).not.toBeNull();
    if (!ratingHandBounds || !ratingPalmBounds) {
      throw new Error('Expected the mobile Rating hand and in-palm mark to be visible.');
    }
    expect(Math.abs(ratingHandBounds.y - ratingBounds.y - 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(ratingPalmBounds.y - ratingBounds.y - 18)).toBeLessThanOrEqual(1);
    expect(
      Math.abs(madePotBounds.bottom - heartControlBounds.bottom),
      `Expected the pot bottom to align with the Heart control border; pot is at ${madePotBounds.bottom.toFixed(2)}px and Heart is at ${heartControlBounds.bottom.toFixed(2)}px.`,
    ).toBeLessThanOrEqual(1);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('recipe marker actions follow recipe actions on desktop and mobile @e2e @a11y', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    const config = await getLocalSupabaseConfig();
    await signIn(page, user.email, user.password);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/recipes/new');
    const recipeName =
      'A long recipe title for checking duplicate dialog wrapping at narrow mobile widths';
    await page.getByLabel('Name').fill(recipeName);
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: recipeName })).toBeVisible();
    await page.getByRole('switch', { name: 'Make linkable' }).click();
    const usernameDialog = page.getByRole('dialog', { name: 'Choose a public username' });
    await usernameDialog.getByLabel('Public username').fill(`marker-${user.id.slice(0, 8)}`);
    await usernameDialog.getByRole('button', { name: 'Save username & publish' }).click();
    await expect(usernameDialog).toBeHidden();

    await page.setViewportSize({ width: 390, height: 844 });
    const privateToggle = page.getByRole('switch', { name: 'Make private' });
    await privateToggle.click();
    const linkableToggle = page.getByRole('switch', { name: 'Make linkable' });
    await expect(linkableToggle.locator('.recipe-privacy-toggle-state-compact')).toHaveText(
      'Private',
    );
    await expect(linkableToggle.locator('.recipe-privacy-toggle-state-compact')).toBeVisible();
    await expect(linkableToggle.locator('..')).toHaveCSS('width', '72px');
    await page.setViewportSize({ width: 314, height: 844 });
    await expect(linkableToggle.locator('..')).toHaveCSS('width', '72px');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    await linkableToggle.click();
    const restoredLinkableToggle = page.getByRole('switch', { name: 'Make private' });
    await expect(restoredLinkableToggle.locator('.recipe-privacy-toggle-state-compact')).toHaveText(
      'CanLink',
    );
    await expect(restoredLinkableToggle.locator('..')).toHaveCSS('width', '72px');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(restoredLinkableToggle.locator('..')).toHaveCSS('width', '72px');

    await page.setViewportSize({ width: 1280, height: 900 });
    const desktopToolbar = page.locator('.recipe-detail-heading-actions');
    await expect(desktopToolbar.locator('.recipe-rating-action-form')).toHaveCount(0);
    const desktopStar = page.getByRole('button', { name: 'Star recipe' });
    const desktopHeart = page.getByRole('button', { name: 'Heart recipe' });
    const desktopDuplicate = page.getByRole('button', { name: 'Duplicate recipe' });
    const pageSettingsButton = page.getByRole('button', { name: 'Page settings' });
    const printButton = page.getByRole('button', { name: 'Print & Download' });
    const editLink = page.getByRole('link', { name: 'Edit' });
    const desktopActionSelectors = [
      ':scope > .recipe-share-copy-action > button[aria-label="Copy share link"]',
      ':scope > .recipe-sharing-action-form',
      ':scope > .recipe-output-settings-action',
      ':scope > .recipe-output-menu-action',
      ':scope > .recipe-detail-export-action > .recipe-detail-export-trigger',
      ':scope > .recipe-duplicate-action',
      ':scope > a[aria-label="Edit"]',
    ];
    const desktopControlBounds = await Promise.all([
      desktopStar.boundingBox(),
      desktopHeart.boundingBox(),
      ...desktopActionSelectors.map((selector) => desktopToolbar.locator(selector).boundingBox()),
    ]);
    expect(desktopControlBounds.every((bounds) => bounds !== null)).toBe(true);
    if (desktopControlBounds.some((bounds) => bounds === null)) {
      throw new Error('Expected desktop recipe marker and action controls.');
    }
    const desktopControls = desktopControlBounds.filter((bounds) => bounds !== null);
    const [desktopMadeBounds, desktopShareBounds] = await Promise.all([
      desktopToolbar.locator('.recipe-made-action-form').boundingBox(),
      desktopToolbar.locator('.recipe-share-copy-action').boundingBox(),
    ]);
    expect(desktopMadeBounds).not.toBeNull();
    expect(desktopShareBounds).not.toBeNull();
    if (!desktopMadeBounds || !desktopShareBounds) {
      throw new Error('Expected the desktop Made and Share actions.');
    }
    expect(desktopMadeBounds.width).toBe(36);
    expect(desktopShareBounds.x).toBeGreaterThan(desktopMadeBounds.x);
    await expectRecipeToolbarGapsToBe16px(page);
    const desktopRowTops = desktopControls.map((bounds) => bounds.y);
    expect(Math.max(...desktopRowTops) - Math.min(...desktopRowTops)).toBeLessThanOrEqual(1);
    expect(Math.abs(desktopMadeBounds.y - desktopRowTops[0])).toBeLessThanOrEqual(1);
    expect(requireValue(desktopControls[4], 'fifth desktop control').x).toBeLessThan(
      requireValue(desktopControls[5], 'sixth desktop control').x,
    );
    const desktopTreatments = await Promise.all(
      [pageSettingsButton, printButton, desktopDuplicate, editLink].map((button) =>
        button.evaluate((element) => {
          const style = getComputedStyle(element);
          return {
            borderColor: style.borderColor,
            backgroundColor: style.backgroundColor,
            color: style.color,
          };
        }),
      ),
    );
    expect(desktopTreatments[0]).toEqual(desktopTreatments[1]);
    expect(desktopTreatments[2]).toEqual(desktopTreatments[3]);
    const desktopDuplicateBounds = await desktopDuplicate.boundingBox();
    const desktopEditBounds = await page.getByRole('link', { name: 'Edit' }).boundingBox();
    expect(desktopDuplicateBounds).not.toBeNull();
    expect(desktopEditBounds).not.toBeNull();
    if (!desktopDuplicateBounds || !desktopEditBounds) {
      throw new Error('Expected the desktop Duplicate and Edit actions.');
    }
    expect(desktopEditBounds.x - desktopDuplicateBounds.x - desktopDuplicateBounds.width).toBe(8);

    await desktopDuplicate.click();
    const desktopDuplicateDialog = page.getByRole('dialog', { name: 'Duplicate recipe' });
    await expect(desktopDuplicateDialog).toBeVisible();
    await expect(desktopDuplicateDialog.getByLabel('Name')).toHaveValue(`${recipeName} (Copy)`);
    await expect(
      desktopDuplicateDialog.getByLabel('Publication').locator('option:checked'),
    ).toHaveText('Recipe Tin');
    const duplicateFields = desktopDuplicateDialog.locator('.recipe-duplicate-field');
    const nameField = duplicateFields.nth(0);
    const publicationField = duplicateFields.nth(1);
    const nameLabel = nameField.locator('label');
    const nameInput = desktopDuplicateDialog.getByLabel('Name');
    const nameFieldBounds = await nameField.boundingBox();
    const nameLabelBounds = await nameLabel.boundingBox();
    const nameInputBounds = await nameInput.boundingBox();
    const publicationFieldBounds = await publicationField.boundingBox();
    expect(nameFieldBounds).not.toBeNull();
    expect(nameLabelBounds).not.toBeNull();
    expect(nameInputBounds).not.toBeNull();
    expect(publicationFieldBounds).not.toBeNull();
    if (!nameFieldBounds || !nameLabelBounds || !nameInputBounds || !publicationFieldBounds) {
      throw new Error('Expected the duplicate dialog field geometry.');
    }
    expect(nameInputBounds.y).toBeGreaterThan(nameLabelBounds.y + nameLabelBounds.height);
    expect(publicationFieldBounds.y).toBeGreaterThan(nameFieldBounds.y + nameFieldBounds.height);
    await expect(nameLabel).toHaveCSS('font-weight', '700');
    await expect(nameField).toHaveCSS('border-top-style', 'solid');
    await expect(nameField).toHaveCSS('border-top-width', '1px');
    const duplicateDialogA11y = await new AxeBuilder({ page })
      .include('.recipe-duplicate-dialog')
      .analyze();
    expect(duplicateDialogA11y.violations).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(desktopDuplicateDialog).toBeHidden();
    await expect(desktopDuplicate).toBeFocused();
    const desktopGaps = desktopControls.slice(3).map((bounds, index) => {
      const previousBounds = requireValue(desktopControls[index + 2], 'previous desktop control');
      return bounds.x - (previousBounds.x + previousBounds.width);
    });
    for (const gap of desktopGaps) {
      expect(Math.abs(gap - 8)).toBeLessThanOrEqual(1);
    }

    await page.setViewportSize({ width: 761, height: 900 });
    const wrappedHeadingBounds = await page.locator('.recipe-detail-heading').boundingBox();
    const wrappedTitleBounds = await page.locator('.recipe-detail-title').boundingBox();
    const wrappedToolbarBounds = await desktopToolbar.boundingBox();
    expect(wrappedHeadingBounds).not.toBeNull();
    expect(wrappedTitleBounds).not.toBeNull();
    expect(wrappedToolbarBounds).not.toBeNull();
    if (!wrappedHeadingBounds || !wrappedTitleBounds || !wrappedToolbarBounds) {
      throw new Error('Expected narrow desktop recipe heading geometry.');
    }
    expect(wrappedToolbarBounds.y).toBeGreaterThanOrEqual(
      wrappedTitleBounds.y + wrappedTitleBounds.height,
    );
    expect(
      Math.abs(
        wrappedToolbarBounds.x +
          wrappedToolbarBounds.width -
          wrappedHeadingBounds.x -
          wrappedHeadingBounds.width,
      ),
    ).toBeLessThanOrEqual(1);

    await page.setViewportSize({ width: 320, height: 844 });
    const actionToolbar = page.locator('.recipe-detail-heading-actions');
    const markerActions = actionToolbar.locator('.recipe-marker-actions');
    const duplicateButton = page.getByRole('button', { name: 'Duplicate recipe' });
    const markerGroupBounds = await markerActions.boundingBox();
    const toolbarBounds = await actionToolbar.boundingBox();
    const privacyToggle = page.getByRole('switch', { name: 'Make private' });
    const expectPrivacyContentsEvenlySpaced = async () => {
      const [toggleBounds, labelBounds, trackBounds] = await Promise.all([
        privacyToggle.boundingBox(),
        privacyToggle.locator('.recipe-privacy-toggle-state-compact').boundingBox(),
        privacyToggle.locator('.recipe-privacy-toggle-track').boundingBox(),
      ]);
      expect(toggleBounds).not.toBeNull();
      expect(labelBounds).not.toBeNull();
      expect(trackBounds).not.toBeNull();
      if (!toggleBounds || !labelBounds || !trackBounds) {
        throw new Error('Expected Can Link switch content geometry.');
      }
      const spacing = [
        labelBounds.x - toggleBounds.x,
        trackBounds.x - labelBounds.x - labelBounds.width,
        toggleBounds.x + toggleBounds.width - trackBounds.x - trackBounds.width,
      ];
      expect(Math.max(...spacing) - Math.min(...spacing)).toBeLessThanOrEqual(1);
      await expect(privacyToggle.locator('.recipe-privacy-toggle-state-compact')).toHaveCSS(
        'font-size',
        '11px',
      );
      await expect(privacyToggle.locator('.recipe-privacy-toggle-track')).toHaveCSS(
        'width',
        '24px',
      );
    };
    await expectPrivacyContentsEvenlySpaced();
    const heartButton = page.getByRole('button', { name: 'Heart recipe' });
    const starButton = page.getByRole('button', { name: 'Star recipe' });
    const editButton = actionToolbar.getByRole('link', { name: 'Edit' });
    const madeButton = actionToolbar.locator('.recipe-made-action-form').getByRole('button');
    const heartBounds = await heartButton.boundingBox();
    const starBounds = await starButton.boundingBox();
    const heartFormBounds = await heartButton.locator('..').boundingBox();
    const madeFormBounds = await actionToolbar.locator('.recipe-made-action-form').boundingBox();
    const madeButtonBounds = await madeButton.boundingBox();
    const editBounds = await editButton.boundingBox();
    const pageSettingsBounds = await pageSettingsButton.boundingBox();
    const toolbarActionSelectors = [
      ':scope > .recipe-share-copy-action > button[aria-label="Copy share link"]',
      ':scope > .recipe-sharing-action-form',
      ':scope > .recipe-output-menu-action',
      ':scope > .recipe-detail-export-action > .recipe-detail-export-trigger',
      ':scope > .recipe-output-settings-action',
      ':scope > a[aria-label="Edit"]',
    ];
    const toolbarActionBounds = await Promise.all(
      toolbarActionSelectors.map((selector) => actionToolbar.locator(selector).boundingBox()),
    );
    const toolbarRight = await actionToolbar.evaluate(
      (element) => element.getBoundingClientRect().right,
    );
    expect(markerGroupBounds).not.toBeNull();
    expect(toolbarBounds).not.toBeNull();
    expect(heartBounds).not.toBeNull();
    expect(starBounds).not.toBeNull();
    expect(heartFormBounds).not.toBeNull();
    expect(madeFormBounds).not.toBeNull();
    expect(madeButtonBounds).not.toBeNull();
    expect(editBounds).not.toBeNull();
    expect(pageSettingsBounds).not.toBeNull();
    expect(toolbarActionBounds.every((bounds) => bounds !== null)).toBe(true);
    if (
      !markerGroupBounds ||
      !toolbarBounds ||
      !heartBounds ||
      !starBounds ||
      !heartFormBounds ||
      !madeFormBounds ||
      !madeButtonBounds ||
      !editBounds ||
      !pageSettingsBounds ||
      toolbarActionBounds.some((bounds) => bounds === null)
    ) {
      throw new Error('Expected recipe marker action geometry.');
    }
    expect(await markerActions.evaluate((element) => getComputedStyle(element).gridColumn)).toBe(
      '1 / span 2',
    );
    expect(madeFormBounds.width).toBe(48);
    expect(madeFormBounds.height).toBe(48);
    expect(heartBounds.x - (starBounds.x + starBounds.width)).toBe(4);
    expect(madeButtonBounds.x - (heartBounds.x + heartBounds.width)).toBe(4);
    const firstRowBottom = Math.max(
      ...toolbarActionBounds.map((bounds) => {
        const requiredBounds = requireValue(bounds, 'toolbar action bounds');
        return requiredBounds.y + requiredBounds.height;
      }),
    );
    expect(markerGroupBounds.y).toBeGreaterThanOrEqual(firstRowBottom);
    const sixthToolbarAction = requireValue(toolbarActionBounds[5], 'sixth toolbar action');
    expect(sixthToolbarAction.x + sixthToolbarAction.width).toBeLessThanOrEqual(toolbarRight);
    const actionGaps = toolbarActionBounds.slice(1).map((bounds, index) => {
      const previousBounds = requireValue(toolbarActionBounds[index], 'previous toolbar action');
      const currentBounds = requireValue(bounds, 'toolbar action');
      return currentBounds.x - (previousBounds.x + previousBounds.width);
    });
    const secondToolbarAction = requireValue(toolbarActionBounds[1], 'second toolbar action');
    expect(secondToolbarAction.width).toBeGreaterThan(36);
    expect(secondToolbarAction.width).toBe(72);
    for (const actionGap of actionGaps.slice(1)) {
      expect(
        Math.abs(actionGap - requireValue(actionGaps[0], 'first toolbar action gap')),
      ).toBeLessThanOrEqual(1);
    }
    const fourthToolbarAction = requireValue(toolbarActionBounds[3], 'fourth toolbar action');
    const fifthToolbarAction = requireValue(toolbarActionBounds[4], 'fifth toolbar action');
    expect(pageSettingsBounds.x - fourthToolbarAction.x - fourthToolbarAction.width).toBe(4);
    expect(pageSettingsBounds.y).toBe(fifthToolbarAction.y);
    await duplicateButton.evaluate((button) => button.blur());
    const duplicateBounds = await duplicateButton.boundingBox();
    expect(duplicateBounds).not.toBeNull();
    if (!duplicateBounds) throw new Error('Expected the mobile Duplicate action.');
    expect(duplicateBounds.x).toBe(editBounds.x);
    expect(
      Math.abs(
        heartBounds.y + heartBounds.height / 2 - (duplicateBounds.y + duplicateBounds.height / 2),
      ),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(
        heartBounds.x + heartBounds.width / 2 - (heartFormBounds.x + heartFormBounds.width / 2),
      ),
    ).toBeLessThanOrEqual(1);
    expect(await heartButton.evaluate((element) => getComputedStyle(element).width)).toBe('36px');
    expect(await heartButton.evaluate((element) => getComputedStyle(element).height)).toBe('36px');
    expect(await editButton.evaluate((element) => getComputedStyle(element).width)).toBe('36px');
    expect(await editButton.evaluate((element) => getComputedStyle(element).height)).toBe('36px');
    expect(await heartButton.evaluate((element) => getComputedStyle(element).borderRadius)).toBe(
      await editButton.evaluate((element) => getComputedStyle(element).borderRadius),
    );
    expect(heartFormBounds.width).toBe(48);
    expect(heartFormBounds.height).toBe(48);
    const mobileTreatments = await Promise.all(
      [pageSettingsButton, printButton, duplicateButton, editLink].map((button) =>
        button.evaluate((element) => {
          const style = getComputedStyle(element);
          return {
            borderColor: style.borderColor,
            backgroundColor: style.backgroundColor,
            color: style.color,
          };
        }),
      ),
    );
    expect(mobileTreatments[0]).toEqual(mobileTreatments[1]);
    expect(mobileTreatments[2]).toEqual(mobileTreatments[3]);
    await duplicateButton.click();
    const mobileDuplicateDialog = page.getByRole('dialog', { name: 'Duplicate recipe' });
    const mobileDialogBounds = await mobileDuplicateDialog.boundingBox();
    expect(mobileDialogBounds).not.toBeNull();
    if (!mobileDialogBounds) throw new Error('Expected the mobile duplicate dialog.');
    expect(mobileDialogBounds.x).toBeGreaterThanOrEqual(0);
    expect(mobileDialogBounds.x + mobileDialogBounds.width).toBeLessThanOrEqual(390);
    expect(sixthToolbarAction.x - fifthToolbarAction.x - fifthToolbarAction.width).toBe(4);
    await mobileDuplicateDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(duplicateButton).toBeFocused();
    const inactiveBorders = await Promise.all(
      [starButton, heartButton].map((button) =>
        button.evaluate((element) => {
          const style = getComputedStyle(element);
          return {
            borderColor: style.borderTopColor,
            color: style.color,
            borderWidth: style.borderTopWidth,
          };
        }),
      ),
    );
    for (const border of inactiveBorders) {
      expect(border.borderWidth).toBe('1px');
      expect(border.borderColor).toBe(border.color);
    }

    const starFormBounds = await starButton.locator('..').boundingBox();
    expect(starFormBounds).not.toBeNull();
    if (!starFormBounds) throw new Error('Expected the Star action hit area.');
    await page.mouse.click(starFormBounds.x + 2, starFormBounds.y + starFormBounds.height / 2);
    await expect(starButton).toHaveAttribute('aria-pressed', 'true');
    const activeStarStyles = await starButton.evaluate((element) => {
      const icon = element.querySelector('svg');
      if (!icon) throw new Error('Expected the Star action icon.');
      return {
        backgroundColor: getComputedStyle(element).backgroundColor,
        boxShadow: getComputedStyle(element).boxShadow,
        iconFill: getComputedStyle(icon).fill,
      };
    });
    expect(activeStarStyles.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
    expect(activeStarStyles.boxShadow).toContain('inset');
    expect(activeStarStyles.iconFill).toBe('rgb(224, 180, 61)');
    const markerAccessibility = await new AxeBuilder({ page })
      .include('.recipe-marker-actions')
      .analyze();
    expect(markerAccessibility.violations).toEqual([]);
    await starButton.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(starButton).toBeFocused();
    const starFocusStyles = await starButton.evaluate((element) => ({
      focusVisible: element.matches(':focus-visible'),
      outlineStyle: getComputedStyle(element).outlineStyle,
    }));
    expect(starFocusStyles.focusVisible).toBe(true);
    expect(starFocusStyles.outlineStyle).not.toBe('none');
    await page.keyboard.press('Space');
    await expect(starButton).toHaveAttribute('aria-pressed', 'false');
    await starButton.focus();
    await page.keyboard.press('Space');
    await expect(starButton).toHaveAttribute('aria-pressed', 'true');

    await page.setViewportSize({ width: 314, height: 844 });
    await expectPrivacyContentsEvenlySpaced();
    const narrowToolbarBounds = await actionToolbar.boundingBox();
    const narrowSettingsBounds = await pageSettingsButton.boundingBox();
    const narrowHeartBounds = await heartButton.boundingBox();
    const narrowEditBounds = await editButton.boundingBox();
    const narrowDuplicateBounds = await duplicateButton.boundingBox();
    const narrowHeartFormBounds = await heartButton.locator('..').boundingBox();
    const narrowActionBounds = await Promise.all(
      toolbarActionSelectors.map((selector) => actionToolbar.locator(selector).boundingBox()),
    );
    const narrowDocumentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(narrowToolbarBounds).not.toBeNull();
    expect(narrowSettingsBounds).not.toBeNull();
    expect(narrowHeartBounds).not.toBeNull();
    expect(narrowEditBounds).not.toBeNull();
    expect(narrowDuplicateBounds).not.toBeNull();
    expect(narrowHeartFormBounds).not.toBeNull();
    expect(narrowActionBounds.every((bounds) => bounds !== null)).toBe(true);
    if (
      !narrowToolbarBounds ||
      !narrowSettingsBounds ||
      !narrowHeartBounds ||
      !narrowEditBounds ||
      !narrowDuplicateBounds ||
      !narrowHeartFormBounds ||
      narrowActionBounds.some((bounds) => bounds === null)
    ) {
      throw new Error('Expected narrow mobile recipe action geometry.');
    }
    expect(narrowDocumentWidth).toBeLessThanOrEqual(320);
    const fourthNarrowAction = requireValue(narrowActionBounds[3], 'fourth narrow action');
    const fifthNarrowAction = requireValue(narrowActionBounds[4], 'fifth narrow action');
    const sixthNarrowAction = requireValue(narrowActionBounds[5], 'sixth narrow action');
    expect(narrowSettingsBounds.x - fourthNarrowAction.x - fourthNarrowAction.width).toBe(4);
    expect(narrowSettingsBounds.y).toBe(fifthNarrowAction.y);
    expect(narrowDuplicateBounds.x).toBe(narrowEditBounds.x);
    expect(
      Math.abs(
        narrowHeartBounds.y +
          narrowHeartBounds.height / 2 -
          (narrowDuplicateBounds.y + narrowDuplicateBounds.height / 2),
      ),
    ).toBeLessThanOrEqual(1);
    await duplicateButton.click();
    const narrowDuplicateDialog = page.getByRole('dialog', { name: 'Duplicate recipe' });
    const narrowDialogBounds = await narrowDuplicateDialog.boundingBox();
    expect(narrowDialogBounds).not.toBeNull();
    if (!narrowDialogBounds) throw new Error('Expected the narrow duplicate dialog.');
    expect(narrowDialogBounds.x).toBeGreaterThanOrEqual(0);
    expect(narrowDialogBounds.x + narrowDialogBounds.width).toBeLessThanOrEqual(314);
    await narrowDuplicateDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(duplicateButton).toBeFocused();
    expect(sixthNarrowAction.x - fifthNarrowAction.x - fifthNarrowAction.width).toBe(4);
    expect(narrowHeartBounds.x + narrowHeartBounds.width).toBeLessThanOrEqual(
      narrowToolbarBounds.x + narrowToolbarBounds.width + 1,
    );
    const narrowActionGaps = narrowActionBounds.slice(1).map((bounds, index) => {
      const previousBounds = requireValue(narrowActionBounds[index], 'previous narrow action');
      const currentBounds = requireValue(bounds, 'narrow action');
      return currentBounds.x - (previousBounds.x + previousBounds.width);
    });
    const secondNarrowAction = requireValue(narrowActionBounds[1], 'second narrow action');
    expect(secondNarrowAction.width).toBeGreaterThan(36);
    expect(secondNarrowAction.width).toBe(72);
    for (const actionGap of narrowActionGaps.slice(1)) {
      expect(
        Math.abs(actionGap - requireValue(narrowActionGaps[0], 'first narrow action gap')),
      ).toBeLessThanOrEqual(1);
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await duplicateButton.click();
    const submitDialog = page.getByRole('dialog', { name: 'Duplicate recipe' });
    const duplicateName = `${recipeName} (Editable Copy)`;
    await submitDialog.getByLabel('Name').fill(duplicateName);
    await submitDialog.getByRole('button', { name: 'Duplicate recipe' }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]+\/edit$/);
    await expect(page.getByLabel('Name')).toHaveValue(duplicateName);

    const copyId = new URL(page.url()).pathname.split('/').at(-2);
    expect(copyId).toBeTruthy();
    const copyResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=name,is_private,publication_id,saved_from_public_id&id=eq.${copyId}`,
      {
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
        },
      },
    );
    const copyResponseBody = await copyResponse.text();
    expect(copyResponse.ok(), copyResponseBody).toBeTruthy();
    const [copy] = (await copyResponse.json()) as {
      name: string;
      is_private: boolean;
      publication_id: string;
      saved_from_public_id: string | null;
    }[];
    expect(copy).toMatchObject({
      name: duplicateName,
      is_private: true,
      saved_from_public_id: null,
    });
    expect(copy?.publication_id).toBeTruthy();
  } finally {
    await deleteTestUser(request, user);
  }
});

test('recipe duplication preserves Prep ahead content @e2e', async ({ page, request }) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Prep ahead duplicate source');
    const prepAheadInput = page.getByLabel('Pre-recipe Prep', { exact: true });
    await prepAheadInput.pressSequentially('Soak #garlic');
    const prepAheadSuggestions = page.getByRole('listbox', { name: 'Ingredient suggestions' });
    await expect(prepAheadSuggestions.getByRole('option')).toHaveText('Create ingredient “garlic”');
    await prepAheadSuggestions.getByRole('option').click();
    await prepAheadInput.pressSequentially(' for =2 hours=');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Prep ahead duplicate source' })).toBeVisible();
    await expect(page.locator('.recipe-prep-ahead-callout')).toContainText('garlic');
    await expect(
      page.locator('.recipe-prep-ahead-callout .recipe-instruction-duration'),
    ).toHaveText('2 hours');

    const sourceId = new URL(page.url()).pathname.split('/').at(-1);
    if (!sourceId) throw new Error('Expected the source recipe ID in the URL.');
    const headers = {
      apikey: config.anonKey,
      Authorization: `Bearer ${user.accessToken}`,
    };
    const sourceRecipeResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=prep_ahead_markdown&id=eq.${sourceId}`,
      { headers },
    );
    const sourceRecipeBody = await sourceRecipeResponse.text();
    expect(sourceRecipeResponse.ok(), sourceRecipeBody).toBeTruthy();
    const [sourceRecipe] = (await sourceRecipeResponse.json()) as {
      prep_ahead_markdown: string;
    }[];
    const sourceMentionId = sourceRecipe?.prep_ahead_markdown.match(
      /\[\[ingredient:([0-9a-f-]{36})\|/iu,
    )?.[1];
    expect(sourceMentionId).toBeTruthy();
    const sourceIngredientsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredients?select=id&recipe_id=eq.${sourceId}`,
      { headers },
    );
    const sourceIngredientsBody = await sourceIngredientsResponse.text();
    expect(sourceIngredientsResponse.ok(), sourceIngredientsBody).toBeTruthy();
    const sourceIngredientIds = (await sourceIngredientsResponse.json()) as { id: string }[];
    expect(sourceIngredientIds.map(({ id }) => id)).toContain(sourceMentionId);

    await page.getByRole('button', { name: 'Duplicate recipe' }).click();
    const duplicateDialog = page.getByRole('dialog', { name: 'Duplicate recipe' });
    await duplicateDialog.getByLabel('Name').fill('Prep ahead duplicate copy');
    await duplicateDialog.getByRole('button', { name: 'Duplicate recipe' }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]+\/edit$/);
    await expect(page.getByRole('heading', { name: 'Edit Recipe' })).toBeVisible();
    await expect(page.locator('#prep-ahead-markdown')).toHaveValue('Soak #garlic for =2 hours=');

    const copyId = new URL(page.url()).pathname.split('/').at(-2);
    if (!copyId) throw new Error('Expected the duplicated recipe ID in the URL.');
    const copyResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=prep_ahead_markdown&id=eq.${copyId}`,
      { headers },
    );
    const responseBody = await copyResponse.text();
    expect(copyResponse.ok(), responseBody).toBeTruthy();
    const [copyRecipe] = (await copyResponse.json()) as { prep_ahead_markdown: string }[];
    const copyMentionId = copyRecipe?.prep_ahead_markdown.match(
      /\[\[ingredient:([0-9a-f-]{36})\|/iu,
    )?.[1];
    expect(copyMentionId).toBeTruthy();
    expect(copyMentionId).not.toBe(sourceMentionId);
    const copyIngredientsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredients?select=id&recipe_id=eq.${copyId}`,
      { headers },
    );
    const copyIngredientsBody = await copyIngredientsResponse.text();
    expect(copyIngredientsResponse.ok(), copyIngredientsBody).toBeTruthy();
    const copyIngredientIds = (await copyIngredientsResponse.json()) as { id: string }[];
    expect(copyIngredientIds.map(({ id }) => id)).toContain(copyMentionId);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('recipe marker actions recover from a stale-version conflict @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Marker conflict recovery');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Marker conflict recovery' })).toBeVisible();

    const recipeId = new URL(page.url()).pathname.split('/').at(-1);
    expect(recipeId).toBeTruthy();
    const headers = {
      apikey: config.anonKey,
      Authorization: `Bearer ${user.accessToken}`,
    };
    const recipeResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=version&id=eq.${recipeId}`,
      { headers },
    );
    expect(recipeResponse.ok(), await recipeResponse.text()).toBeTruthy();
    const [{ version }] = (await recipeResponse.json()) as { version: number }[];
    const concurrentMarker = await request.post(`${config.apiUrl}/rest/v1/rpc/set_recipe_marker`, {
      headers,
      data: {
        p_recipe_id: recipeId,
        p_expected_version: version,
        p_marker: 'star',
        p_enabled: true,
      },
    });
    expect(concurrentMarker.ok(), await concurrentMarker.text()).toBeTruthy();

    const heartButton = page.getByRole('button', { name: 'Heart recipe' });
    await heartButton.click();
    await expect(page.locator('.recipe-marker-action-status')).toHaveText(
      'This recipe changed in another session. Reload before changing its markers.',
    );
    await expect(heartButton).toHaveAttribute('aria-pressed', 'false');

    await page.reload();
    await expect(page.getByRole('button', { name: 'Star recipe' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await heartButton.click();
    await expect(heartButton).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.recipe-marker-action-status')).toHaveText('');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('recipe multiselect stays anchored and hides measurement text @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');

    const equipmentOptions = page.getByRole('group', { name: 'Equipment options' });
    await page.getByRole('button', { name: 'Equipment: Select' }).click();
    await expect(equipmentOptions).toBeVisible();
    const tagsGroup = page.getByRole('group', { name: 'Tags' });
    const foodTypeTrigger = tagsGroup.getByRole('button', { name: 'Add Food Type' });
    await foodTypeTrigger.focus();
    await page.keyboard.press('Enter');
    const foodTypeOptions = page.getByRole('listbox', { name: 'Food Type options' });
    const foodTypeSearch = page.getByRole('combobox', { name: 'Search Food Type' });
    await expect(foodTypeOptions).toBeVisible();
    await expect(foodTypeSearch).toBeFocused();
    await expect(equipmentOptions).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(foodTypeOptions).toBeHidden();
    await expect(foodTypeTrigger).toBeFocused();

    for (const label of ['Equipment']) {
      const measure = page
        .getByRole('group', { name: label })
        .locator('span[aria-hidden="true"]')
        .first();
      await expect(measure).toHaveCSS('visibility', 'hidden');
      await expect(measure).not.toBeVisible();
    }

    const tagsLegend = tagsGroup.locator('legend');
    const tagsBefore = await tagsLegend.boundingBox();
    expect(tagsBefore).not.toBeNull();
    await page.getByRole('button', { name: 'Equipment: Select' }).click();
    const equipmentMenu = page.getByRole('group', { name: 'Equipment options' });
    await expect(equipmentMenu).toBeVisible();
    await expect(equipmentMenu).toHaveCSS('position', 'absolute');
    const firstEquipmentOption = equipmentMenu.getByRole('button').first();
    await expect(firstEquipmentOption).toHaveCSS('display', 'flex');
    await expect(firstEquipmentOption).toHaveCSS('text-align', 'left');
    const firstOptionText = await firstEquipmentOption.textContent();
    if (firstOptionText === null) throw new Error('Expected the equipment option label.');
    const firstOptionLabel = firstOptionText.trim();
    await firstEquipmentOption.click();
    await expect(firstEquipmentOption).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('input[name="equipment_ids"]')).toHaveCount(1);
    await expect(
      page.getByRole('button', { name: `Equipment: ${firstOptionLabel}` }),
    ).toBeVisible();
    await firstEquipmentOption.click();
    await expect(firstEquipmentOption).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('input[name="equipment_ids"]')).toHaveCount(0);
    await firstEquipmentOption.focus();
    await page.keyboard.press('Space');
    await expect(firstEquipmentOption).toHaveAttribute('aria-pressed', 'true');
    await expect(equipmentMenu).toBeVisible();
    await expect(page.locator('input[name="equipment_ids"]')).toHaveCount(1);
    await page.keyboard.press('Space');
    await expect(firstEquipmentOption).toHaveAttribute('aria-pressed', 'false');
    await expect(equipmentMenu).toBeVisible();
    await expect(page.locator('input[name="equipment_ids"]')).toHaveCount(0);
    const equipmentTrigger = page.getByRole('button', { name: 'Equipment: Select' });
    await equipmentTrigger.click();
    await expect(equipmentMenu).toBeHidden();
    await equipmentTrigger.focus();
    await page.keyboard.press('Space');
    await expect(equipmentMenu).toBeVisible();
    const equipmentSearch = page.getByRole('textbox', { name: 'Search Equipment' });
    await expect(equipmentSearch).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(firstEquipmentOption).toBeFocused();
    const secondEquipmentOption = equipmentMenu.getByRole('button').nth(1);
    await page.keyboard.press('ArrowDown');
    await expect(secondEquipmentOption).toBeFocused();
    await page.keyboard.press('Space');
    await expect(equipmentMenu).toBeVisible();
    await expect(secondEquipmentOption).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('input[name="equipment_ids"]')).toHaveCount(1);
    await page.keyboard.press('ArrowUp');
    await expect(firstEquipmentOption).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(secondEquipmentOption).toBeFocused();
    await page.keyboard.press('Space');
    await expect(secondEquipmentOption).toHaveAttribute('aria-pressed', 'false');
    await expect(equipmentMenu).toBeVisible();
    await expect(page.locator('input[name="equipment_ids"]')).toHaveCount(0);
    await firstEquipmentOption.focus();
    await page.keyboard.press('Space');
    await expect(firstEquipmentOption).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Enter');
    await expect(equipmentMenu).toBeHidden();
    await expect(page.locator('input[name="equipment_ids"]')).toHaveCount(1);
    await expect(
      page.getByRole('button', { name: `Equipment: ${firstOptionLabel}` }),
    ).toBeVisible();
    await expect(page.locator('button[aria-controls="equipment-options"]')).toBeFocused();
    const tagsAfter = await tagsLegend.boundingBox();
    expect(tagsAfter).not.toBeNull();
    expect(Math.abs((tagsAfter?.y ?? 0) - (tagsBefore?.y ?? 0))).toBeLessThanOrEqual(1);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('clicking the next ingredient field preserves the selected row @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const ingredientResponse = await request.post(`${config.apiUrl}/rest/v1/ingredients`, {
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${config.serviceRoleKey}`,
      },
      data: { account_id: user.id, name: 'Paprika' },
    });
    expect(ingredientResponse.ok(), await ingredientResponse.text()).toBeTruthy();

    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.setViewportSize({ width: 1024, height: 900 });
    await expect(page.locator('.recipe-ingredient-table thead th').first()).toHaveCSS(
      'vertical-align',
      'middle',
    );
    await page.getByLabel('Name').fill('Click between ingredient fields');
    await page
      .locator('.recipe-ingredient-value-cell[data-field="ingredientName"]')
      .first()
      .click();
    const ingredientInput = page.getByRole('combobox', { name: 'Ingredient, row 1' });
    await ingredientInput.fill('Paprika');
    await page.getByRole('option', { name: 'Paprika', exact: true }).click();
    await page.locator('.recipe-ingredient-value-cell[data-field="detail"]').first().click();

    const specificsInput = page.getByRole('textbox', { name: 'Specifics, row 1' });
    await expect(specificsInput).toBeFocused();
    await expect(
      page.locator('.recipe-ingredient-table tbody tr[data-row-id]').first(),
    ).toContainText('Paprika');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('recipes and history are isolated to their owning account @e2e', async ({ request }) => {
  const owner = await createTestUser(request);
  const other = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const ownerPicklistsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_values?select=id,category,value,sort_order,is_protected&order=category.asc&order=sort_order.asc`,
      { headers: { apikey: config.anonKey, Authorization: `Bearer ${owner.accessToken}` } },
    );
    const otherPicklistsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_values?select=id,category,value,sort_order,is_protected&order=category.asc&order=sort_order.asc`,
      { headers: { apikey: config.anonKey, Authorization: `Bearer ${other.accessToken}` } },
    );
    const ownerPicklists = (await ownerPicklistsResponse.json()) as Array<{
      id: string;
      category: string;
      value: string;
      sort_order: number;
      is_protected: boolean;
    }>;
    const otherPicklists = (await otherPicklistsResponse.json()) as typeof ownerPicklists;
    const expectedPicklistCounts = {
      cuisine: 8,
      enthusiasm: 6,
      equipment: 10,
      food_type: 12,
      informal_unit: 10,
      meal_type: 10,
      preparation: 9,
      time_type: 9,
      unmeasured_phrase: 5,
      verdict: 12,
    };
    const countByCategory = (values: Array<{ category: string }>) =>
      values.reduce<Record<string, number>>((counts, value) => {
        counts[value.category] = (counts[value.category] ?? 0) + 1;
        return counts;
      }, {});
    expect(countByCategory(ownerPicklists)).toEqual(expectedPicklistCounts);
    const seedEntries = (values: typeof ownerPicklists) =>
      values
        .map(({ category, value, sort_order, is_protected }) => ({
          category,
          value,
          sort_order,
          is_protected,
        }))
        .sort((left, right) =>
          `${left.category}:${left.value}`.localeCompare(`${right.category}:${right.value}`),
        );
    expect(seedEntries(ownerPicklists)).toEqual(seedEntries(otherPicklists));
    expect(
      ownerPicklists.every(
        ({ category }) => !['food_type', 'meal_type', 'cuisine'].includes(category),
      ),
    ).toBe(true);
    expect(ownerPicklists.every(({ id }) => !otherPicklists.some((value) => value.id === id))).toBe(
      true,
    );
    const otherPicklist = otherPicklists[0];
    const hiddenPicklistResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_values?select=id&id=eq.${otherPicklist.id}`,
      { headers: { apikey: config.anonKey, Authorization: `Bearer ${owner.accessToken}` } },
    );
    expect(await hiddenPicklistResponse.json()).toEqual([]);
    expect(
      ownerPicklists
        .filter(({ value }) => value === 'Specific occasion')
        .every(({ is_protected }) => is_protected),
    ).toBe(true);

    const insert = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${owner.accessToken}`,
      },
      data: {
        p_recipe_id: null,
        p_expected_version: null,
        p_name: 'Owner-only fixture recipe',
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
        p_ingredient_rows: [],
        p_meal_type_ids: [],
        p_cuisine_ids: [],
        p_equipment_ids: [],
      },
    });
    expect(insert.ok()).toBeTruthy();
    const [{ id: recipeId }] = await insert.json();

    const directInsert = await request.post(`${config.apiUrl}/rest/v1/recipes`, {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${owner.accessToken}`,
      },
      data: { account_id: owner.id, name: 'Bypass attempt', state: 'want_to_try' },
    });
    expect(directInsert.ok()).toBeFalsy();

    const ownerRecipes = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=id&id=eq.${recipeId}`,
      { headers: { apikey: config.anonKey, Authorization: `Bearer ${owner.accessToken}` } },
    );
    const otherRecipes = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=id&id=eq.${recipeId}`,
      { headers: { apikey: config.anonKey, Authorization: `Bearer ${other.accessToken}` } },
    );
    expect(await ownerRecipes.json()).toEqual([{ id: recipeId }]);
    expect(await otherRecipes.json()).toEqual([]);

    const crossAccountUpdate = await request.patch(
      `${config.apiUrl}/rest/v1/recipes?id=eq.${recipeId}`,
      {
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${other.accessToken}`,
          Prefer: 'return=representation',
        },
        data: { name: 'Unauthorized edit', version: 2 },
      },
    );
    expect(await crossAccountUpdate.json()).toEqual([]);

    const ownerHistory = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=event_type,actor_user_id&record_id=eq.${recipeId}`,
      { headers: { apikey: config.anonKey, Authorization: `Bearer ${owner.accessToken}` } },
    );
    const otherHistory = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=event_type,actor_user_id&record_id=eq.${recipeId}`,
      { headers: { apikey: config.anonKey, Authorization: `Bearer ${other.accessToken}` } },
    );
    expect(await ownerHistory.json()).toEqual([
      { event_type: 'recipe.created', actor_user_id: owner.id },
    ]);
    expect(await otherHistory.json()).toEqual([]);
  } finally {
    await deleteTestUser(request, other);
    await deleteTestUser(request, owner);
  }
});

test('recipe saves preserve conditional data and reject stale versions atomically @e2e', async ({
  request,
}) => {
  const user = await createTestUser(request);
  const other = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const headers = {
    apikey: config.anonKey,
    Authorization: `Bearer ${user.accessToken}`,
  };

  try {
    const specificOccasionResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_values?select=id&category=eq.enthusiasm&value=eq.${encodeURIComponent('Specific occasion')}`,
      { headers },
    );
    const dinnerId = await getTagId(request, config, user, 'meal_type', 'Dinner');
    const favoriteResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_values?select=id&category=eq.verdict&value=eq.Favorite`,
      { headers },
    );
    const [{ id: enthusiasmId }] = await specificOccasionResponse.json();
    const [{ id: favoriteId }] = await favoriteResponse.json();
    const otherDinnerId = await getTagId(request, config, other, 'meal_type', 'Dinner');
    const payload: Record<string, unknown> = {
      p_recipe_id: null,
      p_expected_version: null,
      p_name: 'Sunday dinner recipe',
      p_food_type_id: null,
      p_state: 'want_to_try',
      p_verdict_id: null,
      p_enthusiasm_id: enthusiasmId,
      p_occasion_details: 'For Sunday dinner',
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
      p_instruction_steps: [],
      p_publication_id: null,
      p_publication_page: null,
      p_recipe_url: null,
      p_recipe_relationships: { site_listing: null, pairings: [], references: [] },
      p_tag_ids: [dinnerId],
      p_meal_type_ids: [],
      p_cuisine_ids: [],
      p_equipment_ids: [],
    };
    const save = (overrides: Record<string, unknown>) =>
      request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe_with_relationships`, {
        headers,
        data: { ...payload, ...overrides },
      });

    const create = await save({});
    expect(create.ok(), await create.text()).toBeTruthy();
    const [created] = await create.json();
    expect(created.version).toBe(1);

    const fractionalServes = await save({ p_serves: 1.5 });
    expect(fractionalServes.ok()).toBeFalsy();

    const recipeId = created.id as string;
    const recipeResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=id,name,enthusiasm_id,occasion_details,version&id=eq.${recipeId}`,
      { headers },
    );
    expect(await recipeResponse.json()).toEqual([
      {
        id: recipeId,
        name: 'Sunday dinner recipe',
        enthusiasm_id: enthusiasmId,
        occasion_details: 'For Sunday dinner',
        version: 1,
      },
    ]);

    const update = await save({
      p_recipe_id: recipeId,
      p_expected_version: 1,
      p_name: 'Updated Sunday dinner recipe',
      p_state: 'tried',
      p_verdict_id: favoriteId,
      p_enthusiasm_id: null,
      p_occasion_details: null,
    });
    expect(update.ok()).toBeTruthy();

    const staleUpdate = await save({
      p_recipe_id: recipeId,
      p_expected_version: 1,
      p_name: 'Stale recipe edit',
      p_tag_ids: [],
    });
    expect((await staleUpdate.json()).code).toBe('PT409');

    const invalidAssociationUpdate = await save({
      p_recipe_id: recipeId,
      p_expected_version: 2,
      p_name: 'Invalid association edit',
      p_tag_ids: [otherDinnerId],
    });
    expect((await invalidAssociationUpdate.json()).code).toBe('23503');

    const currentRecipe = await request.get(
      `${config.apiUrl}/rest/v1/recipes?select=name,state,verdict_id,version&id=eq.${recipeId}`,
      { headers },
    );
    expect(await currentRecipe.json()).toEqual([
      { name: 'Updated Sunday dinner recipe', state: 'tried', verdict_id: favoriteId, version: 2 },
    ]);
    const assignments = await request.get(
      `${config.apiUrl}/rest/v1/recipe_tags?select=tag_id&recipe_id=eq.${recipeId}`,
      { headers },
    );
    expect(await assignments.json()).toEqual([{ tag_id: dinnerId }]);
    const history = await request.get(
      `${config.apiUrl}/rest/v1/recipe_history?select=event_type,actor_user_id,before_data,after_data&record_id=eq.${recipeId}&order=created_at.asc`,
      { headers },
    );
    const historyRows = await history.json();
    expect(historyRows).toHaveLength(2);
    expect(historyRows[0]).toMatchObject({
      event_type: 'recipe.created',
      actor_user_id: user.id,
      before_data: null,
      after_data: {
        name: 'Sunday dinner recipe',
        version: 1,
        occasion_details: 'For Sunday dinner',
        tags: expect.arrayContaining([expect.objectContaining({ id: dinnerId, name: 'Dinner' })]),
      },
    });
    expect(historyRows[1]).toMatchObject({
      event_type: 'recipe.updated',
      actor_user_id: user.id,
      before_data: { name: 'Sunday dinner recipe', version: 1 },
      after_data: {
        name: 'Updated Sunday dinner recipe',
        state: 'tried',
        verdict_id: favoriteId,
        version: 2,
        tags: expect.arrayContaining([expect.objectContaining({ id: dinnerId, name: 'Dinner' })]),
      },
    });
  } finally {
    await deleteTestUser(request, other);
    await deleteTestUser(request, user);
  }
});

test('Verdict and Enthusiasm picklists show saved opinion colors @e2e @a11y', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');

    const enthusiasmTrigger = page.getByRole('combobox', {
      name: 'Enthusiasm',
      exact: true,
    });
    await enthusiasmTrigger.click();
    const absolutelyOption = page.getByRole('option', { name: 'Absolutely', exact: true });
    const absolutelyLabel = absolutelyOption.locator('span').last();
    await expect(absolutelyLabel).toHaveCSS('color', 'rgb(128, 81, 0)');
    await expect(absolutelyLabel).toHaveText('Absolutely');
    const enthusiasmMenuAccessibility = await new AxeBuilder({ page })
      .include('.single-picklist-menu')
      .analyze();
    expect(enthusiasmMenuAccessibility.violations).toEqual([]);
    await absolutelyOption.click();
    await expect(
      enthusiasmTrigger.locator('.recipe-picklist-trigger-label > span').last(),
    ).toHaveCSS('color', 'rgb(128, 81, 0)');
    await enthusiasmTrigger.click();
    await expect(absolutelyOption).toHaveAttribute('aria-selected', 'true');
    await expect(absolutelyOption.locator('.single-picklist-check')).toHaveText('✓');
    await expect(absolutelyLabel).toHaveCSS('color', 'rgb(128, 81, 0)');
    await enthusiasmTrigger.click();

    await selectSinglePicklist(page, 'State', 'Tried');
    const verdictTrigger = page.getByRole('combobox', { name: 'Verdict', exact: true });
    await verdictTrigger.click();
    const favoriteOption = page.getByRole('option', { name: 'Favorite', exact: true });
    const favoriteLabel = favoriteOption.locator('span').last();
    await expect(favoriteLabel).toHaveCSS('color', 'rgb(143, 45, 89)');
    await expect(favoriteLabel).toHaveText('Favorite');
    await favoriteOption.click();
    await expect(verdictTrigger.locator('.recipe-picklist-trigger-label > span').last()).toHaveCSS(
      'color',
      'rgb(143, 45, 89)',
    );
    await verdictTrigger.click();
    await expect(favoriteOption).toHaveAttribute('aria-selected', 'true');
    await expect(favoriteOption.locator('.single-picklist-check')).toHaveText('✓');
    await expect(favoriteLabel).toHaveCSS('color', 'rgb(143, 45, 89)');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('State controls conditional fields and clears old draft values @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('A recipe under consideration');
    const statePicklist = page.getByRole('combobox', { name: 'State', exact: true });
    await expect(statePicklist).toBeVisible();
    await statePicklist.click();
    await expect(page.getByRole('listbox')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await selectSinglePicklist(page, 'State', 'Want to Try');
    await expect(page.getByLabel('Enthusiasm')).toBeVisible();
    await expect(page.getByLabel('Verdict')).toBeHidden();
    await expect(page.getByLabel('Reason')).toBeHidden();

    await selectSinglePicklist(page, 'Enthusiasm', 'Specific occasion');
    await expect(page.getByLabel('Occasion Details')).toBeVisible();
    await expect(page.getByLabel('Occasion Details')).toHaveAttribute('type', 'text');
    const occasionDetailsBounds = await page.getByLabel('Occasion Details').boundingBox();
    const enthusiasmBounds = await page
      .getByRole('combobox', { name: 'Enthusiasm', exact: true })
      .boundingBox();
    expect(occasionDetailsBounds).not.toBeNull();
    expect(enthusiasmBounds).not.toBeNull();
    expect(
      Math.abs((occasionDetailsBounds?.height ?? 0) - (enthusiasmBounds?.height ?? 0)),
    ).toBeLessThanOrEqual(1);
    await page.getByLabel('Occasion Details').fill('Sunday dinner');
    await selectSinglePicklist(page, 'Enthusiasm', 'Absolutely');
    await expect(page.getByLabel('Occasion Details')).toBeHidden();
    await selectSinglePicklist(page, 'Enthusiasm', 'Specific occasion');
    await expect(page.getByLabel('Occasion Details')).toBeVisible();
    await expect(page.getByLabel('Occasion Details')).toHaveValue('');
    await page.getByLabel('Occasion Details').fill('Sunday dinner');

    await selectSinglePicklist(page, 'State', 'Tried');
    await expect(page.getByLabel('Verdict')).toBeVisible();
    await expect(page.getByLabel('Enthusiasm')).toBeHidden();
    await expect(page.getByLabel('Occasion Details')).toBeHidden();
    await expect(page.getByLabel('Reason')).toBeHidden();
    await selectSinglePicklist(page, 'Verdict', 'Favorite');

    await selectSinglePicklist(page, 'State', 'Will not try');
    await expect(page.getByLabel('Reason')).toBeVisible();
    await expect(page.getByLabel('Verdict')).toBeHidden();
    await page.getByLabel('Reason').fill('Contains an ingredient I avoid.');
    await expect(page.getByLabel('Reason')).toHaveAttribute('type', 'text');
    await selectSinglePicklist(page, 'State', 'Tried');
    await page.getByRole('combobox', { name: 'Verdict', exact: true }).click();
    const verdictOptions = await page.getByRole('listbox').getByRole('option').allTextContents();
    const specificOccasionIndex = verdictOptions.indexOf('Specific occasion');
    expect(verdictOptions.slice(specificOccasionIndex, specificOccasionIndex + 3)).toEqual([
      'Specific occasion',
      'Once-a-year-rich',
      'So-so',
    ]);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('When needed saves, hides the Made history, and transitions to Tried @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('A recipe kept for later');
    await selectSinglePicklist(page, 'State', 'When needed');
    await expect(page.getByLabel('Enthusiasm')).toBeHidden();
    await expect(page.getByLabel('Verdict')).toBeHidden();
    await expect(page.getByLabel('Reason')).toBeHidden();
    await page.getByRole('button', { name: 'Save recipe', exact: true }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { name: 'A recipe kept for later' })).toBeVisible();
    await expect(page.locator('.recipe-made-count')).toHaveText('0');
    await expect(page.locator('.recipe-made-last-made')).toHaveCount(0);

    const madeAction = page.locator('.recipe-made-action-trigger');
    await expect(madeAction).toBeEnabled();
    await madeAction.click();
    await expect(page.locator('.recipe-made-count')).toHaveText('1');
    await expect(page.locator('.recipe-made-last-made')).toContainText('Last made:');
    await expect(madeAction).toBeDisabled();
    await page.reload();
    await expect(page.locator('.recipe-made-count')).toHaveText('1');
    await page.getByRole('link', { name: 'Edit' }).click();
    await expect(page.locator('input[name="state"]')).toHaveValue('tried');

    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('A recipe promoted manually');
    await selectSinglePicklist(page, 'State', 'When needed');
    await page.getByRole('button', { name: 'Save recipe', exact: true }).click();
    await page.getByRole('link', { name: 'Edit' }).click();
    await selectSinglePicklist(page, 'State', 'Tried');
    await page.getByRole('button', { name: 'Save recipe', exact: true }).click();
    await expect(page.locator('.recipe-made-count')).toHaveText('1');
    await expect(page.locator('.recipe-made-last-made')).toContainText('Last made:');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('stale recipe versions are rejected without overwriting the first save @e2e', async ({
  browser,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    const firstPage = await browser.newPage();
    await signIn(firstPage, user.email, user.password);
    await firstPage.goto('/recipes/new');
    await firstPage.getByLabel('Name').fill('Concurrent edit soup');
    await firstPage.getByLabel('Pre-recipe Prep', { exact: true }).fill('First writer pre-work.');
    await selectSinglePicklist(firstPage, 'State', 'Want to Try');
    await firstPage.getByRole('button', { name: 'Save recipe' }).click();
    await expect(firstPage.getByRole('heading', { name: 'Concurrent edit soup' })).toBeVisible();
    const detailPath = new URL(firstPage.url()).pathname;

    await firstPage.getByRole('link', { name: 'Edit' }).click();
    const secondPage = await browser.newPage();
    await signIn(secondPage, user.email, user.password);
    await secondPage.goto(`${detailPath}/edit`);

    await firstPage.getByLabel('Name').fill('First writer wins');
    await firstPage.locator('#prep-ahead-markdown').fill('First writer pre-work update.');
    await firstPage.getByRole('button', { name: 'Save recipe' }).click();
    await expect(firstPage.getByRole('heading', { name: 'First writer wins' })).toBeVisible();

    await secondPage.getByLabel('Name').fill('Stale writer must not win');
    await secondPage.locator('#prep-ahead-markdown').fill('Stale writer pre-work.');
    await secondPage.keyboard.press('Control+Alt+Shift+s');
    await expect(secondPage.locator('.recipe-form-error')).toHaveText(
      'This recipe changed in another session. Reload before saving again.',
    );
    await expect(secondPage).toHaveURL(new RegExp(`${detailPath}/edit$`));
    await expect(secondPage.getByLabel('Name')).toHaveValue('Stale writer must not win');
    await expect(secondPage.locator('#prep-ahead-markdown')).toHaveValue('Stale writer pre-work.');
    await secondPage.reload();
    await expect(secondPage.getByLabel('Name')).toHaveValue('First writer wins');
    await expect(secondPage.locator('#prep-ahead-markdown')).toHaveValue(
      'First writer pre-work update.',
    );

    await firstPage.close();
    await secondPage.close();
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Recipe Tin list and editor are accessible on desktop and mobile @a11y', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes');
    await expect(page.getByRole('heading', { name: 'Recipe Tin', level: 1 })).toBeVisible();
    const listA11y = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(listA11y.violations).toEqual([]);

    await page.getByRole('link', { name: 'Add Recipe' }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    const totalTime = page.locator('#total-time');
    const totalTimeRow = page.locator('.recipe-time-total-row');
    const addTimeButton = page
      .locator('.recipe-time-fieldset')
      .getByRole('button', { name: 'Add time' });
    await expect(totalTime).toHaveText('0');
    await expect(addTimeButton).toBeVisible();
    const tagGroup = page.getByRole('group', { name: 'Tags' });
    const mealTrigger = tagGroup.getByRole('button', { name: 'Add Meal Type' });
    const mealTriggerBounds = await mealTrigger.boundingBox();
    const nameFieldBounds = await page.getByLabel('Name').boundingBox();
    const publicationFieldBounds = await page
      .getByRole('combobox', { name: 'Publication' })
      .boundingBox();
    expect(mealTriggerBounds?.height).toBeGreaterThan(0);
    expect(mealTriggerBounds?.x).toBeGreaterThanOrEqual(0);
    expect((mealTriggerBounds?.x ?? 0) + (mealTriggerBounds?.width ?? 0)).toBeLessThanOrEqual(390);
    expect(publicationFieldBounds?.height).toBe(nameFieldBounds?.height);
    const totalTimeBounds = await totalTime.boundingBox();
    const totalTimeRowBounds = await totalTimeRow.boundingBox();
    expect(totalTimeBounds?.height).toBeGreaterThan(0);
    expect(totalTimeRowBounds?.height).toBeGreaterThanOrEqual(48);
    await mealTrigger.click();
    const mealOptionBounds = await tagGroup
      .getByRole('listbox', { name: 'Meal Type options' })
      .boundingBox();
    expect(mealOptionBounds?.width).toBeGreaterThan(0);
    expect(mealOptionBounds?.x).toBeGreaterThanOrEqual(0);
    expect((mealOptionBounds?.x ?? 0) + (mealOptionBounds?.width ?? 0)).toBeLessThanOrEqual(390);
    const multiPicklistA11y = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(multiPicklistA11y.violations).toEqual([]);
    await page.keyboard.press('Escape');
    const editorA11y = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(editorA11y.violations).toEqual([]);

    await page.getByLabel('Name').fill('Accessible recipe');
    await selectSinglePicklist(page, 'State', 'Will not try');
    const reasonBounds = await page.getByLabel('Reason').boundingBox();
    const stateTriggerBounds = await page
      .getByRole('combobox', { name: 'State', exact: true })
      .boundingBox();
    expect(reasonBounds?.height).toBe(stateTriggerBounds?.height);
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Accessible recipe' })).toBeVisible();
    for (const width of [1280, 1600, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const isMobileOutput = width <= 640;
      const outputAction = page.getByRole('button', { name: 'Print & Download' });
      await expect(outputAction).toHaveAttribute(
        'title',
        isMobileOutput ? 'Download' : 'Print & Download',
      );
      await expect(
        outputAction.locator(`svg.lucide-${isMobileOutput ? 'download' : 'printer'}`),
      ).toBeVisible();
      const editBounds = await page.getByRole('link', { name: 'Edit' }).boundingBox();
      const printBounds = await outputAction.boundingBox();
      expect(editBounds?.height).toBe(printBounds?.height);
      expect(editBounds?.width).toBe(printBounds?.width);
      expect(editBounds?.x).toBeGreaterThan(printBounds?.x ?? 0);
      expect(
        await page
          .getByRole('link', { name: 'Edit' })
          .evaluate((element) => getComputedStyle(element).borderRadius),
      ).toBe(await outputAction.evaluate((element) => getComputedStyle(element).borderRadius));
    }
    const detailA11y = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(detailA11y.violations).toEqual([]);

    await page.getByRole('link', { name: 'Edit' }).click();
    const editA11y = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(editA11y.violations).toEqual([]);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('recipe edit swaps Save and Delete actions across desktop and mobile @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.setViewportSize({ width: 352, height: 844 });
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Cancel alignment recipe');
    await selectSinglePicklist(page, 'State', 'Want to Try');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Cancel alignment recipe' })).toBeVisible();
    await page.getByRole('link', { name: 'Edit' }).click();

    await expect(page.locator('.recipe-name-field > span')).toHaveCSS('font-weight', '400');
    await expect(page.locator('.recipe-single-picklist > span:first-child').first()).toHaveCSS(
      'font-weight',
      '400',
    );
    await expect(
      page.locator('.recipe-classification-fields > fieldset > legend').first(),
    ).toHaveCSS('font-weight', '400');

    const cancelLink = page.getByRole('link', { name: 'Cancel', exact: true });
    const deleteButton = page.getByRole('button', { name: 'Delete', exact: true });
    const saveRecipeButton = page.getByRole('button', { name: 'Save recipe' });
    const saveRow = page.locator('.recipe-form-save-row');
    const [
      cancelBounds,
      deleteBounds,
      saveBounds,
      saveRowBounds,
      instructionsBounds,
      timeSectionBounds,
    ] = await Promise.all([
      cancelLink.boundingBox(),
      deleteButton.boundingBox(),
      saveRecipeButton.boundingBox(),
      saveRow.boundingBox(),
      page
        .locator('.recipe-instruction-section:not(.recipe-pre-instruction-section)')
        .boundingBox(),
      page.locator('.recipe-time-fieldset').boundingBox(),
    ]);
    expect(cancelBounds).not.toBeNull();
    expect(deleteBounds).not.toBeNull();
    expect(saveBounds).not.toBeNull();
    expect(saveRowBounds).not.toBeNull();
    expect(instructionsBounds).not.toBeNull();
    expect(timeSectionBounds).not.toBeNull();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
      ),
    ).toBe(true);
    expect((saveBounds?.x ?? 0) + (saveBounds?.width ?? 0)).toBeCloseTo(
      (saveRowBounds?.x ?? 0) + (saveRowBounds?.width ?? 0),
      0,
    );
    expect(saveBounds?.y).toBeGreaterThanOrEqual(
      (instructionsBounds?.y ?? 0) + (instructionsBounds?.height ?? 0),
    );
    expect((saveBounds?.y ?? 0) + (saveBounds?.height ?? 0)).toBeLessThanOrEqual(
      timeSectionBounds?.y ?? 0,
    );
    expect(deleteBounds?.width).toBe(cancelBounds?.width);
    expect(deleteBounds?.height).toBe(cancelBounds?.height);
    await expect(cancelLink).toHaveCSS('text-align', 'center');
    await expect(cancelLink).toHaveCSS('justify-content', 'center');
    await expect(deleteButton).toHaveCSS('border-color', 'rgb(180, 62, 50)');
    await deleteButton.hover();
    await expect(deleteButton).toHaveCSS('background-color', 'rgb(180, 62, 50)');
    await expect(deleteButton).toHaveCSS('color', 'rgb(255, 255, 255)');

    await page.setViewportSize({ width: 1280, height: 900 });
    const desktopSaveBounds = await saveRecipeButton.boundingBox();
    const desktopSaveRowBounds = await page.locator('.recipe-form-save-row').boundingBox();
    const desktopInstructionsBounds = await page
      .locator('.recipe-instruction-section:not(.recipe-pre-instruction-section)')
      .boundingBox();
    const desktopTimeSectionBounds = await page.locator('.recipe-time-fieldset').boundingBox();
    expect(desktopSaveBounds).not.toBeNull();
    expect(desktopSaveRowBounds).not.toBeNull();
    expect(desktopInstructionsBounds).not.toBeNull();
    expect(desktopTimeSectionBounds).not.toBeNull();
    expect(
      Math.abs(
        (desktopSaveBounds?.x ?? 0) +
          (desktopSaveBounds?.width ?? 0) -
          ((desktopSaveRowBounds?.x ?? 0) + (desktopSaveRowBounds?.width ?? 0)),
      ),
    ).toBeLessThanOrEqual(1);
    expect(desktopSaveBounds?.y).toBeGreaterThanOrEqual(
      (desktopInstructionsBounds?.y ?? 0) + (desktopInstructionsBounds?.height ?? 0),
    );
    expect((desktopSaveBounds?.y ?? 0) + (desktopSaveBounds?.height ?? 0)).toBeLessThanOrEqual(
      desktopTimeSectionBounds?.y ?? 0,
    );
  } finally {
    await deleteTestUser(request, user);
  }
});

test('owners can mark instruction durations with typed delimiters @e2e', async ({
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
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Lemon lentils');
    await expect(page.getByRole('button', { name: 'Mark duration' })).toHaveCount(0);
    const instruction = page.getByPlaceholder('Add instruction…');
    await instruction.fill("Simmer for =10 minutes= at F!400 until it's !medium high!!");
    const step = page.getByRole('textbox', { name: 'Instruction step 1' });
    await expect(step).toHaveValue("Simmer for =10 minutes= at F!400 until it's !medium high!!");
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Lemon lentils' })).toBeVisible();
    await expect(page.locator('.recipe-instruction-duration > span')).toHaveText('10 minutes');
    const temperatureText = page.locator('.recipe-instruction-temperature > span').first();
    const stoveHeatText = page.locator('.recipe-instruction-temperature > span').nth(1);
    await expect(temperatureText).toHaveText('400°F');
    await expect(stoveHeatText).toHaveText('medium high');
    await expect(page.locator('.recipe-instruction-list')).toContainText("until it's medium high!");
    const recipeId = new URL(page.url()).pathname.split('/').at(-1);
    if (!recipeId) {
      throw new Error('The saved recipe URL must include its ID.');
    }

    await page.emulateMedia({ media: 'print' });
    const durationText = page.locator('.recipe-instruction-duration > span');
    await expect(durationText).toHaveCSS('color', 'rgb(159, 82, 0)');

    await page.emulateMedia({ media: 'screen' });
    await page.goto('/settings');
    await selectSinglePicklist(page, 'Temperature', 'Celsius');
    await expect(page.getByRole('status')).toHaveText('Saved.');
    const omitPrintColors = page.getByLabel('Omit instruction emphasis when printing');
    await omitPrintColors.check();
    await expect(page.getByRole('status')).toHaveText('Saved.');
    const savedTemperatureAfterPrintPreference = await request.get(
      `${config.apiUrl}/rest/v1/accounts?select=temperature_system&id=eq.${user.id}`,
      { headers },
    );
    expect(await savedTemperatureAfterPrintPreference.json()).toEqual([
      { temperature_system: 'celsius' },
    ]);
    await page.goto(`/recipes/${recipeId}/edit`);
    await expect(page.getByRole('textbox', { name: 'Instruction step 1' })).toHaveValue(
      "Simmer for =10 minutes= at F!400 until it's !medium high!!",
    );
    await page.goto(`/recipes/${recipeId}`);
    await expect(temperatureText).toHaveText('205°C');
    await expect(stoveHeatText).toHaveText('medium high');
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.recipes-main')).toHaveClass(/no-print-emphasis-colors/);
    await expect(temperatureText).toHaveText('205°C');
    await expect(stoveHeatText).toHaveText('medium high');
    const colors = await durationText.evaluate((element) => {
      const parent = element.parentElement;
      if (!parent) throw new Error('Expected the duration emphasis parent.');
      return {
        text: getComputedStyle(element).color,
        parent: getComputedStyle(parent).color,
      };
    });
    expect(colors.text).toBe(colors.parent);

    await page.emulateMedia({ media: 'screen' });
    await page.goto('/settings');
    await page.getByRole('checkbox', { name: 'Turn off all emphasis' }).check();
    await expect(page.getByRole('status')).toHaveText('All instruction emphasis turned off.');
    await page.goto(`/recipes/${recipeId}`);
    const uncoloredEmphasis = page.locator(
      '.recipe-instruction-temperature, .recipe-instruction-duration',
    );
    await expect(uncoloredEmphasis).toHaveCount(3);
    const neutralStyles = await uncoloredEmphasis.evaluateAll((elements) =>
      elements.map((element) => {
        const parent = element.parentElement;
        return {
          color: getComputedStyle(element).color,
          fontWeight: getComputedStyle(element).fontWeight,
          parentColor: parent ? getComputedStyle(parent).color : null,
          parentFontWeight: parent ? getComputedStyle(parent).fontWeight : null,
          hasNoEmphasisClass: element.classList.contains('is-unemphasized'),
        };
      }),
    );
    expect(
      neutralStyles.every(
        ({ color, fontWeight, parentColor, parentFontWeight, hasNoEmphasisClass }) =>
          hasNoEmphasisClass && color === parentColor && fontWeight === parentFontWeight,
      ),
    ).toBe(true);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('owners can save and reload ordered Markdown instruction steps @e2e', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Braised chickpeas');
    const prepAheadSection = page.getByRole('group', { name: 'Pre-recipe Prep' });
    const prepAheadInput = page.getByLabel('Pre-recipe Prep', { exact: true });
    const instructionsSection = page.getByRole('group', { name: 'Instructions' });
    await expect(prepAheadSection).toBeVisible();
    await expect(prepAheadSection.locator('legend')).toHaveCSS('color', 'rgb(180, 62, 50)');
    await expect(instructionsSection).toBeVisible();
    const prepAheadBounds = await prepAheadSection.boundingBox();
    const instructionsBounds = await instructionsSection.boundingBox();
    if (!prepAheadBounds || !instructionsBounds) {
      throw new Error('Expected the Pre-recipe Prep and Instructions sections to have bounds.');
    }
    expect(prepAheadBounds.y).toBeLessThan(instructionsBounds.y);
    await expect(prepAheadInput).toHaveClass(/recipe-instruction-textarea/u);
    await expect(prepAheadInput).toHaveAttribute('rows', '1');
    const prepAheadInitialHeight = (await prepAheadInput.boundingBox())?.height ?? 0;
    await prepAheadInput.fill('Thaw overnight.\n\n## Before cooking\n- Drain and rinse.\n\n');
    await expect
      .poll(() => prepAheadInput.evaluate((element) => element.getBoundingClientRect().height))
      .toBeGreaterThan(prepAheadInitialHeight);
    await prepAheadInput.pressSequentially('Soak #braised-chickpeas');
    const prepAheadSuggestions = page.getByRole('listbox', { name: 'Ingredient suggestions' });
    await expect(
      prepAheadSuggestions.getByRole('option', { name: 'Create ingredient “braised chickpeas”' }),
    ).toBeVisible();
    await prepAheadSuggestions
      .getByRole('option', { name: 'Create ingredient “braised chickpeas”' })
      .click();
    await prepAheadInput.pressSequentially(' for =2 hours=');
    await expect(prepAheadInput).toHaveValue(/#braised-chickpeas for =2 hours=/);
    await page.locator('#notes-markdown').fill('Personal note stays separate.');
    const firstInstruction = page.getByRole('textbox', { name: 'Instruction step 1' });
    const initialHeight = (await firstInstruction.boundingBox())?.height ?? 0;
    await firstInstruction.fill(
      'Add the drained chickpeas and stir until each one is coated. '.repeat(8),
    );
    await expect
      .poll(() => firstInstruction.evaluate((element) => element.getBoundingClientRect().height))
      .toBeGreaterThan(initialHeight);
    await firstInstruction.fill('Warm the oil and add **garlic**.');
    await expect(page.getByPlaceholder('Add instruction…')).toBeVisible();
    const instructionDraft = page.getByPlaceholder('Add instruction…');
    await instructionDraft.click();
    await instructionDraft.pressSequentially('Stir in chickpeas and simmer.');
    await expect(page.getByRole('textbox', { name: 'Instruction step 2' })).toHaveValue(
      'Stir in chickpeas and simmer.',
    );
    await page.getByRole('textbox', { name: 'Instruction step 2' }).press('Escape');
    await expect(instructionDraft).toBeVisible();
    await expect(page.locator('.recipe-instruction-edit-step')).toHaveCount(2);
    await instructionDraft.pressSequentially('Stir in chickpeas and simmer.');
    await expect(page.getByRole('textbox', { name: 'Instruction step 2' })).toHaveValue(
      'Stir in chickpeas and simmer.',
    );
    const typedInstructionBox = await page
      .getByRole('textbox', { name: 'Instruction step 2' })
      .boundingBox();
    expect(typedInstructionBox?.width).toBeGreaterThan(120);
    expect(typedInstructionBox?.height).toBeLessThan(100);
    await expect(page.locator('.recipe-instruction-edit-step')).toHaveCount(3);
    await page.getByRole('textbox', { name: 'Instruction step 2' }).press('Enter');
    const thirdInstruction = page.getByRole('textbox', { name: 'Instruction step 3' });
    await expect(thirdInstruction).toBeFocused();
    await thirdInstruction.pressSequentially('Finish with lemon.');
    await expect(thirdInstruction).toHaveValue('Finish with lemon.');
    await expect(page.locator('.recipe-instruction-edit-step')).toHaveCount(4);
    const fourthDraft = page.getByPlaceholder('Add instruction…');
    await fourthDraft.fill('Let everything rest.');
    await expect(page.getByRole('textbox', { name: 'Instruction step 4' })).toHaveValue(
      'Let everything rest.',
    );
    await expect(page.locator('.recipe-instruction-edit-step')).toHaveCount(5);
    const instructionRows = page.locator('.recipe-instruction-edit-step');
    const firstDragHandle = page.getByRole('button', { name: 'Reorder instruction step 1' });
    const firstDragHandleBox = await firstDragHandle.boundingBox();
    const firstStepId = await instructionRows.nth(0).getAttribute('data-instruction-step-id');
    const secondStepId = await instructionRows.nth(1).getAttribute('data-instruction-step-id');
    const firstStepTop = (await instructionRows.nth(0).boundingBox())?.y;
    const secondInstructionRowBox = await instructionRows.nth(1).boundingBox();
    if (!firstDragHandleBox || !secondInstructionRowBox) {
      throw new Error('Instruction rows are missing drag targets.');
    }
    if (!firstStepId || !secondStepId || firstStepTop === undefined) {
      throw new Error('Instruction rows must have stable IDs and positions.');
    }
    const stableFirstStep = page.locator(
      `.recipe-instruction-edit-step[data-instruction-step-id="${firstStepId}"]`,
    );
    const stableSecondStep = page.locator(
      `.recipe-instruction-edit-step[data-instruction-step-id="${secondStepId}"]`,
    );
    const idleInstructionA11y = await new AxeBuilder({ page })
      .include('.recipe-instruction-editor')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(idleInstructionA11y.violations).toEqual([]);
    await page.mouse.move(
      firstDragHandleBox.x + firstDragHandleBox.width / 2,
      firstDragHandleBox.y + firstDragHandleBox.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      secondInstructionRowBox.x + secondInstructionRowBox.width / 2,
      secondInstructionRowBox.y + secondInstructionRowBox.height / 2,
      { steps: 4 },
    );
    await expect(page.locator('.recipe-instruction-edit-step').nth(0)).toHaveAttribute(
      'data-reorder-state',
      'dragging',
    );
    await expect
      .poll(() =>
        page
          .locator('.recipe-instruction-edit-step[data-reorder-state="dragging"]')
          .evaluate((row) => getComputedStyle(row).transform),
      )
      .not.toBe('none');
    await expect(page.locator('.recipe-instruction-edit-step').nth(1)).toHaveAttribute(
      'data-reorder-state',
      'displaced',
    );
    const draggingInstructionA11y = await new AxeBuilder({ page })
      .include('.recipe-instruction-editor')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(draggingInstructionA11y.violations).toEqual([]);
    await expect(
      page.locator('.recipe-instruction-edit-step[data-reorder-state="dragging"]'),
    ).toHaveCount(1);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect
      .poll(() =>
        page
          .locator('.recipe-instruction-edit-step[data-reorder-state="displaced"]')
          .evaluate((row) => getComputedStyle(row).transitionDuration),
      )
      .toBe('0s');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect
      .poll(async () => {
        const bounds = await stableSecondStep.boundingBox();
        return bounds ? Math.abs(bounds.y - firstStepTop) : Number.POSITIVE_INFINITY;
      })
      .toBeLessThanOrEqual(2);
    const firstPreviewTop = (await stableFirstStep.boundingBox())?.y;
    const secondPreviewTop = (await stableSecondStep.boundingBox())?.y;
    expect(firstPreviewTop).toBeDefined();
    expect(secondPreviewTop).toBeDefined();
    await page.mouse.up();
    const firstReleasedTop = (await stableFirstStep.boundingBox())?.y;
    const secondReleasedTop = (await stableSecondStep.boundingBox())?.y;
    expect(firstReleasedTop).toBeDefined();
    expect(secondReleasedTop).toBeDefined();
    expect(Math.abs((firstReleasedTop ?? 0) - (firstPreviewTop ?? 0))).toBeLessThanOrEqual(2);
    expect(Math.abs((secondReleasedTop ?? 0) - (secondPreviewTop ?? 0))).toBeLessThanOrEqual(2);
    await expect(stableFirstStep).toHaveCSS('transform', 'none');
    await expect(stableSecondStep).toHaveCSS('transform', 'none');
    await expect(page.getByRole('textbox', { name: 'Instruction step 1' })).toHaveValue(
      'Stir in chickpeas and simmer.',
    );
    await expect(instructionRows.nth(0).locator('.recipe-instruction-step-number')).toHaveText('1');
    await expect(instructionRows.nth(0).getByRole('textbox')).toHaveValue(
      'Stir in chickpeas and simmer.',
    );
    await expect(instructionRows.nth(1).locator('.recipe-instruction-step-number')).toHaveText('2');
    await expect(instructionRows.nth(1).getByRole('textbox')).toHaveValue(
      'Warm the oil and add **garlic**.',
    );
    const droppedInstructionA11y = await new AxeBuilder({ page })
      .include('.recipe-instruction-editor')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(droppedInstructionA11y.violations).toEqual([]);
    await page.getByRole('textbox', { name: 'Instruction step 1' }).press('Control+ArrowDown');
    await expect(
      page.locator(
        '.recipe-instruction-editor:not(.recipe-instruction-editor-single) [aria-live="polite"]',
      ),
    ).toHaveText('Instruction step moved to position 2.');
    await page.getByRole('textbox', { name: 'Instruction step 2' }).press('Control+ArrowUp');
    await expect(
      page.locator(
        '.recipe-instruction-editor:not(.recipe-instruction-editor-single) [aria-live="polite"]',
      ),
    ).toHaveText('Instruction step moved to position 1.');
    await expect(page.getByRole('textbox', { name: 'Instruction step 1' })).toHaveValue(
      'Stir in chickpeas and simmer.',
    );
    await expect(page.getByRole('textbox', { name: 'Instruction step 2' })).toHaveValue(
      'Warm the oil and add **garlic**.',
    );
    const dragInstructionAndCheckContinuity = async (sourceIndex: number, targetIndex: number) => {
      const sourceRow = instructionRows.nth(sourceIndex);
      const targetRow = instructionRows.nth(targetIndex);
      const sourceId = await sourceRow.getAttribute('data-instruction-step-id');
      const targetId = await targetRow.getAttribute('data-instruction-step-id');
      const sourceHandle = sourceRow.getByRole('button', {
        name: `Reorder instruction step ${sourceIndex + 1}`,
      });
      const handleBounds = await sourceHandle.boundingBox();
      const sourceBounds = await sourceRow.boundingBox();
      const targetBounds = await targetRow.boundingBox();
      if (!sourceId || !targetId || !handleBounds || !sourceBounds || !targetBounds) {
        throw new Error('Instruction rows must be visible for multi-row reordering.');
      }
      const stableSource = page.locator(
        `.recipe-instruction-edit-step[data-instruction-step-id="${sourceId}"]`,
      );
      const displacedIds =
        sourceIndex < targetIndex
          ? Array.from({ length: targetIndex - sourceIndex }, (_, index) => sourceIndex + index + 1)
          : Array.from({ length: sourceIndex - targetIndex }, (_, index) => targetIndex + index);
      const originalTops = new Map(
        await Promise.all(
          displacedIds.map(async (index) => {
            const row = instructionRows.nth(index);
            const id = await row.getAttribute('data-instruction-step-id');
            const bounds = await row.boundingBox();
            if (!id || !bounds) {
              throw new Error('Displaced instruction rows must have stable positions.');
            }
            return [id, bounds.y] as const;
          }),
        ),
      );
      await page.mouse.move(
        handleBounds.x + handleBounds.width / 2,
        handleBounds.y + handleBounds.height / 2,
      );
      await page.mouse.down();
      await page.mouse.move(
        targetBounds.x + targetBounds.width / 2,
        targetBounds.y + targetBounds.height / 2,
        { steps: 8 },
      );
      await expect(
        page.locator('.recipe-instruction-edit-step[data-reorder-state="displaced"]'),
      ).toHaveCount(Math.abs(targetIndex - sourceIndex));
      const expectedDisplacement = (sourceIndex < targetIndex ? -1 : 1) * sourceBounds.height;
      await expect
        .poll(async () => {
          const differences = await Promise.all(
            Array.from(originalTops, async ([id, top]) => {
              const bounds = await page
                .locator(`.recipe-instruction-edit-step[data-instruction-step-id="${id}"]`)
                .boundingBox();
              return bounds
                ? Math.abs(bounds.y - top - expectedDisplacement)
                : Number.POSITIVE_INFINITY;
            }),
          );
          return Math.max(...differences);
        })
        .toBeLessThanOrEqual(2);
      const previewTops = new Map(
        await Promise.all(
          Array.from(originalTops.keys(), async (id) => {
            const bounds = await page
              .locator(`.recipe-instruction-edit-step[data-instruction-step-id="${id}"]`)
              .boundingBox();
            if (!bounds) {
              throw new Error('Displaced instruction rows must remain visible while dragging.');
            }
            return [id, bounds.y] as const;
          }),
        ),
      );
      const sourcePreviewTop = (await stableSource.boundingBox())?.y;
      expect(sourcePreviewTop).toBeDefined();
      await page.mouse.up();
      const sourceReleasedTop = (await stableSource.boundingBox())?.y;
      expect(sourceReleasedTop).toBeDefined();
      expect(Math.abs((sourceReleasedTop ?? 0) - (sourcePreviewTop ?? 0))).toBeLessThanOrEqual(2);
      for (const [id, previewTop] of previewTops) {
        const releasedTop = (
          await page
            .locator(`.recipe-instruction-edit-step[data-instruction-step-id="${id}"]`)
            .boundingBox()
        )?.y;
        expect(releasedTop).toBeDefined();
        expect(Math.abs((releasedTop ?? 0) - previewTop)).toBeLessThanOrEqual(2);
      }
      await expect(stableSource).toHaveCSS('transform', 'none');
      for (const id of previewTops.keys()) {
        const displaced = page.locator(
          `.recipe-instruction-edit-step[data-instruction-step-id="${id}"]`,
        );
        await expect(displaced).toHaveCSS('transform', 'none');
      }
    };

    await dragInstructionAndCheckContinuity(3, 0);
    await dragInstructionAndCheckContinuity(0, 3);
    const firstStepBeforeCancel = await instructionRows.nth(0).getByRole('textbox').inputValue();
    const cancelHandle = await page
      .getByRole('button', { name: 'Reorder instruction step 1' })
      .boundingBox();
    const cancelTarget = await instructionRows.nth(2).boundingBox();
    if (!cancelHandle || !cancelTarget) {
      throw new Error('Instruction rows must be visible for cancellation.');
    }
    await page.mouse.move(
      cancelHandle.x + cancelHandle.width / 2,
      cancelHandle.y + cancelHandle.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      cancelTarget.x + cancelTarget.width / 2,
      cancelTarget.y + cancelTarget.height / 2,
      { steps: 4 },
    );
    await expect(
      page.locator('.recipe-instruction-edit-step[data-reorder-state="displaced"]'),
    ).toHaveCount(2);
    await page
      .getByRole('button', { name: 'Reorder instruction step 1' })
      .dispatchEvent('pointercancel', { pointerId: 1, pointerType: 'mouse' });
    await page.mouse.up();
    await expect(page.locator('.recipe-instruction-edit-step[data-reorder-state]')).toHaveCount(0);
    await expect(instructionRows.nth(0).getByRole('textbox')).toHaveValue(firstStepBeforeCancel);
    const escapeDragHandle = page.getByRole('button', { name: 'Reorder instruction step 1' });
    const escapeHandle = await escapeDragHandle.boundingBox();
    const escapeTarget = await instructionRows.nth(2).boundingBox();
    if (!escapeHandle || !escapeTarget) {
      throw new Error('Instruction rows must be visible for Escape cancellation.');
    }
    await escapeDragHandle.focus();
    await page.mouse.move(
      escapeHandle.x + escapeHandle.width / 2,
      escapeHandle.y + escapeHandle.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      escapeTarget.x + escapeTarget.width / 2,
      escapeTarget.y + escapeTarget.height / 2,
      { steps: 4 },
    );
    await escapeDragHandle.press('Escape');
    await expect(page.locator('.recipe-instruction-edit-step[data-reorder-state]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Reorder instruction step 1' })).toBeFocused();
    await page.mouse.up();
    await expect(instructionRows.nth(0).getByRole('textbox')).toHaveValue(firstStepBeforeCancel);
    const thirdInstructionRow = page
      .locator('.recipe-instruction-edit-step')
      .filter({ has: page.getByRole('textbox', { name: 'Instruction step 3' }) });
    const removeThirdInstruction = page.getByRole('button', {
      name: 'Remove instruction step 3',
    });
    await page.mouse.move(0, 0);
    await expect(removeThirdInstruction).toHaveCSS(
      'opacity',
      testInfo.project.name === 'Fold 6' ? '1' : '0',
    );
    await thirdInstructionRow.hover();
    await expect(removeThirdInstruction).toHaveCSS('opacity', '1');
    await removeThirdInstruction.click();
    await page.getByPlaceholder('Add instruction…').fill('Finish with lemon.');
    await page.getByRole('button', { name: 'Save recipe' }).click();

    await expect(page.getByRole('heading', { name: 'Instructions' })).toBeVisible();
    const prepAheadCallout = page.locator('.recipe-prep-ahead-callout');
    await expect(prepAheadCallout.getByRole('heading', { name: 'Pre-recipe Prep' })).toBeVisible();
    await expect(prepAheadCallout.locator('.recipe-prep-ahead-heading h3')).toHaveCSS(
      'color',
      'rgb(180, 62, 50)',
    );
    await expect(prepAheadCallout.locator('.recipe-prep-ahead-heading svg')).toHaveCSS(
      'color',
      'rgb(180, 62, 50)',
    );
    await expect(prepAheadCallout).toContainText('Thaw overnight.');
    await expect(prepAheadCallout).toContainText('braised chickpeas');
    await expect(prepAheadCallout.locator('.recipe-instruction-duration')).toHaveText('2 hours');
    await expect(prepAheadCallout.locator('ul > li')).toHaveText('Drain and rinse.');
    const prepAheadIndicator = page.locator('.recipe-prep-ahead-indicator');
    await expect(prepAheadIndicator).toHaveText('Pre-recipe Prep');
    await expect(prepAheadIndicator).toHaveCSS('color', 'rgb(180, 62, 50)');
    await expect(prepAheadIndicator.locator('svg')).toHaveCSS('color', 'rgb(180, 62, 50)');
    await expect(page.getByText('Total time', { exact: true })).toHaveCount(0);
    await expect(page.locator('.recipe-notes')).toHaveText('Personal note stays separate.');
    const prepAheadAccessibility = await new AxeBuilder({ page })
      .include('.recipe-prep-ahead-callout')
      .analyze();
    expect(prepAheadAccessibility.violations).toEqual([]);
    await expect(page.locator('.recipe-prep-ahead-callout + .recipe-instruction-list')).toHaveCount(
      1,
    );
    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 384, height: 915 },
    ]) {
      await page.setViewportSize(viewport);
      const calloutBounds = await prepAheadCallout.boundingBox();
      expect(calloutBounds).not.toBeNull();
      if (!calloutBounds) throw new Error('Expected the Pre-recipe Prep callout to be visible.');
      expect(calloutBounds.width).toBeGreaterThan(0);
      expect(calloutBounds.x).toBeGreaterThanOrEqual(0);
      expect(calloutBounds.x + calloutBounds.width).toBeLessThanOrEqual(viewport.width + 1);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    }
    const steps = page.locator('.recipe-instruction-list > li');
    await expect(steps).toHaveCount(4);
    await expect(steps.nth(0)).toHaveText('Stir in chickpeas and simmer.');
    await expect(steps.nth(1)).toContainText('Warm the oil and add garlic.');
    await expect(steps.nth(1).locator('strong')).toHaveText('garlic');
    await expect(steps.nth(2)).toHaveText('Let everything rest.');
    await expect(steps.nth(3)).toHaveText('Finish with lemon.');

    await page.getByRole('link', { name: 'Edit' }).click();
    await expect(page.getByRole('heading', { name: 'Edit Recipe' })).toBeVisible();
    await expect(page.locator('#prep-ahead-markdown')).toHaveValue(
      'Thaw overnight.\n\n## Before cooking\n- Drain and rinse.\n\nSoak #braised-chickpeas for =2 hours=',
    );
    await expect(page.getByRole('textbox', { name: 'Instruction step 1' })).toHaveValue(
      'Stir in chickpeas and simmer.',
    );
    await expect(page.getByRole('textbox', { name: 'Instruction step 2' })).toHaveValue(
      'Warm the oil and add **garlic**.',
    );
    await expect(page.getByRole('textbox', { name: 'Instruction step 3' })).toHaveValue(
      'Let everything rest.',
    );
    await expect(page.getByRole('textbox', { name: 'Instruction step 4' })).toHaveValue(
      'Finish with lemon.',
    );
    const persistedFirstInstruction = page.getByRole('textbox', {
      name: 'Instruction step 1',
    });
    await persistedFirstInstruction.fill('Discard this accidental change.');
    await persistedFirstInstruction.press('Escape');
    await expect(persistedFirstInstruction).toHaveValue('Stir in chickpeas and simmer.');
    const ingredientGrid = page.getByRole('table', { name: 'Recipe ingredients' });
    const deleteIngredient = page.getByRole('button', { name: 'Delete ingredient row 1' });
    await ingredientGrid.getByRole('row').nth(1).hover();
    await deleteIngredient.click();
    const ingredientConfirmation = page.getByRole('dialog', { name: 'Remove ingredient?' });
    await expect(ingredientConfirmation).toContainText('ordinary # text');
    await ingredientConfirmation.getByRole('button', { name: 'Remove ingredient' }).click();
    await expect(page.locator('#prep-ahead-markdown')).toHaveValue(
      'Thaw overnight.\n\n## Before cooking\n- Drain and rinse.\n\nSoak #braised-chickpeas for =2 hours=',
    );
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.locator('.recipe-prep-ahead-callout')).toContainText(
      'Soak #braised-chickpeas for',
    );
    await expect(
      page.locator('.recipe-prep-ahead-callout .recipe-instruction-mention'),
    ).toHaveCount(0);
    await page.getByRole('link', { name: 'Edit' }).click();
    await expect(page.getByRole('heading', { name: 'Edit Recipe' })).toBeVisible();
    await page.locator('#prep-ahead-markdown').fill('');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.locator('.recipe-prep-ahead-callout')).toHaveCount(0);
    await expect(page.locator('.recipe-prep-ahead-indicator')).toHaveCount(0);
    await expect(page.locator('.recipe-notes')).toHaveText('Personal note stays separate.');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('owners can create an ingredient mention from an instruction # query @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Iron skillet vegetables');
    const instruction = page.getByPlaceholder('Add instruction…');
    await instruction.pressSequentially('## Heat\n\nAdd #iron');
    const suggestions = page.getByRole('listbox', { name: 'Ingredient suggestions' });
    await expect(suggestions).toBeVisible();
    await expect(suggestions.getByRole('option')).toHaveText('Create ingredient “iron”');
    const focusedInstruction = page.locator('.recipe-instruction-textarea:focus');
    await page.keyboard.press('Enter');
    await expect(focusedInstruction).toHaveValue('Add #iron');
    await focusedInstruction.fill(
      `${await focusedInstruction.inputValue()} with **care**.\n\n- Stir gently`,
    );
    await expect(page.getByRole('table', { name: 'Recipe ingredients' })).toContainText('iron');
    await page.getByRole('button', { name: 'Save recipe' }).click();

    await expect(page.getByRole('heading', { name: 'Instructions' })).toBeVisible();
    await expect(
      page.locator('.recipe-instruction-list > li').first().getByRole('heading', { name: 'Heat' }),
    ).toBeVisible();
    const renderedMentionInstruction = page
      .locator('.recipe-instruction-list > li')
      .filter({ has: page.locator('.recipe-instruction-mention') });
    await expect(renderedMentionInstruction.locator('.recipe-instruction-mention')).toHaveText(
      'iron',
    );
    await expect(renderedMentionInstruction.locator('strong')).toHaveText('care');
    await expect(renderedMentionInstruction.locator('ul > li')).toHaveText('Stir gently');
    await expect(page.getByRole('heading', { name: 'Ingredients' })).toBeVisible();
    await expect(page.locator('.recipe-ingredient-list, .recipe-ingredient-table')).toContainText(
      'iron',
    );
    const ironMention = page.getByRole('button', { name: 'iron', exact: true });
    await ironMention.focus();
    await expect(page.getByRole('tooltip')).toHaveText('No amount listed');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('tooltip')).toBeHidden();
    await expect(ironMention).toBeFocused();
  } finally {
    await deleteTestUser(request, user);
  }
});

test('desktop Divide portion controls stay left-aligned within their column @e2e @a11y', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);

  try {
    await page.setViewportSize({ width: 1410, height: 900 });
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Divide column spacing');
    const grid = page.getByRole('table', { name: 'Recipe ingredients', exact: true });
    await grid.getByRole('cell', { name: 'Add ingredient row' }).click();
    const carrot = page.getByRole('combobox', { name: 'Ingredient, row 1' });
    await carrot.fill('Carrot');
    await carrot.press('Enter');
    await page.getByRole('combobox', { name: 'Ingredient type, row 1' }).click();
    await page.getByRole('option', { name: 'Unit', exact: true }).click();
    await page.getByRole('textbox', { name: 'Volume amount, row 1' }).fill('1 3/4');
    await page.getByRole('combobox', { name: 'Volume unit, row 1' }).click();
    await page.getByRole('option', { name: 'tsp', exact: true }).click();
    await grid.getByRole('cell', { name: 'Divide, row 1' }).click();
    await page.getByRole('textbox', { name: 'First portion, row 1' }).fill('1');

    await grid.getByRole('cell', { name: 'Add ingredient row' }).click();
    const milk = page.getByRole('combobox', { name: 'Ingredient, row 2' });
    await milk.fill('Milk');
    await milk.press('Enter');
    await page.getByRole('combobox', { name: 'Ingredient type, row 2' }).click();
    await page.getByRole('option', { name: 'Unit', exact: true }).click();
    await page.getByRole('textbox', { name: 'Volume amount, row 2' }).fill('4');
    await page.getByRole('combobox', { name: 'Volume unit, row 2' }).click();
    await page.getByRole('option', { name: 'TBSP', exact: true }).click();
    await page.getByRole('textbox', { name: 'First portion, row 2' }).fill('3');

    await grid.getByRole('cell', { name: 'Add ingredient row' }).click();
    const thyme = page.getByRole('combobox', { name: 'Ingredient, row 3' });
    await thyme.fill('Thyme');
    await thyme.press('Enter');
    await page.getByRole('combobox', { name: 'Ingredient type, row 3' }).click();
    await page.getByRole('option', { name: 'Unit', exact: true }).click();
    await page.getByRole('textbox', { name: 'Volume amount, row 3' }).fill('1/16');
    await page.getByRole('combobox', { name: 'Volume unit, row 3' }).click();
    await page.getByRole('option', { name: 'cup', exact: true }).click();
    await page.getByRole('textbox', { name: 'First portion, row 3' }).fill('1/32');
    await expect(grid.getByRole('status', { name: 'Second portion, row 3' })).toHaveText(
      '0.03 cup',
    );

    await grid.getByRole('cell', { name: 'Preparation, row 1' }).click();
    for (const viewportWidth of [1094, 1210, 1410]) {
      await page.setViewportSize({ width: viewportWidth, height: 900 });
      const firstRow = grid.locator('tbody tr[data-row-id]').first();
      const [lastAmountControlBounds, preparationBounds, tableBounds] = await Promise.all([
        firstRow.getByRole('combobox', { name: 'Weight unit, row 1' }).boundingBox(),
        firstRow.getByRole('cell', { name: 'Preparation, row 1' }).boundingBox(),
        grid.boundingBox(),
      ]);
      expect(lastAmountControlBounds).not.toBeNull();
      expect(preparationBounds).not.toBeNull();
      expect(tableBounds).not.toBeNull();
      if (!lastAmountControlBounds || !preparationBounds || !tableBounds) {
        throw new Error('Expected the desktop ingredient columns to have visible layout boxes.');
      }
      expect(tableBounds.width).toBeGreaterThan(800);
      const leftGap =
        preparationBounds.x - (lastAmountControlBounds.x + lastAmountControlBounds.width);
      const divideCell = grid.getByRole('cell', { name: 'Divide, row 1' });
      const portionEditor = divideCell.locator('.recipe-divide-editor .recipe-portion-editor');
      const portionBounds = await portionEditor.boundingBox();
      expect(portionBounds).not.toBeNull();
      if (!portionBounds) {
        throw new Error('Expected the Divide portion controls to have a visible layout box.');
      }
      const rightGap = portionBounds.x - (preparationBounds.x + preparationBounds.width);
      expect(
        Math.abs(leftGap - rightGap),
        `Expected balanced gaps at ${viewportWidth}px; received ${leftGap}px and ${rightGap}px.`,
      ).toBeLessThanOrEqual(2);

      for (const rowNumber of [1, 2, 3]) {
        const rowDivideCell = grid.getByRole('cell', { name: `Divide, row ${rowNumber}` });
        const rowPortionEditor = rowDivideCell.locator(
          '.recipe-divide-editor .recipe-portion-editor',
        );
        const remainder = rowDivideCell.locator('.recipe-portion-remainder');
        await expect(rowPortionEditor).toBeVisible();
        const expectedRemainder =
          rowNumber === 1 ? '¾ tsp' : rowNumber === 2 ? '1 TBSP' : '0.03 cup';
        await expect(remainder).toHaveText(expectedRemainder);
        const [rowPortionBounds, remainderBounds, cellContentBounds] = await Promise.all([
          rowPortionEditor.boundingBox(),
          remainder.boundingBox(),
          rowDivideCell.evaluate((cell) => {
            const bounds = cell.getBoundingClientRect();
            const style = getComputedStyle(cell);
            return {
              left: bounds.left + Number.parseFloat(style.paddingLeft),
              right: bounds.right - Number.parseFloat(style.paddingRight),
            };
          }),
        ]);
        expect(rowPortionBounds).not.toBeNull();
        expect(remainderBounds).not.toBeNull();
        if (!rowPortionBounds || !remainderBounds) {
          throw new Error(
            'Expected the Divide portion controls and remainder to have layout boxes.',
          );
        }
        expect(
          remainderBounds.height,
          `Expected the remainder to fit on one line at ${viewportWidth}px; ` +
            `cell content width is ${cellContentBounds.right - cellContentBounds.left}px, ` +
            `portion editor width is ${rowPortionBounds.width}px, and ` +
            `remainder width is ${remainderBounds.width}px.`,
        ).toBeLessThanOrEqual(18);
        expect(rowPortionBounds.x).toBeGreaterThanOrEqual(cellContentBounds.left - 1);
        expect(Math.abs(rowPortionBounds.x - cellContentBounds.left)).toBeLessThanOrEqual(1);
        expect(rowPortionBounds.x + rowPortionBounds.width).toBeLessThanOrEqual(
          cellContentBounds.right + 1,
        );
        expect(remainderBounds.x + remainderBounds.width).toBeLessThanOrEqual(
          cellContentBounds.right + 1,
        );
      }

      if ([1094, 1210, 1410].includes(viewportWidth)) {
        await page.screenshot({
          path: testInfo.outputPath(`desktop-divide-editor-column-${viewportWidth}.png`),
        });
      }
    }
  } finally {
    await deleteTestUser(request, user);
  }
});

test('divided ingredient suggestions insert stable references to each portion @e2e @instructions', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Divided ingredient references');

    let rowId: string | null;
    if ((page.viewportSize()?.width ?? 1280) <= 900) {
      const mobileGrid = page.getByRole('table', {
        name: 'Recipe ingredients on mobile',
        exact: true,
      });
      await mobileGrid.getByRole('button', { name: 'Enter ingredient' }).click();
      const editor = page.getByRole('dialog', { name: 'Ingredient details' });
      const carrot = editor.getByRole('combobox', { name: 'Ingredient', exact: true });
      await carrot.fill('Carrot');
      await page.getByRole('option', { name: 'Add "Carrot"', exact: true }).click();
      await editor.getByRole('combobox', { name: 'Ingredient type, row 1' }).click();
      await page.getByRole('option', { name: 'Count', exact: true }).click();
      await editor.getByRole('textbox', { name: 'Count amount, row 1' }).fill('4');

      await editor.getByRole('textbox', { name: 'First portion, row 1' }).fill('1');
      await editor.getByRole('button', { name: 'Submit' }).click();
      rowId = await mobileGrid
        .locator('.recipe-ingredient-mobile-row')
        .filter({ hasText: 'Carrot' })
        .getAttribute('data-row-id');
    } else {
      const grid = page.getByRole('table', { name: 'Recipe ingredients', exact: true });
      await grid.getByRole('cell', { name: 'Add ingredient row' }).click();
      const carrot = page.getByRole('combobox', { name: 'Ingredient, row 1' });
      await carrot.fill('Carrot');
      await carrot.press('Enter');
      await carrot.press('Enter');
      await page.getByRole('combobox', { name: 'Ingredient type, row 1' }).click();
      await page.getByRole('option', { name: 'Count', exact: true }).click();
      await page.getByRole('textbox', { name: 'Count amount, row 1' }).fill('4');

      await grid.getByRole('cell', { name: 'Divide, row 1' }).click();
      await page.getByRole('textbox', { name: 'First portion, row 1' }).fill('1');

      rowId = await grid
        .locator('tbody tr[data-row-id]')
        .filter({ hasText: 'Carrot' })
        .getAttribute('data-row-id');
    }
    expect(rowId).toBeTruthy();

    const instructionInput = page.getByPlaceholder('Add instruction…');
    await instructionInput.pressSequentially('Use #');
    const instruction = page.getByRole('textbox', { name: 'Instruction step 1' });
    const suggestions = page.getByRole('listbox', { name: 'Ingredient suggestions' });
    const options = suggestions.getByRole('option');
    await expect(options).toHaveCount(3);
    const optionLabels = await options.allTextContents();
    expect(optionLabels).toEqual(['Carrot (1)', 'Carrot (3)', 'Carrot (whole)']);
    expect(optionLabels[0]).not.toBe(optionLabels[1]);
    expect(optionLabels.every((label) => !label.includes('Main'))).toBe(true);
    await options.nth(0).click();
    await expect(instruction).toHaveValue('Use #carrot-main-1');

    await instruction.pressSequentially(' and #');
    await expect(options).toHaveCount(3);
    await options.nth(1).click();
    await expect(instruction).toHaveValue('Use #carrot-main-1 and #carrot-main-2');

    await page.getByRole('button', { name: 'Save recipe' }).click();
    const renderedInstruction = page.locator('.recipe-instruction-list > li').first();
    await expect(renderedInstruction).toHaveText('Use carrot and carrot');
    await expect(renderedInstruction.getByRole('button', { name: 'carrot' })).toHaveCount(2);
    const recipeId = new URL(page.url()).pathname.match(/^\/recipes\/([^/]+)$/)?.[1];
    expect(recipeId).toBeTruthy();
    const mentionsResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_step_mentions?select=recipe_ingredient_id,portion_ordinal&recipe_id=eq.${recipeId}&order=position.asc`,
      {
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
        },
      },
    );
    expect(mentionsResponse.ok(), await mentionsResponse.text()).toBe(true);
    expect(await mentionsResponse.json()).toEqual([
      { recipe_ingredient_id: rowId, portion_ordinal: 1 },
      { recipe_ingredient_id: rowId, portion_ordinal: 2 },
    ]);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('instruction mentions search the ingredient catalog and render as sentence-aware links @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const catalogIngredient = await request.post(`${config.apiUrl}/rest/v1/ingredients`, {
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${config.serviceRoleKey}`,
      },
      data: { account_id: user.id, name: 'Bread' },
    });
    expect(catalogIngredient.ok(), await catalogIngredient.text()).toBeTruthy();

    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Catalog mention behavior');
    await page.getByPlaceholder('Add instruction…').fill('#');
    const firstStep = page.getByRole('textbox', { name: 'Instruction step 1' });
    const suggestions = page.getByRole('listbox', { name: 'Ingredient suggestions' });
    await expect(suggestions).toHaveCount(0);
    await firstStep.fill('bread');
    await firstStep.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(0, 0));
    await firstStep.pressSequentially('#');
    await expect(firstStep).toHaveValue('#bread');
    await expect(suggestions.getByRole('option')).toHaveText('Bread');
    await expect(suggestions.getByRole('option', { name: /^Create ingredient/ })).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(firstStep).toHaveValue('#bread');

    await firstStep.fill('Add #bread');
    await expect(suggestions.getByRole('option')).toHaveText('Bread');
    await expect(suggestions.getByRole('option', { name: /^Create ingredient/ })).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(firstStep).toHaveValue('Add #bread-main');
    await firstStep.pressSequentially(' with [the mixing guide](example.test/mixing).');

    await firstStep.press('Enter');
    await page.getByRole('textbox', { name: 'Instruction step 2' }).fill('#');
    const secondStep = page.getByRole('textbox', { name: 'Instruction step 2' });
    await expect(suggestions.getByRole('option')).toHaveText('Bread');
    await expect(suggestions.getByRole('option', { name: /^Create ingredient/ })).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(secondStep).toHaveValue('#bread-main');

    await secondStep.press('Enter');
    const thirdStep = page.getByRole('textbox', { name: 'Instruction step 3' });
    await thirdStep.fill('Add #miso');
    await expect(
      suggestions.getByRole('option', { name: 'Create ingredient “miso”' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(thirdStep).toHaveValue('Add #miso');

    await page.getByRole('button', { name: 'Save recipe' }).click();
    const steps = page.locator('.recipe-instruction-list > li');
    await expect(steps).toHaveCount(3);
    await expect(steps.nth(0)).toContainText('Add bread with the mixing guide.');
    const guideLink = steps.nth(0).getByRole('link', { name: 'the mixing guide' });
    await expect(guideLink).toHaveAttribute('href', 'https://example.test/mixing');
    await expect(guideLink).toHaveCSS('color', 'rgb(23, 74, 120)');
    await guideLink.hover();
    await expect(guideLink).toHaveCSS('text-decoration-line', 'underline');
    await expect(steps.nth(1)).toHaveText('Bread');
    await expect(steps.nth(2)).toHaveText('Add #miso');

    await page.route('https://example.test/mixing', (route) =>
      route.fulfill({ body: '<title>External guide</title>', contentType: 'text/html' }),
    );
    await guideLink.click();
    await expect(page).toHaveURL('https://example.test/mixing');
    await expect(page).toHaveTitle('External guide');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('multi-word instruction mentions replace the full phrase and use sentence case @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const catalogIngredient = await request.post(`${config.apiUrl}/rest/v1/ingredients`, {
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${config.serviceRoleKey}`,
      },
      data: { account_id: user.id, name: 'Garlic Cloves' },
    });
    expect(catalogIngredient.ok(), await catalogIngredient.text()).toBeTruthy();

    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Multi-word mention behavior');
    await page.getByPlaceholder('Add instruction…').fill('Add garlic cloves before serving.');
    const instruction = page.getByRole('textbox', { name: 'Instruction step 1' });
    await instruction.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(4, 4));
    await instruction.pressSequentially('#');
    const suggestions = page.getByRole('listbox', { name: 'Ingredient suggestions' });
    await expect(suggestions.getByRole('option', { name: 'Garlic Cloves' })).toBeVisible();
    await suggestions.getByRole('option', { name: 'Garlic Cloves' }).click();
    await expect(instruction).toHaveValue('Add #garlic-cloves before serving.');

    await page.getByRole('button', { name: 'Save recipe' }).click();
    const renderedInstruction = page.locator('.recipe-instruction-list > li').first();
    await expect(renderedInstruction).toHaveText('Add garlic cloves before serving.');
    await expect(renderedInstruction.getByRole('button', { name: 'garlic cloves' })).toBeVisible();
  } finally {
    await deleteTestUser(request, user);
  }
});

test('mobile users can tap an instruction ingredient suggestion @e2e', async ({
  page,
  request,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== 'Fold 6',
    'Touch selection is exercised in the Fold 6 project.',
  );

  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();

  try {
    const catalogIngredient = await request.post(`${config.apiUrl}/rest/v1/ingredients`, {
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${config.serviceRoleKey}`,
      },
      data: { account_id: user.id, name: 'Paprika' },
    });
    expect(catalogIngredient.ok(), await catalogIngredient.text()).toBeTruthy();

    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Touch-selected ingredient');
    const instruction = page.getByPlaceholder('Add instruction…');
    await instruction.tap();
    await instruction.pressSequentially('Add #paprika');

    const suggestion = page.getByRole('option', { name: 'Paprika' });
    await expect(suggestion).toBeVisible();
    await suggestion.tap();
    await expect(page.getByRole('textbox', { name: 'Instruction step 1' })).toHaveValue(
      'Add #paprika',
    );
    await expect(page.getByRole('table', { name: 'Recipe ingredients' })).toContainText('paprika');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Ctrl+. inserts a degree symbol at the instruction caret @e2e', async ({ page, request }) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Oven temperature');
    await page.getByPlaceholder('Add instruction…').fill('Bake at 350F.');
    const instruction = page.getByRole('textbox', { name: 'Instruction step 1' });
    await instruction.evaluate((element: HTMLTextAreaElement) => {
      const insertionPoint = element.value.indexOf('F');
      element.setSelectionRange(insertionPoint, insertionPoint);
    });
    await instruction.press('Control+.');
    await expect(instruction).toHaveValue('Bake at 350°F.');

    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.locator('.recipe-instruction-list > li')).toHaveText('Bake at 350°F.');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('instruction mention suggestions stay in the viewport and Escape preserves literal text @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Responsive mention suggestions');
    await page.setViewportSize({ width: 352, height: 844 });
    const instruction = page.getByPlaceholder('Add instruction…');
    await instruction.pressSequentially('Add #iron');
    const suggestions = page.getByRole('listbox', { name: 'Ingredient suggestions' });
    await expect(suggestions).toBeVisible();

    for (const viewportWidth of [352, 390]) {
      if (viewportWidth === 390) {
        await page.keyboard.press('Escape');
        await page.reload();
        await page.getByLabel('Name').fill('Responsive mention suggestions');
        await page.setViewportSize({ width: viewportWidth, height: 844 });
        await page.getByPlaceholder('Add instruction…').pressSequentially('Add #iron');
        await expect(suggestions).toBeVisible();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        viewportWidth,
      );
      const suggestionBounds = await suggestions.boundingBox();
      expect(suggestionBounds?.x).toBeGreaterThanOrEqual(0);
      expect((suggestionBounds?.x ?? 0) + (suggestionBounds?.width ?? 0)).toBeLessThanOrEqual(
        viewportWidth,
      );
    }

    await page.keyboard.press('Escape');
    await expect(suggestions).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Instruction step 1' })).toHaveValue(
      'Add #iron',
    );
    await expect(page.getByRole('table', { name: 'Recipe ingredients' })).not.toContainText('iron');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('owners confirm before removing an ingredient referenced by instructions @e2e', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('Linked ingredient removal');
    await page.getByPlaceholder('Add instruction…').pressSequentially('Heat #iron');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await page.getByRole('link', { name: 'Edit' }).click();

    const ingredientGrid = page.getByRole('table', { name: 'Recipe ingredients' });
    const deleteIngredient = page.getByRole('button', { name: 'Delete ingredient row 1' });
    await ingredientGrid.getByRole('row').nth(1).hover();
    await deleteIngredient.click();
    const confirmation = page.getByRole('dialog', { name: 'Remove ingredient?' });
    await expect(confirmation).toContainText('ordinary # text');
    const dialogA11y = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(dialogA11y.violations).toEqual([]);
    await expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(confirmation).toHaveCount(0);
    await expect(deleteIngredient).toBeFocused();
    await expect(page.getByRole('textbox', { name: 'Instruction step 1' })).toHaveValue(
      'Heat #iron',
    );
    await expect(ingredientGrid).toContainText(/iron/i);

    await deleteIngredient.click();
    await expect(confirmation).toBeVisible();
    await confirmation.getByRole('button', { name: 'Cancel' }).click();
    await expect(confirmation).toHaveCount(0);
    await expect(ingredientGrid).toContainText(/iron/i);

    await ingredientGrid.getByRole('row').nth(1).hover();
    await deleteIngredient.click();
    await confirmation.getByRole('button', { name: 'Remove ingredient' }).click();
    await expect(ingredientGrid).not.toContainText(/iron/i);
    await expect(page.getByRole('textbox', { name: 'Instruction step 1' })).toHaveValue(
      'Heat #iron',
    );
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.locator('.recipe-instruction-list > li')).toHaveText('Heat #iron');
    await expect(page.getByRole('heading', { name: 'Ingredients' })).toHaveCount(0);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('trashing a publication recipe returns to its publication @e2e', async ({ page, request }) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.getByRole('link', { name: 'Library' }).click();
    await page.getByRole('link', { name: 'Add publication' }).click();
    await page.getByRole('radio', { name: 'Book' }).check();
    await page.getByLabel('Name').fill('Publication to keep open');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Publication to keep open' })).toBeVisible();
    const publicationId = new URL(page.url()).pathname.split('/').at(-1);
    if (!publicationId) {
      throw new Error('The publication URL must include its ID.');
    }

    await page.getByRole('link', { name: 'Add Recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Add Recipe' })).toBeVisible();
    await page.locator('.recipe-form').getByLabel('Name').fill('Recipe to trash from publication');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(
      page.getByRole('heading', { name: 'Recipe to trash from publication' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Edit' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Move recipe to Trash?' })
      .getByRole('button', { name: 'Trash', exact: true })
      .click();

    await expect(page).toHaveURL(`/publications/${publicationId}?status=trashed`);
    await expect(page.getByRole('heading', { name: 'Publication to keep open' })).toBeVisible();
    await expect(page.locator('.recipe-status-message')).toContainText('Recipe moved to Trash.');
  } finally {
    await deleteTestUser(request, user);
  }
});

test('owners can move a recipe to Trash and restore it @e2e', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.getByRole('link', { name: 'Recipe Tin' }).click();
    await page.getByRole('link', { name: 'Add Recipe' }).click();
    await expect(page.getByRole('heading', { name: 'Add Recipe' })).toBeVisible();
    await page.getByLabel('Name').fill('A recipe to restore');
    await page.getByLabel('Notes (Markdown)').fill('Keep these notes after restoration.');
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page.getByRole('heading', { name: 'A recipe to restore' })).toBeVisible();
    const recipeId = new URL(page.url()).pathname.split('/').at(-1);
    if (!recipeId) {
      throw new Error('The saved recipe route must include its stable ID.');
    }

    const deleteRecipe = page.getByRole('button', { name: 'Delete', exact: true });
    await expect(page.getByRole('button', { name: 'Delete recipe' })).toHaveCount(0);
    const detailA11y = await new AxeBuilder({ page }).analyze();
    expect(detailA11y.violations).toEqual([]);
    await page.getByRole('link', { name: 'Edit' }).click();
    await expect(page.getByRole('heading', { name: 'Edit Recipe' })).toBeVisible();
    await expect(deleteRecipe).toBeVisible({ timeout: 1_000 });
    const backToView = page.getByRole('link', { name: 'Back to view' });
    await expect(backToView.locator('svg')).toBeVisible();
    await expect(backToView).toHaveAttribute('title', 'Back to view');
    const editHeadingBounds = await page.locator('.recipe-edit-heading').boundingBox();
    const backToViewBounds = await backToView.boundingBox();
    const deleteBounds = await deleteRecipe.boundingBox();
    await expect(backToView).toHaveCSS('width', '48px');
    await expect(backToView).toHaveCSS('height', '48px');
    await expect(backToView.locator('svg')).toHaveAttribute('width', '24');
    expect(backToViewBounds?.x).toBeGreaterThan((editHeadingBounds?.x ?? 0) + 200);
    expect(deleteBounds?.y).toBeGreaterThanOrEqual(
      (editHeadingBounds?.y ?? 0) + (editHeadingBounds?.height ?? 0),
    );
    if (testInfo.project.name !== 'Fold 6') {
      await deleteRecipe.hover();
      await expect(deleteRecipe).toHaveCSS('background-color', 'rgb(180, 62, 50)');
      await expect(deleteRecipe).toHaveCSS('color', 'rgb(255, 255, 255)');
    }
    const zoomedLayoutViewport = { width: 384, height: 941 };
    const zoomedVisualViewport = {
      left: 0,
      top: 189.183349609375,
      width: 307,
      height: 752,
    };
    if (testInfo.project.name === 'Fold 6') {
      await page.setViewportSize(zoomedLayoutViewport);
      await page.evaluate((viewport) => {
        const originalViewport = window.visualViewport;
        if (!originalViewport) {
          throw new Error('Expected the browser to expose its visual viewport.');
        }
        Object.defineProperty(window, '__recipeTestOriginalVisualViewport', {
          configurable: true,
          value: originalViewport,
        });
        Object.defineProperty(window, 'visualViewport', {
          configurable: true,
          value: Object.assign(new EventTarget(), {
            offsetLeft: viewport.left,
            offsetTop: viewport.top,
            width: viewport.width,
            height: viewport.height,
            scale: 1.25,
          }),
        });
      }, zoomedVisualViewport);
    }
    await deleteRecipe.click();
    const confirmation = page.getByRole('dialog', { name: 'Move recipe to Trash?' });
    await expect(confirmation).toContainText('30 days');
    await expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeFocused();
    const trashButton = confirmation.getByRole('button', { name: 'Trash', exact: true });
    await expect(trashButton.locator('svg[aria-hidden="true"]')).toBeVisible();
    const [descriptionBounds, actionsBounds] = await Promise.all([
      confirmation.locator('#recipe-trash-description').boundingBox(),
      confirmation.locator('.recipe-confirmation-actions').boundingBox(),
    ]);
    if (!descriptionBounds || !actionsBounds) {
      throw new Error('Expected the Trash confirmation copy and actions to have bounds.');
    }
    expect(actionsBounds.y - descriptionBounds.y - descriptionBounds.height).toBe(8);
    if (testInfo.project.name === 'Fold 6') {
      const [dialogBounds, cancelBounds, trashBounds] = await Promise.all([
        confirmation.boundingBox(),
        confirmation.getByRole('button', { name: 'Cancel' }).boundingBox(),
        trashButton.boundingBox(),
      ]);
      if (!dialogBounds || !cancelBounds || !trashBounds) {
        throw new Error('Expected the mobile Trash confirmation dialog to have bounds.');
      }
      expect(dialogBounds.x).toBeGreaterThanOrEqual(zoomedVisualViewport.left);
      expect(dialogBounds.x + dialogBounds.width).toBeLessThanOrEqual(
        zoomedVisualViewport.left + zoomedVisualViewport.width,
      );
      expect(
        Math.abs(
          dialogBounds.x +
            dialogBounds.width / 2 -
            (zoomedVisualViewport.left + zoomedVisualViewport.width / 2),
        ),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(
          dialogBounds.y +
            dialogBounds.height / 2 -
            (zoomedVisualViewport.top + zoomedVisualViewport.height / 2),
        ),
      ).toBeLessThanOrEqual(1);
      expect(dialogBounds.y).toBeGreaterThanOrEqual(zoomedVisualViewport.top);
      expect(dialogBounds.y + dialogBounds.height).toBeLessThanOrEqual(
        zoomedVisualViewport.top + zoomedVisualViewport.height,
      );
      expect(cancelBounds.x).toBeGreaterThanOrEqual(dialogBounds.x + 12);
      expect(trashBounds.x + trashBounds.width).toBeLessThanOrEqual(
        dialogBounds.x + dialogBounds.width - 12,
      );
    }
    const dialogA11y = await new AxeBuilder({ page }).analyze();
    expect(dialogA11y.violations).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(confirmation).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Edit Recipe' })).toBeVisible();
    if (testInfo.project.name === 'Fold 6') {
      await page.evaluate(() => {
        const original = Object.getOwnPropertyDescriptor(
          window,
          '__recipeTestOriginalVisualViewport',
        );
        if (!original) throw new Error('Expected the original visual viewport to be saved.');
        Object.defineProperty(window, 'visualViewport', {
          configurable: true,
          value: original.value,
        });
        Reflect.deleteProperty(window, '__recipeTestOriginalVisualViewport');
      });
      await page.setViewportSize({ width: 307, height: 629 });
    }

    await deleteRecipe.click();
    await expect(confirmation).toBeVisible();
    await confirmation.getByRole('button', { name: 'Cancel' }).click();
    await expect(confirmation).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Edit Recipe' })).toBeVisible();

    await page.getByRole('link', { name: 'Back to view' }).click();
    await expect(page.getByRole('heading', { name: 'A recipe to restore' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
    await page.getByRole('link', { name: 'Edit' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Move recipe to Trash?' })
      .getByRole('button', { name: 'Trash', exact: true })
      .click();
    await expect(page).toHaveURL(/\/publications\/[0-9a-f-]+\?status=trashed$/);
    await expect(page.locator('.recipe-status-message')).toContainText('Recipe moved to Trash');
    await page.goto(`/recipes/${recipeId}/edit`);
    await expect(page.getByRole('heading', { name: 'Recipe not found' })).toBeVisible();
    await expect(page.locator('head meta[name="robots"]').first()).toHaveAttribute(
      'content',
      'noindex',
    );
    await page.goto(`/recipes/${recipeId}`);
    await expect(page.getByRole('heading', { name: 'Recipe not found' })).toBeVisible();
    await expect(page.locator('head meta[name="robots"]').first()).toHaveAttribute(
      'content',
      'noindex',
    );
    await page.getByRole('link', { name: 'Back to Recipes' }).click();
    await page.getByRole('link', { name: 'Trash', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Trash' })).toBeVisible();
    const trashedRow = page.getByRole('row', { name: /A recipe to restore/ });
    await expect(trashedRow).toBeVisible();
    await expect(trashedRow.locator('td').nth(1)).not.toBeEmpty();
    await expect(trashedRow.locator('td').nth(2)).not.toBeEmpty();
    const populatedTrashA11y = await new AxeBuilder({ page }).analyze();
    expect(populatedTrashA11y.violations).toEqual([]);

    const restoreButton = trashedRow.getByRole('button', { name: 'Restore A recipe to restore' });
    if (testInfo.project.name !== 'Fold 6') {
      await expect(restoreButton).toHaveCSS('opacity', '0');
      await trashedRow.hover();
      await expect(restoreButton).toHaveCSS('opacity', '1');
      await restoreButton.focus();
    }
    for (const width of [352, 390]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await expect(restoreButton).toHaveCSS('opacity', '1');
    }
    if (testInfo.project.name === 'Fold 6') {
      await expect(restoreButton).toHaveCSS('min-height', '48px');
      const restoreBounds = await restoreButton.boundingBox();
      expect(restoreBounds?.height).toBeCloseTo(48, 1);
    }
    await page.getByRole('button', { name: 'Restore A recipe to restore' }).click();

    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { name: 'A recipe to restore' })).toBeVisible();
    await expect(page.getByText('Keep these notes after restoration.')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Keep these notes after restoration.')).toBeVisible();
    await page.getByRole('link', { name: 'Edit' }).click();
    await expect(page.getByRole('heading', { name: 'Edit Recipe' })).toBeVisible();
    const editDeleteButton = page.getByRole('button', { name: 'Delete', exact: true });
    await expect(editDeleteButton).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(editDeleteButton).toHaveCSS('color', 'rgb(180, 62, 50)');
    await expect(editDeleteButton).toHaveCSS('border-radius', '3px');
    await expect(backToView).toBeVisible();
    await expect(page.getByLabel('Notes (Markdown)')).toHaveValue(
      'Keep these notes after restoration.',
    );
    await page.getByRole('link', { name: 'Back to view' }).click();
    await expect(page.getByRole('heading', { name: 'A recipe to restore' })).toBeVisible();
    await page.getByRole('link', { name: 'Recipe Tin', exact: true }).click();
    await expect(
      page.getByRole('link', { name: 'A recipe to restore', exact: true }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Trash', exact: true }).click();
    await expect(
      page.getByText('Trash is empty. Deleted recipes and publications appear here.'),
    ).toBeVisible();
    const emptyTrashA11y = await new AxeBuilder({ page }).analyze();
    expect(emptyTrashA11y.violations).toEqual([]);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('instruction mention popups follow reader scale and unit overrides @e2e @a11y', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const ingredientRowId = randomUUID();
  const sugarRowId = randomUUID();
  const ironRowId = randomUUID();
  const syrupRowId = randomUUID();
  const butterRowId = randomUUID();
  const stepId = randomUUID();

  try {
    await signIn(page, user.email, user.password);
    const phraseResponse = await request.get(
      `${config.apiUrl}/rest/v1/recipe_picklist_values?select=id,value&account_id=eq.${user.id}&category=eq.unmeasured_phrase`,
      {
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
        },
      },
    );
    expect(phraseResponse.ok(), await phraseResponse.text()).toBeTruthy();
    const phrases = (await phraseResponse.json()) as { id: string; value: string }[];
    const garnishPhraseId = phrases.find((phrase) => phrase.value === 'For garnish')?.id;
    expect(garnishPhraseId).toBeTruthy();
    const saved = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe`, {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${user.accessToken}`,
      },
      data: {
        p_recipe_id: null,
        p_expected_version: null,
        p_name: 'Ingredient amount popup',
        p_food_type_id: null,
        p_state: 'want_to_try',
        p_verdict_id: null,
        p_enthusiasm_id: null,
        p_occasion_details: null,
        p_reason: null,
        p_serves: 4,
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
            recipe_ingredient_id: ingredientRowId,
            ingredient_id: null,
            ingredient_name: 'Flour',
            is_main: true,
            detail: '',
            preparation: '',
            measurements: [
              {
                measurement_type: 'volume',
                amount_min: 1.5,
                amount_max: null,
                unit_code: 'cup',
                picklist_value_id: null,
              },
            ],
          },
          {
            recipe_ingredient_id: sugarRowId,
            ingredient_id: null,
            ingredient_name: 'Sugar',
            is_main: false,
            detail: '',
            preparation: '',
            measurements: [
              {
                measurement_type: 'volume',
                amount_min: 0.625,
                amount_max: null,
                unit_code: 'cup',
                picklist_value_id: null,
              },
            ],
          },
          {
            recipe_ingredient_id: ironRowId,
            ingredient_id: null,
            ingredient_name: 'Iron',
            is_main: false,
            detail: '',
            preparation: '',
            measurements: [
              {
                measurement_type: 'unmeasured',
                amount_min: null,
                amount_max: null,
                unit_code: null,
                picklist_value_id: garnishPhraseId,
              },
            ],
          },
          {
            recipe_ingredient_id: syrupRowId,
            ingredient_id: null,
            ingredient_name: 'Syrup',
            is_main: false,
            detail: '',
            preparation: '',
            measurements: [
              {
                measurement_type: 'volume',
                amount_min: 1 / 8,
                amount_max: null,
                unit_code: 'gal',
                picklist_value_id: null,
              },
            ],
          },
          {
            recipe_ingredient_id: butterRowId,
            ingredient_id: null,
            ingredient_name: 'Butter',
            is_main: false,
            detail: '',
            preparation: '',
            measurements: [
              {
                measurement_type: 'volume',
                amount_min: 1 / 16,
                amount_max: null,
                unit_code: 'cup',
                picklist_value_id: null,
              },
            ],
          },
        ],
        p_instruction_steps: [
          {
            id: stepId,
            position: 0,
            content_markdown: `Mix [[ingredient:${ingredientRowId}|flour]], [[ingredient:${sugarRowId}|sugar]], and [[ingredient:${ironRowId}|iron]].`,
            plain_text: 'Mix flour, sugar, and iron.',
          },
        ],
      },
    });
    expect(saved.ok(), await saved.text()).toBeTruthy();

    const recipeId = (await saved.json())[0].id as string;
    await page.goto(`/recipes/${recipeId}`);
    const rowHalfGlyph = page.locator(
      '.recipe-ingredient-table .recipe-fraction-glyph[data-fraction="½"]:visible, .recipe-ingredient-list .recipe-fraction-glyph[data-fraction="½"]:visible',
    );
    await expect(rowHalfGlyph).toBeVisible();
    const readRowHalfOffset = () =>
      rowHalfGlyph.evaluate((element) => {
        const transform = getComputedStyle(element).transform;
        return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42;
      });
    await expect.poll(readRowHalfOffset).toBeGreaterThan(0);
    const rowFiveEighthGlyph = page.locator(
      '.recipe-ingredient-table .recipe-fraction-glyph[data-fraction="⅝"]:visible, .recipe-ingredient-list .recipe-fraction-glyph[data-fraction="⅝"]:visible',
    );
    await expect(rowFiveEighthGlyph).toBeVisible();
    const readRowFiveEighthOffset = () =>
      rowFiveEighthGlyph.evaluate(
        (element) => new DOMMatrixReadOnly(getComputedStyle(element).transform).m42,
      );
    await expect.poll(readRowFiveEighthOffset).toBeLessThan(0);
    const rowFiveEighthOffset = await readRowFiveEighthOffset();
    expect(rowFiveEighthOffset).toBeGreaterThan(-1);
    expect(rowFiveEighthOffset).toBeLessThan(0);
    const flourMention = page.getByRole('button', { name: 'flour', exact: true });
    const sugarMention = page.getByRole('button', { name: 'sugar', exact: true });
    const ironMention = page.getByRole('button', { name: 'iron', exact: true });
    const amountPopup = page.getByRole('tooltip');
    await flourMention.hover();
    await expect(amountPopup).toHaveText('1 ½ cups');
    await expect(amountPopup).toBeInViewport();
    await expect(amountPopup).toHaveAttribute('data-placement', 'above');
    const popupBounds = await amountPopup.boundingBox();
    const mentionBounds = await flourMention.boundingBox();
    expect(popupBounds && mentionBounds).not.toBeNull();
    if (popupBounds && mentionBounds) {
      expect(popupBounds.y + popupBounds.height).toBeLessThanOrEqual(mentionBounds.y);
    }
    const fractionSizing = await page
      .locator('.recipe-fraction-glyph')
      .first()
      .evaluate((element) => {
        const parent = element.parentElement;
        if (!parent) throw new Error('Expected the fraction glyph parent.');
        return {
          fraction: Number.parseFloat(getComputedStyle(element).fontSize),
          surrounding: Number.parseFloat(getComputedStyle(parent).fontSize),
          verticalAlign: getComputedStyle(element).verticalAlign,
        };
      });
    expect(fractionSizing.fraction).toBeGreaterThan(fractionSizing.surrounding);
    expect(fractionSizing.verticalAlign).toBe('middle');
    const popupFraction = amountPopup.locator('.recipe-fraction-glyph');
    await expect(popupFraction).toHaveAttribute('data-fraction', '½');
    const popupFractionMetrics = await popupFraction.evaluate((element) => {
      const adjacentText = element.nextSibling;
      if (!adjacentText || adjacentText.nodeType !== Node.TEXT_NODE) {
        throw new Error('Expected amount text immediately after the fraction glyph.');
      }
      const textRange = document.createRange();
      textRange.selectNodeContents(adjacentText);
      const textBounds = textRange.getBoundingClientRect();
      const glyphBounds = element.getBoundingClientRect();
      return {
        fractionFontSize: Number.parseFloat(getComputedStyle(element).fontSize),
        surroundingFontSize: Number.parseFloat(
          getComputedStyle(element.parentElement ?? element).fontSize,
        ),
        verticalAlign: getComputedStyle(element).verticalAlign,
        centerOffset:
          glyphBounds.top + glyphBounds.height / 2 - (textBounds.top + textBounds.height / 2),
        transformY: new DOMMatrixReadOnly(getComputedStyle(element).transform).m42,
      };
    });
    expect(popupFractionMetrics.fractionFontSize).toBeGreaterThan(
      popupFractionMetrics.surroundingFontSize,
    );
    expect(popupFractionMetrics.verticalAlign).toBe('middle');
    expect(Math.abs(popupFractionMetrics.centerOffset)).toBeLessThanOrEqual(0.5);
    expect(popupFractionMetrics.transformY).toBeCloseTo(-0.75, 1);
    await sugarMention.hover();
    await expect(amountPopup).toHaveText('⅝ cup');
    const popupFiveEighthOffset = await amountPopup
      .locator('.recipe-fraction-glyph[data-fraction="⅝"]')
      .evaluate((element) => {
        return new DOMMatrixReadOnly(getComputedStyle(element).transform).m42;
      });
    expect(popupFiveEighthOffset).toBeLessThan(-1.5);
    await ironMention.hover();
    await expect(amountPopup).toHaveText('for garnish');
    await expect(amountPopup).toHaveCSS('border-radius', '0px');
    await expect(amountPopup.getByRole('button')).toHaveCount(0);
    await expect(amountPopup.getByRole('tooltip')).toHaveCount(0);
    const popupA11y = await new AxeBuilder({ page }).analyze();
    expect(popupA11y.violations).toEqual([]);

    await page.mouse.move(0, 0);
    await expect(amountPopup).toBeHidden();
    await flourMention.focus();
    await page.keyboard.press('Escape');
    await expect(amountPopup).toBeHidden();
    await expect(flourMention).toBeFocused();
    await flourMention.click();
    await expect(amountPopup).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(amountPopup).toBeVisible();
    await page.getByRole('heading', { name: 'Ingredients' }).click();
    await expect(amountPopup).toBeHidden();

    if (testInfo.project.name === 'Fold 6') {
      await flourMention.tap();
      await expect(amountPopup).toBeVisible();
      await expect(amountPopup).toBeInViewport();
      await flourMention.tap();
      await expect(amountPopup).toBeHidden();
    }

    await page.getByRole('button', { name: 'Scale recipe' }).click();
    const scalePane = page.getByRole('dialog', { name: 'Scale recipe' });
    await scalePane.getByLabel('To').fill('1');
    await scalePane.getByRole('button', { name: 'Submit' }).click();
    const quarterScaleIngredients = page.locator(
      '.recipe-ingredient-table tr, .recipe-ingredient-list li',
    );
    await expect(quarterScaleIngredients.filter({ hasText: 'Syrup' })).toContainText('½ cup');
    await expect(quarterScaleIngredients.filter({ hasText: 'Butter' })).toContainText('¾ tsp');
    await expect(quarterScaleIngredients.filter({ hasText: 'Butter' })).toBeVisible();

    await page.getByRole('button', { name: 'Scale recipe' }).click();
    await scalePane.getByRole('button', { name: 'Reset' }).click();
    await expect(page.getByText('Serves 4', { exact: true })).toBeVisible();
    await scalePane.getByLabel('To').fill('8');
    await scalePane.getByRole('button', { name: 'Submit' }).click();
    await flourMention.hover();
    await expect(amountPopup).toHaveText('3 cups');
    await page.mouse.move(0, 0);
    await page.getByRole('combobox', { name: 'Change Flour volume unit' }).click();
    await page.getByRole('option', { name: 'TBSP' }).click();
    await flourMention.hover();
    await expect(amountPopup).toHaveText('48 TBSP');
    const ingredientContent = page.locator('.recipe-ingredient-list, .recipe-ingredient-table');
    await expect(ingredientContent).toContainText('48 TBSP');
    await expect(ingredientContent).toContainText('flour');

    await page.emulateMedia({ media: 'print' });
    await expect(amountPopup).toBeHidden();
    await expect(page.locator('.recipe-instruction-mention')).toHaveText([
      'flour',
      'sugar',
      'iron',
    ]);
    await expect(ingredientContent).toContainText('48 TBSP');
    await expect(ingredientContent).toContainText('flour');
    await page.emulateMedia({ media: 'screen' });
    await page.getByRole('link', { name: 'Edit' }).click();
    if (testInfo.project.name === 'Fold 6') {
      await page.getByRole('button', { name: 'Edit 1 ½ cups flour' }).click();
    }
    const quantityInput = page.getByRole('textbox', { name: 'Volume amount, row 1' });
    await expect(quantityInput).toHaveValue('1 1/2');
    await quantityInput.fill('1 1/2');
    await quantityInput.press('Tab');
    await expect(quantityInput).toHaveValue('1 1/2');

    const storedMeasurement = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredient_measurements?select=amount_min,amount_max,unit_code&recipe_ingredient_id=eq.${ingredientRowId}`,
      { headers: { apikey: config.anonKey, Authorization: `Bearer ${user.accessToken}` } },
    );
    expect(await storedMeasurement.json()).toEqual([
      { amount_min: 1.5, amount_max: null, unit_code: 'cup' },
    ]);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('recipe detail print matches the active presentation @e2e', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const serviceHeaders = {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
  };
  const privateDetailsPreferenceUrl = `${config.apiUrl}/rest/v1/accounts?select=include_private_details_in_private_print&id=eq.${user.id}`;
  const ingredientRowId = randomUUID();
  const saltRowId = randomUUID();
  const stepId = randomUUID();
  const ingredientSetId = randomUUID();

  try {
    const [
      prepTimeTypeId,
      cookTimeTypeId,
      equipmentId,
      specificOccasionId,
      foodTypeId,
      mealTypeId,
      cuisineId,
    ] = await Promise.all([
      getPicklistId(request, config, user, 'time_type', 'Prep'),
      getPicklistId(request, config, user, 'time_type', 'Cook'),
      getPicklistId(request, config, user, 'equipment', 'Medium skillet'),
      getPicklistId(request, config, user, 'enthusiasm', 'Specific occasion'),
      getTagId(request, config, user, 'food_type', 'Soup'),
      getTagId(request, config, user, 'meal_type', 'Dinner'),
      getTagId(request, config, user, 'cuisine', 'Italian'),
    ]);
    const saved = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe_with_time_entries`, {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${user.accessToken}`,
      },
      data: {
        p_recipe_id: null,
        p_expected_version: null,
        p_name: 'A recipe to print',
        p_food_type_id: null,
        p_state: 'want_to_try',
        p_verdict_id: null,
        p_enthusiasm_id: specificOccasionId,
        p_occasion_details: 'Sunday brunch',
        p_reason: null,
        p_serves: 4,
        p_notes_markdown: 'Serve warm.',
        p_meal_type_ids: [],
        p_cuisine_ids: [],
        p_equipment_ids: [equipmentId],
        p_ingredient_rows: [
          {
            recipe_ingredient_id: ingredientRowId,
            ingredient_set_id: ingredientSetId,
            ingredient_id: null,
            ingredient_name: 'Flour',
            is_main: true,
            detail: 'All-purpose',
            preparation: 'Sifted',
            measurements: [
              {
                measurement_type: 'volume',
                amount_min: 1.5,
                amount_max: null,
                unit_code: 'cup',
                picklist_value_id: null,
              },
              {
                measurement_type: 'weight',
                amount_min: 120,
                amount_max: null,
                unit_code: 'g',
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
                amount_min: 1 / 8,
                amount_max: null,
                unit_code: 'tsp',
                picklist_value_id: null,
              },
            ],
          },
        ],
        p_instruction_steps: [
          {
            id: stepId,
            position: 0,
            content_markdown: `Mix [[ingredient:${ingredientRowId}|flour]].`,
            plain_text: 'Mix flour.',
          },
        ],
        p_publication_id: null,
        p_publication_page: null,
        p_recipe_url: null,
        p_recipe_relationships: { site_listing: null, pairings: [], references: [] },
        p_tag_ids: [foodTypeId, mealTypeId, cuisineId],
        p_ingredient_sets: [{ id: ingredientSetId, label: 'Main', position: 0 }],
        p_score: null,
        p_makes_quantity: null,
        p_makes_thing: null,
        p_nutrition_overrides: {},
        p_time_entries: [
          { time_type_id: prepTimeTypeId, minutes: 15, position: 0 },
          { time_type_id: cookTimeTypeId, minutes: 30, position: 1 },
        ],
      },
    });
    expect(saved.ok(), await saved.text()).toBeTruthy();
    const [savedRecipe] = (await saved.json()) as { id: string }[];
    if (!savedRecipe) {
      throw new Error('Expected the saved print fixture to have an id.');
    }
    const recipePath = `/recipes/${savedRecipe.id}`;

    await signIn(page, user.email, user.password);
    await page.goto('/settings');
    await expect(page.getByRole('region', { name: 'Personal preferences' })).toBeVisible();
    const volumePicker = page.getByRole('combobox', { name: 'Volume' });
    const weightPicker = page.getByRole('combobox', { name: 'Weight' });
    await expect(volumePicker).toContainText('US customary');
    await expect(weightPicker).toContainText('US customary');
    const repeatIngredientsPreference = page.getByRole('checkbox', {
      name: 'Repeat ingredients on each page in print and downloads',
    });
    const privateDetailsPreference = page.getByRole('checkbox', {
      name: 'Include private-only details in print and downloads',
    });
    await expect(repeatIngredientsPreference).toBeChecked();
    await expect(privateDetailsPreference).not.toBeChecked();
    await privateDetailsPreference.check();
    await expect(page.getByRole('status')).toHaveText('Saved.');
    await expect
      .poll(async () => {
        const response = await request.get(privateDetailsPreferenceUrl, {
          headers: serviceHeaders,
        });
        return (await response.json())[0]?.include_private_details_in_private_print;
      })
      .toBe(true);
    await page.reload();
    await expect(privateDetailsPreference).toBeChecked();
    await privateDetailsPreference.uncheck();
    await expect(page.getByRole('status')).toHaveText('Saved.');
    await expect
      .poll(async () => {
        const response = await request.get(privateDetailsPreferenceUrl, {
          headers: serviceHeaders,
        });
        return (await response.json())[0]?.include_private_details_in_private_print;
      })
      .toBe(false);
    await repeatIngredientsPreference.uncheck();
    await expect(page.getByRole('status')).toHaveText('Saved.');

    await weightPicker.click();
    const weightOptions = page.getByRole('listbox').getByRole('option');
    await expect(weightOptions).toHaveCount(3);
    await expect(weightOptions.nth(2)).toHaveAccessibleName('Recipe');
    await weightOptions.nth(2).click();
    await expect(page.getByRole('status')).toHaveText('Saved.');
    await expect(weightPicker).toContainText('Recipe');
    await page.reload();
    await expect(volumePicker).toContainText('US customary');
    await expect(weightPicker).toContainText('Recipe');
    await page.goto(recipePath);
    await expect(page.getByRole('heading', { name: 'A recipe to print' })).toBeVisible();
    const isMobileLayout = (page.viewportSize()?.width ?? 1280) <= 760;
    if (isMobileLayout) {
      const recipeModeRow = page.getByRole('row', { name: /flour all-purpose/ });
      await expect(recipeModeRow).toContainText('1 ½');
      await expect(recipeModeRow).toContainText('120');
      await expect(
        recipeModeRow.getByRole('combobox', { name: 'Change Flour volume unit' }),
      ).toHaveText('cups');
      await expect(
        recipeModeRow.getByRole('combobox', { name: 'Change Flour weight unit' }),
      ).toHaveText('g');
    } else {
      const recipeModeIngredient = page
        .locator('.recipe-ingredient-list li')
        .first()
        .locator('.recipe-ingredient-name');
      await expect(recipeModeIngredient).toHaveText('1 ½ cups / 120 g all-purpose flour, sifted');
    }
    await page.emulateMedia({ media: 'print' });
    const recipeModePrintRow = isMobileLayout
      ? page.locator('.recipe-ingredient-table tbody tr').first()
      : page.locator('.recipe-ingredient-list li').first();
    await expect(recipeModePrintRow).toContainText('1 ½ cups');
    await expect(recipeModePrintRow).toContainText('120 g');
    await page.emulateMedia({ media: 'screen' });

    await page.goto('/settings');
    await expect(page.getByRole('region', { name: 'Personal preferences' })).toBeVisible();
    await weightPicker.click();
    await page.getByRole('listbox').getByRole('option', { name: 'US customary' }).click();
    await expect(page.getByRole('status')).toHaveText('Saved.');

    await volumePicker.click();
    const volumeOptions = page.getByRole('listbox').getByRole('option');
    await expect(volumeOptions).toHaveCount(3);
    await expect(volumeOptions.nth(0)).toHaveAccessibleName('US customary');
    await expect(volumeOptions.nth(1)).toHaveAccessibleName('Metric');
    await page.getByRole('listbox').getByRole('option', { name: 'Metric', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Saved.');
    await expect(volumePicker).toContainText('Metric');
    await page.addInitScript(() => {
      window.print = () => {
        const metadata = document.querySelector<HTMLElement>('.recipe-output-metadata');
        const equipmentLabel = Array.from(metadata?.querySelectorAll('dt') ?? []).find(
          (label) => label.textContent?.trim() === 'Equipment',
        );
        const equipmentValue =
          equipmentLabel?.parentElement?.querySelector('dd')?.textContent?.trim() ?? '';
        window.top?.document.documentElement.setAttribute('data-print-equipment', equipmentValue);
        window.top?.document.documentElement.setAttribute(
          'data-print-metadata',
          metadata?.textContent?.trim() ?? '',
        );
        window.top?.document.documentElement.setAttribute('data-print-requested', 'true');
      };
    });
    await page.goto(recipePath);
    await expect(page.getByRole('heading', { name: 'A recipe to print' })).toBeVisible();
    await expect(page.locator('.recipe-print-metadata')).toContainText('medium skillet');
    await expect(page.locator('.recipe-print-metadata')).not.toContainText('Medium skillet');
    const presentationButton = page.getByRole('button', { name: /^Ingredient view:/ });
    const initialPresentation =
      (page.viewportSize()?.width ?? 1280) <= 760 ? 'Ingredient-first' : 'Standard';
    await expect(presentationButton).toHaveAttribute(
      'title',
      `Ingredient view: ${initialPresentation}; next ${initialPresentation === 'Standard' ? 'Ingredient-first' : 'Standard'}`,
    );
    if (initialPresentation === 'Ingredient-first') {
      await presentationButton.click();
    }
    await expect(presentationButton).toHaveAttribute(
      'title',
      'Ingredient view: Standard; next Ingredient-first',
    );
    await expect(page.locator('.recipe-reader-subtitle')).toHaveText('standard, order entered');
    const outputButton = page.getByRole('button', { name: 'Print & Download' });
    const settingsButton = page.getByRole('button', { name: 'Page settings' });
    await expect(outputButton).toBeVisible();
    await settingsButton.click();
    const settingsPanel = page.getByRole('dialog', { name: 'Page settings' });
    await expect(settingsPanel).toBeVisible();
    const settingsPanelBox = await settingsPanel.boundingBox();
    const viewport = page.viewportSize();
    if (!settingsPanelBox || !viewport) {
      throw new Error('Expected the page settings menu and viewport to have layout bounds.');
    }
    expect(settingsPanelBox.x).toBeGreaterThanOrEqual(0);
    expect(settingsPanelBox.x + settingsPanelBox.width).toBeLessThanOrEqual(viewport.width);
    const pageRepeatIngredients = page.getByRole('checkbox', {
      name: 'Repeat ingredients on each page',
    });
    await expect(pageRepeatIngredients).not.toBeChecked();
    await pageRepeatIngredients.check();
    await page.reload();
    await settingsButton.click();
    await expect(
      page.getByRole('checkbox', { name: 'Repeat ingredients on each page' }),
    ).not.toBeChecked();
    const pagePrivateDetails = page.getByRole('checkbox', {
      name: 'Include private-only details',
    });
    await expect(pagePrivateDetails).not.toBeChecked();
    await page.keyboard.press('Escape');

    const defaultHtmlDownloadPromise = page.waitForEvent('download');
    await outputButton.click();
    const outputMenu = page.getByRole('menu', { name: 'Print and download actions' });
    await expect(outputMenu).toBeVisible();
    const outputMenuBox = await outputMenu.boundingBox();
    if (!outputMenuBox) {
      throw new Error('Expected the print and download menu to have layout bounds.');
    }
    expect(outputMenuBox.x).toBeGreaterThanOrEqual(0);
    expect(outputMenuBox.x + outputMenuBox.width).toBeLessThanOrEqual(viewport.width);
    await page.getByRole('menuitem', { name: 'Download HTML' }).click();
    const defaultHtmlDownload = await defaultHtmlDownloadPromise;
    const defaultHtmlPath = await defaultHtmlDownload.path();
    if (!defaultHtmlPath)
      throw new Error('Expected the default HTML download to have a file path.');
    const defaultHtml = await readFile(defaultHtmlPath, 'utf8');
    const readOutputMetadata = async (html: string) => {
      const outputPage = await page.context().newPage();
      try {
        await outputPage.setContent(html);
        const metadata = await outputPage.locator('.recipe-output-metadata').textContent();
        if (metadata === null) throw new Error('Expected the output metadata.');
        return metadata;
      } finally {
        await outputPage.close();
      }
    };
    const defaultHtmlMetadata = await readOutputMetadata(defaultHtml);
    expect(defaultHtml.replace(/<!--[\s\S]*?-->/g, '')).toContain('Serves 4');
    expect(defaultHtml).toContain('medium skillet');
    expect(defaultHtml).not.toContain('Medium skillet');
    expect(defaultHtml).not.toContain('Want to try');
    expect(defaultHtml).not.toContain('Serve warm.');
    expect(defaultHtmlMetadata).not.toContain('Sunday brunch');
    expect(defaultHtmlMetadata).not.toContain('Food Type');
    expect(defaultHtmlMetadata).not.toContain('Meal Type');
    expect(defaultHtmlMetadata).not.toContain('Cuisine');

    await settingsButton.click();
    await pagePrivateDetails.check();
    await page.keyboard.press('Escape');
    const privateHtmlDownloadPromise = page.waitForEvent('download');
    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Download HTML' }).click();
    const privateHtmlDownload = await privateHtmlDownloadPromise;
    const privateHtmlPath = await privateHtmlDownload.path();
    if (!privateHtmlPath)
      throw new Error('Expected the private HTML download to have a file path.');
    const privateHtml = await readFile(privateHtmlPath, 'utf8');
    const privateHtmlMetadata = await readOutputMetadata(privateHtml);
    expect(privateHtml).toContain('Want to try');
    expect(privateHtml).toContain('Serve warm.');
    expect(privateHtml).toContain('medium skillet');
    expect(privateHtml).not.toContain('Medium skillet');
    expect(privateHtml).toContain('Enthusiasm');
    expect(privateHtml).toContain('Specific occasion');
    expect(privateHtml).toContain('Sunday brunch');
    expect(privateHtmlMetadata).not.toContain('Food Type');
    expect(privateHtmlMetadata).not.toContain('Meal Type');
    expect(privateHtmlMetadata).not.toContain('Cuisine');

    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Print', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-print-requested', 'true');
    const privatePrintMetadata = await page.locator('html').getAttribute('data-print-metadata');
    expect(privatePrintMetadata).toContain('Want to try');
    expect(privatePrintMetadata).toContain('Specific occasion');
    expect(privatePrintMetadata).toContain('Sunday brunch');
    expect(privatePrintMetadata).not.toContain('Food Type');
    expect(privatePrintMetadata).not.toContain('Meal Type');
    expect(privatePrintMetadata).not.toContain('Cuisine');

    await page.reload();
    await settingsButton.click();
    await expect(
      page.getByRole('checkbox', { name: 'Include private-only details' }),
    ).not.toBeChecked();
    await page.keyboard.press('Escape');
    if (initialPresentation === 'Ingredient-first') {
      await presentationButton.click();
      await expect(presentationButton).toHaveAttribute(
        'title',
        'Ingredient view: Standard; next Ingredient-first',
      );
    }
    const printIngredient = page.locator('.recipe-ingredient-list li').first();
    const flourMention = page.getByRole('button', { name: 'flour', exact: true });
    const amountPopup = page.getByRole('tooltip');
    const ingredientText = '354.88 ml / 4.23 oz all-purpose flour, sifted';
    const scaledIngredientText = '709.76 ml / 8.47 oz all-purpose flour, sifted';
    await expect(printIngredient.locator('.recipe-ingredient-name')).toHaveText(ingredientText);
    const saltUnitPicker = page.getByRole('combobox', { name: 'Change Salt volume unit' });
    await expect(saltUnitPicker.locator('.recipe-reader-unit-label')).toHaveCSS(
      'text-decoration-line',
      'underline',
    );
    await saltUnitPicker.click();
    await page.getByRole('option', { name: 'tsp', exact: true }).click();
    const saltIngredient = page.locator('.recipe-ingredient-list li').nth(1);
    await expect(saltIngredient.locator('.recipe-ingredient-name')).toHaveText('⅛ tsp salt');
    await saltUnitPicker.click();
    await page.getByRole('option', { name: 'TBSP', exact: true }).click();
    await saltUnitPicker.click();
    await page.getByRole('option', { name: 'tsp', exact: true }).click();
    await expect(saltIngredient.locator('.recipe-ingredient-name')).toHaveText('⅛ tsp salt');
    await expect(page.getByText('Serves 4', { exact: true })).toBeVisible();
    const scaleButton = page.getByRole('button', { name: 'Scale recipe' });
    await expect(scaleButton).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(scaleButton).toHaveCSS('border-top-width', '1px');
    await expect(scaleButton).toHaveCSS('border-radius', '6px');
    await expect(scaleButton).toHaveCSS('width', '36px');
    await expect(scaleButton).toHaveCSS('height', '36px');
    const readerSortButton = page.getByRole('button', { name: /^Sort ingredients:/ });
    const screenLockButton = page.getByRole('switch', { name: 'Cook mode' });
    expect(
      await scaleButton.evaluate((button) => button.closest('.recipe-reader-controls')),
    ).not.toBe(null);
    await expect(page.locator('.recipe-serves-value .recipe-scale-button')).toHaveCount(0);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(screenLockButton).toBeVisible();
      const sortDirection = page.locator('.recipe-sort-direction');
      const sortDirectionBounds = await sortDirection.boundingBox();
      const isSortDirectionHidden = (await sortDirection.getAttribute('aria-hidden')) === 'true';
      if (width > 760) {
        expect(sortDirectionBounds).not.toBeNull();
        if (isSortDirectionHidden) {
          await expect(sortDirection).toHaveCSS('visibility', 'hidden');
        }
      } else if (isSortDirectionHidden) {
        expect(sortDirectionBounds).toBeNull();
      }
      const toolbarBounds = await Promise.all(
        [readerSortButton, presentationButton, scaleButton, screenLockButton].map((button) =>
          button.boundingBox(),
        ),
      );
      const controlsBounds = await page.locator('.recipe-reader-controls').boundingBox();
      expect(toolbarBounds.every(Boolean)).toBe(true);
      expect(controlsBounds).not.toBeNull();
      const [sortBounds, presentationBounds, scaleBounds, screenLockBounds] = toolbarBounds;
      if (sortBounds && presentationBounds && scaleBounds && screenLockBounds && controlsBounds) {
        expect(sortBounds.x + sortBounds.width).toBeLessThanOrEqual(presentationBounds.x);
        expect(presentationBounds.x + presentationBounds.width).toBeLessThanOrEqual(scaleBounds.x);
        expect(scaleBounds.x + scaleBounds.width).toBeLessThanOrEqual(screenLockBounds.x);
        for (const bounds of toolbarBounds) {
          if (bounds) expect(Math.abs(bounds.y - sortBounds.y)).toBeLessThanOrEqual(1);
        }
        expect(
          Math.abs(
            screenLockBounds.x + screenLockBounds.width - (controlsBounds.x + controlsBounds.width),
          ),
        ).toBeLessThanOrEqual(1);
      }
      if (width > 760) {
        const [navigationBounds, settingsBounds, contentBounds, summaryBounds, readerBounds] =
          await Promise.all([
            page.locator('.private-nav').boundingBox(),
            page.getByRole('link', { name: 'Settings' }).boundingBox(),
            page.locator('.private-content-wide main.recipes-main').boundingBox(),
            page.locator('.recipe-summary-layout').boundingBox(),
            page.locator('.recipe-reading-layout').boundingBox(),
          ]);
        if (
          !navigationBounds ||
          !settingsBounds ||
          !contentBounds ||
          !summaryBounds ||
          !readerBounds
        ) {
          throw new Error('Expected private navigation and recipe reading layout bounds.');
        }
        expect(navigationBounds.width).toBeLessThan(220);
        expect(settingsBounds.x + settingsBounds.width).toBeLessThanOrEqual(
          navigationBounds.x + navigationBounds.width,
        );
        for (const bounds of [summaryBounds, readerBounds]) {
          expect(bounds.x).toBeCloseTo(contentBounds.x, 1);
          expect(bounds.width).toBeCloseTo(contentBounds.width, 0);
        }
      }
      const servesTextBounds = await page
        .locator('.recipe-serves-value > span:first-child')
        .boundingBox();
      const scaleIconBounds = await page
        .locator('.recipe-reader-controls .recipe-scale-button svg')
        .boundingBox();
      const scaleButtonBounds = await scaleButton.boundingBox();
      expect(servesTextBounds).not.toBeNull();
      expect(scaleIconBounds).not.toBeNull();
      expect(scaleButtonBounds).not.toBeNull();
      if (scaleButtonBounds && scaleIconBounds) {
        expect(
          Math.abs(
            scaleButtonBounds.x +
              scaleButtonBounds.width / 2 -
              (scaleIconBounds.x + scaleIconBounds.width / 2),
          ),
        ).toBeLessThanOrEqual(1);
        expect(
          Math.abs(
            scaleButtonBounds.y +
              scaleButtonBounds.height / 2 -
              (scaleIconBounds.y + scaleIconBounds.height / 2),
          ),
        ).toBeLessThanOrEqual(1);
      }
      if (width === 390) {
        const wakeLockButton = page.getByRole('switch', { name: 'Cook mode' });
        const wakeLockBounds = await wakeLockButton.boundingBox();
        expect(wakeLockBounds).not.toBeNull();
        if (scaleButtonBounds && wakeLockBounds) {
          expect(scaleButtonBounds.x + scaleButtonBounds.width).toBeLessThanOrEqual(
            wakeLockBounds.x,
          );
        }
      }
    }
    await page.getByRole('button', { name: 'Scale recipe' }).click();
    const scalePane = page.getByRole('dialog', { name: 'Scale recipe' });
    await expect(scalePane).toBeVisible();
    await expect(scalePane).toHaveCSS('overflow-x', 'hidden');
    await expect(scalePane.getByRole('heading', { name: 'Scale recipe' })).toBeHidden();
    await expect(scalePane.getByRole('button', { name: 'Reset' })).toHaveCount(0);
    const targetServings = scalePane.getByLabel('To');
    await expect(targetServings).toHaveAttribute('inputmode', 'text');
    await targetServings.fill('4 + 4');
    await scalePane.getByRole('button', { name: 'Submit' }).click();
    await expect(page.getByText('Serves 8', { exact: true })).toBeVisible();
    await flourMention.hover();
    await expect(amountPopup).toHaveText('709.76 ml / 8.47 oz');
    await page.mouse.move(0, 0);
    await expect(amountPopup).toBeHidden();
    await scaleButton.click();
    const scaleBounds = await scalePane.getByRole('combobox', { name: 'Scale' }).boundingBox();
    const countBounds = await scalePane.getByLabel('To').boundingBox();
    const scaleInput = scalePane.getByLabel('To');
    const closeBounds = await scalePane
      .getByRole('button', { name: 'Close scaling' })
      .boundingBox();
    const closeIconBounds = await scalePane
      .getByRole('button', { name: 'Close scaling' })
      .locator('svg')
      .boundingBox();
    const scaleLabelBounds = await scalePane
      .locator('.recipe-scaling-field > span')
      .first()
      .boundingBox();
    expect(
      scaleBounds && countBounds && closeBounds && closeIconBounds && scaleLabelBounds,
    ).toBeTruthy();
    await expect(scaleInput).toHaveCSS('appearance', 'textfield');
    await expect(scaleInput).toHaveCSS('text-align', 'center');
    if (scaleBounds && countBounds && closeBounds && closeIconBounds && scaleLabelBounds) {
      expect(scaleBounds.x).toBeLessThan(closeBounds.x);
      expect(
        Math.abs(
          closeIconBounds.y +
            closeIconBounds.height / 2 -
            (scaleLabelBounds.y + scaleLabelBounds.height / 2),
        ),
      ).toBeLessThanOrEqual(2);
      expect(
        Math.abs(countBounds.x - (scaleBounds.x + scaleBounds.width) - (3 * 96) / 25.4),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(closeIconBounds.x + closeIconBounds.width - (countBounds.x + countBounds.width)),
      ).toBeLessThanOrEqual(1);
      await scalePane.getByLabel('To').click({
        position: { x: countBounds.width - 2, y: countBounds.height / 2 },
      });
      await expect(scalePane.getByLabel('To')).toBeFocused();
    }
    const actionBounds = await scalePane.locator('.recipe-scaling-actions').boundingBox();
    const resetBounds = await scalePane.getByRole('button', { name: 'Reset' }).boundingBox();
    const submitBounds = await scalePane.getByRole('button', { name: 'Submit' }).boundingBox();
    const resetPadding = await scalePane
      .getByRole('button', { name: 'Reset' })
      .evaluate((button) => {
        const styles = getComputedStyle(button);
        return [styles.paddingTop, styles.paddingRight, styles.paddingBottom, styles.paddingLeft];
      });
    const submitPadding = await scalePane
      .getByRole('button', { name: 'Submit' })
      .evaluate((button) => {
        const styles = getComputedStyle(button);
        return [styles.paddingTop, styles.paddingRight, styles.paddingBottom, styles.paddingLeft];
      });
    expect(actionBounds && resetBounds && submitBounds && closeBounds).toBeTruthy();
    expect(resetPadding).toEqual(['4px', '10px', '4px', '10px']);
    expect(submitPadding).toEqual(['4px', '10px', '4px', '10px']);
    await expect(scalePane.getByRole('button', { name: 'Reset' })).toHaveCSS('height', '36px');
    await expect(scalePane.getByRole('button', { name: 'Submit' })).toHaveCSS('height', '36px');
    await expect(scalePane.getByRole('button', { name: 'Reset' })).toHaveCSS(
      'border-radius',
      '6px',
    );
    await expect(scalePane.getByRole('button', { name: 'Submit' })).toHaveCSS(
      'border-radius',
      '6px',
    );
    const submitButton = scalePane.getByRole('button', { name: 'Submit' });
    await expect(submitButton).toHaveCSS(
      'background-color',
      await submitButton.evaluate((button) => getComputedStyle(button).borderTopColor),
    );
    await expect(scalePane.getByRole('button', { name: 'Submit' })).toHaveCSS(
      'color',
      'rgb(255, 255, 255)',
    );
    if (actionBounds && resetBounds && submitBounds && closeBounds && closeIconBounds) {
      expect(Math.abs(actionBounds.x - resetBounds.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(resetBounds.width - submitBounds.width)).toBeLessThanOrEqual(1);
      expect(
        Math.abs(submitBounds.x - (resetBounds.x + resetBounds.width) - (3 * 96) / 25.4),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(closeIconBounds.x + closeIconBounds.width - submitBounds.x - submitBounds.width),
      ).toBeLessThanOrEqual(1);
    }
    await scalePane.getByLabel('To').fill('9');
    await page.keyboard.press('Escape');
    await expect(scalePane).toBeHidden();
    await expect(page.getByText('Serves 8', { exact: true })).toBeVisible();
    await expect(printIngredient.locator('.recipe-ingredient-name')).toHaveText(
      scaledIngredientText,
    );
    await page.getByRole('button', { name: 'Scale recipe' }).click();
    await targetServings.fill('1 / 0');
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(scalePane.getByRole('alert')).toContainText('positive whole serving count');
    await expect(printIngredient.locator('.recipe-ingredient-name')).toHaveText(
      scaledIngredientText,
    );
    await targetServings.fill('4 + 4');
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.getByText('Serves 8', { exact: true })).toBeVisible();
    await expect(printIngredient.locator('.recipe-ingredient-name')).toHaveText(
      '709.76 ml / 8.47 oz all-purpose flour, sifted',
    );

    await page.getByRole('button', { name: 'Scale recipe' }).click();
    const scaleMode = page.getByRole('combobox', { name: 'Scale' });
    await scaleMode.click();
    const scaleMenu = page.getByRole('listbox');
    await expect(scaleMenu).toBeInViewport({ ratio: 1 });
    expect((await scaleMenu.boundingBox())?.width).toBeLessThan(200);
    expect(await scaleMenu.evaluate((menu) => menu.scrollWidth <= menu.clientWidth)).toBe(true);
    expect(
      await scaleMenu
        .locator('.recipe-reader-picklist-option')
        .evaluateAll((options) =>
          options.every((option) => option.scrollWidth <= option.clientWidth),
        ),
    ).toBe(true);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Tab');
    await expect(scaleMode).toContainText('Multiply');
    await expect(scalePane.getByLabel('By')).toBeFocused();
    await expect(scalePane.getByLabel('By')).toHaveValue('2');
    const scaleFactor = scalePane.getByLabel('By');
    await expect(scaleFactor).toHaveAttribute('inputmode', 'text');
    await scaleFactor.fill('5 / 2');
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.getByText('Serves 10', { exact: true })).toBeVisible();
    await expect(printIngredient.locator('.recipe-ingredient-name')).toHaveText(
      '887.21 ml / 10.58 oz all-purpose flour, sifted',
    );

    await page.getByRole('button', { name: 'Scale recipe' }).click();
    await page.getByRole('combobox', { name: 'Scale' }).click();
    await page.getByRole('option', { name: 'Divide' }).click();
    await scalePane.getByLabel('By').fill('6 / 3');
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.getByText('Serves 2', { exact: true })).toBeVisible();
    await expect(printIngredient.locator('.recipe-ingredient-name')).toHaveText(
      '177.44 ml / 2.12 oz all-purpose flour, sifted',
    );
    await page.getByRole('combobox', { name: 'Change Flour volume unit' }).click();
    const unitMenu = page.getByRole('listbox');
    await expect(unitMenu).toBeInViewport({ ratio: 1 });
    expect((await unitMenu.boundingBox())?.width).toBeLessThan(240);
    expect(await unitMenu.evaluate((menu) => menu.scrollWidth <= menu.clientWidth)).toBe(true);
    expect(
      await unitMenu
        .locator('.recipe-reader-picklist-option')
        .evaluateAll((options) =>
          options.every((option) => option.scrollWidth <= option.clientWidth),
        ),
    ).toBe(true);
    await expect(unitMenu.getByText('US', { exact: true })).toBeVisible();
    const initialUnitMenuWidth = await unitMenu.evaluate(
      (menu) => menu.getBoundingClientRect().width,
    );
    await page.evaluate(() => window.dispatchEvent(new Event('scroll')));
    await expect
      .poll(() => unitMenu.evaluate((menu) => menu.getBoundingClientRect().width))
      .toBe(initialUnitMenuWidth);
    await page.getByRole('option', { name: 'TBSP' }).click();
    await page.getByRole('combobox', { name: 'Change Flour weight unit' }).click();
    const weightMenu = page.getByRole('listbox');
    await expect(weightMenu.getByRole('option', { name: 'kg' })).toBeVisible();
    expect(
      await weightMenu
        .locator('.recipe-reader-picklist-option')
        .evaluateAll((options) =>
          options.every((option) => option.scrollWidth <= option.clientWidth),
        ),
    ).toBe(true);
    await page.getByRole('option', { name: 'kg' }).click();
    await expect(printIngredient.locator('.recipe-ingredient-name')).toHaveText(
      '12 TBSP / 0.06 kg all-purpose flour, sifted',
    );
    await flourMention.hover();
    await expect(amountPopup).toHaveText('12 TBSP / 0.06 kg');
    await page.mouse.move(0, 0);
    await expect(amountPopup).toBeHidden();
    const activeIngredientText = '12 TBSP / 2.12 oz all-purpose flour, sifted';
    const readerA11y = await new AxeBuilder({ page }).analyze();
    expect(readerA11y.violations).toEqual([]);
    if (testInfo.project.name === 'Fold 6') {
      const readerControls = page.locator(
        '.recipe-scale-button, .recipe-reader-picklist-trigger, .recipe-scaling-pane input, .recipe-scaling-actions button',
      );
      for (const control of await readerControls.all()) {
        expect((await control.boundingBox())?.height).toBe(36);
      }
      for (const unitTrigger of await page.locator('.recipe-reader-unit-trigger').all()) {
        await expect(unitTrigger.locator('.recipe-reader-unit-label')).toHaveCSS(
          'text-decoration-line',
          'underline',
        );
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    }
    await page.getByRole('button', { name: 'Scale recipe' }).click();
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(scalePane.getByRole('button', { name: 'Reset' })).toHaveCount(0);
    await expect(page.getByText('Serves 4', { exact: true })).toBeVisible();
    await expect(printIngredient.locator('.recipe-ingredient-name')).toHaveText(ingredientText);
    await page.getByRole('button', { name: 'Close scaling' }).click();

    await page.getByRole('button', { name: 'Scale recipe' }).click();
    await page.getByRole('combobox', { name: 'Scale' }).click();
    await page.getByRole('option', { name: 'Divide' }).click();
    await expect(scalePane.getByLabel('By')).toHaveValue('2');
    await scalePane.getByLabel('By').fill('2');
    await page.getByRole('button', { name: 'Submit' }).click();
    await page.getByRole('combobox', { name: 'Change Flour volume unit' }).click();
    await page.getByRole('option', { name: 'TBSP' }).click();
    await expect(printIngredient.locator('.recipe-ingredient-name')).toHaveText(
      activeIngredientText,
    );
    await page.getByRole('combobox', { name: 'Change Salt volume unit' }).click();
    await page.getByRole('option', { name: 'tsp', exact: true }).click();
    await expect(saltIngredient.locator('.recipe-ingredient-name')).toHaveText('pinch salt');
    await expect(page.getByText('Mix flour.')).toBeVisible();
    await presentationButton.click();
    await expect(presentationButton).toHaveAttribute(
      'title',
      'Ingredient view: Ingredient-first; next Standard',
    );
    const printedIngredientRow = page.locator('.recipe-ingredient-table tbody tr').first();
    await expect(printedIngredientRow.locator('th')).toContainText('flour');
    const printedSpecifics = printedIngredientRow.locator('.recipe-reader-specifics');
    await expect(printedSpecifics).toHaveText('all-purpose');
    await expect(printedSpecifics).toHaveCSS('text-transform', 'none');
    const printedSpecificsScale = await printedSpecifics.evaluate((specifics) => {
      const parent = specifics.parentElement;
      if (!parent) throw new Error('Expected Specifics to have a parent element.');
      return (
        Number.parseFloat(getComputedStyle(specifics).fontSize) /
        Number.parseFloat(getComputedStyle(parent).fontSize)
      );
    });
    expect(printedSpecificsScale).toBeCloseTo(0.8, 3);
    await expect(printedIngredientRow.locator('.recipe-ingredient-column-divide')).toHaveCount(0);
    const printedAmountCell = printedIngredientRow.locator(
      '.recipe-ingredient-column-amount-mobile',
    );
    await expect(printedAmountCell).toBeVisible();
    await expect(printedAmountCell).toContainText('12 TBSP');
    await expect(printedAmountCell).toContainText('2.12 oz');
    await outputButton.click();
    await page.getByRole('menuitem', { name: 'Print', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-print-requested', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-print-equipment', 'medium skillet');
    const defaultPrintMetadata = await page.locator('html').getAttribute('data-print-metadata');
    expect(defaultPrintMetadata).not.toContain('Want to try');
    expect(defaultPrintMetadata).not.toContain('Specific occasion');
    expect(defaultPrintMetadata).not.toContain('Sunday brunch');
    expect(defaultPrintMetadata).not.toContain('Food Type');
    expect(defaultPrintMetadata).not.toContain('Meal Type');
    expect(defaultPrintMetadata).not.toContain('Cuisine');
    await expect(page.locator('.recipe-output-feedback-success')).toHaveText('Print request sent.');
    await expect(outputButton).toBeEnabled();
    const printFrame = page.locator('iframe[title="Recipe print document"]');
    await expect(printFrame).toHaveCount(1);
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await expect(printFrame).toHaveCount(0);
    await settingsButton.click();
    await expect(settingsPanel).toBeVisible();
    await page.keyboard.press('Escape');

    await page.emulateMedia({ media: 'print' });
    await expect(outputButton).toBeHidden();
    await expect(settingsButton).toBeHidden();
    await expect(page.getByRole('link', { name: 'Edit' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Scale recipe' })).toBeHidden();
    await expect(page.getByRole('combobox', { name: 'Change Flour volume unit' })).toBeVisible();
    await expect(presentationButton).toBeHidden();
    await expect(page.locator('.recipe-ingredient-table')).toBeVisible();
    await expect(page.locator('.recipe-ingredient-list')).toBeHidden();
    await expect(page.getByRole('heading', { name: 'A recipe to print' })).toBeVisible();
    await expect(page.getByText('Serve warm.')).toBeVisible();
    await expect(page.getByText('Mix flour.')).toBeVisible();
    await expect(printedIngredientRow.locator('th')).toContainText('flour');
    await expect(printedIngredientRow).toContainText('12 TBSP');
    await expect(printedIngredientRow).toContainText('2.12 oz');
    await expect(page.locator('.recipe-detail-section').first()).toHaveCSS('break-inside', 'avoid');
    const pdf = await page.pdf();
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.byteLength).toBeGreaterThan(1_000);
    const pdfDocument = await getDocument({ data: new Uint8Array(pdf) }).promise;
    const printedPageSize = await pdfDocument
      .getPage(1)
      .then((pdfPage) => pdfPage.getViewport({ scale: 1 }));
    expect(printedPageSize.width).toBeGreaterThan(printedPageSize.height);
    const pdfPages = await Promise.all(
      Array.from({ length: pdfDocument.numPages }, async (_page, index) => {
        const page = await pdfDocument.getPage(index + 1);
        const content = await page.getTextContent();
        return content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
      }),
    );
    const pdfText = pdfPages.join('\n').replace(/\s+/gu, ' ').trim();
    expect(pdfText).toContain('Serves 2');
    expect(pdfText).toContain('12 TBSP');
    expect(pdfText).toContain('2.12 oz');
    expect(pdfText).toContain('pinch');
    expect(pdfText).not.toContain('Submit');
    expect(pdfText).not.toContain('Reset');

    const storedMeasurement = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredient_measurements?select=amount_min,amount_max,unit_code&recipe_ingredient_id=eq.${ingredientRowId}`,
      { headers: { apikey: config.anonKey, Authorization: `Bearer ${user.accessToken}` } },
    );
    expect(await storedMeasurement.json()).toEqual([
      { amount_min: 1.5, amount_max: null, unit_code: 'cup' },
      { amount_min: 120, amount_max: null, unit_code: 'g' },
    ]);
    const storedSaltMeasurement = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredient_measurements?select=amount_min,amount_max,unit_code&recipe_ingredient_id=eq.${saltRowId}`,
      { headers: { apikey: config.anonKey, Authorization: `Bearer ${user.accessToken}` } },
    );
    expect(await storedSaltMeasurement.json()).toEqual([
      { amount_min: 1 / 8, amount_max: null, unit_code: 'tsp' },
    ]);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('reader controls and cook mode stay usable at narrow widths @e2e @a11y', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const saltRowId = randomUUID();
  const chickenRowId = randomUUID();
  const ingredientSetId = randomUUID();

  try {
    const prepTimeTypeId = await getPicklistId(request, config, user, 'time_type', 'Prep');
    const saved = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe_with_time_entries`, {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${user.accessToken}`,
      },
      data: {
        p_recipe_id: null,
        p_expected_version: null,
        p_name: 'Reader polish acceptance',
        p_food_type_id: null,
        p_state: 'want_to_try',
        p_verdict_id: null,
        p_enthusiasm_id: null,
        p_occasion_details: null,
        p_reason: null,
        p_serves: 2,
        p_notes_markdown: '',
        p_meal_type_ids: [],
        p_cuisine_ids: [],
        p_equipment_ids: [],
        p_ingredient_rows: [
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
          {
            recipe_ingredient_id: chickenRowId,
            ingredient_set_id: ingredientSetId,
            ingredient_id: null,
            ingredient_name: 'Chicken thighs',
            is_main: false,
            detail: '',
            preparation: '',
            measurements: [
              {
                measurement_type: 'weight',
                amount_min: 226.8,
                amount_max: null,
                unit_code: 'g',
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
        p_time_entries: [{ time_type_id: prepTimeTypeId, minutes: 65, position: 0 }],
      },
    });
    expect(saved.ok(), await saved.text()).toBeTruthy();
    const [{ id: recipeId }] = await saved.json();

    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: {
          request: async () => ({
            addEventListener: () => {},
            release: async () => {},
          }),
        },
      });
    });
    await signIn(page, user.email, user.password);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/recipes/${recipeId}`);
    await expect(page.getByRole('heading', { name: 'Reader polish acceptance' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Time Breakdown' })).toBeHidden();
    await expect(page.locator('.recipe-time-list dt')).toHaveText(['Total time', 'Prep']);
    await expect(page.locator('.recipe-total-time dd')).toHaveText('1 hr 5 min');
    await expect(page.locator('.recipe-detail-times')).toContainText('1 hr 5 min');
    expect(
      await page
        .locator('.recipe-total-time')
        .evaluate((element) => getComputedStyle(element, '::after').display),
    ).toBe('block');
    await expect(page.locator('.recipe-metadata:not(.recipe-time-list)')).not.toContainText(
      '1 hr 10 min',
    );

    const ingredientsHeading = page.getByRole('heading', { name: 'Ingredients' });
    const controls = page.locator('.recipe-reader-controls');
    const headingMainBounds = await page.locator('.recipe-reader-heading-main').boundingBox();
    const headingBounds = await ingredientsHeading.boundingBox();
    const controlsBounds = await controls.boundingBox();
    expect(headingMainBounds).not.toBeNull();
    expect(headingBounds).not.toBeNull();
    expect(controlsBounds).not.toBeNull();
    if (headingMainBounds && controlsBounds) {
      expect(
        Math.abs(
          controlsBounds.x + controlsBounds.width - (headingMainBounds.x + headingMainBounds.width),
        ),
      ).toBeLessThanOrEqual(1);
    }

    const unitPicker = page.getByRole('combobox', { name: 'Change Salt volume unit' });
    const saltUnitLabel = unitPicker.locator('.recipe-reader-unit-label');
    await expect(unitPicker).toHaveCSS('text-decoration-line', 'none');
    await expect(saltUnitLabel).toHaveCSS('text-decoration-line', 'underline');
    await expect(saltUnitLabel).toHaveCSS('text-decoration-skip-ink', 'none');
    await expect(saltUnitLabel).toHaveCSS('text-decoration-thickness', '1px');
    await expect(saltUnitLabel).toHaveCSS('text-underline-offset', '4px');
    await expect(page.locator('.recipe-ingredient-list')).toContainText('pinch salt');
    await unitPicker.focus();
    await page.keyboard.press('Enter');
    const unitListbox = page.getByRole('listbox');
    await expect(unitListbox).toBeVisible();
    await unitListbox.getByRole('option', { name: 'TBSP' }).click();
    await expect(page.locator('.recipe-ingredient-list')).toContainText('0.02 TBSP salt');
    await unitPicker.click();
    await page.getByRole('option', { name: 'tsp', exact: true }).click();
    await expect(page.locator('.recipe-ingredient-list')).toContainText('pinch salt');

    await page.setViewportSize({ width: 360, height: 844 });
    await expect(page.getByRole('heading', { name: 'Time Breakdown' })).toBeVisible();
    const mobileHeadingBounds = await page
      .getByRole('heading', { name: 'Ingredients', exact: true })
      .boundingBox();
    const mobileTitleBounds = await page.locator('.recipe-reader-title').boundingBox();
    const mobileHeadingMainBounds = await page.locator('.recipe-reader-heading-main').boundingBox();
    const mobileControlsBounds = await page.locator('.recipe-reader-controls').boundingBox();
    expect(mobileHeadingBounds).not.toBeNull();
    expect(mobileTitleBounds).not.toBeNull();
    expect(mobileHeadingMainBounds).not.toBeNull();
    expect(mobileControlsBounds).not.toBeNull();
    if (mobileTitleBounds && mobileHeadingMainBounds && mobileControlsBounds) {
      expect(mobileControlsBounds.y).toBeGreaterThanOrEqual(
        mobileTitleBounds.y + mobileTitleBounds.height,
      );
      expect(
        Math.abs(
          mobileControlsBounds.x +
            mobileControlsBounds.width -
            (mobileHeadingMainBounds.x + mobileHeadingMainBounds.width),
        ),
      ).toBeLessThanOrEqual(1);
    }
    await page
      .getByRole('button', { name: /Ingredient view:.*Activate for Ingredient-first/ })
      .click();
    await page.getByRole('switch', { name: 'Cook mode' }).click();
    const ingredientFirstTable = page.locator('.recipe-ingredient-table');
    await expect(ingredientFirstTable).toBeVisible();
    const ingredientRegionBounds = await page
      .getByRole('region', { name: 'Ingredients', exact: true })
      .boundingBox();
    const cookModeTableBounds = await ingredientFirstTable.boundingBox();
    expect(ingredientRegionBounds).not.toBeNull();
    expect(cookModeTableBounds).not.toBeNull();
    if (ingredientRegionBounds && cookModeTableBounds) {
      expect(Math.abs(cookModeTableBounds.x - ingredientRegionBounds.x)).toBeLessThanOrEqual(1);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    const checkbox = page.getByRole('checkbox', { name: 'Mark Salt complete' });
    const checkboxTarget = page.locator('.recipe-cook-checkbox').first();
    const checkboxCell = page.locator('.recipe-cook-checkbox-cell').first();
    const checkboxBounds = await checkbox.boundingBox();
    const checkboxTargetBounds = await checkboxTarget.boundingBox();
    const checkboxCellBounds = await checkboxCell.boundingBox();
    const tableBounds = await ingredientFirstTable.boundingBox();
    const ingredientNameBounds = await ingredientFirstTable
      .locator('tbody tr')
      .first()
      .locator('.recipe-reader-table-name')
      .boundingBox();
    const gapAfterLastVisibleCell = await ingredientFirstTable
      .locator('tbody tr:not(.recipe-ingredient-set-divider)')
      .first()
      .evaluate((row) => {
        if (!(row instanceof HTMLTableRowElement)) {
          throw new Error('Expected an ingredient table row.');
        }
        const visibleCells = Array.from(row.cells).filter(
          (cell) => getComputedStyle(cell).display !== 'none',
        );
        const lastVisibleCell = visibleCells.at(-1);
        if (!lastVisibleCell) {
          throw new Error('Expected a visible ingredient table cell.');
        }
        return row.getBoundingClientRect().right - lastVisibleCell.getBoundingClientRect().right;
      });
    expect(checkboxBounds).not.toBeNull();
    expect(checkboxTargetBounds?.height).toBeGreaterThanOrEqual(48);
    expect(checkboxCellBounds).not.toBeNull();
    expect(ingredientNameBounds).not.toBeNull();
    expect(tableBounds).not.toBeNull();
    expect(Math.abs(gapAfterLastVisibleCell)).toBeLessThanOrEqual(1);
    if (
      checkboxBounds &&
      checkboxTargetBounds &&
      checkboxCellBounds &&
      ingredientNameBounds &&
      tableBounds
    ) {
      const gapToIngredient = ingredientNameBounds.x - (checkboxBounds.x + checkboxBounds.width);
      expect(Math.abs(checkboxBounds.x - checkboxTargetBounds.x - 3)).toBeLessThanOrEqual(1);
      expect(Math.abs(checkboxTargetBounds.x - checkboxCellBounds.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(checkboxBounds.x - tableBounds.x - 3)).toBeLessThanOrEqual(1);
      expect(Math.abs(checkboxTargetBounds.width - checkboxBounds.width - 9)).toBeLessThanOrEqual(
        1,
      );
      expect(Math.abs(checkboxCellBounds.width - checkboxTargetBounds.width)).toBeLessThanOrEqual(
        1,
      );
      expect(
        Math.abs(gapToIngredient - 6),
        `Ingredient gap: ${gapToIngredient}`,
      ).toBeLessThanOrEqual(1);
    }
    await expect(
      ingredientFirstTable.locator('.recipe-ingredient-column-preparation').first(),
    ).toBeHidden();
    const volumeLineHeightRatio = await unitPicker.evaluate((element) => {
      const cell = element.closest('td');
      if (!cell) throw new Error('Expected the volume picker to be inside a table cell.');
      const styles = getComputedStyle(cell);
      return Number.parseFloat(styles.lineHeight) / Number.parseFloat(styles.fontSize);
    });
    expect((await unitPicker.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    const mobileWeightPicker = page.getByRole('combobox', {
      name: 'Change Chicken thighs weight unit',
    });
    const weightLineHeightRatio = await mobileWeightPicker.evaluate((element) => {
      const cell = element.closest('td');
      if (!cell) throw new Error('Expected the weight picker to be inside a table cell.');
      const styles = getComputedStyle(cell);
      return Number.parseFloat(styles.lineHeight) / Number.parseFloat(styles.fontSize);
    });
    expect((await mobileWeightPicker.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    expect(volumeLineHeightRatio).toBeGreaterThanOrEqual(1.2);
    expect(volumeLineHeightRatio).toBeLessThanOrEqual(1.3);
    expect(weightLineHeightRatio).toBeGreaterThanOrEqual(1.2);
    expect(weightLineHeightRatio).toBeLessThanOrEqual(1.3);
    await checkbox.check();
    await expect(checkbox).toBeChecked();
    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations).toEqual([]);

    await page.setViewportSize({ width: 320, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    expect((await checkboxTarget.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    const narrowCheckboxBounds = await checkbox.boundingBox();
    const narrowCheckboxTargetBounds = await checkboxTarget.boundingBox();
    const narrowCheckboxCellBounds = await checkboxCell.boundingBox();
    const narrowTableBounds = await ingredientFirstTable.boundingBox();
    const narrowIngredientNameBounds = await ingredientFirstTable
      .locator('tbody tr')
      .first()
      .locator('.recipe-reader-table-name')
      .boundingBox();
    if (
      narrowCheckboxBounds &&
      narrowCheckboxTargetBounds &&
      narrowCheckboxCellBounds &&
      narrowTableBounds &&
      narrowIngredientNameBounds
    ) {
      expect(
        Math.abs(narrowCheckboxBounds.x - narrowCheckboxTargetBounds.x - 3),
      ).toBeLessThanOrEqual(1);
      expect(Math.abs(narrowCheckboxBounds.x - narrowTableBounds.x - 3)).toBeLessThanOrEqual(1);
      expect(
        Math.abs(narrowCheckboxTargetBounds.width - narrowCheckboxBounds.width - 9),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(narrowCheckboxCellBounds.width - narrowCheckboxTargetBounds.width),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(
          narrowIngredientNameBounds.x - (narrowCheckboxBounds.x + narrowCheckboxBounds.width) - 6,
        ),
      ).toBeLessThanOrEqual(1);
    }
    const narrowHeadingBounds = await page
      .getByRole('heading', { name: 'Ingredients', exact: true })
      .boundingBox();
    const narrowTitleBounds = await page.locator('.recipe-reader-title').boundingBox();
    const narrowHeadingMainBounds = await page.locator('.recipe-reader-heading-main').boundingBox();
    const narrowControlsBounds = await page.locator('.recipe-reader-controls').boundingBox();
    const narrowSortBounds = await page
      .getByRole('button', { name: /^Sort ingredients:/ })
      .boundingBox();
    const narrowScaleBounds = await page
      .getByRole('button', { name: 'Scale recipe' })
      .boundingBox();
    const narrowLockBounds = await page.getByRole('switch', { name: 'Cook mode' }).boundingBox();
    expect(narrowHeadingBounds).not.toBeNull();
    expect(narrowTitleBounds).not.toBeNull();
    expect(narrowHeadingMainBounds).not.toBeNull();
    expect(narrowControlsBounds).not.toBeNull();
    expect(narrowSortBounds).not.toBeNull();
    expect(narrowScaleBounds).not.toBeNull();
    expect(narrowLockBounds).not.toBeNull();
    if (
      narrowTitleBounds &&
      narrowHeadingMainBounds &&
      narrowControlsBounds &&
      narrowSortBounds &&
      narrowScaleBounds &&
      narrowLockBounds
    ) {
      expect(narrowControlsBounds.y).toBeGreaterThanOrEqual(
        narrowTitleBounds.y + narrowTitleBounds.height,
      );
      expect(
        Math.abs(
          narrowControlsBounds.x +
            narrowControlsBounds.width -
            (narrowHeadingMainBounds.x + narrowHeadingMainBounds.width),
        ),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(narrowLockBounds.x - (narrowScaleBounds.x + narrowScaleBounds.width) - 4),
      ).toBeLessThanOrEqual(1);
    }

    const gramUnitPicker = page.getByRole('combobox', {
      name: 'Change Chicken thighs weight unit',
    });
    await gramUnitPicker.click();
    await page.getByRole('option', { name: 'g', exact: true }).click();
    await expect(gramUnitPicker).toHaveText('g');
    await expect(gramUnitPicker).toHaveCSS('text-decoration-line', 'none');
    const gramUnitLabel = gramUnitPicker.locator('.recipe-reader-unit-label');
    await expect(gramUnitLabel).toHaveText('g');
    await expect(gramUnitLabel).toHaveCSS('text-decoration-line', 'underline');
    await expect(gramUnitLabel).toHaveCSS('text-decoration-skip-ink', 'none');
    await expect(gramUnitLabel).toHaveCSS('text-decoration-thickness', '1px');
    await expect(gramUnitLabel).toHaveCSS('text-underline-offset', '4px');

    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('switch', { name: 'Cook mode' })).toBeHidden();
    await expect(page.locator('.recipe-ingredient-table')).toContainText('pinch');
    await expect(page.locator('.recipe-time-list dt')).toHaveText(['Total time', 'Prep']);
    await expect(page.locator('.recipe-detail-times')).toContainText('1 hr 5 min');
    await expect(page.locator('.recipe-total-time dd')).toHaveText('1 hr 5 min');
    await expect(page.locator('.recipe-metadata:not(.recipe-time-list)')).not.toContainText(
      '1 hr 5 min',
    );

    const storedMeasurement = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredient_measurements?select=amount_min,amount_max,unit_code&recipe_ingredient_id=eq.${saltRowId}`,
      { headers: { apikey: config.anonKey, Authorization: `Bearer ${user.accessToken}` } },
    );
    expect(await storedMeasurement.json()).toEqual([
      { amount_min: 1 / 16, amount_max: null, unit_code: 'tsp' },
    ]);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('recipe reader sorts transiently and cooks without changing saved rows @e2e @a11y', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const flourId = randomUUID();
  const saltId = randomUUID();
  const sugarId = randomUUID();
  const defaultSetId = randomUUID();
  const stepId = randomUUID();

  try {
    const saved = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe_with_makes`, {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${user.accessToken}`,
      },
      data: {
        p_recipe_id: null,
        p_expected_version: null,
        p_name: 'A recipe for reader views',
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
        p_publication_id: null,
        p_publication_page: null,
        p_recipe_url: null,
        p_recipe_relationships: { site_listing: null, pairings: [], references: [] },
        p_tag_ids: [],
        p_ingredient_sets: [{ id: defaultSetId, label: 'Ingredients', position: 0 }],
        p_score: null,
        p_makes_quantity: null,
        p_makes_thing: null,
        p_ingredient_rows: [
          {
            recipe_ingredient_id: flourId,
            ingredient_id: null,
            ingredient_set_id: defaultSetId,
            ingredient_name: 'Flour',
            is_main: true,
            detail: '',
            preparation: '',
            measurements: [
              {
                measurement_type: 'volume',
                amount_min: 1,
                amount_max: null,
                unit_code: 'cup',
                picklist_value_id: null,
              },
            ],
          },
          {
            recipe_ingredient_id: saltId,
            ingredient_id: null,
            ingredient_set_id: defaultSetId,
            ingredient_name: 'Salt',
            is_main: false,
            detail: 'fine sea salt',
            preparation: 'finely ground, then portioned',
            measurements: [],
          },
          {
            recipe_ingredient_id: sugarId,
            ingredient_id: null,
            ingredient_set_id: defaultSetId,
            ingredient_name: 'Sugar',
            is_main: false,
            detail: '',
            preparation: '',
            measurements: [],
          },
        ],
        p_instruction_steps: [
          {
            id: stepId,
            position: 0,
            content_markdown: `Add [[ingredient:${sugarId}|sugar]], then [[ingredient:${flourId}|flour]].`,
            plain_text: 'Add sugar, then flour.',
          },
        ],
      },
    });
    expect(saved.ok(), await saved.text()).toBeTruthy();
    const [{ id: recipeId }] = await saved.json();

    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: {
          request: async () => ({
            addEventListener: () => {},
            release: async () => {},
          }),
        },
      });
    });
    await signIn(page, user.email, user.password);
    await page.goto(`/recipes/${recipeId}`);
    await expect(page.getByRole('heading', { name: 'A recipe for reader views' })).toBeVisible();

    const presentation = page.getByRole('button', { name: /^Ingredient view:/ });
    const initialPresentation =
      (page.viewportSize()?.width ?? 1280) <= 760 ? 'Ingredient-first' : 'Standard';
    await expect(presentation).toHaveAttribute(
      'title',
      `Ingredient view: ${initialPresentation}; next ${initialPresentation === 'Standard' ? 'Ingredient-first' : 'Standard'}`,
    );
    await expect(presentation).toHaveCSS('width', '36px');
    await expect(presentation).toHaveCSS('height', '36px');
    await expect(presentation).toHaveCSS('border-radius', '6px');
    const initialPresentationIcon = await presentation.locator('svg').getAttribute('class');
    const presentationBounds = await presentation.boundingBox();
    const presentationIconBounds = await presentation.locator('svg').boundingBox();
    expect(presentationBounds).not.toBeNull();
    expect(presentationIconBounds).not.toBeNull();
    if (presentationBounds && presentationIconBounds) {
      expect(
        Math.abs(
          presentationBounds.x +
            presentationBounds.width / 2 -
            (presentationIconBounds.x + presentationIconBounds.width / 2),
        ),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(
          presentationBounds.y +
            presentationBounds.height / 2 -
            (presentationIconBounds.y + presentationIconBounds.height / 2),
        ),
      ).toBeLessThanOrEqual(1);
    }
    const initialAccessibility = await new AxeBuilder({ page }).analyze();
    expect(initialAccessibility.violations).toEqual([]);

    await presentation.focus();
    await page.keyboard.press('Enter');
    const afterTogglePresentation =
      initialPresentation === 'Standard' ? 'Ingredient-first' : 'Standard';
    await expect(presentation).toHaveAttribute(
      'title',
      `Ingredient view: ${afterTogglePresentation}; next ${initialPresentation}`,
    );
    await expect(presentation.locator('svg')).not.toHaveClass(initialPresentationIcon ?? '');
    await expect(page.locator('.recipe-reader-subtitle')).toHaveText(
      `${afterTogglePresentation === 'Standard' ? 'standard' : 'first'}, order entered`,
    );
    const readerSummary = page.locator('.recipe-reader-title > h2 + .recipe-reader-subtitle');
    await expect(readerSummary).toHaveText(
      `${afterTogglePresentation === 'Standard' ? 'standard' : 'first'}, order entered`,
    );

    await page.setViewportSize({ width: 1280, height: 900 });
    const measureIngredientColumn = () =>
      page.getByRole('region', { name: 'Ingredients', exact: true }).evaluate((section) => {
        const title = section.querySelector('.recipe-reader-title');
        const controls = section.querySelector('.recipe-reader-controls');
        const heading = section.querySelector('.recipe-reader-heading-main');
        if (
          !(title instanceof HTMLElement) ||
          !(controls instanceof HTMLElement) ||
          !(heading instanceof HTMLElement)
        ) {
          throw new Error('Expected the Ingredients heading and toolbar.');
        }

        const table = section.querySelector('.recipe-ingredient-first-table');
        let rowContentWidth: number;
        if (table instanceof HTMLTableElement) {
          const scrollArea = section.querySelector('.recipe-ingredient-first-table-scroll');
          if (!(scrollArea instanceof HTMLElement)) {
            throw new Error('Expected the Ingredient-first table scroll area.');
          }
          const measuringTable = table.cloneNode(true) as HTMLTableElement;
          Object.assign(measuringTable.style, {
            position: 'fixed',
            left: '-10000px',
            top: '0',
            visibility: 'hidden',
            width: 'max-content',
            maxWidth: 'none',
            tableLayout: 'auto',
          });
          scrollArea.append(measuringTable);
          rowContentWidth = measuringTable.getBoundingClientRect().width;
          measuringTable.remove();
        } else {
          const list = section.querySelector('.recipe-ingredient-list');
          if (!(list instanceof HTMLOListElement)) {
            throw new Error('Expected the Standard ingredient list.');
          }
          const rows = [
            ...list.querySelectorAll(':scope > li:not(.recipe-ingredient-set-divider)'),
          ];
          rowContentWidth = Math.max(
            ...rows.map((row) => {
              const measuringRow = row.cloneNode(true) as HTMLLIElement;
              Object.assign(measuringRow.style, {
                position: 'fixed',
                left: '-10000px',
                top: '0',
                visibility: 'hidden',
                width: 'max-content',
                maxWidth: 'none',
              });
              list.append(measuringRow);
              const width = measuringRow.getBoundingClientRect().width;
              measuringRow.remove();
              return width;
            }),
          );
        }

        const millimetersToPixels = 96 / 25.4;
        const headingWidth =
          title.getBoundingClientRect().width +
          controls.getBoundingClientRect().width +
          Number.parseFloat(getComputedStyle(heading).columnGap);
        return {
          actualWidth: section.getBoundingClientRect().width,
          rowContentWidth,
          headingWidth,
          expectedWidth: Math.max(
            rowContentWidth + millimetersToPixels,
            headingWidth + 4 * millimetersToPixels,
          ),
        };
      });
    const measureIngredientContentOffset = () =>
      page.getByRole('region', { name: 'Ingredients', exact: true }).evaluate((section) => {
        const heading = section.querySelector('.recipe-reader-heading');
        const content = section.querySelector(
          '.recipe-ingredient-first-table-scroll, .recipe-ingredient-list',
        );
        if (!(heading instanceof HTMLElement) || !(content instanceof HTMLElement)) {
          throw new Error('Expected the Ingredients heading and presentation content.');
        }
        return content.getBoundingClientRect().top - heading.getBoundingClientRect().bottom;
      });
    const measureIngredientTypography = () =>
      page
        .locator('.recipe-ingredient-first-table .recipe-reader-specifics')
        .first()
        .evaluate((specifics) => {
          const cell = specifics.closest('th');
          const name = cell?.querySelector('.recipe-reader-table-name');
          const table = specifics.closest('table');
          if (!(cell instanceof HTMLElement) || !(name instanceof HTMLElement) || !table) {
            throw new Error('Expected an Ingredient-first name and its details.');
          }
          return {
            base: Number.parseFloat(getComputedStyle(cell).fontSize),
            name: Number.parseFloat(getComputedStyle(name).fontSize),
            specifics: Number.parseFloat(getComputedStyle(specifics).fontSize),
          };
        });
    const assertNoHorizontalOverflowAt = async (width: number) => {
      await page.setViewportSize({ width, height: 900 });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
    };
    const readerHeadingMainBounds = await page.locator('.recipe-reader-heading-main').boundingBox();
    const readerControlsBounds = await page.locator('.recipe-reader-controls').boundingBox();
    expect(readerHeadingMainBounds).not.toBeNull();
    expect(readerControlsBounds).not.toBeNull();
    if (readerHeadingMainBounds && readerControlsBounds) {
      expect(
        Math.abs(
          readerControlsBounds.x +
            readerControlsBounds.width -
            (readerHeadingMainBounds.x + readerHeadingMainBounds.width),
        ),
      ).toBeLessThanOrEqual(1);
    }
    await expect(readerSummary).toHaveCSS('margin-top', '0px');
    await expect(readerSummary).toHaveCSS('margin-bottom', '0px');
    if ((await presentation.getAttribute('title'))?.startsWith('Ingredient view: Standard;')) {
      await presentation.click();
    }
    await expect(page.locator('.recipe-reading-ingredient_first')).toHaveCSS('display', 'grid');
    const headingMainBoundsAfterPresentation = await page
      .locator('.recipe-reader-heading-main')
      .boundingBox();
    expect(headingMainBoundsAfterPresentation).not.toBeNull();
    const headingRightAfterSortChange = headingMainBoundsAfterPresentation
      ? headingMainBoundsAfterPresentation.x + headingMainBoundsAfterPresentation.width
      : null;
    const readerSortButton = page.getByRole('button', { name: /^Sort ingredients:/ });
    for (const summary of [
      'first, appears in instructions',
      'first, alphabetical',
      'first, by size',
      'first, order entered',
    ]) {
      await readerSortButton.click();
      await expect(readerSummary).toHaveText(summary);
      const currentHeadingMainBounds = await page
        .locator('.recipe-reader-heading-main')
        .boundingBox();
      const currentControlsBounds = await page.locator('.recipe-reader-controls').boundingBox();
      expect(currentHeadingMainBounds).not.toBeNull();
      expect(currentControlsBounds).not.toBeNull();
      if (currentHeadingMainBounds && currentControlsBounds) {
        const headingRight = currentHeadingMainBounds.x + currentHeadingMainBounds.width;
        const controlsRight = currentControlsBounds.x + currentControlsBounds.width;
        expect(Math.abs(controlsRight - headingRight)).toBeLessThanOrEqual(1);
        if (headingRightAfterSortChange !== null) {
          expect(Math.abs(headingRight - headingRightAfterSortChange)).toBeLessThanOrEqual(1);
        }
      }
    }
    const ingredientColumnBounds = await page
      .getByRole('region', { name: 'Ingredients', exact: true })
      .boundingBox();
    const instructionsColumnBounds = await page
      .getByRole('region', { name: 'Instructions' })
      .boundingBox();
    expect(ingredientColumnBounds).not.toBeNull();
    expect(instructionsColumnBounds).not.toBeNull();
    const ingredientFirstSizing = await measureIngredientColumn();
    expect(
      Math.abs(ingredientFirstSizing.actualWidth - ingredientFirstSizing.expectedWidth),
      `Expected ${ingredientFirstSizing.expectedWidth}px from table ${ingredientFirstSizing.rowContentWidth}px and heading ${ingredientFirstSizing.headingWidth}px, received ${ingredientFirstSizing.actualWidth}px.`,
    ).toBeLessThanOrEqual(1);
    expect(Math.abs(await measureIngredientContentOffset())).toBeLessThanOrEqual(1);
    if (ingredientColumnBounds && instructionsColumnBounds) {
      expect(instructionsColumnBounds.x).toBeGreaterThanOrEqual(
        ingredientColumnBounds.x + ingredientColumnBounds.width + 27,
      );
    }
    const desktopIngredientTypography = await measureIngredientTypography();
    expect(desktopIngredientTypography.name / desktopIngredientTypography.base).toBeCloseTo(1.1, 3);
    expect(desktopIngredientTypography.specifics / desktopIngredientTypography.base).toBeCloseTo(
      0.8,
      3,
    );
    await expect(
      page.locator('.recipe-ingredient-first-table .recipe-reader-specifics').first(),
    ).toHaveCSS('font-weight', '400');
    for (const width of [761, 900]) {
      await assertNoHorizontalOverflowAt(width);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await presentation.click();
    await expect(page.locator('.recipe-reading-standard')).toHaveCSS('display', 'grid');
    const standardSizing = await measureIngredientColumn();
    expect(
      Math.abs(standardSizing.actualWidth - standardSizing.expectedWidth),
      `Expected ${standardSizing.expectedWidth}px from row ${standardSizing.rowContentWidth}px and heading ${standardSizing.headingWidth}px, received ${standardSizing.actualWidth}px.`,
    ).toBeLessThanOrEqual(1);
    expect(Math.abs(await measureIngredientContentOffset())).toBeLessThanOrEqual(1);
    for (const width of [761, 900]) {
      await assertNoHorizontalOverflowAt(width);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.recipe-reading-standard')).toHaveCSS('display', 'grid');
    await page.emulateMedia({ media: 'screen' });
    await page.screenshot({
      path: testInfo.outputPath('reader-standard-desktop.png'),
      fullPage: true,
    });
    await presentation.click();
    await expect(page.getByRole('table', { name: 'Recipe ingredients' })).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath('reader-ingredient-first-desktop.png'),
      fullPage: true,
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await presentation.click();
    await expect(page.locator('.recipe-reading-layout')).toHaveCSS('display', 'block');
    await expect(page.locator('.recipe-reading-standard')).toHaveCSS('display', 'block');
    expect(Math.abs(await measureIngredientContentOffset())).toBeLessThanOrEqual(1);
    const mobileStandardIngredients = await page
      .getByRole('region', { name: 'Ingredients', exact: true })
      .boundingBox();
    const mobileStandardInstructions = await page
      .getByRole('region', { name: 'Instructions' })
      .boundingBox();
    expect(mobileStandardIngredients).not.toBeNull();
    expect(mobileStandardInstructions).not.toBeNull();
    if (mobileStandardIngredients && mobileStandardInstructions) {
      expect(mobileStandardInstructions.y).toBeGreaterThanOrEqual(
        mobileStandardIngredients.y + mobileStandardIngredients.height,
      );
    }
    await page.screenshot({
      path: testInfo.outputPath('reader-standard-mobile.png'),
      fullPage: true,
    });
    await presentation.click();
    await expect(page.locator('.recipe-reading-ingredient_first')).toHaveCSS('display', 'block');
    expect(Math.abs(await measureIngredientContentOffset())).toBeLessThanOrEqual(1);
    const mobileFirstIngredients = await page
      .getByRole('region', { name: 'Ingredients', exact: true })
      .boundingBox();
    const mobileFirstInstructions = await page
      .getByRole('region', { name: 'Instructions' })
      .boundingBox();
    expect(mobileFirstIngredients).not.toBeNull();
    expect(mobileFirstInstructions).not.toBeNull();
    if (mobileFirstIngredients && mobileFirstInstructions) {
      expect(mobileFirstInstructions.y).toBeGreaterThanOrEqual(
        mobileFirstIngredients.y + mobileFirstIngredients.height,
      );
    }
    const table = page.getByRole('table', { name: 'Recipe ingredients' });
    await expect(table.locator('thead .recipe-ingredient-column-weight')).toBeHidden();
    await expect(table.locator('tbody .recipe-ingredient-column-weight').first()).toBeHidden();
    await expect(table.locator('tbody .recipe-ingredient-column-volume').first()).toBeHidden();
    await expect(
      table.locator('tbody .recipe-ingredient-column-amount-mobile').first(),
    ).toBeVisible();
    await expect(
      table.locator('tbody .recipe-ingredient-column-preparation').first(),
    ).toBeVisible();
    await expect(table.locator('.recipe-reader-specifics').first()).toHaveCSS('font-weight', '400');
    const mobileIngredientTypography = await measureIngredientTypography();
    expect(mobileIngredientTypography.name / mobileIngredientTypography.base).toBeCloseTo(1.1, 3);
    expect(mobileIngredientTypography.specifics / mobileIngredientTypography.base).toBeCloseTo(
      0.8,
      3,
    );
    expect(desktopIngredientTypography.name / mobileIngredientTypography.name).toBeCloseTo(
      1.125,
      3,
    );
    expect(
      desktopIngredientTypography.specifics / mobileIngredientTypography.specifics,
    ).toBeCloseTo(1.125, 3);
    const mobileTableBounds = await table.boundingBox();
    const mobileIngredientColumnBounds = await page
      .getByRole('region', { name: 'Ingredients', exact: true })
      .boundingBox();
    expect(mobileTableBounds).not.toBeNull();
    expect(mobileIngredientColumnBounds).not.toBeNull();
    if (mobileTableBounds && mobileIngredientColumnBounds) {
      expect(Math.abs(mobileTableBounds.x - mobileIngredientColumnBounds.x)).toBeLessThanOrEqual(1);
      expect(
        Math.abs(mobileTableBounds.width - mobileIngredientColumnBounds.width),
      ).toBeLessThanOrEqual(1);
    }
    const mobileIngredientsHeading = await page
      .getByRole('heading', { name: 'Ingredients', exact: true })
      .boundingBox();
    const mobileSubtitle = await readerSummary.boundingBox();
    const mobileControls = await page.locator('.recipe-reader-controls').boundingBox();
    expect(mobileIngredientsHeading).not.toBeNull();
    expect(mobileSubtitle).not.toBeNull();
    expect(mobileControls).not.toBeNull();
    if (mobileIngredientsHeading && mobileSubtitle && mobileControls) {
      expect(mobileSubtitle.y).toBeGreaterThanOrEqual(
        mobileIngredientsHeading.y + mobileIngredientsHeading.height,
      );
      expect(mobileControls.y).toBeGreaterThanOrEqual(mobileSubtitle.y + mobileSubtitle.height);
    }
    const mobileCellSpacing = await table
      .locator('tbody tr')
      .first()
      .evaluate((row) => {
        const nameCell = row.querySelector('th[scope="row"]');
        const amountCell = row.querySelector('td.recipe-ingredient-column-amount-mobile');
        const preparationCell = row.querySelector('td.recipe-ingredient-column-preparation');
        if (
          !(nameCell instanceof HTMLElement) ||
          !(amountCell instanceof HTMLElement) ||
          !(preparationCell instanceof HTMLElement)
        ) {
          throw new Error('Expected the mobile ingredient, amount, and preparation cells.');
        }
        const nameStyle = getComputedStyle(nameCell);
        const amountStyle = getComputedStyle(amountCell);
        const preparationStyle = getComputedStyle(preparationCell);
        return {
          left: Number.parseFloat(nameStyle.paddingLeft),
          internalGap: Number.parseFloat(amountStyle.paddingRight),
          right: Number.parseFloat(preparationStyle.paddingRight),
          alignment: amountStyle.textAlign,
          preparationAlignment: preparationStyle.textAlign,
        };
      });
    expect(mobileCellSpacing.left).toBe(0);
    expect(mobileCellSpacing.internalGap).toBeGreaterThanOrEqual(8);
    expect(mobileCellSpacing.right).toBe(0);
    expect(mobileCellSpacing.alignment).toBe('left');
    expect(mobileCellSpacing.preparationAlignment).toBe('center');
    const mobileLongName = await table
      .locator('tbody th[scope="row"] .recipe-reader-table-name')
      .first()
      .evaluate((name) => {
        const cell = name.closest('th');
        const ingredientTable = name.closest('table');
        if (!(cell instanceof HTMLElement) || !(ingredientTable instanceof HTMLTableElement)) {
          throw new Error('Expected the mobile ingredient name cell and table.');
        }
        const originalName = name.textContent ?? '';
        const originalHeight = cell.getBoundingClientRect().height;
        name.textContent = `${originalName} ${'unbreakable'.repeat(12)}`;
        const result = {
          cellClientWidth: cell.clientWidth,
          cellScrollWidth: cell.scrollWidth,
          cellHeight: cell.getBoundingClientRect().height,
          originalHeight,
          tableClientWidth: ingredientTable.clientWidth,
          tableScrollWidth: ingredientTable.scrollWidth,
        };
        name.textContent = originalName;
        return result;
      });
    expect(mobileLongName.cellHeight).toBeGreaterThan(mobileLongName.originalHeight);
    expect(mobileLongName.cellScrollWidth).toBeLessThanOrEqual(mobileLongName.cellClientWidth + 1);
    expect(mobileLongName.tableScrollWidth).toBeLessThanOrEqual(
      mobileLongName.tableClientWidth + 1,
    );
    await page.screenshot({
      path: testInfo.outputPath('reader-ingredient-first-mobile.png'),
      fullPage: true,
    });

    const ingredientNames = table.locator('tbody th[scope="row"] .recipe-reader-table-name');
    const sort = page.getByRole('button', { name: /^Sort ingredients:/ });
    const direction = page.locator('.recipe-sort-direction');
    const directionBoundsBefore = await direction.boundingBox();
    const sortBoundsBefore = await sort.boundingBox();
    const presentationBoundsBefore = await presentation.boundingBox();
    expect(directionBoundsBefore).toBeNull();
    await expect(direction).toHaveCSS('display', 'none');
    expect(sortBoundsBefore).not.toBeNull();
    expect(presentationBoundsBefore).not.toBeNull();
    const expectReaderControlsAlignment = async () => {
      const headingMainBounds = await page.locator('.recipe-reader-heading-main').boundingBox();
      const controlsBounds = await page.locator('.recipe-reader-controls').boundingBox();
      expect(headingMainBounds).not.toBeNull();
      expect(controlsBounds).not.toBeNull();
      if (headingMainBounds && controlsBounds) {
        expect(
          Math.abs(
            controlsBounds.x +
              controlsBounds.width -
              (headingMainBounds.x + headingMainBounds.width),
          ),
        ).toBeLessThanOrEqual(1);
      }
    };
    await expectReaderControlsAlignment();
    await expect(sort).toHaveAttribute(
      'title',
      'Sort: Order Entered; next Appears in Instructions',
    );
    await expect(sort).toHaveCSS('width', '36px');
    await expect(sort).toHaveCSS('height', '36px');
    const scaleButton = page.getByRole('button', { name: 'Scale recipe' });
    const sortIcons = new Set<string>();
    sortIcons.add((await sort.locator('svg').getAttribute('class')) ?? '');
    await sort.click();
    await expect(sort).toHaveAttribute('title', 'Sort: Appears in Instructions; next Alphabetical');
    sortIcons.add((await sort.locator('svg').getAttribute('class')) ?? '');
    await expect(ingredientNames).toHaveText(['sugar', 'flour', 'salt']);
    await sort.click();
    await expect(sort).toHaveAttribute('title', 'Sort: Alphabetical; next By Size');
    sortIcons.add((await sort.locator('svg').getAttribute('class')) ?? '');
    await expect(page.locator('.recipe-reader-subtitle')).toHaveText('first, alphabetical');
    await expect(direction).toHaveCSS('visibility', 'visible');
    await expect(sort.locator('svg')).toHaveClass(/lucide-arrow-down-a-z/);
    const directionBoundsAfter = await direction.boundingBox();
    const sortBoundsAfter = await sort.boundingBox();
    const presentationBoundsAfter = await presentation.boundingBox();
    expect(directionBoundsAfter).not.toBeNull();
    expect(sortBoundsAfter).not.toBeNull();
    expect(presentationBoundsAfter).not.toBeNull();
    await expectReaderControlsAlignment();
    if (directionBoundsAfter && sortBoundsAfter && presentationBoundsAfter) {
      expect(directionBoundsAfter.x).toBeLessThan(sortBoundsAfter.x);
      expect(sortBoundsAfter.x).toBeLessThan(presentationBoundsAfter.x);
    }
    await expect(ingredientNames).toHaveText(['flour', 'salt', 'sugar']);
    const ascendingButton = page.getByRole('button', { name: 'Sort ascending' });
    await expect(ascendingButton).toHaveCSS('width', '36px');
    await expect(ascendingButton).toHaveCSS('height', '36px');
    const ascendingIcon = await ascendingButton.locator('svg').getAttribute('class');
    await ascendingButton.click();
    const descendingButton = page.getByRole('button', { name: 'Sort descending' });
    await expect(descendingButton.locator('svg')).not.toHaveClass(ascendingIcon ?? '');
    await expect(ingredientNames).toHaveText(['sugar', 'salt', 'flour']);
    await sort.click();
    await expect(sort).toHaveAttribute('title', 'Sort: By Size; next Order Entered');
    sortIcons.add((await sort.locator('svg').getAttribute('class')) ?? '');
    await expect(sort.locator('svg')).toHaveClass(/lucide-hash/);
    await expect(page.locator('.recipe-reader-subtitle')).toHaveText('first, by size');
    await expectReaderControlsAlignment();
    await sort.click();
    await expect(sort).toHaveAttribute(
      'title',
      'Sort: Order Entered; next Appears in Instructions',
    );
    sortIcons.add((await sort.locator('svg').getAttribute('class')) ?? '');
    expect(sortIcons.size).toBe(4);
    await expect(ingredientNames).toHaveText(['flour', 'salt', 'sugar']);

    const storedRows = await request.get(
      `${config.apiUrl}/rest/v1/recipe_ingredients?select=id,position&recipe_id=eq.${recipeId}&order=position.asc`,
      { headers: { apikey: config.anonKey, Authorization: `Bearer ${user.accessToken}` } },
    );
    expect(await storedRows.json()).toEqual([
      { id: flourId, position: 0 },
      { id: saltId, position: 1 },
      { id: sugarId, position: 2 },
    ]);

    const cookMode = page.getByRole('switch', { name: 'Cook mode' });
    await expect(cookMode).toBeVisible();
    await expect(cookMode.locator('svg.lucide-laptop')).toBeVisible();
    await expect(cookMode.locator('svg.lucide-lock-keyhole')).toBeVisible();
    await expect(cookMode).toHaveCSS('width', '36px');
    await expect(cookMode).toHaveCSS('height', '36px');
    const cookModeBounds = await cookMode.boundingBox();
    const toolbarScaleBounds = await scaleButton.boundingBox();
    const toolbarSortBounds = await sort.boundingBox();
    const toolbarPresentationBounds = await presentation.boundingBox();
    const cookPresentationBounds = await presentation.boundingBox();
    expect(cookModeBounds).not.toBeNull();
    expect(toolbarScaleBounds).not.toBeNull();
    expect(toolbarSortBounds).not.toBeNull();
    expect(toolbarPresentationBounds).not.toBeNull();
    expect(cookPresentationBounds).not.toBeNull();
    if (
      cookModeBounds &&
      toolbarScaleBounds &&
      toolbarSortBounds &&
      toolbarPresentationBounds &&
      cookPresentationBounds
    ) {
      expect(toolbarSortBounds.x + toolbarSortBounds.width).toBeLessThanOrEqual(
        toolbarPresentationBounds.x,
      );
      expect(toolbarPresentationBounds.x + toolbarPresentationBounds.width).toBeLessThanOrEqual(
        toolbarScaleBounds.x,
      );
      expect(toolbarScaleBounds.x + toolbarScaleBounds.width).toBeLessThanOrEqual(cookModeBounds.x);
    }
    await cookMode.click();
    await expect(page.locator('.recipe-reader-subtitle')).toHaveText(
      'first, order entered, screen lock on',
    );
    await expect(page.getByRole('status')).toHaveCount(0);
    await expect(table.locator('thead tr > td[aria-hidden="true"]')).toHaveCount(1);
    await expect(table.getByRole('columnheader')).toHaveCount(3);
    const headerRowHeight = await table
      .locator('thead tr')
      .evaluate((row) => row.getBoundingClientRect().height);
    expect(headerRowHeight).toBeLessThan(48);
    const flourCheck = page.getByRole('checkbox', { name: 'Mark Flour complete' });
    const firstIngredientRow = table
      .locator('tbody tr:not(.recipe-ingredient-set-divider)')
      .first();
    const firstIngredientRowHeight = await firstIngredientRow.evaluate(
      (row) => row.getBoundingClientRect().height,
    );
    expect(firstIngredientRowHeight).toBeLessThan(56);
    const expectLastVisibleCellAtTableEnd = async () => {
      const currentTableBounds = await table.boundingBox();
      const lastVisibleCellRight = await firstIngredientRow.evaluate((row) => {
        if (!(row instanceof HTMLTableRowElement)) {
          throw new Error('Expected an ingredient table row.');
        }
        const visibleCells = Array.from(row.cells).filter(
          (cell) => getComputedStyle(cell).display !== 'none',
        );
        const lastVisibleCell = visibleCells.at(-1);
        if (!lastVisibleCell) {
          throw new Error('Expected a visible ingredient table cell.');
        }
        return lastVisibleCell.getBoundingClientRect().right;
      });
      expect(currentTableBounds).not.toBeNull();
      if (currentTableBounds) {
        expect(
          Math.abs(currentTableBounds.x + currentTableBounds.width - lastVisibleCellRight),
        ).toBeLessThanOrEqual(1);
      }
    };
    await expectLastVisibleCellAtTableEnd();
    await page.setViewportSize({ width: 320, height: 844 });
    await expectLastVisibleCellAtTableEnd();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(firstIngredientRow.locator('th')).toHaveCSS('vertical-align', 'middle');
    await expect(firstIngredientRow.locator('td').last()).toHaveCSS('vertical-align', 'middle');
    await expect(
      firstIngredientRow.locator('td').first().locator('.recipe-cook-checkbox'),
    ).toHaveCount(1);
    await expect(firstIngredientRow.locator('th .recipe-cook-checkbox')).toHaveCount(0);
    const checkboxBounds = await flourCheck.boundingBox();
    expect(checkboxBounds?.width).toBeGreaterThanOrEqual(13);
    expect(checkboxBounds?.width).toBeLessThanOrEqual(14);
    expect(checkboxBounds?.height).toBeGreaterThanOrEqual(13);
    expect(checkboxBounds?.height).toBeLessThanOrEqual(14);
    const checkTarget = page.locator('.recipe-cook-checkbox').first();
    expect((await checkTarget.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    await flourCheck.check();
    await expect(flourCheck).toBeChecked();
    await expect(table.locator('tbody tr').filter({ has: flourCheck })).toHaveAttribute(
      'data-checked',
      'true',
    );
    await page.screenshot({
      path: testInfo.outputPath('reader-cook-mode-mobile.png'),
      fullPage: true,
    });
    const tableTopBeforeWarning = (await table.boundingBox())?.y;
    await cookMode.click();
    await expect(cookMode).toHaveAttribute('aria-checked', 'false');
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: { request: async () => Promise.reject(new Error('blocked')) },
      });
    });
    await cookMode.click();
    const wakeWarning = page.getByRole('status');
    await expect(wakeWarning).toHaveText(
      'Screen may turn off because wake lock could not be acquired.',
    );
    await expect(wakeWarning).toHaveCSS('position', 'absolute');
    const tableTopAfterWarning = (await table.boundingBox())?.y;
    expect(tableTopBeforeWarning).not.toBeUndefined();
    expect(tableTopAfterWarning).toBe(tableTopBeforeWarning);
    const cookAccessibility = await new AxeBuilder({ page }).analyze();
    expect(cookAccessibility.violations).toEqual([]);
    await page.getByRole('button', { name: 'Dismiss screen lock warning' }).click();
    await expect(wakeWarning).toHaveCount(0);
    await page.setViewportSize({ width: 1280, height: 900 });
    const desktopCheckboxBounds = await flourCheck.boundingBox();
    expect(desktopCheckboxBounds?.width).toBeGreaterThanOrEqual(13);
    expect(desktopCheckboxBounds?.width).toBeLessThanOrEqual(14);
    expect(desktopCheckboxBounds?.height).toBeGreaterThanOrEqual(13);
    expect(desktopCheckboxBounds?.height).toBeLessThanOrEqual(14);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath('reader-cook-mode-desktop.png'),
      fullPage: true,
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);

    await page.emulateMedia({ media: 'print' });
    await expect(cookMode).toBeHidden();
    await expect(flourCheck).toBeHidden();
    await expect(table).toBeVisible();
    await expect(table.locator('tbody tr').filter({ hasText: 'flour' })).toHaveCSS(
      'text-decoration-line',
      'none',
    );
  } finally {
    await deleteTestUser(request, user);
  }
});

test('Ingredient-first mobile notes stay readable at a narrow viewport @e2e @a11y', async ({
  page,
  request,
}, testInfo) => {
  const user = await createTestUser(request);
  const config = await getLocalSupabaseConfig();
  const flourId = randomUUID();
  const thymeId = randomUUID();
  const flourSetId = randomUUID();
  const herbSetId = randomUUID();

  try {
    const saved = await request.post(`${config.apiUrl}/rest/v1/rpc/save_recipe_with_makes`, {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${user.accessToken}`,
      },
      data: {
        p_recipe_id: null,
        p_expected_version: null,
        p_name: 'Mobile ingredient note layout',
        p_food_type_id: null,
        p_state: 'want_to_try',
        p_verdict_id: null,
        p_enthusiasm_id: null,
        p_occasion_details: null,
        p_reason: null,
        p_serves: 4,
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
        p_publication_id: null,
        p_publication_page: null,
        p_recipe_url: null,
        p_recipe_relationships: { site_listing: null, pairings: [], references: [] },
        p_tag_ids: [],
        p_ingredient_sets: [
          { id: flourSetId, label: 'Flour base', position: 0 },
          { id: herbSetId, label: 'Herb finish', position: 1 },
        ],
        p_score: null,
        p_makes_quantity: null,
        p_makes_thing: null,
        p_ingredient_rows: [
          {
            recipe_ingredient_id: flourId,
            ingredient_id: null,
            ingredient_set_id: flourSetId,
            ingredient_name: 'Chickpea Flour',
            is_main: true,
            detail: 'whole grain',
            alternate_note: 'or finely milled wheat flour',
            preparation: 'sifted',
            portion_one_ratio: 0.25,
            measurements: [
              {
                measurement_type: 'volume',
                amount_min: 1.5,
                amount_max: null,
                unit_code: 'cup',
                picklist_value_id: null,
              },
            ],
          },
          {
            recipe_ingredient_id: thymeId,
            ingredient_id: null,
            ingredient_set_id: herbSetId,
            ingredient_name: 'Thyme',
            is_main: false,
            detail: 'fresh leaves',
            alternate_note: 'or 1 teaspoon dried thyme',
            preparation: '',
            measurements: [
              {
                measurement_type: 'count',
                amount_min: 2,
                amount_max: null,
                unit_code: null,
                picklist_value_id: null,
              },
            ],
          },
        ],
        p_instruction_steps: [],
      },
    });
    expect(saved.ok(), await saved.text()).toBeTruthy();
    const [{ id: recipeId }] = await saved.json();

    await page.setViewportSize({ width: 342, height: 844 });
    await signIn(page, user.email, user.password);
    await page.goto(`/recipes/${recipeId}`);
    await expect(
      page.getByRole('heading', { name: 'Mobile ingredient note layout' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /^Ingredient view:/ })).toHaveAttribute(
      'title',
      'Ingredient view: Ingredient-first; next Standard',
    );

    const table = page.getByRole('table', { name: 'Recipe ingredients', exact: true });
    const columnCount = await table.locator('colgroup > col').count();
    const setDividerSpans = await table
      .locator('tbody .recipe-ingredient-set-divider > th')
      .evaluateAll((headings) =>
        headings.map((heading) =>
          heading instanceof HTMLTableCellElement ? heading.colSpan : null,
        ),
      );
    expect(setDividerSpans).toEqual([columnCount, columnCount]);
    const noteCell = table
      .locator('tbody th[scope="row"]:has(.recipe-reader-alternative-note)')
      .first();
    const specifics = noteCell.locator('.recipe-reader-specifics');
    const note = noteCell.locator('.recipe-reader-alternative-note');
    await expect(specifics).toHaveText('whole grain');
    await expect(note).toHaveText('or finely milled wheat flour');
    const specificsBounds = await specifics.boundingBox();
    const noteBounds = await note.boundingBox();
    expect(specificsBounds).not.toBeNull();
    expect(noteBounds?.y).toBeGreaterThanOrEqual(
      (specificsBounds?.y ?? 0) + (specificsBounds?.height ?? 0),
    );

    const mobileMetrics = await noteCell.evaluate((cell) => {
      const noteElement = cell.querySelector('.recipe-reader-alternative-note');
      const ingredientTable = cell.closest('table');
      const scrollArea = ingredientTable?.closest('.recipe-ingredient-first-table-scroll');
      if (
        !(noteElement instanceof HTMLElement) ||
        !(ingredientTable instanceof HTMLTableElement) ||
        !(scrollArea instanceof HTMLElement)
      ) {
        throw new Error('Expected the mobile ingredient note, table, and full-width region.');
      }
      return {
        cellWidth: cell.getBoundingClientRect().width,
        noteClientWidth: noteElement.clientWidth,
        noteScrollWidth: noteElement.scrollWidth,
        tableClientWidth: ingredientTable.clientWidth,
        tableScrollWidth: ingredientTable.scrollWidth,
        tableWidth: ingredientTable.getBoundingClientRect().width,
        regionWidth: scrollArea.getBoundingClientRect().width,
        viewportWidth: window.innerWidth,
        mobileQueryMatches: window.matchMedia('(max-width: 760px)').matches,
        computedTableWidth: getComputedStyle(ingredientTable).width,
        computedTableMinWidth: getComputedStyle(ingredientTable).minWidth,
        tableInlineWidth: ingredientTable.style.width,
        parentWidth: ingredientTable.parentElement?.getBoundingClientRect().width,
        parentComputedWidth: ingredientTable.parentElement
          ? getComputedStyle(ingredientTable.parentElement).width
          : null,
        columns: Array.from(ingredientTable.querySelectorAll('col')).map((column) => ({
          className: column.className,
          display: getComputedStyle(column).display,
          visibility: getComputedStyle(column).visibility,
          computedWidth: getComputedStyle(column).width,
          width: column.getBoundingClientRect().width,
        })),
        cells: Array.from(cell.closest('tr')?.cells ?? []).map((rowCell) => ({
          className: rowCell.className,
          display: getComputedStyle(rowCell).display,
          visibility: getComputedStyle(rowCell).visibility,
          width: rowCell.getBoundingClientRect().width,
        })),
        visibleCellWidths: Array.from(cell.closest('tr')?.cells ?? [])
          .filter(
            (rowCell) =>
              getComputedStyle(rowCell).display !== 'none' &&
              getComputedStyle(rowCell).visibility !== 'collapse',
          )
          .map((rowCell) => ({
            className: rowCell.className,
            width: rowCell.getBoundingClientRect().width,
          })),
        ingredientRowHeights: Array.from(
          ingredientTable.querySelectorAll<HTMLTableRowElement>('tbody tr[data-ingredient-stripe]'),
        ).map((row) => ({
          ingredient: row.querySelector('th[scope="row"]')?.textContent?.trim() ?? '',
          height: row.getBoundingClientRect().height,
          cells: Array.from(row.cells).map((rowCell) => ({
            className: rowCell.className,
            visibility: getComputedStyle(rowCell).visibility,
            width: rowCell.getBoundingClientRect().width,
            height: rowCell.getBoundingClientRect().height,
          })),
        })),
      };
    });
    expect(mobileMetrics.cellWidth, JSON.stringify(mobileMetrics)).toBeGreaterThanOrEqual(90);
    expect(
      mobileMetrics.visibleCellWidths.every(({ width }) => width >= 70),
      JSON.stringify(mobileMetrics),
    ).toBe(true);
    expect(mobileMetrics.noteScrollWidth).toBeLessThanOrEqual(mobileMetrics.noteClientWidth + 1);
    expect(mobileMetrics.tableScrollWidth).toBeLessThanOrEqual(mobileMetrics.tableClientWidth + 1);
    expect(
      mobileMetrics.ingredientRowHeights.every(({ height }) => height <= 140),
      JSON.stringify(mobileMetrics.ingredientRowHeights),
    ).toBe(true);
    expect(Math.abs(mobileMetrics.tableWidth - mobileMetrics.regionWidth)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      342,
    );
    const mobileDivideNote = table.locator('.recipe-reader-mobile-divide-note').first();
    const divideLabelBounds = await mobileDivideNote
      .locator('.recipe-ingredient-portion-label')
      .boundingBox();
    const divideValuesBounds = await mobileDivideNote
      .locator('.recipe-ingredient-portion-values')
      .boundingBox();
    expect(divideLabelBounds).not.toBeNull();
    expect(divideValuesBounds?.y).toBeGreaterThanOrEqual(
      (divideLabelBounds?.y ?? 0) + (divideLabelBounds?.height ?? 0),
    );
    await page.screenshot({
      path: testInfo.outputPath('reader-ingredient-first-note-mobile.png'),
      fullPage: true,
    });

    const cookMode = page.getByRole('switch', { name: 'Cook mode' });
    await cookMode.click();
    await expect(cookMode).toHaveAttribute('aria-checked', 'true');
    const cookModeColumnCount = await table.locator('colgroup > col').count();
    const cookModeSetDividerSpans = await table
      .locator('tbody .recipe-ingredient-set-divider > th')
      .evaluateAll((headings) =>
        headings.map((heading) =>
          heading instanceof HTMLTableCellElement ? heading.colSpan : null,
        ),
      );
    expect(cookModeSetDividerSpans).toEqual([cookModeColumnCount, cookModeColumnCount]);
    const cookMetrics = await table.evaluate((ingredientTable) => {
      const firstIngredientRow = ingredientTable.querySelector('tbody tr[data-ingredient-stripe]');
      if (!(firstIngredientRow instanceof HTMLTableRowElement)) {
        throw new Error('Expected an Ingredient-first row in Cook mode.');
      }
      return {
        tableWidth: ingredientTable.getBoundingClientRect().width,
        tableScrollWidth: ingredientTable.scrollWidth,
        regionWidth: ingredientTable
          .closest('.recipe-ingredient-first-table-scroll')
          ?.getBoundingClientRect().width,
        visibleCellWidths: Array.from(firstIngredientRow.cells)
          .filter(
            (rowCell) =>
              getComputedStyle(rowCell).display !== 'none' &&
              getComputedStyle(rowCell).visibility !== 'collapse',
          )
          .map((rowCell) => ({
            className: rowCell.className,
            width: rowCell.getBoundingClientRect().width,
          })),
      };
    });
    expect(cookMetrics.visibleCellWidths.map(({ className }) => className)).toEqual([
      'recipe-cook-checkbox-cell',
      'recipe-ingredient-column-ingredient',
      'recipe-ingredient-column-amount-mobile',
      'recipe-ingredient-column-preparation',
    ]);
    expect(cookMetrics.visibleCellWidths[0]?.width).toBeGreaterThanOrEqual(20);
    expect(cookMetrics.visibleCellWidths.slice(1).every(({ width }) => width >= 70)).toBe(true);
    expect(cookMetrics.tableScrollWidth).toBeLessThanOrEqual(cookMetrics.tableWidth + 1);
    expect(Math.abs(cookMetrics.tableWidth - (cookMetrics.regionWidth ?? 0))).toBeLessThanOrEqual(
      1,
    );

    await page.setViewportSize({ width: 1280, height: 900 });
    const desktopColumnCount = await table.locator('colgroup > col').count();
    const desktopSetDividerSpans = await table
      .locator('tbody .recipe-ingredient-set-divider > th')
      .evaluateAll((headings) =>
        headings.map((heading) =>
          heading instanceof HTMLTableCellElement ? heading.colSpan : null,
        ),
      );
    expect(desktopSetDividerSpans).toEqual([desktopColumnCount, desktopColumnCount]);
    const desktopMetrics = await table.evaluate((ingredientTable) => ({
      tableClientWidth: ingredientTable.clientWidth,
      tableScrollWidth: ingredientTable.scrollWidth,
      pageWidth: document.documentElement.scrollWidth,
    }));
    expect(desktopMetrics.tableScrollWidth).toBeLessThanOrEqual(
      desktopMetrics.tableClientWidth + 1,
    );
    expect(desktopMetrics.pageWidth).toBeLessThanOrEqual(1280);
  } finally {
    await deleteTestUser(request, user);
  }
});

test('owners can create typed tags in the recipe editor and author unordered instruction lists @e2e @a11y', async ({
  page,
  request,
}) => {
  const user = await createTestUser(request);

  try {
    await signIn(page, user.email, user.password);
    await page.goto('/recipes/new');
    await page.getByLabel('Name').fill('DLC 25 editor workflow recipe');

    const tagGroup = page.getByRole('group', { name: 'Tags' });
    const foodTypeTrigger = tagGroup.getByRole('button', { name: 'Add Food Type' });
    const foodOptions = page.getByRole('listbox', { name: 'Food Type options' });
    await foodTypeTrigger.click();
    const foodSearch = page.getByRole('combobox', { name: 'Search Food Type' });
    await foodSearch.fill('Unconfirmed food type');
    await expect(foodOptions.getByRole('option', { name: /Add.*to Food Type/u })).toBeVisible();
    const viewport = page.viewportSize();
    const foodTypeMenuBounds = await foodOptions.boundingBox();
    expect(viewport).not.toBeNull();
    expect(foodTypeMenuBounds?.x).toBeGreaterThanOrEqual(0);
    expect((foodTypeMenuBounds?.x ?? 0) + (foodTypeMenuBounds?.width ?? 0)).toBeLessThanOrEqual(
      viewport?.width ?? 0,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await foodSearch.press('Escape');
    await expect(foodOptions).toBeHidden();
    await expect(foodTypeTrigger).toBeFocused();

    await foodTypeTrigger.click();
    await foodSearch.fill('  Savory   Galette  ');
    await foodOptions.getByRole('option', { name: /Add.*Savory Galette.*to Food Type/u }).click();
    await expect(tagGroup.getByRole('button', { name: 'Remove Savory Galette' })).toBeVisible();
    await expect(page).toHaveURL(/\/recipes\/new$/);
    await tagGroup.getByRole('button', { name: 'Remove Savory Galette' }).click();
    await foodTypeTrigger.click();
    await foodSearch.fill('  savory   GALETTE  ');
    await expect(
      foodOptions.getByRole('option', { name: 'Savory Galette', exact: true }),
    ).toBeVisible();
    await expect(foodOptions.getByRole('option', { name: /Add.*to Food Type/u })).toHaveCount(0);
    await foodOptions.getByRole('option', { name: 'Savory Galette', exact: true }).click();

    await page.getByRole('button', { name: 'Equipment: Select' }).click();
    const equipmentMenu = page.getByRole('group', { name: 'Equipment options' });
    const equipmentSearch = equipmentMenu.getByRole('textbox', { name: 'Search Equipment' });
    await equipmentSearch.fill('Carbon steel wok');
    const equipmentMenuBounds = await equipmentMenu.boundingBox();
    expect(equipmentMenuBounds?.x).toBeGreaterThanOrEqual(0);
    expect((equipmentMenuBounds?.x ?? 0) + (equipmentMenuBounds?.width ?? 0)).toBeLessThanOrEqual(
      viewport?.width ?? 0,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await equipmentMenu.getByRole('button', { name: /Add.*Carbon steel wok/u }).click();
    const wokOption = equipmentMenu.getByRole('button', { name: 'Carbon steel wok', exact: true });
    await expect(wokOption).toHaveAttribute('aria-pressed', 'true');
    await equipmentSearch.fill('  carbon   STEEL wok ');
    await expect(
      equipmentMenu.getByRole('button', { name: 'Carbon steel wok', exact: true }),
    ).toHaveCount(1);
    await expect(
      equipmentMenu.getByRole('button', { name: /Add.*carbon.*STEEL wok/u }),
    ).toHaveCount(0);
    await wokOption.click();
    await expect(wokOption).toHaveAttribute('aria-pressed', 'false');
    await wokOption.click();
    await expect(wokOption).toHaveAttribute('aria-pressed', 'true');
    const openMenuA11y = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(openMenuA11y.violations).toEqual([]);
    await page.keyboard.press('Escape');

    for (const [setName, tagName] of [
      ['Meal Type', 'Late night'],
      ['Cuisine', 'Peruvian Nikkei'],
    ]) {
      await tagGroup.getByRole('button', { name: `Add ${setName}` }).click();
      const setSearch = page.getByRole('combobox', { name: `Search ${setName}` });
      const setOptions = page.getByRole('listbox', { name: `${setName} options` });
      await setSearch.fill(tagName);
      await setOptions.getByRole('option', { name: /Add.*to/u }).click();
      await expect(tagGroup.getByRole('button', { name: `Remove ${tagName}` })).toBeVisible();
    }

    const instructionDraft = page.getByPlaceholder('Add instruction…');
    await instructionDraft.click();
    await instructionDraft.pressSequentially('Prep the aromatics:');
    const firstStep = page.getByRole('textbox', { name: 'Instruction step 1' });
    await firstStep.press('Shift+Enter');
    await firstStep.pressSequentially('- Mince #garlic');
    const suggestions = page.getByRole('listbox', { name: 'Ingredient suggestions' });
    await expect(
      suggestions.getByRole('option', { name: 'Create ingredient “garlic”' }),
    ).toBeVisible();
    await firstStep.press('Enter');
    await expect(firstStep).toHaveValue(/- Mince #garlic/);
    await firstStep.press('Enter');
    await expect(page.locator('.recipe-instruction-edit-step')).toHaveCount(2);
    await expect(firstStep).toHaveValue(/Prep the aromatics:\n- Mince #garlic\n- $/);
    await firstStep.pressSequentially('Dice **onion**');
    await firstStep.press('Enter');
    await expect(firstStep).toHaveValue(
      /Prep the aromatics:\n- Mince #garlic\n- Dice \*\*onion\*\*\n- $/,
    );
    await firstStep.press('Enter');
    await expect(firstStep).toHaveValue(
      /Prep the aromatics:\n- Mince #garlic\n- Dice \*\*onion\*\*\n$/,
    );

    await expect(page).toHaveURL(/\/recipes\/new$/);
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(
      page.getByRole('heading', { name: 'DLC 25 editor workflow recipe' }),
    ).toBeVisible();
    await expect(page).toHaveTitle('Recipe Box - DLC 25 editor workflow recipe');
    await expect(page.locator('.recipe-metadata').first()).toContainText('carbon steel wok');
    await expect(page.locator('.recipe-detail-classification')).toHaveCount(0);
    const savedTags = page.getByRole('list', { name: 'Tags' });
    await expect(savedTags.getByRole('listitem')).toContainText([
      'Late night',
      'Peruvian Nikkei',
      'Savory Galette',
    ]);

    const stepItem = page.locator('.recipe-instruction-list > li').first();
    await expect(stepItem.locator('p')).toHaveText('Prep the aromatics:');
    const unorderedList = stepItem.locator('ul');
    await expect(unorderedList).toBeVisible();
    await expect(unorderedList).toHaveCSS('list-style-type', 'disc');
    expect(
      await unorderedList.evaluate((element) =>
        Number.parseFloat(getComputedStyle(element).paddingLeft),
      ),
    ).toBeGreaterThanOrEqual(16);
    await expect(unorderedList.locator('li')).toHaveCount(2);
    await expect(unorderedList.locator('li').nth(0)).toContainText('Mince garlic');
    await expect(unorderedList.locator('li').nth(1).locator('strong')).toHaveText('onion');

    await page.getByRole('link', { name: 'Edit' }).click();
    const editTags = page.getByRole('group', { name: 'Tags' });
    await expect(editTags.getByRole('button', { name: 'Remove Savory Galette' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Equipment:.*Carbon steel wok/ })).toBeVisible();
    await expect(editTags.getByRole('button', { name: 'Remove Late night' })).toBeVisible();
    await expect(editTags.getByRole('button', { name: 'Remove Peruvian Nikkei' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Instruction step 1' })).toHaveValue(
      /Prep the aromatics:\n- Mince #garlic\n- Dice \*\*onion\*\*$/,
    );
  } finally {
    await deleteTestUser(request, user);
  }
});
