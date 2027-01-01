import { describe, expect, test } from "vitest";
import type { Job, Person, Piece, Step, Value } from "../model/pay";
import { emptyRecord } from "../model/start";
import { calculatePay, cashFlow } from "./compensation";
import { fromPay, fromPayTaxYear } from "./fromPay";
import { calculateTax } from "./taxEngine";
import { attributeTaxes } from "./taxSources";

// The eight made-up packages from docs/data-model.md, with every tax worked out by hand from the published tables,
// then moves, start dates and one-time cash. Sources are in README.md. Every number is made up.

const typed = <T>(value: T): Value<T> => ({ value, source: "typed" });
const steps = (...pairs: [months: number, percent: number][]): Step[] =>
  pairs.map(([monthsAfterStart, percent]) => ({ monthsAfterStart, percent }));
/** A year's wait for a quarter of it, then the same every 3 months for 3 more years. */
const standard = steps(
  [12, 25],
  ...Array.from({ length: 12 }, (_, i): [number, number] => [15 + 3 * i, 6.25]),
);
const salary = (yearly: number, start: string | null = null): Piece => ({
  kind: "salary",
  id: `salary-${start}`,
  yearly: typed(yearly),
  start: start ? typed(start) : null,
});
const bonus = (percent: number, month: number | null = null): Piece => ({
  kind: "bonus",
  id: `bonus-${month}`,
  amount: typed({ unit: "percent", amount: percent }),
  paidInMonth: month ? typed(month) : null,
});
const signOn = (total: number, ...payments: [number, number][]): Piece => ({
  kind: "oneTimeCash",
  id: "sign-on",
  total: typed(total),
  payments: typed(steps(...payments)),
});
const grant = (amount: number, vesting: Step[], start: string | null = null): Piece => ({
  kind: "stockGrant",
  everyMonths: null,
  cliffMonths: null,
  id: `grant-${start}`,
  total: typed({ unit: "dollars", amount }),
  grantPrice: typed(50),
  start: start ? typed(start) : null,
  vesting: typed(vesting),
});
const place = (state: string, start: string | null = null, rate: number | null = null) => ({
  state: typed(state),
  taxRatePercent: rate == null ? null : typed(rate),
  home: null,
  livesInNewYorkCity: null,
  start: start ? typed(start) : null,
});
const job = (state: string, pay: Piece[], changes: Partial<Job> = {}): Job => ({
  id: "job",
  type: typed("offer"),
  start: null,
  places: [place(state)],
  sharePrice: typed(50),
  pay,
  ...changes,
});
const person = (
  changes: Partial<Person> = {},
  choices: Partial<Person["choices"]> = {},
): Person => {
  const { person: base } = emptyRecord();
  return { ...base, ...changes, choices: { ...base.choices, ...choices } };
};
const work = (t: ReturnType<typeof fromPay>) => {
  if (!t.ok) throw new Error(JSON.stringify(t.problems));
  return { ...t, result: calculatePay(t.input) };
};
const inYear = (what: Job, year: number, who = person()) => work(fromPay(who, what, year));
const inTaxYear = (what: Job, year: number, who = person()) =>
  work(fromPayTaxYear(who, what, year));

type ByHand = { wages: number; federal: number; state: number; payroll: number };
function expectTaxes({ result }: ReturnType<typeof inYear>, hand: ByHand) {
  expect(result.income.wages, "wages").toBeCloseTo(hand.wages, 1);
  expect(result.taxes.federal, "federal").toBeCloseTo(hand.federal, 1);
  expect(result.taxes.state, "state").toBeCloseTo(hand.state, 1);
  expect(result.taxes.fica + result.taxes.sdi, "payroll").toBeCloseTo(hand.payroll, 1);
  // The same cash two ways: month by month, and in minus out.
  expect(cashFlow(result).afterTaxCash).toBeCloseTo(result.afterTaxCash, 1);
}
// Single, 2027. California's 2026 tables are raised 2.5%, so its deduction is 6,047.50 and its credit is 161.95.
/** Between 77,076.93 and 393,711.73 after the deduction, where the tax is 3,393.65 + 9.3% of the rest. */
const california = (wages: number) => 3393.65 + 0.093 * (wages - 6047.5 - 77076.93) - 161.95;
/** Over the 192,300 Social Security limit: 11,922.60, then 1.45%, and 0.9% over 200,000. */
const fica = (wages: number) => 11922.6 + 0.0145 * wages + 0.009 * (wages - 200000);

