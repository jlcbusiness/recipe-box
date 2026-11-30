begin;

set local role postgres;
set local search_path = extensions, public;

select plan(10);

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
  'a1000000-0000-4000-8000-000000000001',
  'authenticated',
  'authenticated',
  'publication-optional-author@example.test',
  '',
  now(),
  '{"provider":"email","providers":["email"]}',
  '{}',
  now(),
  now()
);

select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000001', true);

select lives_ok(
  $$
    select public.create_publication(
      'Magazine With Author',
      'magazine',
      '  Dana Editor  ',
      null,
      null,
      null,
      null,
      null,
      array[]::uuid[]
    )
  $$,
  'a Magazine can be created with an Author'
);

select is(
  (select author from public.publications where name = 'Magazine With Author'),
  'Dana Editor',
  'a Magazine Author is trimmed and saved'
);

select lives_ok(
  $$
    select public.create_publication(
      'Magazine Without Author',
      'magazine',
      null,
      null,
      null,
      null,
      null,
      null,
      array[]::uuid[]
    )
  $$,
  'a Magazine can be created without an Author'
);

select is(
  (select author from public.publications where name = 'Magazine Without Author'),
  null::text,
  'an omitted Magazine Author is null'
);

select lives_ok(
  $$
    select public.create_publication(
      'Site With Author',
      'site',
      '  Alex Writer  ',
      null,
      null,
      null,
      null,
      'https://site.example.test',
      array[]::uuid[]
    )
  $$,
  'a Site can be created with an Author'
);

select is(
  (select author from public.publications where name = 'Site With Author'),
  'Alex Writer',
  'a Site Author is trimmed and saved'
);

select lives_ok(
  $$
    select * from public.update_publication(
      (select id from public.publications where name = 'Site With Author'),
      1,
      'Site With Author',
      null,
      null,
      null,
      null,
      'https://site.example.test',
      array[]::uuid[]
    )
  $$,
  'a Site Author can be cleared'
);

select is(
  (select author from public.publications where name = 'Site With Author'),
  null::text,
  'clearing a Site Author stores null'
);

select lives_ok(
  $$
    select public.create_publication(
      'Book With Author',
      'book',
      'Book Author',
      null,
      null,
      null,
      null,
      null,
      array[]::uuid[]
    )
  $$,
  'a Book can still be created with an Author'
);

select is(
  (select author from public.publications where name = 'Book With Author'),
  'Book Author',
  'the Book Author is preserved'
);

select * from finish();

rollback;
