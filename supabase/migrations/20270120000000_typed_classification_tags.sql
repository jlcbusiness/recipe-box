alter table public.tags
  add column tag_type text not null default 'ordinary'
  check (tag_type in ('ordinary', 'food_type', 'meal_type', 'cuisine'));

create table public.tag_set_preferences (
  account_id uuid not null references public.accounts (id) on delete cascade,
  tag_type text not null check (tag_type in ('food_type', 'meal_type', 'cuisine')),
  color_key text not null check (
    color_key in (
      'pink', 'melon', 'peach', 'apricot', 'butter', 'pale_gold', 'sage', 'mint',
      'seafoam', 'aqua', 'powder_blue', 'periwinkle', 'sky_lilac', 'lilac', 'orchid', 'grey'
    )
  ),
  primary key (account_id, tag_type)
);

alter table public.tag_set_preferences enable row level security;
grant select on public.tag_set_preferences to authenticated;

create policy "Account owners can read tag set preferences"
  on public.tag_set_preferences
  for select
  to authenticated
  using ((select auth.uid()) = account_id);

create function public.seed_tag_set_preferences_for_account(target_account_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.tag_set_preferences (account_id, tag_type, color_key)
  values
    (target_account_id, 'food_type', 'peach'),
    (target_account_id, 'meal_type', 'seafoam'),
    (target_account_id, 'cuisine', 'powder_blue')
  on conflict (account_id, tag_type)
  do update set color_key = excluded.color_key;
$$;

revoke all on function public.seed_tag_set_preferences_for_account(uuid)
  from public, anon, authenticated;

create function public.seed_classification_tags_for_account(target_account_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  with source_values as (
    select
      value.account_id,
      value.value,
      value.sort_order,
      value.id,
      value.category,
      case value.category
        when 'food_type' then 1
        when 'meal_type' then 2
        else 3
      end as type_priority,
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
    where value.account_id = target_account_id
      and value.category in ('food_type', 'meal_type', 'cuisine')
  ),
  winners as (
    select distinct on (source.account_id, source.normalized_name)
      source.account_id,
      source.value,
      source.sort_order,
      source.id,
      source.tag_type,
      source.type_priority,
      source.normalized_name
    from source_values as source
    order by
      source.account_id,
      source.normalized_name,
      source.type_priority,
      source.sort_order,
      source.id
  ),
  ordered_winners as (
    select
      winner.*,
      coalesce((
        select pg_catalog.max(existing.sort_order)
        from public.tags as existing
        where existing.account_id = target_account_id
      ), -1) + pg_catalog.row_number() over (
        order by winner.type_priority, winner.sort_order, winner.id
      ) as new_sort_order
    from winners as winner
  )
  insert into public.tags (account_id, name, tag_type, sort_order)
  select
    winner.account_id,
    winner.value,
    winner.tag_type,
    winner.new_sort_order
  from ordered_winners as winner
  where not exists (
    select 1
    from public.tags as existing
    where existing.account_id = winner.account_id
      and pg_catalog.lower(existing.name) = winner.normalized_name
  )
  order by winner.type_priority, winner.sort_order, winner.id
  on conflict do nothing;
$$;

revoke all on function public.seed_classification_tags_for_account(uuid)
  from public, anon, authenticated;

create temporary table typed_tag_identity_map
on commit drop
as
select
  tag.account_id,
  tag.id as source_tag_id,
  first_value(tag.id) over (
    partition by
      tag.account_id,
      pg_catalog.lower(
        pg_catalog.regexp_replace(
          pg_catalog.btrim(tag.name),
          '[[:space:]]+',
          ' ',
          'g'
        )
      )
    order by tag.created_at, tag.id
  ) as target_tag_id
from public.tags as tag;

insert into public.recipe_tags (account_id, recipe_id, tag_id)
select assignment.account_id, assignment.recipe_id, identity.target_tag_id
from public.recipe_tags as assignment
join typed_tag_identity_map as identity
  on identity.account_id = assignment.account_id
  and identity.source_tag_id = assignment.tag_id
where identity.source_tag_id <> identity.target_tag_id
on conflict do nothing;

insert into public.publication_tags (account_id, publication_id, tag_id)
select assignment.account_id, assignment.publication_id, identity.target_tag_id
from public.publication_tags as assignment
join typed_tag_identity_map as identity
  on identity.account_id = assignment.account_id
  and identity.source_tag_id = assignment.tag_id
where identity.source_tag_id <> identity.target_tag_id
on conflict do nothing;

delete from public.recipe_tags as assignment
using typed_tag_identity_map as identity
where identity.account_id = assignment.account_id
  and identity.source_tag_id = assignment.tag_id
  and identity.source_tag_id <> identity.target_tag_id;

delete from public.publication_tags as assignment
using typed_tag_identity_map as identity
where identity.account_id = assignment.account_id
  and identity.source_tag_id = assignment.tag_id
  and identity.source_tag_id <> identity.target_tag_id;

delete from public.tags as tag
using typed_tag_identity_map as identity
where identity.account_id = tag.account_id
  and identity.source_tag_id = tag.id
  and identity.source_tag_id <> identity.target_tag_id;

create or replace function private.normalize_tag_name()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := pg_catalog.regexp_replace(
    pg_catalog.btrim(new.name),
    '[[:space:]]+',
    ' ',
    'g'
  );
  if new.name = '' or pg_catalog.char_length(new.name) > 160 then
    raise exception 'Tag names must contain 1 to 160 characters.' using errcode = '23514';
  end if;
  return new;
end;
$$;

update public.tags as tag
set name = pg_catalog.regexp_replace(
  pg_catalog.btrim(tag.name),
  '[[:space:]]+',
  ' ',
  'g'
);

drop index public.tags_account_name_ci_idx;

create unique index tags_account_name_normalized_idx
  on public.tags (
    account_id,
    pg_catalog.lower(
      pg_catalog.regexp_replace(
        pg_catalog.btrim(name),
        '[[:space:]]+',
        ' ',
        'g'
      )
    )
  );

select public.seed_tag_set_preferences_for_account(account.id)
from public.accounts as account;

select public.seed_classification_tags_for_account(account.id)
from public.accounts as account;

with source_values as (
  select
    value.account_id,
    value.id as picklist_value_id,
    value.value,
    value.category,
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
)
update public.tags as tag
set tag_type = case winner.category
  when 'food_type' then 'food_type'
  when 'meal_type' then 'meal_type'
  else 'cuisine'
end
from (
  select distinct on (source.account_id, source.normalized_name)
    source.account_id,
    source.normalized_name,
    source.category
  from source_values as source
  order by
    source.account_id,
    source.normalized_name,
    case source.category
      when 'food_type' then 1
      when 'meal_type' then 2
      else 3
    end,
    source.picklist_value_id
) as winner
where tag.account_id = winner.account_id
  and pg_catalog.lower(tag.name) = winner.normalized_name;

with source_values as (
  select
    value.account_id,
    value.id as picklist_value_id,
    value.category,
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
resolved_tags as (
  select
    source.account_id,
    source.picklist_value_id,
    tag.id as tag_id
  from source_values as source
  join public.tags as tag
    on tag.account_id = source.account_id
    and pg_catalog.lower(tag.name) = source.normalized_name
)
insert into public.recipe_tags (account_id, recipe_id, tag_id)
select recipe.account_id, recipe.id, resolved.tag_id
from public.recipes as recipe
join resolved_tags as resolved
  on resolved.account_id = recipe.account_id
  and resolved.picklist_value_id = recipe.food_type_id
on conflict do nothing;

with source_values as (
  select
    value.account_id,
    value.id as picklist_value_id,
    pg_catalog.lower(
      pg_catalog.regexp_replace(
        pg_catalog.btrim(value.value),
        '[[:space:]]+',
        ' ',
        'g'
      )
    ) as normalized_name
  from public.recipe_picklist_values as value
  where value.category in ('meal_type', 'cuisine')
),
resolved_tags as (
  select
    source.account_id,
    source.picklist_value_id,
    tag.id as tag_id
  from source_values as source
  join public.tags as tag
    on tag.account_id = source.account_id
    and pg_catalog.lower(tag.name) = source.normalized_name
)
insert into public.recipe_tags (account_id, recipe_id, tag_id)
select assignment.account_id, assignment.recipe_id, resolved.tag_id
from public.recipe_picklist_assignments as assignment
join resolved_tags as resolved
  on resolved.account_id = assignment.account_id
  and resolved.picklist_value_id = assignment.picklist_value_id
where assignment.category in ('meal_type', 'cuisine')
on conflict do nothing;

update public.tag_catalog_revisions as revision
set revision = revision.revision + 1
where exists (
  select 1
  from public.recipe_picklist_values as value
  where value.account_id = revision.account_id
    and value.category in ('food_type', 'meal_type', 'cuisine')
);

create or replace function private.recipe_tag_snapshot(p_account_id uuid, p_recipe_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  snapshot jsonb;
begin
  if p_account_id is distinct from auth.uid()
    and auth.role() is distinct from 'service_role'
  then
    raise exception 'Recipe tags are not available to this account.' using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', tag.id,
        'name', tag.name,
        'color_key', tag.color_key,
        'tag_type', tag.tag_type
      )
      order by lower(tag.name), tag.id
    ),
    '[]'::jsonb
  )
  into snapshot
  from public.recipe_tags as assignment
  join public.tags as tag
    on tag.account_id = assignment.account_id and tag.id = assignment.tag_id
  where assignment.account_id = p_account_id and assignment.recipe_id = p_recipe_id;

  return snapshot;
end;
$$;

create or replace function private.publication_tag_snapshot(
  p_account_id uuid,
  p_publication_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  snapshot jsonb;
begin
  if p_account_id is distinct from auth.uid()
    and auth.role() is distinct from 'service_role'
  then
    raise exception 'Publication tags are not available to this account.' using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', tag.id,
        'name', tag.name,
        'color_key', tag.color_key,
        'tag_type', tag.tag_type
      )
      order by lower(tag.name), tag.id
    ),
    '[]'::jsonb
  )
  into snapshot
  from public.publication_tags as assignment
  join public.tags as tag
    on tag.account_id = assignment.account_id and tag.id = assignment.tag_id
  where assignment.account_id = p_account_id
    and assignment.publication_id = p_publication_id;

  return snapshot;
