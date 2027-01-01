import { describe, expect, test } from "vitest";
import { type Assumption, TAX_YEAR } from "../math/fromPay";
import { limits } from "../math/taxEngine";
import type { Home, Job, Person, Piece, Place, Value } from "../model/pay";
import { emptyRecord } from "../model/start";
import { explain } from "./explain";
import { amounts, flowYears, PART_IDS, type PartId, type Year } from "./flow";
import { notes } from "./notes";
import { guesses, label, limitText, otherGuesses, priceText } from "./words";

// Every number here is made up.
const typed = <T>(value: T): Value<T> => ({ value, source: "typed" });
const assumed = <T>(value: T): Value<T> => ({ value, source: "assumed" });
const { person } = emptyRecord();
const place = (state: string, rate: number | null, start: string | null): Place => ({
  state: typed(state),
  taxRatePercent: rate == null ? null : typed(rate),
  home: null,
  livesInNewYorkCity: null,
  start: start == null ? null : typed(start),
});
const salary: Piece = { kind: "salary", id: "salary", yearly: typed(180000), start: null };
const grant = (id: string, price: number | null, year = 1): Piece => ({
  kind: "stockGrant",
  everyMonths: null,
  cliffMonths: null,
  id,
  total: typed({ unit: "dollars", amount: 60000 }),
  grantPrice: price == null ? null : typed(price),
  start: null,
  vesting: typed([{ monthsAfterStart: 12 * year, percent: 100 }]),
});
const job = (changes: Partial<Job> = {}): Job => ({
  id: "job",
  type: typed("offer"),
  start: null,
  places: [place("CA", null, null)],
  sharePrice: typed(40),
  pay: [salary],
  ...changes,
});
const choosing = (choices: Partial<Person["choices"]>, changes: Partial<Person> = {}): Person => ({
  ...person,
  ...changes,
  choices: { ...person.choices, ...choices },
});
function yearsOf(who: Person, what: Job): Year[] {
  const result = flowYears(who, what);
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result.years;
}
const say = (id: PartId, year: Year, who = person) =>
  explain(id, {
    job: job(),
    year,
    shown: amounts(year.flow, "month"),
    period: "month",
    person: who,
    whose: "your",
  });
const assumedIn = (year: Year, what: Job, who = person) =>
  guesses(who, what, year)
    .map((g) => g.text)
    .join(", ");
const marked = (year: Year, what: Job, who = person) =>
  new Set(guesses(who, what, year).flatMap((g) => g.marks));

describe("after a move, the words match the state each year is taxed in", () => {
  test("from one typed rate to another, whatever order they were entered in", () => {
    const places = [place("NJ", 6, null), place("OR", 9, "2027-01-01")];
    for (const entered of [places, places.toReversed()]) {
      const what = job({ start: typed("2026-01-01"), places: entered });
      const [first, second] = yearsOf(person, what) as [Year, Year];
      expect(first.flow.parts.state).toBeCloseTo(180000 * 0.06, 0);
      expect(assumedIn(first, what)).toContain("a flat 6% state tax");
      expect(say("state", first)).toContain("New Jersey");
      expect(second.flow.parts.state).toBeCloseTo(180000 * 0.09, 0);
      expect(assumedIn(second, what)).toContain("a flat 9% state tax");
      expect(say("state", second)).toContain("Oregon");
      expect(notes(what, second).join()).toContain("Oregon’s tax is one flat rate");
    }
  });
  test("into and out of California", () => {
    const what = job({
      start: typed("2026-01-01"),
      places: [place("CA", null, null), place("OR", 9, "2026-07-15")],
    });
    const years = yearsOf(person, what);
    expect(years.map((y) => y.places.map((p) => p.state.value))).toEqual([["CA", "OR"], ["OR"]]);
    expect(years.map((y) => assumedIn(y, what).includes("tax brackets"))).toEqual([true, false]);
    expect(say("state", years[0] as Year)).toContain(
      "An estimate of tax for California and Oregon, after a move.",
    );
    expect(notes(what, years[0] as Year).join()).toContain(
      `California hasn’t published its ${TAX_YEAR} tax brackets.`,
    );
  });
});

test("after leaving California, the words say what it still taxes", () => {
  const what = job({
    start: typed("2026-01-01"),
    places: [place("CA", null, null), place("WA", null, "2026-07-01")],
    pay: [salary, grant("a", 40, 2)],
  });
  const [first, second] = yearsOf(person, what) as [Year, Year];
  expect(second.flow.parts.state).toBeGreaterThan(0);
  for (const year of [first, second]) {
    expect(say("state", year)).toContain("An estimate of tax for California, after a move.");
    expect(notes(what, year).join()).toContain("Each state taxes what’s paid while someone lives");
  }
  expect(notes(what, first).join()).toContain("Washington takes a small payroll contribution");
  // Nothing arrives after the move in year 1. Stock does in year 2.
  expect(assumedIn(first, what)).not.toContain("built up evenly");
  expect(assumedIn(second, what)).toContain("pay earned in two states built up evenly");
  expect(notes(what, second).join()).toContain(
    "California also taxes its part of stock paid after",
  );
  expect(notes(what, second).join()).not.toContain("may tax that part too");
});

