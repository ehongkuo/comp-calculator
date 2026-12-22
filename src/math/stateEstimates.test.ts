import { describe, expect, test } from "vitest";
import type { Job, Person, Piece, Value } from "../model/pay";
import { emptyRecord } from "../model/start";
import { STATES } from "../model/states";
import { calculatePay, cashFlow } from "./compensation";
import { ESTIMATE_STATES, fromPay, TAX_YEAR } from "./fromPay";
import { estimatedPayrollTax, estimatedTax, STATE_ESTIMATES } from "./stateEstimates";
import { calculateTax, type Income, limits } from "./taxEngine";

// State tax worked out by hand from the figures in stateEstimates.ts. Every number is made up.

const PLACES = Object.keys(STATE_ESTIMATES);
const FILINGS = ["single", "married"] as const;
type Filing = (typeof FILINGS)[number];
const placeOf = (code: string) => {
  const place = STATE_ESTIMATES[code];
  if (!place) throw new Error(code);
  return place;
};
const tax = (code: string, income: number | Partial<Income>, filing: Filing = "single") =>
  calculateTax(typeof income === "number" ? { wages: income } : income, 2027, {
    state: "estimate",
    estimatedState: code,
    filing,
  });
const none = () => 0;

describe("a year's tax on salary, by hand", () => {
  const examples: [string, number, Filing, number, string][] = [
    // Federal tax on 133,400 is 18,549 + 24% of 24,275 = 24,375. 150,000 - 2,500 - 1,500 - 24,375 = 121,625.
    ["AL", 150000, "single", 10 + 100 + 0.05 * 118625, "federal tax comes off"],
    // The state's own formula: 3.7% of all of it, less 79.90, less the 29 credit.
    ["AR", 150000, "single", 0.037 * 147530 - 79.9 - 29, "lower rates are taken back"],
    // No exemption left. 23,500 past 56,500 is 5 steps of 25.
    ["CT", 80000, "single", 200 + 1800 + 0.055 * 30000 + 125, "add-back"],
    // 20 steps of 90, past both of the first add-backs.
    ["CT", 300000, "single", 14000 + 0.069 * 50000 + 250 + 250 + 1800, "recapture"],
    // No exemption left, and the full 10% credit.
    ["CT", 90000, "married", (400 + 0.045 * 70000) * 0.9, "credit"],
    // 80,000 - 3,500 - 3,200 = 73,300. The county takes 3.2% of it.
    ["MD", 80000, "single", 90 + 0.0475 * 70300 + 0.032 * 73300, "county"],
    // Each exemption is 1,600 here: 160,000 - 7,000 - 3,200 = 149,800.
    ["MD", 160000, "married", 90 + 0.0475 * 146800 + 0.032 * 149800, "smaller exemption"],
    // 44,600 of the 75,000 past the start leaves 6,728.53 of the deduction. Taxable: 137,971.47.
    ["ME", 150000, "single", 1589.2 + 2527.88 + 0.0715 * 73121.47, "shrinking deduction"],
    // 80,000 - 1,900 = 78,100.
    ["OH", 80000, "single", 332 + 0.0275 * 52050, "flat amount"],
    // Federal tax on 63,400 is 5,987 + 22% of 11,375 = 8,489.50. 80,000 - 2,910 - 8,489.50 = 68,600.50.
    ["OR", 80000, "single", 678.5 + 0.0875 * 57200.5 - 256, "federal tax comes off"],
    // At most 5,250 of federal tax comes off, and there's no credit: 132,000 - 8,160 = 123,840.
    ["OR", 132000, "single", 678.5 + 0.0875 * 112440, "less federal tax comes off"],
    // Two steps leave 60% of 16,950: 280,000 - 10,170 = 269,830.
    ["RI", 280000, "single", 3176.25 + 5122.88 + 0.0599 * 77280, "shrinking deduction"],
    // The deduction is 15,000 - 40,000 x 15/55 = 4,090.91. The state's own formula takes 966 off.
    ["SC", 80000, "single", 0.0521 * 75909.09 - 966, "shrinking deduction"],
    // The credit is 996 - 1.3% of 61,304 = 199.05.
    ["UT", 80000, "single", 0.0445 * 80000 - 199.05, "shrinking credit"],
    // The deduction is 13,960 - 12% of 59,880 = 6,774.40. Less 700 leaves 72,525.60.
    ["WI", 80000, "single", 528.85 + 1620.96 + 0.053 * 20575.6, "shrinking deduction"],
    // The rest have no extra rule here.
    ["IL", 100000, "single", 0.0495 * 96975, "flat rate"],
    ["IN", 80000, "single", (0.029 + 0.0195) * 79000, "county"],
    ["MN", 150000, "single", 1839.87 + 5344.12 + 0.0785 * 21220, "brackets"],
    ["MO", 80000, "single", 1392 * 0.195 + 0.047 * (63400 - 9744), "brackets"],
    // 12,765 off leaves 67,235. Married, 26,560 off leaves 53,440.
    ["KS", 80000, "single", 1196 + 0.0558 * 44235, "brackets"],
    ["KS", 80000, "married", 2392 + 0.0558 * 7440, "brackets for a couple"],
    // 149,000: 280 + 262.50 + 175 + 1,933.75, then 6.37%.
    ["NJ", 150000, "single", 2651.25 + 0.0637 * 74000, "brackets"],
  ];
  test.each(examples)("%s, $%i, %s", (code, income, filing, hand) => {
    expect(tax(code, income, filing).state).toBeCloseTo(hand, 1);
  });
  test("Pennsylvania taxes money put into a 401(k)", () => {
    expect(tax("PA", { wages: 180000, pretax: 18000 }).state).toBeCloseTo(0.0307 * 180000, 2);
    expect(tax("GA", { wages: 180000, pretax: 18000 }).state).toBeCloseTo(0.0499 * 147000, 2);
  });
});

