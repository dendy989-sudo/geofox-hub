import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import ts from "typescript";

// Exercise the real API, identity checks, validation, row scoping, and file guards.
// Only Supabase Auth/database/Storage are replaced. No live records or emails.
const require = createRequire(import.meta.url);
const moduleUrl = source => "data:text/javascript;base64," + Buffer.from(source).toString("base64");
async function compile(relative, imports) {
  const source = await readFile(new URL(relative, import.meta.url), "utf8");
  let code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const [specifier, value] of Object.entries(imports)) code = code.replaceAll(JSON.stringify(specifier), JSON.stringify(value));
  return moduleUrl(code);
}
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const USER = id(1), OTHER = id(2), OWNER = id(3), CLIENT = id(11), OTHER_CLIENT = id(12), PROJECT = id(21), OTHER_PROJECT = id(22), FILE = id(31), OTHER_FILE = id(32), INTERNAL_FILE = id(33), DELIVERABLE = id(34), REQUEST = id(51);
const now = "2026-12-01T12:00:00.000Z";
const state = {};
globalThis[Symbol.for("geofox.projects-test")] = state;

function defaults(table, row) {
  const base = { id: randomUUID(), created_at: now, updated_at: now, ...row };
  if (table === "hub_project_files") return { internal: false, kind: "file", state: "pending", review_status: "pending", review_note: "", reviewed_by: null, reviewed_at: null, deleted_at: null, ...base };
  if (table === "hub_client_invites") return { active: true, claimed_by: null, claimed_at: null, ...base };
  if (table === "hub_project_messages") return { internal: false, ...base };
  return base;
}

function query(table) {
  let op = "select", payload = null, conflict = null, cardinality = "many", count = Infinity, result;
  const ordering = [];
  const filters = [];
  const builder = {
    select() { return this; },
    eq(key, value) { filters.push(["eq", key, value]); return this; },
    in(key, value) { filters.push(["in", key, value]); return this; },
    is(key, value) { filters.push(["eq", key, value]); return this; },
    order(key, options = {}) { ordering.push([key, options.ascending !== false]); return this; },
    or(value) { filters.push(["or", value]); return this; },
    limit(value) { count = value; return this; },
    insert(value) { op = "insert"; payload = value; return this; },
    update(value) { op = "update"; payload = value; return this; },
    upsert(value, options = {}) { op = "upsert"; payload = value; conflict = options.onConflict?.split(","); return this; },
    maybeSingle() { cardinality = "maybe"; return this; },
    single() { cardinality = "one"; return this; },
    then(resolve, reject) { return execute().then(resolve, reject); },
  };
  async function execute() {
    if (result) return result;
    state.operations.push({ table, op, payload, filters });
    const tableRows = state.tables[table] ||= [];
    const matches = row => filters.every(([kind, key, value]) => {
      if (kind === "or") {
        const match = /^created_at\.lt\.([^,]+),and\(created_at\.eq\.([^,]+),id\.lt\.([^)]+)\)$/.exec(key);
        assert.ok(match, `Unexpected cursor filter: ${key}`);
        return row.created_at < match[1] || row.created_at === match[2] && row.id < match[3];
      }
      return kind === "in" ? value.includes(row[key]) : (row[key] ?? null) === value;
    });
    let rows = tableRows.filter(matches);
    if (op !== "select") {
      if (table === "hub_project_activity" && payload.summary?.length > 500) return result = { data: null, error: { code: "23514" } };
      if (table === "hub_project_messages" && op === "insert" && tableRows.some(row => row.author_id === payload.author_id && row.request_id === payload.request_id)) return result = { data: null, error: { code: "23505" } };
      if (op === "update") rows.forEach(row => Object.assign(row, payload));
      else if (op === "upsert") {
        const keys = conflict || (table === "hub_portal_accounts" ? ["user_id"] : ["id"]);
        let row = tableRows.find(item => keys.every(key => item[key] === payload[key]));
        if (row) Object.assign(row, payload);
        else { row = defaults(table, payload); tableRows.push(row); }
        rows = [row];
      } else {
        rows = (Array.isArray(payload) ? payload : [payload]).map(row => defaults(table, row));
        tableRows.push(...rows);
      }
    }
    if (ordering.length) rows.sort((a, b) => {
      for (const [key, ascending] of ordering) {
        const diff = String(a[key]).localeCompare(String(b[key])) * (ascending ? 1 : -1);
        if (diff) return diff;
      }
      return 0;
    });
    rows = rows.slice(0, count).map(row => ({ ...row }));
    return result = { data: cardinality === "many" ? rows : rows[0] || null, error: cardinality === "one" && rows.length !== 1 ? { code: "PGRST116" } : null };
  }
  return builder;
}