describe("the eight packages, by hand", () => {
  test("1. salary only, Texas", () => {
    // 120,000 - 16,600 = 103,400: 5,987 + 22% of the amount over 52,025.
    expectTaxes(inYear(job("TX", [salary(120000)]), 1), {
      wages: 120000,
      federal: 5987 + 0.22 * 51375,
      state: 0,
      payroll: 120000 * 0.0765,
    });
  });
  test("2. salary, bonus and $200,000 over 4 years with a 1-year wait", () => {
    const pay = [salary(180000), bonus(10), grant(200000, standard)];
    // 180,000 + 18,000 + 50,000. State tax and disability insurance, 18,565.13 + 3,472, beat the 16,600 deduction.
    // 248,000 - 22,037.13 = 225,962.87: 42,357 + 32% of the amount over 208,325.
    for (const year of [1, 2, 4])
      expectTaxes(inYear(job("CA", pay), year), {
        wages: 248000,
        federal: 42357 + 0.32 * 17637.87,
        state: california(248000),
        payroll: fica(248000) + 0.014 * 248000,
      });
    // By real tax year from February 1: nothing vests in the first, and four times in the second.
    const dated = job("CA", pay, { start: typed("2026-02-01") });
    expect([2026, 2027, 2028].map((y) => inTaxYear(dated, y).result.rsuGross)).toEqual([
      0, 87500, 50000,
    ]);
  });
  test("3. more stock later, and a sign-on paid over 2 years", () => {
    const later = steps([12, 10], [24, 20], [30, 17.5], [36, 17.5], [42, 17.5], [48, 17.5]);
    const what = job("CA", [
      salary(180000),
      signOn(60000, [0, 50], [12, 50]),
      grant(240000, later),
    ]);
    // Year 1: 180,000 + 30,000 + 24,000. State tax and insurance are 17,263.13 + 3,276.
    // 234,000 - 20,539.13 = 213,460.87.
    expectTaxes(inYear(what, 1), {
      wages: 234000,
      federal: 42357 + 0.32 * (213460.87 - 208325),
      state: california(234000),
      payroll: fica(234000) + 0.014 * 234000,
    });
    // Year 2: 180,000 + 30,000 + 48,000. 258,000 - (19,495.13 + 3,612) = 234,892.87.
    expectTaxes(inYear(what, 2), {
      wages: 258000,
      federal: 42357 + 0.32 * (234892.87 - 208325),
      state: california(258000),
      payroll: fica(258000) + 0.014 * 258000,
    });
    // Year 3: 180,000 + 84,000. 264,000 - (20,053.13 + 3,696) = 240,250.87.
    expectTaxes(inYear(what, 3), {
      wages: 264000,
      federal: 42357 + 0.32 * (240250.87 - 208325),
      state: california(264000),
      payroll: fica(264000) + 0.014 * 264000,
    });
  });
  test("4. more stock up front, no wait", () => {
    const front = [40, 30, 20, 10].flatMap((percent, y) =>
      [3, 6, 9, 12].map((m): [number, number] => [12 * y + m, percent / 4]),
    );
    const what = job("CA", [salary(180000), grant(300000, steps(...front))]);
    // Year 1 is 32,702.65 over the 267,297.35 where the credit starts shrinking: 14 steps of $6, or 84.
    // 300,000 - (23,485.13 + 4,200) = 272,314.87: 60,349 + 35% of the amount over 264,550.
    expectTaxes(inYear(what, 1), {
      wages: 300000,
      federal: 60349 + 0.35 * (272314.87 - 264550),
      state: california(300000) + 84,
      payroll: fica(300000) + 0.014 * 300000,
    });
    // Year 4: 210,000 - (15,031.13 + 2,940) = 192,028.87: 18,549 + 24% of the amount over 109,125.
    expectTaxes(inYear(what, 4), {
      wages: 210000,
      federal: 18549 + 0.24 * (192028.87 - 109125),
      state: california(210000),
      payroll: fica(210000) + 0.014 * 210000,
    });
  });
  test("5. a current job with two grants", () => {
    const quarters = Array.from({ length: 16 }, (_, i): [number, number] => [3 * i + 3, 6.25]);
    const what = job(
      "CA",
      [salary(180000), grant(200000, standard), grant(80000, steps(...quarters), "2025-03-01")],
      { type: typed("current"), start: typed("2024-03-01") },
    );
    // Year 2: 180,000 + 50,000 + 20,000. 250,000 - (18,751.13 + 3,500) = 227,748.87.
    expectTaxes(inYear(what, 2), {
      wages: 250000,
      federal: 42357 + 0.32 * (227748.87 - 208325),
      state: california(250000),
      payroll: fica(250000) + 0.014 * 250000,
    });
    // Year 5: only the second grant. 200,000 - (14,101.13 + 2,800) = 183,098.87.
    expectTaxes(inYear(what, 5), {
      wages: 200000,
      federal: 18549 + 0.24 * (183098.87 - 109125),
      state: california(200000),
      payroll: fica(200000) + 0.014 * 200000,
    });
  });
  test("6. starts September 1 after another job", () => {
    const who = person({ earnedElsewhere: typed({ taxYear: 2026, amount: 100000 }) });
    const what = job("CA", [salary(180000), bonus(10, 3), grant(200000, standard)], {
      start: typed("2026-09-01"),
    });
    // The real 2026: 100,000 elsewhere and 4 months of salary, with 2026's published tables.
    // 160,000 - 16,100 = 143,900: 17,966 + 24% of the amount over 105,700.
    // California: 160,000 - 5,900 = 154,100: 3,310.86 + 9.3% of the amount over 75,197, less 158.
    const first = inTaxYear(what, 2026, who);
    expect(first.result.salary).toBeCloseTo(60000, 2);
    expectTaxes(first, {
      wages: 160000,
      federal: 17966 + 0.24 * 38200,
      state: 3310.86 + 0.093 * 78903 - 158,
      payroll: 160000 * 0.0765 + 160000 * 0.013,
    });
    expect(first.assumptions).toEqual([
      "bonusForMonthsWorked",
      "livesWhereTheyWork",
      "payElsewhereSameState",
      "noSavingsElsewhere",
      "age30",
    ]);
    // The real 2027: a bonus on 6 months of salary, 9,000, and stock on September 1 and December 1, 62,500.
    // 251,500 - (18,890.63 + 3,521) = 229,088.37.
    const second = inTaxYear(what, 2027, who);
    expect(second.result.bonus).toBeCloseTo(9000, 2);
    expectTaxes(second, {
      wages: 251500,
      federal: 42357 + 0.32 * (229088.37 - 208325),
      state: california(251500),
      payroll: fica(251500) + 0.014 * 251500,
    });
    // As years of the job, it's the same as package 2, whenever it starts.
    expectTaxes(inYear(what, 1, who), {
      wages: 248000,
      federal: 42357 + 0.32 * 17637.87,
      state: california(248000),
      payroll: fica(248000) + 0.014 * 248000,
    });
    expect(inYear(what, 1, who).assumptions).toContain("payElsewhereLeftOut");
  });
  test("7. moves from California to Washington in July", () => {
    const what = job("CA", [salary(180000), bonus(10, 3), grant(200000, standard)], {
      start: typed("2026-01-01"),
      places: [place("CA"), place("WA", "2026-07-01")],
    });
    // California taxes 6 months of salary, 90,000, all of March's bonus, 18,000, and 6 of the 12 months behind the
    // stock, 25,000. That's 133,000 of 248,000, so it gets that share of a full year's tax: 9,956.30.
    // Insurance is on the 108,000 paid there. Both are under the 16,600 deduction.
    // 248,000 - 16,600 = 231,400.
    const first = inYear(what, 1);
    expectTaxes(first, {
      wages: 248000,
      federal: 42357 + 0.32 * (231400 - 208325),
      state: (california(248000) * 133000) / 248000,
      payroll: fica(248000) + 0.014 * 108000,
    });
    expect(first.places.map((p) => p.state.value)).toEqual(["CA", "WA"]);
    expect(first.assumptions).toEqual(
      expect.arrayContaining(["splitBetweenStates", "statePayrollTaxLeftOut"]),
    );
    // Year 2, all in Washington. March's bonus was earned over 12 months, 4 of them in California: 6,000. The stock at
    // months 15, 18, 21 and 24 has 6 California months behind it each time: 12,500 x (6/15 + 6/18 + 6/21 + 6/24).
    expectTaxes(inYear(what, 2), {
      wages: 248000,
      federal: 42357 + 0.32 * (231400 - 208325),
      state: (california(248000) * (6000 + 15863.1)) / 248000,
      payroll: fica(248000),
    });
    // Once nothing left was earned in California, it's gone.
    expect(inYear(what, 5)).toMatchObject({ input: { places: undefined, tax: { state: "none" } } });
    expect(
      inYear(job("CA", [salary(180000)], { ...what, pay: [salary(180000)] }), 2).places,
    ).toHaveLength(1);
  });
  test("8. 1,800 shares over 3 years, no dollar amount", () => {
    const shares: Piece = {
      kind: "stockGrant",
      everyMonths: null,
      cliffMonths: null,
      id: "shares",
      total: typed({ unit: "shares", amount: 1800 }),
      grantPrice: null,
      start: null,
      vesting: typed(steps([12, 100 / 3], [24, 100 / 3], [36, 100 / 3])),
    };
    // 600 shares at $50. The rest is year 4 of package 4.
    for (const year of [1, 3])
      expectTaxes(inYear(job("CA", [salary(180000), shares]), year), {
        wages: 210000,
        federal: 18549 + 0.24 * (192028.87 - 109125),
        state: california(210000),
        payroll: fica(210000) + 0.014 * 210000,
      });
  });
});

