import { describe, expect, test } from "vitest";
import type { Job, Person, Piece, Step, Value } from "../model/pay";
import { emptyRecord } from "../model/start";
import { calculatePay } from "./compensation";
import { paydays } from "./equity";
import { fromPay, fromPayTaxYear, TAX_YEAR } from "./fromPay";

// The made-up packages from docs/data-model.md, plus the choices a person can make.
// Taxes here are for 2027. The ones worked out by hand are in "2027 taxes, by hand".
const typed = <T>(value: T): Value<T> => ({ value, source: "typed" });
const evenly = (first: number, every: number, last: number): Step[] => {
  const months = Array.from({ length: (last - first) / every + 1 }, (_, i) => first + i * every);
  return months.map((m, i) => ({
    monthsAfterStart: m,
    percent: ((i === 0 ? m : every) / last) * 100,
  }));
};
const salary = (yearly: number, start: string | null = null): Piece => ({
  kind: "salary",
  id: `salary-${start}`,
  yearly: typed(yearly),
  start: start ? typed(start) : null,
});
const grant = (amount: number, vesting: Step[], start: string | null = null): Piece => ({
  kind: "stockGrant",
  everyMonths: null,
  cliffMonths: null,
  id: "grant",
  total: typed({ unit: "dollars", amount }),
  grantPrice: typed(50),
  start: start ? typed(start) : null,
  vesting: typed(vesting),
});
const job = (state: string, pay: Piece[], changes: Partial<Job> = {}): Job => ({
  id: "job",
  type: typed("offer"),
  start: null,
  places: [
    {
      state: typed(state),
      taxRatePercent: null,
      home: null,
      livesInNewYorkCity: null,
      start: null,
    },
  ],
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
const translate = (who: Person, what: Job, year = 1) => {
  const t = fromPay(who, what, year);
  if (!t.ok) throw new Error(JSON.stringify(t.problems));
  return { ...t, result: calculatePay(t.input) };
};
const stockIn = (what: Job, year: number) => translate(person(), what, year).result.rsuGross;

// 120,000 - 16,600 = 103,400: 5,987 + 22% of the amount over 52,025. Payroll tax is 7.65%.
const texasTax = 5987 + 0.22 * 51375 + 9180;

// Federal figures are the published 2027 ones. California's are its 2026 tables raised 2.5%, our estimate.
describe("2027 taxes, by hand (sources in README.md)", () => {
  test("$120,000 in Texas", () => {
    const { result, input, assumptions } = translate(person(), job("TX", [salary(120000)]));
    expect(input.taxYear).toBe(2027);
    expect(result.taxes.federal).toBeCloseTo(5987 + 0.22 * 51375, 2);
    expect(result.taxes.total).toBeCloseTo(texasTax, 2);
    expect(assumptions).toEqual(["livesWhereTheyWork", "age30"]);
  });
  test("$180,000 in California", () => {
    const { taxes } = translate(person(), job("CA", [salary(180000)])).result;
    // 180,000 - 16,600 = 163,400: 18,549 + 24% of the amount over 109,125.
    expect(taxes.federal).toBeCloseTo(18549 + 0.24 * 54275, 2);
    expect(taxes.ss + taxes.medicare).toBeCloseTo(11160 + 2610, 2);
    expect(taxes.sdi).toBeCloseTo(180000 * 0.014, 2);
    // 180,000 - 6,047.50 = 173,952.50: 3,393.65 + 9.3% of the amount over 77,076.93, less a 161.95 credit.
    expect(taxes.state).toBeCloseTo(3393.65 + 0.093 * 96875.57 - 161.95, 1);
  });
  test("California tax withheld from paychecks follows the EDD's 2027 schedule, not our estimate", () => {
    const { result } = translate(person(), job("CA", [salary(180000)]));
    const taxes = result.taxes;
    // Worked out in taxEngine.test.ts. Everything else withheld matches the tax due.
    const state = 3641.97 + 0.1023 * 98903 - 173.8;
    const rest = taxes.total - taxes.state;
    // Each of 26 paychecks rounds five taxes to the cent.
    expect(Math.abs(result.withholding - (rest + state))).toBeLessThan(0.65);
  });
  test("tax withheld from $50,000 of stock in California, past the Social Security limit", () => {
    const { result } = translate(
      person({}, { whenSharesVest: typed("sellForTax") }),
      job("CA", [salary(180000), grant(50000, evenly(12, 12, 12))]),
    );
    // 192,300 - 180,000 = 12,300 still owes Social Security, and 30,000 is over the 200,000 extra Medicare line.
    const payroll = 0.062 * 12300 + 0.0145 * 50000 + 0.009 * 30000;
    expect(result.rsuSellToCover).toBeCloseTo(50000 * (0.22 + 0.1023 + 0.014) + payroll, 2);
  });
});

test("says which California figures are estimates", () => {
  const estimates = (what: Job, year = 1) =>
    translate(person(), what, year).assumptions.filter((a) => a.startsWith("california"));
  const stock = grant(50000, evenly(12, 12, 12));
  const bonus: Piece = {
    kind: "bonus",
    id: "bonus",
    amount: typed({ unit: "percent", amount: 10 }),
    paidInMonth: null,
  };
  // What's withheld from bonuses and stock in 2027 is published. Only the yearly tax isn't.
  for (const more of [[], [bonus], [stock]])
    expect(estimates(job("CA", [salary(180000), ...more]))).toEqual(["californiaTaxEstimated"]);
  expect(estimates(job("TX", [salary(180000), bonus, stock]))).toEqual([]);
  // A later calendar year keeps 2027's rate, and says so when something is withheld at it.
  const in2028 = (...more: Piece[]) => {
    const what = { ...job("CA", [salary(180000), ...more]), start: typed("2027-01-01") };
    const later = fromPayTaxYear(person(), what, 2028);
    return later.ok && later.assumptions.includes("californiaWithholdingRateEstimated");
  };
  expect(in2028()).toBe(false);
  expect(in2028(bonus)).toBe(true);
  // Nothing is withheld from stock worth $0, or from a step where 0% vests.
  expect(in2028(grant(0, evenly(24, 24, 24)))).toBe(false);
  expect(in2028(grant(50000, evenly(12, 12, 12)))).toBe(true);
});

test("a year has 26 paychecks", () => {
  const { input } = translate(person(), job("TX", [salary(120000)]));
  const days = paydays(input, TAX_YEAR);
  expect(days).toHaveLength(26);
});

describe("packages from the data model", () => {
  test("salary only, Texas", () => {
    const { result } = translate(person(), job("TX", [salary(120000)]));
    expect(result.taxes.total).toBeCloseTo(texasTax, 2);
    expect(result.afterTaxCash).toBeCloseTo(120000 - texasTax, 2);
  });
  test("salary, bonus and $200,000 over 4 years with a 1-year wait", () => {
    const bonus: Piece = {
      kind: "bonus",
      id: "bonus",
      amount: typed({ unit: "percent", amount: 10 }),
      paidInMonth: null,
    };
    const what = job("CA", [salary(180000), bonus, grant(200000, evenly(12, 3, 48))]);
    expect([1, 2, 3, 4, 5].map((y) => Math.round(stockIn(what, y)))).toEqual([
      50000, 50000, 50000, 50000, 0,
    ]);
    expect(translate(person(), what).result.bonus).toBeCloseTo(18000, 2);
  });
  test("stock up front pays $120,000 in year 1 and $30,000 in year 4", () => {
    const steps = [40, 30, 20, 10].map((percent, i) => ({
      monthsAfterStart: 12 * (i + 1),
      percent,
    }));
    const what = job("CA", [salary(180000), grant(300000, steps)]);
    expect(stockIn(what, 1)).toBeCloseTo(120000, 2);
    expect(stockIn(what, 4)).toBeCloseTo(30000, 2);
  });
  test("a sign-on paid over 2 years", () => {
    const signOn: Piece = {
      kind: "oneTimeCash",
      id: "sign-on",
      total: typed(60000),
      payments: typed([
        { monthsAfterStart: 0, percent: 50 },
        { monthsAfterStart: 12, percent: 50 },
      ]),
    };
    const what = job("CA", [salary(180000), signOn]);
    const cash = [1, 2, 3].map((y) => translate(person(), what, y).cash.oneTimeCash);
    expect(cash).toEqual([30000, 30000, 0]);
    expect(translate(person(), what).result.bonus).toBeCloseTo(30000, 2);
  });
  test("two grants that overlap, the second a year later", () => {
    const what = job(
      "CA",
      [
        salary(180000),
        grant(200000, evenly(12, 3, 48)),
        grant(80000, evenly(3, 3, 48), "2025-03-01"),
      ],
      { start: typed("2024-03-01") },
    );
    expect(stockIn(what, 1)).toBeCloseTo(50000, 2);
    expect(stockIn(what, 2)).toBeCloseTo(70000, 2);
    expect(stockIn(what, 5)).toBeCloseTo(20000, 2);
  });
  test("a typed tax rate stands in for a state we don't have rules for", () => {
    const at = (state: string, rate: number) =>
      job(state, [salary(120000)], {
        places: [
          {
            state: typed(state),
            taxRatePercent: typed(rate),
            home: null,
            livesInNewYorkCity: null,
            start: null,
          },
        ],
      });
    const oregon = translate(person(), at("OR", 8));
    // 8% of all 120,000, on top of the same federal and payroll tax as in Texas.
    expect(oregon.result.taxes.total).toBeCloseTo(texasTax + 9600, 2);
    expect(oregon.assumptions).toContain("typedStateRate");
    expect(translate(person(), at("OR", 0)).result.taxes.total).toBeCloseTo(texasTax, 2);
    // Where we have the rules, they win.
    expect(translate(person(), at("TX", 8)).result.taxes.total).toBeCloseTo(texasTax, 2);
    expect(translate(person(), at("CA", 8)).input.tax.state).toBe("CA");
  });
  test("shares with no dollar amount", () => {
    const shares: Piece = {
      kind: "stockGrant",
      everyMonths: null,
      cliffMonths: null,
      id: "shares",
      total: typed({ unit: "shares", amount: 1800 }),
      grantPrice: null,
      start: null,
      vesting: typed(evenly(12, 12, 36)),
    };
    expect(stockIn(job("CA", [salary(180000)].concat(shares)), 1)).toBeCloseTo(30000, 2);
    expect(fromPay(person(), job("CA", [salary(180000), shares], { sharePrice: null }))).toEqual({
      ok: false,
      problems: [{ kind: "missing", what: "sharePrice" }],
    });
  });
});

test("a price change moves the stock, not the number of shares", () => {
  const what = job("CA", [salary(180000), grant(200000, evenly(12, 3, 48))]);
  expect(stockIn({ ...what, sharePrice: typed(75) }, 1)).toBeCloseTo(75000, 2);
  const unknown = translate(person(), { ...what, sharePrice: null });
  expect(unknown.result.rsuGross).toBeCloseTo(50000, 2);
  expect(unknown.assumptions).toContain("vestsAtGrantPrice");
});

test("a raise counts from the month it starts", () => {
  const what = job("CA", [salary(120000), salary(180000, "2026-07-01")], {
    start: typed("2026-01-01"),
  });
  expect(translate(person(), what).input.salary).toBeCloseTo(150000, 2);
  expect(translate(person(), what, 2).input.salary).toBeCloseTo(180000, 2);
});

describe("choices and savings", () => {
  const savings: Piece = {
    kind: "employerSavings",
    id: "savings",
    match401k: { ratePercent: typed(50), limit: typed({ unit: "percent", amount: 6 }), next: null },
    hsaYearly: typed(1000),
  };
  test("401(k) with a match, HSA and an after-tax 401(k)", () => {
    const who = person(
      {},
      {
        percent401k: typed(10),
        type401k: typed("roth"),
        afterTax401kYearly: typed(5000),
        hsaYearly: typed(2000),
      },
    );
    const { contributions } = translate(who, job("CA", [salary(180000), savings])).result;
    expect(contributions).toMatchObject({
      traditional: 0,
      mega: 5000,
      hsa: 2000,
      hsaEmployer: 1000,
    });
    expect(contributions.roth).toBeCloseTo(18000, 2);
    expect(contributions.employer).toBeCloseTo(5400, 2);
  });
  test("a match limit in dollars", () => {
    const dollars: Piece = {
      ...savings,
      match401k: {
        ratePercent: typed(100),
        limit: typed({ unit: "dollars", amount: 4000 }),
        next: null,
      },
    } as Piece;
    const who = person({}, { percent401k: typed(10) });
    for (const yearly of [180000, 500000]) {
      const { result } = translate(who, job("CA", [salary(yearly), dollars]));
      expect(result.contributions.employer).toBeCloseTo(4000, 2);
    }
  });
  // "100% of the first 3% and 50% of the next 2%", the example in 26 CFR 1.401(k)-3(c)(2).
  test("a match with two steps, by hand", () => {
    const steps = (unit: "percent" | "dollars", first: number, next: number): Piece => ({
      ...savings,
      hsaYearly: null,
      match401k: {
        ratePercent: typed(100),
        limit: typed({ unit, amount: first }),
        next: { ratePercent: typed(50), limit: typed({ unit, amount: next }) },
      },
    });
    const adds = (yearly: number, percent: number, match = steps("percent", 3, 2)) =>
      translate(person({}, { percent401k: typed(percent) }), job("TX", [salary(yearly), match]))
        .result.contributions.employer;
    // 3,000 + half of 2,000. Putting in more adds nothing.
    expect(adds(100000, 5)).toBeCloseTo(4000, 2);
    expect(adds(100000, 10)).toBeCloseTo(4000, 2);
    // 3,000 + half of 1,000, then only the first step.
    expect(adds(100000, 4)).toBeCloseTo(3500, 2);
    expect(adds(100000, 2)).toBeCloseTo(2000, 2);
    expect(adds(100000, 0)).toBe(0);
    // Pay counts up to 375,000: 11,250 + half of 7,500.
    expect(adds(500000, 5)).toBeCloseTo(15000, 2);
    expect(adds(100000, 5, steps("dollars", 3000, 2000))).toBeCloseTo(4000, 2);
  });
  test("what happens to shares", () => {
    const what = job("CA", [salary(180000), grant(200000, evenly(12, 3, 48))]);
    const kept = (choice: "sellForTax" | "sellAll" | "keepAll") =>
      translate(person({}, { whenSharesVest: typed(choice) }), what).result.stockAssets;
    expect(kept("sellAll")).toBe(0);
    expect(kept("keepAll")).toBeCloseTo(50000, 2);
    expect(kept("sellForTax")).toBeGreaterThan(25000);
    expect(kept("sellForTax")).toBeLessThan(35000);
  });
  test.each([[[6, 12]], [[5, 11]], [[3, 6, 9, 12]], [[2, 11]]])(
    "a stock purchase plan that buys in months %j",
    (months) => {
      const plan: Piece = {
        kind: "stockPurchasePlan",
        id: "plan",
        discountPercent: typed(15),
        looksBack: typed(true),
        purchaseMonths: typed(months),
      };
      const who = person({}, { stockPurchasePercent: typed(10) });
      const t = translate(who, job("CA", [salary(120000), plan]));
      // 12,000 of deductions buys stock worth 12,000 / 0.85, sold right away. Nothing was set aside before the job
      // began, and December's 2 of 26 paychecks buy nothing until next year when the last purchase is in November.
      const spent = 12000 * (months.at(-1) === 11 ? 24 / 26 : 1);
      expect(t.result.espp.ordinary).toBeCloseTo(spent / 0.85 - spent, 1);
      expect(t.assumptions.includes("onePurchaseAYear")).toBe(months[0] === 2);
      expect(t.result.espp.lots.at(-1)?.purchaseDate.slice(0, 7)).toBe(
        `${TAX_YEAR}-${String(months.at(-1)).padStart(2, "0")}`,
      );
    },
  );
  test("when no one has said which months a plan buys in, each year of the job ends on a purchase", () => {
    const plan: Piece = {
      kind: "stockPurchasePlan",
      id: "plan",
      discountPercent: typed(15),
      looksBack: { value: true, source: "assumed" },
      purchaseMonths: { value: [6, 12], source: "assumed" },
    };
    const who = person({}, { stockPurchasePercent: typed(10), whenPlanBuys: typed("keepAll") });
    const what = { ...job("TX", [salary(120000), plan]), start: typed("2027-09-01") };
    for (const year of [1, 2]) {
      const { result, assumptions } = translate(who, what, year);
      expect(result.stockAssets).toBeCloseTo(12000 / 0.85, 1);
      expect(result.espp).toMatchObject({ proceeds: 0, ordinary: 0 });
      expect(assumptions).not.toContain("purchasedSharesSoldRightAway");
    }
  });
  test("deductions, before and after tax", () => {
    const deduction = (yearly: number, beforeTax: boolean): Piece => ({
      kind: "deduction",
      id: `${beforeTax}`,
      yearly: typed(yearly),
      beforeTax: typed(beforeTax),
    });
    const what = job("CA", [salary(180000), deduction(2400, true), deduction(600, false)]);
    const { result } = translate(person(), what);
    expect(result.benefits).toBeCloseTo(3000, 2);
    expect(result.income.payrollDeduction).toBeCloseTo(2400, 2);
  });
});

test("household income is a spouse's pay when filing jointly, and other income when single", () => {
  const what = job("CA", [salary(180000)]);
  const otherHouseholdIncome = typed(60000);
  const joint = translate(person({ otherHouseholdIncome, filing: typed("marriedJointly") }), what);
  expect(joint.result.income).toMatchObject({ spouse: 60000, ordinary: 0 });
  expect(joint.assumptions).toContain("otherIncomeIsSpousePay");
  expect(translate(person({ otherHouseholdIncome }), what).result.income).toMatchObject({
    spouse: 0,
    ordinary: 60000,
  });
});

test("says what's missing instead of guessing", () => {
  expect(fromPay(person(), { ...job("CA", []), places: [] })).toEqual({
    ok: false,
    problems: [
      { kind: "missing", what: "salary" },
      { kind: "missing", what: "state" },
    ],
  });
  expect(fromPay(person(), job("NJ", [salary(180000)]))).toEqual({
    ok: false,
    problems: [{ kind: "unsupportedState", state: "NJ" }],
  });
  const half = grant(100000, [{ monthsAfterStart: 12, percent: 50 }]);
  expect(fromPay(person(), job("CA", [salary(180000), half]))).toEqual({
    ok: false,
    problems: [{ kind: "not100Percent", pieceId: "grant" }],
  });
  const dated = grant(100000, evenly(12, 12, 48), "2026-03-01");
  expect(fromPay(person(), job("CA", [salary(180000), dated]))).toEqual({
    ok: false,
    problems: [{ kind: "missing", what: "jobStart" }],
  });
});