end;
$$;

revoke all on function private.recipe_tag_snapshot(uuid, uuid)
  from public, anon, authenticated;
revoke all on function private.publication_tag_snapshot(uuid, uuid)
  from public, anon, authenticated;
grant execute on function private.recipe_tag_snapshot(uuid, uuid) to authenticated;
grant execute on function private.publication_tag_snapshot(uuid, uuid) to authenticated;

create or replace function private.add_recipe_tags_to_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  before_snapshots jsonb := coalesce(
    nullif(current_setting('app.recipe_tags_before', true), '')::jsonb,
    '{}'
  );
  after_tags jsonb;
  before_tags jsonb;
begin
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', tag.id,
        'name', tag.name,
        'color_key', tag.color_key,
        'tag_type', tag.tag_type
      )
      order by lower(tag.name), tag.id
    ),
    '[]'::jsonb
  )
  into after_tags
  from public.recipe_tags as assignment
  join public.tags as tag
    on tag.account_id = assignment.account_id and tag.id = assignment.tag_id
  where assignment.account_id = new.account_id
    and assignment.recipe_id = new.record_id;

  if new.after_data is not null then
    new.after_data := new.after_data || jsonb_build_object('tags', after_tags);
  end if;
  if new.before_data is not null then
    before_tags := before_snapshots -> new.record_id::text;
    new.before_data := new.before_data || jsonb_build_object('tags', coalesce(before_tags, after_tags));
  end if;
  return new;
