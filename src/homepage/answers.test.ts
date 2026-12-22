import { describe, expect, test } from "vitest";
import { fromPay } from "../math/fromPay";
import type { PayRecord } from "../model/pay";
import { emptyRecord } from "../model/start";
import { isPayRecord } from "../storage/check";
import {
  type Answers,
  bonusIn,
  chooseState,
  type Form,
  has,
  needsRate,
  PIECES,
  paidSteps,
  read,
  remove,
  stockIn,
  vestingSteps,
  write,
} from "./answers";
import { errorIn, parseNumber, questionsIn } from "./questions";

// Every number here is made up.
const change = (record: PayRecord, form: Form, changes: Partial<Answers>) =>
  write(record, form, { ...read(record), ...changes });
const build = (...steps: [Form, Partial<Answers>][]) =>
  steps.reduce((record, [form, changes]) => change(record, form, changes), emptyRecord());

const full = () =>
  build(
    ["salary", { salary: 150000 }],
    ["state", { state: "CA" }],
    ["bonus", { bonus: 12 }],
    ["stock", { stock: 240000, vesting: "later" }],
    ["prices", { price: 60, grantPrice: 40 }],
    ["sales", { sales: "sellAll" }],
    ["signOn", { signOn: 20000, paid: "split" }],
    ["k401", { k401: 8, k401Type: "roth", afterTax: 5000 }],
    ["hsa", { hsa: 3000, hsaCovers: "family" }],
    ["spending", { spending: 4000 }],
    ["filing", { filing: "marriedJointly" }],
    ["age", { age: 41 }],
  );

test("every answer reads back as it was given, in a record the app can save and work out", () => {
  const record = full();
  expect(read(record)).toEqual({
    salary: 150000,
    state: "CA",
    rate: null,
    bonus: 12,
    bonusUnit: "percent",
    stock: 240000,
    stockUnit: "dollars",
    vesting: "later",
    price: 60,
    grantPrice: 40,
    sales: "sellAll",
    signOn: 20000,
    paid: "split",
    k401: 8,
    k401Type: "roth",
    afterTax: 5000,
    hsa: 3000,
    hsaCovers: "family",
    spending: 4000,
    filing: "marriedJointly",
    age: 41,
  } satisfies Answers);
  expect(isPayRecord(record)).toBe(true);
  const [job] = record.jobs;
  expect(job && fromPay(record.person, job).ok).toBe(true);
});

test("changing one group never touches another's answers", () => {
  const before = read(full());
  const changes: [Form, Partial<Answers>][] = [
    ["salary", { salary: 90000 }],
    ["state", { state: "TX" }],
    ["bonus", { bonus: 7000, bonusUnit: "dollars" }],
    ["stock", { stock: 100000 }],
    ["signOn", { signOn: 5000 }],
    ["k401", { k401: 3 }],
    ["filing", { filing: null }],
  ];
  for (const [form, changed] of changes)
    expect(read(change(full(), form, changed)), form).toEqual({ ...before, ...changed });
});

test("an answer they skip is our guess, and one they give is theirs", () => {
  const skipped = build(["stock", { stock: 80000 }], ["k401", { k401: 5 }]);
  const grant = skipped.jobs[0]?.pay[0];
  expect(grant).toMatchObject({ vesting: { source: "assumed" } });
  expect(skipped.person.choices.percent401k).toEqual({ value: 5, source: "typed" });
  expect(skipped.person.choices.type401k.source).toBe("assumed");
  const chosen = change(skipped, "stock", { vesting: "even" });
  expect(chosen.jobs[0]?.pay[0]).toMatchObject({ vesting: { source: "typed" } });
  // "Not sure" goes back to the guess.
  expect(change(chosen, "stock", { vesting: null }).jobs[0]?.pay[0]).toEqual(grant);
});

test("saying there's no 401(k) counts as an answer", () => {
  const none = build(["k401", { k401: 0 }]);
  expect(none.person.choices.percent401k).toEqual({ value: 0, source: "typed" });
  expect(has("k401", read(none))).toBe(true);
});

