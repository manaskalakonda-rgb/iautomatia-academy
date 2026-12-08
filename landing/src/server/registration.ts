// Registration ("Book a free demo") form on /contact.
// The form is plain HTML on our page, so it shows instantly; the server checks each submission and forwards it
// to the NocoDB shared form, so registrations land in the same NocoDB table ("Students Database") as before.
// (The embedded NocoDB form took 6-8 s to start, even with everything cached.)
//
// If you change the form in NocoDB (fields or dropdown options), update FIELDS below and src/pages/contact.html.
// `npm run check:form` compares this file with the live NocoDB form.

/** The NocoDB shared form registrations are sent to (the id in its URL: https://app.nocodb.com/nc/form/<id>). */
export const NOCODB_FORM_ID = "5500795e-dd8f-4758-ae46-6c3625a4bdee";
export const NOCODB_FORM_URL = `https://app.nocodb.com/nc/form/${NOCODB_FORM_ID}`;
const NOCODB_SUBMIT_URL = `https://app.nocodb.com/api/v1/db/public/shared-view/${NOCODB_FORM_ID}/rows`;

export interface Field {
  /** Name of the input in the page's form. */
  name: string;
  /** Column title in NocoDB (what the record is saved under). */
  column: string;
  /** Label shown in error messages. */
  label: string;
  kind: "text" | "email" | "phone" | "select";
  maxLength?: number;
  options?: readonly string[];
}

export const FIELDS: readonly Field[] = [
  { name: "name", column: "Student Name", label: "Full name", kind: "text", maxLength: 100 },
  { name: "email", column: "Email", label: "Email address", kind: "email", maxLength: 254 },
  { name: "phone", column: "Phone", label: "Contact number", kind: "phone" },
  { name: "college", column: "College Name", label: "College / university name", kind: "text", maxLength: 150 },
  { name: "year", column: "Current year of study", label: "Current year of study", kind: "select", options: ["B Tech 1st year", "B Tech 2nd year", "B Tech 3rd year", "Final Year", "Graduated"] },
  { name: "branch", column: "Branch / Department", label: "Branch / department", kind: "select", options: ["ECE", "EEE", "Mechanical", "Civil", "Computer Science"] },
  { name: "track", column: "Preferred Upskilling Track", label: "Preferred upskilling track", kind: "select", options: ["3Months", "6 Months"] },
];

/** Hidden field real visitors never fill in; bots that fill every field get a fake "thank you". */
export const HONEYPOT = "website";

export type Registration = Record<string, string>;
export type FieldErrors = Record<string, string>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Indian or international number: keeps a leading + and the digits; 10 to 13 digits. */
export function normalisePhone(value: string): string | null {
  const trimmed = value.trim();
  if (!/^\+?[\d\s\-().]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 13) return null;
  return (trimmed.startsWith("+") ? "+" : "") + digits;
}

/** Checks a submission; returns the cleaned values keyed by NocoDB column, or the errors keyed by field name. */
export function validateRegistration(body: unknown): { record: Registration } | { errors: FieldErrors } {
  const input = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const record: Registration = {};
  const errors: FieldErrors = {};

  for (const field of FIELDS) {
    const raw = typeof input[field.name] === "string" ? (input[field.name] as string).trim().replace(/\s+/g, " ") : "";
    if (!raw) {
      errors[field.name] = `Please enter your ${field.label.toLowerCase()}.`;
      if (field.kind === "select") errors[field.name] = `Please choose your ${field.label.toLowerCase()}.`;
      continue;
    }
    if (field.maxLength && raw.length > field.maxLength) {
      errors[field.name] = `${field.label} is too long.`;
      continue;
    }
    if (field.kind === "email" && !EMAIL.test(raw)) {
      errors[field.name] = "Please enter a valid email address, e.g. name@example.com.";
      continue;
    }
    if (field.kind === "phone") {
      const phone = normalisePhone(raw);
      if (!phone) errors[field.name] = "Please enter a valid phone number, e.g. 98765 43210.";
      else record[field.column] = phone;
      continue;
    }
    if (field.kind === "select" && !field.options?.includes(raw)) {
      errors[field.name] = `Please choose your ${field.label.toLowerCase()} from the list.`;
      continue;
    }
    record[field.column] = raw;
  }
  return Object.keys(errors).length ? { errors } : { record };
}

/** Sends a checked registration to the NocoDB shared form, the same way NocoDB's own form page does. */
export async function submitToNocoDB(record: Registration): Promise<void> {
  const body = new FormData();
  body.append("data", JSON.stringify(record));
  const res = await fetch(NOCODB_SUBMIT_URL, { method: "POST", body, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error(`NocoDB form submission failed: HTTP ${res.status} ${detail}`);
  }
}
