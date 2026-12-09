import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { databaseError, getHubContext, getHubService, HubError } from "@/lib/hub/server";
import { RequestError } from "@/lib/security/http";
import { PROJECT_STATUS_LABELS, type ClientInvite, type PortalAccount, type PortalContext, type ProjectActivity, type ProjectBootstrap, type ProjectClient, type ProjectDetail, type ProjectFile, type ProjectInquiry, type ProjectMessage, type ProjectSummary, type ProjectUpload } from "./types";
import { projectBoolean, projectChoice, projectDate, projectEmail, projectId, projectText, requireClientAccess, requireProjectOwner, requireProjectsAccess, validatedProjectStatus, validateProjectUpload } from "./validation";

type Row = Record<string, any>;
const BUCKET = "hub-projects";
const PROJECT_COLUMNS = "id,client_id,source_ticket_id,title,description,status,due_date,archived,created_by,created_at,updated_at";
const CLIENT_COLUMNS = "id,name,company,email,status,internal_notes,created_at,updated_at";
const MESSAGE_COLUMNS = "id,project_id,author_id,author_name,body,internal,created_at,request_id";
const FILE_COLUMNS = "id,project_id,uploader_id,name,storage_path,content_type,size,internal,kind,state,review_status,review_note,reviewed_by,reviewed_at,created_at,deleted_at";

function failure(error: { code?: string } | null): never {
  if (error?.code === "23505") throw new HubError(409, "RECORD_EXISTS", "This record already exists. Refresh to see the saved result.");
  if (["P0002", "P0200"].includes(error?.code || "")) throw new HubError(404, "NOT_FOUND", "This record is no longer available.");
  if (error?.code === "P0201") throw new HubError(409, "PROJECT_ARCHIVED", "Reopen this project before making changes.");
  if (["23503", "23502", "22007", "22008"].includes(error?.code || "")) throw new HubError(400, "INVALID_INPUT", "Check the selected account, client, and dates.");
  return databaseError(error, "The project workspace could not load or save this change. Please try again.");
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await getHubService().rpc(name, args);
  if (error) failure(error);
  return data as T;
}

async function reserve(context: PortalContext, action: string, limit = 120, seconds = 60) {
  const hash = createHash("sha256").update(`projects:${action}:${context.user.id}`).digest("hex");
  if (!await rpc<boolean>("hub_reserve_rate_limit", { p_key_hash: hash, p_window_seconds: seconds, p_limit: limit })) throw new HubError(429, "RATE_LIMITED", "Please wait a moment before making another change.");
}

