import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "../src/server/app.ts";
import { FIELDS, NOCODB_FORM_URL, type Registration } from "../src/server/registration.ts";
import { FileEnquiryStore } from "../src/server/store.ts";

let base = "";
let dataDir = "";
let close: () => void = () => {};

// Registrations the app "sent to NocoDB" (a stub: tests never reach the real form).
const sent: Registration[] = [];
let nocodbDown = false;

const NOCODB_FORM = "https://app.nocodb.com/nc/form/5500795e-dd8f-4758-ae46-6c3625a4bdee";

// Two enquiries saved by the old built-in form.
const saved = [
  { id: "1", createdAt: "2026-10-01T10:00:00.000Z", name: "Ravi Kumar", phone: "+919502318939", email: "ravi@example.com", program: "Specialist", status: "Working professional" },
  { id: "2", createdAt: "2026-10-02T10:00:00.000Z", name: "Asha", phone: "+919502318940", email: "asha@example.com", program: "Foundation", status: "Student" },
];

before(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), "iautomatia-test-"));
  await writeFile(path.join(dataDir, "enquiries.jsonl"), saved.map((e) => JSON.stringify(e)).join("\n") + "\n", "utf8");
  const app = createApp({
    publicDir: path.resolve("public"),
    store: new FileEnquiryStore(dataDir),
    adminToken: "secret-token",
    submitRegistration: async (record) => {
      if (nocodbDown) throw new Error("NocoDB unreachable");
      sent.push(record);
    },
  });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => server.close();
});

after(async () => {
  close();
  await rm(dataDir, { recursive: true, force: true });
});

test("serves the landing page with security headers", async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /iAutomatia/);
  assert.match(res.headers.get("content-security-policy") ?? "", /default-src 'self'/);
});

test("serves each page at a clean URL, with its own title and the current menu item marked", async () => {
  const pages = { "/programs": "Programs &amp; Fees", "/syllabus": "Syllabus", "/lab": "Lab &amp; Projects", "/faq": "FAQ", "/contact": "Book a Free Lab Demo" };
  for (const [url, title] of Object.entries(pages)) {
    const res = await fetch(base + url);
    assert.equal(res.status, 200, url);
    const html = await res.text();
    assert.match(html, new RegExp(`<title>${title} \|`), url);
    assert.match(html, new RegExp(`href="${url}"[^>]*aria-current="page"`), url);
    assert.equal(html.match(/aria-current="page"/g)?.length, 1, url);
  }
});

test("answers unknown pages with the 404 page", async () => {
  const res = await fetch(`${base}/no-such-page`);
  assert.equal(res.status, 404);
  assert.match(await res.text(), /couldn&rsquo;t find that page/);
});

const VALID = {
  name: "Ravi Kumar",
  email: "ravi@example.com",
  phone: "+91 98765 43210",
  college: "JNTU Hyderabad",
  year: "Final Year",
  branch: "EEE",
  track: "3Months",
  website: "",
};

const postJson = (body: unknown) =>
  fetch(`${base}/api/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

test("contact page has its own registration form (no slow NocoDB embed), with the NocoDB form as a backup link", async () => {
  const res = await fetch(`${base}/contact`);
  const html = await res.text();
  assert.match(html, /<form[^>]+action="\/api\/register"/);
  assert.doesNotMatch(html, /<iframe/);
  assert.match(html, new RegExp(`href="${NOCODB_FORM_URL}`));
  assert.doesNotMatch(res.headers.get("content-security-policy") ?? "", /nocodb/);
});

test("the form's fields and dropdown options match what the server accepts", async () => {
  const html = await (await fetch(`${base}/contact`)).text();
  for (const field of FIELDS) {
    assert.match(html, new RegExp(`name="${field.name}"`), field.name);
    if (!field.options) continue;
    const start = html.indexOf(`name="${field.name}"`);
    const select = html.slice(start, html.indexOf("</select>", start));
    const values = [...select.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(values, [...field.options], field.name);
  }
});

test("a valid registration is sent on under the NocoDB column names", async () => {
  sent.length = 0;
  const res = await postJson(VALID);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.deepEqual(sent, [
    {
      "Student Name": "Ravi Kumar",
      Email: "ravi@example.com",
      Phone: "+919876543210",
      "College Name": "JNTU Hyderabad",
      "Current year of study": "Final Year",
      "Branch / Department": "EEE",
      "Preferred Upskilling Track": "3Months",
    },
  ]);
});

test("an incomplete or invalid registration gets per-field messages and is not sent", async () => {
  sent.length = 0;
  const res = await postJson({ ...VALID, name: " ", email: "ravi@", phone: "12345", branch: "Biology" });
  assert.equal(res.status, 400);
  const body = (await res.json()) as { errors: Record<string, string> };
  assert.deepEqual(Object.keys(body.errors).sort(), ["branch", "email", "name", "phone"]);
  assert.equal(sent.length, 0);
});

test("bots that fill the hidden field get a thank-you but nothing is sent", async () => {
  sent.length = 0;
  const res = await postJson({ ...VALID, website: "http://spam.example" });
  assert.equal(res.status, 200);
  assert.equal(sent.length, 0);
});

test("when NocoDB can't be reached the visitor is told so", async () => {
  nocodbDown = true;
  try {
    const res = await postJson(VALID);
    assert.equal(res.status, 502);
    assert.match(((await res.json()) as { message: string }).message, /couldn't send/);
  } finally {
    nocodbDown = false;
  }
});

test("a plain form post (JavaScript off) is redirected to the thank-you page", async () => {
  sent.length = 0;
  const res = await fetch(`${base}/api/register`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(VALID).toString(),
    redirect: "manual",
  });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), "/thanks");
  assert.equal(sent.length, 1);
  assert.equal((await fetch(`${base}/thanks`)).status, 200);
});

test("no longer accepts enquiries itself", async () => {
  const res = await fetch(`${base}/api/enquiries`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  assert.equal(res.status, 404);
});

test("lists past enquiries only with the admin token", async () => {
  assert.equal((await fetch(`${base}/api/enquiries`)).status, 401);
  const res = await fetch(`${base}/api/enquiries`, { headers: { Authorization: "Bearer secret-token" } });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { enquiries: { id: string }[] };
  assert.deepEqual(body.enquiries.map((e) => e.id), ["2", "1"]); // newest first
});
