do $$
declare
  function_source text;
  old_recipe_filter_fields constant text :=
    $pattern$'ingredient', 'main_ingredient', 'state', 'food_type', 'verdict', 'enthusiasm', 'publication_id',
      'meal_type', 'cuisine', 'equipment', 'tag', 'serves', 'prep_time_minutes',$pattern$;
  new_recipe_filter_fields constant text :=
    $replacement$'ingredient', 'main_ingredient', 'tag_type', 'state', 'verdict', 'enthusiasm', 'publication_id',
      'equipment', 'tag', 'serves', 'prep_time_minutes',$replacement$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.update_explorer_state_v1(text,jsonb)'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_recipe_filter_fields) = 0 then
    raise exception 'Expected explorer recipe filter fields were not found.';
  end if;

  execute pg_catalog.replace(
    function_source,
    old_recipe_filter_fields,
    new_recipe_filter_fields
  );
end;
$$;

notify pgrst, 'reload schema';
