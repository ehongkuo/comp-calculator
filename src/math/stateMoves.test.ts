import { describe, expect, test } from "vitest";
import type { Job, Person, Piece, Salary, StockGrant, Value } from "../model/pay";
import { emptyRecord } from "../model/start";
import { calculatePay, cashFlow } from "./compensation";
import { fromPay, fromPayTaxYear } from "./fromPay";

// Moves between California, New York and Massachusetts, by hand. Sources are in README.md. Every number is made up.
//
// Each has a $180,000 salary, a move after 6 months, and $50,000 of stock that vests at month 12. So $90,000 of salary
// lands on each side, and half of the stock was earned before the move.

const typed = <T>(value: T): Value<T> => ({ value, source: "typed" });
const place = (state: string, start: string | null = null, city: boolean | null = false) => ({
  state: typed(state),
  taxRatePercent: null,
  livesInNewYorkCity: city == null ? null : typed(city),
  start: start ? typed(start) : null,
});
const salary: Salary = { kind: "salary", id: "salary", yearly: typed(180000), start: null };
const stock: StockGrant = {
  kind: "stockGrant",
  id: "stock",
  total: typed({ unit: "dollars", amount: 50000 }),
  grantPrice: typed(50),
  start: null,
  vesting: typed([{ monthsAfterStart: 12, percent: 100 }]),
};
const job = (places: Job["places"], pay: Piece[] = [salary, stock]): Job => ({
  id: "job",
  type: typed("offer"),
  start: typed("2026-01-01"),
  places,
  sharePrice: typed(50),
  pay,
});
const { person } = emptyRecord();
function year(what: Job, who: Person = person, jobYear = 1) {
  const t = fromPay(who, what, jobYear);
  if (!t.ok) throw new Error(JSON.stringify(t.problems));
  const result = calculatePay(t.input);
  // The same cash two ways.
  expect(cashFlow(result).afterTaxCash).toBeCloseTo(result.afterTaxCash, 1);
  return { ...t, ...result, states: result.taxes.audit.states };
}
const july = "2026-07-01";
const near = (value: number | undefined, hand: number) =>
  expect(Math.abs((value ?? Number.NaN) - hand), `${value} should be ${hand}`).toBeLessThan(1);

/** A full year of New York State tax on 230,000: 222,000 is 11,926 + 6.85% of 6,600, then 568 + 2,261 x 29.2%. */
const newYork = 13606.31;
/** The same for California, with 2026's tables raised 2.5%: see jobYears.test.ts. */
const california = 16891.13;

describe("two states tax the stock", () => {
  test("California to New York City", () => {
    const { states, taxes, earnedBefore, assumptions } = year(
      job([place("CA"), place("NY", july, true)]),
    );
    // California has 90,000 + 25,000 of the 230,000.
    near(states[0]?.tax, california / 2);
    // New York has 90,000 + 50,000, so 8,282.10. Both tax 25,000: California's tax on it is 1,835.99 and New York's is
    // 1,478.95, so the credit is the smaller one.
    near(states[1]?.credit, 1478.95);
    near(states[1]?.tax, (newYork * 140) / 230 - 1478.95);
    // The city taxes what arrived there, and gives no credit: see newYork.test.ts.
    near(taxes.city, 5146.53 - 334.74);
    near(taxes.state, california / 2 + 6803.15 + 4811.79);
    expect(earnedBefore).toEqual([{ state: "CA", pay: ["stock"] }]);
    expect(assumptions).toContain("taxedByTwoStates");
  });
  test("New York to Massachusetts", () => {
    const { states, taxes } = year(job([place("NY"), place("MA", july)]));
    near(states[0]?.tax, newYork / 2);
    // Massachusetts: 140,000 less 2,000 and half of 4,400 is 135,800, so 6,790. Its tax on 25,000 of it is 1,212.50,
    // less than New York's 1,478.95.
    near(states[1]?.credit, 1212.5);
    near(states[1]?.tax, 6790 - 1212.5);
    // 0.452% of 90,000, half a year at 60 cents a week, then 0.46% of 140,000.
    expect(taxes.sdi).toBeCloseTo(406.8 + 15.6 + 644, 2);
  });
  test("Massachusetts to California", () => {
    const { states } = year(job([place("MA"), place("CA", july)]));
    // 115,000 less 2,000 and 2,200, at 5%.
    near(states[0]?.tax, 5540);
    // Massachusetts' tax on 25,000 of 115,000 is 1,204.35. California's is 1,835.99.
    near(states[1]?.credit, 1204.35);
    near(states[1]?.tax, (california * 140) / 230 - 1204.35);
  });
  test("a married couple with a high income, New York to Massachusetts", () => {
    const pay: Piece[] = [
      { ...salary, yearly: typed(1000000) },
      { ...stock, total: typed({ unit: "dollars", amount: 1000000 }) },
    ];
    const together: Person = { ...person, filing: typed("marriedJointly") };
    const { states } = year(job([place("NY"), place("MA", july)], pay), together);
    // 1,983,950 is in the 6.85% bracket and all taken back, so 6.85% of it, and half is New York's.
    const half = 0.0685 * 1983950 * 0.5;
    near(states[0]?.tax, half);
    // Massachusetts: 1,500,000 less 2,000 and 4,400 is 1,493,600, so 74,680 and 4% of 349,900.
    // A third of it is taxed twice. New York's tax on that is half of its bill.
    near(states[1]?.credit, 88676 / 3);
    near(states[1]?.tax, 88676 - 88676 / 3);
    expect(half / 2).toBeGreaterThan(88676 / 3);
  });
});

