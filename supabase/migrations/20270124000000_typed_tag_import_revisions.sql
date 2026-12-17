alter table public.tag_catalog_revisions
  add column assignment_revision bigint not null default 1
  check (assignment_revision > 0);

create function private.advance_tag_assignment_revision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed_account_ids uuid[];
  changed_account_id uuid;
begin
  if tg_op = 'INSERT' then
    changed_account_ids := array[new.account_id];
  elsif tg_op = 'DELETE' then
    changed_account_ids := array[old.account_id];
  else
    changed_account_ids := array[old.account_id];
    if new.account_id is distinct from old.account_id then
      changed_account_ids := array_append(changed_account_ids, new.account_id);
    end if;
  end if;

  foreach changed_account_id in array changed_account_ids
  loop
    insert into public.tag_catalog_revisions (account_id)
    values (changed_account_id)
    on conflict (account_id)
    do update set assignment_revision =
      public.tag_catalog_revisions.assignment_revision + 1;
  end loop;

  return null;
end;
$$;

revoke all on function private.advance_tag_assignment_revision()
  from public, anon, authenticated;

create trigger recipe_tags_advance_assignment_revision
  after insert or update or delete on public.recipe_tags
  for each row execute function private.advance_tag_assignment_revision();

create trigger publication_tags_advance_assignment_revision
  after insert or update or delete on public.publication_tags
  for each row execute function private.advance_tag_assignment_revision();

create function private.apply_database_import_tag_type()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  incoming_tag jsonb;
  incoming_type text;
  set_color text;
begin
  if current_setting('app.database_import_context', true) <> 'on' then
    return new;
  end if;

  select value
  into incoming_tag
  from jsonb_array_elements(
    coalesce(
      nullif(current_setting('app.database_import_tags', true), '')::jsonb,
      '[]'::jsonb
    )
  ) as item(value)
  where value->>'id' = new.id::text;

  if incoming_tag is null then
    return new;
  end if;

  incoming_type := coalesce(incoming_tag->>'tag_type', 'ordinary');
  if incoming_type not in ('ordinary', 'food_type', 'meal_type', 'cuisine') then
    raise exception 'Imported tag types are invalid.' using errcode = '23514';
  end if;

  new.tag_type := incoming_type;
  if incoming_type <> 'ordinary' then
    select preference.color_key
    into set_color
    from public.tag_set_preferences as preference
    where preference.account_id = new.account_id
      and preference.tag_type = incoming_type;
    if set_color is not null then
      new.color_key := set_color;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.apply_database_import_tag_type()
  from public, anon, authenticated;

create trigger tags_apply_database_import_type
  before insert on public.tags
  for each row execute function private.apply_database_import_tag_type();

alter function public.read_export_snapshot(uuid)
  rename to read_export_snapshot_without_tag_revisions;

