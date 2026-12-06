alter table public.recipe_ingredients
  alter column ingredient_id drop not null,
  add column linked_recipe_id uuid,
  add column linked_recipe_name text,
  add constraint recipe_ingredients_identity_check
    check (
      (
        ingredient_id is not null
        and linked_recipe_id is null
        and linked_recipe_name is null
      )
      or (
        ingredient_id is null
        and linked_recipe_name is not null
        and length(btrim(linked_recipe_name)) > 0
      )
    ),
  add constraint recipe_ingredients_not_self_link_check
    check (linked_recipe_id is null or linked_recipe_id <> recipe_id),
  add constraint recipe_ingredients_linked_recipe_no_preparation_check
    check (linked_recipe_name is null or btrim(preparation) = ''),
  add constraint recipe_ingredients_linked_recipe_owner_fkey
    foreign key (account_id, linked_recipe_id)
    references public.recipes (account_id, id)
    on delete set null (linked_recipe_id);

create unique index recipe_ingredients_account_set_link_detail_key
  on public.recipe_ingredients (
    account_id,
    ingredient_set_id,
    (
      case
        when linked_recipe_id is not null then 'id:' || linked_recipe_id::text
        else 'name:' || lower(normalize(btrim(linked_recipe_name), NFKC))
      end
    ),
    lower(normalize(btrim(detail), NFKC))
  )
  where linked_recipe_name is not null;

