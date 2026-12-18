import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const migrationName = '20270130000000_effort13_trusted_density_refresh.sql';
const repositoryRoot = process.cwd();
const temporaryRoot = await mkdtemp(join(tmpdir(), 'recipe-box-trusted-density-migration-'));
const projectDirectory = join(temporaryRoot, 'project');
const supabaseDirectory = join(projectDirectory, 'supabase');
const projectId = `recipe-box-density-${randomUUID().slice(0, 8)}`;
const supabaseCommand = resolve(
  repositoryRoot,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'supabase.cmd' : 'supabase',
);
let supabaseStartAttempted = false;

function runSupabase(args, captureOutput = false) {
  const result = spawnSync(supabaseCommand, [...args, '--workdir', projectDirectory], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const output = [result.stderr, result.stdout].filter(Boolean).join('\n').trim();
  if (result.error || result.status !== 0) {
    const failure = result.error?.message ?? `exit code ${result.status}`;
    throw new Error(`supabase ${args[0]} failed (${failure})${output ? `: ${output}` : '.'}`);
  }
  if (!captureOutput && !['start', 'stop'].includes(args[0])) {
    process.stdout.write(result.stdout);
    process.stderr.write(result.stderr);
  }
  return captureOutput ? result.stdout : '';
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
  throw new Error('Could not find an isolated Supabase port range.');
}

async function configureProject() {
  const sourceConfig = resolve(repositoryRoot, 'supabase/config.toml');
  const sourceMigrations = resolve(repositoryRoot, 'supabase/migrations');
  const migrations = (await readdir(sourceMigrations))
    .filter((name) => name.endsWith('.sql'))
    .sort();
  const targetIndex = migrations.indexOf(migrationName);
  if (targetIndex < 1) throw new Error(`Could not find ${migrationName}.`);

  let config = await readFile(sourceConfig, 'utf8');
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
  for (const migration of migrations.slice(0, targetIndex)) {
    await cp(join(sourceMigrations, migration), join(supabaseDirectory, 'migrations', migration));
  }
  await cp(resolve(repositoryRoot, 'supabase/templates'), join(supabaseDirectory, 'templates'), {
    recursive: true,
  });
  await cp(resolve(repositoryRoot, 'supabase/seed.sql'), join(supabaseDirectory, 'seed.sql'));
  await writeFile(join(supabaseDirectory, 'config.toml'), config);
  return { migrations, targetIndex, sourceMigrations };
}

function getSupabaseConfig() {
  const output = runSupabase(['status', '--output', 'env'], true);
  const values = new Map(
    output.split(/\r?\n/).flatMap((line) => {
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
    throw new Error('Could not read isolated Supabase credentials.');
  }
  return { apiUrl, anonKey, serviceRoleKey };
}

async function apiCall(url, { headers = {}, body, method = 'GET' } = {}) {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? headers : { ...headers, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${url} returned ${response.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

function serviceHeaders(config) {
  return {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
    Prefer: 'return=representation',
  };
}

async function createOwner(config) {
  const result = await apiCall(`${config.apiUrl}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: config.anonKey },
    body: {
      email: `density-migration-${randomUUID()}@example.test`,
      password: 'isolated-density-test-42',
    },
  });
  assert.ok(result.user?.id && result.access_token);
  return result.user.id;
}

async function createIngredient(config, accountId, name, withDensity) {
  const service = serviceHeaders(config);
  const [ingredient] = await apiCall(`${config.apiUrl}/rest/v1/ingredients?select=id`, {
    method: 'POST',
    headers: service,
    body: { account_id: accountId, name },
  });
  assert.ok(ingredient?.id);
  if (withDensity) {
    await apiCall(`${config.apiUrl}/rest/v1/ingredient_densities`, {
      method: 'POST',
      headers: service,
      body: {
        account_id: accountId,
        ingredient_id: ingredient.id,
        volume_amount: 1,
        volume_unit_code: 'cup',
        weight_amount: 120,
        weight_unit_code: 'g',
      },
    });
  }
  return ingredient.id;
}

async function createRecipe(config, accountId) {
  const service = serviceHeaders(config);
  const [recipe] = await apiCall(`${config.apiUrl}/rest/v1/recipes?select=id,version`, {
    method: 'POST',
    headers: service,
    body: { account_id: accountId, name: 'Trusted density migration', state: 'want_to_try' },
  });
  assert.ok(recipe?.id);
  const [ingredientSet] = await apiCall(
    `${config.apiUrl}/rest/v1/recipe_ingredient_sets?select=id&recipe_id=eq.${recipe.id}&label=eq.Main`,
    { headers: service },
  );
  assert.ok(ingredientSet?.id);
  return { ...recipe, ingredientSetId: ingredientSet.id };
}

async function addRecipeIngredient(
  config,
  accountId,
  recipe,
  ingredientId,
  hasVolume,
  hasWeight,
  position = 0,
) {
  const service = serviceHeaders(config);
  const [row] = await apiCall(`${config.apiUrl}/rest/v1/recipe_ingredients?select=id`, {
    method: 'POST',
    headers: service,
    body: {
      account_id: accountId,
      recipe_id: recipe.id,
      ingredient_id: ingredientId,
      ingredient_set_id: recipe.ingredientSetId,
      position,
    },
  });
  assert.ok(row?.id);
  const measurements = [
    ...(hasVolume
      ? [
          {
            account_id: accountId,
            recipe_ingredient_id: row.id,
            position: 0,
            measurement_type: 'volume',
            amount_min: 1,
            unit_code: 'cup',
          },
        ]
      : []),
    ...(hasWeight
      ? [
          {
            account_id: accountId,
            recipe_ingredient_id: row.id,
            position: hasVolume ? 1 : 0,
            measurement_type: 'weight',
            amount_min: 120,
            unit_code: 'g',
          },
        ]
      : []),
  ];
  await apiCall(`${config.apiUrl}/rest/v1/recipe_ingredient_measurements`, {
    method: 'POST',
    headers: service,
    body: measurements,
  });
  return row.id;
}

async function measurementTypes(config, rowId) {
  const rows = await apiCall(
    `${config.apiUrl}/rest/v1/recipe_ingredient_measurements?select=measurement_type&recipe_ingredient_id=eq.${rowId}&order=position`,
    { headers: serviceHeaders(config) },
  );
  return rows.map(({ measurement_type }) => measurement_type);
}

async function runMigrationTest() {
  const { migrations, targetIndex, sourceMigrations } = await configureProject();
  supabaseStartAttempted = true;
  runSupabase(['start', '--yes']);
  runSupabase(['migration', 'up']);

  const config = getSupabaseConfig();
  const firstOwner = await createOwner(config);
  const secondOwner = await createOwner(config);
  const firstDensityIngredient = await createIngredient(
    config,
    firstOwner,
    'Trusted ingredient one',
    true,
  );
  const firstWeightOnlyIngredient = await createIngredient(
    config,
    firstOwner,
    'Trusted weight-only ingredient',
    true,
  );
  const secondDensityIngredient = await createIngredient(
    config,
    secondOwner,
    'Trusted ingredient two',
    true,
  );
  const noDensityIngredient = await createIngredient(
    config,
    secondOwner,
    'Untrusted density ingredient',
    false,
  );
  const firstRecipe = await createRecipe(config, firstOwner);
  const secondRecipe = await createRecipe(config, secondOwner);
  const firstTrustedPair = await addRecipeIngredient(
    config,
    firstOwner,
    firstRecipe,
    firstDensityIngredient,
    true,
    true,
  );
  const firstWeightOnly = await addRecipeIngredient(
    config,
    firstOwner,
    firstRecipe,
    firstWeightOnlyIngredient,
    false,
    true,
    1,
  );
  const secondTrustedPair = await addRecipeIngredient(
    config,
    secondOwner,
    secondRecipe,
    secondDensityIngredient,
    true,
    true,
  );
  const noDensityPair = await addRecipeIngredient(
    config,
    secondOwner,
    secondRecipe,
    noDensityIngredient,
    true,
    true,
    1,
  );
  const service = serviceHeaders(config);
  const historyBefore = await apiCall(
    `${config.apiUrl}/rest/v1/recipe_history?select=id&record_id=in.(${firstRecipe.id},${secondRecipe.id})`,
    { headers: service },
  );

  for (const migration of migrations.slice(targetIndex)) {
    await cp(join(sourceMigrations, migration), join(supabaseDirectory, 'migrations', migration));
  }
  runSupabase(['migration', 'up']);

  assert.deepEqual(await measurementTypes(config, firstTrustedPair), ['volume']);
  assert.deepEqual(await measurementTypes(config, firstWeightOnly), ['weight']);
  assert.deepEqual(await measurementTypes(config, secondTrustedPair), ['volume']);
  assert.deepEqual(await measurementTypes(config, noDensityPair), ['volume', 'weight']);
  const recipesAfter = await apiCall(
    `${config.apiUrl}/rest/v1/recipes?select=id,version&id=in.(${firstRecipe.id},${secondRecipe.id})&order=id`,
    { headers: service },
  );
  assert.deepEqual(
    recipesAfter.map(({ id, version }) => ({ id, version })),
    [
      { id: firstRecipe.id, version: firstRecipe.version },
      { id: secondRecipe.id, version: secondRecipe.version },
    ].sort((left, right) => left.id.localeCompare(right.id)),
  );
  const historyAfter = await apiCall(
    `${config.apiUrl}/rest/v1/recipe_history?select=id&record_id=in.(${firstRecipe.id},${secondRecipe.id})`,
    { headers: service },
  );
  assert.equal(historyAfter.length, historyBefore.length);

  runSupabase(['migration', 'up']);
  assert.deepEqual(await measurementTypes(config, firstTrustedPair), ['volume']);
  assert.deepEqual(await measurementTypes(config, noDensityPair), ['volume', 'weight']);

  console.log('Trusted density refresh migration checks passed.');
}

try {
  await runMigrationTest();
} finally {
  if (supabaseStartAttempted) {
    try {
      runSupabase(['stop', '--no-backup']);
    } catch {
      // Cleanup is best-effort for this uniquely named temporary project.
    }
  }
  await rm(temporaryRoot, { recursive: true, force: true });
}
