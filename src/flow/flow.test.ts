import { describe, expect, test } from "vitest";
import { calculatePay } from "../math/compensation";
import { fromPayTaxYear } from "../math/fromPay";
import type { Job, Person, Piece, Step, Value } from "../model/pay";
import { emptyRecord } from "../model/start";
import { cellsOut } from "./cells";
import {
  type Amounts,
  amounts,
  between,
  type Flow,
  flowYears,
  grantEndsAfter,
  INS,
  income,
  isShown,
  OUTS,
  PART_IDS,
  PARTS,
  type PartId,
  type Period,
  PRICE_RANGE,
  scaleFor,
  TAXES,
  takeHome,
  toFlow,
  trace,
  type Year,
  yearCount,
} from "./flow";
import { layout } from "./layout";
import { madeUpJob, madeUpPerson } from "./madeUpJob";
import { atTaxTime, toMonths } from "./months";

// Every number here is made up.
const typed = <T>(value: T): Value<T> => ({ value, source: "typed" });
const sum = (values: number[]) => values.reduce((n, v) => n + v, 0);
const yearly = (...percents: number[]): Step[] =>
  percents.map((percent, i) => ({ monthsAfterStart: 12 * (i + 1), percent }));

type Package = {
  salary: number;
  bonus?: number;
  stock?: number;
  steps?: Step[];
  signOn?: number;
  state?: string;
  extras?: Piece[];
  person?: Partial<Person>;
  choices?: Partial<Person["choices"]>;
};
function build(p: Package): [Person, Job] {
  const { person } = emptyRecord();
  const pay: Piece[] = [
    { kind: "salary", id: "salary", yearly: typed(p.salary), start: null },
    ...(p.bonus
      ? [
          {
            kind: "bonus" as const,
            id: "bonus",
            amount: typed({ unit: "percent" as const, amount: p.bonus }),
            paidInMonth: null,
          },
        ]
      : []),
    ...(p.signOn
      ? [
          {
            kind: "oneTimeCash" as const,
            id: "sign-on",
            total: typed(p.signOn),
            payments: typed([{ monthsAfterStart: 0, percent: 100 }]),
          },
        ]
      : []),
    ...(p.stock
      ? [
          {
            kind: "stockGrant" as const,
            everyMonths: null,
            cliffMonths: null,
            id: "grant",
            total: typed({ unit: "dollars" as const, amount: p.stock }),
            grantPrice: typed(40),
            start: null,
            vesting: typed(p.steps ?? yearly(25, 25, 25, 25)),
          },
        ]
      : []),
    ...(p.extras ?? []),
  ];
  const state = p.state ?? "CA";
  return [
    { ...person, ...p.person, choices: { ...person.choices, ...p.choices } },
    {
      id: "job",
      type: typed("offer"),
      start: null,
      places: [
        {
          state: typed(state),
          taxRatePercent: state === "NJ" ? typed(6) : null,
          home: null,
          livesInNewYorkCity: null,
          start: null,
        },
      ],
      sharePrice: typed(40),
      pay,
    },
  ];
}
const match = (rate: number, limit: number): Piece => ({
  kind: "employerSavings",
  id: "savings",
  match401k: {
    ratePercent: typed(rate),
    limit: typed({ unit: "percent", amount: limit }),
    next: null,
  },
  hsaYearly: null,
});
/** 100% up to 3%, then 50% of the next 2%. */
const twoSteps: Piece = {
  kind: "employerSavings",
  id: "savings",
  match401k: {
    ratePercent: typed(100),
    limit: typed({ unit: "percent", amount: 3 }),
    next: { ratePercent: typed(50), limit: typed({ unit: "percent", amount: 2 }) },
  },
  hsaYearly: null,
};
/** A plan the way the home page saves it. */
const homePlan: Piece = {
  kind: "stockPurchasePlan",
  id: "stock-plan",
  discountPercent: typed(15),
  looksBack: { value: true, source: "assumed" },
  purchaseMonths: { value: [6, 12], source: "assumed" },
};
function yearsOf(p: Package, change = 0): Year[] {
  const result = flowYears(...build(p), change);
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  result.years.forEach((y) => {
    expectMonths(y, JSON.stringify({ ...p, change }));
  });
  return result.years;
}
const flows = (p: Package, change = 0): Flow[] => yearsOf(p, change).map((y) => y.flow);
const first = (p: Package, change = 0) => flows(p, change)[0] as Flow;

/** Each place money goes is in one of the cells on phones, and what a cell opens to adds up to its amount. */
function expectCells(flow: Flow, now: Amounts, period: Period, where: string) {
  const cells = cellsOut(flow, now, period);
  const inCells = cells.flatMap((c) => c.parts).sort();
  expect(inCells, `in cells, ${where}`).toEqual(
    OUTS.filter((id) => isShown(flow.parts[id])).sort(),
  );
  for (const { id, parts, lines } of cells) {
    if (!lines.length) continue;
    const cell = `${id}, ${period}, ${where}`;
    expect(sum(lines.map((l) => l.value)), `inside ${cell}`).toBe(sum(parts.map((x) => now[x])));
    // Tax is never money coming in.
    for (const l of lines)
      if (/tax/i.test(l.name) && id !== "taxes" && !l.id && !/401/.test(l.name))
        expect(l.value, `${l.name} in ${cell}`).toBeLessThanOrEqual(0);
  }
}