const service = {
  from: query,
  async rpc(name, args) {
    state.rpcs.push({ name, args });
    if (name === "hub_reserve_rate_limit") return { data: state.rateAllowed, error: null };
    if (name === "hub_projects_claim_invites") return { data: 0, error: null };
    if (name === "hub_projects_set_app_access") return { data: { user_id: args.p_user_id, active: args.p_active }, error: null };
    if (name === "hub_projects_complete_upload") {
      const row = state.tables.hub_project_files.find(item => item.id === args.p_file_id);
      Object.assign(row, { state: "ready" });
      return { data: row, error: null };
    }
    if (name === "hub_projects_add_message") {
      const old = state.tables.hub_project_messages.find(row => row.author_id === args.p_actor_id && row.request_id === args.p_request_id);
      if (old) return old.project_id !== args.p_project_id || old.body !== args.p_body || old.internal !== args.p_internal ? { data: null, error: { code: "23505" } } : { data: old, error: null };
      const row = defaults("hub_project_messages", { project_id: args.p_project_id, author_id: args.p_actor_id, author_name: "Client", body: args.p_body, internal: args.p_internal, request_id: args.p_request_id });
      state.tables.hub_project_messages.push(row);
      return { data: row, error: null };
    }
    if (name === "hub_projects_review_file") {
      const row = state.tables.hub_project_files.find(item => item.id === args.p_file_id);
      Object.assign(row, { review_status: args.p_status, review_note: args.p_note, reviewed_by: args.p_actor_id, reviewed_at: now });
      return { data: row, error: null };
    }
    return { data: {}, error: null };
  },
  auth: { admin: { async getUserById(userId) { return { data: { user: { id: userId, email: "client@example.test", email_confirmed_at: now } }, error: null }; } } },
  storage: { from(bucket) {
    return {
      async info(path) { state.storage.push({ action: "info", bucket, path }); return { data: state.storedFile, error: null }; },
      async createSignedUrl(path, seconds, options) { state.storage.push({ action: "download", bucket, path, seconds, options }); return { data: { signedUrl: "https://storage.example.test/short-lived" }, error: null }; },
      async createSignedUploadUrl(path, options) { state.storage.push({ action: "upload", bucket, path, options }); return { data: { signedUrl: "https://storage.example.test/upload", token: "test-upload-token" }, error: null }; },
    };
  } },
};
const auth = { auth: {
  async getUser() { state.authCalls++; return { data: { user: state.user }, error: state.authError }; },
  mfa: { async getAuthenticatorAssuranceLevel() { return { data: state.assurance, error: state.assuranceError }; } },
} };

const hubBoundary = moduleUrl(`
  export class HubError extends Error { constructor(status,code,message) { super(message);this.name="HubError";this.status=status;this.code=code; } }
  export function getHubService() { return globalThis[Symbol.for("geofox.projects-test")].service; }
  export async function getHubContext() { const s=globalThis[Symbol.for("geofox.projects-test")];s.staffChecks++;if(s.staffError) throw s.staffError;return s.staffContext; }
  export function databaseError(error) { throw new HubError(503,"DATABASE_UNAVAILABLE","The database is unavailable."); }
`);
const authBoundary = moduleUrl(`export async function createSupabaseServerClient() { const s=globalThis[Symbol.for("geofox.projects-test")]; return s.authConfigured ? s.auth : null; }`);
const http = await compile("../lib/security/http.ts", { "next/server": pathToFileURL(require.resolve("next/server")).href });
const types = await compile("../lib/projects/types.ts", {});
const validation = await compile("../lib/projects/validation.ts", { "@/lib/security/http": http, "./types": types });
const projects = await compile("../lib/projects/server.ts", { "server-only": moduleUrl("export {};"), "@/lib/supabase/server": authBoundary, "@/lib/hub/server": hubBoundary, "@/lib/security/http": http, "./types": types, "./validation": validation });
const handlers = await import(await compile("../app/api/projects/[...path]/route.ts", { "@/lib/security/http": http, "@/lib/projects/server": projects }));
const { getPortalContext } = await import(projects);
const { HubError } = await import(hubBoundary);

