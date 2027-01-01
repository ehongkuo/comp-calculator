import { describe, expect, test } from "vitest";
import type {
  Bonus,
  Home,
  Job,
  Person,
  Piece,
  Place,
  Salary,
  StockGrant,
  Value,
} from "../model/pay";
import { emptyRecord } from "../model/start";
import { STATES } from "../model/states";
import { calculatePay, cashFlow } from "./compensation";
import { fromPay } from "./fromPay";
import { attributeTaxes } from "./taxSources";
import { creditFrom, isTaxedOnlyAtHome } from "./twoStates";

// Living in one state and working in another, by hand. Sources are in README.md. Tax year 2027, and every number is
// made up: a $180,000 salary, and sometimes $50,000 of stock.

const typed = <T>(value: T): Value<T> => ({ value, source: "typed" });
/** A state's own typed rate. We have the rules for California, New York, Massachusetts and states with no tax. */
const RATES: Record<string, number> = { AZ: 2.5, CT: 5, DC: 8, GA: 5, NJ: 5, PA: 3, SC: 5, VA: 5 };
const rateOf = (state: string) => (RATES[state] ? typed(RATES[state]) : null);
const living = (state: string, more: Partial<Home> = {}): Home => ({
  state: typed(state),
  taxRatePercent: rateOf(state),
  livesInNewYorkCity: state === "NY" ? typed(false) : null,
  worksAtHome: null,
  ...more,
});
const working = (state: string, home: Home | null, start: string | null = null): Place => ({
  state: typed(state),
  taxRatePercent: rateOf(state),
  home,
  livesInNewYorkCity: state === "NY" ? typed(false) : null,
  start: start ? typed(start) : null,
});
const salary: Salary = { kind: "salary", id: "salary", yearly: typed(180000), start: null };
const stock: StockGrant = {
  kind: "stockGrant",
  everyMonths: null,
  cliffMonths: null,
  id: "stock",
  total: typed({ unit: "dollars", amount: 50000 }),
  grantPrice: typed(50),
  start: null,
  vesting: typed([{ monthsAfterStart: 12, percent: 100 }]),
};
const { person } = emptyRecord();
const job = (places: Place[], pay: Piece[] = [salary]): Job => ({
  id: "job",
  type: typed("current"),
  start: typed("2027-01-01"),
  places,
  sharePrice: typed(50),
  pay,
});
function year(places: Place | Place[], pay?: Piece[], who: Person = person) {
  const t = fromPay(who, job([places].flat(), pay), 1);
  if (!t.ok) throw new Error(JSON.stringify(t.problems));
  const result = calculatePay(t.input);
  // The same cash two ways, and every part of the tax belongs to some pay.
  const flow = cashFlow(result);
  expect(flow.afterTaxCash).toBeCloseTo(result.afterTaxCash, 1);
  const { sources } = attributeTaxes(result);
  expect(sources.reduce((n, s) => n + s.total, 0)).toBeCloseTo(result.taxes.total, 4);
  return { ...t, ...result, states: result.taxes.audit.states };
}
const near = (value: number | undefined, hand: number) =>
  expect(Math.abs((value ?? Number.NaN) - hand), `${value} should be ${hand}`).toBeLessThan(1);

/** 172,000 after the deduction: 4,110 + 5.8% of 91,350, and the lower brackets are all taken back: 5.8% of it. */
const newYork = 9976;
/** 173,952.50 after the deduction: see fromPay.test.ts. 2026's tables raised 2.5%. */
const california = 3393.65 + 0.093 * 96875.57 - 161.95;
/** 180,000 less 4,400 and 2,000, at 5%. */
const massachusetts = 8680;
/** 172,000: 1,813.17 + 3.876% of 122,000. The credit is 63 + 20.52 + 0.228% of 160,000. */
const city = 1813.17 + 4728.72 - 448.32;

