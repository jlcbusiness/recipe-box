import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const migrationName = '20270120000000_typed_classification_tags.sql';
const repositoryRoot = process.cwd();
const temporaryRoot = await mkdtemp(join(tmpdir(), 'recipe-box-typed-tags-migration-'));
const projectDirectory = join(temporaryRoot, 'project');
const supabaseDirectory = join(projectDirectory, 'supabase');
const projectId = `recipe-box-typed-tags-${randomUUID().slice(0, 8)}`;
const supabaseCommand = resolve(
  repositoryRoot,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'supabase.cmd' : 'supabase',
);
let startAttempted = false;

function runSupabase(args, captureOutput = false) {
  const result = spawnSync(supabaseCommand, [...args, '--workdir', projectDirectory], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 16 * 1024 * 1024,
  });
  const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
  if (result.error || result.status !== 0) {
    const failure = result.error?.message ?? `exit code ${result.status}`;
    throw new Error(`supabase ${args[0]} failed (${failure})${output ? `:\n${output}` : '.'}`);
  }
  return captureOutput ? result.stdout : output;
}

function canBind(port) {
  return new Promise((resolvePort) => {
    const server = createServer();
    server.once('error', () => resolvePort(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolvePort(true)));
  });
}

async function findPortOffset(ports) {
  const firstOffset = 1000 + (process.pid % 2000);
  for (let offset = firstOffset; offset <= 6000; offset += 100) {
    if (Math.max(...ports) + offset > 65535) break;
    if ((await Promise.all(ports.map((port) => canBind(port + offset)))).every(Boolean)) {
      return offset;
    }
  }
  throw new Error('Could not find an available port range for the isolated Supabase project.');
}

async function configureTemporaryProject() {
  const sourceMigrationsDirectory = resolve(repositoryRoot, 'supabase/migrations');
  const migrationFiles = [...(await readdir(sourceMigrationsDirectory))]
    .filter((name) => name.endsWith('.sql'))
    .sort();
  const targetIndex = migrationFiles.indexOf(migrationName);
  if (targetIndex < 1) throw new Error(`Could not find ${migrationName}.`);

  let config = await readFile(resolve(repositoryRoot, 'supabase/config.toml'), 'utf8');
  const ports = [...config.matchAll(/^\s*(?:port|shadow_port)\s*=\s*(\d+)\s*$/gm)].map((match) =>
    Number(match[1]),
  );
  const offset = await findPortOffset(ports);
  config = config
    .replace(/^project_id\s*=\s*"[^"]+"/m, `project_id = "${projectId}"`)
    .replace(
      /^(\s*port\s*=\s*)(\d+)(\s*)$/gm,
      (_line, prefix, port, suffix) => `${prefix}${Number(port) + offset}${suffix}`,
    )
    .replace(/(\[db\.seed\]\s*enabled\s*=\s*)true/, '$1false');

  await mkdir(join(supabaseDirectory, 'migrations'), { recursive: true });
  for (const migration of migrationFiles.slice(0, targetIndex)) {
    await cp(
      join(sourceMigrationsDirectory, migration),
      join(supabaseDirectory, 'migrations', migration),
    );
  }
  await cp(resolve(repositoryRoot, 'supabase/templates'), join(supabaseDirectory, 'templates'), {
    recursive: true,
  });
  await cp(resolve(repositoryRoot, 'supabase/seed.sql'), join(supabaseDirectory, 'seed.sql'));
  await cp(resolve(repositoryRoot, 'supabase/tests'), join(supabaseDirectory, 'tests'), {
    recursive: true,
  });
  await writeFile(join(supabaseDirectory, 'config.toml'), config);
  return { migrationFiles, targetIndex, sourceMigrationsDirectory };
}

function getSupabaseCredentials() {
  const values = new Map(
    runSupabase(['status', '--output', 'env'], true)
      .split(/\r?\n/)
      .flatMap((line) => {
        const separator = line.indexOf('=');
        return separator < 0
          ? []
          : [[line.slice(0, separator), line.slice(separator + 1).replace(/^"|"$/g, '')]];
      }),
  );
  const apiUrl = values.get('API_URL');
  const anonKey = values.get('ANON_KEY');
  const serviceRoleKey = values.get('SERVICE_ROLE_KEY');
  if (!apiUrl || !anonKey || !serviceRoleKey) {
    throw new Error('Could not read credentials for the isolated Supabase project.');
  }
  return { apiUrl, anonKey, serviceRoleKey };
}

function headers(anonKey, token) {
  return { apikey: anonKey, Authorization: `Bearer ${token}` };
}