test("matches figures the states publish", () => {
  const at = (code: string, income: number, filing: Filing = "single") =>
    estimatedTax(placeOf(code), income, filing, none).tax;
  // Taxable income is what's left after each state's deduction and exemption.
  expect(at("VA", 90000 + 10130)).toBeCloseTo(4917.5, 2);
  expect(at("OH", 68050 + 1900)).toBeCloseTo(1487, 0);
  expect(at("ND", 304850 + 33200, "married")).toBeCloseTo(4329.98, 1);
  // The credit comes off after the table.
  expect(at("DE", 60000 + 3250) + 110).toBeCloseTo(2943.5, 2);
  // So do Connecticut's take-backs: 250, 250 and 2,700.
  expect(at("CT", 500000) - 3200).toBeCloseTo(31250, 2);
  // Alabama's table goes in steps.
  expect(Math.abs(at("AL", 100000 + 4000) - 4958)).toBeLessThan(2.01);
});

describe("the table", () => {
  test("covers the 39 places without rules, and says where each came from", () => {
    const known = ["CA", "NY", "MA", "AK", "FL", "NV", "NH", "SD", "TN", "TX", "WA", "WY"];
    expect(PLACES.sort()).toEqual(
      Object.keys(STATES)
        .filter((s) => !known.includes(s))
        .sort(),
    );
    expect(PLACES).toHaveLength(39);
    for (const code of PLACES) {
      const { year, source, rates, ends, payroll } = placeOf(code);
      expect([2026, 2027], code).toContain(year);
      for (const link of [source, payroll?.source ?? source]) expect(link).toMatch(/^https:/);
      for (const f of FILINGS) {
        expect(ends[f], code).toHaveLength(rates.length - 1);
        expect(ends[f], code).toEqual([...ends[f]].sort((a, b) => a - b));
      }
    }
    expect(PLACES.filter((code) => placeOf(code).county)).toEqual(["IN", "MD"]);
  });
  test("states that use the federal deduction have this year's", () => {
    const deduction = limits(TAX_YEAR).federalDeduction;
    for (const code of ["CO", "ID", "IA", "MO", "MT", "NM", "ND"])
      expect(placeOf(code).deduction, code).toEqual(deduction);
  });
  test("each bracket starts where the last one ends", () => {
    for (const code of PLACES)
      for (const filing of FILINGS) {
        const place = { ...placeOf(code), deduction: undefined, exemption: undefined };
        const plain = { ends: place.ends, rates: place.rates, year: 2027, source: "" };
        const at = (income: number) =>
          estimatedTax({ ...plain, sure: "high" }, income, filing, none).tax;
        place.ends[filing].forEach((end, i, ends) => {
          expect(at(end + 1) - at(end), `${code} ${end}`).toBeCloseTo(
            // New Jersey's 2.45% band has no width for a single person.
            (place.rates[ends.lastIndexOf(end) + 1] ?? 0) / 100,
            5,
          );
          if (end - (ends[i - 1] ?? 0) > 1)
            expect(at(end) - at(end - 1), `${code} ${end}`).toBeCloseTo(
              (place.rates[i] ?? 0) / 100,
              5,
            );
        });
      }
  });
  test("tax is never below zero, and never falls as salary rises", () => {
    for (const code of PLACES)
      for (const filing of FILINGS) {
        let before = 0;
        for (let income = 0; income <= 1500000; income += income < 400000 ? 250 : 5000)
          for (const salary of [income, income + 1]) {
            const { state } = tax(code, salary, filing);
            expect(state, `${code}, ${filing}, ${salary}`).toBeGreaterThanOrEqual(before - 0.001);
            before = state;
          }
      }
  }, 60000);
});