describe("a credit at home for the tax where they work", () => {
  test("a lower tax where they work: home adds the difference", () => {
    const { states, taxes } = year(working("NY", living("CA")));
    near(states[0]?.tax, newYork);
    near(states[1]?.credit, newYork);
    near(states[1]?.tax, california - newYork);
    near(taxes.state, california);
  });
  test("a higher tax where they work: home adds nothing, and the rest isn't refunded", () => {
    const { states } = year(working("NY", living("MA")));
    near(states[0]?.tax, newYork);
    near(states[1]?.credit, massachusetts);
    near(states[1]?.tax, 0);
    near(year(working("CA", living("MA"))).taxes.state, california);
  });
  test("New York City taxes its residents too, and gives no credit", () => {
    const home = living("NY", { livesInNewYorkCity: typed(true) });
    const west = year(working("CA", home));
    near(west.taxes.city, city);
    near(west.taxes.state, california + city);
    const north = year(working("MA", home));
    near(north.states[0]?.tax, massachusetts);
    near(north.states[1]?.tax, newYork - massachusetts);
    near(north.taxes.city, city);
  });
  test("working in the city but living outside it owes no city tax", () => {
    const office = { ...working("NY", living("NJ")), livesInNewYorkCity: typed(true) };
    expect(year(office).taxes.city).toBe(0);
  });
  test("a state with a typed rate, on either side", () => {
    // New Jersey: 5% of 180,000.
    const home = year(working("NY", living("NJ")));
    near(home.states[0]?.tax, newYork);
    near(home.states[1]?.credit, 9000);
    near(home.taxes.state, newYork);
    const work = year(working("NJ", living("NY")));
    near(work.states[0]?.tax, 9000);
    near(work.states[1]?.tax, newYork - 9000);
  });
  test("two states with the same typed rate are still two", () => {
    const { states, taxes } = year(working("GA", living("SC")));
    expect(states).toHaveLength(2);
    near(states[0]?.tax, 9000);
    near(states[1]?.credit, 9000);
    near(taxes.state, 9000);
    expect(taxes.audit.bills.filter((t) => t.id === "state").map((t) => t.code)).toEqual([
      "GA",
      "SC",
    ]);
  });
  test("Arizona's residents take it on California's return instead", () => {
    // 2.5% of 180,000.
    const { states } = year(working("CA", living("AZ")));
    near(states[0]?.credit, 4500);
    near(states[0]?.tax, california - 4500);
    near(states[1]?.tax, 4500);
  });
  test("so do California's residents who work there, on the other state's return", () => {
    const { states, taxes } = year(working("AZ", living("CA")));
    near(states[0]?.credit, 4500);
    near(states[0]?.tax, 0);
    near(states[1]?.tax, california);
    near(taxes.state, california);
  });
  test("each state counts the savings that it taxes", () => {
    const saving = (yearly: number): Person => ({
      ...person,
      choices: {
        ...person.choices,
        percent401k: typed((yearly / 180000) * 100),
        type401k: typed("traditional"),
      },
    });
    // New York: 152,000 at 5.8%. California: 153,952.50, so 3,393.65 + 9.3% of 76,875.57, less 161.95.
    const both = year(working("NY", living("CA")), undefined, saving(20000));
    near(both.states[0]?.tax, 8816);
    near(both.states[1]?.tax, 3393.65 + 7149.43 - 161.95 - 8816);
    // Pennsylvania taxes money put into a 401(k): 3% of 180,000. Georgia doesn't: 5% of 160,000.
    const one = year(working("GA", living("PA")), undefined, saving(20000));
    near(one.states[0]?.tax, 8000);
    near(one.states[1]?.credit, 5400);
  });
  test("stock is taxed by both, like salary", () => {
    // 230,000. California: see jobYears.test.ts. Massachusetts: 223,600 at 5%.
    const { states } = year(working("CA", living("MA")), [salary, stock]);
    near(states[0]?.tax, 16891.13);
    near(states[1]?.credit, 11180);
    near(states[1]?.tax, 0);
  });
  test("other income in the household is taxed only at home", () => {
    const who: Person = {
      ...person,
      filing: typed("marriedJointly"),
      otherHouseholdIncome: typed(60000),
    };
    const { states, assumptions } = year(working("NY", living("MA")), undefined, who);
    // New York on 240,000: 223,950 is 8,229 + 5.8% of 62,400, then 333 + 808. It has 180 of the 240.
    near(states[0]?.tax, (8229 + 3619.2 + 1141) * 0.75);
    // Massachusetts: 240,000 less 8,800 and 2,000 each, at 5%. Three quarters of that is less than New York's part.
    near(states[1]?.credit, 11360 * 0.75);
    near(states[1]?.tax, 2840);
    expect(assumptions).toContain("otherIncomeTaxedAtHome");
  });
  test("after a move, three states can share the stock", () => {
    const places = [working("CA", null), working("NY", living("MA"), "2027-07-01")];
    const { states } = year(places, [salary, stock]);
    // California and New York each have 90,000 and the half of the stock earned there, 115,000 of 230,000.
    near(states[0]?.tax, 16891.13 / 2);
    near(states[1]?.tax, 13606.31 / 2);
    // Massachusetts taxes the 140,000 that arrives there: 135,800 at 5%. The others' tax on it is more.
    near(states[2]?.credit, 6790);
    near(states[2]?.tax, 0);
  });
});

