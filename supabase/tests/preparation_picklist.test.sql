begin;

set local role postgres;
set local search_path = extensions, public;

select plan(28);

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
values
  (
    '94000000-0000-4000-8000-000000000001',
    'authenticated',
    'authenticated',
    'preparation-picklist-owner@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"]}',
    '{}',
    now(),
    now()
  ),
  (
    '94000000-0000-4000-8000-000000000002',
    'authenticated',
    'authenticated',
    'preparation-picklist-other@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"]}',
    '{}',
    now(),
    now()
  );

select set_config('request.jwt.claim.sub', '94000000-0000-4000-8000-000000000001', true);

insert into public.recipes (id, account_id, name, state)
values (
  '94000000-0000-4000-8000-000000000010',
  '94000000-0000-4000-8000-000000000001',
  'Preparation rewrite fixture',
  'want_to_try'
);

set constraints public.recipe_history_after_save immediate;

select set_config('request.jwt.claim.sub', '94000000-0000-4000-8000-000000000002', true);

insert into public.recipes (id, account_id, name, state)
values (
  '94000000-0000-4000-8000-000000000020',
  '94000000-0000-4000-8000-000000000002',
  'Other account preparation fixture',
  'want_to_try'
);

select set_config('request.jwt.claim.sub', '94000000-0000-4000-8000-000000000001', true);

insert into public.ingredients (id, account_id, name)
values
  ('94000000-0000-4000-8000-000000000011', '94000000-0000-4000-8000-000000000001', 'Carrot one'),
  ('94000000-0000-4000-8000-000000000012', '94000000-0000-4000-8000-000000000001', 'Carrot two'),
  ('94000000-0000-4000-8000-000000000013', '94000000-0000-4000-8000-000000000001', 'Carrot three'),
  ('94000000-0000-4000-8000-000000000014', '94000000-0000-4000-8000-000000000001', 'Carrot four'),
  ('94000000-0000-4000-8000-000000000021', '94000000-0000-4000-8000-000000000002', 'Potato');

insert into public.recipe_ingredients (
  account_id,
  recipe_id,
  ingredient_id,
  position,
  preparation
)
values
  (
    '94000000-0000-4000-8000-000000000001',
    '94000000-0000-4000-8000-000000000010',
    '94000000-0000-4000-8000-000000000011',
    0,
    '  finely   chopped  '
  ),
  (
    '94000000-0000-4000-8000-000000000001',
    '94000000-0000-4000-8000-000000000010',
    '94000000-0000-4000-8000-000000000012',
    1,
    'FINELY CHOPPED'
  ),
  (
    '94000000-0000-4000-8000-000000000001',
    '94000000-0000-4000-8000-000000000010',
    '94000000-0000-4000-8000-000000000013',
    2,
    'toasted quickly'
  ),
  (
    '94000000-0000-4000-8000-000000000001',
    '94000000-0000-4000-8000-000000000010',
    '94000000-0000-4000-8000-000000000014',
    3,
    'clear me'
  ),
  (
    '94000000-0000-4000-8000-000000000002',
    '94000000-0000-4000-8000-000000000020',
    '94000000-0000-4000-8000-000000000021',
    0,
    'other account only'
  );

select public.seed_recipe_preparation_picklists_for_account(
  '94000000-0000-4000-8000-000000000001'
);
select public.seed_recipe_preparation_picklists_for_account(
  '94000000-0000-4000-8000-000000000002'
);

select is(
  (select revision
   from public.recipe_picklist_revisions
   where account_id = '94000000-0000-4000-8000-000000000001'
     and category = 'preparation'),
  1,
  'existing accounts receive a Preparation revision'
);

select is(
  (select revision
   from public.recipe_picklist_revisions
   where account_id = '94000000-0000-4000-8000-000000000002'
     and category = 'preparation'),
  1,
  'new accounts receive a Preparation revision'
);

select is(
  (select array_agg(display_value order by sort_order)
   from public.recipe_picklist_values
   where account_id = '94000000-0000-4000-8000-000000000001'
     and category = 'preparation'
     and sort_order < 9),
  array[
    'chopped', 'crushed', 'cubed', 'diced', 'melted',
    'minced', 'room temperature', 'sifted', 'sliced'
  ]::text[],
  'built-in Preparation suggestions retain their editor order'
);

