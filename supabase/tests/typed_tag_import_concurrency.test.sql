begin;

set local role postgres;
set local search_path = extensions, public;

select plan(17);

select has_column(
  'public',
  'tag_catalog_revisions',
  'assignment_revision',
  'tag assignment changes have an account-scoped revision'
);

select ok(
  pg_catalog.to_regprocedure(
    'public.commit_database_import_with_media_sources(uuid,jsonb,jsonb,jsonb,uuid[],uuid[],jsonb,integer,bigint,jsonb)'
  ) is not null,
  'imports commit while synchronizing tag catalog and assignment revisions'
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
  '8a000000-0000-4000-8000-000000000001',
  'authenticated',
  'authenticated',
  'typed-tag-import-revision@example.test',
  '',
  now(),
  '{"provider":"email","providers":["email"]}',
  '{}',
  now(),
  now()
);

insert into public.publications (id, account_id, publication_type, name)
values (
  '8a000000-0000-4000-8000-000000000002',
  '8a000000-0000-4000-8000-000000000001',
  'book',
  'Revision publication'
);

insert into public.recipes (id, account_id, publication_id, name, state)
values (
  '8a000000-0000-4000-8000-000000000003',
  '8a000000-0000-4000-8000-000000000001',
  '8a000000-0000-4000-8000-000000000002',
  'Revision recipe',
  'want_to_try'
);

insert into public.tags (id, account_id, name, tag_type)
values (
  '8a000000-0000-4000-8000-000000000004',
  '8a000000-0000-4000-8000-000000000001',
  'Revision tag',
  'ordinary'
);

create temporary table tag_revision_baseline as
select revision, assignment_revision
from public.tag_catalog_revisions
where account_id = '8a000000-0000-4000-8000-000000000001';

select ok(
  (
    select snapshot ? 'tag_revisions'
      and jsonb_array_length(snapshot->'records'->'tag_set_preferences') = 3
      and (snapshot->'tag_revisions'->>'catalog')::integer = baseline.revision
      and (snapshot->'tag_revisions'->>'assignments')::bigint = baseline.assignment_revision
    from public.read_export_snapshot('8a000000-0000-4000-8000-000000000001')
      as exported(snapshot)
    cross join tag_revision_baseline as baseline
  ),
  'one export snapshot contains set colors and both revision values'
);

insert into public.recipe_tags (account_id, recipe_id, tag_id)
values (
  '8a000000-0000-4000-8000-000000000001',
  '8a000000-0000-4000-8000-000000000003',
  '8a000000-0000-4000-8000-000000000004'
);

select is(
  (
    select assignment_revision
    from public.tag_catalog_revisions
    where account_id = '8a000000-0000-4000-8000-000000000001'
  ),
  (select assignment_revision + 1 from tag_revision_baseline),
  'recipe tag insertion advances the account assignment revision'
);

insert into public.publication_tags (account_id, publication_id, tag_id)
values (
  '8a000000-0000-4000-8000-000000000001',
  '8a000000-0000-4000-8000-000000000002',
  '8a000000-0000-4000-8000-000000000004'
);

select is(
  (
    select assignment_revision
    from public.tag_catalog_revisions
    where account_id = '8a000000-0000-4000-8000-000000000001'
  ),
  (select assignment_revision + 2 from tag_revision_baseline),
  'publication tag insertion advances the account assignment revision'
);

delete from public.recipe_tags
where account_id = '8a000000-0000-4000-8000-000000000001'
  and recipe_id = '8a000000-0000-4000-8000-000000000003';

select is(
  (
    select assignment_revision
    from public.tag_catalog_revisions
    where account_id = '8a000000-0000-4000-8000-000000000001'
  ),
  (select assignment_revision + 3 from tag_revision_baseline),
  'recipe tag deletion advances the account assignment revision'
);

delete from public.publications
where account_id = '8a000000-0000-4000-8000-000000000001'
  and id = '8a000000-0000-4000-8000-000000000002';

select is(
  (
    select assignment_revision
    from public.tag_catalog_revisions
    where account_id = '8a000000-0000-4000-8000-000000000001'
  ),
  (select assignment_revision + 4 from tag_revision_baseline),
  'cascading publication tag deletion advances the account assignment revision'
);

create temporary table stale_import_baseline as
select revision, assignment_revision
from public.tag_catalog_revisions
where account_id = '8a000000-0000-4000-8000-000000000001';

select set_config('request.jwt.claim.role', 'service_role', true);

select throws_ok(
  $$
    select public.commit_database_import_with_media_sources(
      '8a000000-0000-4000-8000-000000000001',
      '{}'::jsonb,
      '{}'::jsonb,
      '[]'::jsonb,
      array[]::uuid[],
      array[]::uuid[],
      '[]'::jsonb,
      0,
      0::bigint,
      '[]'::jsonb
    )
  $$,
  'PT409',
  'Tag catalog or assignment revision changed.',
  'a stale tag revision rejects the import before writing'
);

