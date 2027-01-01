import { describe, expect, test } from "vitest";
import { calculatePay } from "../math/compensation";
import type { Job, Person, Piece, Value } from "../model/pay";
import { evenly, stepsFor, type Timing } from "../model/schedule";
import { emptyRecord } from "../model/start";
import { flowYears, takeHome, type Year } from "./flow";
import {
  atTaxTime,
  type MonthSum,
  monthNames,
  monthNotes,
  monthSums,
  tellMonths,
  toMonths,
  yearSum,
} from "./months";
import { monthsDiffer } from "./monthsDiffer";
import { guesses, MONTHS } from "./words";

// Every number here is made up.
const typed = <T>(value: T): Value<T> => ({ value, source: "typed" });
const { person } = emptyRecord();
const salary: Piece = { kind: "salary", id: "salary", yearly: typed(180000), start: null };
const bonus = (month: number | null): Piece => ({
  kind: "bonus",
  id: "bonus",
  amount: typed({ unit: "percent", amount: 10 }),
  paidInMonth: month == null ? null : typed(month),
});
const stock = (timing?: Timing): Piece => ({
  kind: "stockGrant",
  id: "stock",
  total: typed({ unit: "dollars", amount: 200000 }),
  grantPrice: null,
  start: null,
  vesting: typed(stepsFor(evenly(4), timing)),
  everyMonths: timing?.every ? typed(timing.every) : null,
  cliffMonths: timing?.cliff == null ? null : typed(timing.cliff),
});
const job = (pay: Piece[], start: string | null = null): Job => ({
  id: "job",
  type: typed("offer"),
  start: start ? typed(start) : null,
  places: [
    { state: typed("CA"), taxRatePercent: null, home: null, livesInNewYorkCity: null, start: null },
  ],
  sharePrice: typed(50),
  pay: [salary, ...pay],
});
const first = (what: Job, who: Person = person): Year => {
  const years = flowYears(who, what);
  if (!years.ok || !years.years[0]) throw new Error("no years");
  return years.years[0];
};
const sums = (what: Job) => {
  const year = first(what);
  return monthSums(year, monthNames(what, year, 1));
};

describe("which month is which", () => {
  const names = (start: string | null) => {
    const what = job([], start);
    return monthNames(what, first(what), 1);
  };
  test("starts with January, or the month the job starts", () => {
    expect(names(null)).toEqual(MONTHS);
    expect(names("2026-09-01").slice(0, 5)).toEqual([
      "September",
      "October",
      "November",
      "December",
      "January",
    ]);
  });
  test("goes by the month each one ends in, when the job starts partway through one", () => {
    expect(names("2026-09-15").slice(0, 2)).toEqual(["October", "November"]);
    expect(new Set(names("2027-01-31")).size).toBe(12);
  });
  test("a bonus lands in the month they said, whatever day the job starts", () => {
    for (const start of [null, "2026-09-01", "2026-09-15"])
      for (const month of [1, 3, 9, 12]) {
        const all = sums(job([bonus(month)], start));
        const most = all.toSorted((a, b) => b.cash - a.cash)[0];
        expect(most?.name, `${start} ${month}`).toBe(MONTHS[month - 1]);
      }
  });
  test("stock arrives when they said", () => {
    const when = (timing: Timing) =>
      sums(job([stock(timing)])).flatMap((m) => (m.stock ? [m.name] : []));
    expect(when({ every: 6, cliff: 0 })).toEqual(["June", "December"]);
    expect(when({ every: 1, cliff: 12 })).toEqual(["December"]);
    expect(when({ every: 1, cliff: 0 })).toEqual(MONTHS);
    expect(when({ every: 1, cliff: 6 })).toEqual(MONTHS.slice(5));
  });
  test("a cliff holds stock back, then pays what built up at once, by hand", () => {
    // $200,000 over 4 even years is $50,000 a year, or $12,500 every 3 months.
    const quarters = (cliff: number | null) => {
      const months = sums(job([stock({ every: 3, cliff })])).map((m) => m.stock);
      expect(months.reduce((n, v) => n + v, 0)).toBe(50000);
      return [2, 5, 8, 11].map((i) => months[i]);
    };
    expect(quarters(0)).toEqual([12500, 12500, 12500, 12500]);
    expect(quarters(6)).toEqual([0, 25000, 12500, 12500]);
    expect(quarters(12)).toEqual([0, 0, 0, 50000]);
    // Our guess.
    expect(quarters(null)).toEqual([0, 0, 0, 50000]);
  });
  test("a cliff no longer than the time between arrivals changes nothing", () => {
    for (const [every, cliff] of [
      [6, 6],
      [12, 6],
      [12, 12],
    ] as const)
      expect(stepsFor(evenly(4), { every, cliff })).toEqual(
        stepsFor(evenly(4), { every, cliff: 0 }),
      );
  });
});

