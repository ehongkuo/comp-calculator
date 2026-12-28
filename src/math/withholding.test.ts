import { describe, expect, test } from "vitest";
import { calculatePay } from "./compensation";
import type { PayInput } from "./types";
import type { DeepPartial } from "./util";

// What an employer takes out for tax, month by month, against what the year really owes. Tax year 2027, and every
// number is made up and worked out by hand. Sources are in README.md. What's withheld from paychecks in California,
// New York and Massachusetts is tested beside each state's rules.

const pay = (changes: DeepPartial<PayInput> = {}) =>
  calculatePay({ taxYear: 2027, salary: 180000, frequency: "semimonthly", ...changes });
/** This much stock, in equal parts every 3 months. */
const stock = (value: number): DeepPartial<PayInput> => ({
  grants: [
    { value, start: "2026-12-31", months: 12, interval: 3, grantPrice: 50, saleMode: "cover" },
  ],
});
const bonus = { cashPayments: [{ date: "2027-03-01", amount: 18000 }] };
type Month = ReturnType<typeof pay>["months"][number];
const total = (months: Month[], key: "federal" | "state" | "fica" | "bankCash") =>
  months.reduce((n, m) => n + m[key], 0);

/** Publication 15-T, 2027, page 11: 180,000 - 8,600 = 171,400, so 18,549 + 24% of the amount over 117,125. */
const ON_SALARY = 18549 + 0.24 * 54275;

describe("a year in Texas with a bonus and stock", () => {
  const year = pay({ ...bonus, ...stock(50000) });
  const month = (n: number) => year.months[n - 1] as Month;

  test("a normal month has a twelfth of the year's tax on salary", () => {
    expect(ON_SALARY).toBe(31575);
    expect(month(1).federal).toBeCloseTo(2631.25, 1);
    // Social Security takes 6.2% of 15,000, and Medicare 1.45%.
    expect(month(1).fica).toBeCloseTo(930 + 217.5, 1);
    expect(month(1).bankCash).toBeCloseTo(15000 - 2631.25 - 930 - 217.5, 1);
    expect(month(2).bankCash).toBeCloseTo(month(1).bankCash, 1);
  });
  test("22% is withheld from the bonus and stock (Publication 15, 2027, section 7)", () => {
    expect(month(3).federal).toBeCloseTo(2631.25 + 0.22 * (18000 + 12500), 1);
    expect(month(6).federal).toBeCloseTo(2631.25 + 0.22 * 12500, 1);
  });
  test("stock pays its own tax in shares, so its month brings no less cash", () => {
    expect(month(6).rsuSellToCover).toBeCloseTo(12500 * (0.22 + 0.0765), 2);
    expect(month(6).bankCash).toBeCloseTo(month(5).bankCash, 1);
  });
  test("cash rises once pay passes the Social Security limit", () => {
    // 190,500 by the end of September, so 1,800 more counts. Pay past 200,000 has 0.9% more taken for Medicare.
    expect(month(10).fica).toBeCloseTo(0.062 * 1800 + 217.5 + 0.009 * 5500, 1);
    expect(month(11).fica).toBeCloseTo(217.5 + 135, 1);
  });
  test("less is withheld than the year owes, and the rest is due at tax time", () => {
    // 248,000 - 16,600 = 231,400: 42,357 + 32% of the amount over 208,325.
    const owed = 42357 + 0.32 * 23075;
    const withheld = ON_SALARY + 0.22 * 68000;
    expect(year.taxBalance).toBeCloseTo(owed - withheld, 0);
    expect(owed - withheld).toBeCloseTo(3206, 2);
  });
  test("the months and the tax-time amount add up to the year", () => {
    expect(total(year.months, "bankCash") - year.taxBalance).toBeCloseTo(year.afterTaxCash, 2);
    expect(year.afterTaxCash).toBeCloseTo(
      198000 + year.rsuSellToCover - year.taxes.total, // the shares sold paid some of the tax
      2,
    );
  });
});

test("past $1 million of bonuses and stock, 37% is withheld (Publication 15, 2027, section 7)", () => {
  const { months } = pay(stock(1200000));
  // 300,000 at a time, so December's is the first 100,000 at 22% and the rest at 37%.
  expect(months[8]?.federal).toBeCloseTo(2631.25 + 66000, 1);
  expect(months[11]?.federal).toBeCloseTo(2631.25 + 22000 + 74000, 1);
});

test("California withholds 10.23% from bonuses and stock (DE 44, 2027, page 28)", () => {
  const { months } = pay({ ...bonus, ...stock(50000), tax: { state: "CA" } });
  const normal = months[0]?.state ?? 0;
  expect((months[2]?.state ?? 0) - normal).toBeCloseTo(0.1023 * (18000 + 12500), 1);
  expect((months[5]?.state ?? 0) - normal).toBeCloseTo(1278.75, 1);
});

