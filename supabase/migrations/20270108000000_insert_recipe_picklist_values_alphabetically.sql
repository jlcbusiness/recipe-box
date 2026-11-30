do $$
declare
  function_definition text := pg_catalog.pg_get_functiondef(
    'public.manage_recipe_picklist(text, text, integer, uuid, text, uuid[], uuid[], uuid, uuid, boolean)'::regprocedure
  );
  old_add_ordering constant text := $old$
    select coalesce(max(sort_order) + 1, 0)
    into current_count
    from public.recipe_picklist_values
    where account_id = owner_id and category = p_category;
    insert into public.recipe_picklist_values (
      id, account_id, category, value, display_value, sort_order, is_protected
    ) values (
      new_value_id, owner_id, p_category, stored_value, normalized_value, current_count, false
    );
$old$;
  new_add_ordering constant text := $new$
    select coalesce(
      min(existing.position) filter (
        where pg_catalog.lower(existing.display_value) > pg_catalog.lower(normalized_value)
      ),
      count(*)
    )
    into current_count
    from (
      select
        value.display_value,
        (row_number() over (order by value.sort_order, value.id) - 1)::integer as position
      from public.recipe_picklist_values as value
      where value.account_id = owner_id and value.category = p_category
    ) as existing;

    with ordered as (
      select
        value.id,
        (row_number() over (order by value.sort_order, value.id) - 1)::integer as position
      from public.recipe_picklist_values as value
      where value.account_id = owner_id and value.category = p_category
    )
    update public.recipe_picklist_values as value
    set sort_order = ordered.position
      + case when ordered.position >= current_count then 1 else 0 end
    from ordered
    where value.account_id = owner_id
      and value.category = p_category
      and value.id = ordered.id;

    insert into public.recipe_picklist_values (
      id, account_id, category, value, display_value, sort_order, is_protected
    ) values (
      new_value_id, owner_id, p_category, stored_value, normalized_value, current_count, false
    );
$new$;
begin
  if (
    pg_catalog.length(function_definition)
    - pg_catalog.length(pg_catalog.replace(function_definition, old_add_ordering, ''))
  ) / pg_catalog.length(old_add_ordering) <> 1 then
    raise exception 'Could not extend recipe picklist alphabetical insertion.';
  end if;

  function_definition := pg_catalog.replace(
    function_definition, old_add_ordering, new_add_ordering
  );
  execute function_definition;
end
$$;