select is(
  (select count(*)::integer
   from public.recipe_picklist_values
   where account_id = '94000000-0000-4000-8000-000000000001'
     and category = 'preparation'
     and lower(regexp_replace(btrim(display_value), '[[:space:]]+', ' ', 'g')) = 'finely chopped'),
  1,
  'legacy labels with different case and spacing create one catalog value'
);

select ok(
  not exists (
    select 1
    from public.recipe_picklist_values
    where account_id = '94000000-0000-4000-8000-000000000001'
      and category = 'preparation'
      and lower(display_value) = 'other account only'
  ),
  'backfill does not import another account''s Preparation text'
);

select ok(
  not exists (
    select 1
    from public.recipe_picklist_values
    where account_id = '94000000-0000-4000-8000-000000000002'
      and category = 'preparation'
      and lower(display_value) = 'finely chopped'
  ),
  'backfill keeps each account''s Preparation catalog independent'
);

select is(
  (select array_agg(preparation order by position)
   from public.recipe_ingredients
   where recipe_id = '94000000-0000-4000-8000-000000000010'),
  array['  finely   chopped  ', 'FINELY CHOPPED', 'toasted quickly', 'clear me']::text[],
  'catalog seeding leaves original recipe text byte-for-byte unchanged'
);

select public.seed_recipe_preparation_picklists_for_account(
  '94000000-0000-4000-8000-000000000001'
);

select is(
  (select count(*)::integer
   from public.recipe_picklist_values
   where account_id = '94000000-0000-4000-8000-000000000001'
     and category = 'preparation'
     and lower(regexp_replace(btrim(display_value), '[[:space:]]+', ' ', 'g')) = 'finely chopped'),
  1,
  'Preparation seeding is idempotent'
);

select is(
  public.manage_recipe_picklist(
    'rename',
    'preparation',
    1,
    (
      select id
      from public.recipe_picklist_values
      where account_id = '94000000-0000-4000-8000-000000000001'
        and category = 'preparation'
        and lower(regexp_replace(btrim(display_value), '[[:space:]]+', ' ', 'g')) = 'finely chopped'
    ),
    'finely prepared',
    array[]::uuid[],
    array[]::uuid[],
    null,
    null,
    false
  ),
  2,
  'renaming Preparation advances its revision'
);

select is(
  (select array_agg(preparation order by position)
   from public.recipe_ingredients
   where recipe_id = '94000000-0000-4000-8000-000000000010'),
  array['finely prepared', 'finely prepared', 'toasted quickly', 'clear me']::text[],
  'renaming Preparation rewrites matching text in the same account'
);

select is(
  (select version
   from public.recipes
   where id = '94000000-0000-4000-8000-000000000010'),
  2,
  'renaming Preparation increments each affected recipe version once'
);

select ok(
  exists (
    select 1
    from public.recipe_picklist_history
    where account_id = '94000000-0000-4000-8000-000000000001'
      and category = 'preparation'
      and event_type = 'picklist.renamed'
      and affected_recipe_ids @> array['94000000-0000-4000-8000-000000000010']::uuid[]
  ),
  'Preparation rename history records affected recipes'
);

set constraints public.recipe_history_after_save immediate;

select ok(
  exists (
    select 1
    from public.recipe_history
    where account_id = '94000000-0000-4000-8000-000000000001'
      and record_id = '94000000-0000-4000-8000-000000000010'
      and event_type = 'recipe.updated'
      and before_data->'ingredients'->0->>'preparation' = '  finely   chopped  '
      and after_data->'ingredients'->0->>'preparation' = 'finely prepared'
  ),
  'Preparation rename history snapshots the old and new recipe text'
);

select throws_ok(
  $$
    select public.manage_recipe_picklist(
      'add',
      'preparation',
      1,
      null,
      'stale value',
      array[]::uuid[],
      array[]::uuid[],
      null,
      null,
      false
    )
  $$,
  'PT409',
  'Picklist changed in another session.',
  'stale Preparation revisions are rejected'
);

select is(
  public.manage_recipe_picklist(
    'merge',
    'preparation',
    2,
    null,
    null,
    array[]::uuid[],
    array[(
      select id
      from public.recipe_picklist_values
      where account_id = '94000000-0000-4000-8000-000000000001'
        and category = 'preparation'
        and display_value = 'toasted quickly'
    )]::uuid[],
    (
      select id
      from public.recipe_picklist_values
      where account_id = '94000000-0000-4000-8000-000000000001'
        and category = 'preparation'
        and display_value = 'sliced'
    ),
    null,
    false
  ),
  3,
  'merging Preparation advances its revision'
);

