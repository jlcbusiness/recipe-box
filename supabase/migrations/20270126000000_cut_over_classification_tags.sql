do $$
declare
  function_source text;
  owner_guard constant text :=
    $pattern$  if owner_id is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;$pattern$;
  new_owner_guard constant text :=
    $replacement$  if owner_id is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  if p_food_type_id is not null
    or pg_catalog.cardinality(coalesce(p_meal_type_ids, array[]::uuid[])) > 0
    or pg_catalog.cardinality(coalesce(p_cuisine_ids, array[]::uuid[])) > 0 then
    raise exception 'Legacy classification values must be supplied as tags.'
      using errcode = '23514';
  end if;$replacement$;
  old_insert_columns constant text :=
    $pattern$account_id, name, food_type_id, state, verdict_id, enthusiasm_id,$pattern$;
  new_insert_columns constant text :=
    $replacement$account_id, name, state, verdict_id, enthusiasm_id,$replacement$;
  old_insert_values constant text :=
    $pattern$owner_id, trim(p_name), p_food_type_id, p_state, p_verdict_id,$pattern$;
  new_insert_values constant text :=
    $replacement$owner_id, trim(p_name), p_state, p_verdict_id,$replacement$;
  old_update_column constant text :=
    $pattern$      food_type_id = p_food_type_id,
$pattern$;
  old_classification_assignments constant text :=
    $pattern$  insert into public.recipe_picklist_assignments (account_id, recipe_id, category, picklist_value_id)
  select owner_id, saved_id, 'meal_type', values.value_id
  from unnest(coalesce(p_meal_type_ids, array[]::uuid[])) as values(value_id);

  insert into public.recipe_picklist_assignments (account_id, recipe_id, category, picklist_value_id)
  select owner_id, saved_id, 'cuisine', values.value_id
  from unnest(coalesce(p_cuisine_ids, array[]::uuid[])) as values(value_id);

$pattern$;
  function_identity regprocedure :=
    'public.save_recipe(uuid,integer,text,uuid,text,uuid,uuid,text,text,integer,integer,integer,integer,integer,integer,integer,integer,integer,integer,integer,text,jsonb,uuid[],uuid[],uuid[])'::regprocedure;
begin
  function_source := pg_catalog.pg_get_functiondef(function_identity::oid);
  if pg_catalog.strpos(function_source, owner_guard) = 0
    or pg_catalog.strpos(function_source, old_insert_columns) = 0
    or pg_catalog.strpos(function_source, old_insert_values) = 0
    or pg_catalog.strpos(function_source, old_update_column) = 0
    or pg_catalog.strpos(function_source, old_classification_assignments) = 0 then
    raise exception 'Expected recipe save classification anchors were not found.';
  end if;

  function_source := pg_catalog.replace(function_source, owner_guard, new_owner_guard);
  function_source := pg_catalog.replace(function_source, old_insert_columns, new_insert_columns);
  function_source := pg_catalog.replace(function_source, old_insert_values, new_insert_values);
  function_source := pg_catalog.replace(function_source, old_update_column, '');
  function_source := pg_catalog.replace(
    function_source,
    old_classification_assignments,
    ''
  );
  execute function_source;
end;
$$;

do $$
declare
  function_source text;
  old_food_type_reference constant text :=
    $pattern$    select recipe.id as recipe_id
    from public.recipes as recipe
    where recipe.account_id = p_account_id
      and p_category = 'food_type'
      and recipe.food_type_id = any(p_source_ids)
    union all
$pattern$;
  old_food_type_update constant text :=
    $pattern$    if p_category = 'food_type' then
      update public.recipes
      set food_type_id = case when p_clear then null else p_target_id end,
          version = version + 1
      where account_id = p_account_id and id = affected_recipe_id;
    elsif p_category = 'verdict' then$pattern$;
  new_food_type_update constant text :=
    $replacement$    if p_category = 'verdict' then$replacement$;
  classification_category_list constant text :=
    $pattern$p_category in ('meal_type', 'cuisine', 'equipment')$pattern$;
  function_identity regprocedure :=
    'private.rewrite_recipe_picklist_references(uuid,text,uuid[],uuid,boolean)'::regprocedure;
begin
  function_source := pg_catalog.pg_get_functiondef(function_identity::oid);
  if pg_catalog.strpos(function_source, old_food_type_reference) = 0
    or pg_catalog.strpos(function_source, old_food_type_update) = 0
    or pg_catalog.strpos(function_source, classification_category_list) = 0 then
    raise exception 'Expected recipe picklist rewrite anchors were not found.';
  end if;

  function_source := pg_catalog.replace(function_source, old_food_type_reference, '');
  function_source := pg_catalog.replace(
    function_source,
    old_food_type_update,
    new_food_type_update
  );
  function_source := pg_catalog.replace(
    function_source,
    classification_category_list,
    $replacement$p_category = 'equipment'$replacement$
  );
  execute function_source;