select throws_ok(
  $$
    select public.commit_database_import_with_media_sources(
      '8a000000-0000-4000-8000-000000000001',
      '{}'::jsonb,
      '{}'::jsonb,
      '[]'::jsonb,
      array[]::uuid[],
      array[]::uuid[],
      '[]'::jsonb,
      (
        select revision
        from public.tag_catalog_revisions
        where account_id = '8a000000-0000-4000-8000-000000000001'
      ),
      (
        select assignment_revision
        from public.tag_catalog_revisions
        where account_id = '8a000000-0000-4000-8000-000000000001'
      ),
      '[{
        "tagId":"8a000000-0000-4000-8000-000000000004",
        "tagName":"Revision tag",
        "previousType":"ordinary",
        "nextType":"food_type",
        "recipeAssignmentCount":1,
        "publicationAssignmentCount":1
      }]'::jsonb
    )
  $$,
  'PT409',
  'Tag assignments changed after preview.',
  'a reviewed impact that no longer matches assignments rejects the import'
);

select is(
  (
    select jsonb_build_array(revision, assignment_revision)
    from public.tag_catalog_revisions
    where account_id = '8a000000-0000-4000-8000-000000000001'
  ),
  (
    select jsonb_build_array(revision, assignment_revision)
    from stale_import_baseline
  ),
  'a stale import leaves both tag revisions unchanged'
);

select is(
  (
    select jsonb_array_length(snapshot->'records'->'recipe_tags')
      + jsonb_array_length(snapshot->'records'->'publication_tags')
    from public.read_export_snapshot('8a000000-0000-4000-8000-000000000001')
      as exported(snapshot)
  ),
  0,
  'the stale import leaves recipe and publication assignments unchanged'
);

select lives_ok(
  $$
    select public.commit_database_import_with_media_sources(
      '8a000000-0000-4000-8000-000000000001',
      '{}'::jsonb,
      '{
        "recipes": [],
        "publications": [],
        "recipe_picklist_values": [],
        "recipe_picklist_assignments": [],
        "ingredients": [],
        "recipe_ingredients": [],
        "recipe_ingredient_sets": [],
        "recipe_ingredient_measurements": [],
        "recipe_steps": [],
        "recipe_step_mentions": [],
        "recipe_site_listings": [],
        "recipe_pairings": [],
        "recipe_references": [],
        "ingredient_densities": [],
        "ingredient_nutrition_profiles": [],
        "ingredient_measure_equivalents": [],
        "tags": [{
          "id": "8a000000-0000-4000-8000-000000000005",
          "name": "Imported breakfast",
          "sort_order": 0,
          "color_key": "grey",
          "tag_type": "food_type"
        }],
        "recipe_tags": [],
        "publication_tags": [],
        "tag_set_preferences": [
          {"tag_type":"food_type","color_key":"mint"},
          {"tag_type":"meal_type","color_key":"orchid"},
          {"tag_type":"cuisine","color_key":"peach"}
        ],
        "explorer_state": [],
        "media_assets": [],
        "recipe_time_entries": []
      }'::jsonb,
      '[]'::jsonb,
      array[]::uuid[],
      array[]::uuid[],
      '[]'::jsonb,
      (
        select revision
        from public.tag_catalog_revisions
        where account_id = '8a000000-0000-4000-8000-000000000001'
      ),
      (
        select assignment_revision
        from public.tag_catalog_revisions
        where account_id = '8a000000-0000-4000-8000-000000000001'
      ),
      '[]'::jsonb
    )
  $$,
  'a current reviewed import inserts typed tags and restores set preferences'
);

select is(
  (
    select jsonb_build_array(tag_type, color_key)
    from public.tags
    where account_id = '8a000000-0000-4000-8000-000000000001'
      and id = '8a000000-0000-4000-8000-000000000005'
  ),
  '["food_type","mint"]'::jsonb,
  'an imported typed tag receives its restored set color'
);

select is(
  (
    select jsonb_object_agg(tag_type, color_key)
    from public.tag_set_preferences
    where account_id = '8a000000-0000-4000-8000-000000000001'
  ),
  '{"food_type":"mint","meal_type":"orchid","cuisine":"peach"}'::jsonb,
  'a full import restores all three tag set colors'
);

select is(
  (
    select revision
    from public.tag_catalog_revisions
    where account_id = '8a000000-0000-4000-8000-000000000001'
  ),
  (select revision + 1 from stale_import_baseline),
  'a successful import advances the catalog revision once'
);

insert into public.publications (id, account_id, publication_type, name)
values (
  '8a000000-0000-4000-8000-000000000006',
  '8a000000-0000-4000-8000-000000000001',
  'book',
  'Cleanup publication'
);

insert into public.recipes (id, account_id, publication_id, name, state)
values (
  '8a000000-0000-4000-8000-000000000007',
  '8a000000-0000-4000-8000-000000000001',
  '8a000000-0000-4000-8000-000000000006',
  'Cleanup recipe',
  'want_to_try'
);

insert into public.recipe_tags (account_id, recipe_id, tag_id)
values (
  '8a000000-0000-4000-8000-000000000001',
  '8a000000-0000-4000-8000-000000000007',
  '8a000000-0000-4000-8000-000000000005'
);

insert into public.publication_tags (account_id, publication_id, tag_id)
values (
  '8a000000-0000-4000-8000-000000000001',
  '8a000000-0000-4000-8000-000000000006',
  '8a000000-0000-4000-8000-000000000005'
);

select lives_ok(
  $$
    delete from auth.users
    where id = '8a000000-0000-4000-8000-000000000001'
  $$,
  'account deletion can cascade tag assignments without recreating its revision'
);

select is(
  (
    select count(*)
    from public.tag_catalog_revisions
    where account_id = '8a000000-0000-4000-8000-000000000001'
  ),
  0::bigint,
  'account deletion removes its tag revisions'
);

select * from finish();
rollback;
