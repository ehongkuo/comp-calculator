import { describe, expect, test } from "vitest";
import { flowYears } from "../flow/flow";
import { toMonths } from "../flow/months";
import { notes } from "../flow/notes";
import { guesses } from "../flow/words";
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
import { type DatesForm, readDates } from "./readDates";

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

describe("the dates of a bonus and stock decide which state taxes them", () => {
  type Said = Partial<ReturnType<typeof read>>;
  const say = (record: PayRecord, form: "bonus" | "stock", changes: Said) =>
    write(record, form, { ...read(record), ...changes });
  /** A move from Texas to New York City. */
  const toCity = (record: PayRecord, start: string, date: string) =>
    save(record, NEW_MOVE, { start, state: "NY", city: "yes", date });
  const yearsIn = (record: PayRecord) => {
    const [job] = record.jobs;
    if (!job) throw new Error("There's a job");
    const result = flowYears(record.person, job);
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    return result.years.map((year) => ({
      name: year.isCalendar ? year.taxYear : "job year",
      tax: Math.round(year.flow.parts.state + year.flow.parts.city),
      asks: guesses(record.person, job, year).flatMap((g) =>
        g.asks?.topic === "bonus" || g.asks?.topic === "stockDates" ? [g.asks.topic] : [],
      ),
      notes: notes(job, year).join(" "),
      moves: year.datesMatter,
    }));
  };

  test("first-year stock before a move isn't taxed after it", () => {
    // $250,000 a year. At the year's end, all of it arrives in New York City. Every 3 months, only the last quarter does.
    const stock = say(base("TX"), "stock", { stock: 1000000 });
    const record = toCity(stock, "2026-01-01", "2026-12-02");
    expect(yearsIn(record)[0]).toMatchObject({ tax: 27290, asks: ["stockDates"] });
    const answered = say(record, "stock", { stockEvery: "3", stockCliff: "0" });
    expect(yearsIn(answered)[0]).toMatchObject({ tax: 7845, asks: [] });
    expect(yearsIn(answered)[0]?.notes).not.toContain("stock arrives");
    // Saying the guess was right changes no tax, and there's nothing left to ask.
    const agreed = say(record, "stock", { stockEvery: "3", stockCliff: "12" });
    expect(yearsIn(agreed)[0]).toMatchObject({ tax: 27290, asks: [] });
  });

  test("a bonus on the other side of a move is worth about $1,700", () => {
    const bonus = say(base("TX"), "bonus", { bonus: 10 });
    const record = toCity(bonus, "2026-01-01", "2026-03-15");
    const tax = (bonusMonth: Said["bonusMonth"]) =>
      yearsIn(say(record, "bonus", { bonusMonth: bonusMonth ?? null }))[0];
    expect(tax(null)?.asks).toEqual(["bonus"]);
    // March 1 comes before a move on March 15, which is what we'd assumed.
    expect(tax("3")).toMatchObject({ tax: tax(null)?.tax, asks: [] });
    expect(tax("3")?.notes).toContain("paid on Mar 1, 2026, before you move later that month.");
    expect(tax("4")?.notes).toContain("paid on Apr 1, 2026.");
    // $18,000 more is taxed in New York, at a little over 9% for the state and city together.
    expect(tax("3")?.tax).toBe(12796);
    expect(tax("4")?.tax).toBe(14454);
  });

  test("a first bonus the year after a move says so, and is taxed there", () => {
    // They start on March 10 and move on March 20, so the first March 1 is in 2027.
    const bonus = say(base("TX"), "bonus", { bonus: 10, bonusMonth: "3" });
    const [first, second] = yearsIn(toCity(bonus, "2026-03-10", "2026-03-20"));
    expect(first?.notes).toContain("We count your bonus as paid on Mar 1, 2027.");
    expect(first?.notes).not.toContain("later that month");
    // $18,000 at a little over 9% for the state and city together, whether it's paid in March or April.
    const april = say(toCity(bonus, "2026-03-10", "2026-03-20"), "bonus", { bonusMonth: "4" });
    expect(first?.tax).toBe(yearsIn(april)[0]?.tax);
    const none = say(base("TX"), "bonus", { bonus: 0.001, bonusMonth: "3" });
    const without = yearsIn(toCity(none, "2026-03-10", "2026-03-20"))[0]?.tax ?? 0;
    expect((first?.tax ?? 0) - without).toBeGreaterThan(1500);
    expect(second?.notes).not.toContain("We count your bonus");
  });

  test("a move on the day a bonus is paid comes first, in leap years too", () => {
    const bonus = say(base("TX"), "bonus", { bonus: 10, bonusMonth: "3" });
    const tax = (date: string) => yearsIn(toCity(bonus, "2026-12-20", date))[1]?.tax ?? 0;
    // 2028 is a leap year. The $18,000 is paid in New York City if they move by March 1, and in Texas after that. It's
    // taxed at a little over 9% there, and each day of salary there adds a little too.
    expect(tax("2028-02-29") - tax("2028-03-01")).toBeLessThan(100);
    expect(tax("2028-03-01") - tax("2028-03-02")).toBeGreaterThan(1600);
    // The same around every first of the month, whatever day they start.
    for (const start of ["2026-01-31", "2026-08-30", "2026-12-20", "2027-02-28"])
      for (const month of [1, 3, 7, 12]) {
        const paid = say(bonus, "bonus", { bonusMonth: `${month}` });
        for (const year of [2028, 2029]) {
          const first = `${year}-${String(month).padStart(2, "0")}-01`;
          const at = (date: string) =>
            Math.max(...yearsIn(toCity(paid, start, date)).map((y) => (y.moves ? y.tax : 0)));
          const next = first.replace(/01$/, "02");
          expect(at(first) - at(next), `${start}, ${first}`).toBeGreaterThan(1200);
        }
      }
  });

  test("a month's withholding goes by which side of the move the bonus is on", () => {
    // Year 2 starts December 20, 2027, so its third month has both the move and the bonus, on March 1 and in that order.
    const bonus = say(base("TX"), "bonus", { bonus: 10, bonusMonth: "3" });
    const march = (date: string) => {
      const record = toCity(bonus, "2026-12-20", date);
      const [job] = record.jobs;
      const years = job && flowYears(record.person, job);
      if (!years?.ok || !years.years[1]) throw new Error("There's a second year");
      const month = toMonths(years.years[1])[2];
      return { city: month?.flow.parts.city ?? 0, cash: month?.cash ?? 0 };
    };
    // New York City withholds 4.25% of the $18,000, which is $765, only from a bonus paid there.
    expect(march("2028-03-01").city).toBeCloseTo(1359, 0);
    expect(march("2028-03-01").cash).toBeCloseTo(19396, 0);
    expect(march("2028-03-01").city - march("2028-03-02").city).toBeCloseTo(765, 0);
  });

  test("the answers count in a real calendar year too", () => {
    // $90,000 earlier in 2026, then this job from February, and a move on November 10.
    const pay = say(say(base("TX"), "bonus", { bonus: 10 }), "stock", { stock: 1000000 });
    const record = save(toCity(pay, "2026-02-01", "2026-11-10"), EARLIER, { amount: "90000" });
    const [before] = yearsIn(record);
    expect(before).toMatchObject({ name: 2026, asks: ["bonus", "stockDates"] });
    const dated = say(record, "bonus", { bonusMonth: "12" });
    const answered = say(dated, "stock", { stockEvery: "3", stockCliff: "0" });
    const [after] = yearsIn(answered);
    expect(after).toMatchObject({ name: 2026, asks: [] });
    // The bonus now comes after the move. The three parts of stock still come before it.
    expect([before?.tax, after?.tax]).toEqual([2442, 4050]);
  });
});
