do $$
declare
  function_source text;
  old_visible_columns constant text :=
    $pattern$'vitamin_d', 'calcium', 'iron', 'potassium'
    ];$pattern$;
  new_visible_columns constant text :=
    $pattern$'vitamin_d', 'calcium', 'iron', 'potassium',
      'made_count', 'last_made_at'
    ];$pattern$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.update_explorer_state_with_legacy_validation(text,jsonb)'::regprocedure
  )
  into function_source;

  if (
    pg_catalog.length(function_source)
    - pg_catalog.length(pg_catalog.replace(function_source, old_visible_columns, ''))
  ) <> 2 * pg_catalog.length(old_visible_columns) then
    raise exception 'Expected recipe display preference validation expressions were not found';
  end if;

  function_source := pg_catalog.replace(function_source, old_visible_columns, new_visible_columns);
  execute function_source;
end;
$$;
