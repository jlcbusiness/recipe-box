alter table public.publications
  drop constraint if exists publications_details_check,
  add constraint publications_details_check check (
    (publication_type = 'book'
      and site_url is null)
    or (publication_type = 'magazine'
      and edition is null
      and isbn is null
      and retailer_url is null
      and site_url is null)
    or (publication_type = 'site'
      and edition is null
      and isbn is null
      and retailer_url is null
      and site_url is not null)
    or (publication_type = 'collection'
      and name = 'Recipe Tin'
      and author is null
      and edition is null
      and isbn is null
      and retailer_url is null
      and site_url is null)
  );

do $$
declare
  function_source text;
  old_magazine_author constant text :=
    $fragment$      or p_author is not null
      or p_edition is not null$fragment$;
  new_magazine_author constant text :=
    $fragment$      or p_edition is not null$fragment$;
  old_site_author constant text :=
    $fragment$    or p_author is not null
    or p_edition is not null$fragment$;
  new_site_author constant text :=
    $fragment$    or p_edition is not null$fragment$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.create_publication(text,text,text,text,text,text,text,text)'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_magazine_author) = 0
    or (pg_catalog.length(function_source) - pg_catalog.length(
      pg_catalog.replace(function_source, old_magazine_author, '')
    )) <> pg_catalog.length(old_magazine_author)
    or pg_catalog.strpos(function_source, old_site_author) = 0
    or (pg_catalog.length(function_source) - pg_catalog.length(
      pg_catalog.replace(function_source, old_site_author, '')
    )) <> pg_catalog.length(old_site_author) then
    raise exception 'Could not safely update publication creation Author validation.';
  end if;

  function_source := pg_catalog.replace(
    function_source,
    old_magazine_author,
    new_magazine_author
  );
  function_source := pg_catalog.replace(function_source, old_site_author, new_site_author);
  execute function_source;
end;
$$;

do $$
declare
  function_source text;
  old_author_restriction constant text :=
    $fragment$if p_author is not null
      or p_edition is not null$fragment$;
  new_author_restriction constant text :=
    $fragment$if p_edition is not null$fragment$;
  old_author_assignment constant text :=
    $fragment$author = case when publication_type_value = 'book' then nullif(trim(p_author), '') end,$fragment$;
  new_author_assignment constant text :=
    $fragment$author = nullif(trim(p_author), ''),$fragment$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.update_publication(uuid,integer,text,text,text,text,text,text)'::regprocedure
  )
  into function_source;

  if pg_catalog.strpos(function_source, old_author_restriction) = 0
    or (pg_catalog.length(function_source) - pg_catalog.length(
      pg_catalog.replace(function_source, old_author_restriction, '')
    )) <> pg_catalog.length(old_author_restriction) * 2
    or pg_catalog.strpos(function_source, old_author_assignment) = 0
    or (pg_catalog.length(function_source) - pg_catalog.length(
      pg_catalog.replace(function_source, old_author_assignment, '')
    )) <> pg_catalog.length(old_author_assignment) then
    raise exception 'Could not safely update publication edit Author validation.';
  end if;

  function_source := pg_catalog.replace(
    function_source,
    old_author_restriction,
    new_author_restriction
  );
  function_source := pg_catalog.replace(
    function_source,
    old_author_assignment,
    new_author_assignment
  );
  execute function_source;
end;
$$;

notify pgrst, 'reload schema';
