// Builds the site's pages: wraps each src/pages/<name>.html in the shared header/footer
// (src/pages/_layout.html) and writes public/<name>.html. Runs as part of `npm run build`.
// To add a page: create src/pages/<name>.html, add it to PAGES below, and (if it belongs in the menu) to the nav in _layout.html.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const pagesDir = path.join(root, "src", "pages");
const publicDir = path.join(root, "public");

/** name: src/pages/<name>.html -> public/<name>.html (served at /<name>, the home page at /). nav: which menu item is current. */
const PAGES = [
  {
    name: "index",
    nav: "home",
    title: "iAutomatia Academy Hyderabad | Hands-on Cobot & PLC Training",
    description: "Build job-ready industrial automation skills in 12 weeks with hands-on training on real cobots and Siemens, Mitsubishi and Allen-Bradley PLCs in Hyderabad.",
  },
  {
    name: "programs",
    nav: "programs",
    title: "Programs & Fees | iAutomatia Academy Hyderabad",
    description: "Foundation (4 weeks), Integrator (8 weeks) and Specialist (12 weeks) cobot and PLC programs in Hyderabad: outcomes, fees, EMI and career support.",
  },
  {
    name: "syllabus",
    nav: "syllabus",
    title: "12-Week Syllabus | iAutomatia Academy Hyderabad",
    description: "Week-by-week syllabus: PLC fundamentals, cobot programming, Modbus TCP and Profinet, vision-guided picking, multi-brand PLCs and a capstone automation cell.",
  },
  {
    name: "lab",
    nav: "lab",
    title: "Lab & Projects | iAutomatia Academy Hyderabad",
    description: "Train on 6-axis cobots, Siemens, Mitsubishi and Allen-Bradley PLC trainers, vision sensors and industrial networks, and build working automation cells.",
  },
  {
    name: "faq",
    nav: "faq",
    title: "FAQ | iAutomatia Academy Hyderabad",
    description: "Answers on eligibility, hands-on time, batch timings, fees and EMI, certificates and placement support at iAutomatia Academy.",
  },
  {
    name: "contact",
    nav: "contact",
    title: "Book a Free Lab Demo | iAutomatia Academy Hyderabad",
    description: "Visit our Hyderabad center: watch a cobot run, see the PLC panels and talk to an instructor before you choose a program. Free, no payment needed.",
  },
  {
    // Shown after the registration form is sent with JavaScript off (with JavaScript the thank-you appears in place).
    name: "thanks",
    title: "Thank you | iAutomatia Academy Hyderabad",
    description: "Your demo booking was received.",
    head: `  <meta name="robots" content="noindex" />
`,
  },
  {
    name: "404",
    title: "Page not found | iAutomatia Academy Hyderabad",
    description: "This page does not exist.",
  },
];

const escapeAttr = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const layout = await readFile(path.join(pagesDir, "_layout.html"), "utf8");

for (const page of PAGES) {
  const content = (await readFile(path.join(pagesDir, `${page.name}.html`), "utf8")).trimEnd();
  const html = layout
    .replace(/\{\{current:(\w+)\}\}/g, (_, nav) => (nav === page.nav ? ' aria-current="page"' : ""))
    .replace("{{title}}", () => escapeAttr(page.title))
    .replace("{{description}}", () => escapeAttr(page.description))
    .replace("{{head}}", () => page.head ?? "")
    .replace("{{content}}", () => content);
  const leftover = html.match(/\{\{[^}]*\}\}/);
  if (leftover) throw new Error(`src/pages/_layout.html: unknown slot ${leftover[0]}`);
  await writeFile(path.join(publicDir, `${page.name}.html`), html);
}

console.log(`pages: ${PAGES.map((p) => `${p.name}.html`).join(", ")}`);