beforeEach(() => {
  Object.assign(state, {
    service, auth, authConfigured: true, user: { id: USER, email: "client@example.test", email_confirmed_at: now, user_metadata: { display_name: "Example Client" } }, authError: null,
    assurance: { currentLevel: "aal1", nextLevel: "aal1" }, assuranceError: null, staffChecks: 0, staffContext: null, staffError: null, authCalls: 0, rateAllowed: true,
    operations: [], rpcs: [], storage: [], storedFile: { size: 100, contentType: "image/png" },
    tables: {
      hub_staff: [], hub_portal_accounts: [], hub_portal_app_grants: [{ user_id: USER, app_slug: "projects", active: true }], hub_client_members: [{ user_id: USER, client_id: CLIENT, active: true }],
      hub_clients: [{ id: CLIENT, name: "Client One", company: "Company One", email: "client@example.test", status: "active", internal_notes: "PRIVATE CLIENT NOTES", created_at: now, updated_at: now }, { id: OTHER_CLIENT, name: "Other Company", company: "Other", email: "other@example.test", status: "active", internal_notes: "OTHER PRIVATE NOTES", created_at: now, updated_at: now }],
      hub_projects: [{ id: PROJECT, client_id: CLIENT, source_ticket_id: id(71), title: "Website", description: "Shared brief", status: "in_progress", archived: false, due_date: null, created_at: now, updated_at: now }, { id: OTHER_PROJECT, client_id: OTHER_CLIENT, title: "Other private project", archived: false, status: "planned", created_at: now, updated_at: now }],
      hub_project_messages: [{ id: id(41), project_id: PROJECT, author_id: OWNER, author_name: "Geofox", body: "Shared message", internal: false, created_at: now, request_id: id(61) }, { id: id(42), project_id: PROJECT, author_id: OWNER, author_name: "Geofox", body: "PRIVATE MESSAGE", internal: true, created_at: now, request_id: id(62) }, { id: id(43), project_id: OTHER_PROJECT, body: "OTHER CLIENT MESSAGE", internal: false, created_at: now }],
      hub_project_files: [defaults("hub_project_files", { id: FILE, project_id: PROJECT, uploader_id: USER, name: "photo.png", storage_path: `${PROJECT}/${FILE}`, content_type: "image/png", size: 100, state: "ready" }), defaults("hub_project_files", { id: OTHER_FILE, project_id: OTHER_PROJECT, uploader_id: OTHER, name: "other.pdf", storage_path: `${OTHER_PROJECT}/${OTHER_FILE}`, content_type: "application/pdf", size: 100, state: "ready" }), defaults("hub_project_files", { id: INTERNAL_FILE, project_id: PROJECT, uploader_id: OWNER, name: "PRIVATE FILE", storage_path: `${PROJECT}/${INTERNAL_FILE}`, content_type: "text/plain", size: 100, internal: true, state: "ready" }), defaults("hub_project_files", { id: DELIVERABLE, project_id: PROJECT, uploader_id: OWNER, name: "Design.pdf", storage_path: `${PROJECT}/${DELIVERABLE}`, content_type: "application/pdf", size: 100, state: "ready", kind: "deliverable" })],
      hub_project_activity: [{ id: id(81), project_id: PROJECT, actor_id: OWNER, type: "message", summary: "Shared activity", internal: false, created_at: now }, { id: id(82), project_id: PROJECT, actor_id: OWNER, type: "internal_note", summary: "PRIVATE ACTIVITY", internal: true, created_at: now }],
      hub_project_reads: [], hub_client_invites: [], hub_tickets: [], hub_audit_log: [], finance_access: [],
    },
  });
});
after(() => { delete globalThis[Symbol.for("geofox.projects-test")]; });

