with source_values as (
  select
    value.account_id,
    value.id as picklist_value_id,
    value.sort_order,
    case value.category
      when 'food_type' then 'food_type'
      when 'meal_type' then 'meal_type'
      else 'cuisine'
    end as tag_type,
    pg_catalog.lower(
      pg_catalog.regexp_replace(
        pg_catalog.btrim(value.value),
        '[[:space:]]+',
        ' ',
        'g'
      )
    ) as normalized_name
  from public.recipe_picklist_values as value
  where value.category in ('food_type', 'meal_type', 'cuisine')
),
winners as (
  select distinct on (source.account_id, source.normalized_name)
    source.account_id,
    source.picklist_value_id,
    source.sort_order,
    source.tag_type,
    source.normalized_name
  from source_values as source
  order by
    source.account_id,
    source.normalized_name,
    case source.tag_type
      when 'food_type' then 1
      when 'meal_type' then 2
      else 3
    end,
    source.sort_order,
    source.picklist_value_id
),
ordered_values as (
  select
    winner.*,
    pg_catalog.row_number() over (
      partition by winner.account_id, winner.tag_type
      order by winner.sort_order, winner.picklist_value_id
    ) - 1 as set_sort_order
  from winners as winner
)
update public.tags as tag
set
  sort_order = ordered.set_sort_order,
  color_key = preference.color_key
from ordered_values as ordered
join public.tag_set_preferences as preference
  on preference.account_id = ordered.account_id
  and preference.tag_type = ordered.tag_type
where tag.account_id = ordered.account_id
  and tag.tag_type = ordered.tag_type
  and pg_catalog.lower(tag.name) = ordered.normalized_name;

alter table public.tag_catalog_history
  drop constraint tag_catalog_history_event_type_check,
  add constraint tag_catalog_history_event_type_check
  check (
    event_type in (
      'tag.added',
      'tag.renamed',
      'tag.merged',
      'tag.deleted',
      'tag.recolored',
      'tag_set.value_added',
      'tag_set.value_classified',
      'tag_set.value_removed',
      'tag_set.reordered',
      'tag_set.recolored'
    )
  );