test("a state with a typed rate that taxes savings says so, only when there are some", () => {
  const said = (state: string, choices: Partial<Person["choices"]>) => {
    const what = job({ places: [place(state, 5, null)] });
    const text = notes(what, yearsOf(choosing(choices), what)[0] as Year).join(" ");
    return [text.includes("New Jersey taxes money"), text.includes("Pennsylvania taxes money")];
  };
  const hsa = { hsaYearly: typed(3000) };
  const k401 = { percent401k: typed(10) };
  expect(said("NJ", hsa)).toEqual([true, false]);
  expect(said("NJ", k401)).toEqual([false, false]);
  expect(said("PA", { ...k401, type401k: typed("traditional") })).toEqual([false, true]);
  expect(said("PA", { ...hsa, ...k401, type401k: typed("roth") })).toEqual([false, false]);
  expect(said("OR", { ...hsa, ...k401 })).toEqual([false, false]);
});

describe("a move's other guesses are on screen", () => {
  const start = typed("2026-01-01");
  const signOn: Piece = {
    kind: "oneTimeCash",
    id: "sign-on",
    total: typed(30000),
    payments: typed([{ monthsAfterStart: 9, percent: 100 }]),
  };
  const leaving = [place("CA", null, null), place("OR", 9, "2026-07-01")];
  test("sign-on cash paid after leaving California", () => {
    const what = job({ start, places: leaving, pay: [salary, signOn] });
    const year = yearsOf(person, what)[0] as Year;
    expect(assumedIn(year, what)).toContain("pay earned in two states built up evenly");
    const text = notes(what, year).join();
    expect(text).toContain("its part of sign-on cash paid after");
    expect(text).toContain("Oregon may tax that part too");
    expect(text).toContain("cash for moving away");
  });
  test("only the pay that arrived after leaving is named", () => {
    const early: Piece = {
      ...signOn,
      payments: typed([{ monthsAfterStart: 0, percent: 100 }]),
    } as Piece;
    const bonus: Piece = {
      kind: "bonus",
      id: "bonus",
      amount: typed({ unit: "percent", amount: 15 }),
      paidInMonth: typed(3),
    };
    const what = job({
      start,
      places: [place("CA", null, null), place("WA", null, "2026-07-01")],
      pay: [salary, bonus, early, grant("a", 40), grant("b", 40, 2)],
    });
    const [first, second] = yearsOf(person, what) as [Year, Year];
    // The bonus and the sign-on were both paid in California. Next March's bonus wasn't.
    expect(first.earnedBefore).toEqual([{ state: "CA", pay: ["stock"] }]);
    expect(notes(what, first).join()).toContain("its part of stock paid after");
    expect(notes(what, first).join()).not.toContain("moving away");
    expect(notes(what, second).join()).toContain("its part of bonuses and stock paid after");
    const paidEarly = job({ ...what, pay: [salary, bonus, early] });
    expect(assumedIn(yearsOf(person, paidEarly)[0] as Year, paidEarly)).not.toContain("built up");
  });
  test("a spouse who moves too marks the taxes that depends on", () => {
    const who = choosing(
      {},
      { filing: typed("marriedJointly"), otherHouseholdIncome: typed(90000) },
    );
    const what = job({ start, places: leaving });
    const year = yearsOf(who, what)[0] as Year;
    const guess = guesses(who, what, year).find((g) => g.text.includes("a spouse who moves too"));
    expect(guess?.marks.sort()).toEqual(["payroll", "state", "taxes"]);
    const staying = assumedIn(yearsOf(who, job())[0] as Year, job(), who);
    expect(staying).toContain("your other income is a spouse’s pay");
    expect(staying).not.toContain("moves");
    const single = choosing({}, { otherHouseholdIncome: typed(90000) });
    expect(assumedIn(yearsOf(single, what)[0] as Year, what, single)).toContain(
      "your other income moves with you",
    );
  });
  test("a move into California says nothing about leaving it", () => {
    const places = [place("WA", null, null), place("CA", null, "2026-07-01")];
    const what = job({ start, places, pay: [salary, signOn, grant("a", 40)] });
    const year = yearsOf(person, what)[0] as Year;
    const text = `${assumedIn(year, what)} ${notes(what, year).join()}`;
    expect(text).toContain("even if it was earned before they moved in");
    expect(text).not.toMatch(/leav|built up evenly|moving away/);
  });
});

describe("California's estimated tax is labeled", () => {
  const who = choosing(
    { whenSharesVest: typed("sellForTax") },
    { filing: typed("single"), age: typed(30) },
  );
  const brackets = `California’s ${TAX_YEAR} tax brackets rise with inflation`;
  const see = (what: Job) => {
    const year = yearsOf(who, what)[0] as Year;
    return { text: assumedIn(year, what, who), marks: marked(year, what, who), year };
  };
  test("beside the state tax and the total, but not the federal tax", () => {
    const { text, marks, year } = see(job());
    expect(text).toContain(brackets);
    expect([...marks].sort()).toEqual(["state", "taxes"]);
    expect(notes(job(), year).join()).toContain("We raised its latest ones for inflation.");
  });
  test("and not beside stock, since the rate withheld from it is published", () => {
    const { text, marks } = see(job({ pay: [salary, grant("a", 40)] }));
    expect(text).not.toContain("withholds tax from stock");
    expect(marks).not.toContain("stock");
  });
  test("and nowhere else", () => {
    // Someone who has said where they live, so there's no guess about that.
    const home: Home = {
      state: typed("TX"),
      taxRatePercent: null,
      livesInNewYorkCity: null,
      worksAtHome: null,
    };
    const texas = job({
      places: [{ ...place("TX", null, null), home }],
      pay: [salary, grant("a", 40)],
    });
    const { text, marks, year } = see(texas);
    expect(text).not.toContain("California");
    expect(marks.size).toBe(0);
    expect(notes(texas, year).join()).not.toContain("California");
  });
});

