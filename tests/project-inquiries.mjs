import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const require = createRequire(import.meta.url);
const moduleUrl = source => "data:text/javascript;base64," + Buffer.from(source).toString("base64");
async function compile(relative, imports) {
  const source = await readFile(new URL(relative, import.meta.url), "utf8");
  let code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const [specifier, value] of Object.entries(imports)) code = code.replaceAll(JSON.stringify(specifier), JSON.stringify(value));
  return moduleUrl(code);
}

// Exercise the real HTTP handler and request guards. Replace only persistence:
// these checks never send messages or create records in a live database.
const state = { calls: [], error: null, emails: [], emailError: false };
globalThis[Symbol.for("geofox.inquiry-test")] = state;
const database = moduleUrl(`
  export async function createTicket(input, request) {
    const state = globalThis[Symbol.for("geofox.inquiry-test")];
    state.calls.push({ input, request });
    if (state.error) throw state.error;
    return { id: "internal-test-id", reference: "GFX-TEST-INQUIRY", createdAt: "2026-11-30T18:00:00Z" };
  }
`);
const email = moduleUrl(`export async function sendInquiryEmails(input) { const state = globalThis[Symbol.for("geofox.inquiry-test")]; state.emails.push(input); if (state.emailError) throw new Error("mail failed"); }`);
const http = await compile("../lib/security/http.ts", {
  "next/server": pathToFileURL(require.resolve("next/server")).href,
});
const { POST } = await import(await compile("../app/api/inquiries/route.ts", {
  "@/lib/hub/data": database,
  "@/lib/inquiries/email": email,
  "@/lib/inquiries/options": new URL("../lib/inquiries/options.ts", import.meta.url).href,
  "@/lib/security/http": http,
}));

const oldVercel = process.env.VERCEL;
const oldNodeEnv = process.env.NODE_ENV;
beforeEach(() => { state.calls = []; state.error = null; state.emails = []; state.emailError = false; process.env.VERCEL = "1"; process.env.NODE_ENV = "production"; });
after(() => {
  if (oldVercel === undefined) delete process.env.VERCEL; else process.env.VERCEL = oldVercel;
  if (oldNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldNodeEnv;
  delete globalThis[Symbol.for("geofox.inquiry-test")];
});
const valid = {
  name: "Example Client", email: "example@example.test", company: "Example Company", service: "portal",
  details: "We would like a customer portal for our service business.", budget: "Still exploring", timeline: "In 1–3 months", website: "",
};
function request(body = valid, headers = {}) {
  const values = { "content-type": "application/json", origin: "https://www.geofoxapps.com", "x-vercel-forwarded-for": "203.0.113.52", ...headers };
  for (const name of Object.keys(values)) if (values[name] === null) delete values[name];
  return new Request("https://www.geofoxapps.com/api/inquiries", { method: "POST", headers: values, body: typeof body === "string" ? body : JSON.stringify(body) });
}
async function reject(body, headers, status, code) {
  const response = await POST(request(body, headers));
  assert.equal(response.status, status);
  assert.equal((await response.json()).code, code);
  assert.equal(state.calls.length, 0);
  assert.equal(state.emails.length, 0);
}

test("project inquiries persist in the fixed Geofox Services inbox with full contact details", async () => {
  const response = await POST(request({ ...valid, appSlug: "novanook", category: "safety", customerId: "forged", ip: "attacker-value" }));
  assert.equal(response.status, 201);
  assert.equal(state.calls.length, 1);
  const { input, request: context } = state.calls[0];
  assert.equal(input.appSlug, "geofox-services");
  assert.equal(input.category, "general");
  assert.equal(input.customerId, null);
  assert.equal(context.ip, "203.0.113.52");
  assert.match(input.subject, /^Project inquiry · Portal or business system · Example Client$/);
  for (const value of [valid.name, valid.email, valid.company, valid.budget, valid.timeline, valid.details]) assert.ok(input.body.includes(value));
  assert.deepEqual(await response.json(), { data: { received: true } });
  assert.deepEqual(state.emails, [{ id: "internal-test-id", email: valid.email, subject: input.subject, details: input.body }]);
  assert.match(response.headers.get("cache-control"), /no-store/);
});

test("optional fields can be absent and contact email is normalized", async () => {
  const response = await POST(request({ name: " New Client ", email: " PERSON@EXAMPLE.TEST ", service: "not-sure", details: "I have a new idea and would like help defining the right scope." }));
  assert.equal(response.status, 201);
  assert.equal(state.calls[0].input.email, "person@example.test");
  assert.ok(state.calls[0].input.body.includes("Company or organization: Not provided"));
});

test("missing or cross-site origins cannot submit an inquiry", async () => {
  await reject(valid, { origin: null }, 403, "ORIGIN_REJECTED");
  await reject(valid, { origin: "https://outside.example" }, 403, "ORIGIN_REJECTED");
  await reject(valid, { "sec-fetch-site": "cross-site" }, 403, "ORIGIN_REJECTED");
});

test("invalid and oversized JSON is rejected before persistence", async () => {
  await reject("not-json", {}, 400, "INVALID_JSON");
  await reject(valid, { "content-type": "text/plain" }, 415, "JSON_REQUIRED");
  await reject({ ...valid, details: "x".repeat(49_000) }, {}, 413, "REQUEST_TOO_LARGE");
});

test("honeypot submissions are rejected", async () => {
  await reject({ ...valid, website: "https://spam.example" }, {}, 400, "REQUEST_REJECTED");
});

test("required contact data, known services, timing, and bounded details are validated", async () => {
  for (const patch of [
    { name: "" }, { email: "missing-at-sign" }, { service: "unknown" }, { timeline: "not-a-listed-option" },
    { details: "short" }, { details: "x".repeat(9001) }, { name: "x".repeat(101) },
    { email: "person@example.test\nBcc:other@example.test" }, { company: "Line one\nLine two" },
  ]) await reject({ ...valid, ...patch }, {}, 400, "INVALID_INPUT");
});

test("production requires the trusted hosting IP header and ignores spoofed alternatives", async () => {
  await reject({ ...valid, ip: "203.0.113.52" }, { "x-vercel-forwarded-for": null, "x-forwarded-for": "203.0.113.52" }, 503, "REQUEST_UNVERIFIED");
  await reject(valid, { "x-vercel-forwarded-for": "not-an-ip" }, 503, "REQUEST_UNVERIFIED");
  delete process.env.VERCEL;
  await reject(valid, {}, 503, "REQUEST_UNVERIFIED");
});

test("database and rate-limit failures never produce a success receipt", async () => {
  state.error = Object.assign(new Error("Too many requests. Please wait before trying again."), { name: "HubError", status: 429, code: "RATE_LIMITED" });
  let response = await POST(request());
  assert.equal(response.status, 429);
  let body = await response.json();
  assert.equal(body.code, "RATE_LIMITED");
  assert.equal(body.data, undefined);
  state.error = new Error("private database details");
  response = await POST(request());
  assert.equal(response.status, 500);
  body = await response.json();
  assert.equal(body.data, undefined);
  assert.equal(JSON.stringify(body).includes("private database details"), false);
});


test("mail failure does not discard saved inquiry or invite duplicate submission", async () => {
  state.emailError = true;
  const response = await POST(request());
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { data: { received: true } });
  assert.equal(state.calls.length, 1);
  assert.equal(state.emails.length, 1);
});