create function public.manage_tag_set_value(
  p_action text,
  p_expected_revision integer,
  p_tag_type text,
  p_tag_id uuid default null,
  p_name text default null,
  p_ordered_ids uuid[] default null,
  p_expected_recipe_count integer default null,
  p_expected_publication_count integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  current_revision integer;
  next_revision integer;
  set_color_key text;
  existing_tag_type text;
  tag_name text;
  normalized_name text;
  next_sort_order integer;
  set_tag_count integer;
  recipe_count integer;
  publication_count integer;
  affected_recipe_ids uuid[] := array[]::uuid[];
  affected_publication_ids uuid[] := array[]::uuid[];
  before_catalog jsonb;
  after_catalog jsonb;
  event_name text;
  result_tag_id uuid;
begin
  if owner_id is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('add', 'add_existing', 'remove', 'reorder') then
    raise exception 'Tag set action is invalid.' using errcode = '22023';
  end if;
  if p_tag_type is null or p_tag_type not in ('food_type', 'meal_type', 'cuisine') then
    raise exception 'Choose a valid tag set.' using errcode = '23514';
  end if;
  if p_expected_revision is null or p_expected_revision < 1 then
    raise exception 'Tag catalog revision is invalid.' using errcode = '22023';
  end if;
  if p_action = 'add' then
    tag_name := pg_catalog.regexp_replace(
      pg_catalog.btrim(coalesce(p_name, '')),
      '[[:space:]]+',
      ' ',
      'g'
    );
    if tag_name = '' or pg_catalog.char_length(tag_name) > 160 then
      raise exception 'Tag names must contain 1 to 160 characters.' using errcode = '23514';
    end if;
  elsif p_action in ('add_existing', 'remove') and p_tag_id is null then
    raise exception 'Choose a tag.' using errcode = '23514';
  elsif p_action = 'reorder' and p_ordered_ids is null then
    raise exception 'Choose the complete order for this tag set.' using errcode = '23514';
  end if;

  select revision.revision into current_revision
  from public.tag_catalog_revisions as revision
  where revision.account_id = owner_id
  for update;
  if not found then
    raise exception 'Tag catalog was not found.' using errcode = 'P0002';
  end if;
  if current_revision is distinct from p_expected_revision then
    raise exception 'Tag catalog revision is stale.' using errcode = 'PT409';
  end if;

  select preference.color_key into set_color_key
  from public.tag_set_preferences as preference
  where preference.account_id = owner_id
    and preference.tag_type = p_tag_type
  for update;
  if not found then
    raise exception 'Tag set preferences were not found.' using errcode = 'P0002';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', tag.id,
        'name', tag.name,
        'color_key', tag.color_key,
        'tag_type', tag.tag_type,
        'sort_order', tag.sort_order
      )
      order by tag.tag_type, tag.sort_order, pg_catalog.lower(tag.name), tag.id
    ),
    '[]'::jsonb
  ) into before_catalog
  from public.tags as tag
  where tag.account_id = owner_id;

  if p_action = 'add' then
    normalized_name := pg_catalog.lower(tag_name);
    select tag.tag_type into existing_tag_type
    from public.tags as tag
    where tag.account_id = owner_id
      and pg_catalog.lower(
        pg_catalog.regexp_replace(
          pg_catalog.btrim(tag.name),
          '[[:space:]]+',
          ' ',
          'g'
        )
      ) = normalized_name;
    if found then
      if existing_tag_type <> 'ordinary' and existing_tag_type <> p_tag_type then
        raise exception 'This name already belongs to another tag set.' using errcode = '23514';
      elsif existing_tag_type = 'ordinary' then
        raise exception
          'An ordinary tag already has that name. Use Add existing tag to move it into this set.'
          using errcode = '23514';
      else
        raise exception 'A tag with that name already exists in this set.' using errcode = '23514';
      end if;
    end if;

    select coalesce(pg_catalog.max(tag.sort_order), -1) + 1
      into next_sort_order
    from public.tags as tag
    where tag.account_id = owner_id and tag.tag_type = p_tag_type;

    insert into public.tags (account_id, name, tag_type, sort_order, color_key)
    values (owner_id, tag_name, p_tag_type, next_sort_order, set_color_key)
    returning id into result_tag_id;
    event_name := 'tag_set.value_added';
  elsif p_action = 'add_existing' then
    if p_expected_recipe_count is null or p_expected_recipe_count < 0
      or p_expected_publication_count is null or p_expected_publication_count < 0 then
      raise exception 'Refresh the assignment counts before adding this tag.' using errcode = '22023';
    end if;

    select tag.tag_type into existing_tag_type
    from public.tags as tag
    where tag.account_id = owner_id and tag.id = p_tag_id
    for update;
    if not found then
      raise exception 'Tag is no longer available.' using errcode = 'P0002';
    end if;
    if existing_tag_type <> 'ordinary' then
      raise exception 'Only an ordinary tag can be added to a tag set.' using errcode = '23514';
    end if;

    select pg_catalog.count(distinct assignment.recipe_id)::integer
      into recipe_count
    from public.recipe_tags as assignment
    where assignment.account_id = owner_id and assignment.tag_id = p_tag_id;
    select pg_catalog.count(distinct assignment.publication_id)::integer
      into publication_count
    from public.publication_tags as assignment
    where assignment.account_id = owner_id and assignment.tag_id = p_tag_id;
    if recipe_count <> p_expected_recipe_count
      or publication_count <> p_expected_publication_count then
      raise exception 'Assignments changed; reload before adding this tag to the set.'
        using errcode = 'PT409';
    end if;

    select coalesce(pg_catalog.max(tag.sort_order), -1) + 1
      into next_sort_order
    from public.tags as tag
    where tag.account_id = owner_id and tag.tag_type = p_tag_type;

    update public.tags
    set tag_type = p_tag_type, sort_order = next_sort_order, color_key = set_color_key
    where account_id = owner_id and id = p_tag_id;
    result_tag_id := p_tag_id;
    event_name := 'tag_set.value_classified';

    select coalesce(
      pg_catalog.array_agg(distinct assignment.recipe_id order by assignment.recipe_id),
      array[]::uuid[]
    ) into affected_recipe_ids
    from public.recipe_tags as assignment
    where assignment.account_id = owner_id and assignment.tag_id = p_tag_id;
    select coalesce(
      pg_catalog.array_agg(distinct assignment.publication_id order by assignment.publication_id),
      array[]::uuid[]
    ) into affected_publication_ids
    from public.publication_tags as assignment
    where assignment.account_id = owner_id and assignment.tag_id = p_tag_id;
  elsif p_action = 'remove' then
    select tag.tag_type into existing_tag_type
    from public.tags as tag
    where tag.account_id = owner_id and tag.id = p_tag_id
    for update;
    if not found then
      raise exception 'Tag is no longer available.' using errcode = 'P0002';
    end if;
    if existing_tag_type <> p_tag_type then
      raise exception 'This tag is not in the selected set.' using errcode = '23514';
    end if;

    update public.tags
    set tag_type = 'ordinary'
    where account_id = owner_id and id = p_tag_id;
    result_tag_id := p_tag_id;
    event_name := 'tag_set.value_removed';

    select coalesce(
      pg_catalog.array_agg(distinct assignment.recipe_id order by assignment.recipe_id),
      array[]::uuid[]
    ) into affected_recipe_ids
    from public.recipe_tags as assignment
    where assignment.account_id = owner_id and assignment.tag_id = p_tag_id;
    select coalesce(
      pg_catalog.array_agg(distinct assignment.publication_id order by assignment.publication_id),
      array[]::uuid[]
    ) into affected_publication_ids
    from public.publication_tags as assignment
    where assignment.account_id = owner_id and assignment.tag_id = p_tag_id;
  else
    select pg_catalog.count(*)::integer into set_tag_count
    from public.tags as tag
    where tag.account_id = owner_id and tag.tag_type = p_tag_type;
    if pg_catalog.cardinality(p_ordered_ids) <> set_tag_count
      or (
        select pg_catalog.count(distinct requested.id)
        from pg_catalog.unnest(p_ordered_ids) as requested(id)
      ) <> set_tag_count
      or exists (
        select 1
        from pg_catalog.unnest(p_ordered_ids) as requested(id)
        left join public.tags as tag
          on tag.account_id = owner_id
          and tag.id = requested.id
          and tag.tag_type = p_tag_type
        where tag.id is null
      ) then
      raise exception 'Choose every tag in this set exactly once.' using errcode = '23514';
    end if;

    update public.tags as tag
    set sort_order = requested.position - 1
    from pg_catalog.unnest(p_ordered_ids) with ordinality as requested(id, position)
    where tag.account_id = owner_id
      and tag.tag_type = p_tag_type
      and tag.id = requested.id;
    event_name := 'tag_set.reordered';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', tag.id,
        'name', tag.name,
        'color_key', tag.color_key,
        'tag_type', tag.tag_type,
        'sort_order', tag.sort_order
      )
      order by tag.tag_type, tag.sort_order, pg_catalog.lower(tag.name), tag.id
    ),
    '[]'::jsonb
  ) into after_catalog
  from public.tags as tag
  where tag.account_id = owner_id;

  update public.tag_catalog_revisions
  set revision = revision + 1
  where account_id = owner_id
  returning revision into next_revision;

  insert into public.tag_catalog_history (
    account_id,
    actor_user_id,
    event_type,
    tag_id,
    affected_recipe_ids,
    affected_publication_ids,
    before_data,
    after_data
  ) values (
    owner_id,
    auth.uid(),
    event_name,
    result_tag_id,
    affected_recipe_ids,
    affected_publication_ids,
    before_catalog,
    after_catalog
  );

  return jsonb_build_object('revision', next_revision, 'tag_id', result_tag_id);