test("the year after a move, an old home no longer matters", () => {
  const late = { ...stock, vesting: typed([{ monthsAfterStart: 24, percent: 100 }]) };
  const what = job(
    [working("NY", living("NJ")), working("TX", null, "2027-10-01")],
    [salary, late],
  );
  const t = fromPay(person, what, 2);
  if (!t.ok) throw new Error("It has everything it needs");
  const { taxes } = calculatePay(t.input);
  // 9 of the 24 months were in New York: 18,750 of the 230,000, and New York's tax on all of it is 13,606.31.
  near(taxes.state, (13606.31 * 18750) / 230000);
  expect(t.places.map((p) => p.state.value)).toEqual(["NY", "TX"]);
  expect(t.twoStates).toEqual([]);
  expect(taxes.audit.states).toHaveLength(2);
});

describe("a pair of states that tax only at home", () => {
  test("live in Pennsylvania and work in New Jersey, or the other way around", () => {
    const { taxes, places, twoStates } = year(working("NJ", living("PA")));
    near(taxes.state, 5400);
    // New Jersey's rate, typed before they said where they live, has nothing to apply to.
    expect(taxes.audit.bills.filter((b) => b.id === "state").map((b) => b.code)).toEqual(["PA"]);
    expect(places.map((p) => p.state.value)).toEqual(["PA"]);
    expect(twoStates[0]?.taxesAlone).toBe(true);
    near(year(working("PA", living("NJ"))).taxes.state, 9000);
  });
  test("the other state's rate isn't needed", () => {
    const noRate = { ...working("NJ", living("PA")), taxRatePercent: null };
    near(year(noRate).taxes.state, 5400);
    // Without an agreement, it is.
    const t = fromPay(person, job([{ ...working("NJ", living("CA")), taxRatePercent: null }]), 1);
    expect(t.ok).toBe(false);
  });
  test("DC can't tax anyone who lives somewhere else", () => {
    near(year(working("DC", living("VA"))).taxes.state, 9000);
    near(year(working("DC", living("CA"))).taxes.state, california);
    // Its own residents owe it, with a credit for a state that has no agreement.
    near(year(working("VA", living("DC"))).taxes.state, 14400);
    near(year(working("NY", living("DC"))).states[1]?.tax, 14400 - newYork);
  });
  test("every pair in the states' own lists, both ways", () => {
    const pairs = [
      ["KY", "IL IN MI OH VA WV WI"],
      ["VA", "DC KY MD PA WV"],
      ["WI", "IL IN KY MI"],
      ["IL", "IA KY MI WI"],
      ["MI", "IL IN KY MN OH WI"],
      ["MD", "DC PA VA WV"],
      ["MN", "MI ND"],
      ["MT", "ND"],
      ["PA", "IN MD NJ OH VA WV"],
      ["OH", "IN KY MI PA WV"],
      ["IN", "KY MI OH PA WI"],
    ].flatMap(([a = "", list = ""]) => list.split(" ").map((b) => [a, b].sort().join()));
    const states = Object.keys(STATES).filter((s) => s !== "DC");
    const ours = states.flatMap((a) =>
      [...states, "DC"].filter((b) => a !== b && isTaxedOnlyAtHome(a, b)).map((b) => [a, b]),
    );
    expect(new Set(ours.map((p) => p.toSorted().join()))).toEqual(new Set(pairs));
    for (const [a = "", b = ""] of ours) expect(isTaxedOnlyAtHome(b, a), `${b} ${a}`).toBe(true);
  });
});

