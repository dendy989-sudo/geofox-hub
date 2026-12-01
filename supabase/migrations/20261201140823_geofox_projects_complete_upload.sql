-- Finalize a verified Storage upload and its delivery activity in one transaction.
-- The server supplies the size/type observed from Storage.info, never form input.
begin;
set local lock_timeout = '5s';

create or replace function public.hub_projects_complete_upload(
  p_actor_id uuid,p_file_id uuid,p_size bigint,p_content_type text
)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare file public.hub_project_files; project public.hub_projects; display_name text; is_owner boolean;
begin
  if p_size is null or p_size not between 1 and 52428800 or p_content_type is null then
    raise exception 'Check uploaded file metadata' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('geofox-projects-user:'||p_actor_id::text,0));
  select * into file from public.hub_project_files where id=p_file_id and deleted_at is null for update;
  if not found or file.uploader_id is distinct from p_actor_id or not public.hub_projects_can_access(p_actor_id,file.project_id) then
    raise exception 'Upload access required' using errcode='42501';
  end if;
  is_owner:=public.hub_projects_is_owner(p_actor_id);
  if (file.internal or file.kind='deliverable') and not is_owner then
    raise exception 'Owner publication required' using errcode='42501';
  end if;
  select * into project from public.hub_projects where id=file.project_id for update;
  if project.archived then raise exception 'Project is archived' using errcode='P0201'; end if;
  if file.size<>p_size or file.content_type<>p_content_type then
    raise exception 'Uploaded file does not match its declared metadata' using errcode='22023';
  end if;
  if file.state='ready' then return to_jsonb(file); end if;
  if is_owner then
    select s.display_name into display_name from public.hub_staff s where s.user_id=p_actor_id;
  else
    select a.display_name into display_name from public.hub_portal_accounts a where a.user_id=p_actor_id;
  end if;
  display_name:=coalesce(nullif(trim(display_name),''),'Client');
  update public.hub_project_files set state='ready' where id=p_file_id returning * into file;
  insert into public.hub_project_activity(project_id,actor_id,type,summary,internal)
    values(file.project_id,p_actor_id,case when file.kind='deliverable' then 'deliverable' else 'file' end,
      left(case when file.kind='deliverable' then 'A deliverable is ready for review: '||file.name
        else display_name||' shared '||file.name||'.' end,500),file.internal);
  update public.hub_projects set updated_at=now(),
    status=case when file.kind='deliverable' and not file.internal then 'awaiting_review' else status end
    where id=file.project_id;
  return to_jsonb(file);
end;
$$;
revoke all on function public.hub_projects_complete_upload(uuid,uuid,bigint,text) from public,anon,authenticated;
grant execute on function public.hub_projects_complete_upload(uuid,uuid,bigint,text) to service_role;

commit;
