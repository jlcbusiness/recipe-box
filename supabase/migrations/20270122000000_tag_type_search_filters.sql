alter function private.recipe_search_filter_matches(uuid, uuid, jsonb)
  rename to recipe_search_filter_matches_before_tag_type;

create function private.recipe_search_filter_matches(
  target_account_id uuid,
  target_recipe_id uuid,
  filter jsonb
)
returns boolean
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  field_name text := filter->>'field';
  operator_name text := filter->>'operator';
  expected_values text[];
  actual_values text[];
begin
  if field_name = 'tag_type' then
    select coalesce(pg_catalog.array_agg(distinct item.value), '{}'::text[])
    into expected_values
    from pg_catalog.jsonb_array_elements_text(filter->'value') as item(value);

    select coalesce(pg_catalog.array_agg(distinct tag.tag_type), '{}'::text[])
    into actual_values
    from public.recipe_tags as assignment
    join public.tags as tag
      on tag.account_id = assignment.account_id and tag.id = assignment.tag_id
    where assignment.account_id = target_account_id
      and assignment.recipe_id = target_recipe_id;

    if pg_catalog.cardinality(actual_values) = 0 then
      actual_values := array['none']::text[];
    end if;

    return case operator_name
      when 'contains_any' then actual_values && expected_values
      when 'contains_all' then actual_values @> expected_values
      when 'does_not_contain' then not (actual_values && expected_values)
      else false
    end;
  end if;

  return coalesce(
    private.recipe_search_filter_matches_before_tag_type(
      target_account_id,
      target_recipe_id,
      filter
    ),
    false
  );
end;
$$;