/** Every dollar into a part leaves it, the ends match the starts, and so do the amounts on screen. */
function expectBalanced(flow: Flow, where: string) {
  const { parts, links } = flow;
  for (const id of PART_IDS) {
    expect(parts[id], `${id} below zero, ${where}`).toBeGreaterThan(-0.01);
    const into = sum(links.filter((l) => l.to === id).map((l) => l.value));
    const out = sum(links.filter((l) => l.from === id).map((l) => l.value));
    const { side } = PARTS[id];
    if (side !== "in")
      expect(Math.abs(into - parts[id]), `into ${id}, ${where}`).toBeLessThan(0.01);
    if (side !== "out")
      expect(Math.abs(out - parts[id]), `out of ${id}, ${where}`).toBeLessThan(0.01);
  }
  for (const link of links)
    expect(link.value, `${link.from} to ${link.to}, ${where}`).toBeGreaterThan(-0.01);
  const total = (ids: PartId[]) => sum(ids.map((id) => parts[id]));
  expect(Math.abs(total(INS) - total(OUTS)), `in and out, ${where}`).toBeLessThan(0.01);

  for (const period of ["month", "year"] as const) {
    const shown = amounts(flow, period);
    const add = (ids: PartId[]) => sum(ids.map((id) => shown[id]));
    expectCells(flow, shown, period, where);
    expect(add(INS), `shown in, ${where}`).toBe(shown.total);
    expect(add(OUTS), `shown out, ${where}`).toBe(shown.total);
    expect(add(TAXES), `shown taxes, ${where}`).toBe(shown.taxes);
    const [months, unit] = period === "month" ? [12, 10] : [1, 100];
    for (const id of [...INS, ...OUTS, "taxes"] as const)
      expect(
        Math.abs(shown[id] - parts[id] / months),
        `${id} rounded too far, ${where}`,
      ).toBeLessThan(unit + 0.01);
  }
}

/** Each month balances, and the 12 of them with the tax-time amount are the year. */
function expectMonths(year: Year, where: string) {
  const { flow } = year;
  const months = toMonths(year);
  expect(months).toHaveLength(12);
  let worst = 0;
  const same = (a: number, b: number) => {
    worst = Math.max(worst, Math.abs(a - b));
  };
  for (const { flow: month, cash } of months) {
    for (const id of PART_IDS) {
      const add = (way: "from" | "to") =>
        sum(month.links.filter((l) => l[way] === id).map((l) => l.value));
      const { side } = PARTS[id];
      if (side !== "in") same(add("to"), month.parts[id]);
      if (side !== "out") same(add("from"), month.parts[id]);
      same(Math.min(0, month.parts[id]), 0);
    }
    for (const link of month.links) same(Math.min(0, link.value), 0);
    same(takeHome(month.parts), cash);
    const shown = amounts(month, "oneMonth");
    expectCells(month, shown, "oneMonth", where);
    for (const side of [INS, OUTS]) same(sum(side.map((id) => shown[id])), shown.total);
  }
  const all = (id: PartId) => sum(months.map((m) => m.flow.parts[id]));
  // Money set aside for stock comes and goes between months, and taxes differ by what's left for tax time.
  for (const id of [...INS, ...OUTS])
    if (!["fromSavings", "setAside", "waiting", "cash", ...TAXES].includes(id))
      same(all(id), flow.parts[id]);
  same(all("waiting") - all("setAside"), flow.parts.waiting);
  same(sum(TAXES.map(all)) + atTaxTime(year), flow.parts.taxes);
  same(sum(months.map((m) => m.cash)) - atTaxTime(year), takeHome(flow.parts));
  // Paychecks are whole cents, so a year can be a few cents off.
  expect(worst, where).toBeLessThan(0.35);
}

/**
 * What "Tax rates and official sources" says about each tax adds up: the income taxed, the deductions and the money
 * taken out before tax are the pay it counts. And that pay and money are what the flow shows, or a place's part of it.
 */
function expectExplained({ bills, flow: { parts } }: Year, where: string) {
  const cash = parts.salary + parts.bonus + parts.oneTimeCash + parts.earlierJob;
  // The discount on shares they keep isn't taxed yet.
  const discount = parts.planShares ? 0 : parts.purchasePlan;
  const pay = cash + parts.otherIncome + parts.vesting + discount;
  for (const bill of bills.filter((b) => b.lines.length)) {
    const which = `${bill.id} ${bill.state}, ${where}`;
    // Medicare is on all pay, so it stands in for the income payroll taxes are on.
    const taxed = bill.taxable ?? bill.lines.find((l) => l.kind === "medicare")?.on ?? Number.NaN;
    expect(Math.abs(taxed + bill.deduction + bill.pretax - bill.pay), which).toBeLessThan(0.01);
    expect(bill.pretax, which).toBeGreaterThanOrEqual(0);
    if (bill.id === "federal") expect(Math.abs(bill.pay - pay), which).toBeLessThan(1);
    else expect(bill.pay, which).toBeLessThan(pay + 1);
  }
}