end;
$$;

do $$
declare
  function_source text;
  owner_guard constant text :=
    $pattern$  if owner_id is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;$pattern$;
  new_owner_guard constant text :=
    $replacement$  if owner_id is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  if p_category in ('food_type', 'meal_type', 'cuisine') then
    raise exception 'Classification values must be managed as tags.'
      using errcode = '23514';
  end if;$replacement$;
  old_category_check constant text :=
    $pattern$  if p_category not in (
    'food_type', 'meal_type', 'cuisine', 'equipment', 'verdict', 'enthusiasm',
    'informal_unit', 'unmeasured_phrase', 'time_type', 'preparation'
  ) then$pattern$;
  new_category_check constant text :=
    $replacement$  if p_category is null or p_category not in (
    'equipment', 'verdict', 'enthusiasm', 'informal_unit', 'unmeasured_phrase',
    'time_type', 'preparation'
  ) then$replacement$;
  function_identity regprocedure :=
    'public.manage_recipe_picklist(text,text,integer,uuid,text,uuid[],uuid[],uuid,uuid,boolean)'::regprocedure;
begin
  function_source := pg_catalog.pg_get_functiondef(function_identity::oid);
  if pg_catalog.strpos(function_source, owner_guard) = 0
    or pg_catalog.strpos(function_source, old_category_check) = 0 then
    raise exception 'Expected recipe picklist management anchors were not found.';
  end if;

  function_source := pg_catalog.replace(function_source, owner_guard, new_owner_guard);
  function_source := pg_catalog.replace(
    function_source,
    old_category_check,
    new_category_check
  );
  execute function_source;
end;
$$;

create or replace function private.recipe_picklist_snapshot(
  p_account_id uuid,
  p_recipe_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'verdict', (
      select value.value
      from public.recipe_picklist_values as value
      where value.account_id = recipe.account_id
        and value.id = recipe.verdict_id
    ),
    'enthusiasm', (
      select value.value
      from public.recipe_picklist_values as value
      where value.account_id = recipe.account_id
        and value.id = recipe.enthusiasm_id
    ),
    'publication', (
      select publication.name
      from public.publications as publication
      where publication.account_id = recipe.account_id
        and publication.id = recipe.publication_id
    ),
    'equipment', coalesce((
      select jsonb_agg(value.value order by value.sort_order, value.id)
      from public.recipe_picklist_assignments as assignment
      join public.recipe_picklist_values as value
        on value.account_id = assignment.account_id
        and value.id = assignment.picklist_value_id
      where assignment.account_id = recipe.account_id
        and assignment.recipe_id = recipe.id
        and assignment.category = 'equipment'
    ), '[]'::jsonb)
  )
  from public.recipes as recipe
  where recipe.account_id = p_account_id and recipe.id = p_recipe_id;
$$;

revoke all on function private.recipe_picklist_snapshot(uuid, uuid)
  from public, anon, authenticated;

do $$
declare
  function_identity regprocedure;
  function_source text;
  old_sort_branches constant text :=
    $pattern$        when 'food_type' then food_type.display_value
        when 'meal_type' then picklist_columns.meal_type
        when 'cuisine' then picklist_columns.cuisine
$pattern$;
  old_food_type_join constant text :=
    $pattern$    left join public.recipe_picklist_values as food_type
      on food_type.account_id = recipe.account_id and food_type.id = recipe.food_type_id
$pattern$;
  old_picklist_columns constant text :=
    $pattern$        pg_catalog.string_agg(value.display_value, ', ' order by value.display_value)
          filter (where assignment.category = 'equipment') as equipment,
        pg_catalog.string_agg(value.display_value, ', ' order by value.display_value)
          filter (where assignment.category = 'meal_type') as meal_type,
        pg_catalog.string_agg(value.display_value, ', ' order by value.display_value)
          filter (where assignment.category = 'cuisine') as cuisine$pattern$;
  new_picklist_columns constant text :=
    $replacement$        pg_catalog.string_agg(value.display_value, ', ' order by value.display_value)
          filter (where assignment.category = 'equipment') as equipment$replacement$;