end;
$$;

revoke all on function public.manage_tag_set_value(
  text, integer, text, uuid, text, uuid[], integer, integer
) from public, anon;
grant execute on function public.manage_tag_set_value(
  text, integer, text, uuid, text, uuid[], integer, integer
) to authenticated;

create function public.set_tag_set_color(
  p_tag_type text,
  p_color_key text,
  p_expected_revision integer
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  current_revision integer;
  next_revision integer;
  current_color_key text;
  before_set jsonb;
  after_set jsonb;
  affected_recipe_ids uuid[] := array[]::uuid[];
  affected_publication_ids uuid[] := array[]::uuid[];
begin
  if owner_id is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if p_tag_type is null or p_tag_type not in ('food_type', 'meal_type', 'cuisine') then
    raise exception 'Choose a valid tag set.' using errcode = '23514';
  end if;
  if p_color_key is null or p_color_key not in (
    'pink', 'melon', 'peach', 'apricot', 'butter', 'pale_gold', 'sage', 'mint',
    'seafoam', 'aqua', 'powder_blue', 'periwinkle', 'sky_lilac', 'lilac', 'orchid', 'grey'
  ) then
    raise exception 'Choose a valid tag set color.' using errcode = '23514';
  end if;
  if p_expected_revision is null or p_expected_revision < 1 then
    raise exception 'Tag catalog revision is invalid.' using errcode = '22023';
  end if;

  select revision.revision into current_revision
  from public.tag_catalog_revisions as revision
  where revision.account_id = owner_id
  for update;
  if not found then
    raise exception 'Tag catalog was not found.' using errcode = 'P0002';
  end if;
  if current_revision is distinct from p_expected_revision then
    raise exception 'Tag catalog revision is stale.' using errcode = 'PT409';
  end if;

  select preference.color_key into current_color_key
  from public.tag_set_preferences as preference
  where preference.account_id = owner_id and preference.tag_type = p_tag_type
  for update;
  if not found then
    raise exception 'Tag set preferences were not found.' using errcode = 'P0002';
  end if;
  if current_color_key = p_color_key then
    return current_revision;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', tag.id,
        'name', tag.name,
        'color_key', tag.color_key,
        'sort_order', tag.sort_order
      )
      order by tag.sort_order, pg_catalog.lower(tag.name), tag.id
    ),
    '[]'::jsonb
  ) into before_set
  from public.tags as tag
  where tag.account_id = owner_id and tag.tag_type = p_tag_type;

  select coalesce(
    pg_catalog.array_agg(distinct assignment.recipe_id order by assignment.recipe_id),
    array[]::uuid[]
  ) into affected_recipe_ids
  from public.recipe_tags as assignment
  join public.tags as tag
    on tag.account_id = assignment.account_id and tag.id = assignment.tag_id
  where assignment.account_id = owner_id and tag.tag_type = p_tag_type;
  select coalesce(
    pg_catalog.array_agg(distinct assignment.publication_id order by assignment.publication_id),
    array[]::uuid[]
  ) into affected_publication_ids
  from public.publication_tags as assignment
  join public.tags as tag
    on tag.account_id = assignment.account_id and tag.id = assignment.tag_id
  where assignment.account_id = owner_id and tag.tag_type = p_tag_type;

  update public.tag_set_preferences
  set color_key = p_color_key
  where account_id = owner_id and tag_type = p_tag_type;
  update public.tags
  set color_key = p_color_key
  where account_id = owner_id and tag_type = p_tag_type;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', tag.id,
        'name', tag.name,
        'color_key', tag.color_key,
        'sort_order', tag.sort_order
      )
      order by tag.sort_order, pg_catalog.lower(tag.name), tag.id
    ),
    '[]'::jsonb
  ) into after_set
  from public.tags as tag
  where tag.account_id = owner_id and tag.tag_type = p_tag_type;

  update public.tag_catalog_revisions
  set revision = revision + 1
  where account_id = owner_id
  returning revision into next_revision;

  insert into public.tag_catalog_history (
    account_id,
    actor_user_id,
    event_type,
    affected_recipe_ids,
    affected_publication_ids,
    before_data,
    after_data
  ) values (
    owner_id,
    auth.uid(),
    'tag_set.recolored',
    affected_recipe_ids,
    affected_publication_ids,
    jsonb_build_object(
      'tag_type', p_tag_type,
      'color_key', current_color_key,
      'tags', before_set
    ),
    jsonb_build_object(
      'tag_type', p_tag_type,
      'color_key', p_color_key,
      'tags', after_set
    )
  );

  return next_revision;