describe("every flow balances", { timeout: 30000 }, () => {
  const plan: Piece = {
    kind: "stockPurchasePlan",
    id: "plan",
    discountPercent: typed(15),
    looksBack: typed(true),
    purchaseMonths: typed([5, 11]),
  };
  const deductions: Piece[] = [true, false].map((beforeTax) => ({
    kind: "deduction",
    id: `deduction-${beforeTax}`,
    yearly: typed(1800),
    beforeTax: typed(beforeTax),
  }));
  const extras: Record<string, Partial<Package>> = {
    nothing: {},
    "a sign-on and spending": { signOn: 30000, person: { monthlySpending: typed(4000) } },
    "every kind of saving": {
      choices: {
        percent401k: typed(15),
        afterTax401kYearly: typed(12000),
        hsaYearly: typed(3000),
      },
    },
    "a purchase plan and deductions": {
      extras: [plan, ...deductions],
      choices: { stockPurchasePercent: typed(10) },
    },
    "shares kept from a purchase plan, and a match": {
      extras: [plan, match(50, 6)],
      choices: {
        percent401k: typed(10),
        stockPurchasePercent: typed(12),
        whenPlanBuys: typed("keepAll"),
      },
      person: { monthlySpending: typed(3000) },
    },
    "a match larger than the limit, and more put in a plan than it can sell": {
      extras: [plan, match(500, 100)],
      choices: { percent401k: typed(30), stockPurchasePercent: typed(40) },
    },
    "the most allowed, and a match with two steps": {
      extras: [twoSteps],
      choices: {
        percent401k: typed("max"),
        afterTax401kYearly: typed("max"),
        hsaYearly: typed("max"),
      },
    },
    "more savings than pay": {
      choices: { percent401k: typed(100), afterTax401kYearly: typed(40000) },
    },
    "a household filing together": {
      person: { filing: typed("marriedJointly"), otherHouseholdIncome: typed(90000) },
    },
  };
  // One test for each state, so none comes near the time limit on a slow machine.
  const each = Object.entries(extras).flatMap(([name, extra]) =>
    ["CA", "TX", "NJ", "NY", "MA"].map((state) => ({ name, extra, state })),
  );
  test.each(each)("with $name, in $state", ({ extra, state }) => {
    let count = 0;
    for (const salary of [30000, 62350, 180000, 900000])
      for (const stock of [0, 200000, 2000000])
        for (const whenSharesVest of ["sellForTax", "sellAll", "keepAll"] as const)
          for (const change of stock ? [-0.8, 0, 1] : [0]) {
            const p = { ...extra, salary, stock, state, bonus: 12, steps: yearly(40, 30, 20, 10) };
            const choices = { ...extra.choices, whenSharesVest: typed(whenSharesVest) };
            yearsOf({ ...p, choices }, change).forEach((year, i) => {
              count++;
              const where = { salary, stock, state, whenSharesVest, change, year: i + 1 };
              expectBalanced(year.flow, JSON.stringify(where));
              expectExplained(year, JSON.stringify(where));
            });
          }
    // Four salaries and three choices, each with no stock, or three prices of two grants over four years. Without
    // stock there's one year, and one more after a sign-on.
    expect(count).toBe(4 * 3 * ((extra.signOn ? 2 : 1) + 3 * 2 * 4));
  });
  test("in a year with a move, and the years after it", () => {
    for (const [from, to] of [
      ["CA", "WA"],
      ["WA", "CA"],
      ["CA", "NJ"],
      ["CA", "NY"],
      ["NY", "MA"],
      ["MA", "TX"],
    ] as const) {
      const [who, job] = build({
        salary: 180000,
        bonus: 10,
        signOn: 30000,
        stock: 300000,
        extras: [plan, ...deductions],
        choices: { stockPurchasePercent: typed(10), hsaYearly: typed(2000) },
      });
      const places = [from, to].map((state, i) => ({
        state: typed(state),
        taxRatePercent: typed(6),
        home: null,
        livesInNewYorkCity: null,
        start: i ? typed("2026-07-01") : null,
      }));
      const result = flowYears(who, { ...job, start: typed("2026-01-01"), places });
      if (!result.ok) throw new Error(JSON.stringify(result.problems));
      expect(result.years).toHaveLength(4);
      result.years.forEach((y, i) => {
        expectBalanced(y.flow, `${from} to ${to}, year ${i + 1}`);
        expectMonths(y, `${from} to ${to}, year ${i + 1}`);
        expectExplained(y, `${from} to ${to}, year ${i + 1}`);
      });
      // Tax from California in the year of the move and, for stock earned there, after it.
      const state = result.years.map((y) => y.flow.parts.state);
      expect(state[0]).toBeGreaterThan(5000);
      if (to === "WA") expect(state[1]).toBeLessThan((state[0] ?? 0) / 2);
    }
  });
  test("in a real tax year with pay from another job", () => {
    const [who, job] = build({ salary: 180000, bonus: 10, stock: 200000 });
    const translated = fromPayTaxYear(
      { ...who, earnedElsewhere: typed({ taxYear: 2026, amount: 90000 }) },
      { ...job, start: typed("2026-09-01") },
      2026,
    );
    if (!translated.ok) throw new Error(JSON.stringify(translated.problems));
    const flow = toFlow(calculatePay(translated.input), translated.cash, 0);
    expectBalanced(flow, "from September");
    expect(flow.parts.salary).toBeCloseTo(60000, 1);
    expect(flow.parts.earlierJob).toBeCloseTo(90000, 1);
    expect(flow.parts.otherIncome).toBe(0);
  });
  test("with that calendar year first, whatever the earlier job's state", () => {
    const [who, job] = build({ salary: 180000, bonus: 10, stock: 200000, signOn: 20000 });
    const at = (state: string, start: string | null) => ({
      state: typed(state),
      taxRatePercent: typed(6),
      home: null,
      livesInNewYorkCity: null,
      start: start ? typed(start) : null,
    });
    const start = typed("2026-09-01");
    const earned = { ...who, earnedElsewhere: typed({ taxYear: 2026, amount: 90000 }) };
    for (const earlier of ["WA", "NY", "MA", "NJ"]) {
      const places = [at("CA", null), at(earlier, "2025-09-01"), at("NY", "2027-03-15")];
      for (const change of [-0.8, 0, 1]) {
        const result = flowYears(earned, { ...job, start, places }, change);
        if (!result.ok) throw new Error(JSON.stringify(result.problems));
        expect(result.years.map((y) => y.isCalendar)).toEqual([true, false, false, false, false]);
        expect(result.years[0]?.taxYear).toBe(2026);
        result.years.forEach((y, i) => {
          expectBalanced(y.flow, `${earlier} earlier, ${change}, ${i}`);
          expectMonths(y, `${earlier} earlier, ${change}, ${i}`);
          expectExplained(y, `${earlier} earlier, ${change}, ${i}`);
        });
      }
    }
    // Pay from a year the job doesn't start in belongs to none of these.
    const other = { ...who, earnedElsewhere: typed({ taxYear: 2025, amount: 90000 }) };
    const result = flowYears(other, { ...job, start });
    expect(result.ok && result.years.some((y) => y.isCalendar)).toBe(false);
  });
  test("with every kind of saving, whatever the earlier job's state and the one after", () => {
    const at = (state: string, start: string | null) => ({
      state: typed(state),
      taxRatePercent: state === "NJ" ? typed(6) : null,
      home: null,
      livesInNewYorkCity: typed(state === "NY"),
      start: start ? typed(start) : null,
    });
    const states = ["CA", "NY", "MA", "NJ", "TX"];
    const seen = new Set<string>();
    for (const salary of [62350, 180000, 900000])
      for (const from of states)
        for (const to of states) {
          const [who, job] = build({
            salary,
            bonus: 10,
            stock: 200000,
            extras: deductions,
            choices: { percent401k: typed(15), hsaYearly: typed(3000) },
            person: { earnedElsewhere: typed({ taxYear: 2027, amount: 90000 }) },
          });
          const places = [at(to, null), ...(from === to ? [] : [at(from, "2026-06-01")])];
          const result = flowYears(who, { ...job, start: typed("2027-06-01"), places });
          if (!result.ok) throw new Error(JSON.stringify(result.problems));
          result.years.forEach((y, i) => {
            expectExplained(y, `${salary}, ${from} then ${to}, ${i}`);
            for (const b of y.bills)
              if (y.isCalendar && b.lines.length) seen.add(`${b.id} ${b.state}`);
          });
        }
    expect([...seen].sort()).toEqual([
      "city null",
      "federal null",
      "payroll null",
      "state CA",
      "state MA",
      "state NY",
      "state custom",
    ]);
  });
  describe("with a match and a stock plan", () => {
    const at = (state: string, start: string | null = null) => ({
      state: typed(state),
      taxRatePercent: typed(6),
      home: null,
      livesInNewYorkCity: null,
      start: start ? typed(start) : null,
    });
    const years = (whenPlanBuys: "sellAll" | "keepAll", places: Job["places"], more = {}) => {
      const [who, job] = build({
        salary: 180000,
        extras: [homePlan, match(50, 6)],
        choices: {
          percent401k: typed(10),
          stockPurchasePercent: typed(10),
          whenPlanBuys: typed(whenPlanBuys),
        },
        person: { earnedElsewhere: typed({ taxYear: 2026, amount: 90000 }) },
        ...more,
      });
      const result = flowYears(who, { ...job, start: typed("2026-09-01"), places });
      if (!result.ok) throw new Error(JSON.stringify(result.problems));
      return result.years;
    };
    test("in every year around a move or an earlier job, sold and kept", () => {
      for (const whenPlanBuys of ["sellAll", "keepAll"] as const)
        for (const [from, to] of [
          ["CA", "TX"],
          ["TX", "CA"],
          ["CA", "NY"],
          ["MA", "NJ"],
        ] as const)
          for (const date of ["2025-09-01", "2026-11-10", "2027-03-15"]) {
            const list = years(whenPlanBuys, [at(from), at(to, date)], {
              stock: 200000,
              bonus: 10,
            });
            expect(list[0]?.isCalendar).toBe(true);
            list.forEach((y, i) => {
              const { parts } = y.flow;
              expectBalanced(y.flow, `${whenPlanBuys}, ${from} to ${to} on ${date}, ${i}`);
              expectExplained(y, `${whenPlanBuys}, ${from} to ${to} on ${date}, ${i}`);
              // One total: each kind of pay once, without the shares they paid for.
              const pay = ["salary", "bonus", "earlierJob", "match", "purchasePlan", "vesting"];
              expect(income(y.flow)).toBeCloseTo(sum(pay.map((id) => parts[id as PartId])), 2);
              expect(parts.matchSaved).toBeCloseTo(parts.match, 2);
              expect(parts.planShares > 0).toBe(whenPlanBuys === "keepAll");
            });
          }
    });
    test("all of 2026, by hand: four months of this job and none of the plan before it", () => {
      for (const whenPlanBuys of ["sellAll", "keepAll"] as const) {
        const [calendar] = years(whenPlanBuys, [at("TX")]);
        if (!calendar) throw new Error("a calendar year expected");
        // $60,000 here: 10% buys shares worth $6,000 / 0.85, and half of 6% is matched.
        const { salary, match, purchasePlan, planShares } = calendar.flow.parts;
        expect(salary).toBeCloseTo(60000, 0);
        expect(match).toBeCloseTo(1800, 0);
        expect(purchasePlan).toBeCloseTo(6000 / 0.85 - 6000, 0);
        expect(planShares).toBeCloseTo(whenPlanBuys === "keepAll" ? 6000 / 0.85 : 0, 0);
        expect(income(calendar.flow)).toBeCloseTo(150000 + 1800 + 6000 / 0.85 - 6000, 0);
      }
    });
    test("a state someone left taxes the discount on shares they sell, and says nothing of shares they keep", () => {
      const moved = [at("CA"), at("TX", "2026-12-01")];
      const [, sold] = years("sellAll", moved);
      const [, kept] = years("keepAll", moved);
      if (!sold || !kept) throw new Error("two years expected");
      expect(sold.earnedBefore).toEqual([{ state: "CA", pay: ["stockDiscount"] }]);
      expect(sold.flow.parts.state).toBeGreaterThan(kept.flow.parts.state + 50);
      expect(kept.earnedBefore).toEqual([]);
      expect(kept.assumptions).not.toContain("earnedBeforeMove");
    });
  });
  test("and every step of the motion between two years", () => {
    const [a, b] = flows({ salary: 180000, bonus: 10, stock: 300000, steps: yearly(70, 30) });
    if (!a || !b) throw new Error("two years expected");
    for (const t of [0, 0.3, 0.77, 1]) expectBalanced(between(a, b, t), `${t} of the way`);
  });
});

