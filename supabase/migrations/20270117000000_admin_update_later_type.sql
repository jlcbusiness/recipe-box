alter table public.app_updates
  drop constraint app_updates_kind_check;

alter table public.app_updates
  add constraint app_updates_kind_check
  check (kind in ('fix', 'change', 'feature', 'later'));

do $$
declare
  old_kind_check constant text := $fragment$p_kind not in ('fix', 'change', 'feature')$fragment$;
  new_kind_check constant text := $fragment$p_kind not in ('fix', 'change', 'feature', 'later')$fragment$;
  old_error_message constant text := 'Enter update text and choose Fix, Change, or Feature.';
  new_error_message constant text := 'Enter update text and choose Fix, Change, Feature, or Later.';
  function_source text;
  function_signature regprocedure;
begin
  foreach function_signature in array array[
    'public.admin_update_create(text,text)'::regprocedure,
    'public.admin_update_update(uuid,integer,text,text)'::regprocedure
  ]
  loop
    select pg_catalog.pg_get_functiondef(function_signature)
    into function_source;

    if pg_catalog.strpos(function_source, old_kind_check) = 0
      or pg_catalog.strpos(function_source, old_error_message) = 0 then
      raise exception 'Expected Admin Updates classification validation was not found in %',
        function_signature;
    end if;

    function_source := pg_catalog.replace(function_source, old_kind_check, new_kind_check);
    function_source := pg_catalog.replace(function_source, old_error_message, new_error_message);
    execute function_source;
  end loop;
end;
$$;