begin
  foreach function_identity in array array[
    'public.search_recipes(text,integer,integer,jsonb,text,text,uuid)'::regprocedure,
    'public.search_recipes_before_advanced_rules(text,integer,integer,jsonb,text,text,uuid)'::regprocedure
  ]
  loop
    function_source := pg_catalog.pg_get_functiondef(function_identity::oid);
    if pg_catalog.strpos(function_source, old_sort_branches) = 0
      or pg_catalog.strpos(function_source, old_food_type_join) = 0
      or pg_catalog.strpos(function_source, old_picklist_columns) = 0 then
      raise exception 'Expected legacy recipe search anchors were not found in %.',
        function_identity;
    end if;

    function_source := pg_catalog.replace(function_source, old_sort_branches, '');
    function_source := pg_catalog.replace(function_source, old_food_type_join, '');
    function_source := pg_catalog.replace(
      function_source,
      old_picklist_columns,
      new_picklist_columns
    );
    execute function_source;
  end loop;
end;
$$;

do $$
declare
  function_source text;
  old_facet_fields constant text :=
    $pattern$'meal_type', 'food_type', 'publication_source'$pattern$;
  new_facet_fields constant text :=
    $replacement$'publication_source'$replacement$;
  old_matching_columns constant text :=
    $pattern$recipe.publication_id, recipe.food_type_id, recipe.enthusiasm_id, recipe.verdict_id,$pattern$;
  new_matching_columns constant text :=
    $replacement$recipe.publication_id, recipe.enthusiasm_id, recipe.verdict_id,$replacement$;
  old_classification_facets constant text :=
    $pattern$    union all
    select coalesce(recipe.food_type_id::text, '__blank__'),
      coalesce(value.display_value, 'No food type'), count(*)
    from matching_recipes as recipe
    left join public.recipe_picklist_values as value
      on value.account_id = recipe.account_id and value.id = recipe.food_type_id
    where p_facet_field = 'food_type'
    group by recipe.food_type_id, value.display_value
    union all
    select coalesce(assignment.picklist_value_id::text, '__blank__'),
      coalesce(value.display_value, 'No meal type'), count(distinct recipe.id)
    from matching_recipes as recipe
    left join public.recipe_picklist_assignments as assignment
      on assignment.account_id = recipe.account_id and assignment.recipe_id = recipe.id
      and assignment.category = 'meal_type'
    left join public.recipe_picklist_values as value
      on value.account_id = recipe.account_id and value.id = assignment.picklist_value_id
    where p_facet_field = 'meal_type'
    group by assignment.picklist_value_id, value.display_value
$pattern$;
  function_identity regprocedure :=
    'public.recipe_search_facet_values(text,jsonb,text,uuid)'::regprocedure;
begin
  function_source := pg_catalog.pg_get_functiondef(function_identity::oid);
  if pg_catalog.strpos(function_source, old_facet_fields) = 0
    or pg_catalog.strpos(function_source, old_matching_columns) = 0
    or pg_catalog.strpos(function_source, old_classification_facets) = 0 then
    raise exception 'Expected recipe facet classification anchors were not found.';
  end if;

  function_source := pg_catalog.replace(function_source, old_facet_fields, new_facet_fields);
  function_source := pg_catalog.replace(
    function_source,
    old_matching_columns,
    new_matching_columns
  );
  function_source := pg_catalog.replace(
    function_source,
    old_classification_facets,
    ''
  );
  execute function_source;
end;
$$;

do $$
declare
  function_source text;
  old_enum_fields constant text := $pattern$'state', 'food_type', 'verdict'$pattern$;
  new_enum_fields constant text := $replacement$'state', 'verdict'$replacement$;
  old_food_type_value constant text :=
    $pattern$when 'food_type' then recipe_row.food_type_id::text$pattern$;
  old_food_type_blank constant text :=
    $pattern$or (field_name = 'food_type' and field_value is null and '__blank__' = any(expected_values))$pattern$;
  old_multi_fields constant text :=
    $pattern$'meal_type', 'cuisine', 'equipment', 'tag'$pattern$;
  new_multi_fields constant text := $replacement$'equipment', 'tag'$replacement$;
  old_meal_blank constant text :=
    $pattern$or (field_name = 'meal_type' and cardinality(actual_values) = 0 and '__blank__' = any(expected_values))$pattern$;
  function_identity regprocedure :=
    'private.recipe_search_filter_matches_legacy(uuid,uuid,jsonb)'::regprocedure;