test("New York City's part is separate, and part of the state's", () => {
  const tax = { state: "NY", newYorkCity: true } as const;
  const { months } = pay({ ...stock(50000), tax });
  // 4.25% of 12,500 (NYS-50-T-NYC).
  expect((months[5]?.city ?? 0) - (months[0]?.city ?? 0)).toBeCloseTo(531.25, 1);
  expect((months[5]?.state ?? 0) - (months[0]?.state ?? 0)).toBeCloseTo(0.1595 * 12500, 1);
});

test("nothing is withheld from the discount when plan shares are sold (26 USC 421(b))", () => {
  const plan = { enabled: true, rate: 0.1, fractional: true, start: "2027-01-01" };
  const year = pay({ salary: 120000, espp: plan });
  // 12,000 buys 14,117.65 of shares. The 2,117.65 is taxed at 22%, and the tax on salary was withheld exactly.
  expect(year.espp.ordinary).toBeCloseTo(12000 / 0.85 - 12000, 1);
  expect(year.taxBalance).toBeCloseTo(0.22 * 2117.65, 0);
});

describe("an earlier job in the same year", () => {
  const joined = { startDate: "2027-07-01", salary: 90000 };

  test("withholds as if its pay lasted all year (Publication 15-T, 2027, worksheet 1A)", () => {
    // Two halves of 180,000, so between them they withhold what 180,000 owes.
    const year = pay({ ...joined, earnedElsewhere: 90000 });
    expect(year.months[0]?.federal).toBeCloseTo(2631.25, 1);
    expect(year.months[0]?.bankCash).toBeCloseTo(year.months[11]?.bankCash ?? 0, 1);
    expect(Math.abs(year.taxBalance)).toBeLessThan(0.5);
  });
  test("each employer takes Social Security on its own, and too much comes back (Topic 608)", () => {
    const year = pay({ ...joined, earnedElsewhere: 170000 });
    // At 340,000 a year: 60,349 + 35% of (331,400 - 272,550), and half of it for 6 months.
    const federal = (60349 + 0.35 * 58850) / 2 + ON_SALARY / 2;
    expect(total(year.months, "federal")).toBeCloseTo(federal, 0);
    // Owed on 260,000: 42,357 + 32% of (243,400 - 208,325).
    const owed = 42357 + 0.32 * 35075;
    // 260,000 had 6.2% taken, and only 192,300 counts. Neither job reached 200,000, where 0.9% more starts.
    const back = 0.062 * (260000 - 192300);
    expect(year.taxBalance).toBeCloseTo(owed - federal - back + 0.009 * 60000, 0);
  });
  test("withholds for the state they lived in then", () => {
    const places = [
      { state: "CA", customStateRate: 0, from: 0 },
      { state: "none", customStateRate: 0, from: 6 },
    ] as const;
    const year = pay({ ...joined, earnedElsewhere: 90000, places: [...places] });
    // Worked out in taxEngine.test.ts, from the EDD's schedule.
    const california = (3641.97 + 0.1023 * 98903 - 173.8) / 2;
    expect(total(year.months, "state")).toBeCloseTo(california, 0);
    expect(year.months[6]?.state).toBe(0);
  });
});

describe("a bonus and a move in the same month", () => {
  const texas = { state: "none", customStateRate: 0, from: 0 } as const;
  const city = { state: "NY", customStateRate: 0, newYorkCity: true, from: 2.3 } as const;
  const california = { state: "CA", customStateRate: 0, from: 2.3 } as const;
  /** The third month with an $18,000 bonus, less the same month without one. `paidAt` is the day, in months. */
  const onBonus = (to: typeof city | typeof california, paidAt: number) => {
    const month = (amount: number) => {
      const cashPayments = [{ date: "2027-03-01", amount, paidAt }];
      return pay({ cashPayments, places: [texas, to] }).months[2] as Month;
    };
    const [has, none] = [month(18000), month(0)];
    return { city: has.city - none.city, state: has.state - none.state, sdi: has.sdi - none.sdi };
  };
  test("New York withholds only from one paid after it", () => {
    // 4.25% for the city and 11.7% for the state (NYS-50-T-NYC and NYS-50-T-NYS).
    const after = onBonus(city, 2.4);
    expect(after.city).toBeCloseTo(765, 1);
    expect(after.state).toBeCloseTo(765 + 2106, 1);
    expect(onBonus(city, 2.2)).toEqual({ city: 0, state: 0, sdi: 0 });
  });
  test("so does California, for income tax and disability insurance", () => {
    const after = onBonus(california, 2.4);
    expect(after.state).toBeCloseTo(0.1023 * 18000, 1);
    expect(after.sdi).toBeGreaterThan(0);
    expect(onBonus(california, 2.2)).toEqual({ city: 0, state: 0, sdi: 0 });
  });
});