describe("the share price behind the stock is always shown", () => {
  test("the grant's own price, when no one entered today's", () => {
    const what = job({ sharePrice: null, pay: [salary, grant("a", 80)] });
    const [year] = yearsOf(person, what) as [Year];
    expect(year.prices).toEqual([80]);
    expect(priceText(year.prices, 0)).toBe("$80");
    expect(assumedIn(year, what)).toContain("shares are worth their $80 grant price");
  });
  test("grants with different prices, by the year they vest", () => {
    const pay = [salary, grant("a", 80), grant("b", 50), grant("c", 20, 2)];
    const years = yearsOf(person, job({ sharePrice: null, pay }));
    expect(years.map((y) => y.prices)).toEqual([[50, 80], [20], [20, 50, 80]]);
    const what = job({ sharePrice: null, pay });
    expect(assumedIn(years[0] as Year, what)).toContain("their $50 to $80 grant prices");
    expect(priceText([50, 80], -50)).toBe("$25 to $40, 50% lower");
  });
  test("today's price first, and no invented price when there is none", () => {
    expect(yearsOf(person, job({ pay: [salary, grant("a", 80)] }))[0]?.prices).toEqual([40]);
    const none = yearsOf(person, job({ sharePrice: null, pay: [salary, grant("a", null)] }));
    expect(none[0]?.prices).toEqual([]);
    expect(priceText([], 0)).toBe("At grant");
  });
  test("with two digits of cents, or none", () => {
    expect(priceText([50], -5)).toBe("$47.50, 5% lower");
    expect(priceText([50], 0)).toBe("$50");
    expect(priceText([1200.25], 0)).toBe("$1,200.25");
  });
});

test("spending that draws on savings isn't called a share of pay", () => {
  const spending = (monthly: number) => choosing({}, { monthlySpending: typed(monthly) });
  const over = yearsOf(spending(18000), job())[0] as Year;
  expect(say("spending", over)).toBe("$18,000 a month. The amount entered for spending.");
  expect(say("cashPay", over)).not.toContain("%");
  const under = yearsOf(spending(3000), job())[0] as Year;
  expect(say("spending", under)).toContain("20% of your pay");
});

describe("a yearly limit that cuts savings is named", () => {
  const limit = limits(TAX_YEAR);
  const said = (choices: Partial<Person["choices"]>) =>
    limitText(yearsOf(choosing(choices), job())[0] as Year);
  const money = (value: number) => `$${value.toLocaleString("en-US")}`;
  for (const type of ["traditional", "roth"] as const)
    test(`${type} 401(k)`, () => {
      expect(said({ percent401k: typed(30), type401k: typed(type) })).toBe(
        `401(k) stops at ${money(limit.deferral)} a year, the most allowed.`,
      );
    });
  test("after-tax 401(k) and HSA", () => {
    const text = said({ afterTax401kYearly: typed(100000), hsaYearly: typed(20000) });
    expect(text).toContain(`After-tax 401(k) stops at ${money(limit.total401k)}`);
    expect(text).toContain(`HSA stops at ${money(limit.hsaSingle)}`);
  });
  test("Max in a year with an earlier job says what it counts", () => {
    const years = (choices: Partial<Person["choices"]>, start = "2027-07-01") =>
      yearsOf(
        choosing(choices, { earnedElsewhere: typed({ taxYear: 2027, amount: 60000 }) }),
        job({ start: typed(start) }),
      ).map(limitText);
    const max = typed("max" as const);
    const [first, second] = years({ percent401k: max, hsaYearly: max });
    expect(first).toBe(
      "We used the full 2027 401(k) limits, up to what this job pays, as if nothing was saved at your earlier job. The HSA limit goes by the month, so it’s for 6 of 12 months.",
    );
    // The next year is a whole one.
    expect(second).toBeNull();
    expect(years({ hsaYearly: max }, "2027-11-15")[0]).toContain("1 of 12 months");
    expect(years({ percent401k: typed(5), hsaYearly: typed(1000) })[0]).toBeNull();
  });
  test("and nothing is said when nothing was cut", () => {
    expect(said({ percent401k: typed(5), hsaYearly: typed(1000) })).toBeNull();
  });
});

test("a guessed schedule marks the taxes it drives, and their total", () => {
  const who = choosing({}, { filing: typed("single"), age: typed(30) });
  const guessed = { ...grant("a", 40), vesting: assumed([{ monthsAfterStart: 12, percent: 100 }]) };
  const what = job({ pay: [salary, guessed as Piece] });
  const marks = marked(yearsOf(who, what)[0] as Year, what, who);
  for (const id of ["vesting", "stock", "taxes", "federal", "state", "payroll"] as const)
    expect(marks, id).toContain(id);
  expect(marks).not.toContain("salary");
  const known = job({ pay: [salary, grant("a", 40)] });
  expect(marked(yearsOf(who, known)[0] as Year, known, who)).not.toContain("federal");
});

