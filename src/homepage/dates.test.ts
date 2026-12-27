import { describe, expect, test } from "vitest";
import { calculatePay } from "../math/compensation";
import { fromPay, fromPayTaxYear } from "../math/fromPay";
import type { PayRecord } from "../model/pay";
import { emptyRecord } from "../model/start";
import { isPayRecord } from "../storage/check";
import { read, write } from "./answers";
import {
  asks,
  canRemoveDates,
  type Draft,
  draftOf,
  entryOf,
  errorsIn,
  removeDates,
  writeDates,
} from "./dates";
import { type DatesForm, readDates } from "./savedDates";

// Every number and date here is made up.
const base = (state = "CA", rate: number | null = null) => {
  const salary = write(emptyRecord(), "salary", { ...read(emptyRecord()), salary: 180000 });
  return write(salary, "state", { ...read(salary), state, rate });
};
const START: DatesForm = { kind: "start" };
const EARLIER: DatesForm = { kind: "earlier" };
const NEW_MOVE: DatesForm = { kind: "move", move: null };
const moveAt = (record: PayRecord, i: number): DatesForm => ({
  kind: "move",
  move: readDates(record).moves[i] ?? null,
});
const errors = (record: PayRecord, form: DatesForm, changes: Partial<Draft>) =>
  errorsIn(record, form, { ...draftOf(record, form), ...changes }, null);
function save(record: PayRecord, form: DatesForm, changes: Partial<Draft>) {
  const draft = { ...draftOf(record, form), ...changes };
  expect(errorsIn(record, form, draft, null)).toEqual({});
  const number = (text: string) => (text ? Number(text.replaceAll(",", "")) : null);
  const next = writeDates(
    record,
    form,
    entryOf(record, form, draft, { rate: number(draft.rate), amount: number(draft.amount) }),
  );
  expect(isPayRecord(next)).toBe(true);
  return next;
}
const moved = () =>
  save(base(), NEW_MOVE, { start: "2026-09-01", state: "WA", date: "2027-03-15" });
const statesIn = (record: PayRecord, year: number, isCalendar = false) => {
  const [job] = record.jobs;
  if (!job) throw new Error("There's a job");
  const t = (isCalendar ? fromPayTaxYear : fromPay)(record.person, job, year);
  if (!t.ok) throw new Error(JSON.stringify(t.problems));
  return { states: t.places.map((p) => p.state.value), tax: calculatePay(t.input).taxes.state };
};

test("each answer reads back as it was given", () => {
  const record = save(moved(), EARLIER, { amount: "90,000", state: "NJ", rate: "5" });
  expect(draftOf(record, START).start).toBe("2026-09-01");
  expect(draftOf(record, moveAt(record, 0))).toMatchObject({ state: "WA", date: "2027-03-15" });
  expect(draftOf(record, EARLIER)).toMatchObject({ amount: "90,000", state: "NJ", rate: "5" });
  expect(readDates(record).moves).toHaveLength(1);
  // Changing nothing saves nothing new.
  expect(save(record, EARLIER, {})).toEqual(record);
  expect(save(record, moveAt(record, 0), {})).toEqual(record);
});

test("the math taxes each year where the dates say", () => {
  const record = save(moved(), EARLIER, { amount: "90000", state: "NJ", rate: "5" });
  expect(statesIn(record, 1).states).toEqual(["CA", "WA"]);
  expect(statesIn(record, 2)).toEqual({ states: ["WA"], tax: 0 });
  const calendar = statesIn(record, 2026, true);
  expect(calendar.states).toEqual(["NJ", "CA"]);
  // New Jersey's flat 5% of 90,000, and California's share of a full year's tax on 150,000: 60,000 of it.
  // 3,310.86 + 9.3% of (150,000 - 5,900 - 75,197), less 158, is 9,560.84.
  expect(calendar.tax).toBeCloseTo(4500 + (9560.84 * 60000) / 150000, 0);
});

