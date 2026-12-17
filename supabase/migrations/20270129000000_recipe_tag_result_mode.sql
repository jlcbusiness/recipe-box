do $$
declare
  function_source text;
  old_tag_filter_block constant text :=
    $pattern$    if column_key = 'tags' then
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
    end if;$pattern$;
  new_tag_filter_block constant text :=
    $replacement$    if column_key = 'tags' then
      if filter->>'operator' = 'contains_all' then
        if pg_catalog.jsonb_array_length(filter->'value') = 0 then
          return false;
        end if;
        if exists (
          select 1
          from pg_catalog.jsonb_array_elements_text(filter->'value') as selected(value)
          where selected.value = '__blank__'
        ) then
          if exists (
            select 1
            from pg_catalog.jsonb_array_elements_text(filter->'value') as selected(value)
            where selected.value <> '__blank__'
          ) then
            return false;
          end if;
          return not exists (
            select 1
            from public.recipe_tags as assignment
            where assignment.account_id = target_account_id
              and assignment.recipe_id = target_recipe_id
          );
        end if;
        return not exists (
          select 1
          from pg_catalog.jsonb_array_elements_text(filter->'value') as selected(value)
          where not exists (
            select 1
            from public.recipe_tags as assignment
            join public.tags as tag
              on tag.account_id = assignment.account_id and tag.id = assignment.tag_id
            where assignment.account_id = target_account_id
              and assignment.recipe_id = target_recipe_id
              and tag.name = selected.value
          )
        );
      end if;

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
    end if;$replacement$;
begin
  select pg_catalog.pg_get_functiondef(
    'private.recipe_search_filter_matches_before_made_restore(uuid,uuid,jsonb)'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_tag_filter_block) = 0 then
    raise exception 'Expected recipe tag membership filter anchor was not found.';
  end if;

  execute pg_catalog.replace(function_source, old_tag_filter_block, new_tag_filter_block);
end;
$$;

do $$
declare
  function_identity regprocedure;
  function_source text;
  old_column_operator constant text :=
    $pattern$if operator_name is distinct from 'in'
        or pg_catalog.jsonb_typeof(filter->'value') is distinct from 'array' then$pattern$;
  new_column_operator constant text :=
    $replacement$if (
        operator_name is distinct from 'in'
        and not (field_name = 'column_tags' and operator_name = 'contains_all')
      )
        or pg_catalog.jsonb_typeof(filter->'value') is distinct from 'array' then$replacement$;
begin
  foreach function_identity in array array[
    'public.search_recipes(text,integer,integer,jsonb,text,text,uuid)'::regprocedure,
    'public.search_recipes_before_advanced_rules(text,integer,integer,jsonb,text,text,uuid)'::regprocedure
  ]
  loop
    select pg_catalog.pg_get_functiondef(function_identity::oid)
    into function_source;

    if pg_catalog.strpos(function_source, old_column_operator) = 0 then
      raise exception 'Expected recipe column filter operator anchor was not found in %.',
        function_identity;
    end if;

    execute pg_catalog.replace(function_source, old_column_operator, new_column_operator);
  end loop;
end;
$$;

do $$
declare
  function_source text;
  old_column_filter_validation constant text :=
    $pattern$  if p_state ? 'column_filters' then$pattern$;
  new_column_filter_validation constant text :=
    $replacement$  if p_state ? 'tag_result' then
    if not v_recipe_context
      or jsonb_typeof(p_state->'tag_result') is distinct from 'string'
      or p_state->>'tag_result' not in ('any', 'all') then
      raise exception 'Invalid explorer tag result mode';
    end if;
  end if;

  if p_state ? 'column_filters' then$replacement$;
  old_legacy_validation_call constant text :=
    '  perform public.update_explorer_state_with_legacy_validation(p_context_key, v_legacy_state);';
  new_legacy_validation_call constant text :=
    '  v_legacy_state := v_legacy_state - ''tag_result'';' || E'\n' ||
    '  perform public.update_explorer_state_with_legacy_validation(p_context_key, v_legacy_state);';
begin
  select pg_catalog.pg_get_functiondef(
    'public.update_explorer_state(text,jsonb)'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_column_filter_validation) = 0
    or pg_catalog.strpos(function_source, old_legacy_validation_call) = 0 then
    raise exception 'Expected explorer tag result validation anchors were not found.';
  end if;

  function_source := pg_catalog.replace(
    function_source,
    old_column_filter_validation,
    new_column_filter_validation
  );
  function_source := pg_catalog.replace(
    function_source,
    old_legacy_validation_call,
    new_legacy_validation_call
  );
  execute function_source;
end;
$$;

notify pgrst, 'reload schema';
