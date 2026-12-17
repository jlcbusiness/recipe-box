do $$
declare
  function_identity regprocedure :=
    'public.search_recipes(text,integer,integer,jsonb,text,text,uuid)'::regprocedure;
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
  function_source := pg_catalog.pg_get_functiondef(function_identity::oid);
  if pg_catalog.strpos(function_source, old_search_match) = 0 then
    raise exception 'Expected recipe search text-match anchor was not found in %.',
      function_identity;
  end if;

  function_source := pg_catalog.replace(function_source, old_search_match, new_search_match);
  execute function_source;
end;
$$;
