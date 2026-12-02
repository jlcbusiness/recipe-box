alter table public.recipes
  alter column makes_quantity type numeric using makes_quantity::numeric;

do $$
declare
  old_function record;
  function_definition text;
  target_fragment constant text := 'p_makes_quantity integer';
  new_function_oids oid[];
  new_function_oid oid;
  matching_function_count integer;
begin
  for old_function in
    select
      function_row.oid,
      function_row.pronamespace,
      function_row.proname,
      function_row.pronargs,
      function_row.proargnames,
      function_row.proargtypes,
      pg_catalog.array_position(function_row.proargnames, 'p_makes_quantity') as argument_position
    from pg_catalog.pg_proc as function_row
    join pg_catalog.pg_namespace as function_schema
      on function_schema.oid = function_row.pronamespace
    where function_schema.nspname = 'public'
      and function_row.proname = any(array[
        'save_recipe_with_author',
        'save_recipe_with_time_entries',
        'save_recipe_with_nutrition',
        'save_recipe_with_makes'
      ])
      and function_row.proargnames is not null
      and pg_catalog.array_position(function_row.proargnames, 'p_makes_quantity') is not null
      and exists (
        select 1
        from unnest(function_row.proargtypes) with ordinality as argument(type_oid, position)
        where argument.position =
          pg_catalog.array_position(function_row.proargnames, 'p_makes_quantity')
          and argument.type_oid = 'integer'::regtype
      )
    order by
      case function_row.proname
        when 'save_recipe_with_author' then 1
        when 'save_recipe_with_time_entries' then 2
        when 'save_recipe_with_nutrition' then 3
        else 4
      end,
      function_row.pronargs desc
  loop
    function_definition := pg_catalog.pg_get_functiondef(old_function.oid);
    if pg_catalog.length(function_definition)
      - pg_catalog.length(pg_catalog.replace(function_definition, target_fragment, ''))
      <> pg_catalog.length(target_fragment) then
      raise exception 'Expected one integer Makes parameter in %.',
        old_function.oid::regprocedure;
    end if;

    function_definition := pg_catalog.replace(
      function_definition,
      target_fragment,
      'p_makes_quantity numeric'
    );
    execute function_definition;

    select pg_catalog.array_agg(candidate.oid), pg_catalog.count(*)
    into new_function_oids, matching_function_count
    from pg_catalog.pg_proc as candidate
    where candidate.pronamespace = old_function.pronamespace
      and candidate.proname = old_function.proname
      and candidate.pronargs = old_function.pronargs
      and candidate.proargnames = old_function.proargnames
      and exists (
        select 1
        from unnest(candidate.proargtypes) with ordinality as argument(type_oid, position)
        where argument.position = old_function.argument_position
          and argument.type_oid = 'numeric'::regtype
      )
      and not exists (
        select 1
        from unnest(candidate.proargtypes) with ordinality as new_argument(type_oid, position)
        join unnest(old_function.proargtypes) with ordinality as old_argument(type_oid, position)
          using (position)
        where new_argument.position <> old_function.argument_position
          and new_argument.type_oid <> old_argument.type_oid
      );

    if matching_function_count <> 1 then
      raise exception 'Expected one numeric Makes overload for %; found %.',
        old_function.oid::regprocedure,
        matching_function_count;
    end if;

    new_function_oid := new_function_oids[1];
    execute pg_catalog.format(
      'revoke all on function %s from public, anon, authenticated',
      new_function_oid::regprocedure
    );
    execute pg_catalog.format(
      'grant execute on function %s to authenticated',
      new_function_oid::regprocedure
    );
    execute pg_catalog.format('drop function %s', old_function.oid::regprocedure);
  end loop;
end;
$$;

do $$
declare
  function_definition text := pg_catalog.pg_get_functiondef(
    'private.apply_recipe_makes_before_save()'::regprocedure
  );
  old_cast text := $old$nullif(current_setting('app.recipe_makes_quantity', true), '')::integer$old$;
  new_cast text := $new$nullif(current_setting('app.recipe_makes_quantity', true), '')::numeric$new$;
begin
  if pg_catalog.length(function_definition)
    - pg_catalog.length(pg_catalog.replace(function_definition, old_cast, ''))
    <> pg_catalog.length(old_cast) then
    raise exception 'Expected one integer Makes cast in private.apply_recipe_makes_before_save().';
  end if;

  execute pg_catalog.replace(function_definition, old_cast, new_cast);
end;
$$;

do $$
declare
  function_definition text := pg_catalog.pg_get_functiondef(
    'public.save_public_recipe_copy(uuid, uuid, text, jsonb, jsonb)'::regprocedure
  );
  old_cast text := $old$nullif(recipe_payload->>'p_makes_quantity', '')::integer$old$;
  new_cast text := $new$nullif(recipe_payload->>'p_makes_quantity', '')::numeric$new$;
begin
  if pg_catalog.length(function_definition)
    - pg_catalog.length(pg_catalog.replace(function_definition, old_cast, ''))
    <> pg_catalog.length(old_cast) then
    raise exception 'Expected one integer Makes cast in public.save_public_recipe_copy().';
  end if;

  execute pg_catalog.replace(function_definition, old_cast, new_cast);
end;
$$;