test("salary only, Texas, worked by hand", () => {
  // 120,000 - 16,600 = 103,400: 5,987 + 22% of the amount over 52,025 = 17,289.50. Payroll tax is 7.65%.
  const flow = first({ salary: 120000, state: "TX" });
  expect(flow.parts.federal).toBeCloseTo(17289.5, 1);
  expect(flow.parts.payroll).toBeCloseTo(9180, 0);
  expect(flow.parts.cash).toBeCloseTo(93530.5, 1);
  expect(amounts(flow, "month")).toMatchObject({
    salary: 10000,
    federal: 1440,
    payroll: 770,
    cash: 7790,
    total: 10000,
  });
});

test("the taxes subtotal is never more than a rounding step off, at any salary or share price", () => {
  const STEP = { month: 10, year: 100, oneMonth: 10 };
  for (const state of ["CA", "NY", "TX"])
    for (const salary of [62350, 98700, 127450, 183250, 264900, 412300]) {
      const paid = { salary, bonus: 10, stock: 200000, state };
      const held = new Map<string, number[]>();
      for (const change of [-0.5, -0.05, 0, 0.2, 0.85]) {
        yearsOf(paid, change).forEach((year, i) => {
          const check = (flow: Flow, period: Period, what: string) => {
            const where = `${what}, ${period}, ${JSON.stringify({ ...paid, change })}`;
            const shown = amounts(flow, period);
            const add = (ids: PartId[]) => sum(ids.map((id) => shown[id]));
            const exact = flow.parts.taxes / (period === "month" ? 12 : 1);
            expect(Math.abs(shown.taxes - exact), where).toBeLessThan(STEP[period] + 0.01);
            expect(add(TAXES), where).toBe(shown.taxes);
            expect(add(INS), where).toBe(shown.total);
            expect(add(OUTS), where).toBe(shown.total);
            const now = [shown.salary, shown.bonus];
            const before = held.get(`${what} ${period}`) ?? now;
            held.set(`${what} ${period}`, before);
            expect(now, where).toEqual(before);
          };
          check(year.flow, "month", `year ${i}`);
          check(year.flow, "year", `year ${i}`);
          toMonths(year).forEach((m, n) => {
            check(m.flow, "oneMonth", `year ${i} month ${n}`);
          });
        });
      }
    }
});

