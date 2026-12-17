create or replace function private.recipe_has_matching_tag_name(
  target_account_id uuid,
  target_recipe_id uuid,
  normalized_query text
)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from public.recipe_tags as assignment
    join public.tags as tag
      on tag.account_id = assignment.account_id
      and tag.id = assignment.tag_id
    where assignment.account_id = target_account_id
      and assignment.recipe_id = target_recipe_id
      and pg_catalog.to_tsvector('simple', tag.name)
        @@ pg_catalog.websearch_to_tsquery('simple', normalized_query)
  );
$$;

revoke all on function private.recipe_has_matching_tag_name(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function private.recipe_has_matching_tag_name(uuid, uuid, text)
  to authenticated;

do $$
declare
  function_identity regprocedure;
  function_source text;
  old_search_match constant text :=
    $pattern$and (normalized_query is null or search_document.search_vector @@ parsed_query)$pattern$;
  new_search_match constant text :=
    $replacement$and (
        normalized_query is null
        or search_document.search_vector @@ parsed_query
        or (
          parsed_query = ''::tsquery
          and private.recipe_has_matching_tag_name(
            recipe.account_id,
            recipe.id,
            normalized_query
          )
        )
      )$replacement$;
begin
  foreach function_identity in array array[
    'public.search_recipes_before_advanced_rules(text,integer,integer,jsonb,text,text,uuid)'::regprocedure,
    'public.recipe_search_facet_values(text,jsonb,text,uuid)'::regprocedure,
    'public.recipe_search_column_facet_values(text,jsonb,text[],uuid)'::regprocedure
  ]
  loop
    function_source := pg_catalog.pg_get_functiondef(function_identity::oid);
    if pg_catalog.strpos(function_source, old_search_match) = 0 then
      raise exception 'Expected recipe search text-match anchor was not found in %.',
        function_identity;
    end if;

    function_source := pg_catalog.replace(function_source, old_search_match, new_search_match);
    execute function_source;
  end loop;
end;
$$;
