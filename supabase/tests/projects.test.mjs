import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const ids = Object.fromEntries(["owner", "admin", "alice", "bob", "unverified", "banned", "deleted", "inactive"].map(key => [key, randomUUID()]));
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,banned_until timestamptz,deleted_at timestamptz);
  create schema storage;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon,authenticated,service_role;
  grant select,insert,update,delete on storage.objects to anon,authenticated,service_role;
  create policy legacy_public_storage on storage.objects for all to anon,authenticated using(true) with check(true);
`);
for (const [key, id] of Object.entries(ids)) {
  await db.query("insert into auth.users values($1,$2,$3,$4,$5)", [id, `${key === "alice" ? "Alice" : key}@example.test`, key === "unverified" ? null : "2026-11-01T00:00:00Z", key === "banned" ? "2099-01-01T00:00:00Z" : null, key === "deleted" ? "2026-11-01T00:00:00Z" : null]);
}
await db.exec(await readFile(new URL("../migrations/202611030001_geofox_hub.sql", import.meta.url), "utf8"));
await db.exec(await readFile(new URL("../migrations/20261103134124_customer_app_support.sql", import.meta.url), "utf8"));
await db.exec(await readFile(new URL("../seeds/geofox-services.sql", import.meta.url), "utf8"));
for (const key of ["owner", "admin", "banned", "unverified", "inactive"]) {
  await db.query("insert into public.hub_staff(user_id,display_name,role,active) values($1,$2,$3,$4)", [ids[key], key, key === "admin" ? "admin" : "owner", key !== "inactive"]);
}
const migration = await readFile(new URL("../migrations/20261201135644_geofox_client_projects.sql", import.meta.url), "utf8");
await db.exec(migration);
const uploadMigration = await readFile(new URL("../migrations/20261201140823_geofox_projects_complete_upload.sql", import.meta.url), "utf8");
await db.exec(uploadMigration);
for (const [key, id] of Object.entries(ids)) await db.query("insert into public.hub_portal_accounts(user_id,display_name) values($1,$2)", [id, key]);
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const denied = (call, code = "42501") => assert.rejects(call, error => error.code === code);
const call = async (name, params = []) => (await one(`select public.${name}(${params.map((_, i) => `$${i + 1}`).join(",")}) as result`, params)).result;
async function rpc(name, params = []) {
  await db.exec("set role service_role");
  try { return await call(name, params); }
  finally { await db.exec("reset role"); }
}
async function client(name = "Alice", email = "alice@example.test") {
  return (await one("insert into public.hub_clients(name,email,created_by) values($1,$2,$3) returning id", [name, email, ids.owner])).id;
}
async function project(clientId) {
  return (await one("insert into public.hub_projects(client_id,title,created_by) values($1,'Website build',$2) returning id", [clientId, ids.owner])).id;
}
async function inquiry(email = "alice@example.test", app = "geofox-services") {
  const id = (await one("insert into public.hub_tickets(app_slug,email,subject) values($1,$2,'Project inquiry') returning id", [app, email])).id;
  await db.query("insert into public.hub_ticket_messages(ticket_id,body,author_kind,internal) values($1,$2,'guest',false)", [id, `PROJECT INQUIRY\nName: Alice Client\nEmail: ${email}\nCompany or organization: Acme Studio\n\nPROJECT DETAILS\nBuild a new website with a client portal.`]);
  await db.query("insert into public.hub_ticket_messages(ticket_id,body,author_id,author_name,author_kind,internal) values($1,'PRIVATE QUOTE NEGOTIATION',$2,'Owner','staff',true)", [id, ids.owner]);
  return id;
}
const can = (user, projectId) => rpc("hub_projects_can_access", [user, projectId]);
const grant = (clientId, user, active, actor = ids.owner) => rpc("hub_projects_set_member", [actor, clientId, user, active]);
const claim = user => rpc("hub_projects_claim_invites", [user]);
const convert = (ticket, opts = {}) => rpc("hub_projects_convert_inquiry", [opts.actor || ids.owner, ticket, opts.title || "Client website", opts.description || "Website design and build", opts.clientId || null]);

await test("migration is additive, repeatable, and rejects every direct browser table/RPC access", async () => {
  await db.exec(migration);
  await db.exec(uploadMigration);
  const tables = ["hub_portal_accounts", "hub_portal_app_grants", "hub_clients", "hub_client_members", "hub_client_invites", "hub_projects", "hub_project_messages", "hub_project_files", "hub_project_activity", "hub_project_reads"];
  for (const table of tables) {
    assert.equal((await one("select relrowsecurity from pg_class where oid=$1::regclass", [`public.${table}`])).relrowsecurity, true);
    for (const role of ["anon", "authenticated"]) assert.equal((await one("select has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE') as allowed", [role, `public.${table}`])).allowed, false);
    assert.equal((await one("select has_table_privilege('service_role',$1,'SELECT,INSERT,UPDATE,DELETE') as allowed", [`public.${table}`])).allowed, true);
  }
  const fns = (await db.query("select p.oid::regprocedure::text name,prosecdef,proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'hub_projects_%'")).rows;
  assert.equal(fns.length, 9);
  for (const fn of fns) {
    assert.equal(fn.prosecdef, false);
    assert.ok(fn.proconfig.includes('search_path=""'));
    for (const role of ["anon", "authenticated"]) assert.equal((await one("select has_function_privilege($1,$2,'EXECUTE') as allowed", [role, fn.name])).allowed, false);
  }
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    try {
      for (const table of tables) await denied(() => db.query(`select * from public.${table}`));
      await denied(() => call("hub_projects_claim_invites", [ids.alice]));
      await denied(() => call("hub_projects_set_member", [ids.owner, randomUUID(), ids.alice, true]));
      await denied(() => db.query("select geofox_projects_private.verified_email($1)", [ids.owner]));
    } finally { await db.exec("reset role"); }
  }
});

await test("signup profiles grant no apps, clients, staff, or project access", async () => {
  const c = await client(); const p = await project(c);
  assert.equal(await can(ids.alice, p), false);
  assert.equal(await can(ids.bob, p), false);
  assert.equal((await one("select count(*)::int n from public.hub_portal_app_grants")).n, 0);
  assert.equal((await one("select count(*)::int n from public.hub_client_members")).n, 0);
  assert.equal((await one("select count(*)::int n from public.hub_staff where user_id=$1", [ids.alice])).n, 0);
  assert.equal(await can(ids.owner, p), true);
});

await test("only verified active owner may grant membership or convert inquiries", async () => {
  const c = await client(); const ticket = await inquiry();
  for (const actor of [ids.admin, ids.alice, ids.banned, ids.unverified, ids.inactive, ids.deleted]) {
    await denied(() => grant(c, ids.alice, true, actor));
    await denied(() => convert(ticket, { actor }));
  }
  for (const user of [ids.unverified, ids.banned, ids.deleted]) await denied(() => grant(c, user, true), "22023");
  assert.equal((await one("select count(*)::int n from public.hub_projects where source_ticket_id=$1", [ticket])).n, 0);
});

await test("membership grants isolate separate clients; app revocation and archived clients take effect immediately", async () => {
  const a = await client(); const b = await client("Bob", "bob@example.test");
  const pa = await project(a); const pb = await project(b);
  await grant(a, ids.alice, true); await grant(b, ids.bob, true);
  assert.equal(await can(ids.alice, pa), true);
  assert.equal(await can(ids.alice, pb), false);
  assert.equal(await can(ids.bob, pa), false);
  assert.equal(await can(ids.bob, pb), true);
  await db.query("update public.hub_portal_app_grants set active=false where user_id=$1", [ids.alice]);
  assert.equal(await can(ids.alice, pa), false);
  await grant(a, ids.alice, true);
  await db.query("update public.hub_clients set status='archived' where id=$1", [a]);
  assert.equal(await can(ids.alice, pa), false);
  assert.equal(await can(ids.owner, pa), true);
  await db.query("update public.hub_clients set status='active' where id=$1", [a]);
  await db.query("update public.hub_projects set archived=true where id=$1", [pa]);
  assert.equal(await can(ids.alice, pa), true);
  assert.equal(await can(ids.alice, randomUUID()), false);
  await grant(a, ids.alice, false); await grant(b, ids.bob, false);
});

await test("inquiry conversion is atomic, idempotent, scoped, and never copies internal notes or grants account access", async () => {
  const ticket = await inquiry("new-client@example.test");
  const first = await convert(ticket);
  const second = await convert(ticket);
  assert.equal(first.replayed, false); assert.equal(second.replayed, true);
  assert.equal(first.project_id, second.project_id);
  const c = await one("select name,company,email from public.hub_clients where id=$1", [first.client_id]);
  assert.deepEqual(c, { name: "Alice Client", company: "Acme Studio", email: "new-client@example.test" });
  const messages = (await db.query("select body,internal,author_id from public.hub_project_messages where project_id=$1", [first.project_id])).rows;
  assert.equal(messages.length, 1); assert.equal(messages[0].internal, false); assert.equal(messages[0].author_id, null);
  assert.equal(JSON.stringify(messages).includes("PRIVATE QUOTE NEGOTIATION"), false);
  assert.ok(messages[0].body.includes("Build a new website"));
  assert.equal((await one("select status from public.hub_tickets where id=$1", [ticket])).status, "resolved");
  assert.equal((await one("select count(*)::int n from public.hub_client_members where client_id=$1", [first.client_id])).n, 0);
  const otherTicket = await inquiry("new-client@example.test");
  assert.equal((await convert(otherTicket)).client_id, first.client_id);
  const invalid = await inquiry();
  const before = (await one("select count(*)::int n from public.hub_projects")).n;
  await denied(() => convert(invalid, { clientId: randomUUID() }), "22023");
  assert.equal((await one("select count(*)::int n from public.hub_projects")).n, before);
  assert.equal((await one("select status from public.hub_tickets where id=$1", [invalid])).status, "open");
  await denied(async () => convert(await inquiry("outside@example.test", "novanook")), "P0200");
});

await test("invites require a confirmed matching email; claims are consumed and revoked memberships stay revoked", async () => {
  const c = await client(); const p = await project(c);
  await db.query("insert into public.hub_client_invites(client_id,email,invited_by) values($1,'alice@example.test',$2)", [c, ids.owner]);
  assert.equal(await claim(ids.bob), 0);
  assert.equal(await can(ids.bob, p), false);
  await denied(() => claim(ids.unverified));
  assert.equal(await claim(ids.alice), 1);
  assert.equal(await claim(ids.alice), 0);
  assert.equal(await can(ids.alice, p), true);
  const invite = await one("select active,claimed_by,claimed_at is not null claimed from public.hub_client_invites where client_id=$1", [c]);
  assert.deepEqual(invite, { active: false, claimed_by: ids.alice, claimed: true });
  await grant(c, ids.alice, false);
  assert.equal(await claim(ids.alice), 0);
  assert.equal(await can(ids.alice, p), false);
  const c2 = await client();
  await db.query("insert into public.hub_client_invites(client_id,email,invited_by) values($1,'alice@example.test',$2)", [c2, ids.owner]);
  await grant(c2, ids.alice, false);
  assert.equal(await claim(ids.alice), 0);
  assert.equal((await one("select active from public.hub_portal_app_grants where user_id=$1 and app_slug='projects'", [ids.alice])).active, false);
});

await test("revoking one membership preserves other active clients without overriding explicit app revocation", async () => {
  const a = await client(); const b = await client(); const pa = await project(a); const pb = await project(b);
  await grant(a, ids.alice, true); await grant(b, ids.alice, true);
  await grant(a, ids.alice, false);
  assert.equal(await can(ids.alice, pa), false); assert.equal(await can(ids.alice, pb), true);
  await db.query("update public.hub_portal_app_grants set active=false where user_id=$1", [ids.alice]);
  await grant(a, ids.alice, false);
  assert.equal(await can(ids.alice, pb), false);
  await grant(b, ids.alice, true); await grant(b, ids.alice, false);
  assert.equal((await one("select active from public.hub_portal_app_grants where user_id=$1 and app_slug='projects'", [ids.alice])).active, false);
});

await test("app access revocation atomically cancels every pending invite and cannot be undone by login claims", async () => {
  const a = await client(); const b = await client(); const pa = await project(a);
  await grant(a, ids.alice, true);
  for (const c of [a, b]) await db.query("insert into public.hub_client_invites(client_id,email,invited_by) values($1,'alice@example.test',$2)", [c, ids.owner]);
  await denied(() => rpc("hub_projects_set_app_access", [ids.alice, ids.alice, true]));
  await denied(() => rpc("hub_projects_set_app_access", [ids.owner, ids.unverified, true]), "22023");
  const result = await rpc("hub_projects_set_app_access", [ids.owner, ids.alice, false]);
  assert.deepEqual(result, { user_id: ids.alice, active: false });
  assert.equal(await claim(ids.alice), 0); assert.equal(await can(ids.alice, pa), false);
  assert.equal((await one("select count(*)::int n from public.hub_client_invites where email='alice@example.test' and active")).n, 0);
  await rpc("hub_projects_set_app_access", [ids.owner, ids.alice, true]);
  assert.equal(await can(ids.alice, pa), true);
  await db.query("update auth.users set banned_until='2099-01-01T00:00:00Z' where id=$1", [ids.alice]);
  try {
    await db.query("update public.hub_client_invites set active=true,claimed_by=null where client_id=$1", [b]);
    await rpc("hub_projects_set_app_access", [ids.owner, ids.alice, false]);
    assert.equal((await one("select active from public.hub_client_invites where client_id=$1", [b])).active, false);
  } finally { await db.query("update auth.users set banned_until=null where id=$1", [ids.alice]); }
  assert.equal(await claim(ids.alice), 0); assert.equal(await can(ids.alice, pa), false);
});

await test("private file bucket remains isolated even with unrelated permissive legacy storage policy", async () => {
  const bucket = await one("select public,file_size_limit,allowed_mime_types from storage.buckets where id='hub-projects'");
  assert.equal(bucket.public, false); assert.equal(Number(bucket.file_size_limit), 52_428_800);
  assert.ok(bucket.allowed_mime_types.includes("video/mp4")); assert.ok(bucket.allowed_mime_types.includes("application/pdf"));
  await db.exec("insert into storage.objects(bucket_id,name) values('hub-projects','private.pdf'),('public-assets','public.png')");
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    try {
      assert.equal((await db.query("select * from storage.objects where bucket_id='hub-projects'")).rows.length, 0);
      assert.equal((await db.query("select * from storage.objects where bucket_id='public-assets'")).rows.length, 1);
      await denied(() => db.exec("insert into storage.objects(bucket_id,name) values('hub-projects','attack.pdf')"));
      assert.equal((await db.query("delete from storage.objects where bucket_id='hub-projects' returning id")).rows.length, 0);
    } finally { await db.exec("reset role"); }
  }
});

await test("file metadata enforces size, project path, deliverable privacy, and recoverable deletion", async () => {
  const c = await client(); const p = await project(c);
  async function file({ size = 100, path = `${p}/${randomUUID()}/proof.pdf`, internal = false, kind = "deliverable" } = {}) {
    return one("insert into public.hub_project_files(project_id,uploader_id,name,storage_path,content_type,size,internal,kind) values($1,$2,'proof.pdf',$3,'application/pdf',$4,$5,$6) returning id", [p, ids.owner, path, size, internal, kind]);
  }
  await denied(() => file({ size: 52_428_801 }), "23514");
  await denied(() => file({ size: 0 }), "23514");
  await denied(() => file({ path: `${randomUUID()}/proof.pdf` }), "23514");
  await denied(() => file({ internal: true }), "23514");
  const saved = await file();
  await db.query("update public.hub_project_files set deleted_at=now() where id=$1", [saved.id]);
  assert.equal((await one("select deleted_at is not null removed from public.hub_project_files where id=$1", [saved.id])).removed, true);
});

await test("message retry IDs cannot create duplicate records", async () => {
  const c = await client(); const p = await project(c); const request = randomUUID();
  await db.query("insert into public.hub_project_messages(project_id,author_id,author_name,body,request_id) values($1,$2,'Alice','Please adjust the heading',$3)", [p, ids.alice, request]);
  await denied(() => db.query("insert into public.hub_project_messages(project_id,author_id,author_name,body,request_id) values($1,$2,'Alice','Please adjust the heading',$3)", [p, ids.alice, request]), "23505");
  assert.equal((await one("select count(*)::int n from public.hub_project_messages where author_id=$1 and request_id=$2", [ids.alice, request])).n, 1);
});

await test("atomic messages enforce current client access, internal ownership, and idempotent send retries", async () => {
  const c = await client(); const p = await project(c); const other = await project(await client("Other", "other@example.test"));
  await grant(c, ids.alice, true);
  const request = randomUUID();
  const send = (body = "Please adjust the header", internal = false, actor = ids.alice, projectId = p, requestId = request) => rpc("hub_projects_add_message", [actor, projectId, body, internal, requestId]);
  const first = await send();
  assert.equal(first.replayed, false); assert.equal(first.author_id, ids.alice); assert.equal(first.author_name, "alice");
  const retry = await send();
  assert.equal(retry.id, first.id); assert.equal(retry.replayed, true);
  assert.equal((await one("select count(*)::int n from public.hub_project_activity where project_id=$1", [p])).n, 1);
  assert.equal((await one("select count(*)::int n from public.hub_project_messages where project_id=$1", [p])).n, 1);
  await denied(() => send("Changed retry payload"), "23505");
  await denied(() => send("An internal note", true));
  await denied(() => send("Other client", false, ids.alice, other));
  await denied(() => send("Unapproved account", false, ids.bob));
  await send("Owner private context", true, ids.owner, p, randomUUID());
  assert.equal((await one("select count(*)::int n from public.hub_project_activity where project_id=$1 and internal", [p])).n, 1);
  await grant(c, ids.alice, false);
  await denied(() => send());
  await grant(c, ids.alice, true);
  await db.query("update public.hub_projects set archived=true where id=$1", [p]);
  assert.equal(await can(ids.alice, p), true);
  await denied(() => send(), "P0201");
  await denied(() => send("Owner cannot append to archived thread", false, ids.owner, p, randomUUID()), "P0201");
});

await test("simultaneous message retries produce one conversation entry and one activity", async () => {
  const c = await client(); const p = await project(c); const request = randomUUID();
  await grant(c, ids.bob, true);
  // PGlite queues statements; each RPC still exercises the transaction/advisory-lock
  // retry branch used by separate production connections.
  await db.exec("set role service_role");
  let attempts;
  try { attempts = await Promise.all(Array.from({ length: 5 }, () => call("hub_projects_add_message", [ids.bob, p, "The selected image looks good", false, request]))); }
  finally { await db.exec("reset role"); }
  assert.equal(new Set(attempts.map(message => message.id)).size, 1);
  assert.equal(attempts.filter(message => !message.replayed).length, 1);
  assert.equal((await one("select count(*)::int n from public.hub_project_messages where project_id=$1", [p])).n, 1);
  assert.equal((await one("select count(*)::int n from public.hub_project_activity where project_id=$1", [p])).n, 1);
});

await test("deliverable reviews save full feedback, file state, activity and project status together", async () => {
  const c = await client(); const p = await project(c);
  await grant(c, ids.alice, true);
  const f = (await one("insert into public.hub_project_files(project_id,uploader_id,name,storage_path,content_type,size,kind,state) values($1,$2,'Website preview.pdf',$3,'application/pdf',100,'deliverable','ready') returning id", [p, ids.owner, `${p}/${randomUUID()}/preview.pdf`])).id;
  const review = (status = "changes_requested", note = "Please move the button below the image.", actor = ids.alice, fileId = f) => rpc("hub_projects_review_file", [actor, fileId, status, note]);
  await denied(() => review("approved", "", ids.owner));
  await denied(() => review("approved", "", ids.bob));
  await denied(() => review("changes_requested", ""), "22023");
  const note = "Please update these details. " + "A".repeat(3500);
  const first = await review("changes_requested", note);
  assert.equal(first.review_status, "changes_requested"); assert.equal(first.review_note, note);
  assert.equal((await one("select status from public.hub_projects where id=$1", [p])).status, "changes_requested");
  const feedback = await one("select body,internal,author_id from public.hub_project_messages where project_id=$1", [p]);
  assert.ok(feedback.body.endsWith(note)); assert.equal(feedback.internal, false); assert.equal(feedback.author_id, ids.alice);
  assert.ok((await one("select char_length(summary) n from public.hub_project_activity where project_id=$1", [p])).n <= 500);
  await review("changes_requested", note);
  assert.equal((await one("select count(*)::int n from public.hub_project_messages where project_id=$1", [p])).n, 1);
  await review("approved", "Everything looks right now.");
  assert.equal((await one("select count(*)::int n from public.hub_project_messages where project_id=$1", [p])).n, 2);
  assert.equal((await one("select review_status from public.hub_project_files where id=$1", [f])).review_status, "approved");
  assert.equal((await one("select status from public.hub_projects where id=$1", [p])).status, "changes_requested");
  await db.query("update public.hub_projects set archived=true where id=$1", [p]);
  await denied(() => review(), "P0201");
  await db.query("update public.hub_projects set archived=false where id=$1", [p]);
  await db.query("update public.hub_project_files set deleted_at=now() where id=$1", [f]);
  await denied(() => review());
});

await test("message transaction rolls back publication when activity cannot be recorded", async () => {
  const c = await client(); const p = await project(c); const request = randomUUID();
  await grant(c, ids.alice, true);
  await db.exec("alter table public.hub_project_activity add constraint test_reject_activity check (type <> 'message') not valid");
  try {
    await denied(() => rpc("hub_projects_add_message", [ids.alice, p, "A transaction check", false, request]), "23514");
    assert.equal((await one("select count(*)::int n from public.hub_project_messages where project_id=$1", [p])).n, 0);
  } finally { await db.exec("alter table public.hub_project_activity drop constraint test_reject_activity"); }
});

await test("upload completion commits one delivery activity and publishes shared deliverables for review", async () => {
  const c = await client(); const p = await project(c);
  const f = (await one("insert into public.hub_project_files(project_id,uploader_id,name,storage_path,content_type,size,kind) values($1,$2,'Website.pdf',$3,'application/pdf',100,'deliverable') returning id", [p, ids.owner, `${p}/${randomUUID()}`])).id;
  const complete = () => rpc("hub_projects_complete_upload", [ids.owner, f, 100, "application/pdf"]);
  assert.equal((await complete()).state, "ready");
  assert.equal((await one("select status from public.hub_projects where id=$1", [p])).status, "awaiting_review");
  assert.equal((await one("select count(*)::int n from public.hub_project_activity where project_id=$1 and type='deliverable' and not internal", [p])).n, 1);
  await db.query("update public.hub_projects set status='completed' where id=$1", [p]);
  assert.equal((await complete()).state, "ready");
  assert.equal((await one("select count(*)::int n from public.hub_project_activity where project_id=$1", [p])).n, 1);
  assert.equal((await one("select status from public.hub_projects where id=$1", [p])).status, "completed");
});

await test("upload completion rejects mismatched metadata, other uploaders and revoked accounts without publishing", async () => {
  const c = await client(); const p = await project(c);
  await grant(c, ids.alice, true); await grant(c, ids.bob, true);
  const f = (await one("insert into public.hub_project_files(project_id,uploader_id,name,storage_path,content_type,size) values($1,$2,'photo.png',$3,'image/png',100) returning id", [p, ids.alice, `${p}/${randomUUID()}`])).id;
  const complete = (actor = ids.alice, size = 100, type = "image/png") => rpc("hub_projects_complete_upload", [actor, f, size, type]);
  await denied(() => complete(ids.alice, 99), "22023");
  await denied(() => complete(ids.alice, 100, "application/pdf"), "22023");
  await denied(() => complete(ids.bob));
  await denied(() => complete(ids.owner));
  await grant(c, ids.alice, false);
  await denied(() => complete());
  assert.equal((await one("select state from public.hub_project_files where id=$1", [f])).state, "pending");
  assert.equal((await one("select count(*)::int n from public.hub_project_activity where project_id=$1", [p])).n, 0);
  await grant(c, ids.alice, true);
  await db.query("update public.hub_projects set archived=true where id=$1", [p]);
  await denied(() => complete(), "P0201");
  await db.query("update public.hub_projects set archived=false where id=$1", [p]);
  assert.equal((await complete()).state, "ready");
  assert.equal((await one("select status from public.hub_projects where id=$1", [p])).status, "planned");
});

await test("failed delivery activity rolls back upload readiness and project status", async () => {
  const c = await client(); const p = await project(c);
  const f = (await one("insert into public.hub_project_files(project_id,uploader_id,name,storage_path,content_type,size,kind) values($1,$2,'Draft.pdf',$3,'application/pdf',100,'deliverable') returning id", [p, ids.owner, `${p}/${randomUUID()}`])).id;
  await db.exec("alter table public.hub_project_activity add constraint test_reject_delivery check (type <> 'deliverable') not valid");
  try {
    await denied(() => rpc("hub_projects_complete_upload", [ids.owner, f, 100, "application/pdf"]), "23514");
    assert.equal((await one("select state from public.hub_project_files where id=$1", [f])).state, "pending");
    assert.equal((await one("select status from public.hub_projects where id=$1", [p])).status, "planned");
  } finally { await db.exec("alter table public.hub_project_activity drop constraint test_reject_delivery"); }
});

await db.close();