test("the 12 months and tax time add up to the year, exactly as shown", () => {
  for (const pay of [[], [bonus(3)], [stock()], [bonus(6), stock({ every: 3, cliff: 0 })]]) {
    const what = job(pay);
    const year = first(what);
    const months = monthSums(year, MONTHS);
    const { paid, owed, left } = yearSum(year, months);
    expect(paid).toBe(months.reduce((n, m) => n + m.cash, 0));
    expect(paid - owed).toBe(left);
    // Rounding 12 months to $10 can move the total a little.
    expect(Math.abs(left - takeHome(year.flow.parts))).toBeLessThanOrEqual(120);
    expect(Math.abs(owed - atTaxTime(year))).toBeLessThanOrEqual(120);
    const arrives = months.reduce((n, m) => n + m.stock, 0);
    expect(Math.abs(arrives - year.flow.parts.vesting)).toBeLessThanOrEqual(120);
  }
});

test("a stock month brings the cash the withholding rules leave, whatever the year sells for tax", () => {
  // The year has 26 paychecks and sells more shares in September than two paychecks a month need. That's tax to settle
  // when filing, not cash.
  const grant = {
    ...stock({ every: 3, cliff: 12 }),
    total: typed({ unit: "dollars", amount: 400000 }),
  } as Piece;
  const what = job([grant]);
  const years = flowYears(person, what);
  if (!years.ok) throw new Error("no years");
  const year = years.years[1] as Year;
  const { input } = year.behind;
  const rules = calculatePay({ ...input, frequency: "semimonthly" }).months;
  toMonths(year).forEach((m, i) => {
    expect(m.cash, MONTHS[i]).toBeCloseTo(rules[i]?.bankCash ?? 0, 6);
  });
  const september = monthSums(year, MONTHS)[8];
  expect(september).toMatchObject({ name: "September", cash: 9880, stock: 25000 });
  expect(tellMonths(monthSums(year, MONTHS)).text).toContain("2 other months bring");
  // It still adds up to the year.
  const kept = toMonths(year).reduce((n, m) => n + m.flow.parts.stock, 0);
  expect(kept).toBeCloseTo(year.flow.parts.stock, 0);
  const cash = toMonths(year).reduce((n, m) => n + m.cash, 0);
  expect(cash - atTaxTime(year)).toBeCloseTo(takeHome(year.flow.parts), 0);
});