function owner() {
  state.user = { ...state.user, id: OWNER, email: "owner@example.test" };
  state.tables.hub_staff = [{ user_id: OWNER, active: true, role: "owner" }];
  state.staffContext = { staff: { role: "owner", displayName: "Geofox Owner" } };
}
async function call(method, path, body, extraHeaders = {}) {
  const headers = { origin: "https://www.geofoxapps.com", "content-type": "application/json", ...extraHeaders };
  for (const key of Object.keys(headers)) if (headers[key] === null) delete headers[key];
  const request = new Request(`https://www.geofoxapps.com/api/projects/${path}`, { method, headers, ...(method !== "GET" && body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) });
  const response = await handlers[method](request, { params: Promise.resolve({ path: path.split("?")[0].split("/") }) });
  return { response, body: await response.json() };
}
function businessWrites() { return state.operations.filter(item => item.op !== "select" && item.table !== "hub_portal_accounts"); }
async function rejected(method, path, body, status, code, headers) {
  const result = await call(method, path, body, headers);
  assert.equal(result.response.status, status, JSON.stringify(result.body));
  assert.equal(result.body.code, code);
  assert.equal(result.body.data, undefined);
  return result;
}

test("anonymous, unverified, and banned sessions fail before database or Storage access", async () => {
  for (const [user, status, code] of [[null, 401, "AUTH_REQUIRED"], [{ id: USER, email: "client@example.test" }, 403, "EMAIL_NOT_VERIFIED"], [{ ...state.user, banned_until: "2099-01-01T00:00:00Z" }, 403, "ACCESS_DISABLED"]]) {
    state.user = user;
    await rejected("GET", "bootstrap", undefined, status, code);
    assert.equal(state.operations.length, 0);
    assert.equal(state.storage.length, 0);
  }
});

test("MFA and existing staff enrollment checks cannot be bypassed through the client Hub", async () => {
  state.assurance = { currentLevel: "aal1", nextLevel: "aal2" };
  await rejected("GET", "bootstrap", undefined, 403, "MFA_REQUIRED");
  assert.equal(state.operations.length, 0);
  state.assurance = { currentLevel: "aal1", nextLevel: "aal1" };
  owner();
  state.staffError = new HubError(403, "MFA_ENROLLMENT_REQUIRED", "Set up two-step verification.");
  await rejected("GET", "bootstrap", undefined, 403, "MFA_ENROLLMENT_REQUIRED");
  assert.equal(state.staffChecks, 1);
  assert.equal(businessWrites().length, 0);
});

test("editable user metadata cannot grant owner, staff, app, or client access", async () => {
  state.user.user_metadata = { display_name: "Visitor", role: "owner", isOwner: true, clientIds: [OTHER_CLIENT], projectsAccess: true };
  state.tables.hub_portal_app_grants = [];
  state.tables.hub_client_members = [];
  const context = await getPortalContext();
  assert.equal(context.isOwner, false);
  assert.equal(context.isStaff, false);
  assert.equal(context.projectsAccess, false);
  assert.deepEqual(context.clientIds, []);
  assert.deepEqual(context.apps, []);
});

test("Inkfox appears in the Hub only for an active Geofox owner", async () => {
  const inkfox = context => context.apps.find(app => app.slug === "inkfox");
  assert.equal(inkfox(await getPortalContext()), undefined);

  state.tables.hub_staff = [{ user_id: USER, active: true, role: "admin" }];
  state.staffContext = { staff: { role: "admin", displayName: "Geofox Admin" } };
  assert.equal(inkfox(await getPortalContext()), undefined);

  owner();
  assert.equal(inkfox(await getPortalContext())?.href, "/hub/books");

  state.tables.hub_staff[0].active = false;
  assert.equal(inkfox(await getPortalContext()), undefined);
});

test("display-name control characters cannot lock a verified user out of the Hub", async () => {
  state.user.user_metadata.display_name = "\u0000  Example\n\t Client \u007f ";
  const context = await getPortalContext();
  assert.equal(context.user.displayName, "Example Client");
  assert.equal(context.isOwner, false);
  assert.equal(state.tables.hub_portal_accounts[0].display_name, "Example Client");
});

test("grant and membership revocations are reread for every request", async () => {
  assert.equal((await call("GET", `projects/${PROJECT}`)).response.status, 200);
  state.tables.hub_portal_app_grants[0].active = false;
  await rejected("GET", `projects/${PROJECT}`, undefined, 403, "PROJECTS_ACCESS_REQUIRED");
  state.tables.hub_portal_app_grants[0].active = true;
  state.tables.hub_client_members[0].active = false;
  await rejected("GET", `projects/${PROJECT}`, undefined, 404, "PROJECT_NOT_FOUND");
  assert.equal(state.storage.length, 0);
});