test("moving the share price never changes the pay or savings it doesn't affect", () => {
  const refresher: Piece = {
    kind: "stockGrant",
    id: "refresher",
    total: typed({ unit: "shares" as const, amount: 600 }),
    grantPrice: typed(55),
    start: null,
    vesting: typed(yearly(50, 50)),
    everyMonths: null,
    cliffMonths: null,
  };
  const benefits = [match(50, 6), homePlan];
  for (const salary of [61300, 98700, 127450, 183250, 264900])
    for (const extras of [[], benefits, [...benefits, refresher]]) {
      const p = {
        salary,
        bonus: 7,
        stock: 210000,
        extras,
        choices: { percent401k: typed(10), hsaYearly: typed(3130) },
      };
      const still = yearsOf(p);
      for (const change of [-0.9, -0.35, -0.05, 0, 0.01, 0.04, 0.2, 0.85, 3])
        yearsOf(p, change).forEach((year, i) => {
          const before = still[i] as Year;
          const where = `${salary}, year ${i + 1}, price ${change * 100}%`;
          expectBalanced(year.flow, where);
          for (const period of ["month", "year"] as const) {
            const [was, now] = [amounts(before.flow, period), amounts(year.flow, period)];
            for (const id of ["salary", "bonus", "match", "k401", "hsa"] as const)
              expect(now[id], `${id} a ${period}, ${where}`).toBe(was[id]);
          }
          const months = toMonths(before);
          toMonths(year).forEach(({ flow }, m) => {
            const was = amounts((months[m] as (typeof months)[number]).flow, "oneMonth");
            const now = amounts(flow, "oneMonth");
            for (const id of ["salary", "bonus"] as const)
              expect(now[id], `${id} in month ${m + 1}, ${where}`).toBe(was[id]);
          });
        });
    }
});