describe("a stock purchase plan and an employer match", () => {
  const plan = (percent: Value<number>): Piece => ({
    kind: "stockPurchasePlan",
    id: "plan",
    discountPercent: percent,
    looksBack: assumed(true),
    purchaseMonths: assumed([6, 12]),
  });
  const match: Piece = {
    kind: "employerSavings",
    id: "savings",
    match401k: { ratePercent: typed(50), limit: typed({ unit: "percent", amount: 6 }), next: null },
    hsaYearly: null,
  };
  const view = (what: Job, who: Person) => {
    const year = yearsOf(who, what)[0] as Year;
    return { year, assumed: assumedIn(year, what, who), notes: notes(what, year).join(" ") };
  };
  test("what's assumed about a plan is a guess until they say", () => {
    const what = job({ pay: [salary, plan(assumed(15))] });
    const who = choosing({ stockPurchasePercent: typed(10) });
    const { year, assumed: said, notes: text } = view(what, who);
    expect(said).toContain("a 15% stock plan discount");
    expect(said).toContain("stock plan shares are sold right away");
    expect(marked(year, what, who)).toEqual(
      new Set(["federal", "state", "city", "taxes", "purchasePlan", "planShares", "cash"]),
    );
    expect(text).toContain("owes income tax, but not Social Security or Medicare");

    const told = view(
      job({ pay: [salary, plan(typed(10))] }),
      choosing({ stockPurchasePercent: typed(10), whenPlanBuys: typed("keepAll") }),
    );
    expect(told.assumed).not.toMatch(/stock plan discount|sold right away/);
    expect(told.assumed).toContain("the share price is the same when a stock plan period");
    expect(told.notes).toContain("aren’t taxed until they’re sold");
  });
  test("money past the plan's yearly limit is said to come back", () => {
    const who = choosing({ stockPurchasePercent: typed(15) });
    const { year } = view(job({ pay: [salary, plan(typed(15))] }), who);
    // 15% of 180,000 is 27,000, and 25,000 of shares cost 21,250.
    expect(limitText(year)).toBe(
      "A stock plan can sell you up to $25,000 of shares a year, so $5,750 comes back as cash.",
    );
  });
  test("a guessed discount marks take-home and income tax only when shares are sold right away", () => {
    const what = job({ pay: [salary, plan(assumed(15))] });
    const marksWhen = (whenPlanBuys: "sellAll" | "keepAll") => {
      const who = choosing({ stockPurchasePercent: typed(10), whenPlanBuys: typed(whenPlanBuys) });
      const list = guesses(who, what, yearsOf(who, what)[0] as Year);
      return list.find((g) => g.text === "a 15% stock plan discount")?.marks;
    };
    expect(marksWhen("sellAll")).toEqual(
      expect.arrayContaining(["purchasePlan", "cash", "federal", "state", "taxes"]),
    );
    expect(marksWhen("keepAll")).toEqual(["purchasePlan", "planShares"]);
  });
  test("a match that cuts after-tax savings is named as the reason", () => {
    const rich = { ...salary, yearly: typed(400000) } as Piece;
    const full = {
      ...match,
      match401k: {
        ratePercent: typed(100),
        limit: typed({ unit: "percent", amount: 6 }),
        next: null,
      },
    } as Piece;
    const said = (pay: Piece[], afterTax: number) =>
      limitText(
        view(job({ pay }), choosing({ percent401k: typed(6), afterTax401kYearly: typed(afterTax) }))
          .year,
      );
    // 24,000 of their own and a 22,500 match leave 28,500 of the 75,000.
    expect(said([rich, full], 49500)).toBe(
      "After-tax 401(k) stops at $28,500 a year, the most allowed. The employer match uses up part of the after-tax limit, so $21,000 meant for those savings stays as cash.",
    );
    expect(said([rich, full], 10000)).toBeNull();
    expect(said([rich], 60000)).not.toContain("match");
  });
  test("shares bought and vested stock kept have names that tell them apart", () => {
    const what = job({ pay: [salary, plan(typed(15)), grant("a", 40)] });
    const names = (whenPlanBuys: "sellAll" | "keepAll") => {
      const who = choosing({ stockPurchasePercent: typed(10), whenPlanBuys: typed(whenPlanBuys) });
      const { flow } = yearsOf(who, what)[0] as Year;
      return [label("planShares", flow), label("stock", flow)];
    };
    expect(names("keepAll")).toEqual(["Shares you bought", "Vested stock kept"]);
    expect(names("sellAll")[1]).toBe("Stock you keep");
  });
  test("a match says it can't be spent now, and nothing says it's left out", () => {
    const who = choosing({ percent401k: typed(10) });
    const { year, notes: text } = view(job({ pay: [salary, match] }), who);
    expect(say("matchSaved", year, who)).toContain("can’t be spent now");
    expect(text).toContain("Some employers take part of it back");
    expect(text).toContain("puts straight into an HSA isn’t included");
    expect(text).not.toContain("401(k) or HSA isn’t");
    expect(view(job(), who).notes).toContain("401(k) or HSA isn’t included");
  });
});

test("explanations are two sentences at most", () => {
  const sentences = (text: string) => text.match(/[.!?](?=\s|$)/g)?.length ?? 0;
  const people = [
    person,
    choosing(
      { type401k: typed("roth"), whenSharesVest: typed("keepAll") },
      { monthlySpending: typed(20000) },
    ),
  ];
  for (const who of people)
    for (const places of [
      [place("CA", null, null)],
      [place("NJ", 6, null)],
      [place("NY", null, null)],
      [place("MA", null, null)],
      [place("MA", null, null), place("NY", null, "2026-07-01")],
    ]) {
      const what = job({ start: typed("2026-01-01"), places, pay: [salary, grant("a", 40)] });
      const year = yearsOf(who, what)[0] as Year;
      for (const id of PART_IDS) expect(sentences(say(id, year, who)), id).toBeLessThanOrEqual(2);
      for (const note of notes(what, year)) expect(sentences(note), note).toBeLessThanOrEqual(2);
    }
});

