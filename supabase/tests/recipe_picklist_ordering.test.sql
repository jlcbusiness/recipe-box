begin;

set local role postgres;
set local search_path = extensions, public;

select plan(17);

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
  '95000000-0000-4000-8000-000000000001',
  'authenticated',
  'authenticated',
  'recipe-picklist-ordering@example.test',
  '',
  now(),
  '{"provider":"email","providers":["email"]}',
  '{}',
  now(),
  now()
);

select set_config('request.jwt.claim.sub', '95000000-0000-4000-8000-000000000001', true);

select is(
  (select revision
   from public.recipe_picklist_revisions
   where account_id = '95000000-0000-4000-8000-000000000001'
     and category = 'preparation'),
  1,
  'a new account starts with a Preparation revision'
);

select is(
  public.manage_recipe_picklist(
    'add',
    'preparation',
    1,
    null,
    'Caramelized',
    array[]::uuid[],
    array[]::uuid[],
    null,
    null,
    false
  ),
  2,
  'adding a value before the first label advances the revision'
);

select is(
  (select sort_order
   from public.recipe_picklist_values
   where account_id = '95000000-0000-4000-8000-000000000001'
     and category = 'preparation'
     and display_value = 'Caramelized'),
  0,
  'a value before the first label is inserted at position zero'
);

select throws_ok(
  $$
    select public.manage_recipe_picklist(
      'add',
      'preparation',
      2,
      null,
      '  cARAMELIZED  ',
      array[]::uuid[],
      array[]::uuid[],
      null,
      null,
      false
    )
  $$,
  '23505',
  null,
  'case-insensitive duplicate additions remain rejected'
);

select is(
  (select revision
   from public.recipe_picklist_revisions
   where account_id = '95000000-0000-4000-8000-000000000001'
     and category = 'preparation'),
  2,
  'a duplicate addition does not advance the revision'
);

select is(
  public.manage_recipe_picklist(
    'add',
    'preparation',
    2,
    null,
    'dRied',
    array[]::uuid[],
    array[]::uuid[],
    null,
    null,
    false
  ),
  3,
  'adding a value between existing labels advances the revision'
);

select is(
  (select array_agg(display_value order by sort_order)
   from public.recipe_picklist_values
   where account_id = '95000000-0000-4000-8000-000000000001'
     and category = 'preparation'),
  array[
    'Caramelized', 'chopped', 'crushed', 'cubed', 'diced', 'dRied',
    'melted', 'minced', 'room temperature', 'sifted', 'sliced'
  ]::text[],
  'a between-value insertion preserves casing and existing order'
);

select is(
  public.manage_recipe_picklist(
    'add',
    'preparation',
    3,
    null,
    'ZESTED',
    array[]::uuid[],
    array[]::uuid[],
    null,
    null,
    false
  ),
  4,
  'adding a value after the final label advances the revision'
);

select is(
  (select array_agg(display_value order by sort_order)
   from public.recipe_picklist_values
   where account_id = '95000000-0000-4000-8000-000000000001'
     and category = 'preparation'),
  array[
    'Caramelized', 'chopped', 'crushed', 'cubed', 'diced', 'dRied',
    'melted', 'minced', 'room temperature', 'sifted', 'sliced', 'ZESTED'
  ]::text[],
  'an after-final insertion appends without reordering existing labels'
);