end;
$$;

revoke all on function private.add_recipe_tags_to_history()
  from public, anon, authenticated;

create or replace function private.add_publication_tags_to_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  before_snapshots jsonb := coalesce(
    nullif(current_setting('app.publication_tags_before', true), '')::jsonb,
    '{}'
  );
  after_snapshots jsonb := coalesce(
    nullif(current_setting('app.publication_tags_after', true), '')::jsonb,
    '{}'
  );
  create_snapshot jsonb := nullif(
    current_setting('app.publication_tags_create_snapshot', true),
    ''
  )::jsonb;
  before_tags jsonb;
  after_tags jsonb;
begin
  before_tags := before_snapshots -> new.record_id::text;
  after_tags := after_snapshots -> new.record_id::text;
  if new.event_type = 'publication.created' and create_snapshot is not null then
    after_tags := create_snapshot;
  end if;
  if after_tags is null then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', tag.id,
          'name', tag.name,
          'color_key', tag.color_key,
          'tag_type', tag.tag_type
        )
        order by lower(tag.name), tag.id
      ),
      '[]'::jsonb
    )
    into after_tags
    from public.publication_tags as assignment
    join public.tags as tag
      on tag.account_id = assignment.account_id and tag.id = assignment.tag_id
    where assignment.account_id = new.account_id
      and assignment.publication_id = new.record_id;
  end if;
  if new.after_data is not null then
    new.after_data := new.after_data || jsonb_build_object('tags', after_tags);
  end if;
  if new.before_data is not null then
    if before_tags is null then
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', tag.id,
            'name', tag.name,
            'color_key', tag.color_key,
            'tag_type', tag.tag_type
          )
          order by lower(tag.name), tag.id
        ),
        '[]'::jsonb
      )
      into before_tags
      from public.publication_tags as assignment
      join public.tags as tag
        on tag.account_id = assignment.account_id and tag.id = assignment.tag_id
      where assignment.account_id = new.account_id
        and assignment.publication_id = new.record_id;
    end if;
    new.before_data := new.before_data || jsonb_build_object('tags', before_tags);
  end if;
  return new;