test("inquiry email sends only to configured owner and fixed acknowledgment to contact", async () => {
  const { sendInquiryEmails } = await import(await compile("../lib/inquiries/email.ts", {"server-only": moduleUrl("export {};")}));
  const keys = ["RESEND_API_KEY", "INQUIRY_FROM_EMAIL", "INQUIRY_TO_EMAIL"];
  const prior = keys.map(key => process.env[key]);
  const original = globalThis.fetch;
  const sent = [];
  try {
    process.env.RESEND_API_KEY = "test-key";
    process.env.INQUIRY_FROM_EMAIL = "support@example.test";
    process.env.INQUIRY_TO_EMAIL = "owner@example.test";
    globalThis.fetch = async (url, options) => { sent.push({url, ...options, body: JSON.parse(options.body)}); return new Response(JSON.stringify({id:"test-receipt"}), {status:200}); };
    assert.deepEqual(await sendInquiryEmails({id:"test", email:"client@example.test", subject:"Project inquiry", details:"Private project details"}), {notification:"accepted", acknowledgment:"accepted"});
    assert.deepEqual(sent.map(item=>item.body.to), [["owner@example.test"], ["client@example.test"]]);
    assert.equal(sent[0].body.reply_to, "client@example.test");
    assert.equal(sent[1].body.text.includes("Private project details"), false);
    assert.notEqual(sent[0].headers["Idempotency-Key"], sent[1].headers["Idempotency-Key"]);
    delete process.env.RESEND_API_KEY;
    assert.deepEqual(await sendInquiryEmails({id:"test2",email:"client@example.test",subject:"test",details:"test"}), {notification:"not_configured",acknowledgment:"not_configured"});
    assert.equal(sent.length, 2);
  } finally {
    globalThis.fetch = original;
    keys.forEach((key,i) => { if (prior[i] === undefined) delete process.env[key]; else process.env[key] = prior[i]; });
  }
});
