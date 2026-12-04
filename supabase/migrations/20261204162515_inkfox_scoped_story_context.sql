begin;
set local lock_timeout = '10s';

create or replace function public.hub_inkfox_load_scope(p_actor uuid, p_book uuid, p_scope text)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $$
declare
  library jsonb;
  selected_series uuid;
begin
  if public.hub_workspace_role(p_actor) is distinct from 'owner' then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if p_book is null or p_scope is null or p_scope not in ('book', 'series') then
    raise exception 'Invalid story scope' using errcode = '22023';
  end if;

  select (document->>'seriesId')::uuid into selected_series from public.hub_inkfox_documents
    where owner_id = p_actor and kind = 'book' and id = p_book;

  select jsonb_build_object(
    'books', coalesce(jsonb_agg(document order by created_at, id) filter (where kind = 'book'), '[]'::jsonb),
    'series', coalesce(jsonb_agg(document order by created_at, id) filter (where kind = 'series'), '[]'::jsonb)
  ) into library from public.hub_inkfox_documents where owner_id = p_actor and (
    (kind = 'book' and (id = p_book or (p_scope = 'series' and (document->>'seriesId')::uuid = selected_series)))
    or (kind = 'series' and id = selected_series)
  );

  return jsonb_build_object(
    'revision', coalesce((select revision from public.hub_inkfox_revisions where owner_id = p_actor), 0),
    'library', library
  );
end;
$$;

revoke all on function public.hub_inkfox_load_scope(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.hub_inkfox_load_scope(uuid, uuid, text) to service_role;

commit;
