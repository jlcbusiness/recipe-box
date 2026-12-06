alter function private.recipe_search_filter_matches(uuid, uuid, jsonb)
  rename to recipe_search_filter_matches_before_made_restore;

create function private.recipe_search_filter_matches(
  target_account_id uuid,
  target_recipe_id uuid,
  filter jsonb
)
returns boolean
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  field_name text := filter->>'field';
  operator_name text := filter->>'operator';
  recipe_state text;
  made_count numeric;
  last_made_at timestamptz;
  filter_number numeric;
  filter_number_to numeric;
  local_date date;
  filter_date date;
  filter_date_to date;
  time_zone text := filter->>'time_zone';
begin
  if field_name in (
    'made_count', 'last_made_at', 'column_made_count', 'column_last_made_at'
  ) then
    perform private.recipe_validate_made_search_filter(filter);

    select recipe.state, recipe.made_count, recipe.last_made_at
    into recipe_state, made_count, last_made_at
    from public.recipes as recipe
    where recipe.account_id = target_account_id
      and recipe.id = target_recipe_id
      and recipe.trashed_at is null;

    if not found then return false; end if;

    if field_name in ('made_count', 'column_made_count') then
      if recipe_state = 'will_not_try' then return false; end if;
      if recipe_state in ('want_to_try', 'when_needed') then made_count := 0; end if;
      filter_number := (filter->>'value')::numeric;
      if operator_name = 'between' then
        filter_number_to := (filter->>'value_to')::numeric;
      end if;
      return case operator_name
        when 'equals' then made_count = filter_number
        when 'not_equals' then made_count <> filter_number
        when 'greater_than' then made_count > filter_number
        when 'less_than' then made_count < filter_number
        when 'at_least' then made_count >= filter_number
        when 'at_most' then made_count <= filter_number
        when 'between' then made_count between filter_number and filter_number_to
        else false
      end;
    end if;

    if recipe_state in ('will_not_try', 'want_to_try', 'when_needed')
      or last_made_at is null then
      return operator_name = 'is_empty';
    end if;
    if operator_name = 'is_empty' then return false; end if;
    if operator_name = 'is_not_empty' then return true; end if;

    filter_date := (filter->>'value')::date;
    if operator_name = 'between' then
      filter_date_to := (filter->>'value_to')::date;
    end if;
    local_date := (last_made_at at time zone time_zone)::date;
    return case operator_name
      when 'equals' then local_date = filter_date
      when 'not_equals' then local_date <> filter_date
      when 'greater_than' then local_date > filter_date
      when 'less_than' then local_date < filter_date
      when 'at_least' then local_date >= filter_date
      when 'at_most' then local_date <= filter_date
      when 'between' then local_date between filter_date and filter_date_to
      else false
    end;
  end if;

  return private.recipe_search_filter_matches_before_made_restore(
    target_account_id,
    target_recipe_id,
    filter
  );
end;
$$;

revoke all on function private.recipe_search_filter_matches(uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function private.recipe_search_filter_matches(uuid, uuid, jsonb)
  to authenticated;
revoke all on function private.recipe_search_filter_matches_before_made_restore(uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function private.recipe_search_filter_matches_before_made_restore(uuid, uuid, jsonb)
  to authenticated;
