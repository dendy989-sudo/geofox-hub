import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();

await db.exec(`
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema auth;
  create table auth.users(id uuid primary key, email_confirmed_at timestamptz, banned_until timestamptz, deleted_at timestamptz);
  create schema storage;
  create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated, service_role;
  grant select, insert on storage.objects to anon, authenticated, service_role;
  create policy legacy_storage_policy on storage.objects for all to anon, authenticated using (true) with check (true);
`);

const readMigration = (file) => readFile(new URL(`../migrations/${file}`, import.meta.url), "utf8");
await db.exec(await readMigration("202611030001_geofox_hub.sql"));
await db.exec(await readMigration("20261104151508_company_workspace.sql"));
const inkfoxMigration = await readMigration("20261204161307_inkfox_private_writing.sql");
const scopedMigration = await readMigration("20261204162515_inkfox_scoped_story_context.sql");
await db.exec(inkfoxMigration);
await db.exec(scopedMigration);
await db.exec(await readMigration("20261213200508_inkfox_nonretryable_revision_conflicts.sql"));

const actors = { owner: randomUUID(), otherOwner: randomUUID(), importOwner: randomUUID(), admin: randomUUID(), disabledOwner: randomUUID() };
for (const [name, id] of Object.entries(actors)) {
  await db.query("insert into auth.users(id,email_confirmed_at) values ($1,now())", [id]);
  await db.query("insert into public.hub_staff(user_id,display_name,role,active) values ($1,$2,$3,$4)", [id, name, name === "admin" ? "admin" : "owner", name !== "disabledOwner"]);
}

async function asRole(role, callback) {
  await db.exec(`set role ${role}`);
  try {
    return await callback();
  } finally {
    await db.exec("reset role");
  }
}

const result = async (sql, params = []) => (await db.query(sql, params)).rows[0]?.result;
const load = (actor) => result("select public.hub_inkfox_load($1) as result", [actor]);
const loadStory = (actor, bookId, scope) => result("select public.hub_inkfox_load_scope($1,$2,$3) as result", [actor, bookId, scope]);
const manifest = (actor) => result("select public.hub_inkfox_manifest($1) as result", [actor]);
const document = (actor, revision, kind, id) => result("select public.hub_inkfox_document($1,$2,$3,$4) as result", [actor, revision, kind, id]);
const patch = (changes = {}) => ({ books: [], series: [], deletedBookIds: [], deletedSeriesIds: [], ...changes });
const save = (actor, revision, changes) => result("select public.hub_inkfox_save($1,$2,$3) as result", [actor, revision, changes]);
const code = (expected) => (error) => error.code === expected;
const book = (title, id = randomUUID(), seriesId = null) => ({ id, title, seriesId });
const empty = { books: [], series: [] };

await test("browser roles cannot read Inkfox tables, invoke RPCs, or bypass the private bucket policy", async () => {
  await db.exec(inkfoxMigration);
  await db.exec(scopedMigration);
  assert.equal(await result("select public as result from storage.buckets where id = 'hub-inkfox'"), false);
  await db.exec("insert into storage.objects(bucket_id,name) values ('hub-inkfox','private'), ('public-bucket','public')");
  for (const role of ["anon", "authenticated"]) {
    await asRole(role, async () => {
      await assert.rejects(() => db.query("select * from public.hub_inkfox_revisions"), code("42501"));
      await assert.rejects(() => db.query("select * from public.hub_inkfox_documents"), code("42501"));
      await assert.rejects(() => load(actors.owner), code("42501"));
      await assert.rejects(() => loadStory(actors.owner, randomUUID(), "book"), code("42501"));
      await assert.rejects(() => manifest(actors.owner), code("42501"));
      await assert.rejects(() => document(actors.owner, 0, "book", randomUUID()), code("42501"));
      await assert.rejects(() => save(actors.owner, 0, patch()), code("42501"));
      assert.deepEqual((await db.query("select name from storage.objects")).rows, [{ name: "public" }]);
      await assert.rejects(() => db.exec("insert into storage.objects(bucket_id,name) values ('hub-inkfox','write')"), code("42501"));
    });
  }
});

await test("only active owners can read or write their own library", async () => {
  await asRole("service_role", async () => {
    const first = book("A Book");
    assert.deepEqual(await load(actors.owner), { revision: 0, library: empty });
    for (const actor of [actors.admin, actors.disabledOwner, randomUUID()]) {
      await assert.rejects(() => load(actor), code("42501"));
      await assert.rejects(() => manifest(actor), code("42501"));
      await assert.rejects(() => document(actor, 0, "book", first.id), code("42501"));
      await assert.rejects(() => save(actor, 0, patch({ books: [first] })), code("42501"));
    }
    await assert.rejects(() => save(actors.owner, 0, { books: [] }), code("22023"));
    assert.equal(await save(actors.owner, 0, patch({ books: [first] })), 1);
    assert.deepEqual(await load(actors.owner), { revision: 1, library: { books: [first], series: [] } });
    assert.deepEqual(await manifest(actors.owner), { revision: 1, bookIds: [first.id], seriesIds: [] });
    assert.deepEqual(await document(actors.owner, 1, "book", first.id), first);
    assert.deepEqual(await load(actors.otherOwner), { revision: 0, library: empty });
    await assert.rejects(() => document(actors.otherOwner, 0, "book", first.id), code("P0002"));
  });
});