end;
$$;

revoke all on function public.set_tag_set_color(text, text, integer) from public, anon;
grant execute on function public.set_tag_set_color(text, text, integer) to authenticated;

do $$
declare
  function_source text;
  old_replacement_guard constant text :=
    $pattern$    if not found then
      raise exception 'Replacement tag is not available.' using errcode = 'P0002';
    end if;
  end if;$pattern$;
  new_replacement_guard constant text :=
    $pattern$    if not found then
      raise exception 'Replacement tag is not available.' using errcode = 'P0002';
    end if;
    if exists (
      select 1
      from public.tags as source
      join public.tags as replacement
        on replacement.account_id = owner_id
        and replacement.id = p_replacement_id
      where source.account_id = owner_id
        and source.id = p_tag_id
        and source.tag_type <> 'ordinary'
        and replacement.tag_type <> 'ordinary'
        and source.tag_type <> replacement.tag_type
    ) then
      raise exception 'Tags in different sets cannot be merged.' using errcode = '23514';
    end if;
  end if;$pattern$;
  old_catalog_snapshot constant text :=
    $pattern$jsonb_build_object('id', tag.id, 'name', tag.name) order by lower(tag.name), tag.id$pattern$;
  new_catalog_snapshot constant text :=
    $pattern$jsonb_build_object(
        'id', tag.id,
        'name', tag.name,
        'color_key', tag.color_key,
        'tag_type', tag.tag_type,
        'sort_order', tag.sort_order
      )
      order by lower(tag.name), tag.id$pattern$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.manage_tag_catalog(text,integer,uuid,text,uuid)'::regprocedure
  ) into function_source;
  if pg_catalog.strpos(function_source, old_replacement_guard) = 0
    or pg_catalog.strpos(function_source, old_catalog_snapshot) = 0 then
    raise exception 'Expected tag catalog merge validation was not found.';
  end if;
  function_source := pg_catalog.replace(function_source, old_replacement_guard, new_replacement_guard);
  function_source := pg_catalog.replace(function_source, old_catalog_snapshot, new_catalog_snapshot);
  execute function_source;