describe("New York and Massachusetts", () => {
  const first = (what: Job) => yearsOf(person, what)[0] as Year;
  test("New York City has its own amount, a guess until they say they live there", () => {
    const what = job({ places: [place("NY", null, null)] });
    const year = first(what);
    expect(assumedIn(year, what)).toContain("you live in New York City");
    expect(marked(year, what)).toContain("city");
    expect(say("state", year)).toContain("Based on New York’s 2027 tax brackets.");
    expect(say("city", year)).toContain("for people who live in the city");
    expect(year.flow.parts.city).toBeGreaterThan(1000);
    for (const lives of [true, false]) {
      const known = job({
        places: [{ ...place("NY", null, null), livesInNewYorkCity: typed(lives) }],
      });
      expect(assumedIn(first(known), known)).not.toContain("New York City");
      expect(first(known).flow.parts.city > 0).toBe(lives);
    }
  });
  test("that guess marks federal tax and stock only when the city's tax changes them", () => {
    const places = [place("NY", null, null)];
    const marks = (pay: Piece[], who = person) => {
      const what = job({ places, pay });
      const year = yearsOf(who, what)[0] as Year;
      return guesses(who, what, year).find((g) => g.asks?.topic === "state")?.marks;
    };
    // Too little state and city tax to deduct on the federal return.
    expect(marks([{ ...salary, yearly: typed(90000) } as Piece])).toEqual(["city", "taxes"]);
    // Enough to deduct, so the city's tax lowers federal tax.
    expect(marks([{ ...salary, yearly: typed(250000) } as Piece])).toEqual([
      "federal",
      "city",
      "taxes",
    ]);
    // The city's share of stock is withheld by selling shares.
    expect(marks([salary, grant("a", 40)])).toContain("stock");
    const kept = choosing({ whenSharesVest: typed("keepAll") });
    expect(marks([salary, grant("a", 40)], kept)).not.toContain("stock");
  });
  test("a move to New York asks about the city in its own questions", () => {
    const what = job({
      start: typed("2026-01-01"),
      places: [place("CA", null, null), place("NY", null, "2026-07-01")],
    });
    const guess = guesses(person, what, first(what)).find((g) => g.text.includes("City"));
    expect(guess?.marks).toContain("city");
    expect(guess?.asks?.topic).toBe("move");
  });
  test("what no source settles is said where it can change the numbers", () => {
    const said = (yearly: number, places: Place[]) => {
      const pay = [{ ...salary, yearly: typed(yearly) } as Piece, grant("a", 40)];
      const what = job({ start: typed("2026-01-01"), places, pay });
      return notes(what, first(what)).join();
    };
    const [york, mass] = [place("NY", null, null), place("MA", null, null)];
    const leave = "family leave contribution";
    expect(said(80000, [york])).toContain(leave);
    // Pay alone reaches the most it can take.
    expect(said(150000, [york])).not.toContain(leave);
    expect(said(80000, [mass])).not.toContain(leave);
    const surtax = "adds 4% past $1,143,700";
    const moved = [mass, place("TX", null, "2026-07-01")];
    expect(said(1500000, moved)).toContain(surtax);
    expect(said(1500000, [mass])).not.toContain(surtax);
    expect(said(300000, moved)).not.toContain(surtax);
  });
  test("Massachusetts is an estimate, and nothing says a rate is needed", () => {
    const what = job({ places: [place("MA", null, null)] });
    const year = first(what);
    expect(assumedIn(year, what)).toContain("Massachusetts’ draft 2027 tax figures");
    expect(marked(year, what)).toContain("state");
    expect(say("state", year)).toContain("An estimate");
    expect(notes(what, year).join()).toContain("still a draft");
  });
  test("when two states tax the same stock, the notes name both and the credit", () => {
    const what = job({
      start: typed("2026-01-01"),
      places: [place("NY", null, null), place("MA", null, "2026-07-01")],
      pay: [salary, grant("a", 40)],
    });
    const said = notes(what, first(what)).join();
    expect(said).toContain("New York also taxes its part of stock");
    expect(said).toContain("We count the credit");
    expect(say("state", first(what))).toContain("New York and Massachusetts, after a move");
  });
});