await test("saving with a stale revision never overwrites a newer library, and retries are idempotent", async () => {
  await asRole("service_role", async () => {
    const actor = actors.otherOwner;
    const first = book("Draft");
    const second = book("Updated", first.id);
    const stale = book("Conflicting", first.id);
    assert.equal(await save(actor, 0, patch({ books: [first] })), 1);
    assert.equal(await save(actor, 0, patch({ books: [first] })), 1);
    await assert.rejects(() => save(actor, 0, patch({ books: [stale] })), code("PT409"));
    assert.equal(await save(actor, 1, patch({ books: [second] })), 2);
    assert.equal(await save(actor, 1, patch({ books: [second] })), 2);
    await assert.rejects(() => save(actor, 1, patch({ books: [stale] })), code("PT409"));
    await assert.rejects(() => save(actor, 0, patch({ books: [first] })), code("PT409"));
    await assert.rejects(() => document(actor, 1, "book", first.id), code("PT409"));
    assert.deepEqual(await load(actor), { revision: 2, library: { books: [second], series: [] } });
  });
});

await test("patches keep untouched books and commit related book and series updates atomically", async () => {
  await asRole("service_role", async () => {
    const actor = actors.owner;
    const [existing] = (await load(actor)).library.books;
    const series = { id: randomUUID(), title: "One Story World" };
    const next = book("A Second Book", undefined, series.id);
    await assert.rejects(() => save(actor, 1, patch({ books: [next] })), code("22023"));
    assert.equal(await save(actor, 1, patch({ books: [next], series: [series] })), 2);
    assert.deepEqual(await document(actor, 2, "book", existing.id), existing);
    assert.deepEqual(await manifest(actor), { revision: 2, bookIds: [existing.id, next.id], seriesIds: [series.id] });
    await assert.rejects(() => save(actor, 2, patch({ deletedSeriesIds: [series.id] })), code("22023"));
    assert.deepEqual(await document(actor, 2, "series", series.id), series);
    assert.equal(await save(actor, 2, patch({ deletedSeriesIds: [series.id], books: [{ ...next, seriesId: null }] })), 3);
    assert.deepEqual(await load(actor), { revision: 3, library: { series: [], books: [existing, { ...next, seriesId: null }] } });
  });
});

await test("story reads include only the chosen book and eligible linked series material", async () => {
  await asRole("service_role", async () => {
    const actor = actors.owner;
    const series = { id: randomUUID(), title: "Lantern Tales" };
    const volumes = [book("Volume One", undefined, series.id), book("Volume Two", undefined, series.id)];
    assert.equal(await save(actor, 3, patch({ books: volumes, series: [series] })), 4);
    assert.deepEqual(await loadStory(actor, volumes[0].id, "book"), { revision: 4, library: { books: [volumes[0]], series: [series] } });
    const linked = await loadStory(actor, volumes[0].id, "series");
    assert.equal(linked.revision, 4);
    assert.deepEqual(linked.library.series, [series]);
    assert.deepEqual(new Set(linked.library.books.map(({ id }) => id)), new Set(volumes.map(({ id }) => id)));
    assert.deepEqual(await loadStory(actors.otherOwner, volumes[0].id, "series"), { revision: 2, library: empty });
  });
});

await test("a stale reviewed import applies nothing and an approved bulk retry does not duplicate books", async () => {
  await asRole("service_role", async () => {
    const actor = actors.importOwner;
    const draft = book("Original draft");
    const updatedDraft = { ...draft, title: "Newer autosave" };
    const importedSeries = { id: randomUUID(), title: "Imported series" };
    const importedBooks = [book("First import", undefined, importedSeries.id), book("Second import", undefined, importedSeries.id)];
    const imported = patch({ books: importedBooks, series: [importedSeries] });

    const baseRevision = await save(actor, 0, patch({ books: [draft] }));
    const currentRevision = await save(actor, baseRevision, patch({ books: [updatedDraft] }));
    await assert.rejects(() => save(actor, baseRevision, imported), code("PT409"));
    assert.deepEqual(await manifest(actor), { revision: currentRevision, bookIds: [draft.id], seriesIds: [] });

    const appliedRevision = await save(actor, currentRevision, imported);
    assert.equal(appliedRevision, currentRevision + 1);
    assert.equal(await save(actor, currentRevision, imported), appliedRevision);
    assert.deepEqual(await document(actor, appliedRevision, "book", draft.id), updatedDraft);
    assert.deepEqual(await document(actor, appliedRevision, "series", importedSeries.id), importedSeries);
    const applied = await manifest(actor);
    assert.deepEqual(new Set(applied.bookIds), new Set([draft.id, ...importedBooks.map(({ id }) => id)]));
    assert.deepEqual(applied.seriesIds, [importedSeries.id]);
  });
});

await db.close();