test("an earlier job in the same state adds no place", () => {
  const record = save(base(), EARLIER, { start: "2026-09-01", amount: "90000" });
  expect(record.jobs[0]?.places).toHaveLength(1);
  expect(record.person.earnedElsewhere?.value).toEqual({ taxYear: 2026, amount: 90000 });
  const away = save(record, EARLIER, { state: "WA" });
  expect(away.jobs[0]?.places).toHaveLength(2);
  expect(save(away, EARLIER, { state: "CA" }).jobs[0]?.places).toHaveLength(1);
});

describe("changing the state this job starts in leaves the earlier job where it was", () => {
  const to = (record: PayRecord, state: string, city: "yes" | "no" | null = null) =>
    write(record, "state", { ...read(record), state, rate: null, city });
  const added = (state = "CA") =>
    save(base(state), EARLIER, { start: "2026-09-01", amount: "90000" });
  test("even when only its pay was saved", () => {
    const before = statesIn(added(), 2026, true);
    const next = to(added(), "TX");
    expect(statesIn(next, 2026, true).states).toEqual(["CA", "TX"]);
    // California's part of a full year's tax on 150,000, which is 9,560.84 by hand below.
    expect(before.tax).toBeCloseTo(9560.84, 0);
    expect(statesIn(next, 2026, true).tax).toBeCloseTo((9560.84 * 90000) / 150000, 0);
    // The years of this job don't have it, and it isn't a move.
    expect(statesIn(next, 1)).toEqual({ states: ["TX"], tax: 0 });
    expect(readDates(next).moves).toEqual([]);
    expect(isPayRecord(next)).toBe(true);
  });
  test("through several changes, and with moves", () => {
    const record = save(added(), NEW_MOVE, { state: "NY", city: "no", date: "2027-03-15" });
    const next = to(to(to(record, "WA"), "FL"), "MA");
    expect(readDates(next).earlier?.place?.state.value).toBe("CA");
    expect(readDates(next).moves.map((p) => p.state.value)).toEqual(["NY"]);
  });
  test("and its own answers can still be changed after coming back", () => {
    const home = to(added("CA"), "NY", "yes");
    const back = to(to(home, "TX"), "CA");
    expect(readDates(back).earlier?.place?.state.value).toBe("CA");
    const inNewYork = to(save(home, EARLIER, { state: "NY" }), "TX");
    expect(readDates(inNewYork).earlier?.place?.livesInNewYorkCity?.value).toBe(true);
    const again = to(inNewYork, "NY", "no");
    expect(asks(again, EARLIER, draftOf(again, EARLIER))).toContain("city");
    expect(save(again, EARLIER, {})).toEqual(again);
  });
  test("and without earlier pay adds nothing", () => {
    expect(to(moved(), "TX").jobs[0]?.places).toHaveLength(2);
  });
});

test("a new start date never turns the earlier job into a move", () => {
  const record = save(base(), EARLIER, { start: "2026-09-01", amount: "90000", state: "WA" });
  for (const start of ["2024-02-29", "2026-01-01", "2027-06-30"]) {
    const next = save(record, START, { start });
    expect(readDates(next).moves).toEqual([]);
    expect(readDates(next).earlier?.place?.state.value).toBe("WA");
    expect(statesIn(next, 1).states).toEqual(["CA"]);
  }
});

test("moves are kept apart and in order, and removing one leaves the rest", () => {
  const two = save(moved(), NEW_MOVE, { state: "NY", city: "no", date: "2026-12-01" });
  const names = (r: PayRecord) => readDates(r).moves.map((p) => p.state.value);
  expect(names(two)).toEqual(["NY", "WA"]);
  const changed = save(two, moveAt(two, 0), { state: "MA" });
  expect(names(changed)).toEqual(["MA", "WA"]);
  expect(names(removeDates(changed, moveAt(changed, 0)))).toEqual(["WA"]);
  expect(readDates(two).moves[0]?.livesInNewYorkCity?.value).toBe(false);
});

