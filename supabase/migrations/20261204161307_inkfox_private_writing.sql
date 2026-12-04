begin;
set local lock_timeout = '10s';

create table if not exists public.hub_inkfox_revisions (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null check (revision >= 0),
  last_write_digest bytea
);

create table if not exists public.hub_inkfox_documents (
  owner_id uuid not null references public.hub_inkfox_revisions(owner_id) on delete cascade,
  kind text not null check (kind in ('book', 'series')),
  id uuid not null,
  document jsonb not null check (
    jsonb_typeof(document) = 'object'
    and lower(document->>'id') is not distinct from id::text
    and octet_length(document::text) <= 8000000
  ),
  created_at timestamptz not null default clock_timestamp(),
  primary key (owner_id, kind, id)
);

alter table public.hub_inkfox_revisions enable row level security;
alter table public.hub_inkfox_documents enable row level security;
revoke all on public.hub_inkfox_revisions, public.hub_inkfox_documents from public, anon, authenticated;
grant select, insert, update on public.hub_inkfox_revisions to service_role;
grant select, insert, update, delete on public.hub_inkfox_documents to service_role;

create or replace function public.hub_inkfox_load(p_actor uuid)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $$
declare library jsonb;
begin
  if public.hub_workspace_role(p_actor) is distinct from 'owner' then
    raise exception 'Owner access required' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'books', coalesce(jsonb_agg(document order by created_at, id) filter (where kind = 'book'), '[]'::jsonb),
    'series', coalesce(jsonb_agg(document order by created_at, id) filter (where kind = 'series'), '[]'::jsonb)
  ) into library from public.hub_inkfox_documents where owner_id = p_actor;

  return jsonb_build_object(
    'revision', coalesce((select revision from public.hub_inkfox_revisions where owner_id = p_actor), 0),
    'library', library
  );
end;
$$;

create or replace function public.hub_inkfox_manifest(p_actor uuid)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $$
begin
  if public.hub_workspace_role(p_actor) is distinct from 'owner' then
    raise exception 'Owner access required' using errcode = '42501';
  end if;

  return (select jsonb_build_object(
    'revision', coalesce((select revision from public.hub_inkfox_revisions where owner_id = p_actor), 0),
    'bookIds', coalesce(jsonb_agg(id order by created_at, id) filter (where kind = 'book'), '[]'::jsonb),
    'seriesIds', coalesce(jsonb_agg(id order by created_at, id) filter (where kind = 'series'), '[]'::jsonb)
  ) from public.hub_inkfox_documents where owner_id = p_actor);
end;
$$;

create or replace function public.hub_inkfox_document(p_actor uuid, p_revision integer, p_kind text, p_id uuid)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $$
declare result jsonb;
begin
  if public.hub_workspace_role(p_actor) is distinct from 'owner' then
    raise exception 'Owner access required' using errcode = '42501';
  end if;

  if coalesce((select revision from public.hub_inkfox_revisions where owner_id = p_actor), 0) is distinct from p_revision then
    raise exception 'Library revision changed' using errcode = '40001';
  end if;
  select document into result from public.hub_inkfox_documents
    where owner_id = p_actor and kind = p_kind and id = p_id;
  if result is null then
    raise exception 'Document not found' using errcode = 'P0002';
  end if;
  return result;
end;
$$;

create or replace function public.hub_inkfox_save(p_actor uuid, p_revision integer, p_changes jsonb)
returns integer language plpgsql security invoker set search_path = ''
as $$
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
    raise exception 'Library revision changed' using errcode = '40001';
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
$$;

revoke all on function public.hub_inkfox_load(uuid), public.hub_inkfox_manifest(uuid),
  public.hub_inkfox_document(uuid, integer, text, uuid), public.hub_inkfox_save(uuid, integer, jsonb)
  from public, anon, authenticated;
grant execute on function public.hub_inkfox_load(uuid), public.hub_inkfox_manifest(uuid),
  public.hub_inkfox_document(uuid, integer, text, uuid), public.hub_inkfox_save(uuid, integer, jsonb)
  to service_role;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
  values ('hub-inkfox', 'hub-inkfox', false, 3145728, array['image/jpeg','image/png','image/webp','image/gif'])
  on conflict (id) do update set
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Protect Inkfox files when unrelated buckets already use broader policies.
drop policy if exists hub_inkfox_no_browser_access on storage.objects;
create policy hub_inkfox_no_browser_access on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id <> 'hub-inkfox') with check (bucket_id <> 'hub-inkfox');

commit;
