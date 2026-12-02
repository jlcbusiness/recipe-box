alter table public.recipe_picklist_values
  add column opinion_color_key text;

alter table public.recipe_picklist_values
  add constraint recipe_picklist_values_opinion_color_key_check
  check (
    opinion_color_key is null
    or (
      category in ('verdict', 'enthusiasm')
      and opinion_color_key in (
        'rose',
        'red',
        'deep_red',
        'burnt_orange',
        'amber',
        'leaf_green',
        'moss',
        'teal',
        'sea_green',
        'blue',
        'indigo',
        'violet',
        'plum',
        'slate',
        'charcoal'
      )
    )
  );

update public.recipe_picklist_values
set opinion_color_key = case
  when category = 'verdict' and display_value = 'Favorite' then 'rose'
  when category = 'verdict' and display_value = 'Delicious' then 'burnt_orange'
  when category = 'verdict' and display_value = 'Staple' then 'leaf_green'
  when category = 'verdict' and display_value = 'Once-a-year-rich' then 'burnt_orange'
  when category = 'verdict' and display_value = 'Practice' then 'blue'
  when category = 'verdict' and display_value = 'Try again' then 'sea_green'
  when category = 'verdict' and display_value = 'Occasionally' then 'indigo'
  when category = 'verdict' and display_value = 'Specific occasion' then 'violet'
  when category = 'verdict' and display_value = 'So-so' then 'slate'
  when category = 'verdict' and display_value = 'No' then 'blue'
  when category = 'verdict' and display_value = 'Hell no' then 'deep_red'
  when category = 'verdict' and display_value = 'MISTAKE' then 'charcoal'
  when category = 'enthusiasm' and display_value = 'Absolutely' then 'amber'
  when category = 'enthusiasm' and display_value = 'Sounds good!' then 'leaf_green'
  when category = 'enthusiasm' and display_value = 'Try' then 'burnt_orange'
  when category = 'enthusiasm' and display_value = 'Specific occasion' then 'violet'
  when category = 'enthusiasm' and display_value = 'Maybe' then 'teal'
  when category = 'enthusiasm' and display_value = 'Eh' then 'slate'
end
where opinion_color_key is null
  and category in ('verdict', 'enthusiasm')
  and display_value in (
    'Favorite',
    'Delicious',
    'Staple',
    'Once-a-year-rich',
    'Practice',
    'Try again',
    'Occasionally',
    'Specific occasion',
    'So-so',
    'No',
    'Hell no',
    'MISTAKE',
    'Absolutely',
    'Sounds good!',
    'Try',
    'Maybe',
    'Eh'
  );

alter table public.recipe_picklist_history
  drop constraint recipe_picklist_history_event_type_check;

alter table public.recipe_picklist_history
  add constraint recipe_picklist_history_event_type_check
  check (
    event_type in (
      'picklist.added',
      'picklist.renamed',
      'picklist.reordered',
      'picklist.deleted',
      'picklist.merged',
      'picklist.color_changed'
    )
  );

do $$
declare
  function_source text;
  old_seed_select constant text :=
    $pattern$  insert into public.recipe_picklist_values (account_id, category, value, sort_order, is_protected)
  select
    target_account_id,
    defaults.category,
    defaults.value,
    defaults.sort_order,
    defaults.is_protected$pattern$;
  new_seed_select constant text :=
    $pattern$  insert into public.recipe_picklist_values (
    account_id, category, value, sort_order, is_protected, opinion_color_key
  )
  select
    target_account_id,
    defaults.category,
    defaults.value,
    defaults.sort_order,
    defaults.is_protected,
    case
      when defaults.category = 'verdict' and defaults.value = 'Favorite' then 'rose'
      when defaults.category = 'verdict' and defaults.value = 'Delicious' then 'burnt_orange'
      when defaults.category = 'verdict' and defaults.value = 'Staple' then 'leaf_green'
      when defaults.category = 'verdict' and defaults.value = 'Once-a-year-rich' then 'burnt_orange'
      when defaults.category = 'verdict' and defaults.value = 'Practice' then 'blue'
      when defaults.category = 'verdict' and defaults.value = 'Try again' then 'sea_green'
      when defaults.category = 'verdict' and defaults.value = 'Occasionally' then 'indigo'
      when defaults.category = 'verdict' and defaults.value = 'Specific occasion' then 'violet'
      when defaults.category = 'verdict' and defaults.value = 'So-so' then 'slate'
      when defaults.category = 'verdict' and defaults.value = 'No' then 'blue'
      when defaults.category = 'verdict' and defaults.value = 'Hell no' then 'deep_red'
      when defaults.category = 'verdict' and defaults.value = 'MISTAKE' then 'charcoal'
      when defaults.category = 'enthusiasm' and defaults.value = 'Absolutely' then 'amber'
      when defaults.category = 'enthusiasm' and defaults.value = 'Sounds good!' then 'leaf_green'
      when defaults.category = 'enthusiasm' and defaults.value = 'Try' then 'burnt_orange'
      when defaults.category = 'enthusiasm' and defaults.value = 'Specific occasion' then 'violet'
      when defaults.category = 'enthusiasm' and defaults.value = 'Maybe' then 'teal'
      when defaults.category = 'enthusiasm' and defaults.value = 'Eh' then 'slate'
    end$pattern$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.seed_recipe_picklists_for_account(uuid)'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_seed_select) = 0 then
    raise exception 'Expected recipe picklist seed insert was not found';
  end if;

  function_source := pg_catalog.replace(function_source, old_seed_select, new_seed_select);
  execute function_source;