describe("an employer match", () => {
  const p = { salary: 150000, state: "TX", choices: { percent401k: typed(10) } };
  test("within the yearly limit is its own branch, worked by hand, and leaves take-home cash and taxes alone", () => {
    const [without, flow] = [first(p), first({ ...p, extras: [match(50, 6)] })];
    // Half of 6% of 150,000.
    expect(flow.parts.match).toBeCloseTo(4500, 2);
    expect(flow.links.filter((l) => l.from === "match")).toEqual([
      { from: "match", to: "matchSaved", value: flow.parts.match },
    ]);
    expect([...trace(flow, "match")].sort()).toEqual(["match", "matchSaved"]);
    const { match: _, matchSaved: __, ...others } = flow.parts;
    for (const [id, value] of Object.entries(others))
      expect(value, id).toBeCloseTo(without.parts[id as PartId], 2);
    for (const period of ["month", "year"] as const)
      expect(amounts(flow, period).cash).toBe(amounts(without, period).cash);
  });
  test("shows as the same amount coming in and going out", () => {
    for (let salary = 61000; salary < 260000; salary += 7300) {
      const flow = first({ ...p, salary, bonus: 10, stock: 200000, extras: [match(50, 6)] });
      for (const period of ["month", "year"] as const) {
        const shown = amounts(flow, period);
        expect(shown.matchSaved, `${salary} a ${period}`).toBe(shown.match);
        for (const side of [INS, OUTS]) expect(sum(side.map((id) => shown[id]))).toBe(shown.total);
      }
    }
  });
  test("that uses up the yearly limit cuts after-tax savings, and the cut stays as cash", () => {
    const large = {
      salary: 400000,
      state: "WA",
      choices: { percent401k: typed(10), afterTax401kYearly: typed(49500) },
    };
    const [without, year] = [large, { ...large, extras: [match(100, 6)] }].map((x) => {
      const result = flowYears(...build(x));
      if (!result.ok) throw new Error("no flow");
      return result.years[0] as Year;
    }) as [Year, Year];
    // 6% of the $375,000 that counts is 22,500. With 25,500 of their own, 27,000 of the 75,000 is left.
    expect(without.flow.parts.afterTax401k).toBeCloseTo(49500, 2);
    expect(without.cutByMatch).toBe(0);
    expect(year.flow.parts.afterTax401k).toBeCloseTo(27000, 2);
    expect(year.cutByMatch).toBeCloseTo(22500, 2);
    expect(year.flow.parts.cash - without.flow.parts.cash).toBeCloseTo(22500, 2);
    expect(year.flow.parts.taxes).toBeCloseTo(without.flow.parts.taxes, 2);
  });
  test("adds nothing when they put nothing in", () => {
    const flow = first({ salary: 150000, extras: [match(50, 6)] });
    expect(flow.parts.match).toBe(0);
    expect(isShown(flow.parts.matchSaved)).toBe(false);
  });
});

describe("a stock purchase plan", () => {
  const p = { salary: 120000, state: "TX", choices: { stockPurchasePercent: typed(10) } };
  const kept = { ...p, choices: { ...p.choices, whenPlanBuys: typed("keepAll" as const) } };
  // 12,000 buys shares worth 12,000 / 0.85 = 14,117.65, so the discount is 2,117.65.
  const discount = 12000 / 0.85 - 12000;
  test("none leaves both branches out", () => {
    const { parts } = first(p);
    expect([parts.purchasePlan, parts.planShares, parts.waiting]).toEqual([0, 0, 0]);
  });
  test("sold right away: the discount comes in, less 22% federal tax and no payroll tax", () => {
    const [without, { parts }] = [
      first({ salary: 120000, state: "TX" }),
      first({ ...p, extras: [homePlan] }),
    ];
    expect(parts.purchasePlan).toBeCloseTo(discount, 0);
    expect(parts.planShares).toBe(0);
    expect(parts.payroll).toBeCloseTo(without.parts.payroll, 2);
    expect(parts.federal - without.parts.federal).toBeCloseTo(discount * 0.22, 0);
    expect(parts.cash - without.parts.cash).toBeCloseTo(discount * 0.78, 0);
  });
  test("kept: the shares are an end of their own, paid from cash and the discount", () => {
    const without = first({ salary: 120000, state: "TX" });
    const flow = first({ ...kept, extras: [homePlan] });
    expect(flow.parts.planShares).toBeCloseTo(12000 / 0.85, 0);
    expect(without.parts.cash - flow.parts.cash).toBeCloseTo(12000, 0);
    expect(flow.parts.taxes).toBeCloseTo(without.parts.taxes, 2);
    const into = flow.links.filter((l) => l.to === "planShares" && isShown(l.value));
    expect(into.map((l) => l.from).sort()).toEqual(["cashPay", "purchasePlan"]);
  });
  test("a falling share price buys more shares with the same money", () => {
    for (const plan of [p, kept]) {
      const [same, low] = [0, -0.6].map((change) =>
        first({ ...plan, stock: 200000, extras: [homePlan] }, change),
      );
      if (!same || !low) throw new Error("two flows expected");
      expectBalanced(low, "price down 60%");
      expect(low.parts.purchasePlan).toBeCloseTo(same.parts.purchasePlan, 2);
      expect(low.parts.planShares).toBeCloseTo(same.parts.planShares, 2);
      expect(low.parts.vesting).toBeCloseTo(same.parts.vesting * 0.4, 2);
      expect(low.parts.taxes).toBeLessThan(same.parts.taxes);
    }
  });
  test("past $25,000 of shares, the rest comes back as cash", () => {
    const result = flowYears(
      ...build({ salary: 400000, state: "TX", choices: kept.choices, extras: [homePlan] }),
    );
    const year = result.ok ? result.years[0] : undefined;
    if (!year) throw new Error("a year expected");
    expectBalanced(year.flow, "past the limit");
    // 25,000 of shares cost 21,250 of the 40,000.
    expect(year.flow.parts.planShares).toBeCloseTo(25000, 0);
    expect(year.flow.parts.purchasePlan).toBeCloseTo(3750, 0);
    expect(year.planRefund).toBeCloseTo(18750, 0);
  });
  test("money waiting for the next purchase is counted once, in the year it's set aside", () => {
    const november: Piece = { ...homePlan, purchaseMonths: typed([5, 11]) } as Piece;
    const [one, two] = flows({ ...p, stock: 1000, extras: [november] });
    // December's 2 of 26 paychecks.
    expect(one?.parts.waiting).toBeCloseTo((12000 * 2) / 26, 0);
    expect(one?.parts.purchasePlan).toBeCloseTo((discount * 24) / 26, 0);
    expect(two?.parts.waiting).toBeCloseTo(0, 0);
    expect(two?.parts.purchasePlan).toBeCloseTo(discount, 0);
  });
});