test("cross-client project and file identifiers cannot read or change data", async () => {
  await rejected("GET", `projects/${OTHER_PROJECT}`, undefined, 404, "PROJECT_NOT_FOUND");
  await rejected("GET", `uploads/${OTHER_FILE}`, undefined, 404, "PROJECT_NOT_FOUND");
  await rejected("PATCH", `uploads/${OTHER_FILE}`, { action: "complete" }, 404, "PROJECT_NOT_FOUND");
  await rejected("DELETE", `uploads/${OTHER_FILE}`, undefined, 404, "PROJECT_NOT_FOUND");
  assert.equal(state.storage.length, 0);
  assert.equal(businessWrites().length, 0);
});

test("internal files remain unavailable even within an approved client workspace", async () => {
  await rejected("GET", `uploads/${INTERNAL_FILE}`, undefined, 404, "FILE_NOT_FOUND");
  await rejected("DELETE", `uploads/${INTERNAL_FILE}`, undefined, 404, "FILE_NOT_FOUND");
  assert.equal(state.storage.length, 0);
  assert.equal(businessWrites().length, 0);
});

test("client bootstrap and project detail omit other clients and all internal content", async () => {
  const bootstrap = await call("GET", "bootstrap");
  assert.equal(bootstrap.response.status, 200);
  assert.deepEqual(bootstrap.body.data.projects.map(row => row.id), [PROJECT]);
  assert.deepEqual(bootstrap.body.data.clients.map(row => row.id), [CLIENT]);
  for (const name of ["inquiries", "accounts", "invites", "members"]) assert.deepEqual(bootstrap.body.data[name], []);
  assert.equal("internalNotes" in bootstrap.body.data.clients[0], false);
  assert.equal("sourceTicketId" in bootstrap.body.data.projects[0], false);
  const detail = await call("GET", `projects/${PROJECT}`);
  assert.equal(detail.response.status, 200);
  assert.equal(JSON.stringify(detail.body).includes("PRIVATE"), false);
  assert.equal(JSON.stringify(detail.body).includes("OTHER CLIENT"), false);
  assert.deepEqual(detail.body.data.messages.map(row => row.body), ["Shared message"]);
  assert.equal(detail.body.data.files.some(row => row.id === INTERNAL_FILE), false);
  assert.equal(JSON.stringify(detail.body).includes("storage_path"), false);
});

test("client accounts cannot manage inquiries, clients, grants, or internal notes", async () => {
  await rejected("GET", `inquiries/${id(71)}`, undefined, 403, "OWNER_REQUIRED");
  await rejected("POST", "clients", { name: "Forged", email: "other@example.test" }, 403, "OWNER_REQUIRED");
  await rejected("POST", "access/invites", { clientId: CLIENT, email: "other@example.test" }, 403, "OWNER_REQUIRED");
  await rejected("PATCH", `access/accounts/${USER}`, { projectsAccess: true }, 403, "OWNER_REQUIRED");
  await rejected("POST", `projects/${PROJECT}/messages`, { body: "Internal", internal: true, requestId: REQUEST }, 403, "OWNER_REQUIRED");
  assert.equal(businessWrites().length, 0);
});

test("mutations require the exact site origin before any authentication or database work", async () => {
  for (const headers of [{ origin: null }, { origin: "https://outside.example" }, { "sec-fetch-site": "cross-site" }]) {
    await rejected("POST", `projects/${PROJECT}/messages`, { body: "Hi", requestId: REQUEST }, 403, "ORIGIN_REJECTED", headers);
    await rejected("DELETE", `uploads/${FILE}`, undefined, 403, "ORIGIN_REJECTED", headers);
  }
  assert.equal(state.authCalls, 0);
  assert.equal(state.operations.length, 0);
});

test("foreign and revoked uploads are rejected before allocating a file or signed upload", async () => {
  const input = { projectId: OTHER_PROJECT, name: "file.png", size: 100, contentType: "image/png" };
  await rejected("POST", "uploads", input, 404, "PROJECT_NOT_FOUND");
  state.tables.hub_portal_app_grants[0].active = false;
  await rejected("POST", "uploads", { ...input, projectId: PROJECT }, 403, "PROJECTS_ACCESS_REQUIRED");
  assert.equal(state.storage.length, 0);
  assert.equal(businessWrites().length, 0);
});

