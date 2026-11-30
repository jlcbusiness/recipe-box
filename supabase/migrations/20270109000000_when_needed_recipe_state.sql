alter table public.recipes
  drop constraint recipes_state_check,
  add constraint recipes_state_check check (
    state in ('want_to_try', 'when_needed', 'tried', 'will_not_try')
  ),
  drop constraint recipes_check,
  add constraint recipes_check check (
    (state = 'want_to_try' and verdict_id is null and reason is null)
    or (state = 'when_needed'
      and verdict_id is null
      and enthusiasm_id is null
      and occasion_details is null
      and reason is null)
    or (state = 'tried' and enthusiasm_id is null and reason is null)
    or (state = 'will_not_try'
      and verdict_id is null
      and enthusiasm_id is null
      and occasion_details is null)
  );

do $$
declare
  function_source text;
  function_oid oid;
  function_count integer := 0;
  old_state_guard constant text :=
    $pattern$if p_state not in ('want_to_try', 'tried', 'will_not_try') then
    raise exception 'Recipe State is invalid.' using errcode = '23514';
  end if;$pattern$;
  new_state_guard constant text :=
    $pattern$if p_state not in ('want_to_try', 'when_needed', 'tried', 'will_not_try') then
    raise exception 'Recipe State is invalid.' using errcode = '23514';
  end if;$pattern$;
  old_conditional_guard constant text :=
    $pattern$if (p_state = 'want_to_try' and (p_verdict_id is not null or p_reason is not null))
    or (p_state = 'tried' and (p_enthusiasm_id is not null or p_reason is not null))
    or (p_state = 'will_not_try' and (p_verdict_id is not null or p_enthusiasm_id is not null or p_occasion_details is not null)) then$pattern$;
  new_conditional_guard constant text :=
    $pattern$if (p_state = 'want_to_try' and (p_verdict_id is not null or p_reason is not null))
    or (p_state = 'tried' and (p_enthusiasm_id is not null or p_reason is not null))
    or (p_state = 'will_not_try' and (p_verdict_id is not null or p_enthusiasm_id is not null or p_occasion_details is not null))
    or (p_state = 'when_needed' and (p_verdict_id is not null or p_enthusiasm_id is not null or p_reason is not null or p_occasion_details is not null)) then$pattern$;
begin
  for function_oid in
    select p.oid
    from pg_catalog.pg_proc as p
    join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'save_recipe'
      and pg_catalog.strpos(pg_catalog.pg_get_functiondef(p.oid), old_state_guard) > 0
  loop
    function_source := pg_catalog.pg_get_functiondef(function_oid);

    if pg_catalog.strpos(function_source, old_state_guard) = 0
      or pg_catalog.strpos(function_source, old_conditional_guard) = 0 then
      raise exception 'Expected recipe save state validation was not found.';
    end if;

    function_source := pg_catalog.replace(function_source, old_state_guard, new_state_guard);
    function_source := pg_catalog.replace(
      function_source,
      old_conditional_guard,
      new_conditional_guard
    );
    execute function_source;
    function_count := function_count + 1;
  end loop;

  if function_count <> 1 then
    raise exception 'Expected one recipe save RPC validator; found %.', function_count;
  end if;
end;
$$;

do $$
declare
  function_source text;
  old_daily_guard constant text :=
    $pattern$if current_state <> 'want_to_try' and current_last_made_at is not null$pattern$;
  new_daily_guard constant text :=
    $pattern$if current_state not in ('want_to_try', 'when_needed') and current_last_made_at is not null$pattern$;
  old_overflow_guard constant text :=
    $pattern$if current_state <> 'want_to_try' and current_made_count = 2147483647 then$pattern$;
  new_overflow_guard constant text :=
    $pattern$if current_state not in ('want_to_try', 'when_needed') and current_made_count = 2147483647 then$pattern$;
  old_reset_state constant text :=
    $pattern$current_state = 'want_to_try'$pattern$;
  new_reset_state constant text :=
    $pattern$current_state in ('want_to_try', 'when_needed')$pattern$;
