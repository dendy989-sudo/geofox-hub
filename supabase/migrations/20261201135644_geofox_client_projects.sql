-- Geofox client portal. Existing staff, personal finance, and app data remain private.
-- All client access is mediated by verified Next.js server endpoints. No browser table grants.
begin;
set local lock_timeout = '5s';

create schema if not exists geofox_projects_private;
revoke all on schema geofox_projects_private from public, anon, authenticated;
grant usage on schema geofox_projects_private to service_role;

create table if not exists public.hub_portal_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Client' check (char_length(display_name) between 1 and 100),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);
comment on table public.hub_portal_accounts is 'Profile only. Creating an account never grants staff, app, or customer access.';

create table if not exists public.hub_portal_app_grants (
  user_id uuid not null references auth.users(id) on delete cascade,
  app_slug text not null check (app_slug in ('projects')),
  active boolean not null default true,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(user_id, app_slug)
);

create table if not exists public.hub_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 160),
  company text not null default '' check (char_length(company) <= 160),
  email text not null check (char_length(email) between 5 and 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  status text not null default 'active' check (status in ('active','archived')),
  internal_notes text not null default '' check (char_length(internal_notes) <= 12000),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists hub_clients_email on public.hub_clients(lower(email));
create index if not exists hub_clients_created_by on public.hub_clients(created_by);

create table if not exists public.hub_client_members (
  client_id uuid not null references public.hub_clients(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  active boolean not null default true,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(client_id,user_id)
);
create index if not exists hub_client_members_user on public.hub_client_members(user_id,active);
create index if not exists hub_client_members_granted_by on public.hub_client_members(granted_by);

create table if not exists public.hub_client_invites (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.hub_clients(id) on delete cascade,
  email text not null check (email = lower(trim(email)) and char_length(email) between 5 and 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  active boolean not null default true,
  invited_by uuid references auth.users(id) on delete set null,
  claimed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  claimed_at timestamptz,
  unique(client_id,email)
);
create index if not exists hub_client_invites_email_pending on public.hub_client_invites(email) where active and claimed_by is null;
create index if not exists hub_client_invites_invited_by on public.hub_client_invites(invited_by);
create index if not exists hub_client_invites_claimed_by on public.hub_client_invites(claimed_by);

create table if not exists public.hub_projects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.hub_clients(id),
  source_ticket_id uuid unique references public.hub_tickets(id) on delete set null,
  title text not null check (char_length(title) between 1 and 180),
  description text not null default '' check (char_length(description) <= 12000),
  status text not null default 'planned' check (status in ('planned','in_progress','awaiting_review','changes_requested','completed','on_hold')),
  due_date date,
  archived boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists hub_projects_client on public.hub_projects(client_id,updated_at desc);
create index if not exists hub_projects_created_by on public.hub_projects(created_by);

create table if not exists public.hub_project_messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.hub_projects(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  author_name text not null check (char_length(author_name) between 1 and 100),
  body text not null check (char_length(body) between 1 and 12000),
  internal boolean not null default false,
  request_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  unique(author_id,request_id)
);
create index if not exists hub_project_messages_project on public.hub_project_messages(project_id,created_at,id);

create table if not exists public.hub_project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.hub_projects(id) on delete cascade,
  uploader_id uuid references auth.users(id) on delete set null,
  name text not null check (char_length(name) between 1 and 200),
  storage_path text not null unique check (char_length(storage_path) <= 600 and storage_path not like '%..%'),
  content_type text not null check (char_length(content_type) between 1 and 160),
  size bigint not null check (size between 1 and 52428800),
  internal boolean not null default false,
  kind text not null default 'file' check (kind in ('file','deliverable')),
  state text not null default 'pending' check (state in ('pending','ready')),
  review_status text not null default 'pending' check (review_status in ('pending','approved','changes_requested')),
  review_note text not null default '' check (char_length(review_note) <= 6000),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(storage_path like project_id::text || '/%'),
  check(not internal or kind = 'file'),
  check(kind = 'deliverable' or review_status = 'pending')
);
create index if not exists hub_project_files_project on public.hub_project_files(project_id,created_at desc);
create index if not exists hub_project_files_uploader on public.hub_project_files(uploader_id);
create index if not exists hub_project_files_reviewer on public.hub_project_files(reviewed_by);

create table if not exists public.hub_project_activity (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.hub_projects(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  type text not null check (char_length(type) between 1 and 60),
  summary text not null check (char_length(summary) between 1 and 500),
  internal boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists hub_project_activity_project on public.hub_project_activity(project_id,created_at desc);
create index if not exists hub_project_activity_actor on public.hub_project_activity(actor_id);

create table if not exists public.hub_project_reads (
  project_id uuid not null references public.hub_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key(project_id,user_id)
);
create index if not exists hub_project_reads_user on public.hub_project_reads(user_id);
create index if not exists hub_portal_app_grants_granted_by on public.hub_portal_app_grants(granted_by);

do $$
declare item text;
begin
  foreach item in array array['hub_portal_accounts','hub_portal_app_grants','hub_clients','hub_client_members','hub_client_invites','hub_projects','hub_project_messages','hub_project_files','hub_project_activity','hub_project_reads'] loop
    execute format('alter table public.%I enable row level security',item);
    execute format('revoke all on table public.%I from public,anon,authenticated',item);
    execute format('grant select,insert,update,delete on table public.%I to service_role',item);
  end loop;
end $$;

-- This narrow private helper is the only privileged read of Auth data.
-- It returns no credentials or metadata and is never callable by browser roles.
create or replace function geofox_projects_private.verified_email(p_user_id uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select lower(trim(u.email)) from auth.users u
  where u.id=p_user_id and u.email is not null and u.email_confirmed_at is not null
    and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now());
$$;
revoke all on function geofox_projects_private.verified_email(uuid) from public,anon,authenticated;
grant execute on function geofox_projects_private.verified_email(uuid) to service_role;

-- Used only when revoking access, so pending approvals can be cancelled even for a
-- presently unconfirmed or banned account. No secret/Auth metadata is returned.
create or replace function geofox_projects_private.account_email(p_user_id uuid)
returns text language sql stable security definer set search_path = ''
as $$ select lower(trim(u.email)) from auth.users u where u.id=p_user_id and u.email is not null; $$;
revoke all on function geofox_projects_private.account_email(uuid) from public,anon,authenticated;
grant execute on function geofox_projects_private.account_email(uuid) to service_role;

create or replace function public.hub_projects_is_owner(p_user_id uuid)
returns boolean language sql stable security invoker set search_path = ''
as $$
  select geofox_projects_private.verified_email(p_user_id) is not null
    and exists(select 1 from public.hub_staff where user_id=p_user_id and active and role='owner');
$$;
revoke all on function public.hub_projects_is_owner(uuid) from public,anon,authenticated;
grant execute on function public.hub_projects_is_owner(uuid) to service_role;

create or replace function public.hub_projects_can_access(p_user_id uuid,p_project_id uuid)
returns boolean language sql stable security invoker set search_path = ''
as $$
  select geofox_projects_private.verified_email(p_user_id) is not null and exists (
    select 1 from public.hub_projects p join public.hub_clients c on c.id=p.client_id
    where p.id=p_project_id and (
      public.hub_projects_is_owner(p_user_id)
      or (c.status='active'
        and exists(select 1 from public.hub_portal_app_grants g where g.user_id=p_user_id and g.app_slug='projects' and g.active)
        and exists(select 1 from public.hub_client_members m where m.client_id=p.client_id and m.user_id=p_user_id and m.active))
    )
  );
$$;
revoke all on function public.hub_projects_can_access(uuid,uuid) from public,anon,authenticated;
grant execute on function public.hub_projects_can_access(uuid,uuid) to service_role;

create or replace function public.hub_projects_claim_invites(p_user_id uuid)
returns integer language plpgsql security invoker set search_path = ''
as $$
declare confirmed_email text; invitation public.hub_client_invites; claims integer:=0;
begin
  confirmed_email:=geofox_projects_private.verified_email(p_user_id);
  if confirmed_email is null then raise exception 'Verified account required' using errcode='42501'; end if;
  -- Serialize claims and owner grant changes for this account.
  perform pg_advisory_xact_lock(hashtextextended('geofox-projects-user:'||p_user_id::text,0));
  for invitation in select i.* from public.hub_client_invites i join public.hub_clients c on c.id=i.client_id
    where i.email=confirmed_email and i.active and i.claimed_by is null and c.status='active'
    order by i.created_at,i.id for update of i loop
    insert into public.hub_client_members(client_id,user_id,active,granted_by)
      values(invitation.client_id,p_user_id,true,invitation.invited_by)
      on conflict(client_id,user_id) do update set active=true,granted_by=excluded.granted_by,updated_at=now();
    insert into public.hub_portal_app_grants(user_id,app_slug,active,granted_by)
      values(p_user_id,'projects',true,invitation.invited_by)
      on conflict(user_id,app_slug) do update set active=true,granted_by=excluded.granted_by,updated_at=now();
    update public.hub_client_invites set active=false,claimed_by=p_user_id,claimed_at=now(),updated_at=now() where id=invitation.id;
    insert into public.hub_audit_log(actor_id,app_slug,action,entity_type,entity_id,summary)
      values(p_user_id,'geofox-services','projects.invite_claimed','client',invitation.client_id::text,'Approved client invitation claimed by a verified account');
    claims:=claims+1;
  end loop;
  return claims;
end;
$$;
revoke all on function public.hub_projects_claim_invites(uuid) from public,anon,authenticated;
grant execute on function public.hub_projects_claim_invites(uuid) to service_role;

create or replace function public.hub_projects_set_member(p_actor_id uuid,p_client_id uuid,p_user_id uuid,p_active boolean)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare member_email text; remaining boolean;
begin
  if not public.hub_projects_is_owner(p_actor_id) then raise exception 'Owner access required' using errcode='42501'; end if;
  if p_active is null then raise exception 'Choose an access state' using errcode='22023'; end if;
  if not exists(select 1 from public.hub_clients where id=p_client_id and (not p_active or status='active')) then
    raise exception 'Client unavailable' using errcode='22023';
  end if;
  member_email:=geofox_projects_private.account_email(p_user_id);
  if p_active and geofox_projects_private.verified_email(p_user_id) is null then raise exception 'Verified client account required' using errcode='22023'; end if;
  if not exists(select 1 from public.hub_portal_accounts where user_id=p_user_id) then
    raise exception 'Client account unavailable' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('geofox-projects-user:'||p_user_id::text,0));
  insert into public.hub_client_members(client_id,user_id,active,granted_by)
    values(p_client_id,p_user_id,p_active,p_actor_id)
    on conflict(client_id,user_id) do update set active=excluded.active,granted_by=excluded.granted_by,updated_at=now();
  remaining:=exists(select 1 from public.hub_client_members m join public.hub_clients c on c.id=m.client_id
    where m.user_id=p_user_id and m.active and c.status='active');
  insert into public.hub_portal_app_grants(user_id,app_slug,active,granted_by)
    values(p_user_id,'projects',p_active or remaining,p_actor_id)
    on conflict(user_id,app_slug) do update set
      active=case when p_active then true when not remaining then false else public.hub_portal_app_grants.active end,
      granted_by=excluded.granted_by,updated_at=now();
  -- Consume or cancel any pending invite for this same client/account so a later login
  -- cannot undo an owner's explicit revocation.
  update public.hub_client_invites set active=false,
    claimed_by=case when p_active then p_user_id else claimed_by end,
    claimed_at=case when p_active then now() else claimed_at end,updated_at=now()
    where client_id=p_client_id and (claimed_by=p_user_id or email=member_email);
  insert into public.hub_audit_log(actor_id,app_slug,action,entity_type,entity_id,summary,metadata)
    values(p_actor_id,'geofox-services','projects.member_access','client',p_client_id::text,
      case when p_active then 'Client workspace access approved' else 'Client workspace access revoked' end,
      jsonb_build_object('userId',p_user_id,'active',p_active));
  return jsonb_build_object('client_id',p_client_id,'user_id',p_user_id,'active',p_active);
end;
$$;
revoke all on function public.hub_projects_set_member(uuid,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.hub_projects_set_member(uuid,uuid,uuid,boolean) to service_role;

create or replace function public.hub_projects_set_app_access(p_actor_id uuid,p_user_id uuid,p_active boolean)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare target_email text;
begin
  if not public.hub_projects_is_owner(p_actor_id) then raise exception 'Owner access required' using errcode='42501'; end if;
  if p_active is null then raise exception 'Choose an access state' using errcode='22023'; end if;
  if not exists(select 1 from public.hub_portal_accounts where user_id=p_user_id) then
    raise exception 'Client account unavailable' using errcode='22023';
  end if;
  if p_active and geofox_projects_private.verified_email(p_user_id) is null then
    raise exception 'Verified client account required' using errcode='22023';
  end if;
  target_email:=geofox_projects_private.account_email(p_user_id);
  perform pg_advisory_xact_lock(hashtextextended('geofox-projects-user:'||p_user_id::text,0));
  insert into public.hub_portal_app_grants(user_id,app_slug,active,granted_by)
    values(p_user_id,'projects',p_active,p_actor_id)
    on conflict(user_id,app_slug) do update set active=excluded.active,granted_by=excluded.granted_by,updated_at=now();
  if not p_active then
    update public.hub_client_invites set active=false,updated_at=now()
      where active and claimed_by is null and email=target_email;
  end if;
  insert into public.hub_audit_log(actor_id,app_slug,action,entity_type,entity_id,summary,metadata)
    values(p_actor_id,'geofox-services','projects.app_access','account',p_user_id::text,
      case when p_active then 'Projects app access approved' else 'Projects app access revoked' end,
      jsonb_build_object('active',p_active));
  return jsonb_build_object('user_id',p_user_id,'active',p_active);
end;
$$;
revoke all on function public.hub_projects_set_app_access(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.hub_projects_set_app_access(uuid,uuid,boolean) to service_role;

create or replace function public.hub_projects_convert_inquiry(
  p_actor_id uuid,p_ticket_id uuid,p_title text,p_description text default '',p_client_id uuid default null
)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare inquiry public.hub_tickets; project public.hub_projects; client public.hub_clients;
  opening_body text; client_name text; client_company text;
begin
  if not public.hub_projects_is_owner(p_actor_id) then raise exception 'Owner access required' using errcode='42501'; end if;
  select * into inquiry from public.hub_tickets where id=p_ticket_id and app_slug='geofox-services' for update;
  if not found then raise exception 'Project inquiry unavailable' using errcode='P0200'; end if;
  select * into project from public.hub_projects where source_ticket_id=p_ticket_id;
  if found then return jsonb_build_object('client_id',project.client_id,'project_id',project.id,'replayed',true); end if;
  if p_title is null or char_length(trim(p_title)) not between 1 and 180 or char_length(coalesce(p_description,''))>12000 then
    raise exception 'Check project details' using errcode='22023';
  end if;
  select body into opening_body from public.hub_ticket_messages where ticket_id=p_ticket_id and not internal and author_id is null
    order by created_at,id limit 1;
  if p_client_id is not null then
    select * into client from public.hub_clients where id=p_client_id and status='active' for update;
    if not found then raise exception 'Client unavailable' using errcode='22023'; end if;
  else
    perform pg_advisory_xact_lock(hashtextextended('geofox-client-email:'||lower(inquiry.email),0));
    select * into client from public.hub_clients where lower(email)=lower(inquiry.email) and status='active' order by created_at,id limit 1 for update;
    if not found then
      client_name:=left(coalesce(nullif(trim(substring(opening_body from '(?m)^Name: ([^\r\n]+)')),''),inquiry.email),160);
      client_company:=left(coalesce(nullif(trim(substring(opening_body from '(?m)^Company or organization: ([^\r\n]+)')),'Not provided'),''),160);
      insert into public.hub_clients(name,company,email,created_by)
        values(client_name,client_company,lower(inquiry.email),p_actor_id) returning * into client;
    end if;
  end if;
  insert into public.hub_projects(client_id,source_ticket_id,title,description,created_by)
    values(client.id,inquiry.id,trim(p_title),trim(coalesce(p_description,'')),p_actor_id) returning * into project;
  if opening_body is not null then
    insert into public.hub_project_messages(project_id,author_id,author_name,body,internal)
      values(project.id,null,'Client',opening_body,false);
  end if;
  insert into public.hub_project_activity(project_id,actor_id,type,summary)
    values(project.id,p_actor_id,'project.created','Project workspace created');
  update public.hub_tickets set status='resolved',updated_at=now() where id=inquiry.id;
  insert into public.hub_audit_log(actor_id,app_slug,action,entity_type,entity_id,summary,metadata)
    values(p_actor_id,'geofox-services','projects.inquiry_converted','project',project.id::text,
      'Project inquiry converted into a client workspace',jsonb_build_object('ticketId',inquiry.id,'clientId',client.id));
  return jsonb_build_object('client_id',client.id,'project_id',project.id,'replayed',false);
end;
$$;
revoke all on function public.hub_projects_convert_inquiry(uuid,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.hub_projects_convert_inquiry(uuid,uuid,text,text,uuid) to service_role;

-- A send and its notification activity commit together. Both current access and
-- immutable retry payloads are rechecked inside this service-only transaction.
create or replace function public.hub_projects_add_message(
  p_actor_id uuid,p_project_id uuid,p_body text,p_internal boolean,p_request_id uuid
)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare project public.hub_projects; message public.hub_project_messages; display_name text; clean_body text;
begin
  if p_request_id is null or p_internal is null or p_body is null or char_length(trim(p_body)) not between 1 and 12000 then
    raise exception 'Check message details' using errcode='22023';
  end if;
  clean_body:=trim(p_body);
  perform pg_advisory_xact_lock(hashtextextended('geofox-projects-user:'||p_actor_id::text,0));
  perform pg_advisory_xact_lock(hashtextextended('geofox-projects-message:'||p_actor_id::text||':'||p_request_id::text,0));
  if not public.hub_projects_can_access(p_actor_id,p_project_id) or (p_internal and not public.hub_projects_is_owner(p_actor_id)) then
    raise exception 'Project access required' using errcode='42501';
  end if;
  select * into project from public.hub_projects where id=p_project_id for update;
  if not found then raise exception 'Project unavailable' using errcode='P0200'; end if;
  if project.archived then raise exception 'Project is archived' using errcode='P0201'; end if;
  select * into message from public.hub_project_messages where author_id=p_actor_id and request_id=p_request_id;
  if found then
    if message.project_id<>p_project_id or message.body<>clean_body or message.internal<>p_internal then
      raise exception 'Message retry payload differs' using errcode='23505';
    end if;
    return to_jsonb(message)||jsonb_build_object('replayed',true);
  end if;
  if public.hub_projects_is_owner(p_actor_id) then
    select s.display_name into display_name from public.hub_staff s where s.user_id=p_actor_id;
  else
    select a.display_name into display_name from public.hub_portal_accounts a where a.user_id=p_actor_id;
  end if;
  display_name:=coalesce(nullif(trim(display_name),''),'Client');
  insert into public.hub_project_messages(project_id,author_id,author_name,body,internal,request_id)
    values(p_project_id,p_actor_id,display_name,clean_body,p_internal,p_request_id) returning * into message;
  insert into public.hub_project_activity(project_id,actor_id,type,summary,internal)
    values(p_project_id,p_actor_id,case when p_internal then 'internal_note' else 'message' end,
      case when p_internal then 'An internal note was added.' else display_name||' added a message.' end,p_internal);
  update public.hub_projects set updated_at=now() where id=p_project_id;
  return to_jsonb(message)||jsonb_build_object('replayed',false);
end;
$$;
revoke all on function public.hub_projects_add_message(uuid,uuid,text,boolean,uuid) from public,anon,authenticated;
grant execute on function public.hub_projects_add_message(uuid,uuid,text,boolean,uuid) to service_role;

-- Deliverable review, full conversation feedback, activity and project state are
-- saved atomically. Matching retries are a no-op; later changed reviews are kept.
create or replace function public.hub_projects_review_file(p_actor_id uuid,p_file_id uuid,p_status text,p_note text)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare file public.hub_project_files; project public.hub_projects; display_name text; clean_note text; feedback text;
begin
  clean_note:=trim(coalesce(p_note,''));
  if p_status is null or p_status not in ('approved','changes_requested') or char_length(clean_note)>4000
    or (p_status='changes_requested' and clean_note='') then
    raise exception 'Check review details' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('geofox-projects-user:'||p_actor_id::text,0));
  if public.hub_projects_is_owner(p_actor_id) then raise exception 'Client review required' using errcode='42501'; end if;
  select * into file from public.hub_project_files where id=p_file_id and deleted_at is null for update;
  if not found or not public.hub_projects_can_access(p_actor_id,file.project_id) then
    raise exception 'Project file unavailable' using errcode='42501';
  end if;
  select * into project from public.hub_projects where id=file.project_id for update;
  if project.archived then raise exception 'Project is archived' using errcode='P0201'; end if;
  if file.state<>'ready' or file.kind<>'deliverable' or file.internal then
    raise exception 'Shared deliverable required' using errcode='22023';
  end if;
  if file.reviewed_by=p_actor_id and file.review_status=p_status and file.review_note=clean_note then return to_jsonb(file); end if;
  select a.display_name into display_name from public.hub_portal_accounts a where a.user_id=p_actor_id;
  display_name:=coalesce(nullif(trim(display_name),''),'Client');
  update public.hub_project_files set review_status=p_status,review_note=clean_note,reviewed_by=p_actor_id,reviewed_at=now()
    where id=p_file_id returning * into file;
  feedback:='Review of '||file.name||E'\n\n'||case when p_status='approved' then 'Approved' else 'Changes requested' end||
    case when clean_note<>'' then E'\n\n'||clean_note else '' end;
  insert into public.hub_project_messages(project_id,author_id,author_name,body,internal)
    values(file.project_id,p_actor_id,display_name,feedback,false);
  insert into public.hub_project_activity(project_id,actor_id,type,summary,internal)
    values(file.project_id,p_actor_id,'review',left(display_name||case when p_status='approved' then ' approved ' else ' requested changes to ' end||file.name||'.',500),false);
  update public.hub_projects set status=case when p_status='changes_requested' then 'changes_requested' else status end,updated_at=now()
    where id=file.project_id;
  return to_jsonb(file);
end;
$$;
revoke all on function public.hub_projects_review_file(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.hub_projects_review_file(uuid,uuid,text,text) to service_role;

create or replace function geofox_projects_private.touch_updated_at()
returns trigger language plpgsql security invoker set search_path = ''
as $$ begin new.updated_at:=now(); return new; end; $$;
revoke all on function geofox_projects_private.touch_updated_at() from public,anon,authenticated;
grant execute on function geofox_projects_private.touch_updated_at() to service_role;
do $$
declare item text;
begin
  foreach item in array array['hub_portal_app_grants','hub_clients','hub_client_members','hub_client_invites','hub_projects','hub_project_files'] loop
    execute format('drop trigger if exists geofox_projects_updated_at on public.%I',item);
    execute format('create trigger geofox_projects_updated_at before update on public.%I for each row execute function geofox_projects_private.touch_updated_at()',item);
  end loop;
end $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('hub-projects','hub-projects',false,52428800,array[
  'image/jpeg','image/png','image/webp','image/gif','video/mp4','video/quicktime','video/webm',
  'application/pdf','application/zip','application/x-zip-compressed','text/plain','text/csv',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation'
]) on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
-- A restrictive rule protects this bucket even if an older unrelated bucket has a broad policy.
drop policy if exists hub_projects_no_browser_access on storage.objects;
create policy hub_projects_no_browser_access on storage.objects as restrictive for all to anon,authenticated
  using(bucket_id<>'hub-projects') with check(bucket_id<>'hub-projects');

commit;