test("the share price changes stock, not the number of shares or the salary", () => {
  const p = { salary: 180000, stock: 200000 };
  const [low, same, high] = [-0.5, 0, 1].map((change) => first(p, change).parts);
  expect([low?.vesting, same?.vesting, high?.vesting].map((v) => Math.round(v ?? 0))).toEqual([
    25000, 50000, 100000,
  ]);
  expect(low?.salary).toBe(same?.salary);
  expect(low?.taxes).toBeLessThan(same?.taxes ?? 0);
  // Also when no one has entered a price.
  const [person, job] = build(p);
  const result = flowYears(person, { ...job, sharePrice: null }, -0.5);
  expect(result.ok && Math.round(result.years[0]?.flow.parts.vesting ?? 0)).toBe(25000);
});

test("spending more than what's left comes from savings", () => {
  const { parts } = first({ salary: 60000, person: { monthlySpending: typed(6000) } });
  expect(parts.spending).toBe(72000);
  expect(parts.cash).toBe(0);
  expect(parts.fromSavings).toBeGreaterThan(20000);
});

test("tracing follows a part both ways", () => {
  const flow = first({ salary: 180000, bonus: 10, stock: 200000 });
  expect([...trace(flow, "stock")].sort()).toEqual(["stock", "vesting"]);
  expect([...trace(flow, "cash")].sort()).toEqual(["bonus", "cash", "cashPay", "salary"]);
  expect([...trace(flow, "federal")].sort()).toEqual(
    ["bonus", "cashPay", "federal", "salary", "taxes", "vesting"].sort(),
  );
});

describe("the year a stock grant ends after", () => {
  const ends = (p: Partial<Package>, changes: Partial<Job> = {}, person: Partial<Person> = {}) => {
    const [who, job] = build({ salary: 180000, ...p });
    const years = flowYears({ ...who, ...person }, { ...job, ...changes });
    return years.ok ? grantEndsAfter(years.years) : years.problems;
  };
  test("is its last one with stock, when more years follow", () => {
    expect(ends({ stock: 90000, steps: yearly(34, 33, 33) })).toBe(3);
    expect(ends({ stock: 90000, steps: yearly(100) })).toBe(1);
  });
  test("isn't said when stock arrives in every year shown, or there's none", () => {
    expect(ends({ stock: 90000 })).toBe(null);
    expect(ends({ stock: 90000, steps: yearly(20, 20, 20, 20, 20) })).toBe(null);
    expect(ends({ signOn: 5000 })).toBe(null);
  });
  test("counts years of the job, not the calendar year before them", () => {
    const earned = { earnedElsewhere: typed({ taxYear: 2026, amount: 60000 }) };
    const start = { start: typed("2026-09-01") };
    expect(ends({ stock: 90000, steps: yearly(34, 33, 33) }, start, earned)).toBe(3);
  });
});