create function public.read_export_snapshot(p_account_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  snapshot jsonb;
  catalog_revision integer;
  assignment_revision bigint;
  preferences jsonb;
begin
  snapshot := public.read_export_snapshot_without_tag_revisions(p_account_id);
  if snapshot is null then
    return null;
  end if;

  select revision.revision, revision.assignment_revision
  into catalog_revision, assignment_revision
  from public.tag_catalog_revisions as revision
  where revision.account_id = p_account_id;
  if not found then
    return null;
  end if;

  select coalesce(
    jsonb_agg(to_jsonb(preference) order by preference.tag_type),
    '[]'::jsonb
  )
  into preferences
  from public.tag_set_preferences as preference
  where preference.account_id = p_account_id;

  return snapshot
    || jsonb_build_object(
      'records',
      snapshot->'records'
        || jsonb_build_object('tag_set_preferences', preferences),
      'tag_revisions',
      jsonb_build_object(
        'catalog', catalog_revision,
        'assignments', assignment_revision
      )
    );
end;
$$;

revoke all on function public.read_export_snapshot_without_tag_revisions(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.read_export_snapshot_without_tag_revisions(uuid)
  to service_role;
revoke all on function public.read_export_snapshot(uuid) from public, anon, authenticated;
grant execute on function public.read_export_snapshot(uuid) to service_role;

alter function public.commit_database_import_with_media_sources(
  uuid, jsonb, jsonb, jsonb, uuid[], uuid[], jsonb
)
rename to commit_database_import_with_media_sources_without_tag_revisions;

create function public.commit_database_import_with_media_sources(
  p_account_id uuid,
  p_account_preferences jsonb,
  p_records jsonb,
  p_expected_versions jsonb,
  p_replace_recipe_ids uuid[],
  p_replace_publication_ids uuid[],
  p_media_sources jsonb,
  p_expected_tag_catalog_revision integer,
  p_expected_tag_assignment_revision bigint,
  p_reviewed_tag_type_changes jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
  change_record jsonb;
  current_tag public.tags%rowtype;
  current_catalog_revision integer;
  current_assignment_revision bigint;
  recipe_assignment_count integer;
  publication_assignment_count integer;
  incoming_type text;
  incoming_name text;
  preference_record jsonb;
  preference_changed boolean := false;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'This operation is not available.' using errcode = '42501';
  end if;
  if p_expected_tag_catalog_revision is null
    or p_expected_tag_assignment_revision is null
    or jsonb_typeof(p_reviewed_tag_type_changes) is distinct from 'array'
    or jsonb_typeof(p_records) is distinct from 'object'
  then
    raise exception 'The tag import review is invalid.' using errcode = '23514';
  end if;

  select revision.revision, revision.assignment_revision
  into current_catalog_revision, current_assignment_revision
  from public.tag_catalog_revisions as revision
  where revision.account_id = p_account_id
  for update;
  if not found then
    raise exception 'The import account is unavailable.' using errcode = 'P0002';
  end if;
  if current_catalog_revision is distinct from p_expected_tag_catalog_revision
    or current_assignment_revision is distinct from p_expected_tag_assignment_revision
  then
    raise exception 'Tag catalog or assignment revision changed.'
      using errcode = 'PT409';
  end if;

  for change_record in
    select item.value from jsonb_array_elements(p_reviewed_tag_type_changes) as item(value)
  loop
    if jsonb_typeof(change_record) is distinct from 'object'
      or not (change_record ?& array[
        'tagId', 'tagName', 'previousType', 'nextType',
        'recipeAssignmentCount', 'publicationAssignmentCount'
      ])
      or change_record - array[
        'tagId', 'tagName', 'previousType', 'nextType',
        'recipeAssignmentCount', 'publicationAssignmentCount'
      ] <> '{}'::jsonb
      or jsonb_typeof(change_record->'recipeAssignmentCount') is distinct from 'number'
      or jsonb_typeof(change_record->'publicationAssignmentCount') is distinct from 'number'
      or change_record->>'recipeAssignmentCount' !~ '^[0-9]+$'
      or change_record->>'publicationAssignmentCount' !~ '^[0-9]+$'
    then
      raise exception 'The tag import review is invalid.' using errcode = '23514';
    end if;

    incoming_type := change_record->>'nextType';
    if incoming_type not in ('food_type', 'meal_type', 'cuisine') then
      raise exception 'The tag import review contains an invalid type.'
        using errcode = '23514';
    end if;

    select tag.*
    into current_tag
    from public.tags as tag
    where tag.account_id = p_account_id
      and tag.id = (change_record->>'tagId')::uuid
    for update;
    if not found
      or current_tag.name is distinct from change_record->>'tagName'
      or current_tag.tag_type is distinct from change_record->>'previousType'
      or (
        case incoming_type
          when 'food_type' then 3
          when 'meal_type' then 2
          when 'cuisine' then 1
        end
      ) <= (
        case current_tag.tag_type
          when 'food_type' then 3
          when 'meal_type' then 2
          when 'cuisine' then 1
          else 0
        end
      )
    then
      raise exception 'The tag type changed after preview.' using errcode = 'PT409';
    end if;

    select count(*) into recipe_assignment_count
    from public.recipe_tags as assignment
    where assignment.account_id = p_account_id
      and assignment.tag_id = current_tag.id;
    select count(*) into publication_assignment_count
    from public.publication_tags as assignment
    where assignment.account_id = p_account_id
      and assignment.tag_id = current_tag.id;

    if recipe_assignment_count <> (change_record->>'recipeAssignmentCount')::integer
      or publication_assignment_count <>
        (change_record->>'publicationAssignmentCount')::integer
    then
      raise exception 'Tag assignments changed after preview.' using errcode = 'PT409';
    end if;
  end loop;

  if p_records ? 'tag_set_preferences' then
    if jsonb_typeof(p_records->'tag_set_preferences') is distinct from 'array' then
      raise exception 'Imported tag set preferences are invalid.' using errcode = '23514';
    end if;
    for preference_record in
      select item.value
      from jsonb_array_elements(p_records->'tag_set_preferences') as item(value)
    loop
      if jsonb_typeof(preference_record) is distinct from 'object'
        or not (preference_record ?& array['tag_type', 'color_key'])
        or preference_record - array['account_id', 'tag_type', 'color_key'] <> '{}'::jsonb
        or preference_record->>'tag_type' not in ('food_type', 'meal_type', 'cuisine')
        or preference_record->>'color_key' not in (
          'pink', 'melon', 'peach', 'apricot', 'butter', 'pale_gold', 'sage', 'mint',
          'seafoam', 'aqua', 'powder_blue', 'periwinkle', 'sky_lilac', 'lilac', 'orchid', 'grey'
        )
      then
        raise exception 'Imported tag set preferences are invalid.' using errcode = '23514';
      end if;
      if exists (
        select 1
        from public.tag_set_preferences as current_preference
        where current_preference.account_id = p_account_id
          and current_preference.tag_type = preference_record->>'tag_type'
          and current_preference.color_key is distinct from preference_record->>'color_key'
      ) or not exists (
        select 1
        from public.tag_set_preferences as current_preference
        where current_preference.account_id = p_account_id
          and current_preference.tag_type = preference_record->>'tag_type'
      ) then
        preference_changed := true;
      end if;
      insert into public.tag_set_preferences (account_id, tag_type, color_key)
      values (
        p_account_id,
        preference_record->>'tag_type',
        preference_record->>'color_key'
      )
      on conflict (account_id, tag_type)
      do update set color_key = excluded.color_key;
    end loop;
  end if;

  for change_record in
    select item.value from jsonb_array_elements(p_reviewed_tag_type_changes) as item(value)
  loop
    update public.tags as tag
    set tag_type = change_record->>'nextType',
        color_key = preference.color_key
    from public.tag_set_preferences as preference
    where tag.account_id = p_account_id
      and tag.id = (change_record->>'tagId')::uuid
      and preference.account_id = tag.account_id
      and preference.tag_type = change_record->>'nextType';
  end loop;

  perform pg_catalog.set_config('app.database_import_tags', (p_records->'tags')::text, true);
  result := public.commit_database_import_with_media_sources_without_tag_revisions(
    p_account_id,
    p_account_preferences,
    p_records,
    p_expected_versions,
    p_replace_recipe_ids,
    p_replace_publication_ids,
    p_media_sources
  );
  perform pg_catalog.set_config('app.database_import_tags', '', true);

  update public.tags as tag
  set color_key = preference.color_key
  from public.tag_set_preferences as preference
  where tag.account_id = p_account_id
    and tag.tag_type = preference.tag_type
    and preference.account_id = tag.account_id
    and exists (
      select 1
      from jsonb_array_elements(coalesce(p_records->'tags', '[]'::jsonb)) as item(value)
      where item.value->>'id' = tag.id::text
    );

  if jsonb_array_length(coalesce(p_records->'tags', '[]'::jsonb)) > 0
    or jsonb_array_length(p_reviewed_tag_type_changes) > 0
    or preference_changed
  then
    update public.tag_catalog_revisions
    set revision = revision + 1
    where account_id = p_account_id;
  end if;

  return result;
end;
$$;

revoke all on function public.commit_database_import_with_media_sources_without_tag_revisions(
  uuid, jsonb, jsonb, jsonb, uuid[], uuid[], jsonb
) from public, anon, authenticated, service_role;
revoke all on function public.commit_database_import_with_media_sources(
  uuid, jsonb, jsonb, jsonb, uuid[], uuid[], jsonb, integer, bigint, jsonb
) from public, anon, authenticated;
grant execute on function public.commit_database_import_with_media_sources(
  uuid, jsonb, jsonb, jsonb, uuid[], uuid[], jsonb, integer, bigint, jsonb
) to service_role;

notify pgrst, 'reload schema';
