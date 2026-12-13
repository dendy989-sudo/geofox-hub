-- Stop PostgREST serialization retries for expected InkFox revision conflicts.
CREATE OR REPLACE FUNCTION public.hub_inkfox_document(p_actor uuid, p_revision integer, p_kind text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
  if public.hub_workspace_role(p_actor) is distinct from 'owner' then
    raise exception 'Owner access required' using errcode = '42501';
  end if;

  if coalesce((select revision from public.hub_inkfox_revisions where owner_id = p_actor), 0) is distinct from p_revision then
    raise exception 'Library revision changed' using errcode = 'PT409';
  end if;
  select document into result from public.hub_inkfox_documents
    where owner_id = p_actor and kind = p_kind and id = p_id;
  if result is null then
    raise exception 'Document not found' using errcode = 'P0002';
  end if;
  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.hub_inkfox_save(p_actor uuid, p_revision integer, p_changes jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  result integer;
  write_digest bytea;
begin
  if public.hub_workspace_role(p_actor) is distinct from 'owner' then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if p_revision is null or p_revision < 0 or p_revision >= 2147483647
      or jsonb_typeof(p_changes) is distinct from 'object'
      or jsonb_typeof(p_changes->'books') is distinct from 'array'
      or jsonb_typeof(p_changes->'series') is distinct from 'array'
      or jsonb_typeof(p_changes->'deletedBookIds') is distinct from 'array'
      or jsonb_typeof(p_changes->'deletedSeriesIds') is distinct from 'array'
      or octet_length(p_changes::text) > 8000000 then
    raise exception 'Invalid library update' using errcode = '22023';
  end if;

  write_digest := sha256(convert_to(p_changes::text, 'UTF8'));
  if p_revision = 0 then
    insert into public.hub_inkfox_revisions(owner_id, revision, last_write_digest)
      values (p_actor, 1, write_digest)
      on conflict (owner_id) do nothing
      returning revision into result;
  else
    update public.hub_inkfox_revisions
      set revision = revision + 1, last_write_digest = write_digest
      where owner_id = p_actor and revision = p_revision
      returning revision into result;
  end if;

  if result is null then
    -- A retry after a lost response succeeds only for the identical committed write.
    select revision into result from public.hub_inkfox_revisions
      where owner_id = p_actor and revision = p_revision + 1 and last_write_digest = write_digest;
    if result is not null then return result; end if;
    raise exception 'Library revision changed' using errcode = 'PT409';
  end if;

  delete from public.hub_inkfox_documents where owner_id = p_actor and (
    (kind = 'book' and id in (select value::uuid from jsonb_array_elements_text(p_changes->'deletedBookIds')))
    or (kind = 'series' and id in (select value::uuid from jsonb_array_elements_text(p_changes->'deletedSeriesIds')))
  );

  insert into public.hub_inkfox_documents(owner_id, kind, id, document)
    select p_actor, 'book', (value->>'id')::uuid, value from jsonb_array_elements(p_changes->'books')
    union all
    select p_actor, 'series', (value->>'id')::uuid, value from jsonb_array_elements(p_changes->'series')
    on conflict (owner_id, kind, id) do update set document = excluded.document;

  if exists (
    select 1 from public.hub_inkfox_documents b
      where b.owner_id = p_actor and b.kind = 'book' and b.document->>'seriesId' is not null
        and not exists (
          select 1 from public.hub_inkfox_documents s
            where s.owner_id = p_actor and s.kind = 'series' and s.id = (b.document->>'seriesId')::uuid
        )
  ) then
    raise exception 'A saved book must be linked to an existing series' using errcode = '22023';
  end if;
  if (select count(*) from public.hub_inkfox_documents where owner_id = p_actor and kind = 'book') > 150
      or (select count(*) from public.hub_inkfox_documents where owner_id = p_actor and kind = 'series') > 100 then
    raise exception 'The library contains more than 150 books or 100 series' using errcode = '22023';
  end if;
  return result;
end;
$function$;