/** Identity, staff roles, and client grants always come from verified server state. */
export async function getPortalContext(): Promise<PortalContext> {
  const auth = await createSupabaseServerClient();
  if (!auth) throw new HubError(503, "AUTH_UNAVAILABLE", "Account sign-in is temporarily unavailable.");
  const { data, error } = await auth.auth.getUser();
  if (error || !data.user) throw new HubError(401, "AUTH_REQUIRED", "Sign in to open your Geofox Hub.");
  const user = data.user;
  if (!user.email || !user.email_confirmed_at) throw new HubError(403, "EMAIL_NOT_VERIFIED", "Verify your email address to open your Hub.");
  if ((user as typeof user & { banned_until?: string }).banned_until && Date.parse((user as typeof user & { banned_until: string }).banned_until) > Date.now()) throw new HubError(403, "ACCESS_DISABLED", "Access to this account is disabled.");
  const assurance = await auth.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance.error) throw new HubError(503, "AUTH_UNAVAILABLE", "Your session could not be verified. Sign in again.");
  if (assurance.data.nextLevel === "aal2" && assurance.data.currentLevel !== "aal2") throw new HubError(403, "MFA_REQUIRED", "Complete your two-step verification.");

  const service = getHubService();
  const staffResult = await service.from("hub_staff").select("active,role").eq("user_id", user.id).maybeSingle();
  if (staffResult.error) failure(staffResult.error);
  const staff = staffResult.data?.active ? await getHubContext() : null;
  const rawDisplayName = (typeof user.user_metadata?.display_name === "string" ? user.user_metadata.display_name.trim() : "") || staff?.staff.displayName || user.email.split("@")[0];
  // This is display-only, user-editable metadata. Normalize it without blocking
  // an otherwise valid account from opening the Hub.
  const displayName = rawDisplayName.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "Client";
  const accountResult = await service.from("hub_portal_accounts").upsert({ user_id: user.id, display_name: displayName, last_seen_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (accountResult.error) failure(accountResult.error);
  // The SQL transaction reads the verified address from auth.users itself.
  await rpc<number>("hub_projects_claim_invites", { p_user_id: user.id });
  const [grants, members] = await Promise.all([
    service.from("hub_portal_app_grants").select("active").eq("user_id", user.id).eq("app_slug", "projects").maybeSingle(),
    service.from("hub_client_members").select("client_id").eq("user_id", user.id).eq("active", true),
  ]);
  if (grants.error) failure(grants.error);
  if (members.error) failure(members.error);
  let clientIds = (members.data || []).map(row => row.client_id as string);
  if (clientIds.length) {
    const clients = await service.from("hub_clients").select("id").in("id", clientIds).eq("status", "active");
    if (clients.error) failure(clients.error);
    clientIds = (clients.data || []).map(row => row.id as string);
  }
  const isOwner = staff?.staff.role === "owner";
  const projectsAccess = isOwner || grants.data?.active === true;
  const apps: PortalContext["apps"] = [];
  if (projectsAccess) apps.push({ slug: "projects", name: "Projects", description: isOwner ? "Inquiries, clients, and every project in one place." : "Your projects, conversations, and files for review.", href: "/projects", icon: "layers" });
  if (staff) apps.push({ slug: "company", name: "Company workspace", description: "Your approved Geofox tools and app operations.", href: "/admin", icon: "grid" });
  if (isOwner) {
    apps.push({ slug: "inkfox", name: "Inkfox", description: "Write books, build story worlds, and keep your series in one private studio.", href: "/hub/books", icon: "book" });
    const finance = await service.from("finance_access").select("user_id").eq("user_id", user.id).eq("active", true).maybeSingle();
    if (!finance.error && finance.data) apps.push({ slug: "personal", name: "Personal apps", description: "Your private Finance and Taxes workspaces.", href: "/apps", icon: "wallet" });
  }
  return { user: { id: user.id, email: user.email, displayName }, isOwner, isStaff: Boolean(staff), projectsAccess, clientIds, apps };
}

function toClient(row: Row, owner: boolean): ProjectClient {
  return { id: row.id, name: row.name, company: row.company, email: row.email, status: row.status, ...(owner ? { internalNotes: row.internal_notes } : {}), createdAt: row.created_at, updatedAt: row.updated_at };
}
function toProject(row: Row, clientName = "", owner = false, unreadCount = 0): ProjectSummary {
  return { id: row.id, clientId: row.client_id, clientName, title: row.title, description: row.description, status: row.status, dueDate: row.due_date, archived: row.archived, createdAt: row.created_at, updatedAt: row.updated_at, unreadCount, ...(owner ? { sourceTicketId: row.source_ticket_id } : {}) };
}
function toMessage(row: Row): ProjectMessage { return { id: row.id, projectId: row.project_id, authorId: row.author_id, authorName: row.author_name, body: row.body, internal: row.internal, createdAt: row.created_at }; }
function toFile(row: Row): ProjectFile { return { id: row.id, projectId: row.project_id, uploaderId: row.uploader_id, name: row.name, contentType: row.content_type, size: Number(row.size), internal: row.internal, kind: row.kind, reviewStatus: row.review_status, reviewNote: row.review_note, reviewedBy: row.reviewed_by, reviewedAt: row.reviewed_at, createdAt: row.created_at }; }
function toActivity(row: Row): ProjectActivity { return { id: row.id, projectId: row.project_id, actorId: row.actor_id, type: row.type, summary: row.summary, internal: row.internal, createdAt: row.created_at }; }
function toInvite(row: Row): ClientInvite { return { id: row.id, clientId: row.client_id, email: row.email, active: row.active, claimedBy: row.claimed_by, createdAt: row.created_at }; }

async function clientRow(context: PortalContext, id: unknown, allowArchived = false): Promise<Row> {
  const normalized = projectId(id);
  requireClientAccess(context, normalized);
  const { data, error } = await getHubService().from("hub_clients").select(CLIENT_COLUMNS).eq("id", normalized).maybeSingle();
  if (error) failure(error);
  if (!data || (!context.isOwner && data.status !== "active") || (!allowArchived && data.status !== "active")) throw new HubError(404, "CLIENT_NOT_FOUND", "This client is not available. Restore an archived client before adding work.");
  return data;
}

async function projectRow(context: PortalContext, id: unknown): Promise<Row> {
  requireProjectsAccess(context);
  const { data, error } = await getHubService().from("hub_projects").select(PROJECT_COLUMNS).eq("id", projectId(id)).maybeSingle();
  if (error) failure(error);
  if (!data) throw new HubError(404, "PROJECT_NOT_FOUND", "This project is not available to your account.");
  requireClientAccess(context, data.client_id);
  return data;
}

async function activity(context: PortalContext, project: string, type: string, summary: string, internal = false, required = true) {
  try {
    const { error } = await getHubService().from("hub_project_activity").insert({ project_id: project, actor_id: context.user.id, type, summary, internal });
    if (error && required) failure(error);
    if (error) console.warn("Project saved; activity could not be recorded", { code: error.code });
  } catch (error) {
    if (required) throw error;
    console.warn("Project saved; activity could not be recorded");
  }
}

async function audit(context: PortalContext, action: string, id: string) {
  try {
    const { error } = await getHubService().from("hub_audit_log").insert({ actor_id: context.user.id, app_slug: "geofox-services", action, entity_type: "client_project", entity_id: id, summary: "Client project workspace updated." });
    if (error) console.warn("Project change saved; audit entry unavailable", { code: error.code });
  } catch { console.warn("Project change saved; audit entry unavailable"); }
}

function messageCursor(value?: string | null): { createdAt: string; id: string } | null {
  if (!value) return null;
  try {
    if (value.length > 300 || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error();
    const parsed: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (!Array.isArray(parsed) || parsed.length !== 2 || typeof parsed[0] !== "string" || typeof parsed[1] !== "string") throw new Error();
    const [createdAt, cursorId] = parsed;
    // This timestamp is interpolated into PostgREST's bounded OR expression.
    // Accept only an ISO timestamp and a UUID, never arbitrary filter syntax.
    if (!/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(createdAt) || !Number.isFinite(Date.parse(createdAt))) throw new Error();
    return { createdAt, id: projectId(cursorId) };
  } catch { throw new RequestError(400, "INVALID_CURSOR", "This conversation link is no longer valid. Refresh the project and try again."); }
}

export async function projectBootstrap(context: PortalContext): Promise<ProjectBootstrap> {
  requireProjectsAccess(context);
  const service = getHubService();
  let projectQuery = service.from("hub_projects").select(PROJECT_COLUMNS).order("updated_at", { ascending: false }).limit(500);
  let clientQuery = service.from("hub_clients").select(CLIENT_COLUMNS).order("name").limit(500);
  if (!context.isOwner) {
    const ids = context.clientIds.length ? context.clientIds : ["00000000-0000-4000-8000-000000000000"];
    projectQuery = projectQuery.in("client_id", ids);
    clientQuery = clientQuery.in("id", ids);
  }
  const [projectsResult, clientsResult] = await Promise.all([projectQuery, clientQuery]);
  if (projectsResult.error) failure(projectsResult.error);
  if (clientsResult.error) failure(clientsResult.error);
  const clients = (clientsResult.data || []).map(row => toClient(row, context.isOwner));
  const projects = (projectsResult.data || []).map(row => toProject(row, clients.find(client => client.id === row.client_id)?.name, context.isOwner));
  if (projects.length) {
    const projectIds = projects.map(project => project.id);
    let activityQuery = service.from("hub_project_activity").select("project_id,actor_id,created_at").in("project_id", projectIds).order("created_at", { ascending: false }).limit(1000);
    if (!context.isOwner) activityQuery = activityQuery.eq("internal", false);
    const [updates, reads] = await Promise.all([activityQuery, service.from("hub_project_reads").select("project_id,last_read_at").eq("user_id", context.user.id).in("project_id", projectIds)]);
    if (updates.error) failure(updates.error);
    if (reads.error) failure(reads.error);
    for (const project of projects) {
      const lastRead = reads.data?.find(read => read.project_id === project.id)?.last_read_at || "1970-01-01";
      project.unreadCount = (updates.data || []).filter(update => update.project_id === project.id && update.actor_id !== context.user.id && update.created_at > lastRead).length;
    }
  }
  if (!context.isOwner) return { context, projects, clients, inquiries: [], accounts: [], invites: [], members: [] };
  const [tickets, invitesResult, accountsResult, membersResult, grantsResult] = await Promise.all([
    service.from("hub_tickets").select("id,subject,email,status,created_at,updated_at").eq("app_slug", "geofox-services").order("created_at", { ascending: false }).limit(500),
    service.from("hub_client_invites").select("id,client_id,email,active,claimed_by,created_at").order("created_at", { ascending: false }).limit(1000),
    service.from("hub_portal_accounts").select("user_id,display_name,created_at,last_seen_at").order("created_at", { ascending: false }).limit(500),
    service.from("hub_client_members").select("client_id,user_id,active").limit(2000),
    service.from("hub_portal_app_grants").select("user_id,active").eq("app_slug", "projects").limit(1000),
  ]);
  for (const result of [tickets, invitesResult, accountsResult, membersResult, grantsResult]) if (result.error) failure(result.error);
  let bodies: Row[] = [];
  if (tickets.data?.length) {
    const messages = await service.from("hub_ticket_messages").select("ticket_id,body,created_at").in("ticket_id", tickets.data.map(ticket => ticket.id)).eq("internal", false).order("created_at").limit(1000);
    if (messages.error) failure(messages.error);
    bodies = messages.data || [];
  }
  const inquiries: ProjectInquiry[] = (tickets.data || []).map(ticket => {
    const project = projects.find(project => project.sourceTicketId === ticket.id);
    return { id: ticket.id, subject: ticket.subject, email: ticket.email, status: ticket.status, body: bodies.find(message => message.ticket_id === ticket.id)?.body || "", createdAt: ticket.created_at, updatedAt: ticket.updated_at, projectId: project?.id || null, clientId: project?.clientId || null };
  });
  const members = (membersResult.data || []).map(row => ({ clientId: row.client_id as string, userId: row.user_id as string, active: row.active as boolean }));
  // Use the auth admin API only for accounts already registered in this portal.
  const accounts: PortalAccount[] = [];
  const rows = accountsResult.data || [];
  for (let offset = 0; offset < rows.length; offset += 20) {
    const batch = await Promise.all(rows.slice(offset, offset + 20).map(async row => {
      const authUser = await service.auth.admin.getUserById(row.user_id);
      if (authUser.error || !authUser.data.user) return null;
      return { userId: row.user_id, email: authUser.data.user.email || "", displayName: row.display_name, emailConfirmed: Boolean(authUser.data.user.email_confirmed_at), projectsAccess: grantsResult.data?.some(grant => grant.user_id === row.user_id && grant.active) || row.user_id === context.user.id, clientIds: members.filter(member => member.userId === row.user_id && member.active).map(member => member.clientId), createdAt: row.created_at, lastSeenAt: row.last_seen_at } as PortalAccount;
    }));
    accounts.push(...batch.filter((account): account is PortalAccount => account !== null));
  }
  return { context, projects, clients, inquiries, accounts, invites: (invitesResult.data || []).map(toInvite), members };
}

export async function projectDetail(context: PortalContext, id: string, before?: string | null): Promise<ProjectDetail> {
  const project = await projectRow(context, id);
  const cursor = messageCursor(before);
  const service = getHubService();
  let messagesQuery = service.from("hub_project_messages").select(MESSAGE_COLUMNS).eq("project_id", project.id).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(101);
  if (cursor) messagesQuery = messagesQuery.or(`created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`);
  let filesQuery = service.from("hub_project_files").select(FILE_COLUMNS).eq("project_id", project.id).eq("state", "ready").is("deleted_at", null).order("created_at", { ascending: false }).limit(300);
  let activitiesQuery = service.from("hub_project_activity").select("id,project_id,actor_id,type,summary,internal,created_at").eq("project_id", project.id).order("created_at", { ascending: false }).limit(200);
  if (!context.isOwner) { messagesQuery = messagesQuery.eq("internal", false); filesQuery = filesQuery.eq("internal", false); activitiesQuery = activitiesQuery.eq("internal", false); }
  const [messages, files, activities, client] = await Promise.all([messagesQuery, filesQuery, activitiesQuery, service.from("hub_clients").select("name").eq("id", project.client_id).maybeSingle()]);
  for (const result of [messages, files, activities, client]) if (result.error) failure(result.error);
  const newestMessages = (messages.data || []).slice(0, 100);
  const oldest = newestMessages.at(-1);
  const olderMessagesCursor = (messages.data || []).length > 100 && oldest ? Buffer.from(JSON.stringify([oldest.created_at, oldest.id])).toString("base64url") : null;
  return { project: toProject(project, client.data?.name || "", context.isOwner), messages: newestMessages.reverse().map(toMessage), olderMessagesCursor, files: (files.data || []).map(toFile), activity: (activities.data || []).map(toActivity) };
}

export async function saveClient(context: PortalContext, input: Row, id?: string) {
  requireProjectOwner(context);
  await reserve(context, "manage");
  const values: Row = {};
  if (!id || input.name !== undefined) values.name = projectText(input.name, 160, true);
  if (!id || input.company !== undefined) values.company = projectText(input.company, 160);
  if (!id || input.email !== undefined) values.email = projectEmail(input.email);
  if (input.internalNotes !== undefined) values.internal_notes = projectText(input.internalNotes, 12000);
  if (input.status !== undefined) values.status = projectChoice(input.status, ["active", "archived"]);
  const service = getHubService();
  if (id) await clientRow(context, id, true);
  const result = id
    ? await service.from("hub_clients").update(values).eq("id", projectId(id)).select(CLIENT_COLUMNS).single()
    : await service.from("hub_clients").insert({ ...values, created_by: context.user.id }).select(CLIENT_COLUMNS).single();
  if (result.error) failure(result.error);
  await audit(context, id ? "projects.client_updated" : "projects.client_created", result.data.id);
  return toClient(result.data, true);
}

export async function saveProject(context: PortalContext, input: Row, id?: string) {
  if (!id) requireProjectOwner(context);
  await reserve(context, "manage");
  const previous = id ? await projectRow(context, id) : null;
  if (previous?.archived && !context.isOwner) throw new HubError(409, "PROJECT_ARCHIVED", "This project is archived. Ask Geofox to reopen it.");
  const values: Row = {};
  if (!context.isOwner && Object.keys(input).some(key => key !== "status")) throw new HubError(403, "OWNER_REQUIRED", "Geofox manages the project details and schedule.");
  if (!id || input.title !== undefined) values.title = projectText(input.title, 180, true);
  if (!id || input.description !== undefined) values.description = projectText(input.description, 12000);
  if (!id || input.dueDate !== undefined) values.due_date = projectDate(input.dueDate);
  if (input.status !== undefined) values.status = validatedProjectStatus(context, input.status);
  if (input.archived !== undefined) values.archived = projectBoolean(input.archived);
  if (!id) {
    const client = await clientRow(context, input.clientId);
    values.client_id = client.id;
    values.created_by = context.user.id;
  }
  const service = getHubService();
  const result = id
    ? await service.from("hub_projects").update(values).eq("id", projectId(id)).select(PROJECT_COLUMNS).single()
    : await service.from("hub_projects").insert(values).select(PROJECT_COLUMNS).single();
  if (result.error) failure(result.error);
  const summary = !id ? "Project created." : values.status && values.status !== previous?.status ? `Status updated to ${PROJECT_STATUS_LABELS[values.status as keyof typeof PROJECT_STATUS_LABELS]}.` : values.archived === true ? "Project archived." : values.archived === false ? "Project reopened." : "Project details updated.";
  await activity(context, result.data.id, !id ? "project_created" : "project_updated", summary, false, false);
  await audit(context, "projects.project_saved", result.data.id);
  return toProject(result.data, "", context.isOwner);
}

export async function inquiryDetail(context: PortalContext, id: string) {
  requireProjectOwner(context);
  const service = getHubService();
  const ticket = await service.from("hub_tickets").select("id,subject,email,status,created_at,updated_at").eq("id", projectId(id)).eq("app_slug", "geofox-services").maybeSingle();
  if (ticket.error) failure(ticket.error);
  if (!ticket.data) throw new HubError(404, "NOT_FOUND", "This inquiry is not available.");
  const messages = await service.from("hub_ticket_messages").select("id,author_name,body,internal,created_at").eq("ticket_id", ticket.data.id).order("created_at").limit(300);
  if (messages.error) failure(messages.error);
  return { ticket: { id: ticket.data.id, subject: ticket.data.subject, email: ticket.data.email, status: ticket.data.status, createdAt: ticket.data.created_at, updatedAt: ticket.data.updated_at }, messages: (messages.data || []).map(row => ({ id: row.id, authorName: row.author_name, body: row.body, internal: row.internal, createdAt: row.created_at })) };
}

export async function updateInquiry(context: PortalContext, id: string, input: Row) {
  requireProjectOwner(context);
  await reserve(context, "manage");
  await inquiryDetail(context, id);
  const status = projectChoice(input.status, ["open", "in_progress", "waiting_customer", "resolved", "closed"]);
  const { error } = await getHubService().from("hub_tickets").update({ status }).eq("id", projectId(id)).eq("app_slug", "geofox-services");
  if (error) failure(error);
  await audit(context, "projects.inquiry_updated", id);
  return { updated: true };
}

export async function convertInquiry(context: PortalContext, id: string, input: Row) {
  requireProjectOwner(context);
  await reserve(context, "manage");
  const result = await rpc<{ client_id: string; project_id: string; replayed: boolean }>("hub_projects_convert_inquiry", { p_actor_id: context.user.id, p_ticket_id: projectId(id), p_title: projectText(input.title, 180, true), p_description: projectText(input.description, 12000), p_client_id: input.clientId ? projectId(input.clientId) : null });
  return { clientId: result.client_id, projectId: result.project_id, replayed: result.replayed };
}

export async function addProjectMessage(context: PortalContext, id: string, input: Row) {
  const project = await projectRow(context, id);
  if (project.archived) throw new HubError(409, "PROJECT_ARCHIVED", "Reopen this project before adding messages.");
  const body = projectText(input.body, 12000, true);
  const internal = input.internal === undefined ? false : projectBoolean(input.internal);
  if (internal && !context.isOwner) throw new HubError(403, "OWNER_REQUIRED", "Only Geofox can add an internal note.");
  const requestId = projectId(input.requestId);
  await reserve(context, "message", 40);
  const result = await getHubService().rpc("hub_projects_add_message", { p_actor_id: context.user.id, p_project_id: project.id, p_body: body, p_internal: internal, p_request_id: requestId });
  if (result.error?.code === "23505") throw new HubError(409, "REQUEST_CONFLICT", "This send request was already used. Refresh before sending a different message.");
  if (result.error) failure(result.error);
  return toMessage(result.data);
}

export async function readProject(context: PortalContext, id: string) {
  const project = await projectRow(context, id);
  const { error } = await getHubService().from("hub_project_reads").upsert({ project_id: project.id, user_id: context.user.id, last_read_at: new Date().toISOString() }, { onConflict: "project_id,user_id" });
  if (error) failure(error);
  return { read: true };
}

export async function approveClientEmail(context: PortalContext, input: Row) {
  requireProjectOwner(context);
  await reserve(context, "access", 30);
  const client = await clientRow(context, input.clientId);
  const email = projectEmail(input.email);
  const service = getHubService();
  const existing = await service.from("hub_client_invites").select("id").eq("client_id", client.id).eq("email", email).is("claimed_by", null).eq("active", true).maybeSingle();
  if (existing.error) failure(existing.error);
  if (!existing.data) {
    const { error } = await service.from("hub_client_invites").upsert({ client_id: client.id, email, active: true, invited_by: context.user.id, claimed_by: null, claimed_at: null }, { onConflict: "client_id,email" });
    if (error) failure(error);
  }
  await audit(context, "projects.email_approved", client.id);
  return { signupUrl: "https://www.geofoxapps.com/signup", approved: true, emailSent: false };
}

export async function revokeClientEmail(context: PortalContext, id: string, input: Row) {
  requireProjectOwner(context);
  await reserve(context, "access", 30);
  if (projectBoolean(input.active)) throw new HubError(400, "INVALID_INPUT", "Approve an email address to create a new invitation.");
  const { data, error } = await getHubService().from("hub_client_invites").update({ active: false }).eq("id", projectId(id)).select("id").maybeSingle();
  if (error) failure(error);
  if (!data) throw new HubError(404, "NOT_FOUND", "This invitation is not available.");
  await audit(context, "projects.email_approval_revoked", id);
  return { updated: true };
}

export async function setClientMember(context: PortalContext, input: Row) {
  requireProjectOwner(context);
  await reserve(context, "access", 30);
  return rpc("hub_projects_set_member", { p_actor_id: context.user.id, p_client_id: projectId(input.clientId), p_user_id: projectId(input.userId), p_active: projectBoolean(input.active) });
}

export async function setProjectAppAccess(context: PortalContext, id: string, input: Row) {
  requireProjectOwner(context);
  await reserve(context, "access", 30);
  const userId = projectId(id);
  if (userId === context.user.id) throw new HubError(400, "OWNER_ACCESS", "Owner access is managed by the existing staff allowlist.");
  const active = projectBoolean(input.projectsAccess);
  // The transaction shares the invite-claim lock and cancels pending approvals on
  // revocation, so a subsequent sign-in cannot silently restore disabled access.
  await rpc("hub_projects_set_app_access", { p_actor_id: context.user.id, p_user_id: userId, p_active: active });
  return { updated: true };
}

export async function prepareProjectUpload(context: PortalContext, input: Row): Promise<ProjectUpload> {
  const project = await projectRow(context, input.projectId);
  if (project.archived) throw new HubError(409, "PROJECT_ARCHIVED", "Reopen this project before uploading files.");
  const file = validateProjectUpload(context, input);
  await reserve(context, "upload", 120, 3600);
  const id = randomUUID();
  // Storage paths never contain names, emails, or arbitrary client-provided paths.
  const path = `${project.id}/${id}`;
  const service = getHubService();
  const inserted = await service.from("hub_project_files").insert({ id, project_id: project.id, uploader_id: context.user.id, name: file.name, storage_path: path, content_type: file.contentType, size: file.size, internal: file.internal, kind: file.kind, state: "pending" });
  if (inserted.error) failure(inserted.error);
  const result = await service.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: false });
  if (result.error || !result.data) throw new HubError(503, "UPLOAD_UNAVAILABLE", "The upload could not be prepared. Try again.");
  return { id, path, token: result.data.token, signedUrl: result.data.signedUrl };
}

