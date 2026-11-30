alter table public.recipe_picklist_values
  drop constraint recipe_picklist_values_category_check,
  add constraint recipe_picklist_values_category_check
    check (category in (
      'food_type', 'meal_type', 'cuisine', 'equipment', 'verdict', 'enthusiasm',
      'informal_unit', 'unmeasured_phrase', 'time_type', 'preparation'
    ));

alter table public.recipe_picklist_revisions
  drop constraint recipe_picklist_revisions_category_check,
  add constraint recipe_picklist_revisions_category_check
    check (category in (
      'food_type', 'meal_type', 'cuisine', 'equipment', 'verdict', 'enthusiasm',
      'informal_unit', 'unmeasured_phrase', 'time_type', 'preparation'
    ));

alter table public.recipe_picklist_history
  drop constraint recipe_picklist_history_category_check,
  add constraint recipe_picklist_history_category_check
    check (category in (
      'food_type', 'meal_type', 'cuisine', 'equipment', 'verdict', 'enthusiasm',
      'informal_unit', 'unmeasured_phrase', 'time_type', 'preparation'
    ));

create function public.seed_recipe_preparation_picklists_for_account(target_account_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_sort_order integer;
begin
  insert into public.recipe_picklist_values (
    account_id, category, value, display_value, sort_order, is_protected
  )
  select
    target_account_id,
    'preparation',
    defaults.value,
    defaults.value,
    defaults.sort_order,
    false
  from (values
    ('chopped', 0),
    ('crushed', 1),
    ('cubed', 2),
    ('diced', 3),
    ('melted', 4),
    ('minced', 5),
    ('room temperature', 6),
    ('sifted', 7),
    ('sliced', 8)
  ) as defaults(value, sort_order)
  on conflict do nothing;

  insert into public.recipe_picklist_revisions (account_id, category)
  values (target_account_id, 'preparation')
  on conflict (account_id, category) do nothing;

  select coalesce(max(value.sort_order) + 1, 0)
  into next_sort_order
  from public.recipe_picklist_values as value
  where value.account_id = target_account_id
    and value.category = 'preparation';

  with existing_labels as (
    select pg_catalog.btrim(
      pg_catalog.regexp_replace(ingredient.preparation, '[[:space:]]+', ' ', 'g')
    ) as label
    from public.recipe_ingredients as ingredient
    where ingredient.account_id = target_account_id
      and pg_catalog.btrim(ingredient.preparation) <> ''
  ),
  unique_labels as (
    select pg_catalog.lower(label) as normalized_label, min(label) as label
    from existing_labels
    where label <> ''
    group by pg_catalog.lower(label)
  ),
  missing_labels as (
    select unique_label.normalized_label, unique_label.label
    from unique_labels as unique_label
    where not exists (
      select 1
      from public.recipe_picklist_values as value
      where value.account_id = target_account_id
        and value.category = 'preparation'
        and pg_catalog.lower(
          pg_catalog.regexp_replace(
            pg_catalog.btrim(value.display_value),
            '[[:space:]]+',
            ' ',
            'g'
          )
        ) = unique_label.normalized_label
    )
  ),
  ordered_labels as (
    select
      missing_label.label,
      row_number() over (
        order by missing_label.normalized_label, missing_label.label
      ) - 1 as offset
    from missing_labels as missing_label
  )
  insert into public.recipe_picklist_values (
    account_id, category, value, display_value, sort_order, is_protected
  )
  select
    target_account_id,
    'preparation',
    ordered_label.label,
    ordered_label.label,
    next_sort_order + ordered_label.offset,
    false
  from ordered_labels as ordered_label
  on conflict do nothing;
end;
$$;

revoke all on function public.seed_recipe_preparation_picklists_for_account(uuid)
  from public, anon, authenticated;

create function public.seed_recipe_preparation_picklists_after_account_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.seed_recipe_preparation_picklists_for_account(new.id);
  return new;
end;
$$;

revoke all on function public.seed_recipe_preparation_picklists_after_account_insert()
  from public, anon, authenticated;

create trigger seed_recipe_preparation_picklists_after_account_insert
  after insert on public.accounts
  for each row execute function public.seed_recipe_preparation_picklists_after_account_insert();

do $$
declare
  account_row record;
begin
  for account_row in
    select account.id from public.accounts as account
  loop
    perform public.seed_recipe_preparation_picklists_for_account(account_row.id);
  end loop;
end
$$;

create function private.rewrite_recipe_preparation_references(
  p_account_id uuid,
  p_source_labels text[],
  p_target_label text,
  p_clear boolean
)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  source_labels text[];
  target_label text;
  affected_recipe_ids uuid[];
  affected_recipe_id uuid;
  before_ingredients jsonb;
begin
  select coalesce(
    array_agg(distinct pg_catalog.lower(
      pg_catalog.regexp_replace(pg_catalog.btrim(source.label), '[[:space:]]+', ' ', 'g')
    )),
    array[]::text[]
  )
  into source_labels
  from pg_catalog.unnest(coalesce(p_source_labels, array[]::text[])) as source(label)
  where pg_catalog.btrim(source.label) <> '';

  select pg_catalog.btrim(
    pg_catalog.regexp_replace(coalesce(p_target_label, ''), '[[:space:]]+', ' ', 'g')
  )
  into target_label;

  select coalesce(
    array_agg(distinct ingredient.recipe_id order by ingredient.recipe_id),
    array[]::uuid[]
  )
  into affected_recipe_ids
  from public.recipe_ingredients as ingredient
  where ingredient.account_id = p_account_id
    and pg_catalog.lower(
      pg_catalog.regexp_replace(
        pg_catalog.btrim(ingredient.preparation),
        '[[:space:]]+',
        ' ',
        'g'
      )
    ) = any(source_labels);

  perform recipe.id
  from public.recipes as recipe
  where recipe.account_id = p_account_id
    and recipe.id = any(affected_recipe_ids)
  order by recipe.id
  for update;

  if p_target_label is null and not p_clear then
    return affected_recipe_ids;
  end if;
  if not p_clear and target_label = '' then
    raise exception 'A replacement Preparation value is required.'
      using errcode = '23514';
  end if;

  foreach affected_recipe_id in array affected_recipe_ids loop
    select private.recipe_ingredient_history_snapshot(p_account_id, affected_recipe_id)
    into before_ingredients;
    perform pg_catalog.set_config(
      'app.recipe_ingredients_before',
      before_ingredients::text,
      true
    );

    update public.recipe_ingredients as ingredient
    set preparation = case when p_clear then '' else target_label end
    where ingredient.account_id = p_account_id
      and ingredient.recipe_id = affected_recipe_id
      and pg_catalog.lower(
        pg_catalog.regexp_replace(
          pg_catalog.btrim(ingredient.preparation),
          '[[:space:]]+',
          ' ',
          'g'
        )
      ) = any(source_labels);

    update public.recipes
    set version = version + 1
    where account_id = p_account_id
      and id = affected_recipe_id;
  end loop;

  return affected_recipe_ids;
end;
$$;

revoke all on function private.rewrite_recipe_preparation_references(
  uuid, text[], text, boolean
) from public, anon, authenticated;

do $$
declare
  function_definition text := pg_catalog.pg_get_functiondef(
    'public.manage_recipe_picklist(text, text, integer, uuid, text, uuid[], uuid[], uuid, uuid, boolean)'::regprocedure
  );
  old_category_check constant text := $old$
  if p_category not in (
    'food_type', 'meal_type', 'cuisine', 'equipment', 'verdict', 'enthusiasm',
    'informal_unit', 'unmeasured_phrase', 'time_type'
  ) then
$old$;
  new_category_check constant text := $new$
  if p_category not in (
    'food_type', 'meal_type', 'cuisine', 'equipment', 'verdict', 'enthusiasm',
    'informal_unit', 'unmeasured_phrase', 'time_type', 'preparation'
  ) then
$new$;
  old_variables constant text := $old$  source_ids uuid[];
  target_id uuid;
$old$;
  new_variables constant text := $new$  source_ids uuid[];
  source_labels text[];
  target_label text;
  target_id uuid;
$new$;
  old_rename constant text := $old$    update public.recipe_picklist_values
    set value = stored_value, display_value = normalized_value
    where account_id = owner_id and category = p_category and id = p_value_id;
    new_value_id := p_value_id;
$old$;
  new_rename constant text := $new$    if p_category = 'preparation' then
      select array[value.display_value]
      into source_labels
      from public.recipe_picklist_values as value
      where value.account_id = owner_id
        and value.category = p_category
        and value.id = p_value_id;
    end if;
    update public.recipe_picklist_values
    set value = stored_value, display_value = normalized_value
    where account_id = owner_id and category = p_category and id = p_value_id;
    if p_category = 'preparation' then
      reference_ids := private.rewrite_recipe_preparation_references(
        owner_id, source_labels, normalized_value, false
      );
    end if;
    new_value_id := p_value_id;
$new$;
  old_rewrite_call constant text := $old$    reference_ids := private.rewrite_recipe_picklist_references(
      owner_id, p_category, source_ids, target_id, p_clear_optional
    );
$old$;
  new_rewrite_call constant text := $new$    if p_category = 'preparation' then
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
        owner_id, source_labels, target_label, p_clear_optional
      );
    else
      reference_ids := private.rewrite_recipe_picklist_references(
        owner_id, p_category, source_ids, target_id, p_clear_optional
      );
    end if;
