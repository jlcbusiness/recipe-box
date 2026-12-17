begin;

set local role postgres;
set local search_path = extensions, public;

select plan(12);

select has_column(
  'public',
  'tags',
  'tag_type',
  'tags store an optional classification set'
);

select has_table(
  'public',
  'tag_set_preferences',
  'classification set preferences have account-owned storage'
);

select ok(
  pg_catalog.to_regprocedure(
    'public.manage_tag_set_value(text,integer,text,uuid,text,uuid[],integer,integer)'
  ) is not null,
  'tag set values are managed through an authenticated RPC'
);

select ok(
  pg_catalog.to_regprocedure('public.set_tag_set_color(text,text,integer)') is not null,
  'tag set colors are updated through an authenticated RPC'
);

select has_column(
  'public',
  'tag_set_preferences',
  'tag_type',
  'set preferences identify their tag type'
);

select has_column(
  'public',
  'tag_set_preferences',
  'color_key',
  'each set has a shared color preference'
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
values
  (
    '88000000-0000-4000-8000-000000000001',
    'authenticated',
    'authenticated',
    'typed-tags-owner@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"]}',
    '{}',
    now(),
    now()
  ),
  (
    '88000000-0000-4000-8000-000000000002',
    'authenticated',
    'authenticated',
    'typed-tags-other@example.test',
    '',
    now(),
    '{"provider":"email","providers":["email"]}',
    '{}',
    now(),
    now()
  );

select is(
  (select count(*)::integer
   from public.tag_set_preferences
   where account_id = '88000000-0000-4000-8000-000000000001'),
  3,
  'new accounts receive one preference for each classification set'
);

insert into public.tags (account_id, name)
values ('88000000-0000-4000-8000-000000000001', '  Whole   Grain  ');

select is(
  (select name from public.tags
   where account_id = '88000000-0000-4000-8000-000000000001'
     and pg_catalog.lower(name) = 'whole grain'),
  'Whole Grain',
  'tag names collapse internal whitespace'
);

select throws_ok(
  $$
    insert into public.tags (account_id, name)
    values ('88000000-0000-4000-8000-000000000001', 'whole grain')
  $$,
  '23505',
  'duplicate key value violates unique constraint "tags_account_name_normalized_idx"',
  'normalized tag names remain unique per account'
);

select throws_ok(
  $$
    insert into public.tags (account_id, name, tag_type)
    values ('88000000-0000-4000-8000-000000000001', 'Invalid type', 'none')
  $$,
  '23514',
  'new row for relation "tags" violates check constraint "tags_tag_type_check"',
  'tag type is restricted to the supported classifications'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '88000000-0000-4000-8000-000000000001', true);

select is(
  (select count(*)::integer
   from public.tag_set_preferences
   where account_id = '88000000-0000-4000-8000-000000000001'),
  3,
  'an account can read its own set preferences'
);

select set_config('request.jwt.claim.sub', '88000000-0000-4000-8000-000000000002', true);

select is(
  (select count(*)::integer
   from public.tag_set_preferences
   where account_id = '88000000-0000-4000-8000-000000000001'),
  0,
  'another account cannot read set preferences'
);

reset role;

select * from finish();
rollback;
