import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { batchStatus, noticeText, parseDate, upcomingBatches } from "../src/client/batches.ts";

const today = new Date(2027, 0, 12); // 12 Jan 2027, local time

const data = {
  notice: "",
  batches: [
    { program: "Specialist", start: "2027-02-01", seatsLeft: 8 },
    { program: "Foundation", start: "2027-01-11", seatsLeft: 5 }, // started yesterday
    { program: "Integrator", start: "2027-01-12", seatsLeft: 0 }, // starts today, full
    { program: "Foundation", start: "2027-01-20", status: "Filling fast" },
    { program: "Foundation", start: "2027-02-30" }, // not a real date
    { program: "", start: "2027-03-01" }, // no program
  ],
};

test("lists only batches starting today or later, soonest first", () => {
  assert.deepEqual(
    upcomingBatches(data, today).map((b) => b.start),
    ["2027-01-12", "2027-01-20", "2027-02-01"],
  );
  assert.deepEqual(upcomingBatches(null, today), []);
  assert.deepEqual(upcomingBatches({ batches: "nope" }, today), []);
});

test("rejects dates that don't exist", () => {
  assert.equal(parseDate("2027-02-30"), null);
  assert.equal(parseDate("11-01-2027"), null);
  assert.equal(parseDate("2027-01-11")?.getDate(), 11);
});

test("seat status: custom text wins, few seats are urgent, zero is full", () => {
  assert.deepEqual(batchStatus({ program: "Foundation", start: "2027-01-11", seatsLeft: 5 }), { label: "5 seats left", level: "open" });
  assert.deepEqual(batchStatus({ program: "Foundation", start: "2027-01-11", seatsLeft: 1 }), { label: "Only 1 seat left", level: "urgent" });
  assert.deepEqual(batchStatus({ program: "Foundation", start: "2027-01-11", seatsLeft: 0 }), { label: "Batch full", level: "full" });
  assert.deepEqual(batchStatus({ program: "Foundation", start: "2027-01-11", status: "Filling fast" }), { label: "Filling fast", level: "urgent" });
  assert.deepEqual(batchStatus({ program: "Foundation", start: "2027-01-11", status: "Full" }), { label: "Full", level: "full" });
  assert.deepEqual(batchStatus({ program: "Foundation", start: "2027-01-11" }), { label: "Enrolling now", level: "open" });
});

test("notification bar announces the next batch that still has seats, or the custom notice", () => {
  const next = noticeText(data, today);
  assert.equal(next?.program, "Foundation"); // 12 Jan Integrator is full, so 20 Jan Foundation
  assert.match(next?.text ?? "", /starts .*20.*Jan.* · Filling fast/);

  assert.deepEqual(noticeText({ ...data, notice: "Admissions open for February" }, today), { tag: "Announcement", text: "Admissions open for February" });
  assert.equal(noticeText({ batches: [] }, today), null);
});

test("public/batches.json is valid: every entry has a program and a real start date", async () => {
  const shipped = JSON.parse(await readFile("public/batches.json", "utf8")) as { batches: unknown[] };
  assert.ok(Array.isArray(shipped.batches));
  assert.equal(upcomingBatches(shipped, new Date(2000, 0, 1)).length, shipped.batches.length);
});
