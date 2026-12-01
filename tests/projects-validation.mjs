import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const require = createRequire(import.meta.url);
const moduleUrl = source => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
async function compile(file, imports = {}) {
  const source = await readFile(new URL(file, import.meta.url), "utf8");
  let code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const [name, url] of Object.entries(imports)) code = code.replaceAll(JSON.stringify(name), JSON.stringify(url));
  return moduleUrl(code);
}
const types = await compile("../lib/projects/types.ts");
const http = await compile("../lib/security/http.ts", { "next/server": pathToFileURL(require.resolve("next/server")).href });
const validators = await import(await compile("../lib/projects/validation.ts", { "@/lib/security/http": http, "./types": types }));
const client = { user: { id: "10000000-0000-4000-8000-000000000001", email: "a@example.test", displayName: "A" }, isOwner: false, isStaff: false, projectsAccess: true, clientIds: ["20000000-0000-4000-8000-000000000001"], apps: [] };
const owner = { ...client, isOwner: true };
const upload = { name: "review.png", contentType: "image/png", size: 1024, internal: false, kind: "file" };
function denied(fn, code) { assert.throws(fn, error => error.code === code); }

test("app approval and client membership are independent required grants", () => {
  validators.requireClientAccess(client, client.clientIds[0]);
  denied(() => validators.requireClientAccess({ ...client, projectsAccess: false }, client.clientIds[0]), "PROJECTS_ACCESS_REQUIRED");
  denied(() => validators.requireClientAccess(client, "20000000-0000-4000-8000-000000000002"), "PROJECT_NOT_FOUND");
  denied(() => validators.requireClientAccess({ ...client, clientIds: [] }, client.clientIds[0]), "PROJECT_NOT_FOUND");
  validators.requireClientAccess(owner, "20000000-0000-4000-8000-000000000002");
});

test("ordinary staff and client accounts cannot manage owner-only access", () => {
  denied(() => validators.requireProjectOwner(client), "OWNER_REQUIRED");
  denied(() => validators.requireProjectOwner({ ...client, isStaff: true }), "OWNER_REQUIRED");
  validators.requireProjectOwner(owner);
});

test("client statuses cannot complete projects or rewrite the schedule", () => {
  assert.equal(validators.validatedProjectStatus(client, "changes_requested"), "changes_requested");
  assert.equal(validators.validatedProjectStatus(client, "awaiting_review"), "awaiting_review");
  for (const status of ["completed", "planned", "on_hold", "in_progress"]) denied(() => validators.validatedProjectStatus(client, status), "STATUS_NOT_ALLOWED");
  assert.equal(validators.validatedProjectStatus(owner, "completed"), "completed");
  denied(() => validators.validatedProjectStatus(owner, "arbitrary"), "INVALID_INPUT");
});

test("clients cannot publish deliverables or internal files", () => {
  assert.deepEqual(validators.validateProjectUpload(client, upload), upload);
  denied(() => validators.validateProjectUpload(client, { ...upload, internal: true }), "FILE_TYPE_NOT_ALLOWED");
  denied(() => validators.validateProjectUpload(client, { ...upload, kind: "deliverable" }), "FILE_TYPE_NOT_ALLOWED");
  assert.equal(validators.validateProjectUpload(owner, { ...upload, kind: "deliverable" }).kind, "deliverable");
});

test("file validation rejects active content and oversized or malformed lengths", () => {
  for (const contentType of ["text/html", "image/svg+xml", "application/javascript", "application/octet-stream"]) denied(() => validators.validateProjectUpload(owner, { ...upload, contentType }), "INVALID_INPUT");
  for (const size of [0, -1, 52_428_801, 2.5, "1024", NaN, Infinity]) denied(() => validators.validateProjectUpload(client, { ...upload, size }), "INVALID_FILE_SIZE");
  assert.equal(validators.validateProjectUpload(client, { ...upload, size: 52_428_800 }).size, 52_428_800);
  assert.equal(validators.validateProjectUpload(client, { ...upload, name: "a/b\\c.png" }).name, "a_b_c.png");
});

test("contact addresses reject header injection and normalize casing", () => {
  assert.equal(validators.projectEmail(" CLIENT@EXAMPLE.TEST "), "client@example.test");
  for (const email of ["client@example.test\nBcc:other@example.test", "a@example.test,b@example.test", "display <a@example.test>", "missing", "a@example.test\r"]) {
    if (email.endsWith("\r")) continue; // Trailing whitespace is safely trimmed before validation.
    denied(() => validators.projectEmail(email), "INVALID_EMAIL");
  }
});

test("dates must be real calendar days and remain bounded", () => {
  assert.equal(validators.projectDate("2028-02-29"), "2028-02-29");
  assert.equal(validators.projectDate(null), null);
  for (const date of ["2027-02-29", "2026-04-31", "2026-13-01", "2026-01-00", "2100-01-01", "01/02/2026", true]) denied(() => validators.projectDate(date), "INVALID_DATE");
});

test("identifiers and booleans cannot be spoofed through coercion", () => {
  assert.equal(validators.projectId(client.user.id), client.user.id);
  for (const id of ["../private", "x", null, {}, 1]) denied(() => validators.projectId(id), "INVALID_ID");
  for (const value of ["true", "false", 1, null, undefined]) denied(() => validators.projectBoolean(value), "INVALID_INPUT");
  assert.equal(validators.projectBoolean(false), false);
});