$new$;
begin
  if pg_catalog.strpos(function_definition, old_category_check) = 0
    or pg_catalog.strpos(function_definition, old_variables) = 0
    or pg_catalog.strpos(function_definition, old_rename) = 0
    or (
      pg_catalog.length(function_definition)
      - pg_catalog.length(pg_catalog.replace(function_definition, old_rewrite_call, ''))
    ) / pg_catalog.length(old_rewrite_call) <> 1 then
    raise exception 'Could not extend recipe picklist management for Preparation.';
  end if;

  function_definition := pg_catalog.replace(
    function_definition, old_category_check, new_category_check
  );
  function_definition := pg_catalog.replace(function_definition, old_variables, new_variables);
  function_definition := pg_catalog.replace(function_definition, old_rename, new_rename);
  function_definition := pg_catalog.replace(
    function_definition, old_rewrite_call, new_rewrite_call
  );
  execute function_definition;
end
$$;

do $$
declare
  function_definition text := pg_catalog.pg_get_functiondef(
    'public.reset_account_content(uuid, text)'::regprocedure
  );
  old_seed_call constant text := $old$  perform public.seed_recipe_picklists_for_account(owner_id);
$old$;
  new_seed_call constant text := $new$  perform public.seed_recipe_picklists_for_account(owner_id);
  perform public.seed_recipe_preparation_picklists_for_account(owner_id);
$new$;
begin
  if pg_catalog.strpos(function_definition, old_seed_call) = 0 then
    raise exception 'Could not add Preparation seeding to account content reset.';
  end if;
  execute pg_catalog.replace(function_definition, old_seed_call, new_seed_call);
end
$$;
