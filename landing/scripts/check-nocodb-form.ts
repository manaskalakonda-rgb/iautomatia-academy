// Compares the site's registration form (src/server/registration.ts) with the live NocoDB form: field names,
// required fields and dropdown options. Run after changing the form in NocoDB:  npm run check:form
// Read-only: it fetches the form's public description, it never submits anything.
import { FIELDS, NOCODB_FORM_ID } from "../src/server/registration.ts";

interface Column { id: string; title: string; uidt: string; system?: boolean; pk?: boolean; colOptions?: { options?: { title: string }[] } }
interface FormColumn { fk_column_id: string; show?: boolean; required?: boolean }

const res = await fetch(`https://app.nocodb.com/api/v2/public/shared-view/${NOCODB_FORM_ID}/meta`);
if (!res.ok) {
  console.error(`Couldn't read the NocoDB form (HTTP ${res.status}). Is it still shared publicly?`);
  process.exit(1);
}
const meta = (await res.json()) as { model: { columns: Column[] }; columns: FormColumn[] };
const formCols = new Map(meta.columns.map((c) => [c.fk_column_id, c]));
const shown = meta.model.columns.filter((c) => !c.system && !c.pk && formCols.get(c.id)?.show);

const problems: string[] = [];
for (const field of FIELDS) {
  const col = shown.find((c) => c.title === field.column);
  if (!col) {
    problems.push(`"${field.column}" is on the website form but not on the NocoDB form (renamed, hidden or deleted?)`);
    continue;
  }
  if (field.options) {
    const live = (col.colOptions?.options ?? []).map((o) => o.title);
    if (JSON.stringify(live) !== JSON.stringify(field.options)) {
      problems.push(`"${field.column}" options differ.\n      NocoDB:  ${JSON.stringify(live)}\n      website: ${JSON.stringify(field.options)}`);
    }
  }
}
for (const col of shown) {
  if (!FIELDS.some((f) => f.column === col.title)) {
    const required = formCols.get(col.id)?.required;
    problems.push(`NocoDB form has a${required ? " required" : "n optional"} field "${col.title}" that the website form doesn't ask for`);
  }
}

if (problems.length) {
  console.error(`The website form is out of step with NocoDB:\n  - ${problems.join("\n  - ")}\nUpdate src/server/registration.ts and src/pages/contact.html.`);
  process.exit(1);
}
console.log(`Website form matches the NocoDB form (${FIELDS.length} fields).`);