do $$
declare
  function_source text;
  old_declaration constant text := $pattern$  row_ingredient_id uuid;
  row_ingredient_name text;
  resolved_ingredient_id uuid;$pattern$;
  new_declaration constant text := $pattern$  row_ingredient_id uuid;
  row_ingredient_name text;
  row_linked_recipe_id uuid;
  row_linked_recipe_name text;
  resolved_ingredient_id uuid;$pattern$;
  old_before_snapshot constant text :=
    $pattern$          'ingredient_id', recipe_ingredient.ingredient_id,
          'name', ingredient.name,$pattern$;
  new_before_snapshot constant text :=
    $pattern$          'ingredient_id', recipe_ingredient.ingredient_id,
          'linked_recipe_id', recipe_ingredient.linked_recipe_id,
          'linked_recipe_name', recipe_ingredient.linked_recipe_name,
          'name', coalesce(ingredient.name, recipe_ingredient.linked_recipe_name),$pattern$;
  old_join constant text :=
    $pattern$    join public.ingredients as ingredient
      on ingredient.account_id = recipe_ingredient.account_id
      and ingredient.id = recipe_ingredient.ingredient_id$pattern$;
  new_join constant text :=
    $pattern$    left join public.ingredients as ingredient
      on ingredient.account_id = recipe_ingredient.account_id
      and ingredient.id = recipe_ingredient.ingredient_id$pattern$;
  old_parse constant text :=
    $pattern$    row_ingredient_id := nullif(row_data->>'ingredient_id', '')::uuid;
    row_ingredient_name := nullif(trim(row_data->>'ingredient_name'), '');
    if (row_ingredient_id is null) = (row_ingredient_name is null) then
      raise exception 'Choose exactly one ingredient for each row.' using errcode = '23514';
    end if;$pattern$;
  new_parse constant text :=
    $pattern$    row_ingredient_id := nullif(row_data->>'ingredient_id', '')::uuid;
    row_ingredient_name := nullif(trim(row_data->>'ingredient_name'), '');
    row_linked_recipe_id := nullif(row_data->>'linked_recipe_id', '')::uuid;
    row_linked_recipe_name := nullif(trim(row_data->>'linked_recipe_name'), '');
    resolved_ingredient_id := null;

    if row_linked_recipe_name is not null then
      if row_ingredient_id is not null or row_ingredient_name is not null then
        raise exception 'A recipe link cannot also be a canonical ingredient.'
          using errcode = '23514';
      end if;
      if row_linked_recipe_id is not null then
        if row_linked_recipe_id = saved_id then
          raise exception 'A recipe cannot link to itself as an ingredient.'
            using errcode = '23514';
        end if;
        if not exists (
          select 1
          from public.recipes as linked_recipe
          where linked_recipe.account_id = owner_id
            and linked_recipe.id = row_linked_recipe_id
        ) then
          raise exception 'Linked recipe not found.' using errcode = 'P0002';
        end if;
      end if;
    elsif row_linked_recipe_id is not null
      or (row_ingredient_id is null) = (row_ingredient_name is null) then
      raise exception 'Choose exactly one ingredient or recipe link for each row.'
        using errcode = '23514';
    end if;$pattern$;
  old_insert constant text :=
    $pattern$      account_id, recipe_id, ingredient_id, position, is_main, detail,
      alternate_note, preparation
    )
    values (
      owner_id, saved_id, resolved_ingredient_id, row_position,
      row_is_main, row_detail, row_alternate_note, row_preparation
    )$pattern$;
  old_resolution constant text :=
    $pattern$    if row_ingredient_id is not null then
      select ingredient.id
      into resolved_ingredient_id
      from public.ingredients as ingredient
      where ingredient.id = row_ingredient_id
        and ingredient.account_id = owner_id;

      if resolved_ingredient_id is null then
        raise exception 'Ingredient not found.' using errcode = 'P0002';
      end if;
    else
      insert into public.ingredients (account_id, name)
      values (owner_id, row_ingredient_name)
      on conflict (account_id, (lower(trim(name)))) do nothing
      returning ingredients.id into resolved_ingredient_id;

      if resolved_ingredient_id is null then
        select ingredient.id
        into resolved_ingredient_id
        from public.ingredients as ingredient
        where ingredient.account_id = owner_id
          and lower(trim(ingredient.name)) = lower(row_ingredient_name);
      end if;
    end if;$pattern$;
  new_resolution constant text :=
    $pattern$    if row_linked_recipe_name is not null then
      resolved_ingredient_id := null;
    elsif row_ingredient_id is not null then
      select ingredient.id
      into resolved_ingredient_id
      from public.ingredients as ingredient
      where ingredient.id = row_ingredient_id
        and ingredient.account_id = owner_id;

      if resolved_ingredient_id is null then
        raise exception 'Ingredient not found.' using errcode = 'P0002';
      end if;
    else
      insert into public.ingredients (account_id, name)
      values (owner_id, row_ingredient_name)
      on conflict (account_id, (lower(trim(name)))) do nothing
      returning ingredients.id into resolved_ingredient_id;

      if resolved_ingredient_id is null then
        select ingredient.id
        into resolved_ingredient_id
        from public.ingredients as ingredient
        where ingredient.account_id = owner_id
          and lower(trim(ingredient.name)) = lower(row_ingredient_name);
      end if;
    end if;$pattern$;
  new_insert constant text :=
    $pattern$      account_id, recipe_id, ingredient_id, linked_recipe_id,
      linked_recipe_name, position, is_main, detail, alternate_note, preparation
    )
    values (
      owner_id, saved_id, resolved_ingredient_id, row_linked_recipe_id,
      row_linked_recipe_name, row_position, row_is_main, row_detail,
      row_alternate_note, row_preparation
    )$pattern$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.save_recipe(uuid,integer,text,uuid,text,uuid,uuid,text,text,integer,integer,integer,integer,integer,integer,integer,integer,integer,integer,integer,text,jsonb,uuid[],uuid[],uuid[])'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_declaration) = 0
    or pg_catalog.strpos(function_source, old_before_snapshot) = 0
    or pg_catalog.strpos(function_source, old_join) = 0
    or pg_catalog.strpos(function_source, old_parse) = 0
    or pg_catalog.strpos(function_source, old_insert) = 0
    or pg_catalog.strpos(function_source, old_resolution) = 0 then
    raise exception 'Expected recipe ingredient save fragments were not found';
  end if;

  function_source := pg_catalog.replace(function_source, old_declaration, new_declaration);
  function_source := pg_catalog.replace(function_source, old_before_snapshot, new_before_snapshot);
  function_source := pg_catalog.replace(function_source, old_join, new_join);
  function_source := pg_catalog.replace(function_source, old_parse, new_parse);
  function_source := pg_catalog.replace(function_source, old_insert, new_insert);
  function_source := pg_catalog.replace(function_source, old_resolution, new_resolution);
  execute function_source;
end;
$$;

