begin;

set local role postgres;
set local search_path = extensions, public;

select plan(13);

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
  '97000000-0000-4000-8000-000000000001',
  'authenticated',
  'authenticated',
  'tag-result-mode@example.test',
  '',
  now(),
  '{"provider":"email","providers":["email"]}',
  '{}',
  now(),
  now()
);

select set_config(
  'request.jwt.claims',
  '{"sub":"97000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

insert into public.publications (id, account_id, publication_type, name)
values (
  '97000000-0000-4000-8000-000000000099',
  '97000000-0000-4000-8000-000000000001',
  'book',
  'Tag result publication'
);

insert into public.tags (id, account_id, name)
values
  (
    '97000000-0000-4000-8000-000000000010',
    '97000000-0000-4000-8000-000000000001',
    'Aardvark'
  ),
  (
    '97000000-0000-4000-8000-000000000011',
    '97000000-0000-4000-8000-000000000001',
    'Blueberry'
  );

insert into public.recipes (id, account_id, publication_id, name, state, serves)
values
  (
    '97000000-0000-4000-8000-000000000002',
    '97000000-0000-4000-8000-000000000001',
    '97000000-0000-4000-8000-000000000099',
    'All tags A only',
    'want_to_try',
    2
  ),
  (
    '97000000-0000-4000-8000-000000000003',
    '97000000-0000-4000-8000-000000000001',
    '97000000-0000-4000-8000-000000000099',
    'All tags A and B',
    'want_to_try',
    2
  ),
  (
    '97000000-0000-4000-8000-000000000004',
    '97000000-0000-4000-8000-000000000001',
    '97000000-0000-4000-8000-000000000099',
    'All tags B only',
    'want_to_try',
    2
  ),
  (
    '97000000-0000-4000-8000-000000000005',
    '97000000-0000-4000-8000-000000000001',
    '97000000-0000-4000-8000-000000000099',
    'All tags Blank',
    'want_to_try',
    2
  );

insert into public.recipe_tags (account_id, recipe_id, tag_id)
values
  (
    '97000000-0000-4000-8000-000000000001',
    '97000000-0000-4000-8000-000000000002',
    '97000000-0000-4000-8000-000000000010'
  ),
  (
    '97000000-0000-4000-8000-000000000001',
    '97000000-0000-4000-8000-000000000003',
    '97000000-0000-4000-8000-000000000010'
  ),
  (
    '97000000-0000-4000-8000-000000000001',
    '97000000-0000-4000-8000-000000000003',
    '97000000-0000-4000-8000-000000000011'
  ),
  (
    '97000000-0000-4000-8000-000000000001',
    '97000000-0000-4000-8000-000000000004',
    '97000000-0000-4000-8000-000000000011'
  );

select is(
  (
    select coalesce(array_agg(recipe_id order by recipe_id), '{}'::uuid[])
    from public.search_recipes(
      null,
      100,
      0,
      '[{"field":"column_tags","operator":"contains_all","value":["Aardvark","Blueberry"]}]'::jsonb,
      'name',
      'asc',
      '97000000-0000-4000-8000-000000000099'
    )
  ),
  array['97000000-0000-4000-8000-000000000003'::uuid],
  'All matches recipes containing every selected tag'
);

select is(
  (
    select coalesce(array_agg(recipe_id order by recipe_id), '{}'::uuid[])
    from public.search_recipes(
      null,
      100,
      0,
      '[{"field":"column_tags","operator":"contains_all","value":["Aardvark"]}]'::jsonb,
      'name',
      'asc',
      '97000000-0000-4000-8000-000000000099'
    )
  ),
  array[
    '97000000-0000-4000-8000-000000000002'::uuid,
    '97000000-0000-4000-8000-000000000003'::uuid
  ],
  'All with one tag matches every recipe containing that tag'
);

select is(
  (
    select coalesce(array_agg(recipe_id order by recipe_id), '{}'::uuid[])
    from public.search_recipes(
      null,
      100,
      0,
      '[{"field":"column_tags","operator":"contains_all","value":["__blank__"]}]'::jsonb,
      'name',
      'asc',
      '97000000-0000-4000-8000-000000000099'
    )
  ),
  array['97000000-0000-4000-8000-000000000005'::uuid],
  'All with Blank alone matches recipes without tags'
);

select is(
  (
    select coalesce(array_agg(recipe_id order by recipe_id), '{}'::uuid[])
    from public.search_recipes(
      null,
      100,
      0,
      '[{"field":"column_tags","operator":"contains_all","value":["__blank__","Aardvark"]}]'::jsonb,
      'name',
      'asc',
      '97000000-0000-4000-8000-000000000099'
    )
  ),
  '{}'::uuid[],
  'All never matches a mixed Blank and actual-tag selection'
);

select is(
  (
    select coalesce(array_agg(recipe_id order by recipe_id), '{}'::uuid[])
    from public.search_recipes(
      null,
      100,
      0,
      '[{"field":"column_tags","operator":"contains_all","value":[]}]'::jsonb,
      'name',
      'asc',
      '97000000-0000-4000-8000-000000000099'
    )
  ),
  '{}'::uuid[],
  'All with no selected values does not match every recipe'
);

select is(
  (
    select array_agg(facet_value || ':' || recipe_count::text order by facet_value)
    from public.recipe_search_column_facet_values(
      null,
      '[{"field":"column_tags","operator":"contains_all","value":["Aardvark","Blueberry"]}]'::jsonb,
      array['serves'],
      '97000000-0000-4000-8000-000000000099'
    )
  ),
  array['2:1'],
  'other column facets apply All tag membership filters'
);

select lives_ok(
  $$
    select public.update_explorer_state(
      'recipes-find',
      '{
        "schema_version":1,
        "filters":[],
        "sort":"name",
        "direction":"asc",
        "tag_result":"all",
        "view":"details"
      }'::jsonb
    )
  $$,
  'Find explorer state accepts All tag results'
);