describe("payroll taxes name only the states that take some that year", () => {
  const start = typed("2026-01-01");
  const said = (from: string, to: string, pay: Piece[] = [salary, grant("a", 40, 2)]) => {
    const places = [place(from, null, null), place(to, 6, "2026-07-01")];
    return yearsOf(person, job({ start, places, pay })).map((y) => say("payroll", y));
  };
  const NONE = "Social Security and Medicare.";
  test.each([
    ["NY", "New York’s family leave and disability insurance"],
    ["MA", "Massachusetts’ family and medical leave"],
    ["CA", "California’s disability insurance"],
  ])("%s, until the year after they leave", (state, name) => {
    const [first, second] = said(state, "TX");
    expect(first).toContain(`Medicare, and ${name}.`);
    // It still taxes stock earned there, but takes nothing from paychecks.
    expect(second).toContain(NONE);
    expect(said("TX", state)[1]).toContain(name);
  });
  test("both, in the year of a move between two of them", () => {
    const [first, second] = said("CA", "NY");
    expect(first).toContain("Medicare, and payroll taxes in California and New York.");
    expect(second).toContain("New York’s family leave");
    expect(second).not.toContain("California");
    expect(said("WA", "TX")[0]).toContain(NONE);
  });
  test("and New York's contribution from stock is only noted while it takes one", () => {
    const pay = [{ ...salary, yearly: typed(80000) } as Piece, grant("a", 40, 2)];
    const places = [place("NY", null, null), place("TX", null, "2026-07-01")];
    const what = job({ start, places, pay });
    const second = yearsOf(person, what)[1] as Year;
    expect(second.earnedBefore[0]?.state).toBe("NY");
    expect(notes(what, second).join()).not.toContain("family leave contribution");
  });
});

test("a calendar year uses its own year's rules and words", () => {
  const who = choosing({}, { earnedElsewhere: typed({ taxYear: 2026, amount: 60000 }) });
  const what = job({ start: typed("2026-09-01"), places: [place("MA", null, null)] });
  const [calendar, first] = yearsOf(who, what) as [Year, Year];
  expect(say("federal", calendar)).toContain("Based on 2026 tax brackets.");
  expect(say("state", calendar)).toContain("Based on Massachusetts’ 2026 tax rates.");
  expect(say("earlierJob", calendar)).toContain("What an earlier job paid in 2026, before taxes.");
  expect(assumedIn(calendar, what, who)).toMatch(
    /your earlier job was in the same state.*2026 taxes$/,
  );
  expect(notes(what, calendar).join()).toContain("January to December 2026");
  expect(say("federal", first)).toContain("2027 tax brackets");
  expect(assumedIn(first, what, who)).toContain("no pay from your earlier job");
});

test("the state taxes say whether it was a move, an earlier job or both", () => {
  const who = choosing({}, { earnedElsewhere: typed({ taxYear: 2026, amount: 60000 }) });
  const says = (...others: Place[]) => {
    const what = job({
      start: typed("2026-09-01"),
      places: [place("CA", null, null), ...others],
    });
    return say("state", yearsOf(who, what)[0] as Year);
  };
  const earlier = place("MA", null, "2025-09-01");
  const move = place("NY", null, "2026-11-10");
  expect(says(earlier)).toContain(
    "Massachusetts and California, for your earlier job and this one.",
  );
  expect(says(move)).toContain("California and New York, after a move.");
  expect(says(earlier, move)).toContain("New York, for two jobs and a move.");
});