test("rules left out change the tax by less than $300, from $50,000 to $300,000", () => {
  // README.md lists these. Each is the state's own rule, less what we use.
  const leftOut: Record<string, [number, (income: number, filing: Filing) => number]> = {
    // No exemption past $250,000, or $500,000 together.
    IL: [150, (income, f) => (income > (f === "married" ? 500000 : 250000) ? 0.0495 * 3025 : 0)],
    // The deduction shrinks by 3% of income past $252,350. The top rate reached is 9.85%.
    MN: [141, (income) => 0.0985 * 0.03 * Math.max(0, income - 252350)],
    // Part of the federal tax comes off.
    MO: [
      91,
      (income, filing) => {
        const part = income <= 50000 ? 0.25 : income <= 100000 ? 0.15 : income <= 125000 ? 0.05 : 0;
        return 0.047 * part * calculateTax({ wages: income }, 2027, { filing }).federal;
      },
    ],
    // Bigger exemptions up to $40,000 and $80,000.
    OH: [14, (income, f) => (income <= 80000 ? 0.0275 * 250 * (f === "married" ? 2 : 1) : 0)],
  };
  for (const [code, [most, error]] of Object.entries(leftOut)) {
    let worst = 0;
    for (const filing of FILINGS)
      for (let income = 50000; income <= 300000; income += 500)
        worst = Math.max(worst, error(income, filing));
    expect(worst, code).toBeLessThanOrEqual(most);
    expect(worst, code).toBeGreaterThan(most - 1);
  }
});

test("employee payroll taxes on $150,000", () => {
  const limit = limits(2027).ssBase;
  const on = (code: string, pay = 150000) => estimatedPayrollTax(placeOf(code), pay, limit);
  const hand: Record<string, number> = {
    CO: 645,
    CT: 750,
    DE: 600,
    // 0.5% of 1,564.18 a week.
    HI: 406.69,
    MD: 675,
    ME: 750,
    MN: 660,
    // 0.425% of 46,400 and 0.48% of 150,000.
    NJ: 197.2 + 720,
    OR: 900 + 150,
    // 1.1% of 100,000.
    RI: 1100,
  };
  for (const code of PLACES) expect(on(code), code).toBeCloseTo(hand[code] ?? 0, 1);
  // Most stop at Social Security's limit. Oregon's transit tax doesn't.
  expect(on("CO", 300000)).toBeCloseTo(0.0043 * 192300, 2);
  expect(on("OR", 300000)).toBeCloseTo(0.006 * 192300 + 300, 2);
});

// ---- Whole jobs ----

const typed = <T>(value: T): Value<T> => ({ value, source: "typed" });
const place = (state: string, start: string | null = null, rate: number | null = null) => ({
  state: typed(state),
  taxRatePercent: rate == null ? null : typed(rate),
  livesInNewYorkCity: null,
  start: start ? typed(start) : null,
});
const job = (places: Job["places"], pay: { salary: number; bonus?: number; stock?: number }) => {
  const pieces: Piece[] = [
    { kind: "salary", id: "salary", yearly: typed(pay.salary), start: null },
    {
      kind: "bonus",
      id: "bonus",
      amount: typed({ unit: "percent", amount: pay.bonus ?? 0 }),
      paidInMonth: null,
    },
    {
      kind: "stockGrant",
      id: "grant",
      total: typed({ unit: "dollars", amount: pay.stock ?? 0 }),
      grantPrice: typed(50),
      start: null,
      vesting: typed(
        [6, 12, 18, 24].map((monthsAfterStart) => ({ monthsAfterStart, percent: 25 })),
      ),
    },
  ];
  const made: Job = {
    id: "job",
    type: typed("offer"),
    start: typed("2027-01-01"),
    places,
    sharePrice: typed(50),
    pay: pieces,
  };
  return made;
};
const { person } = emptyRecord();
const withChoices = (choices: Partial<Person["choices"]>, changes: Partial<Person> = {}) => ({
  ...person,
  ...changes,
  choices: { ...person.choices, ...choices },
});
const work = (what: Job, who = person, estimate = true) => {
  const t = fromPay(who, what, 1, estimate);
  if (!t.ok) throw new Error(JSON.stringify(t.problems));
  return { ...t, result: calculatePay(t.input) };
};
const randomFrom = (start: number) => {
  let seed = start;
  return (low: number, high: number) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return Math.round(low + (seed / 2 ** 32) * (high - low));
  };
};