describe("a move", () => {
  const start = typed("2026-01-01");
  const half = [place("CA"), place("TX", "2026-07-01")];
  test("into California: it taxes everything that arrives after the move", () => {
    const what = job("WA", [salary(180000), grant(50000, steps([12, 100]))], {
      start,
      places: [place("WA"), place("CA", "2026-07-01")],
    });
    // 90,000 + 50,000 of the 230,000.
    const { taxes } = inYear(what, 1).result;
    expect(taxes.state).toBeCloseTo((california(230000) * 140000) / 230000, 1);
    expect(taxes.sdi).toBeCloseTo(140000 * 0.014, 2);
  });
  test("California's extra 1% starts at $1 million of its own part", () => {
    const { result } = inYear(job("CA", [salary(3000000)], { start, places: half }), 1);
    const taxable = 3000000 - 6047.5;
    const onAll = calculateTax({ wages: 3000000 }, 2027, { state: "CA" }).state;
    // The full year's extra is 1% of the amount over 1,000,000. Half the income has its own 1,000,000.
    const brackets = onAll - 0.01 * (taxable - 1000000);
    expect(result.taxes.state).toBeCloseTo(brackets / 2 + 0.01 * (taxable / 2 - 1000000), 1);
  });
  test("away and back is one California bill", () => {
    const back = [...half, place("CA", "2026-10-01")];
    const { result } = inYear(job("CA", [salary(3000000)], { start, places: back }), 1);
    const once = [place("CA"), place("TX", "2026-10-01")];
    const same = inYear(job("CA", [salary(3000000)], { start, places: once }), 1).result;
    expect(result.taxes.state).toBeCloseTo(same.taxes.state, 1);
  });
  test("each paycheck and payment is withheld for the states that tax it", () => {
    const what = job("CA", [salary(180000), bonus(10, 9), grant(60000, steps([6, 50], [12, 50]))], {
      start,
      places: half,
    });
    const { result } = inYear(what, 1);
    const after = result.paychecks.filter((p) => p.date >= "2027-07-01");
    expect(result.paychecks.filter((p) => p.date < "2027-07-01").every((p) => p.sdi > 0)).toBe(
      true,
    );
    expect(after.every((p) => p.sdi === 0)).toBe(true);
    // September's bonus: 6 of the 8 months since the job began were in California.
    expect(after.map((p) => p.state).filter((v) => v > 0)).toEqual([
      expect.closeTo(18000 * 0.1023 * (6 / 8), 1),
    ]);
    // Stock is half in June, all California's, and half in December, half California's.
    const stock = result.months.map((m) => m.rsuWithholding - m.rsuPayrollTax - 0.22 * m.rsu);
    expect(stock[5]).toBeCloseTo(30000 * 0.1023, 1);
    expect(stock[11]).toBeCloseTo(15000 * 0.1023, 1);
  });
  test("the state tax is traced to the pay each state taxed", () => {
    const what = job("CA", [salary(180000), grant(200000, standard)], { start, places: half });
    const { result } = inYear(what, 2);
    const { sources, total } = attributeTaxes(result);
    expect(sources.find((s) => s.id === "salary")?.state).toBe(0);
    expect(sources.find((s) => s.id === "rsu")?.state).toBeCloseTo(result.taxes.state, 2);
    expect(sources.reduce((n, s) => n + s.total, 0)).toBeCloseTo(total, 2);
  });
  test("stock plan discounts go by the months of the offering", () => {
    const plan: Piece = {
      kind: "stockPurchasePlan",
      id: "plan",
      discountPercent: typed(15),
      looksBack: typed(false),
      purchaseMonths: typed([12]),
    };
    const who = person({}, { stockPurchasePercent: typed(10) });
    const { result } = inYear(job("CA", [salary(120000), plan], { start, places: half }), 1, who);
    const all = 120000 + result.espp.ordinary;
    // Half the salary, and 6 of the 12 months of the offering.
    expect(result.taxes.state / california(all)).toBeCloseTo(0.5, 4);
  });
  test("between typed rates: each state gets its own months, and the one left behind stops", () => {
    const places = [place("NJ", null, 6), place("OR", "2026-04-01", 9)];
    const what = job("NJ", [salary(120000), grant(40000, steps([12, 100]))], { start, places });
    const first = inYear(what, 1);
    expect(first.result.taxes.state).toBeCloseTo(30000 * 0.06 + 130000 * 0.09, 2);
    expect(first.assumptions).toEqual(
      expect.arrayContaining(["typedStateRate", "leftStateStopsTaxing"]),
    );
    expect(first.assumptions).not.toContain("californiaTaxEstimated");
  });
  // New Jersey: Technical Bulletin TB-39(R) taxes pay given up for a cafeteria plan, which is how HSA money leaves a
  // paycheck, and leaves out 401(k) money. Pennsylvania: its Personal Income Tax Guide taxes 401(k) money and leaves out
  // HSA money. README.md links both.
  test("New Jersey taxes HSA money and Pennsylvania 401(k) money, at a typed rate", () => {
    const saves = (type401k: "traditional" | "roth") =>
      person({}, { percent401k: typed(10), type401k: typed(type401k), hsaYearly: typed(3000) });
    const what = (...places: Job["places"]) => job("", [salary(120000)], { start, places });
    const taxIn = (
      state: string,
      rate: number,
      type401k: "traditional" | "roth" = "traditional",
    ) => {
      const { result } = inYear(what(place(state, null, rate)), 1, saves(type401k));
      // What paychecks withhold comes to the same, give or take the rounding of each one.
      const withheld = result.paychecks.reduce((n, p) => n + p.state, 0);
      expect(Math.abs(withheld - result.taxes.state), state).toBeLessThan(1);
      return result.taxes.state;
    };
    // 120,000 less only the 12,000 in a 401(k). Taking off the HSA too would make it $150 less.
    expect(taxIn("NJ", 5)).toBeCloseTo(108000 * 0.05, 2);
    expect(taxIn("NJ", 5, "roth")).toBeCloseTo(120000 * 0.05, 2);
    // 120,000 less only the 3,000 in an HSA, whichever 401(k) it is. Pennsylvania's real rate is 3.07%.
    expect(taxIn("PA", 3.07)).toBeCloseTo(117000 * 0.0307, 2);
    expect(taxIn("PA", 3.07, "roth")).toBeCloseTo(117000 * 0.0307, 2);
    // Others leave out both.
    expect(taxIn("OR", 9)).toBeCloseTo(105000 * 0.09, 2);

    // Half a year in each at the same rate is still two states: 60,000 less 6,000, then 60,000 less 1,500.
    const moved = what(place("NJ", null, 5), place("PA", "2026-07-01", 5));
    const { taxes } = inYear(moved, 1, saves("traditional")).result;
    expect(taxes.audit.states.map((s) => s.tax)).toEqual([
      expect.closeTo(54000 * 0.05, 2),
      expect.closeTo(58500 * 0.05, 2),
    ]);
  });
  test("to a state we have no rate for says so, in the year of the move", () => {
    const places = [place("CA"), place("NJ", "2027-04-01")];
    const what = job("CA", [salary(180000)], { start, places });
    expect(fromPay(person(), what, 1).ok).toBe(true);
    expect(fromPay(person(), what, 2)).toEqual({
      ok: false,
      problems: [{ kind: "unsupportedState", state: "NJ" }],
    });
  });
  test("for the new job: pay from the old one is taxed where they lived on January 1", () => {
    const who = person({ earnedElsewhere: typed({ taxYear: 2026, amount: 100000 }) });
    const moved = (places: Job["places"], someone = who) =>
      inTaxYear(job("CA", [salary(180000)], { start: typed("2026-09-01"), places }), 2026, someone);
    // 160,000 in all, as in package 6: a full year's California tax is 10,490.86. Insurance is 1.3%.
    const full = 3310.86 + 0.093 * 78903 - 158;
    const [wa, ca] = [place("WA"), place("CA", "2026-09-01")];
    for (const places of [
      [wa, ca],
      [ca, wa],
      [place("WA", "2025-01-01"), place("CA")],
      [place("WA", "2025-01-01"), ca],
    ]) {
      const { result } = moved(places);
      // Only the 4 months of the new salary, 60,000.
      expect(result.taxes.state).toBeCloseTo((full * 60000) / 160000, 1);
      expect(result.taxes.state).toBeCloseTo(3934.07, 1);
      expect(result.taxes.sdi).toBeCloseTo(780, 2);
    }
    const { result } = moved([place("CA"), place("WA", "2026-09-01")]);
    // Only the 100,000 from the old job.
    expect(result.taxes.state).toBeCloseTo(6556.79, 1);
    expect(result.taxes.sdi).toBeCloseTo(1300, 2);
    // With no other income, the earlier state has nothing to tax.
    const alone = moved([place("NJ"), ca], person());
    expect(alone.places.map((p) => p.state.value)).toEqual(["CA"]);
    expect(
      fromPayTaxYear(
        who,
        job("CA", [salary(180000)], { start: typed("2026-09-01"), places: [place("NJ"), ca] }),
        2026,
      ),
    ).toMatchObject({
      problems: [{ kind: "unsupportedState", state: "NJ" }],
    });
  });
  test("places before the job starts don't matter in a year of the job", () => {
    const places = [place("CA", "2025-12-01"), place("WA", "2025-01-01")];
    const { result, places: taxing } = inYear(job("CA", [salary(180000)], { start, places }), 1);
    expect(taxing.map((p) => p.state.value)).toEqual(["CA"]);
    expect(result.taxes.state).toBeCloseTo(california(180000), 1);
  });
  test("no date means from the start of the job, even after an earlier place", () => {
    const places = [place("CA"), place("WA", "2025-01-01")];
    const what = job("CA", [salary(180000)], { start: typed("2026-09-01"), places });
    for (const result of [inYear(what, 1), inTaxYear(what, 2026), inTaxYear(what, 2027)])
      expect(result.places.map((p) => p.state.value)).toEqual(["CA"]);
  });
  test("even a short stay needs a tax rate, and one of no days doesn't", () => {
    const stay = (from: string, to: string) =>
      job("CA", [salary(180000)], {
        start,
        places: [place("CA"), place("NJ", from), place("CA", to)],
      });
    // 10 days of pay were taxed there.
    const short = stay("2026-06-10", "2026-06-20");
    expect(fromPay(person(), short, 1).ok).toBe(false);
    expect(fromPayTaxYear(person(), short, 2026).ok).toBe(false);
    const none = stay("2026-06-10", "2026-06-10");
    expect(inTaxYear(none, 2026).places).toHaveLength(1);
    expect(inYear(none, 1).places).toHaveLength(1);
    expect(inYear(stay("2026-01-01", "2026-01-01"), 1).places).toHaveLength(1);
  });
  test("with a raise on the same day, in the middle of a month", () => {
    const pay = [salary(100000), salary(300000, "2027-09-16")];
    const places = [place("TX"), place("CA", "2027-09-16")];
    const { result } = inTaxYear(job("TX", pay, { start, places }), 2027);
    // 8.5 months at 100,000, then 3.5 at 300,000, which is 87,500 of 158,333.33.
    expect(result.salary).toBeCloseTo(158333.33, 1);
    expect(result.taxes.state).toBeCloseTo((california(158333.33) * 87500) / 158333.33, 1);
    expect(result.taxes.state).toBeCloseTo(5651.3, 0);
  });
  test("says when pay was partly earned in California, only after leaving it", () => {
    const stock = grant(50000, steps([12, 100]));
    const says = (places: Job["places"], pay: Piece[]) =>
      inYear(job("CA", [salary(180000), ...pay], { start, places }), 1).assumptions.includes(
        "earnedBeforeMove",
      );
    expect(says(half, [stock])).toBe(true);
    expect(says(half, [])).toBe(false);
    // All paid before the move.
    expect(says(half, [bonus(10, 3)])).toBe(false);
    expect(says([place("WA"), place("CA", "2026-07-01")], [stock])).toBe(false);
  });
  test("the day it happens: stock that vests comes first, pay comes after", () => {
    const what = job(
      "TX",
      [salary(120000), signOn(10000, [6, 100]), grant(40000, steps([6, 100]))],
      {
        start,
        places: [place("TX"), place("OR", "2026-07-01", 10)],
      },
    );
    expect(inYear(what, 1).result.taxes.state).toBeCloseTo((60000 + 10000) * 0.1, 2);
  });
});