end;
$$;

do $$
declare
  function_source text;
  old_snapshot_fields constant text :=
    $pattern$        'is_protected', is_protected
      ) order by sort_order, id$pattern$;
  new_snapshot_fields constant text :=
    $pattern$        'is_protected', is_protected,
        'opinion_color_key', opinion_color_key
      ) order by sort_order, id$pattern$;
  old_action_boundary constant text :=
    $pattern$    operation_type := 'picklist.renamed';
  elsif p_action = 'reorder' then$pattern$;
  new_action_boundary constant text :=
    $pattern$    operation_type := 'picklist.renamed';
  elsif p_action = 'color' then
    if p_category not in ('verdict', 'enthusiasm')
      or p_value_id is null
      or p_value is null
      or p_value not in (
        'rose', 'red', 'deep_red', 'burnt_orange', 'amber', 'leaf_green', 'moss',
        'teal', 'sea_green', 'blue', 'indigo', 'violet', 'plum', 'slate', 'charcoal', 'none'
      ) then
      raise exception 'Choose a valid opinion color.' using errcode = '23514';
    end if;
    perform 1
    from public.recipe_picklist_values
    where account_id = owner_id and category = p_category and id = p_value_id
    for update;
    if not found then
      raise exception 'Picklist value was not found.' using errcode = 'P0002';
    end if;
    update public.recipe_picklist_values
    set opinion_color_key = nullif(p_value, 'none')
    where account_id = owner_id and category = p_category and id = p_value_id;
    new_value_id := p_value_id;
    operation_type := 'picklist.color_changed';
  elsif p_action = 'reorder' then$pattern$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.manage_recipe_picklist(text,text,integer,uuid,text,uuid[],uuid[],uuid,uuid,boolean)'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_snapshot_fields) = 0
    or pg_catalog.strpos(function_source, old_action_boundary) = 0 then
    raise exception 'Expected recipe picklist management fragments were not found';
  end if;

  function_source := pg_catalog.replace(function_source, old_snapshot_fields, new_snapshot_fields);
  function_source := pg_catalog.replace(function_source, old_action_boundary, new_action_boundary);
  execute function_source;
end;
$$;

do $$
declare
  function_source text;
  old_import_values constant text :=
    $pattern$insert into public.recipe_picklist_values (
      id, account_id, category, value, display_value, sort_order, is_protected, created_at
    ) values (
      (record_data->>'id')::uuid, owner_id, record_data->>'category', record_data->>'value',
      record_data->>'display_value', (record_data->>'sort_order')::integer,
      coalesce((record_data->>'is_protected')::boolean, false),
      coalesce(nullif(record_data->>'created_at', '')::timestamptz, now())
    );$pattern$;
  new_import_values constant text :=
    $pattern$insert into public.recipe_picklist_values (
      id, account_id, category, value, display_value, sort_order, is_protected,
      opinion_color_key, created_at
    ) values (
      (record_data->>'id')::uuid, owner_id, record_data->>'category', record_data->>'value',
      record_data->>'display_value', (record_data->>'sort_order')::integer,
      coalesce((record_data->>'is_protected')::boolean, false),
      record_data->>'opinion_color_key',
      coalesce(nullif(record_data->>'created_at', '')::timestamptz, now())
    );$pattern$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.commit_database_import_without_ingredient_sets(uuid,jsonb,jsonb,jsonb,uuid[],uuid[])'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_import_values) = 0 then
    raise exception 'Expected database import picklist insert was not found';
  end if;

  execute pg_catalog.replace(function_source, old_import_values, new_import_values);
end;
$$;