revoke all on function private.recipe_search_filter_matches(uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function private.recipe_search_filter_matches(uuid, uuid, jsonb)
  to authenticated;
revoke all on function private.recipe_search_filter_matches_before_tag_type(uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function private.recipe_search_filter_matches_before_tag_type(uuid, uuid, jsonb)
  to authenticated;

do $$
declare
  function_identity regprocedure;
  function_source text;
  old_allowed_field_anchor constant text :=
    $pattern$      'main_ingredient', 'main_ingredient_text',$pattern$;
  new_allowed_field_anchor constant text :=
    $pattern$      'main_ingredient', 'main_ingredient_text', 'tag_type',$pattern$;
  old_classification_field_fragment constant text :=
    $pattern$'state', 'food_type', 'verdict', 'enthusiasm', 'publication_id', 'meal_type',
      'cuisine', 'equipment'$pattern$;
  new_classification_field_fragment constant text :=
    $pattern$'state', 'verdict', 'enthusiasm', 'publication_id', 'equipment'$pattern$;
  old_enum_filter_branch constant text :=
    $pattern$elsif field_name in ('state', 'visibility', 'food_type', 'verdict', 'enthusiasm', 'publication_id') then$pattern$;
  new_enum_filter_branch constant text :=
    $pattern$elsif field_name in ('state', 'visibility', 'verdict', 'enthusiasm', 'publication_id') then$pattern$;
  old_multi_filter_branch constant text :=
    $pattern$elsif field_name in ('meal_type', 'cuisine', 'equipment', 'ingredient', 'main_ingredient', 'tag') then$pattern$;
  new_multi_filter_branch constant text :=
    $replacement$    elsif field_name = 'tag_type' then
      if operator_name is null
        or operator_name not in ('contains_any', 'contains_all', 'does_not_contain')
        or pg_catalog.jsonb_typeof(filter->'value') is distinct from 'array'
        or filter ? 'value_to' then
        raise exception 'Tag Type filters require a supported set operator and value array.'
          using errcode = '22023';
      end if;
      if pg_catalog.jsonb_array_length(filter->'value') < 1
        or pg_catalog.jsonb_array_length(filter->'value') > 5 then
        raise exception 'Tag Type filters require between 1 and 5 values.'
          using errcode = '22023';
      end if;
      if exists (
        select 1
        from pg_catalog.jsonb_array_elements(filter->'value') as item(value)
        where pg_catalog.jsonb_typeof(item.value) is distinct from 'string'
          or item.value #>> '{}' not in ('food_type', 'meal_type', 'cuisine', 'ordinary', 'none')
      ) then
        raise exception 'Tag Type filters contain an unsupported value.'
          using errcode = '22023';
      end if;
      if (
        select pg_catalog.count(distinct item.value #>> '{}')
        from pg_catalog.jsonb_array_elements(filter->'value') as item(value)
      ) <> pg_catalog.jsonb_array_length(filter->'value') then
        raise exception 'Tag Type filters cannot contain duplicate values.'
          using errcode = '22023';
      end if;
    elsif field_name in (
      'equipment', 'ingredient', 'main_ingredient', 'tag'
    ) then$replacement$;
  old_sort_fragment constant text :=
    $pattern$'occasion_details', 'serves', 'equipment', 'food_type', 'meal_type', 'cuisine',$pattern$;
  new_sort_fragment constant text :=
    $pattern$'occasion_details', 'serves', 'equipment',$pattern$;
  old_column_field_fragment constant text :=
    $pattern$'column_cuisine', 'column_tags'$pattern$;
  new_column_field_fragment constant text :=
    $pattern$'column_tags'$pattern$;
  old_column_filter_start constant text := $pattern$if field_name like 'column_%' then$pattern$;
  new_column_filter_start constant text :=
    $replacement$if field_name in ('column_food_type', 'column_meal_type', 'column_cuisine') then
      raise exception 'Retired recipe classification columns cannot be filtered.'
        using errcode = '22023';
    elsif field_name like 'column_%' then$replacement$;
  old_column_filter_start_after_branch constant text :=
    $pattern$elsif field_name like 'column_%' then$pattern$;
  new_column_filter_start_after_branch constant text :=
    $replacement$elsif field_name in ('column_food_type', 'column_meal_type', 'column_cuisine') then
      raise exception 'Retired recipe classification columns cannot be filtered.'
        using errcode = '22023';
    elsif field_name like 'column_%' then$replacement$;
begin
  foreach function_identity in array array[
    'public.search_recipes(text,integer,integer,jsonb,text,text,uuid)'::regprocedure,
    'public.search_recipes_before_advanced_rules(text,integer,integer,jsonb,text,text,uuid)'::regprocedure
  ]
  loop
    select pg_catalog.pg_get_functiondef(function_identity::oid)
    into function_source;

    if pg_catalog.strpos(function_source, old_allowed_field_anchor) = 0
      or pg_catalog.strpos(function_source, old_classification_field_fragment) = 0
      or pg_catalog.strpos(function_source, old_enum_filter_branch) = 0
      or pg_catalog.strpos(function_source, old_multi_filter_branch) = 0
      or pg_catalog.strpos(function_source, old_sort_fragment) = 0
      or pg_catalog.strpos(function_source, old_column_field_fragment) = 0 then
      raise exception 'Expected recipe search Tag Type validation anchors were not found in %.',
        function_identity;
    end if;

    function_source := pg_catalog.replace(
      function_source,
      old_allowed_field_anchor,
      new_allowed_field_anchor
    );
    function_source := pg_catalog.replace(
      function_source,
      old_classification_field_fragment,
      new_classification_field_fragment
    );
    function_source := pg_catalog.replace(
      function_source,
      old_enum_filter_branch,
      new_enum_filter_branch
    );
    function_source := pg_catalog.replace(
      function_source,
      old_multi_filter_branch,
      new_multi_filter_branch
    );
    function_source := pg_catalog.replace(
      function_source,
      old_sort_fragment,
      new_sort_fragment
    );
    function_source := pg_catalog.replace(
      function_source,
      old_column_field_fragment,
      new_column_field_fragment
    );
    if pg_catalog.strpos(function_source, old_column_filter_start) > 0 then
      function_source := pg_catalog.replace(
        function_source,
        old_column_filter_start,
        new_column_filter_start
      );
    elsif pg_catalog.strpos(function_source, old_column_filter_start_after_branch) > 0 then
      function_source := pg_catalog.replace(
        function_source,
        old_column_filter_start_after_branch,
        new_column_filter_start_after_branch
      );
    else
      raise exception 'Expected retired recipe column filter anchor was not found in %.',
        function_identity;
    end if;
    execute function_source;
  end loop;
end;
$$;

do $$
declare
  function_source text;
  old_facet_columns constant text :=
    $pattern$'occasion_details', 'serves', 'makes', 'equipment', 'cuisine', 'tags'$pattern$;
  new_facet_columns constant text :=
    $pattern$'occasion_details', 'serves', 'makes', 'equipment', 'tags'$pattern$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.recipe_search_column_facet_values(text,jsonb,text[],uuid)'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_facet_columns) = 0 then
    raise exception 'Expected retired recipe column facet anchor was not found.';
  end if;

  execute pg_catalog.replace(function_source, old_facet_columns, new_facet_columns);
end;
$$;

notify pgrst, 'reload schema';