describe("one state taxes the stock", () => {
  test("to a state with no tax, the one they left keeps its half", () => {
    near(year(job([place("NY", null, true), place("TX", july)])).states[0]?.tax, newYork / 2);
    near(year(job([place("MA"), place("TX", july)])).states[0]?.tax, 5540);
  });
  test("the year after, only the stock's old part is left", () => {
    // It vests at month 18, 6 months of it earned in New York: a third of the stock.
    const late = {
      ...stock,
      vesting: typed([{ monthsAfterStart: 18, percent: 100 }]),
    };
    const { states, taxes } = year(
      job([place("NY", null, true), place("TX", july)], [salary, late]),
      person,
      2,
    );
    near(states[0]?.tax, (newYork * (50000 / 3)) / 230000);
    expect(taxes.city).toBe(0);
    expect(taxes.sdi).toBe(0);
  });
  test("into New York City from Texas, the state taxes all of what arrives and gives no credit", () => {
    const { states, taxes } = year(job([place("TX"), place("NY", july, true)]));
    near(states[1]?.tax, (newYork * 140) / 230);
    expect(states[1]?.credit).toBe(0);
    near(taxes.city, 4811.79);
  });
});

describe("New York City", () => {
  test("moving out of the city isn't a move between states", () => {
    const { states, taxes, assumptions } = year(
      job([place("NY", null, true), place("NY", july, false)]),
    );
    expect(states).toHaveLength(1);
    near(states[0]?.tax, newYork);
    // 90,000 arrived in the city. Less 4,000, it's 86,000: 1,813.17 + 3.876% of 36,000. The credit is
    // 31.50 + 20.52 + 0.228% of 74,000.
    near(taxes.city, 1813.17 + 1395.36 - 220.74);
    expect(assumptions).not.toContain("splitBetweenStates");
  });
  test("is assumed until they say", () => {
    const unknown = year(job([place("NY", null, null)]));
    expect(unknown.assumptions).toContain("livesInNewYorkCity");
    expect(unknown.taxes.city).toBeGreaterThan(0);
    for (const city of [true, false]) {
      const known = year(job([place("NY", null, city)]));
      expect(known.assumptions).not.toContain("livesInNewYorkCity");
      expect(known.taxes.city > 0).toBe(city);
    }
  });
});

test("in a real tax year, an earlier job in New York has its own family leave limit", () => {
  const who: Person = { ...person, earnedElsewhere: typed({ taxYear: 2027, amount: 120000 }) };
  const what = { ...job([place("NY")], [salary]), start: typed("2027-07-01") };
  const t = fromPayTaxYear(who, what, 2027);
  if (!t.ok) throw new Error("needs an answer");
  const { taxes } = calculatePay(t.input);
  // 0.452% of 120,000 passes the limit. Of 90,000 it's 406.80. Each job lasts half a year.
  expect(taxes.sdi).toBeCloseTo(451.81 + 406.8 + 31.2, 2);
});

test("2026's New York withholding is labeled, since it uses 2027's rates", () => {
  const label = (state: string, taxYear: number) => {
    const t = fromPayTaxYear(person, job([place(state)]), taxYear);
    return t.ok && t.assumptions.includes("newYorkWithholdingFrom2027");
  };
  expect(label("NY", 2026)).toBe(true);
  expect(label("NY", 2027)).toBe(false);
  expect(label("CA", 2026)).toBe(false);
});

test("every split adds up, whatever the states", () => {
  const all = ["CA", "NY", "MA", "TX"];
  for (const from of all)
    for (const to of all)
      for (const city of [true, false]) {
        const { taxes, ...pay } = year(job([place(from, null, city), place(to, july, city)]));
        const { sources } = cashFlow({ taxes, ...pay }).taxAttribution;
        expect(sources.reduce((n, s) => n + s.total, 0)).toBeCloseTo(taxes.total, 4);
        expect(taxes.state).toBeGreaterThanOrEqual(0);
      }
});
