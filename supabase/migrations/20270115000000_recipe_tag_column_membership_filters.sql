create or replace function private.recipe_search_filter_matches(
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
  column_key text;
  column_value text;
begin
  if field_name like 'column_%' then
    column_key := pg_catalog.substr(field_name, 8);
    if column_key not in (
      'occasion_details', 'serves', 'makes', 'equipment', 'cuisine', 'tags',
      'main_ingredients', 'calories', 'total_fat', 'saturated_fat', 'trans_fat',
      'cholesterol', 'sodium', 'total_carbohydrate', 'dietary_fiber', 'total_sugars',
      'added_sugars', 'protein', 'vitamin_d', 'calcium', 'iron', 'potassium',
      'prep_time_minutes', 'mixing_time_minutes', 'marinate_time_minutes',
      'chill_time_minutes', 'freeze_time_minutes', 'cook_time_minutes',
      'bake_time_minutes', 'cooling_time_minutes', 'rest_time_minutes',
      'created_at', 'updated_at', 'pairs_with', 'score', 'starred', 'hearted'
    ) then
      return false;
    end if;

    if column_key = 'tags' then
      return exists (
        select 1
        from pg_catalog.jsonb_array_elements_text(filter->'value') as item(value)
        where item.value = '__blank__'
          and not exists (
            select 1
            from public.recipe_tags as assignment
            where assignment.account_id = target_account_id
              and assignment.recipe_id = target_recipe_id
          )
      ) or exists (
        select 1
        from public.recipe_tags as assignment
        join public.tags as tag
          on tag.account_id = assignment.account_id and tag.id = assignment.tag_id
        join pg_catalog.jsonb_array_elements_text(filter->'value') as item(value)
          on item.value = tag.name
        where assignment.account_id = target_account_id
          and assignment.recipe_id = target_recipe_id
      );
    end if;

    column_value := nullif(
      private.recipe_explorer_column_value(target_account_id, target_recipe_id, column_key),
      ''
    );
    return exists (
      select 1
      from pg_catalog.jsonb_array_elements_text(filter->'value') as item(value)
      where (column_value is null and item.value = '__blank__')
        or column_value = item.value
    );
  end if;

  return private.recipe_search_filter_matches_before_display_column_filters(
    target_account_id,
    target_recipe_id,
    filter
  );
end;
$$;

revoke all on function private.recipe_search_filter_matches(uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function private.recipe_search_filter_matches(uuid, uuid, jsonb)
  to authenticated;

create or replace function public.recipe_search_column_facet_values(
  p_query text default null,
  p_filters jsonb default '[]'::jsonb,
  p_column_keys text[] default '{}',
  p_publication_id uuid default null
)
returns table (column_key text, facet_value text, recipe_count bigint)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  normalized_query text := nullif(pg_catalog.btrim(coalesce(p_query, '')), '');
  parsed_query tsquery;
begin
  if pg_catalog.char_length(coalesce(p_query, '')) > 500 then
    raise exception 'Search text exceeds 500 characters.' using errcode = '22023';
  end if;
  if p_column_keys is null
    or pg_catalog.cardinality(p_column_keys) > 40
    or pg_catalog.array_position(p_column_keys, null) is not null
    or not (p_column_keys <@ array[
      'occasion_details', 'serves', 'makes', 'equipment', 'cuisine', 'tags',
      'main_ingredients', 'calories', 'total_fat', 'saturated_fat', 'trans_fat',
      'cholesterol', 'sodium', 'total_carbohydrate', 'dietary_fiber', 'total_sugars',
      'added_sugars', 'protein', 'vitamin_d', 'calcium', 'iron', 'potassium',
      'prep_time_minutes', 'mixing_time_minutes', 'marinate_time_minutes',
      'chill_time_minutes', 'freeze_time_minutes', 'cook_time_minutes',
      'bake_time_minutes', 'cooling_time_minutes', 'rest_time_minutes',
      'created_at', 'updated_at', 'pairs_with', 'score', 'starred', 'hearted'
    ]::text[])
    or pg_catalog.cardinality(p_column_keys) <> (
      select pg_catalog.count(distinct column_key.value)
      from pg_catalog.unnest(p_column_keys) as column_key(value)
    ) then
    raise exception 'Unsupported recipe display column facet.' using errcode = '22023';
  end if;

  perform result.recipe_id
  from public.search_recipes(p_query, 1, 0, p_filters, 'name', 'asc', p_publication_id) as result;

  if normalized_query is not null then
    parsed_query := websearch_to_tsquery('english', normalized_query);
  end if;

  return query
  with requested_columns as (
    select column_key.value
    from pg_catalog.unnest(p_column_keys) as column_key(value)
  ),
  matching_recipes as (
    select recipe.account_id, recipe.id, requested_columns.value as column_key
    from public.recipes as recipe
    join public.recipe_search_documents as search_document
      on search_document.account_id = recipe.account_id
      and search_document.recipe_id = recipe.id
    cross join requested_columns
    where recipe.trashed_at is null
      and (p_publication_id is null or recipe.publication_id = p_publication_id)
      and (normalized_query is null or search_document.search_vector @@ parsed_query)
      and not exists (
        select 1
        from pg_catalog.jsonb_array_elements(p_filters) as filter_row(value)
        where coalesce(filter_row.value->>'field', '')
            <> 'column_' || requested_columns.value
          and not private.recipe_search_filter_matches(
            recipe.account_id,
            recipe.id,
            filter_row.value
          )
      )
  ),
  tag_facets as (
    select
      matching_recipes.column_key,
      coalesce(tag.name, '__blank__') as facet_value,
      count(distinct matching_recipes.id) as recipe_count
    from matching_recipes
    left join lateral (
      select tag.name
      from public.recipe_tags as assignment
      join public.tags as tag
        on tag.account_id = assignment.account_id and tag.id = assignment.tag_id
      where matching_recipes.column_key = 'tags'
        and assignment.account_id = matching_recipes.account_id
        and assignment.recipe_id = matching_recipes.id
    ) as tag on true
    where matching_recipes.column_key = 'tags'
    group by matching_recipes.column_key, coalesce(tag.name, '__blank__')
  ),
  other_facets as (
    select
      matching_recipes.column_key,
      coalesce(
        nullif(
          private.recipe_explorer_column_value(
            matching_recipes.account_id,
            matching_recipes.id,
            matching_recipes.column_key
          ),
          ''
        ),
        '__blank__'
      ) as facet_value,
      count(distinct matching_recipes.id) as recipe_count
    from matching_recipes
    where matching_recipes.column_key <> 'tags'
    group by matching_recipes.column_key, 2
  )
  select tag_facets.column_key, tag_facets.facet_value, tag_facets.recipe_count
  from tag_facets
  union all
  select other_facets.column_key, other_facets.facet_value, other_facets.recipe_count
  from other_facets
  order by 1, 2;
end;
$$;

revoke all on function public.recipe_search_column_facet_values(text, jsonb, text[], uuid)
  from public, anon;
grant execute on function public.recipe_search_column_facet_values(text, jsonb, text[], uuid)
  to authenticated;