describe("when a move makes the day something is paid matter", () => {
  const bonus: Piece = {
    kind: "bonus",
    id: "bonus",
    amount: typed({ unit: "percent", amount: 10 }),
    paidInMonth: null,
  };
  const stock = (months: number[], amount = 250000): Piece => ({
    kind: "stockGrant",
    everyMonths: null,
    cliffMonths: null,
    id: "stock",
    total: typed({ unit: "dollars", amount }),
    grantPrice: null,
    start: null,
    vesting: typed(months.map((m) => ({ monthsAfterStart: m, percent: 100 / months.length }))),
  });
  const city = (start: string) => ({
    ...place("NY", null, start),
    livesInNewYorkCity: typed(true),
    home: null,
  });
  const moving = (pay: Piece[], places: Place[], start = "2026-09-01") =>
    job({ start: typed(start), places, pay: [salary, ...pay] });
  const timed = (what: Job, year: Year | undefined, who = person) =>
    guesses(who, what, year as Year).flatMap((g) =>
      g.asks?.topic === "bonus" || g.asks?.topic === "stockDates" ? [g.text] : [],
    );
  const BONUS = "your bonus is paid at the start of March";
  const LEFT =
    "If the real date is different, the part that a state someone left still taxes changes too.";
  const AT_END = "all of this year’s stock arrives at the end of the year";

  test("both dates are listed, before the guesses that matter less, and explained", () => {
    const what = moving([bonus, stock([12, 24])], [place("CA", null, null), city("2027-03-20")]);
    const years = yearsOf(person, what);
    expect(timed(what, years[0])).toEqual([BONUS, AT_END]);
    expect(guesses(person, what, years[0] as Year)[0]?.text).toBe(BONUS);
    const said = notes(what, years[0] as Year);
    expect(said).toContain(
      "We count the bonus as paid at the start of March. If the real date is on the other side of a move, its state and city tax changes.",
    );
    expect(said).toContain(
      "We assume all of this year’s stock arrives at the end of the year. If some really arrives on the other side of a move, its state and city tax changes, which can be thousands of dollars.",
    );
    // The year after, California still taxes its part of both. The year after that, no one has moved for over a year.
    expect(timed(what, years[1])).toEqual([BONUS, AT_END]);
    expect(notes(what, years[1] as Year)).toContain(
      `We count the bonus as paid at the start of March. ${LEFT}`,
    );
    const after = moving(
      [bonus, stock([12, 24, 36])],
      [place("CA", null, null), city("2026-10-01")],
    );
    const third = yearsOf(person, after)[2] as Year;
    expect(timed(after, third)).toEqual([AT_END]);
    expect(notes(after, third).join()).not.toContain("bonus as paid");
  });
  test("the dates still matter after leaving California, by hand", () => {
    // They leave after 6 months. In year 2, all in Washington, California taxes only the part of stock and bonuses earned
    // there: FTB Publication 1100, linked in src/math/README.md. It takes that share of a full year's tax.
    const leave = [place("CA", null, null), place("WA", null, "2026-07-01")];
    const second = (pay: Piece[], start = "2026-01-01") => {
      const what = moving(pay, leave, start);
      const year = yearsOf(person, what)[1] as Year;
      const words = notes(what, year).join(" ");
      return { state: year.flow.parts.state, asks: timed(what, year), words, what, year };
    };
    // 180,000 + 50,000 is 230,000, so a full year's tax is 16,891.13: see stateMoves.test.ts.
    const quarters = [3, 6, 9, 12, 15, 18, 21, 24];
    const often = second([stock(quarters, 100000)]);
    // 12,500 x (6/15 + 6/18 + 6/21 + 6/24) is 15,863.10.
    expect(often.state).toBeCloseTo((16891.13 * 15863.1) / 230000, 0);
    // The same stock once a year is 50,000 x 6/24, so the date we assumed is worth $247.
    expect(second([stock([12, 24], 100000)]).state).toBeCloseTo((16891.13 * 12500) / 230000, 0);
    expect(often.asks).toEqual(["this year’s stock arrives every 3 months"]);
    expect(often.words).toContain(`We assume this year’s stock arrives every 3 months. ${LEFT}`);
    expect(marked(often.year, often.what)).toContain("state");

    // 198,000 in all, so California's tax on a full year is 13,915.13. March's 18,000 has 4 of its 12 months there.
    const march = second([bonus]);
    expect(march.state).toBeCloseTo((13915.13 * 6000) / 198000, 0);
    expect(march.asks).toEqual([BONUS]);
    const june = second([{ ...bonus, paidInMonth: typed(6) } as Piece]);
    expect(june.state).toBeCloseTo((13915.13 * 1500) / 198000, 0);
    // They've said when, so nothing is assumed.
    expect(june.asks).toEqual([]);
    expect(june.words).not.toContain(LEFT);

    // From April 1, next March's bonus has no California months, but one in April would have 3 of 12.
    const none = second([bonus], "2026-04-01");
    expect(none.state).toBe(0);
    expect(none.asks).toEqual([BONUS]);
    expect(marked(none.year, none.what)).toContain("taxes");
    const april = second([{ ...bonus, paidInMonth: typed(4) } as Piece], "2026-04-01");
    expect(april.state).toBeCloseTo((13915.13 * 4500) / 198000, 0);
  });
  test("moving back to the state they left says nothing about the bonus the year after", () => {
    const back = [
      place("CA", null, null),
      place("TX", null, "2026-05-01"),
      place("CA", null, "2026-10-01"),
    ];
    const what = moving([bonus], back, "2026-01-01");
    const [first, second] = yearsOf(person, what) as [Year, Year];
    expect(timed(what, first)).toEqual([BONUS]);
    expect(timed(what, second)).toEqual([]);
    // California taxes all of it, whenever it's paid: 13,915.13 on 198,000.
    const months = [1, 4, 9, 12].map((m) => {
      const paid = moving([{ ...bonus, paidInMonth: typed(m) } as Piece], back, "2026-01-01");
      return Math.round((yearsOf(person, paid)[1] as Year).flow.parts.state);
    });
    expect(months).toEqual([13915, 13915, 13915, 13915]);
  });
  test("leaving a state that stops taxing them says nothing the year after", () => {
    const what = moving([bonus, stock([12, 24])], [place("TX", null, null), city("2027-03-20")]);
    expect(timed(what, yearsOf(person, what)[1])).toEqual([]);
  });
  test("the stock's date is worth thousands", () => {
    // $250,000 in the first year, and a move from Texas on December 2. All at year’s end, New York taxes all of it.
    // Every 3 months, it taxes only the last quarter.
    const tax = (months: number[]) => {
      const what = moving(
        [stock(months)],
        [place("TX", null, null), city("2026-12-02")],
        "2026-01-01",
      );
      const [first] = yearsOf(person, what) as [Year];
      return [Math.round(first.flow.parts.state + first.flow.parts.city), ...timed(what, first)];
    };
    expect(tax([12])).toEqual([27290, AT_END]);
    expect(tax([3, 6, 9, 12])).toEqual([7845, "this year’s stock arrives every 3 months"]);
  });
  test("once they say the first year's stock all waits, how often it arrives isn't a guess that year", () => {
    const grant = { ...stock([12, 15, 18, 21, 24]), cliffMonths: typed(12) } as Piece;
    const what = moving(
      [grant],
      [place("TX", null, null), city("2026-12-02"), place("TX", null, "2027-06-10")],
      "2026-01-01",
    );
    const [first, second] = yearsOf(person, what);
    expect(timed(what, first)).toEqual([]);
    expect(notes(what, first as Year).join()).not.toContain("We assume all of this year");
    // The next year it is.
    expect(second?.stockArrives).toBe("every3Months");
  });
  test("after a 6-month cliff, the guess doesn't say stock arrives before it", () => {
    const grant = { ...stock([6, 9, 12, 15, 18, 21, 24]), cliffMonths: typed(6) } as Piece;
    const places = [place("TX", null, null), city("2026-12-02"), place("TX", null, "2027-06-10")];
    const what = moving([grant], places, "2026-01-01");
    const [first, second] = yearsOf(person, what);
    expect(timed(what, first)).toEqual(["stock arrives every 3 months after the first 6"]);
    expect(timed(what, second)).toEqual(["this year’s stock arrives every 3 months"]);
    // Only the first part falls in the real year they start.
    const who = choosing({}, { earnedElsewhere: typed({ taxYear: 2026, amount: 90000 }) });
    const late = moving([grant], [place("TX", null, null), city("2026-08-01")], "2026-05-10");
    const real = yearsOf(who, late)[0];
    expect(real?.isCalendar).toBe(true);
    expect(real?.stockArrives).toBe("after6Months");
  });
  test("a bonus left out of the year they start is said, and asked about", () => {
    const who = choosing({}, { earnedElsewhere: typed({ taxYear: 2026, amount: 90000 }) });
    const moves = [place("CA", null, null), city("2026-11-10")];
    const LEFT_OUT = "your bonus is paid at the start of March, so none is in 2026";
    for (const places of [moves, moves.slice(0, 1)]) {
      const what = moving([bonus], places, "2026-06-01");
      const [calendar, one] = yearsOf(who, what) as [Year, Year];
      expect(calendar.isCalendar).toBe(true);
      expect(calendar.flow.parts.bonus).toBe(0);
      expect(timed(what, calendar, who)).toEqual([LEFT_OUT]);
      expect(notes(what, calendar)).toContain(
        "We assume your bonus is paid at the start of March, so none is counted in 2026.",
      );
      expect(notes(what, one).join()).not.toContain("so none is counted");
    }
    const has = (pay: Piece[], start: string) => {
      const what = moving(pay, moves.slice(0, 1), start);
      return timed(what, yearsOf(who, what)[0], who);
    };
    // They've said, there's no bonus, or no month could bring one that year.
    expect(has([{ ...bonus, paidInMonth: typed(3) } as Piece], "2026-06-01")).toEqual([]);
    expect(has([], "2026-06-01")).toEqual([]);
    expect(has([bonus], "2026-12-01")).toEqual([]);
  });
  test("nothing is added without a move that changes the tax", () => {
    const pay = [bonus, stock([12])];
    for (const places of [
      [place("CA", null, null)],
      [place("TX", null, null), place("FL", null, "2027-01-15")],
      [place("CA", null, null), place("CA", null, "2027-01-15")],
    ]) {
      const what = moving(pay, places);
      expect(timed(what, yearsOf(person, what)[0])).toEqual([]);
    }
    // Pay that isn't there has no date.
    const what = moving([], [place("CA", null, null), city("2027-01-15")]);
    expect(timed(what, yearsOf(person, what)[0])).toEqual([]);
  });
  test("a real year before any stock says when the first comes", () => {
    const who = choosing({}, { earnedElsewhere: typed({ taxYear: 2026, amount: 90000 }) });
    const what = moving([stock([12, 24])], [place("CA", null, null), city("2026-11-10")]);
    const [calendar] = yearsOf(who, what);
    expect(timed(what, calendar, who)).toEqual(["the first stock arrives on Sep 1, 2027"]);
    expect(notes(what, calendar as Year)).toContain(
      "We assume the first stock arrives on Sep 1, 2027, so none is counted in 2026.",
    );
    // Starting this job somewhere else isn't a move during it.
    const arriving = moving(
      [stock([12])],
      [place("CA", null, null), place("NY", null, "2025-09-01")],
    );
    expect(timed(arriving, yearsOf(who, arriving)[0], who)).toEqual([]);
  });
});