do $$
declare
  function_source text;
  old_duplicate_validation constant text :=
    $pattern$  if (
    select count(*) <> count(distinct (
      (item.value->>'ingredient_set_id')::uuid,
      lower(normalize(btrim(coalesce(
        canonical.name,
        nullif(item.value->>'ingredient_name', '')
      )), NFKC)),
      lower(normalize(btrim(coalesce(item.value->>'detail', '')), NFKC))
    ))
    from jsonb_array_elements(p_ingredient_rows) as item(value)
    left join public.ingredients as canonical
      on canonical.account_id = owner_id
      and canonical.id = nullif(item.value->>'ingredient_id', '')::uuid
  ) then
    raise exception 'An ingredient with the same name and detail can appear only once in each section.'
      using errcode = '23505';
  end if;$pattern$;
  new_duplicate_validation constant text :=
    $pattern$  if (
    select count(*) <> count(distinct (
      (item.value->>'ingredient_set_id')::uuid,
      coalesce(
        case
          when nullif(item.value->>'linked_recipe_id', '') is not null
            then 'id:' || nullif(item.value->>'linked_recipe_id', '')
          when nullif(item.value->>'linked_recipe_name', '') is not null
            then 'snapshot:' || lower(normalize(
              btrim(item.value->>'linked_recipe_name'), NFKC
            ))
          else 'ingredient:' || lower(normalize(btrim(coalesce(
            canonical.name,
            nullif(item.value->>'ingredient_name', '')
          )), NFKC))
        end,
        ''
      ),
      lower(normalize(btrim(coalesce(item.value->>'detail', '')), NFKC))
    ))
    from jsonb_array_elements(p_ingredient_rows) as item(value)
    left join public.ingredients as canonical
      on canonical.account_id = owner_id
      and canonical.id = nullif(item.value->>'ingredient_id', '')::uuid
  ) then
    raise exception 'An ingredient with the same identity and detail can appear only once in each section.'
      using errcode = '23505';
  end if;$pattern$;
begin
  select pg_catalog.pg_get_functiondef(proc.oid)
  into function_source
  from pg_catalog.pg_proc as proc
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = proc.pronamespace
  where namespace.nspname = 'public'
    and proc.proname = 'save_recipe_with_ingredient_sets';

  if function_source is null
    or pg_catalog.strpos(function_source, old_duplicate_validation) = 0 then
    raise exception 'Expected recipe save ingredient uniqueness validation was not found';
  end if;

  execute pg_catalog.replace(function_source, old_duplicate_validation, new_duplicate_validation);
end;
$$;

do $$
declare
  function_source text;
  old_fields constant text :=
    $pattern$    'ingredient_id', recipe_ingredient.ingredient_id,
    'name', ingredient.name,$pattern$;
  new_fields constant text :=
    $pattern$    'ingredient_id', recipe_ingredient.ingredient_id,
    'linked_recipe_id', recipe_ingredient.linked_recipe_id,
    'linked_recipe_name', recipe_ingredient.linked_recipe_name,
    'name', coalesce(ingredient.name, recipe_ingredient.linked_recipe_name),$pattern$;
  old_join constant text :=
    $pattern$  join public.ingredients as ingredient
    on ingredient.account_id = recipe_ingredient.account_id
    and ingredient.id = recipe_ingredient.ingredient_id$pattern$;
  new_join constant text :=
    $pattern$  left join public.ingredients as ingredient
    on ingredient.account_id = recipe_ingredient.account_id
    and ingredient.id = recipe_ingredient.ingredient_id$pattern$;
begin
  select pg_catalog.pg_get_functiondef('public.recipe_history_after_save()'::regprocedure)
  into function_source;

  if pg_catalog.strpos(function_source, old_fields) = 0
    or pg_catalog.strpos(function_source, old_join) = 0 then
    raise exception 'Expected recipe history ingredient snapshot fragments were not found';
  end if;

  function_source := pg_catalog.replace(function_source, old_fields, new_fields);
  function_source := pg_catalog.replace(function_source, old_join, new_join);
  execute function_source;
end;
$$;

do $$
declare
  function_source text;
  old_fields constant text :=
    $pattern$        'ingredient_id', recipe_ingredient.ingredient_id,
        'name', ingredient.name,$pattern$;
  new_fields constant text :=
    $pattern$        'ingredient_id', recipe_ingredient.ingredient_id,
        'linked_recipe_id', recipe_ingredient.linked_recipe_id,
        'linked_recipe_name', recipe_ingredient.linked_recipe_name,
        'name', coalesce(ingredient.name, recipe_ingredient.linked_recipe_name),$pattern$;
  old_join constant text :=
    $pattern$  join public.ingredients as ingredient
    on ingredient.account_id = recipe_ingredient.account_id
    and ingredient.id = recipe_ingredient.ingredient_id$pattern$;
  new_join constant text :=
    $pattern$  left join public.ingredients as ingredient
    on ingredient.account_id = recipe_ingredient.account_id
    and ingredient.id = recipe_ingredient.ingredient_id$pattern$;
begin
  select pg_catalog.pg_get_functiondef(
    'private.recipe_ingredient_history_snapshot(uuid,uuid)'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_fields) = 0
    or pg_catalog.strpos(function_source, old_join) = 0 then
    raise exception 'Expected private ingredient history snapshot fragments were not found';
  end if;

  function_source := pg_catalog.replace(function_source, old_fields, new_fields);
  function_source := pg_catalog.replace(function_source, old_join, new_join);
  execute function_source;