describe("dates", () => {
  test("one-time cash arrives in the paycheck on or after its date", () => {
    const what = job("CA", [salary(180000), signOn(50000, [0, 40], [7, 60]), bonus(10, 3)]);
    const paid = inYear(what, 1).result.months.map((m) => Math.round(m.bonus));
    expect(paid).toEqual([20000, 0, 18000, 0, 0, 0, 0, 30000, 0, 0, 0, 0]);
  });
  test("on an anniversary, stock counts in the year just finished and cash in the new one", () => {
    const what = job("TX", [
      salary(120000),
      signOn(10000, [12, 100]),
      grant(40000, steps([12, 100])),
    ]);
    const [first, second] = [inYear(what, 1).result, inYear(what, 2).result];
    expect([first.rsuGross, first.bonus]).toEqual([40000, 0]);
    expect([second.rsuGross, second.bonus]).toEqual([0, 10000]);
  });
  test("a bonus month is a month of the calendar, wherever the job year starts", () => {
    const what = job("CA", [salary(180000), bonus(10, 3)], { start: typed("2026-09-01") });
    // March is the 7th month from September.
    const paid = inYear(what, 1).result.months.map((m) => m.bonus > 0);
    expect(paid.indexOf(true)).toBe(6);
  });
  test("a bonus is paid on the first of its month, even when the job starts later in a month", () => {
    const stateTax = (start: string, move: string, pay: Piece[]) => {
      const places = [place("TX"), { ...place("NY", move), livesInNewYorkCity: typed(true) }];
      return inYear(job("TX", pay, { start: typed(start), places }), 1).result.taxes.state;
    };
    /** Whether New York taxes the $18,000. When Texas has it, it only raises New York's rate on salary a little. */
    const isInNewYork = (start: string, move: string) =>
      stateTax(start, move, [salary(180000), bonus(10)]) - stateTax(start, move, [salary(180000)]) >
      1000;
    for (const start of ["2026-09-01", "2026-09-15", "2026-09-30", "2026-03-15", "2026-02-10"]) {
      const year = start < "2026-03-01" ? 2026 : 2027;
      expect(isInNewYork(start, `${year}-02-28`), `${start}, day before`).toBe(true);
      expect(isInNewYork(start, `${year}-03-01`), `${start}, that day`).toBe(true);
      expect(isInNewYork(start, `${year}-03-02`), `${start}, day after`).toBe(false);
      expect(isInNewYork(start, `${year}-03-10`), `${start}, later`).toBe(false);
    }
  });
  test("a real tax year from the middle of a month", () => {
    const what = job("TX", [salary(120000)], { start: typed("2027-11-16") });
    // 15 of November's 30 days, and December.
    const { result } = inTaxYear(what, 2027);
    expect(result.salary).toBeCloseTo(15000, 2);
    expect(result.paychecks.every((p) => p.date >= "2027-11-16")).toBe(true);
    // Too late for a payday: the last day of the year stands in.
    const late = inTaxYear(job("TX", [salary(120000)], { start: typed("2027-12-30") }), 2027);
    expect(late.result.paychecks.map((p) => p.date)).toEqual(["2027-12-31"]);
  });
  test("real tax years add up to the whole job", () => {
    const what = job(
      "CA",
      [salary(180000), signOn(60000, [0, 50], [12, 50]), grant(200000, standard)],
      { start: typed("2026-09-15") },
    );
    const years = [2026, 2027, 2028, 2029, 2030].map((y) => inTaxYear(what, y));
    const sum = (values: number[]) => values.reduce((n, v) => n + v, 0);
    expect(sum(years.map((y) => y.result.rsuGross))).toBeCloseTo(200000, 2);
    expect(sum(years.map((y) => y.cash.oneTimeCash))).toBeCloseTo(60000, 2);
    expect(years.at(-1)?.assumptions).toContain("federalTaxEstimated");
  });
  test("a real tax year that can't be shown says why", () => {
    const what = job("TX", [salary(120000)]);
    expect(fromPayTaxYear(person(), what, 2027)).toEqual({
      ok: false,
      problems: [{ kind: "missing", what: "jobStart" }],
    });
    const why = (start: string, year: number) =>
      fromPayTaxYear(person(), { ...what, start: typed(start) }, year);
    expect(why("2027-05-01", 2026)).toMatchObject({ problems: [{ why: "beforeJob" }] });
    expect(why("2024-05-01", 2025)).toMatchObject({ problems: [{ why: "beforeRules" }] });
  });
});