begin
  function_source := pg_catalog.pg_get_functiondef(function_identity::oid);
  function_source := pg_catalog.replace(function_source, old_enum_fields, new_enum_fields);
  function_source := pg_catalog.replace(function_source, old_food_type_value, '');
  function_source := pg_catalog.replace(function_source, old_food_type_blank, '');
  function_source := pg_catalog.replace(function_source, old_multi_fields, new_multi_fields);
  function_source := pg_catalog.replace(function_source, old_meal_blank, '');
  if pg_catalog.strpos(function_source, 'food_type') > 0
    or pg_catalog.strpos(function_source, 'meal_type') > 0
    or pg_catalog.strpos(function_source, 'cuisine') > 0
    or pg_catalog.strpos(function_source, 'recipe_row.food_type_id') > 0 then
    raise exception 'Recipe search filter still references the removed Food Type column.';
  end if;
  execute function_source;
end;
$$;

do $$
declare
  function_source text;
  old_cuisine_branch constant text :=
    $pattern$    when 'cuisine' then (
      select pg_catalog.string_agg(value.display_value, ', ' order by value.display_value)
      from public.recipe_picklist_assignments as assignment
      join public.recipe_picklist_values as value
        on value.account_id = assignment.account_id and value.id = assignment.picklist_value_id
      where assignment.account_id = recipe.account_id
        and assignment.recipe_id = recipe.id
        and assignment.category = 'cuisine'
    )
$pattern$;
begin
  function_source := pg_catalog.pg_get_functiondef(
    'private.recipe_explorer_column_value(uuid,uuid,text)'::regprocedure
  );
  if pg_catalog.strpos(function_source, old_cuisine_branch) = 0 then
    raise exception 'Expected recipe cuisine column value anchor was not found.';
  end if;
  execute pg_catalog.replace(function_source, old_cuisine_branch, '');
end;
$$;

do $$
declare
  function_source text;
  old_seed_filter_anchor constant text :=
    $pattern$  ) as defaults(category, value, sort_order, is_protected)
  on conflict (account_id, category, value) do nothing;$pattern$;
  new_seed_filter_anchor constant text :=
    $replacement$  ) as defaults(category, value, sort_order, is_protected)
  where defaults.category not in ('food_type', 'meal_type', 'cuisine')
  on conflict (account_id, category, value) do nothing;$replacement$;
begin
  function_source := pg_catalog.pg_get_functiondef(
    'public.seed_recipe_picklists_for_account(uuid)'::regprocedure
  );
  if pg_catalog.strpos(function_source, old_seed_filter_anchor) = 0 then
    raise exception 'Expected recipe picklist seed anchor was not found.';
  end if;
  execute pg_catalog.replace(function_source, old_seed_filter_anchor, new_seed_filter_anchor);
end;
$$;

