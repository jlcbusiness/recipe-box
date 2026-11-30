begin;

set local role postgres;
set local search_path = extensions, public;

select plan(8);

select has_column(
  'public',
  'recipes',
  'author_override',
  'recipes have a nullable Author override'
);

insert into auth.users (
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
values (
  '94900000-0000-4000-8000-000000000001',
  'authenticated',
  'authenticated',
  'admin-updates-recipe-author@example.test',
  '',
  now(),
  '{"provider":"email","providers":["email"]}',
  '{}',
  now(),
  now()
);

select set_config('request.jwt.claim.sub', '94900000-0000-4000-8000-000000000001', true);

create function pg_temp.save_author_fixture(
  target_recipe_id uuid,
  expected_version integer,
  author_override text
)
returns table (id uuid, version integer)
language sql
as $$
  select *
  from public.save_recipe_with_author(
    target_recipe_id,
    expected_version,
    'Recipe Author persistence fixture',
    null::uuid,
    'want_to_try',
    null::uuid,
    null::uuid,
    null::text,
    null::text,
    null::integer,
    '',
    array[]::uuid[],
    array[]::uuid[],
    array[]::uuid[],
    '[]'::jsonb,
    '[]'::jsonb,
    null::uuid,
    null::text,
    null::text,
    '{"site_listing":null,"pairings":[],"references":[]}'::jsonb,
    array[]::uuid[],
    jsonb_build_array(jsonb_build_object(
      'id', gen_random_uuid(),
      'label', 'Main',
      'position', 0
    )),
    null::smallint,
    null::integer,
    null::text,
    '{}'::jsonb,
    '[]'::jsonb,
    '',
    author_override
  )
$$;

select lives_ok(
  $$ select * from pg_temp.save_author_fixture(null, null, 'Grandma Alice') $$,
  'the version-checked recipe save persists an Author override'
);

select is(
  (
    select author_override
    from public.recipes
    where account_id = '94900000-0000-4000-8000-000000000001'
      and name = 'Recipe Author persistence fixture'
  ),
  'Grandma Alice',
  'the saved recipe retains its explicit Author'
);

select lives_ok(
  $$
    select * from pg_temp.save_author_fixture(
      (
        select id
        from public.recipes
        where account_id = '94900000-0000-4000-8000-000000000001'
          and name = 'Recipe Author persistence fixture'
      ),
      1,
      null
    )
  $$,
  'clearing the Author override uses the same version-checked save'
);

select is(
  (
    select author_override
    from public.recipes
    where account_id = '94900000-0000-4000-8000-000000000001'
      and name = 'Recipe Author persistence fixture'
  ),
  null,
  'clearing the override restores the derived default'
);

select is(
  (
    select version
    from public.recipes
    where account_id = '94900000-0000-4000-8000-000000000001'
      and name = 'Recipe Author persistence fixture'
  ),
  2,
  'Author changes increment the recipe version once per save'
);

select set_config('request.jwt.claim.role', 'service_role', true);
select set_config('app.database_import_context', 'on', true);
select set_config(
  'app.database_import_recipe_id',
  '94900000-0000-4000-8000-000000000002',
  true
);
select set_config('app.database_import_recipe_is_private', 'true', true);
select set_config('app.database_import_recipe_created_at', now()::text, true);
select set_config('app.database_import_ingredient_sets', '[]', true);
select set_config(
  'app.database_import_recipes',
  jsonb_build_array(jsonb_build_object(
    'id', '94900000-0000-4000-8000-000000000002',
    'author_override', null,
    'effective_author', 'Source Author'
  ))::text,
  true
);

select lives_ok(
  $$
    select * from public.save_recipe_with_time_entries(
      null,
      null,
      'Recipe Author import fixture',
      null::uuid,
      'want_to_try',
      null::uuid,
      null::uuid,
      null::text,
      null::text,
      null::integer,
      '',
      array[]::uuid[],
      array[]::uuid[],
      array[]::uuid[],
      '[]'::jsonb,
      '[]'::jsonb,
      null::uuid,
      null::text,
      null::text,
      '{"site_listing":null,"pairings":[],"references":[]}'::jsonb,
      array[]::uuid[],
      jsonb_build_array(jsonb_build_object(
        'id', gen_random_uuid(),
        'label', 'Main',
        'position', 0
      )),
      null::smallint,
      null::integer,
      null::text,
      '{}'::jsonb,
      '[]'::jsonb,
      ''
    )
  $$,
  'database imports can save a recipe without its source publication'
);

select is(
  (
    select author_override
    from public.recipes
    where id = '94900000-0000-4000-8000-000000000002'
  ),
  'Source Author',
  'an unavailable source default is preserved as an Author override'
);

select * from finish();

rollback;