describe("what's wrong with a date is said", () => {
  test("a start date", () => {
    expect(errors(base(), START, { start: "0202-09-01" }).start).toContain("from 1990 to 2040");
    expect(errors(base(), START, { start: "" })).toEqual({});
    expect(errors(moved(), START, { start: "2027-03-15" }).start).toBe(
      "Enter a date before your move on Mar 15, 2027.",
    );
    expect(errors(moved(), START, { start: "" }).start).toBe(
      "Enter a date. Your move counts from it.",
    );
    const broken = errorsIn(base(), START, draftOf(base(), START), null, new Set(["start"]));
    expect(broken.start).toContain("Enter a full date that exists");
  });
  test("a move", () => {
    const of = (changes: Partial<Draft>) => errors(moved(), NEW_MOVE, { state: "TX", ...changes });
    expect(of({ date: "" }).date).toBe("Enter the date you move.");
    expect(of({ date: "2026-09-01" }).date).toBe(
      "Enter a date after this job starts on Sep 1, 2026.",
    );
    expect(of({ date: "2027-03-15" }).date).toContain("already have a move that day");
    expect(of({ date: "2028-01-01", state: "WA" }).state).toContain("already in Washington");
    expect(of({ date: "2027-01-01", state: "CA" }).state).toContain("already in California");
    // Back where they began.
    expect(of({ date: "2028-01-01", state: "CA" })).toEqual({});
    expect(errors(base(), NEW_MOVE, {}).start).toBe("Enter the date this job starts.");
  });
  test("pay from an earlier job", () => {
    const of = (start: string) => errors(base(), EARLIER, { start, amount: "90000" }).start;
    expect(of("2025-09-01")).toContain("Enter a date in 2026 or later.");
    expect(of("2027-01-01")).toContain("Enter a date after January 1.");
    expect(of("2027-01-02")).toBeUndefined();
    expect(errors(base(), EARLIER, { start: "2026-09-01", amount: "0" }).amount).toBe(
      "Enter more than 0.",
    );
  });
});

test("no group asks more than four questions", () => {
  for (const form of [START, NEW_MOVE, EARLIER])
    for (const state of ["", "CA", "NY", "NJ", "TX"])
      expect(asks(base(), form, { ...draftOf(base(), form), state }).length).toBeLessThanOrEqual(4);
});

test("the start date can only go once nothing counts from it", () => {
  const record = moved();
  expect(canRemoveDates(record, START)).toBe(false);
  const without = removeDates(record, moveAt(record, 0));
  expect(canRemoveDates(without, START)).toBe(true);
  expect(removeDates(without, START)).toEqual(base());
  const earlier = save(base(), EARLIER, { start: "2026-09-01", amount: "90000", state: "WA" });
  expect(removeDates(removeDates(earlier, EARLIER), START)).toEqual(base());
});

describe("a move to where they already are, once the first state changes", () => {
  const already = () => {
    const record = moved();
    return write(record, "state", { ...read(record), state: "WA" });
  };
  test("isn't listed, and comes back with the first state", () => {
    expect(readDates(already()).moves).toEqual([]);
    const back = write(already(), "state", { ...read(already()), state: "CA" });
    expect(readDates(back).moves.map((p) => p.state.value)).toEqual(["WA"]);
  });
  test("never gets in the way of the start date", () => {
    expect(canRemoveDates(already(), START)).toBe(true);
    const without = removeDates(already(), START);
    expect(without.jobs[0]?.places).toHaveLength(1);
    expect(statesIn(without, 1).states).toEqual(["WA"]);
    // A later start doesn't turn it into where an earlier job was.
    const later = save(already(), START, { start: "2027-06-01" });
    expect(later.jobs[0]?.places).toHaveLength(1);
    expect(save(already(), START, { start: "2026-10-01" }).jobs[0]?.places).toHaveLength(2);
  });
  test("gives way to a new move on its day", () => {
    const record = save(already(), NEW_MOVE, { state: "TX", date: "2027-03-15" });
    expect(record.jobs[0]?.places.map((p) => p.state.value)).toEqual(["WA", "TX"]);
  });
  test("still counts when it's between two others", () => {
    const record = save(moved(), NEW_MOVE, { state: "TX", date: "2027-06-15" });
    const back = save(record, NEW_MOVE, { state: "WA", date: "2027-08-15" });
    expect(readDates(back).moves.map((p) => p.state.value)).toEqual(["WA", "TX", "WA"]);
  });
});