describe("how many years there are", () => {
  const count = (changes: Partial<Job>, p: Partial<Package> = {}) =>
    yearCount({ ...build({ salary: 180000, ...p })[1], ...changes });
  test("one when nothing changes", () => expect(count({})).toBe(1));
  test("until the last stock vests", () => {
    expect(count({}, { stock: 1000 })).toBe(4);
    expect(count({}, { stock: 1000, steps: yearly(15, 15, 20, 25, 25) })).toBe(5);
  });
  test("one past a grant that ends sooner than most", () => {
    expect(count({}, { stock: 1000, steps: yearly(50, 25, 25) })).toBe(4);
    expect(count({}, { stock: 1000, steps: yearly(100) })).toBe(2);
  });
  test("one past a sign-on", () => expect(count({}, { signOn: 5000 })).toBe(2));
  test("until a raise counts for the whole year", () => {
    const raise = (date: string): Partial<Job> => ({
      start: typed("2026-01-01"),
      pay: [
        { kind: "salary", id: "a", yearly: typed(100000), start: null },
        { kind: "salary", id: "b", yearly: typed(110000), start: typed(date) },
      ],
    });
    expect(count(raise("2027-01-01"))).toBe(2);
    expect(count(raise("2027-07-01"))).toBe(3);
  });
  test("so every share of a grant vests in a year that's shown, whenever it started", () => {
    const start = typed("2026-03-31");
    for (const from of ["2023-06-15", "2024-12-31", "2026-03-30", "2026-04-30", "2027-09-01"])
      for (const steps of [yearly(25, 25, 25, 25), [{ monthsAfterStart: 0, percent: 100 }]]) {
        const [person, job] = build({ salary: 180000, stock: 200000, steps });
        const pay = job.pay.map((p) =>
          p.kind === "stockGrant" ? { ...p, start: typed(from) } : p,
        );
        const result = flowYears(person, { ...job, start, pay });
        if (!result.ok) throw new Error(JSON.stringify(result.problems));
        const vested = result.years.map((y) => y.flow.parts.vesting);
        expect(sum(vested), `granted ${from}`).toBeCloseTo(200000, 0);
        expect(vested.at(-1), `the last year, granted ${from}`).toBeGreaterThan(0);
      }
  });
});

test("the scale has room for every price below the highest one", () => {
  const packages: Package[] = [
    { salary: 180000, bonus: 10, stock: 200000 },
    { salary: 40000, stock: 2000000, person: { monthlySpending: typed(20000) } },
    {
      salary: 60000,
      stock: 400000,
      person: { monthlySpending: typed(12000) },
      choices: { whenSharesVest: typed("sellAll") },
    },
  ];
  const { min, max } = PRICE_RANGE;
  for (const p of packages) {
    const at = (change: number) => {
      const result = flowYears(...build(p), change / 100);
      if (!result.ok) throw new Error(JSON.stringify(result.problems));
      return result.years;
    };
    for (const highest of [0, max]) {
      const most = scaleFor([at(0), at(highest), at(min)].flat().map((y) => y.flow));
      for (let change = min; change <= highest; change += 5) {
        const needed = scaleFor(at(change).map((y) => y.flow));
        expect(needed.tallest).toBeLessThanOrEqual(most.tallest + 1);
        expect(needed.longest).toBeLessThanOrEqual(most.longest + 1);
      }
    }
  }
});

test("parts never overlap, however small", () => {
  for (const p of [
    { salary: 180000, bonus: 1, signOn: 500, stock: 2000000 },
    { salary: 900000, bonus: 50, stock: 400, choices: { hsaYearly: typed(100) } },
  ]) {
    const flow = first(p);
    const { boxes, height } = layout(flow, 900, sum(INS.map((id) => flow.parts[id])));
    expect(boxes).toHaveLength(PART_IDS.filter((id) => isShown(flow.parts[id])).length);
    for (const a of boxes) {
      expect(a.y + a.height).toBeLessThanOrEqual(height);
      for (const b of boxes)
        if (a !== b && a.x === b.x && a.slotY <= b.slotY)
          expect(a.slotY + a.slot, `${a.id} and ${b.id}`).toBeLessThanOrEqual(b.slotY);
    }
  }
});

test("the made-up job has four years and every main part", () => {
  const result = flowYears(madeUpPerson, madeUpJob);
  if (!result.ok) throw new Error("the made-up job has a problem");
  expect(result.years).toHaveLength(4);
  const parts = result.years[0]?.flow.parts;
  expect(Math.round(parts?.salary ?? 0)).toBe(180000);
  expect(Math.round(parts?.bonus ?? 0)).toBe(18000);
  expect(result.years.map((y) => Math.round(y.flow.parts.vesting))).toEqual([
    80000, 60000, 40000, 20000,
  ]);
});

test("keeping every share shows the same stock coming in and going out", () => {
  const refresher: Piece = {
    kind: "stockGrant",
    id: "refresher",
    everyMonths: null,
    cliffMonths: null,
    total: typed({ unit: "dollars", amount: 83250 }),
    grantPrice: typed(50),
    start: null,
    vesting: typed(yearly(25, 25, 25, 25)),
  };
  for (const salary of [406746, 129750, 212300])
    for (const change of [0.01, -0.4, 0, 0.75])
      for (const grants of [[], [refresher]]) {
        const paid: Package = {
          salary,
          state: "TX",
          bonus: 6,
          stock: 1216167,
          extras: [match(50, 6), ...grants],
          choices: {
            percent401k: typed(13),
            hsaYearly: typed(3130),
            whenSharesVest: typed("keepAll"),
          },
        };
        const [year] = yearsOf(paid, change);
        if (!year) throw new Error("expected a first year");
        const check = (flow: Flow, period: Period) => {
          const now = amounts(flow, period);
          expect(now.vesting).toBeGreaterThan(0);
          expect(now.stock).toBe(now.vesting);
          for (const side of [INS, OUTS]) expect(sum(side.map((id) => now[id]))).toBe(now.total);
          const cells = cellsOut(flow, now, period);
          expect(cells.find((cell) => cell.id === "stock")?.lines).toEqual([
            { name: "Stock that vested", value: now.vesting },
          ]);
          const lines = cells.flatMap((cell) => cell.lines);
          expect(lines.some((line) => /sold/i.test(line.name))).toBe(false);
        };
        check(year.flow, "year");
        check(year.flow, "month");
        const december = toMonths(year)[11];
        if (!december) throw new Error("expected month 12");
        check(december.flow, "oneMonth");
      }
});