end;
$$;

do $$
declare
  function_source text;
  old_color_variable constant text := $pattern$  existing_color text;$pattern$;
  new_color_variable constant text :=
    $pattern$  existing_color text;
  existing_tag_type text;$pattern$;
  old_color_select constant text := $pattern$  select tag.color_key into existing_color$pattern$;
  new_color_select constant text :=
    $pattern$  select tag.color_key, tag.tag_type into existing_color, existing_tag_type$pattern$;
  old_color_check constant text :=
    $pattern$  if existing_color = p_color_key then
    return current_revision;
  end if;$pattern$;
  new_color_check constant text :=
    $pattern$  if existing_tag_type <> 'ordinary' then
    raise exception 'Tags in a set share their set color.' using errcode = '23514';
  end if;
  if existing_color = p_color_key then
    return current_revision;
  end if;$pattern$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.set_tag_color(uuid,text,integer)'::regprocedure
  ) into function_source;
  if pg_catalog.strpos(function_source, old_color_variable) = 0
    or pg_catalog.strpos(function_source, old_color_select) = 0
    or pg_catalog.strpos(function_source, old_color_check) = 0 then
    raise exception 'Expected tag color validation was not found.';
  end if;
  function_source := pg_catalog.replace(function_source, old_color_variable, new_color_variable);
  function_source := pg_catalog.replace(function_source, old_color_select, new_color_select);
  function_source := pg_catalog.replace(function_source, old_color_check, new_color_check);
  execute function_source;
end;
$$;

do $$
declare
  function_source text;
  old_seed_insert constant text :=
    $pattern$  insert into public.tags (account_id, name, tag_type, sort_order)
  select
    winner.account_id,
    winner.value,
    winner.tag_type,
    winner.new_sort_order
  from ordered_winners as winner$pattern$;
  new_seed_insert constant text :=
    $pattern$  insert into public.tags (account_id, name, tag_type, sort_order, color_key)
  select
    winner.account_id,
    winner.value,
    winner.tag_type,
    winner.new_sort_order,
    preference.color_key
  from ordered_winners as winner
  join public.tag_set_preferences as preference
    on preference.account_id = winner.account_id
    and preference.tag_type = winner.tag_type$pattern$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.seed_classification_tags_for_account(uuid)'::regprocedure
  ) into function_source;
  if pg_catalog.strpos(function_source, old_seed_insert) = 0 then
    raise exception 'Expected classification tag seeding insert was not found.';
  end if;
  execute pg_catalog.replace(function_source, old_seed_insert, new_seed_insert);
end;
$$;