async function apiJson(url, { requestHeaders = {}, body, method = 'GET' } = {}) {
  const response = await fetch(url, {
    method,
    headers:
      body === undefined
        ? requestHeaders
        : { ...requestHeaders, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${method} ${new URL(url).pathname} failed (${response.status}): ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

async function apiAttempt(url, { requestHeaders = {}, body, method = 'GET' } = {}) {
  const response = await fetch(url, {
    method,
    headers:
      body === undefined
        ? requestHeaders
        : { ...requestHeaders, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, text: await response.text() };
}

async function createOwner(apiUrl, anonKey) {
  const result = await apiJson(`${apiUrl}/auth/v1/signup`, {
    method: 'POST',
    requestHeaders: { apikey: anonKey },
    body: {
      email: `typed-tags-${randomUUID()}@example.test`,
      password: `Typed-tags-${randomUUID()}-42`,
    },
  });
  if (!result.user?.id || !result.access_token) {
    throw new Error('Local Auth did not return a test user and access token.');
  }
  return { id: result.user.id, accessToken: result.access_token };
}

async function selectRows(apiUrl, serviceRoleKey, table, query) {
  return apiJson(`${apiUrl}/rest/v1/${table}?${query}`, {
    requestHeaders: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
  });
}

async function insertRows(apiUrl, serviceRoleKey, table, rows) {
  return apiJson(`${apiUrl}/rest/v1/${table}`, {
    method: 'POST',
    requestHeaders: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      Prefer: 'return=representation',
    },
    body: rows,
  });
}

async function rpc(apiUrl, anonKey, owner, name, body) {
  return apiJson(`${apiUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    requestHeaders: headers(anonKey, owner.accessToken),
    body,
  });
}

function recipePayload(name, foodTypeId, mealTypeIds, cuisineIds) {
  return {
    p_recipe_id: null,
    p_expected_version: null,
    p_name: name,
    p_food_type_id: foodTypeId,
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
    p_meal_type_ids: mealTypeIds,
    p_cuisine_ids: cuisineIds,
    p_equipment_ids: [],
    p_ingredient_rows: [],
    p_instruction_steps: [],
    p_publication_id: null,
    p_publication_page: null,
    p_recipe_url: null,
    p_recipe_relationships: { site_listing: null, pairings: [], references: [] },
    p_tag_ids: [],
  };
}

function recipeAuthorPayload(name, tagIds) {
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
    p_notes_markdown: '',
    p_meal_type_ids: [],
    p_cuisine_ids: [],
    p_equipment_ids: [],
    p_ingredient_rows: [],
    p_instruction_steps: [],
    p_publication_id: null,
    p_publication_page: null,
    p_recipe_url: null,
    p_recipe_relationships: { site_listing: null, pairings: [], references: [] },
    p_tag_ids: tagIds,
    p_ingredient_sets: [{ id: randomUUID(), label: 'Main', position: 0 }],
    p_score: null,
    p_makes_quantity: null,
    p_makes_thing: null,
    p_nutrition_overrides: {},
    p_time_entries: [],
    p_prep_ahead_markdown: '',
    p_author_override: null,
  };
}

async function createRecipe(apiUrl, anonKey, owner, name, payload) {
  const [recipe] = await rpc(apiUrl, anonKey, owner, 'save_recipe_with_relationships', payload);
  if (!recipe?.id) throw new Error(`Could not create fixture recipe ${name}.`);
  return recipe.id;
}

async function saveRecipeWithAuthor(apiUrl, anonKey, owner, payload) {
  const [recipe] = await rpc(apiUrl, anonKey, owner, 'save_recipe_with_author', payload);
  if (!recipe?.id || !Number.isInteger(recipe.version)) {
    throw new Error('The application recipe save RPC did not return a saved recipe version.');
  }
  return recipe;
}

async function main() {
  const { migrationFiles, targetIndex, sourceMigrationsDirectory } =
    await configureTemporaryProject();
  startAttempted = true;
  runSupabase(['start', '--yes']);
  runSupabase(['migration', 'up']);

  const { apiUrl, anonKey, serviceRoleKey } = getSupabaseCredentials();
  const owner = await createOwner(apiUrl, anonKey);
  const picklists = await selectRows(
    apiUrl,
    serviceRoleKey,
    'recipe_picklist_values',
    `select=id,value,category&account_id=eq.${owner.id}&category=in.(food_type,meal_type,cuisine)`,
  );
  const foodSauce = picklists.find(
    (value) => value.category === 'food_type' && value.value === 'Sauce',
  );
  const mealSauce = picklists.find(
    (value) => value.category === 'meal_type' && value.value === 'Sauce',
  );
  assert.ok(foodSauce && mealSauce, 'the legacy food and meal catalogs contain Sauce');

  const [cuisineSauce, cuisineBlend] = await insertRows(
    apiUrl,
    serviceRoleKey,
    'recipe_picklist_values',
    [
      {
        account_id: owner.id,
        category: 'cuisine',
        value: 'Sauce',
        sort_order: 100,
      },
      {
        account_id: owner.id,
        category: 'cuisine',
        value: 'Existing Blend',
        sort_order: 101,
      },
      {
        account_id: owner.id,
        category: 'cuisine',
        value: 'Next Blend',
        sort_order: 102,
      },
    ],
  );

  const [existingBlend, spacedTag, compactTag] = await insertRows(apiUrl, serviceRoleKey, 'tags', [
    { account_id: owner.id, name: '  Existing   Blend  ' },
    { account_id: owner.id, name: 'Double   Space' },
    { account_id: owner.id, name: 'Double Space' },
  ]);
  const recipeOneId = await createRecipe(
    apiUrl,
    anonKey,
    owner,
    'Typed migration collision',
    recipePayload(
      'Typed migration collision',
      foodSauce.id,
      [mealSauce.id],
      [cuisineSauce.id, cuisineBlend.id],
    ),
  );
  const recipeTwoId = await createRecipe(
    apiUrl,
    anonKey,
    owner,
    'Whitespace duplicate assignment',
    recipePayload(
      'Whitespace duplicate assignment',
      foodSauce.id,
      [mealSauce.id],
      [cuisineBlend.id],
    ),
  );
  await rpc(apiUrl, anonKey, owner, 'trash_recipe', {
    p_recipe_id: recipeTwoId,
    p_expected_version: 1,
  });
  const publicationId = await rpc(apiUrl, anonKey, owner, 'create_publication', {
    p_name: 'Typed migration publication',
    p_publication_type: 'book',
    p_author: null,
    p_edition: null,
    p_isbn: null,
    p_retailer_url: null,
    p_issue: null,
    p_site_url: null,
    p_tag_ids: [],
  });
  if (typeof publicationId !== 'string') {
    throw new Error('Could not create fixture publication.');
  }

  const recipeOneHistoryBefore = await selectRows(
    apiUrl,
    serviceRoleKey,
    'recipe_history',
    `select=id,event_type,before_data,after_data&account_id=eq.${owner.id}&record_id=eq.${recipeOneId}&order=created_at.asc,id.asc`,
  );
  const recipeTwoHistoryBefore = await selectRows(
    apiUrl,
    serviceRoleKey,
    'recipe_history',
    `select=id,event_type,before_data,after_data&account_id=eq.${owner.id}&record_id=eq.${recipeTwoId}&order=created_at.asc,id.asc`,
  );

  await insertRows(apiUrl, serviceRoleKey, 'recipe_tags', [
    { account_id: owner.id, recipe_id: recipeOneId, tag_id: existingBlend.id },
    { account_id: owner.id, recipe_id: recipeOneId, tag_id: spacedTag.id },
    { account_id: owner.id, recipe_id: recipeTwoId, tag_id: compactTag.id },
  ]);
  await insertRows(apiUrl, serviceRoleKey, 'publication_tags', [
    { account_id: owner.id, publication_id: publicationId, tag_id: existingBlend.id },
    { account_id: owner.id, publication_id: publicationId, tag_id: compactTag.id },
  ]);

  for (const migration of migrationFiles.slice(targetIndex)) {
    await cp(
      join(sourceMigrationsDirectory, migration),
      join(supabaseDirectory, 'migrations', migration),
    );
  }
  runSupabase(['migration', 'up']);

  const legacyRecipeColumn = await apiAttempt(
    `${apiUrl}/rest/v1/recipes?select=food_type_id&limit=1`,
    {
      requestHeaders: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
    },
  );
  assert.equal(legacyRecipeColumn.status, 400, 'the Food Type recipe column is removed');
  const legacyPicklistValues = await selectRows(
    apiUrl,
    serviceRoleKey,
    'recipe_picklist_values',
    `select=id&account_id=eq.${owner.id}&category=in.(food_type,meal_type,cuisine)`,
  );
  assert.deepEqual(legacyPicklistValues, [], 'classification values are removed from picklists');
  const legacyPicklistAssignments = await selectRows(
    apiUrl,
    serviceRoleKey,
    'recipe_picklist_assignments',
    `select=recipe_id&account_id=eq.${owner.id}&category=in.(food_type,meal_type,cuisine)`,
  );
  assert.deepEqual(
    legacyPicklistAssignments,
    [],
    'classification assignments are removed after conversion to tags',
  );
  const legacyPicklistRevisions = await selectRows(
    apiUrl,
    serviceRoleKey,
    'recipe_picklist_revisions',
    `select=category&account_id=eq.${owner.id}&category=in.(food_type,meal_type,cuisine)`,
  );
  assert.deepEqual(legacyPicklistRevisions, [], 'classification picklist revisions are removed');
  const rejectedLegacyRecipeWrite = await apiAttempt(
    `${apiUrl}/rest/v1/rpc/save_recipe_with_relationships`,
    {
      method: 'POST',
      requestHeaders: headers(anonKey, owner.accessToken),
      body: recipePayload(
        'Rejected legacy classification write',
        foodSauce.id,
        [mealSauce.id],
        [cuisineBlend.id],
      ),
    },
  );
  assert.equal(rejectedLegacyRecipeWrite.status, 400);
  assert.match(rejectedLegacyRecipeWrite.text, /must be supplied as tags/i);

  const tags = await selectRows(
    apiUrl,
    serviceRoleKey,
    'tags',
    `select=id,name,tag_type,color_key,sort_order&account_id=eq.${owner.id}`,
  );
  const sauces = tags.filter((tag) => tag.name.toLocaleLowerCase() === 'sauce');
  assert.equal(sauces.length, 1, 'same-named legacy values collapse to one tag');
  assert.equal(sauces[0].tag_type, 'food_type', 'Food Type wins the collision');
  const typedBlend = tags.find((tag) => tag.id === existingBlend.id);
  assert.ok(typedBlend, 'the existing tag is retained when it joins a set');
  assert.equal(typedBlend.color_key, 'powder_blue', 'migrated set tags adopt their shared color');
  const nextBlend = tags.find((tag) => tag.name === 'Next Blend');
  assert.ok(nextBlend, 'a later legacy picklist value is imported as a tag');
  assert.ok(
    typedBlend.sort_order < nextBlend.sort_order,
    'legacy picklist ordering is preserved when existing tags join a set',
  );

  const recipeOneAssignments = await selectRows(
    apiUrl,
    serviceRoleKey,
    'recipe_tags',
    `select=tag_id&account_id=eq.${owner.id}&recipe_id=eq.${recipeOneId}`,
  );
  const recipeOneTags = tags.filter((tag) =>
    recipeOneAssignments.some(({ tag_id }) => tag_id === tag.id),
  );
  assert.equal(
    recipeOneTags.filter((tag) => tag.name.toLocaleLowerCase() === 'sauce').length,
    1,
    'Food Type, Meal Type, and Cuisine assignments deduplicate on the recipe',
  );
  assert.ok(
    recipeOneTags.some((tag) => tag.id === existingBlend.id && tag.tag_type === 'cuisine'),
    'an existing ordinary tag is reused and acquires the winning set',
  );

  const normalizedTags = tags.filter((tag) => tag.name === 'Double Space');
  assert.equal(normalizedTags.length, 1, 'whitespace-equivalent existing tags are consolidated');
  const normalizedTagId = normalizedTags[0].id;
  const recipeTwoAssignments = await selectRows(
    apiUrl,
    serviceRoleKey,
    'recipe_tags',
    `select=tag_id&account_id=eq.${owner.id}&recipe_id=eq.${recipeTwoId}`,
  );
  assert.ok(
    recipeTwoAssignments.some(({ tag_id }) => tag_id === normalizedTagId),
    'recipe assignments survive tag consolidation',
  );
  assert.ok(
    recipeOneAssignments.some(({ tag_id }) => tag_id === normalizedTagId),
    'assignments from the other duplicate tag converge on the same survivor',
  );
  const [trashedRecipe] = await selectRows(
    apiUrl,
    serviceRoleKey,
    'recipes',
    `select=trashed_at&account_id=eq.${owner.id}&id=eq.${recipeTwoId}`,
  );
  assert.ok(trashedRecipe.trashed_at, 'the converted recipe remains trashed');
  const trashedRecipeAssignments = await selectRows(
    apiUrl,
    serviceRoleKey,
    'recipe_tags',
    `select=tag_id&account_id=eq.${owner.id}&recipe_id=eq.${recipeTwoId}`,
  );
  assert.ok(
    sauces.some(({ id }) => trashedRecipeAssignments.some(({ tag_id }) => tag_id === id)),
    'typed tag assignments survive on trashed recipes',
  );

  const publicationAssignments = await selectRows(
    apiUrl,
    serviceRoleKey,
    'publication_tags',
    `select=tag_id&account_id=eq.${owner.id}&publication_id=eq.${publicationId}`,
  );
  assert.ok(
    publicationAssignments.some(({ tag_id }) => tag_id === existingBlend.id),
    'publication assignments survive ordinary-tag reuse',
  );
  assert.ok(
    publicationAssignments.some(({ tag_id }) => tag_id === normalizedTagId),
    'publication assignments survive tag consolidation',
  );
  assert.deepEqual(
    await selectRows(
      apiUrl,
      serviceRoleKey,
      'recipe_history',
      `select=id,event_type,before_data,after_data&account_id=eq.${owner.id}&record_id=eq.${recipeOneId}&order=created_at.asc,id.asc`,
    ),
    recipeOneHistoryBefore,
    'migration leaves existing recipe history unchanged',
  );
  assert.deepEqual(
    await selectRows(
      apiUrl,
      serviceRoleKey,
      'recipe_history',
      `select=id,event_type,before_data,after_data&account_id=eq.${owner.id}&record_id=eq.${recipeTwoId}&order=created_at.asc,id.asc`,
    ),
    recipeTwoHistoryBefore,
    'migration leaves unrelated history unchanged',
  );

  const ownerPreferences = await selectRows(
    apiUrl,
    serviceRoleKey,
    'tag_set_preferences',
    `select=tag_type,color_key&account_id=eq.${owner.id}&order=tag_type`,
  );
  assert.deepEqual(ownerPreferences, [
    { tag_type: 'cuisine', color_key: 'powder_blue' },
    { tag_type: 'food_type', color_key: 'peach' },
    { tag_type: 'meal_type', color_key: 'seafoam' },
  ]);
  const [catalogRevision] = await selectRows(
    apiUrl,
    serviceRoleKey,
    'tag_catalog_revisions',
    `select=revision&account_id=eq.${owner.id}`,
  );
  assert.ok(catalogRevision.revision > 1, 'migration advances the tag catalog revision');

  const duplicateNormalizedTag = await apiAttempt(`${apiUrl}/rest/v1/tags`, {
    method: 'POST',
    requestHeaders: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      Prefer: 'return=minimal',
    },
    body: { account_id: owner.id, name: '\tDouble    Space  ' },
  });
  assert.equal(duplicateNormalizedTag.status, 409, 'collapsed whitespace prevents duplicate tags');

  const invalidTypeTag = await apiAttempt(`${apiUrl}/rest/v1/tags`, {
    method: 'POST',
    requestHeaders: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      Prefer: 'return=minimal',
    },
    body: { account_id: owner.id, name: 'Invalid set type', tag_type: 'none' },
  });
  assert.equal(invalidTypeTag.status, 400, 'tag types are restricted to the supported values');

  const typedHistoryRecipe = await saveRecipeWithAuthor(
    apiUrl,
    anonKey,
    owner,
    recipeAuthorPayload('Typed-tag recipe history', [sauces[0].id]),
  );
  const typedHistoryRecipeId = typedHistoryRecipe.id;
  const directRecipeSnapshot = runSupabase(
    [
      'db',
      'query',
      `with auth_claim as materialized (select set_config('request.jwt.claim.sub', '${owner.id}', true)) select private.recipe_tag_snapshot('${owner.id}'::uuid, '${typedHistoryRecipeId}'::uuid) from auth_claim`,
    ],
    true,
  );
  assert.ok(directRecipeSnapshot.includes('"tag_type"'), directRecipeSnapshot);
  const typedRecipeHistory = await selectRows(
    apiUrl,
    serviceRoleKey,
    'recipe_history',
    `select=after_data&account_id=eq.${owner.id}&record_id=eq.${typedHistoryRecipeId}&event_type=eq.recipe.created`,
  );
  assert.deepEqual(typedRecipeHistory[0]?.after_data?.tags, [
    {
      id: sauces[0].id,
      name: 'Sauce',
      color_key: sauces[0].color_key,
      tag_type: 'food_type',
    },
  ]);
  const updatedTypedHistoryRecipe = await saveRecipeWithAuthor(apiUrl, anonKey, owner, {
    ...recipeAuthorPayload('Updated typed-tag recipe history', [existingBlend.id]),
    p_recipe_id: typedHistoryRecipeId,
    p_expected_version: typedHistoryRecipe.version,
  });
  assert.equal(updatedTypedHistoryRecipe.version, typedHistoryRecipe.version + 1);
  const typedRecipeUpdateHistory = await selectRows(
    apiUrl,
    serviceRoleKey,
    'recipe_history',
    `select=before_data,after_data&account_id=eq.${owner.id}&record_id=eq.${typedHistoryRecipeId}&event_type=eq.recipe.updated`,
  );
  assert.deepEqual(typedRecipeUpdateHistory[0]?.before_data?.tags, [
    {
      id: sauces[0].id,
      name: 'Sauce',
      color_key: sauces[0].color_key,
      tag_type: 'food_type',
    },
  ]);
  assert.deepEqual(typedRecipeUpdateHistory[0]?.after_data?.tags, [
    {
      id: existingBlend.id,
      name: 'Existing Blend',
      color_key: typedBlend.color_key,
      tag_type: 'cuisine',
    },
  ]);

  const typedPublicationId = await rpc(apiUrl, anonKey, owner, 'create_publication', {
    p_name: 'Typed-tag publication history',
    p_publication_type: 'book',
    p_author: null,
    p_edition: null,
    p_isbn: null,
    p_retailer_url: null,
    p_issue: null,
    p_site_url: null,
    p_tag_ids: [sauces[0].id],
  });
  assert.equal(typeof typedPublicationId, 'string');
  const typedPublicationHistory = await selectRows(
    apiUrl,
    serviceRoleKey,
    'publication_history',
    `select=after_data&account_id=eq.${owner.id}&record_id=eq.${typedPublicationId}&event_type=eq.publication.created`,
  );
  assert.deepEqual(typedPublicationHistory[0]?.after_data?.tags, [
    {
      id: sauces[0].id,
      name: 'Sauce',
      color_key: sauces[0].color_key,
      tag_type: 'food_type',
    },
  ]);
  const [typedPublication] = await selectRows(
    apiUrl,
    serviceRoleKey,
    'publications',
    `select=id,version&account_id=eq.${owner.id}&id=eq.${typedPublicationId}`,
  );
  const [updatedPublication] = await rpc(apiUrl, anonKey, owner, 'update_publication', {
    p_publication_id: typedPublicationId,
    p_expected_version: typedPublication.version,
    p_name: 'Typed-tag publication history',
    p_author: null,
    p_edition: null,
    p_isbn: null,
    p_retailer_url: null,
    p_site_url: null,
    p_tag_ids: [existingBlend.id],
  });
  assert.equal(updatedPublication.version, typedPublication.version + 1);
  const typedPublicationUpdateHistory = await selectRows(
    apiUrl,
    serviceRoleKey,
    'publication_history',
    `select=before_data,after_data&account_id=eq.${owner.id}&record_id=eq.${typedPublicationId}&event_type=eq.publication.updated`,
  );
  assert.deepEqual(typedPublicationUpdateHistory[0]?.before_data?.tags, [
    {
      id: sauces[0].id,
      name: 'Sauce',
      color_key: sauces[0].color_key,
      tag_type: 'food_type',
    },
  ]);
  assert.deepEqual(typedPublicationUpdateHistory[0]?.after_data?.tags, [
    {
      id: existingBlend.id,
      name: 'Existing Blend',
      color_key: typedBlend.color_key,
      tag_type: 'cuisine',
    },
  ]);

  const newOwner = await createOwner(apiUrl, anonKey);
  const ownerVisiblePreferences = await apiJson(
    `${apiUrl}/rest/v1/tag_set_preferences?select=tag_type,color_key&account_id=eq.${owner.id}&order=tag_type`,
    { requestHeaders: headers(anonKey, owner.accessToken) },
  );
  assert.deepEqual(ownerVisiblePreferences, ownerPreferences);
  const otherOwnerPreferences = await apiJson(
    `${apiUrl}/rest/v1/tag_set_preferences?select=tag_type,color_key&account_id=eq.${owner.id}`,
    { requestHeaders: headers(anonKey, newOwner.accessToken) },
  );
  assert.deepEqual(otherOwnerPreferences, [], 'set preferences are private to their owner');
  const newOwnerTags = await apiJson(
    `${apiUrl}/rest/v1/tags?select=name,tag_type&account_id=eq.${newOwner.id}`,
    { requestHeaders: headers(anonKey, newOwner.accessToken) },
  );
  const newOwnerLegacyPicklists = await selectRows(
    apiUrl,
    serviceRoleKey,
    'recipe_picklist_values',
    `select=id&account_id=eq.${newOwner.id}&category=in.(food_type,meal_type,cuisine)`,
  );
  assert.deepEqual(
    newOwnerLegacyPicklists,
    [],
    'new accounts do not receive classification picklist values',
  );
  assert.ok(
    newOwnerTags.some((tag) => tag.name === 'Casserole' && tag.tag_type === 'food_type'),
    'new accounts receive typed Food Type values',
  );
  assert.ok(
    newOwnerTags.some((tag) => tag.name === 'Breakfast' && tag.tag_type === 'meal_type'),
    'new accounts receive typed Meal Type values',
  );

  const [initialCatalogRevision] = await selectRows(
    apiUrl,
    serviceRoleKey,
    'tag_catalog_revisions',
    `select=revision&account_id=eq.${owner.id}`,
  );
  const addedCandidate = await rpc(apiUrl, anonKey, owner, 'manage_tag_catalog', {
    p_action: 'add',
    p_expected_revision: initialCatalogRevision.revision,
    p_tag_id: null,
    p_name: 'Set assignment candidate',
    p_replacement_id: null,
  });
  const setCatalogRevision = { revision: addedCandidate };
  const [candidate] = await selectRows(
    apiUrl,
    serviceRoleKey,
    'tags',
    `select=id,name,tag_type,color_key,sort_order&account_id=eq.${owner.id}&name=eq.Set%20assignment%20candidate`,
  );
  const candidateRecipe = await saveRecipeWithAuthor(
    apiUrl,
    anonKey,
    owner,
    recipeAuthorPayload('Set assignment candidate recipe', [candidate.id]),
  );

  const staleAssignments = await apiAttempt(`${apiUrl}/rest/v1/rpc/manage_tag_set_value`, {
    method: 'POST',
    requestHeaders: headers(anonKey, owner.accessToken),
    body: {
      p_action: 'add_existing',
      p_expected_revision: setCatalogRevision.revision,
      p_tag_type: 'food_type',
      p_tag_id: candidate.id,
      p_name: null,
      p_ordered_ids: null,
      p_expected_recipe_count: 0,
      p_expected_publication_count: 0,
    },
  });
  assert.equal(staleAssignments.status, 409);
  assert.match(staleAssignments.text, /assignments changed/i);

  const classified = await rpc(apiUrl, anonKey, owner, 'manage_tag_set_value', {
    p_action: 'add_existing',
    p_expected_revision: setCatalogRevision.revision,
    p_tag_type: 'food_type',
    p_tag_id: candidate.id,
    p_name: null,
    p_ordered_ids: null,
    p_expected_recipe_count: 1,
    p_expected_publication_count: 0,
  });
  assert.equal(classified.tag_id, candidate.id, 'promotion retains the existing tag identity');
  assert.equal(classified.revision, setCatalogRevision.revision + 1);
  const [classifiedTag] = await selectRows(
    apiUrl,
    serviceRoleKey,
    'tags',
    `select=id,tag_type,color_key&account_id=eq.${owner.id}&id=eq.${candidate.id}`,
  );
  assert.deepEqual(classifiedTag, {
    id: candidate.id,
    tag_type: 'food_type',
    color_key: 'peach',
  });
  const candidateAssignments = await selectRows(
    apiUrl,
    serviceRoleKey,
    'recipe_tags',
    `select=tag_id&account_id=eq.${owner.id}&recipe_id=eq.${candidateRecipe.id}`,
  );
  assert.deepEqual(candidateAssignments, [{ tag_id: candidate.id }]);

  const createdFoodValue = await rpc(apiUrl, anonKey, owner, 'manage_tag_set_value', {
    p_action: 'add',
    p_expected_revision: classified.revision,
    p_tag_type: 'food_type',
    p_tag_id: null,
    p_name: 'Set order A',
    p_ordered_ids: null,
    p_expected_recipe_count: null,
    p_expected_publication_count: null,
  });
  const createdFoodValueB = await rpc(apiUrl, anonKey, owner, 'manage_tag_set_value', {
    p_action: 'add',
    p_expected_revision: createdFoodValue.revision,
    p_tag_type: 'food_type',
    p_tag_id: null,
    p_name: 'Set order B',
    p_ordered_ids: null,
    p_expected_recipe_count: null,
    p_expected_publication_count: null,
  });
  const [foodValueA, foodValueB] = await selectRows(
    apiUrl,
    serviceRoleKey,
    'tags',
    `select=id,name,tag_type,color_key,sort_order&account_id=eq.${owner.id}&id=in.(${createdFoodValue.tag_id},${createdFoodValueB.tag_id})&order=sort_order.asc`,
  );
  assert.equal(foodValueA.id, createdFoodValue.tag_id);
  assert.equal(foodValueB.id, createdFoodValueB.tag_id);

  const foodSetRows = await selectRows(
    apiUrl,
    serviceRoleKey,
    'tags',
    `select=id,sort_order&account_id=eq.${owner.id}&tag_type=eq.food_type&order=sort_order.asc`,
  );
  const reorderedIds = foodSetRows.map((tag) => tag.id);
  const lastIndex = reorderedIds.length - 1;
  [reorderedIds[lastIndex - 1], reorderedIds[lastIndex]] = [
    reorderedIds[lastIndex],
    reorderedIds[lastIndex - 1],
  ];
  const reordered = await rpc(apiUrl, anonKey, owner, 'manage_tag_set_value', {
    p_action: 'reorder',
    p_expected_revision: createdFoodValueB.revision,
    p_tag_type: 'food_type',
    p_tag_id: null,
    p_name: null,
    p_ordered_ids: reorderedIds,
    p_expected_recipe_count: null,
    p_expected_publication_count: null,
  });
  const reorderedFoodRows = await selectRows(
    apiUrl,
    serviceRoleKey,
    'tags',
    `select=id,sort_order&account_id=eq.${owner.id}&tag_type=eq.food_type&order=sort_order.asc`,
  );
  assert.deepEqual(
    reorderedFoodRows.map((tag) => tag.id),
    reorderedIds,
  );
  assert.deepEqual(
    reorderedFoodRows.map((tag) => tag.sort_order),
    reorderedFoodRows.map((_, index) => index),
  );

  const recoloredRevision = await rpc(apiUrl, anonKey, owner, 'set_tag_set_color', {
    p_tag_type: 'food_type',
    p_color_key: 'mint',
    p_expected_revision: reordered.revision,
  });
  const mintFoodTags = await selectRows(
    apiUrl,
    serviceRoleKey,
    'tags',
    `select=id,color_key&account_id=eq.${owner.id}&tag_type=eq.food_type`,
  );
  assert.ok(mintFoodTags.length > 0);
  assert.ok(mintFoodTags.every((tag) => tag.color_key === 'mint'));
  const [foodPreference] = await selectRows(
    apiUrl,
    serviceRoleKey,
    'tag_set_preferences',
    `select=color_key&account_id=eq.${owner.id}&tag_type=eq.food_type`,
  );
  assert.equal(foodPreference.color_key, 'mint');

  const individualColorAttempt = await apiAttempt(`${apiUrl}/rest/v1/rpc/set_tag_color`, {
    method: 'POST',
    requestHeaders: headers(anonKey, owner.accessToken),
    body: {
      p_tag_id: foodValueA.id,
      p_color_key: 'sage',
      p_expected_revision: recoloredRevision,
    },
  });
  assert.equal(individualColorAttempt.status, 400);
  assert.match(individualColorAttempt.text, /share their set color/i);

  const createdMealValue = await rpc(apiUrl, anonKey, owner, 'manage_tag_set_value', {
    p_action: 'add',
    p_expected_revision: recoloredRevision,
    p_tag_type: 'meal_type',
    p_tag_id: null,
    p_name: 'Meal-only value',
    p_ordered_ids: null,
    p_expected_recipe_count: null,
    p_expected_publication_count: null,
  });
  const crossSetMerge = await apiAttempt(`${apiUrl}/rest/v1/rpc/manage_tag_catalog`, {
    method: 'POST',
    requestHeaders: headers(anonKey, owner.accessToken),
    body: {
      p_action: 'merge',
      p_expected_revision: createdMealValue.revision,
      p_tag_id: foodValueA.id,
      p_name: null,
      p_replacement_id: createdMealValue.tag_id,
    },
  });
  assert.equal(crossSetMerge.status, 400);
  assert.match(crossSetMerge.text, /different sets cannot be merged/i);
  const crossSetReplacement = await apiAttempt(`${apiUrl}/rest/v1/rpc/manage_tag_catalog`, {
    method: 'POST',
    requestHeaders: headers(anonKey, owner.accessToken),
    body: {
      p_action: 'delete',
      p_expected_revision: createdMealValue.revision,
      p_tag_id: foodValueA.id,
      p_name: null,
      p_replacement_id: createdMealValue.tag_id,
    },
  });
  assert.equal(crossSetReplacement.status, 400);
  assert.match(crossSetReplacement.text, /different sets cannot be merged/i);

  const removedCandidate = await rpc(apiUrl, anonKey, owner, 'manage_tag_set_value', {
    p_action: 'remove',
    p_expected_revision: createdMealValue.revision,
    p_tag_type: 'food_type',
    p_tag_id: candidate.id,
    p_name: null,
    p_ordered_ids: null,
    p_expected_recipe_count: null,
    p_expected_publication_count: null,
  });
  const [ordinaryCandidate] = await selectRows(
    apiUrl,
    serviceRoleKey,
    'tags',
    `select=id,tag_type,color_key&account_id=eq.${owner.id}&id=eq.${candidate.id}`,
  );
  assert.deepEqual(ordinaryCandidate, {
    id: candidate.id,
    tag_type: 'ordinary',
    color_key: 'mint',
  });
  assert.equal(removedCandidate.revision, createdMealValue.revision + 1);
  const retainedCandidateAssignment = await selectRows(
    apiUrl,
    serviceRoleKey,
    'recipe_tags',
    `select=tag_id&account_id=eq.${owner.id}&recipe_id=eq.${candidateRecipe.id}`,
  );
  assert.deepEqual(retainedCandidateAssignment, [{ tag_id: candidate.id }]);

  runSupabase([
    'test',
    'db',
    'supabase/tests/typed_classification_tags.test.sql',
    'supabase/tests/typed_tag_import_concurrency.test.sql',
    'supabase/tests/account_content_reset.test.sql',
  ]);

  console.log(
    'Typed-tag migration, collision precedence, assignment preservation, history, and seeding checks passed.',
  );
}

try {
  await main();
} finally {
  if (startAttempted) {
    try {
      runSupabase(['stop', '--no-backup']);
    } catch {
      // Cleanup is best-effort for this uniquely named temporary project.
    }
  }
  await rm(temporaryRoot, { recursive: true, force: true });
}