test("a guess about when sign-on cash is paid names the time, and opens its question", () => {
  const cash: Piece = {
    kind: "oneTimeCash",
    id: "sign-on",
    total: typed(30000),
    payments: assumed([{ monthsAfterStart: 0, percent: 100 }]),
  };
  const what = job({ pay: [salary, cash] });
  const guess = guesses(person, what, yearsOf(person, what)[0] as Year).find(
    (g) => g.asks?.topic === "signOn",
  );
  expect(guess?.text).toBe("sign-on cash is paid when you start");
  expect(guess?.asks?.value).toBe("When you start");
  expect(guess?.marks).toContain("oneTimeCash");
});

test("every guess about moves and real tax years is explained on the home page", () => {
  const what = job({
    start: typed("2026-01-01"),
    places: [place("CA", null, null), place("OR", 9, "2026-07-01")],
    pay: [salary, grant("a", 40)],
  });
  const who = choosing({}, { otherHouseholdIncome: typed(90000) });
  const year = yearsOf(who, what)[0] as Year;
  const texts: Partial<Record<Assumption, string>> = {
    splitBetweenStates: "your other income moves with you",
    earnedBeforeMove: "pay earned in two states built up evenly",
    leftStateStopsTaxing: "a state with a flat rate taxes nothing after a move away",
    payElsewhereSameState: "your earlier job was in the same state",
    noSavingsElsewhere: "nothing was saved at your earlier job",
    bonusForMonthsWorked: "a first bonus covers only the months worked",
    federalTaxEstimated: "federal tax brackets rise with inflation",
  };
  for (const [assumption, text] of Object.entries(texts)) {
    const only = { ...year, assumptions: [assumption as Assumption] };
    // No question changes these, so tapping can't open one. "How we worked this out" says them.
    expect(otherGuesses(guesses(who, what, only)), assumption).toContain(text);
  }
});