test("the year is worked out from 26 paychecks, whatever the months need", () => {
  // Fewer paychecks before stock arrives leave more of the Social Security limit, so more shares go to tax. These are
  // the year's numbers from before the months were added.
  const year2 = (yearly: number, total: number, more: Piece[]) => {
    const grant = {
      ...stock({ every: 3, cliff: 12 }),
      total: typed({ unit: "dollars", amount: total }),
    };
    const what = {
      ...job([]),
      pay: [{ ...salary, yearly: typed(yearly) }, ...more, grant] as Piece[],
    };
    const years = flowYears(person, what);
    if (!years.ok || !years.years[1]) throw new Error("no second year");
    return years.years[1];
  };
  for (const [year, cash, taxes, kept] of [
    [year2(150000, 400000, [bonus(null)]), 111436.18, 93065.27, 60498.55],
    [year2(600000, 800000, []), 312754.55, 361855.45, 125390],
  ] as const) {
    const { parts } = year.flow;
    expect(parts.cash).toBeCloseTo(cash, 1);
    expect(parts.taxes).toBeCloseTo(taxes, 1);
    expect(parts.stock).toBeCloseTo(kept, 1);
    // The months still have two paychecks each, and add up to that same year.
    const months = toMonths(year);
    expect(new Set(months.map((m) => Math.round(m.flow.parts.salary))).size).toBe(1);
    const all = months.reduce((n, m) => n + m.cash, 0);
    expect(all - atTaxTime(year)).toBeCloseTo(cash, 0);
    const stays = months.reduce((n, m) => n + m.flow.parts.stock, 0);
    expect(stays).toBeCloseTo(kept, 0);
  }
});

test("withholding is by the rules of the year shown", () => {
  const who = { ...person, earnedElsewhere: typed({ taxYear: 2026, amount: 60000 }) };
  const what = job([bonus(null)], "2026-09-01");
  const years = flowYears(who, what);
  if (!years.ok) throw new Error("no years");
  const [calendar, one] = years.years as [Year, Year];
  expect(calendar.isCalendar).toBe(true);
  expect(monthNotes(what, calendar)[0]).toContain("IRS’s 2026 rules");
  expect(monthNotes(what, one)[0]).toContain("IRS’s 2027 rules");
});

test("a flat year has nothing to see month by month", () => {
  expect(monthsDiffer([first(job([]))])).toBe(false);
  expect(monthsDiffer([first(job([bonus(null)]))])).toBe(true);
  expect(monthsDiffer([first(job([stock()]))])).toBe(true);
});

describe("the headline", () => {
  const months = (changes: Record<string, Partial<MonthSum>>): MonthSum[] =>
    MONTHS.map((name) => ({ name, cash: 9000, stock: 0, ...changes[name] }));
  test("says what a normal month brings and which bring more", () => {
    const { title, text } = tellMonths(
      months({ March: { cash: 15000 }, December: { stock: 50000 } }),
    );
    expect(title).toBe("A normal month brings $9,000 in cash");
    expect(text).toBe("March brings $6,000 more. Stock arrives in December.");
  });
  test("names two, and counts the rest", () => {
    expect(tellMonths(months({ January: { cash: 12000 }, March: { cash: 15000 } })).text).toBe(
      "March brings $6,000 more and January $3,000 more.",
    );
    const four = Object.fromEntries(MONTHS.slice(8).map((name) => [name, { cash: 9900 }]));
    expect(tellMonths(months({ ...four, March: { cash: 15000 } })).text).toBe(
      "March brings $6,000 more and 4 other months bring up to $900 more.",
    );
  });
  test("says when a month brings less", () => {
    expect(tellMonths(months({ December: { cash: -2000, stock: 50000 } })).text).toBe(
      "December brings $11,000 less. Stock arrives in December.",
    );
  });
});

test("the months it guesses are guesses until they say", () => {
  const topics = (what: Job, period: "month" | "oneMonth") =>
    guesses(person, what, first(what), period).flatMap((g) => g.asks?.topic ?? []);
  const unsure = job([bonus(null), stock()]);
  expect(topics(unsure, "oneMonth")).toEqual(
    expect.arrayContaining(["bonus", "stockDates", "start"]),
  );
  expect(topics(unsure, "month")).not.toContain("bonus");
  const told = job([bonus(9), stock({ every: 3, cliff: 12 })], "2026-09-01");
  for (const topic of ["bonus", "stockDates", "start"])
    expect(topics(told, "oneMonth")).not.toContain(topic);
  // How often is only half of it in the first year.
  expect(topics(job([stock({ every: 1, cliff: null })]), "oneMonth")).toContain("stockDates");
  expect(topics(job([stock({ every: 12, cliff: null })]), "oneMonth")).not.toContain("stockDates");
});