test("a schedule we have no name for is kept", () => {
  const record = full();
  const own = { value: [{ monthsAfterStart: 6, percent: 100 }], source: "document" as const };
  const pay = record.jobs[0]?.pay.map((p) =>
    p.kind === "stockGrant" ? { ...p, vesting: own } : p,
  );
  const document = { ...record, jobs: record.jobs.map((j) => ({ ...j, pay: pay ?? [] })) };
  const changed = change(document, "stock", { stock: 90000 });
  expect(changed.jobs[0]?.pay.find((p) => p.kind === "stockGrant")).toMatchObject({
    total: { value: { amount: 90000 } },
    vesting: own,
  });
});

test("removing a piece leaves everything else", () => {
  for (const form of PIECES) {
    const after = read(remove(full(), form));
    expect(has(form, after), form).toBe(false);
    for (const other of PIECES) if (other !== form) expect(has(other, after), other).toBe(true);
  }
});

test("schedules add up to 100%, with the yearly split they promise", () => {
  for (const pattern of ["even", "later", "front"] as const)
    expect(vestingSteps(pattern).reduce((n, s) => n + s.percent, 0)).toBeCloseTo(100, 8);
  for (const paid of ["first", "split"] as const)
    expect(paidSteps(paid).reduce((n, s) => n + s.percent, 0)).toBe(100);
  const yearly = [1, 2, 3, 4].map((year) =>
    vestingSteps("later")
      .filter((s) => Math.ceil(s.monthsAfterStart / 12) === year)
      .reduce((n, s) => n + s.percent, 0),
  );
  expect(yearly).toEqual([5, 15, 40, 40]);
});

describe("units", () => {
  const a = read(full());
  test("a bonus keeps its worth", () => {
    expect(bonusIn("dollars", a)).toEqual({ bonusUnit: "dollars", bonus: 18000 });
    expect(bonusIn("percent", { ...a, bonusUnit: "dollars", bonus: 18000 })).toEqual({
      bonusUnit: "percent",
      bonus: 12,
    });
  });
  test("a grant keeps its worth when there's a price, and goes blank when there isn't", () => {
    expect(stockIn("shares", a)).toEqual({ stockUnit: "shares", stock: 6000 });
    expect(stockIn("shares", { ...a, price: null, grantPrice: null }).stock).toBeNull();
  });
  test("shares without a price change nothing yet", () => {
    const record = full();
    expect(change(record, "stock", { stockUnit: "shares", stock: 900, price: null })).toBe(record);
  });
});

describe("states", () => {
  test("only the ones without rules need a rate", () => {
    expect(["CA", "TX", "WA"].map(needsRate)).toEqual([false, false, false]);
    expect(["NY", "OR", "NJ"].map(needsRate)).toEqual([true, true, true]);
    expect(needsRate(null)).toBe(false);
  });
  test("a rate stays with its state", () => {
    const start = { ...read(full()), state: "NY", rate: 6 };
    const [jersey, rates] = chooseState(start, "NJ", {});
    expect(jersey).toMatchObject({ state: "NJ", rate: null });
    expect(chooseState(jersey, "NY", rates)[0]).toMatchObject({ state: "NY", rate: 6 });
  });
});

describe("questions", () => {
  test("never more than three at once", () => {
    const forms = [
      "basics",
      "salary",
      "state",
      "stock",
      "k401",
      "prices",
      "signOn",
      "hsa",
    ] as const;
    for (const form of forms)
      expect(
        questionsIn(form, { ...read(full()), state: "NY", stockUnit: "shares" }).length,
      ).toBeLessThanOrEqual(3);
  });
  test("numbers can be written the way people write them", () => {
    expect(["150,000", "$150k", "1.5m", " 12 % ", ".5"].map(parseNumber)).toEqual([
      150000, 150000, 1500000, 12, 0.5,
    ]);
    for (const text of ["abc", "-5", "1e5", "", "5 5x"]) expect(parseNumber(text)).toBeNaN();
  });
  test("errors say how to fix it", () => {
    const [salary] = questionsIn("salary", read(full()));
    if (salary?.kind !== "number") throw new Error("Salary is a number");
    expect(errorIn(salary, "0")).toContain("above $0");
    expect(errorIn(salary, "")).toContain("above $0");
    expect(errorIn(salary, "lots")).toBe("Enter a number, like 150,000 or 150k.");
    expect(errorIn(salary, "99m")).toBe("Enter 10,000,000 or less.");
    expect(errorIn(salary, "120k")).toBeNull();
  });
});