begin
  select pg_catalog.pg_get_functiondef(
    'private.mark_recipe_made_at(uuid,integer,text,timestamptz)'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_daily_guard) = 0
    or pg_catalog.strpos(function_source, old_overflow_guard) = 0
    or pg_catalog.strpos(function_source, old_reset_state) = 0 then
    raise exception 'Expected Made action state anchors were not found.';
  end if;

  function_source := pg_catalog.replace(function_source, old_daily_guard, new_daily_guard);
  function_source := pg_catalog.replace(function_source, old_overflow_guard, new_overflow_guard);
  function_source := pg_catalog.replace(function_source, old_reset_state, new_reset_state);
  execute function_source;
end;
$$;

do $$
declare
  function_source text;
  old_want_count constant text :=
    $pattern$if recipe_state = 'want_to_try' then made_count := 0; end if;$pattern$;
  new_want_count constant text :=
    $pattern$if recipe_state in ('want_to_try', 'when_needed') then made_count := 0; end if;$pattern$;
  old_empty_date constant text :=
    $pattern$if recipe_state in ('will_not_try', 'want_to_try') or last_made_at is null then$pattern$;
  new_empty_date constant text :=
    $pattern$if recipe_state in ('will_not_try', 'want_to_try', 'when_needed') or last_made_at is null then$pattern$;
begin
  select pg_catalog.pg_get_functiondef(
    'private.recipe_search_filter_matches(uuid,uuid,jsonb)'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_want_count) = 0
    or pg_catalog.strpos(function_source, old_empty_date) = 0 then
    raise exception 'Expected Made search filter anchors were not found.';
  end if;

  function_source := pg_catalog.replace(function_source, old_want_count, new_want_count);
  function_source := pg_catalog.replace(function_source, old_empty_date, new_empty_date);
  execute function_source;
end;
$$;

do $$
declare
  function_source text;
  old_state_filter constant text :=
    $pattern$(field_name = 'state' and item.value not in ('want_to_try', 'tried', 'will_not_try'))$pattern$;
  new_state_filter constant text :=
    $pattern$(field_name = 'state' and item.value not in ('want_to_try', 'when_needed', 'tried', 'will_not_try'))$pattern$;
  old_count_sort constant text :=
    $pattern$when 'made_count' then case
          when recipe.state = 'will_not_try' then null
          when recipe.state = 'want_to_try' then 0::numeric
          else recipe.made_count::numeric
        end$pattern$;
  new_count_sort constant text :=
    $pattern$when 'made_count' then case
          when recipe.state = 'will_not_try' then null
          when recipe.state in ('want_to_try', 'when_needed') then 0::numeric
          else recipe.made_count::numeric
        end$pattern$;
  old_date_sort constant text :=
    $pattern$when 'last_made_at' then case
          when recipe.state in ('will_not_try', 'want_to_try') then null
          else recipe.last_made_at
        end$pattern$;
  new_date_sort constant text :=
    $pattern$when 'last_made_at' then case
          when recipe.state in ('will_not_try', 'want_to_try', 'when_needed') then null
          else recipe.last_made_at
        end$pattern$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.search_recipes(text,integer,integer,jsonb,text,text,uuid)'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_state_filter) = 0
    or pg_catalog.strpos(function_source, old_count_sort) = 0
    or pg_catalog.strpos(function_source, old_date_sort) = 0 then
    raise exception 'Expected recipe search state anchors were not found.';
  end if;

  function_source := pg_catalog.replace(function_source, old_state_filter, new_state_filter);
  function_source := pg_catalog.replace(function_source, old_count_sort, new_count_sort);
  function_source := pg_catalog.replace(function_source, old_date_sort, new_date_sort);
  execute function_source;
end;
$$;

do $$
declare
  function_source text;
  old_state_labels constant text :=
    $pattern$select recipe.state, case recipe.state when 'want_to_try' then 'Want to Try'
      when 'tried' then 'Tried' else 'Will Not Try' end, count(*)$pattern$;
  new_state_labels constant text :=
    $pattern$select recipe.state, case recipe.state when 'want_to_try' then 'Want to Try'
      when 'when_needed' then 'When needed'
      when 'tried' then 'Tried' else 'Will Not Try' end, count(*)$pattern$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.recipe_search_facet_values(text,jsonb,text,uuid)'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_state_labels) = 0 then
    raise exception 'Expected recipe state facet label anchor was not found.';
  end if;

  execute pg_catalog.replace(function_source, old_state_labels, new_state_labels);
end;
$$;

notify pgrst, 'reload schema';