select is(
  (
    select state->>'tag_result'
    from public.explorer_state
    where account_id = '97000000-0000-4000-8000-000000000001'
      and context_key = 'recipes-find'
  ),
  'all',
  'Find explorer state persists the tag result mode'
);

select lives_ok(
  $$
    select public.update_explorer_state(
      'publication-recipes:97000000-0000-4000-8000-000000000099',
      '{
        "schema_version":1,
        "filters":[],
        "sort":"name",
        "direction":"asc",
        "tag_result":"all",
        "view":"list"
      }'::jsonb
    )
  $$,
  'publication recipe explorer state accepts All tag results'
);

select throws_ok(
  $$
    select public.update_explorer_state(
      'recipes-find',
      '{
        "schema_version":1,
        "filters":[],
        "sort":"name",
        "direction":"asc",
        "tag_result":"invalid",
        "view":"details"
      }'::jsonb
    )
  $$,
  'P0001',
  'Invalid explorer tag result mode',
  'unsupported tag result modes are rejected'
);

select throws_ok(
  $$
    select public.update_explorer_state(
      'publications',
      '{
        "schema_version":1,
        "filters":[],
        "sort":"name",
        "direction":"asc",
        "tag_result":"all",
        "view":"list"
      }'::jsonb
    )
  $$,
  'P0001',
  'Invalid explorer tag result mode',
  'publication library state rejects recipe tag result modes'
);

select lives_ok(
  $$
    select public.update_explorer_state(
      'recipes-find',
      '{
        "schema_version":1,
        "filters":[],
        "sort":"name",
        "direction":"asc",
        "view":"details"
      }'::jsonb
    )
  $$,
  'legacy recipe explorer state without a mode remains valid'
);

select ok(
  not (
    select state ? 'tag_result'
    from public.explorer_state
    where account_id = '97000000-0000-4000-8000-000000000001'
      and context_key = 'recipes-find'
  ),
  'legacy state without a mode continues to mean Any'
);

select * from finish();
rollback;