select is(
  (select preparation
   from public.recipe_ingredients
   where recipe_id = '94000000-0000-4000-8000-000000000010'
     and position = 2),
  'sliced',
  'merging Preparation rewrites matching recipe text'
);

select is(
  (select version
   from public.recipes
   where id = '94000000-0000-4000-8000-000000000010'),
  3,
  'merging Preparation increments the affected recipe version'
);

select throws_ok(
  $$
    select public.manage_recipe_picklist(
      'delete',
      'preparation',
      3,
      (
        select id
        from public.recipe_picklist_values
        where account_id = '94000000-0000-4000-8000-000000000001'
          and category = 'preparation'
          and display_value = 'clear me'
      ),
      null,
      array[]::uuid[],
      array[]::uuid[],
      null,
      null,
      false
    )
  $$,
  '23514',
  'Choose a replacement or explicitly clear this optional value.',
  'deleting referenced Preparation without a replacement or clear is rejected'
);

select is(
  (select revision
   from public.recipe_picklist_revisions
   where account_id = '94000000-0000-4000-8000-000000000001'
     and category = 'preparation'),
  3,
  'a rejected Preparation delete does not advance the revision'
);

select is(
  (select preparation
   from public.recipe_ingredients
   where recipe_id = '94000000-0000-4000-8000-000000000010'
     and position = 3),
  'clear me',
  'a rejected Preparation delete leaves recipe text unchanged'
);

select is(
  public.manage_recipe_picklist(
    'delete',
    'preparation',
    3,
    (
      select id
      from public.recipe_picklist_values
      where account_id = '94000000-0000-4000-8000-000000000001'
        and category = 'preparation'
        and display_value = 'finely prepared'
    ),
    null,
    array[]::uuid[],
    array[]::uuid[],
    null,
    (
      select id
      from public.recipe_picklist_values
      where account_id = '94000000-0000-4000-8000-000000000001'
        and category = 'preparation'
        and display_value = 'minced'
    ),
    false
  ),
  4,
  'deleting referenced Preparation with a replacement advances its revision'
);

select is(
  (select array_agg(preparation order by position)
   from public.recipe_ingredients
   where recipe_id = '94000000-0000-4000-8000-000000000010'),
  array['minced', 'minced', 'sliced', 'clear me']::text[],
  'replacement rewrites only the selected Preparation text'
);

select is(
  (select version
   from public.recipes
   where id = '94000000-0000-4000-8000-000000000010'),
  4,
  'replacement increments the affected recipe version'
);

select is(
  public.manage_recipe_picklist(
    'delete',
    'preparation',
    4,
    (
      select id
      from public.recipe_picklist_values
      where account_id = '94000000-0000-4000-8000-000000000001'
        and category = 'preparation'
        and display_value = 'clear me'
    ),
    null,
    array[]::uuid[],
    array[]::uuid[],
    null,
    null,
    true
  ),
  5,
  'deleting referenced Preparation with explicit clear advances its revision'
);

select is(
  (select preparation
   from public.recipe_ingredients
   where recipe_id = '94000000-0000-4000-8000-000000000010'
     and position = 3),
  '',
  'explicit clear removes only the selected Preparation text'
);

select is(
  (select version
   from public.recipes
   where id = '94000000-0000-4000-8000-000000000010'),
  5,
  'explicit clear increments the affected recipe version'
);

select is(
  (select count(*)::integer
   from public.recipe_picklist_history
   where account_id = '94000000-0000-4000-8000-000000000001'
     and category = 'preparation'
     and event_type in ('picklist.renamed', 'picklist.merged', 'picklist.deleted')),
  4,
  'rename, merge, replacement, and clear each record picklist history'
);

select is(
  (select count(*)::integer
   from public.recipe_history
   where account_id = '94000000-0000-4000-8000-000000000001'
     and record_id = '94000000-0000-4000-8000-000000000010'
     and event_type = 'recipe.updated'),
  4,
  'each Preparation text rewrite records one recipe history update'
);

select * from finish();
rollback;