create or replace function public.seed_classification_tags_for_account(target_account_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  with default_values as (
    select *
    from (values
      ('food_type', 'Casserole', 0, 1),
      ('food_type', 'Roast', 1, 1),
      ('food_type', 'Pie', 2, 1),
      ('food_type', 'Galette', 3, 1),
      ('food_type', 'Pasta', 4, 1),
      ('food_type', 'Soup', 5, 1),
      ('food_type', 'Sauce', 6, 1),
      ('food_type', 'Cake', 7, 1),
      ('food_type', 'Cocktail', 8, 1),
      ('food_type', 'Bread', 9, 1),
      ('food_type', 'Stew', 10, 1),
      ('food_type', 'Salad', 11, 1),
      ('meal_type', 'Breakfast', 0, 2),
      ('meal_type', 'Lunch', 1, 2),
      ('meal_type', 'Dinner', 2, 2),
      ('meal_type', 'Appetizer', 3, 2),
      ('meal_type', 'Side dish', 4, 2),
      ('meal_type', 'Snack', 5, 2),
      ('meal_type', 'Dessert', 6, 2),
      ('meal_type', 'Drink', 7, 2),
      ('meal_type', 'Booze', 8, 2),
      ('meal_type', 'Sauce', 9, 2),
      ('cuisine', 'American', 0, 3),
      ('cuisine', 'Italian', 1, 3),
      ('cuisine', 'Chinese', 2, 3),
      ('cuisine', 'Mexican', 3, 3),
      ('cuisine', 'French', 4, 3),
      ('cuisine', 'Thai', 5, 3),
      ('cuisine', 'Indian', 6, 3),
      ('cuisine', 'Fusion', 7, 3)
    ) as defaults(tag_type, name, sort_order, type_priority)
  ),
  normalized_values as (
    select
      defaults.*,
      pg_catalog.lower(
        pg_catalog.regexp_replace(
          pg_catalog.btrim(defaults.name),
          '[[:space:]]+',
          ' ',
          'g'
        )
      ) as normalized_name
    from default_values as defaults
  ),
  winners as (
    select distinct on (normalized.normalized_name)
      normalized.tag_type,
      normalized.name,
      normalized.sort_order,
      normalized.type_priority,
      normalized.normalized_name
    from normalized_values as normalized
    order by normalized.normalized_name, normalized.type_priority, normalized.sort_order
  ),
  ordered_winners as (
    select
      winner.*,
      coalesce((
        select pg_catalog.max(existing.sort_order)
        from public.tags as existing
        where existing.account_id = target_account_id
      ), -1) + pg_catalog.row_number() over (
        order by winner.type_priority, winner.sort_order, winner.name
      ) as new_sort_order
    from winners as winner
  )
  insert into public.tags (account_id, name, tag_type, sort_order, color_key)
  select
    target_account_id,
    winner.name,
    winner.tag_type,
    winner.new_sort_order,
    preference.color_key
  from ordered_winners as winner
  join public.tag_set_preferences as preference
    on preference.account_id = target_account_id
    and preference.tag_type = winner.tag_type
  where not exists (
    select 1
    from public.tags as existing
    where existing.account_id = target_account_id
      and pg_catalog.lower(
        pg_catalog.regexp_replace(
          pg_catalog.btrim(existing.name),
          '[[:space:]]+',
          ' ',
          'g'
        )
      ) = winner.normalized_name
  )
  order by winner.type_priority, winner.sort_order, winner.name
  on conflict do nothing;
$$;

revoke all on function public.seed_classification_tags_for_account(uuid)
  from public, anon, authenticated;

do $$
declare
  function_source text;
  import_context_anchor constant text :=
  $pattern$perform pg_catalog.set_config('app.database_import_context', 'on', true);$pattern$;
  new_import_context_anchor constant text :=
  $replacement$if exists (
  select 1
  from pg_catalog.jsonb_array_elements(p_records->'recipe_picklist_values') as item(value)
  where item.value->>'category' in ('food_type', 'meal_type', 'cuisine')
  ) or exists (
  select 1
  from pg_catalog.jsonb_array_elements(p_records->'recipe_picklist_assignments') as item(value)
  where item.value->>'category' in ('food_type', 'meal_type', 'cuisine')
  ) or exists (
  select 1
  from pg_catalog.jsonb_array_elements(p_records->'recipes') as item(value)
  where nullif(item.value->>'food_type_id', '') is not null
  ) then
  raise exception 'Legacy classification values must be supplied as tags.'
    using errcode = '23514';
  end if;
  perform pg_catalog.set_config('app.database_import_context', 'on', true);$replacement$;
  function_identity regprocedure :=
  'public.commit_database_import_without_ingredient_sets(uuid,jsonb,jsonb,jsonb,uuid[],uuid[])'::regprocedure;
begin
  function_source := pg_catalog.pg_get_functiondef(function_identity::oid);
  if pg_catalog.strpos(function_source, import_context_anchor) = 0 then
  raise exception 'Expected database import context anchor was not found.';
  end if;
  execute pg_catalog.replace(function_source, import_context_anchor, new_import_context_anchor);
end;
$$;

create or replace function public.seed_recipe_picklist_revisions_after_account_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.recipe_picklist_revisions (account_id, category)
  select new.id, categories.category
  from (values
    ('equipment'),
    ('verdict'),
    ('enthusiasm'),
    ('informal_unit'),
    ('unmeasured_phrase'),
    ('time_type'),
    ('preparation')
  ) as categories(category);
  return new;
end;
$$;

delete from public.recipe_picklist_assignments
where category in ('meal_type', 'cuisine');

alter table public.recipes
  drop constraint recipes_account_id_food_type_category_food_type_id_fkey,
  drop column food_type_category,
  drop column food_type_id;

delete from public.recipe_picklist_values
where category in ('food_type', 'meal_type', 'cuisine');

delete from public.recipe_picklist_revisions
where category in ('food_type', 'meal_type', 'cuisine');

set constraints all immediate;

alter table public.recipe_picklist_values
  drop constraint recipe_picklist_values_category_check,
  add constraint recipe_picklist_values_category_check
    check (category in (
      'equipment', 'verdict', 'enthusiasm', 'informal_unit', 'unmeasured_phrase',
      'time_type', 'preparation'
    ));

alter table public.recipe_picklist_assignments
  drop constraint recipe_picklist_assignments_category_check,
  add constraint recipe_picklist_assignments_category_check
    check (category = 'equipment');

alter table public.recipe_picklist_revisions
  drop constraint recipe_picklist_revisions_category_check,
  add constraint recipe_picklist_revisions_category_check
    check (category in (
      'equipment', 'verdict', 'enthusiasm', 'informal_unit', 'unmeasured_phrase',
      'time_type', 'preparation'
    ));

notify pgrst, 'reload schema';