end;
$$;

revoke all on function private.add_publication_tags_to_history()
  from public, anon, authenticated;

do $$
declare
  function_source text;
  old_snapshot constant text :=
    $pattern$jsonb_build_object('id', tag.id, 'name', tag.name)$pattern$;
  new_snapshot constant text :=
    $pattern$jsonb_build_object(
      'id', tag.id,
      'name', tag.name,
      'color_key', tag.color_key,
      'tag_type', tag.tag_type
    )$pattern$;
begin
  function_source := pg_catalog.pg_get_functiondef(
    'public.create_publication(text,text,text,text,text,text,text,text,uuid[])'::regprocedure
  );
  if pg_catalog.strpos(function_source, old_snapshot) = 0 then
    raise exception 'Expected publication creation tag snapshot was not found.';
  end if;
  execute pg_catalog.replace(function_source, old_snapshot, new_snapshot);

  function_source := pg_catalog.pg_get_functiondef(
    'public.update_publication(uuid,integer,text,text,text,text,text,text,uuid[])'::regprocedure
  );
  if pg_catalog.strpos(function_source, old_snapshot) = 0 then
    raise exception 'Expected publication update tag snapshot was not found.';
  end if;
  execute pg_catalog.replace(function_source, old_snapshot, new_snapshot);
end;
$$;

do $$
declare
  seed_function text;
  insertion_marker constant text := '  on conflict (account_id, category, value) do nothing;';
begin
  seed_function := pg_catalog.pg_get_functiondef(
    'public.seed_recipe_picklists_for_account(uuid)'::regprocedure
  );

  if pg_catalog.strpos(seed_function, insertion_marker) = 0 then
    raise exception 'Could not locate the expected recipe picklist seed statement.';
  end if;

  seed_function := pg_catalog.replace(
    seed_function,
    insertion_marker,
    insertion_marker || E'\n  select public.seed_tag_set_preferences_for_account(target_account_id);\n'
      || '  select public.seed_classification_tags_for_account(target_account_id);'
  );
  execute seed_function;
end;
$$;