async function fileRow(context: PortalContext, id: string) {
  requireProjectsAccess(context);
  const { data, error } = await getHubService().from("hub_project_files").select(FILE_COLUMNS).eq("id", projectId(id)).is("deleted_at", null).maybeSingle();
  if (error) failure(error);
  if (!data) throw new HubError(404, "FILE_NOT_FOUND", "This file is no longer available.");
  const project = await projectRow(context, data.project_id);
  if (data.internal && !context.isOwner) throw new HubError(404, "FILE_NOT_FOUND", "This file is no longer available.");
  return { file: data, project };
}

export async function completeProjectUpload(context: PortalContext, id: string) {
  const { file, project } = await fileRow(context, id);
  if (file.uploader_id !== context.user.id) throw new HubError(403, "UPLOAD_OWNER_REQUIRED", "Only the uploader can finish this upload.");
  if (project.archived) throw new HubError(409, "PROJECT_ARCHIVED", "Reopen this project before uploading files.");
  const service = getHubService();
  const stored = await service.storage.from(BUCKET).info(file.storage_path);
  if (stored.error || !stored.data) throw new HubError(409, "UPLOAD_INCOMPLETE", "The file has not finished uploading. Try the upload again.");
  if (stored.data.size !== Number(file.size) || stored.data.contentType !== file.content_type) throw new HubError(400, "UPLOAD_MISMATCH", "The uploaded file does not match the selected size or type.");
  // Use observed Storage metadata, never completion-request claims. Publication,
  // unread activity, and project status now commit together with safe replay.
  const result = await rpc<Row>("hub_projects_complete_upload", { p_actor_id: context.user.id, p_file_id: file.id, p_size: stored.data.size, p_content_type: stored.data.contentType });
  return toFile(result);
}

