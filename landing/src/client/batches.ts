// Upcoming batches: reads /batches.json (edited by staff), drops batches that have already started,
// and fills the notification bar (every page) and each [data-batches] list (Home, Programs).
// The pure functions are exported for tests; nothing here touches the DOM until initBatches() runs.

export interface Batch {
  program: string;
  /** Start date, YYYY-MM-DD. */
  start: string;
  timing?: string;
  seatsLeft?: number;
  status?: string;
}

export interface BatchData {
  /** Optional message for the notification bar; when empty the bar announces the next batch. */
  notice?: string;
  batches: Batch[];
}

export type SeatLevel = "open" | "urgent" | "full";

const PROGRAM_WEEKS: Record<string, number> = { Foundation: 4, Integrator: 8, Specialist: 12 };
const FEW_SEATS = 3;

/** Parses YYYY-MM-DD as a local date at midnight, or null when it isn't a real date. */
export function parseDate(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const date = new Date(year, month, day);
  return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day ? date : null;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Batches starting today or later, soonest first. Entries without a program or a valid start date are skipped. */
export function upcomingBatches(data: unknown, today: Date = new Date()): Batch[] {
  const list = (data as { batches?: unknown } | null)?.batches;
  if (!Array.isArray(list)) return [];
  const from = startOfDay(today).getTime();
  return list
    .filter((b): b is Batch => typeof b?.program === "string" && b.program.trim() !== "" && typeof b.start === "string")
    .map((batch) => ({ batch, date: parseDate(batch.start) }))
    .filter((x): x is { batch: Batch; date: Date } => x.date !== null && x.date.getTime() >= from)
    .sort((x, y) => x.date.getTime() - y.date.getTime())
    .map((x) => x.batch);
}

/** Seat line for a batch: a custom status wins, otherwise it comes from seatsLeft. */
export function batchStatus(batch: Batch): { label: string; level: SeatLevel } {
  const seats = typeof batch.seatsLeft === "number" && batch.seatsLeft >= 0 ? Math.floor(batch.seatsLeft) : undefined;
  const custom = typeof batch.status === "string" ? batch.status.trim() : "";
  if (seats === 0 || /\bfull\b/i.test(custom)) return { label: custom || "Batch full", level: "full" };

  const few = seats !== undefined && seats <= FEW_SEATS;
  const seatText = seats === undefined ? "" : `${few && !custom ? "Only " : ""}${seats} seat${seats === 1 ? "" : "s"} left`;
  const label = [custom, seatText].filter(Boolean).join(" · ") || "Enrolling now";
  const urgent = few || /fast|closing|last|few/i.test(custom);
  return { label, level: urgent ? "urgent" : "open" };
}

/** "Mon, 11 Jan", with the year added when it isn't this year. */
export function formatStart(date: Date, today: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(date.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}),
  }).format(date);
}

function startsText(batch: Batch, today: Date): string {
  const date = parseDate(batch.start);
  if (!date) return "";
  return date.getTime() === startOfDay(today).getTime() ? "starts today" : `starts ${formatStart(date, today)}`;
}

/** Text of the notification bar, or null for no bar. */
export function noticeText(data: unknown, today: Date = new Date()): { tag: string; program?: string; text: string } | null {
  const notice = (data as { notice?: unknown } | null)?.notice;
  if (typeof notice === "string" && notice.trim()) return { tag: "Announcement", text: notice.trim() };
  const upcoming = upcomingBatches(data, today);
  const next = upcoming.find((b) => batchStatus(b).level !== "full") ?? upcoming[0];
  if (!next) return null;
  return { tag: "Next batch", program: next.program, text: [startsText(next, today), batchStatus(next).label].join(" · ") };
}

// ---------- DOM ----------

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderBatch(batch: Batch, today: Date): HTMLLIElement {
  const date = parseDate(batch.start) as Date;
  const status = batchStatus(batch);
  const li = el("li", `batch is-${status.level}`);

  const when = el("time", "batch-date");
  when.dateTime = batch.start;
  // Calendar-icon style: month above the day.
  when.append(el("span", "batch-month", date.toLocaleDateString("en-IN", { month: "short" })), el("span", "batch-day", String(date.getDate())));

  const info = el("div", "batch-info");
  const title = el("h3", "batch-program", batch.program);
  const weeks = PROGRAM_WEEKS[batch.program];
  if (weeks) title.append(" ", el("span", "tech-badge", `${weeks} weeks`));
  const meta = [startsText(batch, today).replace(/^starts/, "Starts"), batch.timing?.trim()].filter(Boolean).join(" · ");
  info.append(title, el("p", "batch-meta", meta));

  const badge = el("span", `batch-status is-${status.level}`, status.label);
  const cta = el("a", `btn btn-sm ${status.level === "full" ? "btn-ghost" : "btn-accent"}`, status.level === "full" ? "Join waitlist" : "Reserve a seat");
  cta.href = "/contact";

  li.append(when, info, badge, cta);
  return li;
}

/** Replaces the container's fallback text with the batch list; leaves the fallback when nothing is upcoming. */
function renderList(container: HTMLElement, upcoming: Batch[], today: Date): void {
  const limit = Number(container.dataset.limit) || upcoming.length;
  const shown = upcoming.slice(0, limit);
  if (shown.length === 0) return;
  const list = el("ul", "batch-list");
  list.append(...shown.map((b) => renderBatch(b, today)));
  container.replaceChildren(list);
}

const DISMISS_KEY = "iautomatia:notice-dismissed";

function renderNotice(bar: HTMLElement, data: unknown, today: Date): void {
  const notice = noticeText(data, today);
  const textEl = bar.querySelector<HTMLElement>(".notice-text");
  if (!notice || !textEl) return;
  const key = `${notice.tag}|${notice.program ?? ""}|${notice.text}`;
  try {
    if (localStorage.getItem(DISMISS_KEY) === key) return; // dismissed; a new notice shows again
  } catch {
    /* storage blocked: always show */
  }

  textEl.replaceChildren(el("span", "notice-tag", notice.tag));
  if (notice.program) textEl.append(el("strong", undefined, notice.program), " · ");
  textEl.append(notice.text);
  bar.hidden = false;

  bar.querySelector(".notice-close")?.addEventListener("click", () => {
    bar.hidden = true;
    try {
      localStorage.setItem(DISMISS_KEY, key);
    } catch {
      /* ignore */
    }
  });
}

async function loadBatches(): Promise<unknown> {
  try {
    const res = await fetch("/batches.json", { cache: "no-cache" });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function initBatches(): Promise<void> {
  const bar = document.querySelector<HTMLElement>("[data-notice]");
  const lists = Array.from(document.querySelectorAll<HTMLElement>("[data-batches]"));
  if (!bar && lists.length === 0) return;
  const data = await loadBatches();
  if (!data) return; // the static fallback text stays
  const today = new Date();
  const upcoming = upcomingBatches(data, today);
  lists.forEach((list) => renderList(list, upcoming, today));
  if (bar) renderNotice(bar, data, today);
}