select is(
  public.manage_recipe_picklist(
    'reorder',
    'preparation',
    4,
    null,
    null,
    array[
      (select id from public.recipe_picklist_values where account_id = '95000000-0000-4000-8000-000000000001' and category = 'preparation' and display_value = 'sliced'),
      (select id from public.recipe_picklist_values where account_id = '95000000-0000-4000-8000-000000000001' and category = 'preparation' and display_value = 'chopped'),
      (select id from public.recipe_picklist_values where account_id = '95000000-0000-4000-8000-000000000001' and category = 'preparation' and display_value = 'diced'),
      (select id from public.recipe_picklist_values where account_id = '95000000-0000-4000-8000-000000000001' and category = 'preparation' and display_value = 'Caramelized'),
      (select id from public.recipe_picklist_values where account_id = '95000000-0000-4000-8000-000000000001' and category = 'preparation' and display_value = 'crushed'),
      (select id from public.recipe_picklist_values where account_id = '95000000-0000-4000-8000-000000000001' and category = 'preparation' and display_value = 'cubed'),
      (select id from public.recipe_picklist_values where account_id = '95000000-0000-4000-8000-000000000001' and category = 'preparation' and display_value = 'dRied'),
      (select id from public.recipe_picklist_values where account_id = '95000000-0000-4000-8000-000000000001' and category = 'preparation' and display_value = 'melted'),
      (select id from public.recipe_picklist_values where account_id = '95000000-0000-4000-8000-000000000001' and category = 'preparation' and display_value = 'minced'),
      (select id from public.recipe_picklist_values where account_id = '95000000-0000-4000-8000-000000000001' and category = 'preparation' and display_value = 'room temperature'),
      (select id from public.recipe_picklist_values where account_id = '95000000-0000-4000-8000-000000000001' and category = 'preparation' and display_value = 'sifted'),
      (select id from public.recipe_picklist_values where account_id = '95000000-0000-4000-8000-000000000001' and category = 'preparation' and display_value = 'ZESTED')
    ]::uuid[],
    array[]::uuid[],
    null,
    null,
    false
  ),
  5,
  'manually reordering values remains supported'
);

select is(
  (select array_agg(display_value order by sort_order)
   from public.recipe_picklist_values
   where account_id = '95000000-0000-4000-8000-000000000001'
     and category = 'preparation'),
  array[
    'sliced', 'chopped', 'diced', 'Caramelized', 'crushed', 'cubed',
    'dRied', 'melted', 'minced', 'room temperature', 'sifted', 'ZESTED'
  ]::text[],
  'manual reorder persists the selected order'
);

update public.recipe_picklist_values
set sort_order = sort_order * 2
where account_id = '95000000-0000-4000-8000-000000000001'
  and category = 'preparation';

select is(
  public.manage_recipe_picklist(
    'add',
    'preparation',
    5,
    null,
    'Banana',
    array[]::uuid[],
    array[]::uuid[],
    null,
    null,
    false
  ),
  6,
  'adding after manual reorder advances the revision'
);

select is(
  (select array_agg(display_value order by sort_order)
   from public.recipe_picklist_values
   where account_id = '95000000-0000-4000-8000-000000000001'
     and category = 'preparation'),
  array[
    'Banana', 'sliced', 'chopped', 'diced', 'Caramelized', 'crushed',
    'cubed', 'dRied', 'melted', 'minced', 'room temperature', 'sifted', 'ZESTED'
  ]::text[],
  'insertion follows the first greater label and preserves all old relative order'
);

select is(
  (select array_agg(sort_order order by sort_order)
   from public.recipe_picklist_values
   where account_id = '95000000-0000-4000-8000-000000000001'
     and category = 'preparation'),
  array(select generate_series(0, 12)),
  'insertion renumbers sort positions into a contiguous sequence'
);

select is(
  (select count(*)::integer
   from public.recipe_picklist_history
   where account_id = '95000000-0000-4000-8000-000000000001'
     and category = 'preparation'
     and event_type = 'picklist.added'),
  4,
  'each successful addition records picklist history exactly once'
);

select throws_ok(
  $$
    select public.manage_recipe_picklist(
      'add',
      'preparation',
      5,
      null,
      'Stale Add',
      array[]::uuid[],
      array[]::uuid[],
      null,
      null,
      false
    )
  $$,
  'PT409',
  'Picklist changed in another session.',
  'stale add revisions retain the conflict response'
);

select is(
  (select revision
   from public.recipe_picklist_revisions
   where account_id = '95000000-0000-4000-8000-000000000001'
     and category = 'preparation'),
  6,
  'a stale addition leaves the current revision unchanged'
);

select * from finish();
rollback;