describe("in a job", () => {
  test("until the page is ready, all 39 places still ask for a rate", () => {
    expect(ESTIMATE_STATES).toBe(false);
    for (const code of PLACES)
      expect(fromPay(person, job([place(code)], { salary: 180000 })), code).toEqual({
        ok: false,
        problems: [{ kind: "unsupportedState", state: code }],
      });
  });
  test("switched on, each place gives a result that says it's an estimate", () => {
    for (const code of PLACES) {
      const { assumptions, result } = work(job([place(code)], { salary: 180000 }));
      expect(assumptions, code).toContain("stateTaxEstimated");
      expect(result.taxes.state, code).toBeCloseTo(tax(code, 180000).state, 2);
      expect(result.taxes.audit.projectedState, code).toBe(true);
    }
  });
  test("a typed rate replaces the estimate, even 0%", () => {
    for (const rate of [0, 6]) {
      const what = job([place("OR", null, rate)], { salary: 180000, bonus: 10, stock: 100000 });
      expect(work(what)).toEqual(work(what, person, false));
      expect(work(what).assumptions).toContain("typedStateRate");
      expect(work(what).assumptions).not.toContain("stateTaxEstimated");
    }
  });
  test("switching it on changes nothing where it isn't used, across 500 made-up jobs", () => {
    const random = randomFrom(20270627);
    const others = ["CA", "NY", "MA", "TX", "WA"];
    for (let i = 0; i < 500; i++) {
      const [a, b] = [others[random(0, 4)] ?? "CA", others[random(0, 4)] ?? "CA"];
      const places = random(0, 1) ? [place(a), place(b, "2027-07-01")] : [place(a)];
      const what = job(places, {
        salary: random(30000, 900000),
        bonus: random(0, 40),
        stock: random(0, 2000000),
      });
      const who = withChoices({ percent401k: typed(random(0, 20)) });
      expect(work(what, who)).toEqual(work(what, who, false));
    }
  }, 60000);
  test("what's withheld from pay, bonuses and stock adds up to the tax due", () => {
    const random = randomFrom(20270915);
    for (const code of PLACES)
      for (let i = 0; i < 6; i++) {
        const married = random(0, 1) === 1;
        const who = withChoices(
          { percent401k: typed(random(0, 12)), hsaYearly: typed(random(0, 4000)) },
          { filing: typed(married ? "marriedJointly" : "single") },
        );
        const what = job([place(code)], {
          salary: random(50000, 400000),
          bonus: random(0, 30),
          stock: random(0, 800000),
        });
        const { result } = work(what, who);
        const withheld = (key: "state" | "sdi") => result.months.reduce((n, m) => n + m[key], 0);
        // Each of 26 paychecks rounds to the cent. A 401(k) that hits its limit partway leaves a bigger gap.
        const capped = result.paychecks.some((p) => p.capEvents.length);
        if (!capped)
          expect(Math.abs(withheld("state") - result.taxes.state), code).toBeLessThan(0.5);
        expect(Math.abs(withheld("sdi") - result.taxes.sdi), code).toBeLessThan(0.5);
        expect(cashFlow(result).afterTaxCash).toBeCloseTo(result.afterTaxCash, 1);
      }
  }, 60000);
  test("a move splits the year", () => {
    const whole = work(job([place("GA")], { salary: 180000 })).result.taxes.state;
    const half = work(job([place("GA"), place("TX", "2027-07-01")], { salary: 180000 }));
    expect(half.result.taxes.state).toBeCloseTo(whole / 2, 2);
    // Its part of stock that vests later is left out, as it is for a typed rate.
    const stock = job([place("GA"), place("TX", "2027-07-01")], { salary: 180000, stock: 90000 });
    expect(work(stock).assumptions).toContain("leftStateStopsTaxing");
    // Two estimated places aren't one state.
    const { states } = work(job([place("OR"), place("AL", "2027-07-01")], { salary: 180000 }))
      .result.taxes.audit;
    expect(states.map((s) => s.tax)).toEqual([
      expect.closeTo(tax("OR", 180000).state / 2, 2),
      expect.closeTo(tax("AL", 180000).state / 2, 2),
    ]);
    // One that's estimated, after one that isn't and still taxes the stock.
    const mixed = work(
      job([place("CA"), place("OR", "2027-07-01")], { salary: 180000, stock: 200000 }),
    );
    expect(mixed.assumptions).toEqual(
      expect.arrayContaining(["stateTaxEstimated", "californiaTaxEstimated", "earnedBeforeMove"]),
    );
    expect(cashFlow(mixed.result).afterTaxCash).toBeCloseTo(mixed.result.afterTaxCash, 1);
  });
});