end;
$$;

do $$
declare
  function_source text;
  old_ingredient_query constant text :=
    $pattern$          select string_agg(concat_ws(' ', ingredient.name, recipe_ingredient.detail), ' ')
          from public.recipe_ingredients as recipe_ingredient
          join public.ingredients as ingredient
            on ingredient.account_id = recipe_ingredient.account_id
            and ingredient.id = recipe_ingredient.ingredient_id
          where recipe_ingredient.account_id = recipe.account_id
            and recipe_ingredient.recipe_id = recipe.id$pattern$;
  new_ingredient_query constant text :=
    $pattern$          select string_agg(
            concat_ws(' ', coalesce(ingredient.name, recipe_ingredient.linked_recipe_name), recipe_ingredient.detail),
            ' '
          )
          from public.recipe_ingredients as recipe_ingredient
          left join public.ingredients as ingredient
            on ingredient.account_id = recipe_ingredient.account_id
            and ingredient.id = recipe_ingredient.ingredient_id
          where recipe_ingredient.account_id = recipe.account_id
            and recipe_ingredient.recipe_id = recipe.id$pattern$;
begin
  select pg_catalog.pg_get_functiondef(
    'private.refresh_recipe_search_document(uuid,uuid)'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_ingredient_query) = 0 then
    raise exception 'Expected recipe ingredient search query was not found';
  end if;

  execute pg_catalog.replace(function_source, old_ingredient_query, new_ingredient_query);
end;
$$;

do $$
declare
  function_source text;
  old_main_ingredient_query constant text :=
    $pattern$    select pg_catalog.string_agg(ingredient.name, ' ')
    into main_ingredient_names
    from public.recipe_ingredients as assignment
    join public.ingredients as ingredient
      on ingredient.account_id = assignment.account_id
      and ingredient.id = assignment.ingredient_id
    where assignment.account_id = target_account_id
      and assignment.recipe_id = target_recipe_id
      and assignment.is_main;$pattern$;
  new_main_ingredient_query constant text :=
    $pattern$    select pg_catalog.string_agg(
      coalesce(ingredient.name, assignment.linked_recipe_name), ' '
    )
    into main_ingredient_names
    from public.recipe_ingredients as assignment
    left join public.ingredients as ingredient
      on ingredient.account_id = assignment.account_id
      and ingredient.id = assignment.ingredient_id
    where assignment.account_id = target_account_id
      and assignment.recipe_id = target_recipe_id
      and assignment.is_main
      and (assignment.ingredient_id is not null or assignment.linked_recipe_name is not null);$pattern$;
begin
  select pg_catalog.pg_get_functiondef(
    'private.recipe_search_filter_matches_before_nutrition(uuid,uuid,jsonb)'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_main_ingredient_query) = 0 then
    raise exception 'Expected main ingredient text filter query was not found';
  end if;

  execute pg_catalog.replace(
    function_source,
    old_main_ingredient_query,
    new_main_ingredient_query
  );
end;
$$;

create function public.get_recipe_link_target_states(p_recipe_ids uuid[])
returns table (recipe_id uuid, is_active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select recipe.id, recipe.trashed_at is null
  from public.recipes as recipe
  where recipe.account_id = (select auth.uid())
    and recipe.id = any(coalesce(p_recipe_ids, array[]::uuid[]))
$$;

revoke all on function public.get_recipe_link_target_states(uuid[])
  from public, anon, authenticated;
grant execute on function public.get_recipe_link_target_states(uuid[])
  to authenticated;

create function public.get_recipe_used_in(p_recipe_id uuid)
returns table (recipe_id uuid, recipe_name text, is_active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select source.id, source.name, source.trashed_at is null
  from public.recipes as target
  join public.recipes as source
    on source.account_id = target.account_id
  where target.account_id = (select auth.uid())
    and target.id = p_recipe_id
    and exists (
      select 1
      from public.recipe_ingredients as ingredient
      where ingredient.account_id = target.account_id
        and ingredient.recipe_id = source.id
        and ingredient.linked_recipe_id = target.id
    )
  order by lower(normalize(source.name, NFKC)), source.id
$$;

revoke all on function public.get_recipe_used_in(uuid)
  from public, anon, authenticated;
grant execute on function public.get_recipe_used_in(uuid)
  to authenticated;

do $$
declare
  recipe_row record;
begin
  for recipe_row in
    select recipe.account_id, recipe.id
    from public.recipes as recipe
  loop
    perform private.refresh_recipe_search_document(recipe_row.account_id, recipe_row.id);
  end loop;
end;
$$;