test("pay earned elsewhere uses up the Social Security limit, which each employer applies on its own", () => {
  const who = person({ earnedElsewhere: typed({ taxYear: 2027, amount: 170000 }) });
  const what = job("TX", [salary(180000)], { start: typed("2027-07-01") });
  const { result } = inTaxYear(what, 2027, who);
  // 170,000 + 90,000, over the 192,300 limit. This employer still withholds on all 90,000.
  expect(result.taxes.ss).toBeCloseTo(11922.6, 2);
  expect(result.paychecks.reduce((n, p) => n + p.ss, 0)).toBeCloseTo(90000 * 0.062, 1);
  expect(result.taxes.additionalMedicare).toBeCloseTo(0.009 * 60000, 2);
  expect(cashFlow(result).cashIn).toBeCloseTo(260000, 2);
  // Another year's pay from elsewhere doesn't count.
  expect(inTaxYear(what, 2028, who).result.earnedElsewhere).toBe(0);
});

test("dates that change nothing give the same taxes, across 2,000 made-up jobs", () => {
  let seed = 20270401;
  const random = (low: number, high: number) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return Math.round(low + (seed / 2 ** 32) * (high - low));
  };
  for (let i = 0; i < 2000; i++) {
    const state = ["CA", "TX", "OR"][random(0, 2)] ?? "CA";
    const pay = [
      salary(random(30000, 900000)),
      bonus(random(0, 40), random(1, 12)),
      grant(random(0, 2000000), standard),
    ];
    const who = person(
      {},
      { percent401k: typed(random(0, 20)), hsaYearly: typed(random(0, 4000)) },
    );
    const plain = job(state, pay, { places: [place(state, null, 8)] });
    const dated: Job = {
      ...plain,
      start: typed("2026-01-01"),
      // The same state twice, then a move after the year is over.
      places: [
        place(state, null, 8),
        place(state, `2026-${String(random(2, 12)).padStart(2, "0")}-01`, 8),
        place("NV", "2027-01-01"),
      ],
    };
    const [a, b] = [inYear(plain, 1, who), inYear(dated, 1, who)];
    expect(b.input.places).toBeUndefined();
    expect(b.assumptions).toEqual(a.assumptions);
    expect(b.result.taxes.total).toBeCloseTo(a.result.taxes.total, 2);
    expect(b.result.withholding).toBeCloseTo(a.result.withholding, 2);
    expect(b.result.afterTaxCash).toBeCloseTo(a.result.afterTaxCash, 2);
    // Split by hand between two places with the same rules, it's still the same bill.
    if (i % 10) continue;
    const { places: _, ...input } = a.input;
    const { state: rules, customStateRate } = input.tax;
    const cut = [0, random(1, 11)].map((from) => ({ state: rules, customStateRate, from }));
    const split = calculatePay({ ...input, places: cut });
    expect(split.taxes.total).toBeCloseTo(a.result.taxes.total, 2);
    expect(split.withholding).toBeCloseTo(a.result.withholding, 1);
  }
  // Slower machines, such as GitHub's, need more than the usual 5 seconds.
}, 60000);