test("allowed uploads use server-chosen object paths, and clients cannot publish deliverables", async () => {
  const input = { projectId: PROJECT, name: "../../photo.png", size: 100, contentType: "image/png", storage_path: "other/private" };
  await rejected("POST", "uploads", { ...input, kind: "deliverable" }, 403, "FILE_TYPE_NOT_ALLOWED");
  const uploaded = await call("POST", "uploads", input);
  assert.equal(uploaded.response.status, 201);
  assert.ok(uploaded.body.data.path.startsWith(`${PROJECT}/`));
  assert.equal(uploaded.body.data.path.includes("photo"), false);
  assert.equal(uploaded.body.data.path.includes(".."), false);
  assert.equal(state.storage.length, 1);
  assert.deepEqual(state.storage[0].options, { upsert: false });
  const pending = state.tables.hub_project_files.find(row => row.id === uploaded.body.data.id);
  assert.equal(pending.uploader_id, USER);
  assert.equal(pending.state, "pending");
});

test("upload completion checks original uploader and actual Storage metadata", async () => {
  await rejected("PATCH", `uploads/${DELIVERABLE}`, { action: "complete" }, 403, "UPLOAD_OWNER_REQUIRED");
  assert.equal(state.storage.length, 0);
  state.tables.hub_project_files.find(row => row.id === FILE).state = "pending";
  state.storedFile = { size: 200, contentType: "image/png" };
  await rejected("PATCH", `uploads/${FILE}`, { action: "complete" }, 400, "UPLOAD_MISMATCH");
  assert.equal(state.tables.hub_project_files.find(row => row.id === FILE).state, "pending");
  assert.equal(state.rpcs.some(call => call.name === "hub_projects_complete_upload"), false);
  state.storedFile = { size: 100, contentType: "image/png" };
  assert.equal((await call("PATCH", `uploads/${FILE}`, { action: "complete", size: 9999, contentType: "text/html", actorId: OWNER })).response.status, 200);
  assert.equal(state.tables.hub_project_files.find(row => row.id === FILE).state, "ready");
  assert.deepEqual(state.rpcs.find(call => call.name === "hub_projects_complete_upload").args, { p_actor_id: USER, p_file_id: FILE, p_size: 100, p_content_type: "image/png" });
  assert.equal(state.operations.some(call => call.table === "hub_project_files" && call.op === "update"), false);
  assert.equal((await call("PATCH", `uploads/${FILE}`, { action: "complete" })).response.status, 200);
});

test("file downloads have short-lived links and private noncacheable responses", async () => {
  const result = await call("GET", `uploads/${FILE}`);
  assert.equal(result.response.status, 200);
  assert.match(result.response.headers.get("cache-control"), /private.*no-store/);
  assert.deepEqual(state.storage, [{ action: "download", bucket: "hub-projects", path: `${PROJECT}/${FILE}`, seconds: 60, options: { download: "photo.png" } }]);
});

test("archived projects preserve reading but block messages and file changes", async () => {
  state.tables.hub_projects[0].archived = true;
  assert.equal((await call("GET", `projects/${PROJECT}`)).response.status, 200);
  await rejected("POST", `projects/${PROJECT}/messages`, { body: "Hi", requestId: REQUEST }, 409, "PROJECT_ARCHIVED");
  await rejected("DELETE", `uploads/${FILE}`, undefined, 409, "PROJECT_ARCHIVED");
  assert.equal(businessWrites().length, 0);
});

test("identical message retries succeed once, and changed retry payloads are rejected", async () => {
  const payload = { body: "A new client comment", internal: false, requestId: REQUEST, authorId: OWNER };
  const first = await call("POST", `projects/${PROJECT}/messages`, payload);
  const second = await call("POST", `projects/${PROJECT}/messages`, payload);
  assert.equal(first.response.status, 201);
  assert.equal(second.response.status, 201);
  assert.equal(first.body.data.id, second.body.data.id);
  assert.equal(first.body.data.authorId, USER);
  assert.equal(state.tables.hub_project_messages.filter(row => row.request_id === REQUEST).length, 1);
  await rejected("POST", `projects/${PROJECT}/messages`, { ...payload, body: "A different message" }, 409, "REQUEST_CONFLICT");
});

