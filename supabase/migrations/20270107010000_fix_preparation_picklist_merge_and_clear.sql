do $$
declare
  function_definition text := pg_catalog.pg_get_functiondef(
    'public.manage_recipe_picklist(text, text, integer, uuid, text, uuid[], uuid[], uuid, uuid, boolean)'::regprocedure
  );
  old_merge_rewrite constant text := $old$
    reference_ids := private.rewrite_recipe_picklist_references(
      owner_id, p_category, source_ids, target_id, false
    );
$old$;
  new_merge_rewrite constant text := $new$
    if p_category = 'preparation' then
      select array_agg(value.display_value order by value.id)
      into source_labels
      from public.recipe_picklist_values as value
      where value.account_id = owner_id
        and value.category = p_category
        and value.id = any(source_ids);
      if target_id is not null then
        select value.display_value
        into target_label
        from public.recipe_picklist_values as value
        where value.account_id = owner_id
          and value.category = p_category
          and value.id = target_id;
      end if;
      reference_ids := private.rewrite_recipe_preparation_references(
        owner_id, source_labels, target_label, false
      );
    else
      reference_ids := private.rewrite_recipe_picklist_references(
        owner_id, p_category, source_ids, target_id, false
      );
    end if;
$new$;
  old_clear_check constant text := $old$
    elsif p_clear_optional and p_category not in (
      'food_type', 'meal_type', 'cuisine', 'equipment', 'verdict', 'enthusiasm'
    ) then
$old$;
  new_clear_check constant text := $new$
    elsif p_clear_optional and p_category not in (
      'food_type', 'meal_type', 'cuisine', 'equipment', 'verdict', 'enthusiasm',
      'preparation'
    ) then
$new$;
begin
  if pg_catalog.strpos(function_definition, old_merge_rewrite) > 0 then
    function_definition := pg_catalog.replace(
      function_definition, old_merge_rewrite, new_merge_rewrite
    );
  elsif pg_catalog.strpos(function_definition, new_merge_rewrite) = 0 then
    raise exception 'Could not extend Preparation picklist merge behavior.';
  end if;

  if pg_catalog.strpos(function_definition, old_clear_check) > 0 then
    function_definition := pg_catalog.replace(
      function_definition, old_clear_check, new_clear_check
    );
  elsif pg_catalog.strpos(function_definition, new_clear_check) = 0 then
    raise exception 'Could not allow explicit Preparation clears.';
  end if;

  execute function_definition;
end
$$;