export async function downloadProjectFile(context: PortalContext, id: string) {
  const { file } = await fileRow(context, id);
  if (file.state !== "ready") throw new HubError(409, "UPLOAD_INCOMPLETE", "This file has not finished uploading.");
  const result = await getHubService().storage.from(BUCKET).createSignedUrl(file.storage_path, 60, { download: file.name });
  if (result.error || !result.data) throw new HubError(503, "DOWNLOAD_UNAVAILABLE", "The file could not be opened. Try again.");
  return { url: result.data.signedUrl };
}

export async function reviewProjectFile(context: PortalContext, id: string, input: Row) {
  const { file, project } = await fileRow(context, id);
  if (file.state !== "ready" || file.kind !== "deliverable" || file.internal) throw new HubError(400, "REVIEW_UNAVAILABLE", "Choose a shared deliverable that is ready for review.");
  if (project.archived) throw new HubError(409, "PROJECT_ARCHIVED", "Reopen this project before reviewing files.");
  if (context.isOwner) throw new HubError(403, "CLIENT_REVIEW_REQUIRED", "The client records approval or requested changes on a deliverable.");
  const status = projectChoice(input.reviewStatus, ["approved", "changes_requested"]);
  const note = projectText(input.reviewNote, 4000, status === "changes_requested");
  await reserve(context, "review", 30);
  // File review, full feedback history, activity, and project status commit together.
  const result = await rpc<Row>("hub_projects_review_file", { p_actor_id: context.user.id, p_file_id: file.id, p_status: status, p_note: note });
  return toFile(result);
}

export async function removeProjectFile(context: PortalContext, id: string) {
  const { file, project } = await fileRow(context, id);
  if (project.archived) throw new HubError(409, "PROJECT_ARCHIVED", "Reopen this project before removing files.");
  if (!context.isOwner && file.uploader_id !== context.user.id) throw new HubError(403, "FILE_OWNER_REQUIRED", "You can remove your own uploads. Geofox manages delivered files.");
  await reserve(context, "manage");
  // Retain the original object for owner recovery; revoke all new download links.
  const { error } = await getHubService().from("hub_project_files").update({ deleted_at: new Date().toISOString() }).eq("id", file.id);
  if (error) failure(error);
  await activity(context, file.project_id, "file_removed", `${file.name} was removed from the workspace.`, file.internal, false);
  return { removed: true };
}