// 26 CFR 1.415(j)-1(d) and 1.415(c)-1 for a 401(k), and 26 USC 223(b) for an HSA. Limits are Notice 2026-66 and Rev. Proc.
// 2026-24 for 2027, and Notice 2025-67 and Rev. Proc. 2025-19 for 2026.
describe("the most allowed in a year that starts partway through, by hand", () => {
  const max = {
    percent401k: typed("max" as const),
    afterTax401kYearly: typed("max" as const),
    hsaYearly: typed("max" as const),
  };
  const savedIn = (
    start: string,
    choices: Partial<Person["choices"]> = max,
    pay: Piece[] = [],
    age: Person["age"] = null,
  ) => {
    const taxYear = Number(start.slice(0, 4));
    const who = person({ age, earnedElsewhere: typed({ taxYear, amount: 60000 }) }, choices);
    const what = job("TX", [salary(180000), ...pay], { start: typed(start) });
    const { result } = inTaxYear(what, taxYear, who);
    expect(result.warnings.filter((w) => w.includes("capped"))).toEqual([]);
    const { traditional, roth, mega, hsa } = result.contributions;
    return [traditional + roth, mega, hsa].map(Math.round);
  };
  test("the full 401(k) limits, and an HSA by the month", () => {
    // 90,000 of pay. 75,000 less 25,500 is 49,500, and 6 twelfths of 4,500 is 2,250.
    expect(savedIn("2027-07-01")).toEqual([25500, 49500, 2250]);
    // The first of August is the first month they're covered from the start: 5 twelfths.
    expect(savedIn("2027-07-15")).toEqual([25500, 49500, 1875]);
    // 2026: 72,000 less 24,500, and half of 4,400.
    expect(savedIn("2026-07-01")).toEqual([24500, 47500, 2200]);
    expect(savedIn("2027-01-01")).toEqual([25500, 49500, 4500]);
  });
  test("no more than this job pays in the year", () => {
    // 30,000 of pay: 25,500, then the 4,500 left. 2 twelfths of an HSA.
    expect(savedIn("2027-11-01")).toEqual([25500, 4500, 750]);
    // From age 50 the limit is 34,000, so all of it. The HSA has no extra until 55.
    expect(savedIn("2027-11-01", max, [], typed(52))).toEqual([30000, 0, 750]);
  });
  test("a match counts for the pay in the year", () => {
    const match: Piece = {
      kind: "employerSavings",
      id: "savings",
      match401k: {
        ratePercent: typed(50),
        limit: typed({ unit: "percent", amount: 6 }),
        next: null,
      },
      hsaYearly: null,
    };
    // Half of 6% of 90,000 is 2,700.
    expect(savedIn("2027-07-01", max, [match])).toEqual([25500, 46800, 2250]);
  });
  test("amounts they typed are for a full year, so they're still cut to the months worked", () => {
    const typedIn = {
      percent401k: typed(10),
      afterTax401kYearly: typed(10000),
      hsaYearly: typed(3000),
    };
    expect(savedIn("2027-07-01", typedIn)).toEqual([9000, 5000, 1500]);
  });
});