test("long review feedback is saved without exceeding timeline summary bounds", async () => {
  const note = "A".repeat(4000);
  const result = await call("PATCH", `uploads/${DELIVERABLE}`, { action: "review", reviewStatus: "changes_requested", reviewNote: note, reviewedBy: OWNER });
  assert.equal(result.response.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.data.reviewNote, note);
  assert.equal(result.body.data.reviewedBy, USER);
  assert.equal(state.tables.hub_project_activity.some(row => row.summary.length > 500), false);
});

test("explicit owner reapproval restores the existing invitation record", async () => {
  owner();
  state.tables.hub_client_invites = [{ id: id(91), client_id: CLIENT, email: "client@example.test", active: false, claimed_by: USER, claimed_at: now }];
  const result = await call("POST", "access/invites", { clientId: CLIENT, email: "CLIENT@example.test" });
  assert.equal(result.response.status, 201, JSON.stringify(result.body));
  assert.equal(result.body.data.emailSent, false);
  assert.equal(state.tables.hub_client_invites.length, 1);
  assert.equal(state.tables.hub_client_invites[0].active, true);
  assert.equal(state.tables.hub_client_invites[0].claimed_by, null);
});

test("owner app revocation uses the atomic grant-and-invitation transaction", async () => {
  owner();
  const result = await call("PATCH", `access/accounts/${USER}`, { projectsAccess: false, actorId: OTHER });
  assert.equal(result.response.status, 200, JSON.stringify(result.body));
  const mutation = state.rpcs.find(call => call.name === "hub_projects_set_app_access");
  assert.deepEqual(mutation.args, { p_actor_id: OWNER, p_user_id: USER, p_active: false });
  assert.equal(state.operations.some(call => call.table === "hub_portal_app_grants" && call.op !== "select"), false);
});

test("conversation history pages are stable for timestamp ties and remain scoped to the project", async () => {
  state.tables.hub_project_messages = Array.from({ length: 105 }, (_, i) => ({ id: id(1000 + i), project_id: PROJECT, author_id: OWNER, author_name: "Geofox", body: `Message ${i}`, internal: false, created_at: now, request_id: id(2000 + i) }));
  state.tables.hub_project_messages.push({ id: id(999), project_id: OTHER_PROJECT, body: "OTHER CLIENT HISTORY", internal: false, created_at: now }, { id: id(998), project_id: PROJECT, body: "PRIVATE HISTORY", internal: true, created_at: now });
  const latest = await call("GET", `projects/${PROJECT}`);
  assert.equal(latest.response.status, 200);
  assert.equal(latest.body.data.messages.length, 100);
  assert.equal(latest.body.data.messages[0].body, "Message 5");
  assert.equal(latest.body.data.messages.at(-1).body, "Message 104");
  assert.ok(latest.body.data.olderMessagesCursor);
  const earlier = await call("GET", `projects/${PROJECT}?before=${latest.body.data.olderMessagesCursor}`);
  assert.equal(earlier.response.status, 200);
  assert.deepEqual(earlier.body.data.messages.map(row => row.body), ["Message 0", "Message 1", "Message 2", "Message 3", "Message 4"]);
  assert.equal(earlier.body.data.olderMessagesCursor, null);
  assert.equal(JSON.stringify(earlier.body).includes("OTHER CLIENT HISTORY"), false);
  assert.equal(JSON.stringify(earlier.body).includes("PRIVATE HISTORY"), false);
});

test("malformed or filter-injection cursors are rejected before constructing a message filter", async () => {
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  for (const value of ["$invalid", "a".repeat(301), encode(["2026-12-01T12:00:00Z),project_id.neq.null", id(1000)]), encode([now, "foreign),id.neq.null"]), encode([now, id(1000), "extra"]), encode({ createdAt: now, id: id(1000) })]) {
    await rejected("GET", `projects/${PROJECT}?before=${encodeURIComponent(value)}`, undefined, 400, "INVALID_CURSOR");
  }
  assert.equal(state.operations.some(op => op.table === "hub_project_messages"), false);
});
