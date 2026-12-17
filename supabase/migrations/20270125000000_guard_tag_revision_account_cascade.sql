create or replace function private.advance_tag_assignment_revision()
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
    if exists (
      select 1
      from public.accounts as account
      where account.id = changed_account_id
    ) then
      insert into public.tag_catalog_revisions (account_id)
      values (changed_account_id)
      on conflict (account_id)
      do update set assignment_revision =
        public.tag_catalog_revisions.assignment_revision + 1;
    end if;
  end loop;

  return null;
end;
$$;

revoke all on function private.advance_tag_assignment_revision()
  from public, anon, authenticated;