describe("a New York office, with the work done at home", () => {
  const remote = (state: string) =>
    year(working("NY", living(state, { worksAtHome: typed(true) })));
  test("California gives no credit, since the work is done there", () => {
    const { states, taxes, assumptions } = remote("CA");
    near(states[0]?.tax, newYork);
    expect(states[1]?.credit).toBe(0);
    near(states[1]?.tax, california);
    near(taxes.state, newYork + california);
    // California's disability insurance, 1.4%, and none of New York's payroll contributions.
    expect(taxes.sdi).toBeCloseTo(2520, 2);
    expect(assumptions).not.toContain("worksInTheOffice");
  });
  test("Massachusetts, New Jersey and Connecticut do", () => {
    const { taxes } = remote("MA");
    near(taxes.state, newYork);
    // Massachusetts' family leave, 0.46%.
    expect(taxes.sdi).toBeCloseTo(828, 2);
    near(remote("NJ").taxes.state, newYork);
    near(remote("CT").taxes.state, newYork);
  });
  test("we assume other states don't, and say so", () => {
    const { taxes, assumptions } = remote("GA");
    near(taxes.state, newYork + 9000);
    expect(assumptions).toContain("homeStateGivesNoCredit");
    expect(creditFrom("NY", "GA", false)).toBe("home");
  });
  test("from a state with no tax, New York still taxes all of it", () => {
    const { taxes } = remote("TX");
    near(taxes.state, newYork);
    expect(taxes.sdi).toBe(0);
  });
  test("we assume it's done at the office until they say", () => {
    const { taxes, assumptions } = year(working("NY", living("CA")));
    expect(assumptions).toContain("worksInTheOffice");
    // New York's family leave, at its limit, and 60 cents a week.
    expect(taxes.sdi).toBeCloseTo(451.81 + 31.2, 2);
  });
});

describe("one of the two has no tax on pay", () => {
  test("where they work: home taxes everything", () => {
    const { taxes } = year(working("TX", living("CA")));
    near(taxes.state, california);
    // Disability insurance goes by where the work is done.
    expect(taxes.sdi).toBe(0);
  });
  test("where they live: only the other one taxes it", () => {
    const { taxes } = year(working("CA", living("TX")));
    near(taxes.state, california);
    expect(taxes.sdi).toBeCloseTo(2520, 2);
  });
});

describe("what the employer takes out (EDD DE 231D and Massachusetts Directive 91-4)", () => {
  const bonus: Bonus = {
    kind: "bonus",
    id: "bonus",
    amount: typed({ unit: "dollars", amount: 20000 }),
    paidInMonth: typed(3),
  };
  const withheld = (place: Place, pay?: Piece[]) =>
    year(place, pay).months.reduce((n, m) => n + m.state, 0);
  /** Worked out in taxEngine.test.ts, from the EDD's schedule. */
  const schedule = 3641.97 + 0.1023 * 98903 - 173.8;
  const toTheCent = (value: number, hand: number) =>
    expect(Math.abs(value - hand), `${value} should be ${hand}`).toBeLessThan(0.2);

  test("the state they work in, and as much more as their home state's schedule takes", () => {
    toTheCent(withheld(working("NY", living("CA"))), schedule);
    toTheCent(withheld(working("CA", living("NJ"))), schedule);
    toTheCent(withheld(working("TX", living("CA"))), schedule);
    // Only the home state's, when that's all there is.
    toTheCent(withheld(working("NJ", living("PA"))), 5400);
  });
  test("a bonus takes the higher of the two rates", () => {
    // 11.7% in New York and 10.23% in California.
    const place = working("NY", living("CA"));
    toTheCent(withheld(place, [salary, bonus]) - withheld(place), 2340);
    const other = working("CA", living("MA"));
    toTheCent(withheld(other, [salary, bonus]) - withheld(other), 2046);
  });
});

test("nothing changes for someone who says they live where they work", () => {
  for (const state of ["CA", "NY", "MA", "TX", "NJ"]) {
    const unsaid = year(working(state, null), [salary, stock]);
    const said = year(working(state, living(state)), [salary, stock]);
    expect(said.taxes, state).toEqual(unsaid.taxes);
    expect(said.withholding).toBe(unsaid.withholding);
    expect(unsaid.assumptions).toContain("livesWhereTheyWork");
    expect(said.assumptions).not.toContain("livesWhereTheyWork");
  }
});

test("the tax is never less than the home state's alone, or the work state's without an agreement", () => {
  const all = ["CA", "NY", "MA", "TX", "NJ", "PA", "DC", "GA"];
  const alone = (state: string) => year(working(state, living(state)), [salary, stock]).taxes.state;
  for (const work of all)
    for (const home of all.filter((s) => s !== work)) {
      const both = year(working(work, living(home)), [salary, stock]).taxes.state;
      const most = isTaxedOnlyAtHome(work, home) ? alone(home) : Math.max(alone(work), alone(home));
      expect(Math.abs(both - most), `${work} ${home}`).toBeLessThan(0.01);
    }
});
