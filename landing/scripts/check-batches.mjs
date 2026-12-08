// Checks public/batches.json (edited by hand) so a typo fails the build instead of silently
// emptying the batch list on the live site. Runs as part of `npm run build`.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Optional argument: another file to check (default public/batches.json).
const file = process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "batches.json");
const PROGRAMS = ["Foundation", "Integrator", "Specialist"];

const fail = (msg) => {
  console.error(`public/batches.json: ${msg}`);
  process.exit(1);
};

let data;
try {
  data = JSON.parse(await readFile(file, "utf8"));
} catch (err) {
  fail(err.code === "ENOENT" ? "file is missing" : `not valid JSON (${err.message}). Check for a missing comma or quote.`);
}

if (data.notice !== undefined && typeof data.notice !== "string") fail(`"notice" must be text (or "")`);
if (!Array.isArray(data.batches)) fail(`"batches" must be a list: "batches": [ ... ]`);

const isRealDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};

const today = new Date().toISOString().slice(0, 10);
const errors = [];
data.batches.forEach((b, i) => {
  const where = `batch ${i + 1}${b && typeof b.program === "string" ? ` (${b.program} ${b.start ?? ""})` : ""}`;
  if (!b || typeof b !== "object") return errors.push(`${where}: must be { "program": ..., "start": ... }`);
  if (typeof b.program !== "string" || !b.program.trim()) errors.push(`${where}: "program" is missing`);
  else if (!PROGRAMS.includes(b.program)) errors.push(`${where}: program should be one of ${PROGRAMS.join(", ")}`);
  if (typeof b.start !== "string" || !isRealDate(b.start)) errors.push(`${where}: "start" must be a real date written YYYY-MM-DD, e.g. "2027-01-11"`);
  if (b.seatsLeft !== undefined && !(Number.isInteger(b.seatsLeft) && b.seatsLeft >= 0)) errors.push(`${where}: "seatsLeft" must be a whole number, 0 or more (no quotes)`);
  for (const key of ["timing", "status"]) if (b[key] !== undefined && typeof b[key] !== "string") errors.push(`${where}: "${key}" must be text in quotes`);
});
if (errors.length) fail(`\n  - ${errors.join("\n  - ")}`);

const upcoming = data.batches.filter((b) => b.start >= today).length;
console.log(`batches: ${data.batches.length} listed, ${upcoming} upcoming${upcoming === 0 ? " (the site will show 'ask us for the next start date')" : ""}`);
