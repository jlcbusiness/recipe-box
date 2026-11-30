begin;

set local role postgres;
set local search_path = extensions, public;

select plan(9);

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
  'when-needed-owner@example.test',
  '',
  now(),
  '{"provider":"email","providers":["email"]}',
  '{}',
  now(),
  now()
);

select set_config('request.jwt.claim.sub', '95000000-0000-4000-8000-000000000001', true);

select throws_ok(
  $$
    insert into public.recipes (id, account_id, name, state)
    values (
      '95000000-0000-4000-8000-000000000006',
      '95000000-0000-4000-8000-000000000001',
      'Unsupported state fixture',
      'planned'
    )
  $$,
  '23514',
  null,
  'unsupported recipe states remain rejected'
);

select lives_ok(
  $$
    insert into public.recipes (id, account_id, name, state, made_count, last_made_at)
    values
      (
        '95000000-0000-4000-8000-000000000002',
        '95000000-0000-4000-8000-000000000001',
        'When needed search fixture',
        'when_needed',
        7,
        '2026-03-01 12:00:00+00'::timestamptz
      ),
      (
        '95000000-0000-4000-8000-000000000003',
        '95000000-0000-4000-8000-000000000001',
        'When needed zero fixture',
        'when_needed',
        0,
        null
      ),
      (
        '95000000-0000-4000-8000-000000000004',
        '95000000-0000-4000-8000-000000000001',
        'When needed preserved fixture',
        'when_needed',
        7,
        '2026-03-01 12:00:00+00'::timestamptz
      ),
      (
        '95000000-0000-4000-8000-000000000005',
        '95000000-0000-4000-8000-000000000001',
        'When needed Made fixture',
        'when_needed',
        7,
        '2026-03-01 12:00:00+00'::timestamptz
      )
  $$,
  'When needed recipes accept valid Made data'
);

select is(
  (
    select array_agg(recipe_id)
    from public.search_recipes(
      null,
      100,
      0,
      '[
        {"field":"name","operator":"equals","value":"When needed search fixture"},
        {"field":"state","operator":"in","value":["when_needed"]}
      ]'::jsonb,
      'name',
      'asc',
      null
    )
  ),
  array['95000000-0000-4000-8000-000000000002'::uuid],
  'State filters accept When needed'
);

select is(
  (
    select array_agg(recipe_id)
    from public.search_recipes(
      null,
      100,
      0,
      '[
        {"field":"name","operator":"equals","value":"When needed search fixture"},
        {"field":"made_count","operator":"equals","value":0}
      ]'::jsonb,
      'name',
      'asc',
      null
    )
  ),
  array['95000000-0000-4000-8000-000000000002'::uuid],
  'Made filters treat When needed values as zero'
);

select is(
  (
    select array_agg(recipe_id)
    from public.search_recipes(
      null,
      100,
      0,
      '[
        {"field":"name","operator":"equals","value":"When needed search fixture"},
        {"field":"last_made_at","operator":"is_empty"}
      ]'::jsonb,
      'name',
      'asc',
      null
    )
  ),
  array['95000000-0000-4000-8000-000000000002'::uuid],
  'Last Made filters treat When needed values as empty'
);

update public.recipes
set state = 'tried'
where id = '95000000-0000-4000-8000-000000000003';

select ok(
  (
    select made_count = 1 and last_made_at is not null
    from public.recipes
    where id = '95000000-0000-4000-8000-000000000003'
  ),
  'manually changing When needed to Tried initializes a zero count'
);

update public.recipes
set state = 'tried'
where id = '95000000-0000-4000-8000-000000000004';

select ok(
  (
    select made_count = 7 and last_made_at = '2026-03-01 12:00:00+00'::timestamptz
    from public.recipes
    where id = '95000000-0000-4000-8000-000000000004'
  ),
  'manually changing When needed to Tried preserves positive Made values'
);

select lives_ok(
  $$
    select * from private.mark_recipe_made_at(
      '95000000-0000-4000-8000-000000000005',
      1,
      'UTC',
      '2026-03-08 09:00:00+00'::timestamptz
    )
  $$,
  'the first Made action succeeds for When needed'
);

select ok(
  (
    select state = 'tried'
      and made_count = 1
      and last_made_at = '2026-03-08 09:00:00+00'::timestamptz
    from public.recipes
    where id = '95000000-0000-4000-8000-000000000005'
  ),
  'the first Made action transitions When needed to Tried and resets the count'
);

select * from finish();
rollback;
