begin;

set local role postgres;
set local search_path = extensions, public;

select plan(6);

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
  '96000000-0000-4000-8000-000000000001',
  'authenticated',
  'authenticated',
  'explorer-column-widths@example.test',
  '',
  now(),
  '{"provider":"email","providers":["email"]}',
  '{}',
  now(),
  now()
);

insert into public.explorer_state (account_id, context_key, state)
values
  (
    '96000000-0000-4000-8000-000000000001',
    'recipes-find',
    '{"schema_version":1,"filters":[],"sort":"name","direction":"asc","view":"list"}'
  ),
  (
    '96000000-0000-4000-8000-000000000001',
    'publications',
    '{"schema_version":1,"filters":[],"sort":"name","direction":"asc","view":"list"}'
  );

select set_config(
  'request.jwt.claims',
  '{"sub":"96000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);
set local role authenticated;

select lives_ok(
  $$
    select public.update_explorer_state(
      'recipes-find',
      '{
        "schema_version":2,
        "filters":[],
        "sort":"name",
        "direction":"asc",
        "view":"list",
        "display_preferences":{
          "visible_columns":[],
          "column_widths":{"name":40,"tags":40}
        }
      }'::jsonb
    )
  $$,
  'recipe explorer columns accept a saved 40px width'
);

select is(
  (
    select state #>> '{display_preferences,column_widths,name}'
    from public.explorer_state
    where account_id = '96000000-0000-4000-8000-000000000001'
      and context_key = 'recipes-find'
  ),
  '40',
  'the compact recipe column width persists'
);

select is(
  (
    select state #>> '{display_preferences,column_widths,tags}'
    from public.explorer_state
    where account_id = '96000000-0000-4000-8000-000000000001'
      and context_key = 'recipes-find'
  ),
  '40',
  'ordinary recipe columns can persist the compact width'
);

select throws_ok(
  $$
    select public.update_explorer_state(
      'recipes-find',
      '{
        "schema_version":2,
        "filters":[],
        "sort":"name",
        "direction":"asc",
        "view":"list",
        "display_preferences":{
          "visible_columns":[],
          "column_widths":{"name":39}
        }
      }'::jsonb
    )
  $$,
  'P0001',
  'Invalid explorer column width',
  'recipe explorer columns still reject widths below 40px'
);

select throws_ok(
  $$
    select public.update_explorer_state(
      'publications',
      '{
        "schema_version":2,
        "filters":[],
        "sort":"name",
        "direction":"asc",
        "view":"list",
        "display_preferences":{
          "visible_columns":[],
          "column_widths":{"tags":40}
        }
      }'::jsonb
    )
  $$,
  'P0001',
  'Invalid explorer column width',
  'publication-list columns retain their existing minimum width'
);

select lives_ok(
  $$
    select public.update_explorer_state(
      'publications',
      '{
        "schema_version":2,
        "filters":[],
        "sort":"name",
        "direction":"asc",
        "view":"list",
        "display_preferences":{
          "visible_columns":[],
          "column_widths":{"tags":96}
        }
      }'::jsonb
    )
  $$,
  'publication-list columns continue accepting their existing minimum width'
);

select * from finish();
rollback;
