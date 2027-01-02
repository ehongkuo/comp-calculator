import { describe, expect, test } from "vitest";
import type { Job, Person, Piece, Step, Value } from "../model/pay";
import { emptyRecord } from "../model/start";
import {
  amounts,
  atGrantPrices,
  income,
  keepOfNext,
  type Period,
  takeHome,
  totalPay,
  type Year,
  yearsSoFar,
} from "./flow";
import { type Added, tell } from "./story";
import { estimates, guesses, priceRange, share, whenPaid } from "./words";

// Every number here is made up.
const typed = <T>(value: T): Value<T> => ({ value, source: "typed" });
const assumed = <T>(value: T): Value<T> => ({ value, source: "assumed" });
const { person } = emptyRecord();
const salary = (yearly: number): Piece => ({
  kind: "salary",
  id: "salary",
  yearly: typed(yearly),
  start: null,
});
const stock: Piece = {
  kind: "stockGrant",
  everyMonths: null,
  cliffMonths: null,
  id: "stock",
  total: typed({ unit: "dollars", amount: 200000 }),
  grantPrice: null,
  start: null,
  vesting: assumed([12, 24, 36, 48].map((m) => ({ monthsAfterStart: m, percent: 25 }))),
};
const bonus: Piece = {
  kind: "bonus",
  id: "bonus",
  amount: typed({ unit: "percent", amount: 10 }),
  paidInMonth: null,
};
const signOn = (...payments: Step[]): Piece => ({
  kind: "oneTimeCash",
  id: "signOn",
  total: typed(24000),
  payments: typed(payments),
});
const job = (state: string | null, ...pay: Piece[]): Job => ({
  id: "job",
  type: typed("offer"),
  start: null,
  places: state
    ? [
        {
          state: typed(state),
          taxRatePercent: null,
          home: null,
          livesInNewYorkCity: null,
          start: null,
        },
      ]
    : [],
  sharePrice: null,
  pay,
});
const saving = (percent: number): Person => ({
  ...person,
  choices: { ...person.choices, percent401k: typed(percent) },
});

/** The headline for a job, and the amounts behind it. */
function told(
  who: Person,
  what: Job,
  more: {
    last?: [Added, Person, Job];
    price?: number;
    at?: number;
    isTyped?: boolean;
    period?: Period;
  } = {},
) {
  const { last, price = 0, at = 0, period = "month" } = more;
  const look = (p: Person, j: Job, change = 0) => {
    const years = yearsSoFar(p, j, change / 100);
    if (!years.ok) throw new Error(JSON.stringify(years.problems));
    const year = years.years[at] as Year;
    return { year, missing: years.missing, shown: years.shown, now: amounts(year.flow, period) };
  };
  const { year, missing, shown, now } = look(who, what, price);
  const then = more.isTyped ? atGrantPrices(what) : null;
  const story = tell({
    person: who,
    job: what,
    year,
    now,
    period,
    price: price ? { change: price, was: look(who, what).now } : null,
    typed: then
      ? { today: priceRange(year.prices), atGrant: "$80", was: look(who, then).now }
      : null,
    last: last ? { added: last[0], was: look(last[1], last[2], price).now } : null,
    next: keepOfNext(who, shown, at, price / 100),
    missing,
  });
  return { story, year, now, before: last && look(last[1], last[2], price).now };
}
const money = (value: number) => `$${Math.abs(value).toLocaleString("en-US")}`;

describe("what they keep of the next $1,000", () => {
  // By hand, single in a state with no income tax. $100,000 is in the 22% bracket: $220, and 7.65% for Social Security
  // and Medicare: $76.50. That leaves $703.50. $250,000 is in the 32% bracket and past the Social Security limit:
  // $320, 1.45% for Medicare and 0.9% more past $200,000: $23.50. That leaves $656.50.
  test.each([
    [100000, 700],
    [250000, 660],
  ])("on a $%i salary it's $%i", (yearly, kept) => {
    expect(keepOfNext(person, job("TX", salary(yearly)), 0)?.kept).toBe(kept);
  });
  test("is the headline until something is added", () => {
    const { story } = told(person, job("TX", salary(100000)));
    expect(story.title).toBe("You’d keep $700 of your next $1,000");
    expect(story.note).toBeNull();
    // The 22% bracket is $220, and 7.65% rounds to the other $80.
    expect(story.text).toBe(
      "You keep 79% of your pay overall. The other $300 goes to tax: $220 federal, $80 payroll.",
    );
  });
  test("names every tax, and they add up", () => {
    // New York City at $150,000: 24% federal, 7.65% payroll, New York’s bracket and the city’s.
    const { story } = told(person, job("NY", salary(150000)));
    const [other = 0, ...taxes] = [...story.text.matchAll(/\$(\d+)/g)].map((m) => Number(m[1]));
    expect(story.text).toMatch(/\$\d+ federal, \$\d+ state, \$\d+ city, \$\d+ payroll\.$/);
    expect(taxes).toHaveLength(4);
    expect(taxes.reduce((n, v) => n + v, 0)).toBe(other);
    expect(story.title).toContain(`$${1000 - other} of`);
  });
  test("doesn't call it their top rates, since a shrinking deduction can take more than any rate", () => {
    const highest = (year: Year, id: string) =>
      Math.max(...year.bills.flatMap((b) => (b.id === id ? b.lines.map((l) => l.rate ?? 0) : [])));
    // Past $505,000 the deduction for state and local tax shrinks by $300 for each $1,000 more.
    const california = told(person, job("CA", salary(550000)));
    expect(highest(california.year, "federal")).toBe(0.35);
    expect(california.story.text).toMatch(/The other \$\d+ goes to tax: \$460 federal, /);
    // New York takes back what its lower brackets saved.
    const upstate = job("NY", salary(230000));
    for (const place of upstate.places) place.livesInNewYorkCity = typed(false);
    const newYork = told(person, upstate);
    expect(highest(newYork.year, "state")).toBe(0.0685);
    expect(newYork.story.text).toMatch(/ goes to tax: \$\d+ federal, \$120 state, /);
    for (const { story } of [california, newYork]) expect(story.text).not.toContain("rate");
  });
});

describe("in years with a move or an earlier job", () => {
  const place = (state: string, start: string | null = null) => ({
    state: typed(state),
    taxRatePercent: null,
    home: null,
    livesInNewYorkCity: null,
    start: start ? typed(start) : null,
  });
  const dated = (...places: Job["places"]): Job => ({
    ...job(null, salary(180000)),
    start: typed("2026-09-01"),
    places,
  });
  test("the year of a move shows the whole share instead, since a raise could fall on either side", () => {
    const what = dated(place("CA"), place("TX", "2027-03-15"));
    expect(keepOfNext(person, what, 0)).toBeNull();
    const { story, year } = told(person, what);
    const { taxes } = year.flow.parts;
    expect(story.title).toBe(
      `You keep ${Math.round((1 - taxes / 180000) * 100)}% of your pay overall`,
    );
    // The year after, California has no part of it: 24%, and 7.65% for Social Security and Medicare, leave $683.50.
    expect(keepOfNext(person, what, 1)?.kept).toBe(680);
    // A move on the day a year begins is over by then.
    expect(keepOfNext(person, dated(place("CA"), place("TX", "2027-09-01")), 1)?.kept).toBe(680);
  });
  test("a calendar year counts both jobs", () => {
    const who = { ...person, earnedElsewhere: typed({ taxYear: 2026, amount: 90000 }) };
    // $150,000 in all is in 2026's 24% bracket, so it's the same $683.50. This job's $60,000 alone would be in the 22%.
    expect(keepOfNext(who, dated(place("TX")), 0, 0, true)?.kept).toBe(680);
    const moving = dated(place("TX"), place("FL", "2026-11-15"));
    expect(keepOfNext(who, moving, 0, 0, true)).toBeNull();
    // Arriving from another state for this job isn't a move partway through it.
    const arriving = dated(place("TX"), place("CA", "2025-09-01"));
    // California taxes its 90,000 at the rate for the whole income, so 1,000 more in Texas raises that tax by about 17.
    expect(keepOfNext(who, arriving, 0, 0, true)?.kept).toBe(670);
    expect(told(who, dated(place("TX"))).year.isCalendar).toBe(true);
  });
  test("a new state's headline names every state that taxes the year", () => {
    const what = dated(place("CA"), place("MA", "2027-03-15"));
    const { story } = told(person, what, { last: ["state", person, { ...what, places: [] }] });
    expect(story.text).toMatch(/^California and Massachusetts add \$/);
  });
  test("a missing rate is asked for the state this job starts in", () => {
    const { story } = told(person, dated(place("OR"), place("TX", "2027-03-15")));
    expect(story.text).toContain("Enter Oregon’s rate");
    // New York needs none, but the state they live in does.
    const home = { ...place("NJ"), worksAtHome: null };
    const elsewhere = told(person, dated({ ...place("NY"), home }));
    expect(elsewhere.story.text).toContain("Enter New Jersey’s rate");
  });
});

describe("a salary alone", () => {
  test("shows federal tax only, and says state tax is missing", () => {
    const { story, year } = told(person, job(null, salary(100000)));
    expect(story.title).toBe("Before state tax, you’d keep $700 of your next $1,000");
    expect(story.text).toContain("Choose your state to add its tax.");
    expect(year.flow.parts.state).toBe(0);
  });
  test("asks for a rate where there are no tax rules yet", () => {
    const { story } = told(person, job("OR", salary(100000)));
    expect(story.title).toMatch(/^Before state tax/);
    expect(story.text).toContain("Enter Oregon’s rate to add its tax.");
  });
  test("still reports other problems", () => {
    expect(yearsSoFar(person, job(null)).ok).toBe(false);
  });
});

describe("what the last answer did", () => {
  test("stock is what's kept of it, with what changed take-home beside that amount", () => {
    const [with_, without] = [job("CA", salary(150000), stock), job("CA", salary(150000))];
    const { story, now, before } = told(person, with_, { last: ["stock", person, without] });
    if (!before) throw new Error("nothing to compare");
    // $200,000 over 4 years is $4,170 a month.
    // The amount is the one beside "Stock you keep" in the flow.
    expect(story.title).toBe(`You keep ${money(now.stock)} of $4,170 a month in stock`);
    const change = takeHome(now) - takeHome(before);
    expect(change).toBeLessThan(0);
    // What it does to take-home is said once, with how much and why.
    expect(story.text).toBe(
      `Some shares are sold for tax. Cash pays the other ${money(change)} a month.`,
    );
    expect(story.note).toBeNull();
  });
  test("what a sale leaves for cash to cover is how much lower take-home is, and never a bill", () => {
    let count = 0;
    for (const state of ["CA", "NY", "MA", "TX", "WA"])
      for (const yearly of [60000, 150000, 300000, 700000])
        for (const amount of [40000, 200000, 2000000]) {
          const grant = { ...stock, total: typed({ unit: "dollars", amount }) } as Piece;
          const [with_, without] = [job(state, salary(yearly), grant), job(state, salary(yearly))];
          for (const period of ["month", "year"] as const) {
            const { story, now, before } = told(person, with_, {
              last: ["stock", person, without],
              period,
            });
            if (!before) throw new Error("nothing to compare");
            expect(story.text).not.toMatch(/\b(due|owed?)\b/);
            const lower = takeHome(before) - takeHome(now);
            const covers = `Cash pays the other ${money(lower)} a ${period}.`;
            expect(story.text.endsWith(covers), `${state} ${yearly} ${amount}`).toBe(lower > 0);
            if (lower <= 0) continue;
            count++;
            // The shares sold and this much cash are all the tax the stock adds. Each amount is rounded.
            const sold = now.vesting - now.stock;
            const added = now.taxes - before.taxes;
            expect(sold).toBeGreaterThan(0);
            expect(now.stock).toBeGreaterThan(0);
            expect(Math.abs(sold + lower - added)).toBeLessThan(period === "month" ? 40 : 400);
          }
        }
    expect(count).toBeGreaterThan(5);
  });
  test("stock sold as it arrives is kept as cash, and stock never sold is kept whole", () => {
    const [with_, without] = [job("CA", salary(150000), stock), job("CA", salary(150000))];
    const selling = (whenSharesVest: "sellAll" | "keepAll"): Person => ({
      ...person,
      choices: { ...person.choices, whenSharesVest: typed(whenSharesVest) },
    });
    const sold = told(selling("sellAll"), with_, { last: ["stock", person, without] });
    const cash = takeHome(sold.now) - takeHome(sold.before ?? sold.now);
    expect(sold.story.title).toBe(`You keep ${money(cash)} of $4,170 a month in stock`);
    const kept = told(selling("keepAll"), with_, { last: ["stock", person, without] });
    expect(kept.now.stock).toBe(4170);
    expect(kept.story.title).toBe("You keep all $4,170 a month in stock");
  });
  test("saving lowers take-home by less than what's saved", () => {
    const what = job("TX", salary(150000));
    const { story, now, before } = told(saving(10), what, { last: ["k401", person, what] });
    if (!before) throw new Error("nothing to compare");
    const lower = takeHome(before) - takeHome(now);
    expect(lower).toBeLessThan(1250);
    expect(story.title).toBe(`Saving $1,250 a month lowers take-home by ${money(lower)}`);
    expect(story.note).toBe(`${money(lower)} less a month than without a 401(k)`);
  });
  test("a state says what it changes", () => {
    const at = (state: string) =>
      told(person, job(state, salary(150000)), {
        last: ["state", person, job(null, salary(150000))],
      }).story;
    // The title is about the next $1,000, so the words under it are too.
    expect(at("CA").text).toContain("The other $420 goes to tax: $240 federal,");
    expect(at("CA").note).toMatch(/less a month than before state tax$/);
    expect(at("TX").text).toMatch(/^Texas adds no income tax\. The other \$/);
    expect(at("TX").note).toBeNull();
  });
  test("sign-on cash is left out of a year it isn't paid in", () => {
    const what = job("TX", salary(150000), stock, signOn({ monthsAfterStart: 0, percent: 100 }));
    const last: [Added, Person, Job] = ["signOn", person, job("TX", salary(150000), stock)];
    expect(told(person, what, { last }).story.title).toMatch(
      /^You keep \$[\d,]+ of \$2,000 a month in sign-on cash$/,
    );
    expect(told(person, what, { last, at: 1 }).story.title).toMatch(/^You’d keep/);
  });
  test("a lower share price comes first, and is compared with today's", () => {
    const what = job("CA", salary(150000), stock);
    const last: [Added, Person, Job] = ["stock", person, job("CA", salary(150000))];
    const { story, now } = told(person, what, { last, price: -30 });
    const before = told(person, what, { last }).now;
    expect(story.title).toMatch(/^With shares 30% lower, you keep \$[\d,]+ less a month$/);
    // The title's amount is what the flow's stock and cash changed by, together.
    const stockLess = before.stock - now.stock;
    const cashLess = takeHome(before) - takeHome(now);
    expect(stockLess).toBeGreaterThan(0);
    expect(story.title).toContain(`${money(stockLess + cashLess)} less`);
    expect(story.text).toContain(`${money(stockLess)} less in stock`);
    expect(story.text).toMatch(/ \$[\d,]+ (less|more) in cash\.$/);
    // The title is the one comparison. A second one beside take-home could point the other way.
    expect(story.note).toBeNull();
  });
});

describe("cash that moves the other way from stock", () => {
  const at = (price: number, sale: Person["choices"]["whenSharesVest"]["value"]) => {
    const who = { ...person, choices: { ...person.choices, whenSharesVest: typed(sale) } };
    return told(who, job("CA", salary(250000), stock), { price }).story.text;
  };
  test("says why", () => {
    for (const sale of ["sellForTax", "keepAll"] as const) {
      expect(at(-40, sale)).toMatch(
        /^That’s \$[\d,]+ less in stock, but lower tax leaves \$[\d,]+ more in cash\.$/,
      );
      expect(at(40, sale)).toMatch(
        /^That’s \$[\d,]+ more in stock, but higher tax leaves \$[\d,]+ less in cash\.$/,
      );
    }
  });
  test("a price drop leaves cash alone when withholding covers the tax", () => {
    // Texas, 22% bracket: 22% and 7.65% are withheld from the shares, which is the tax owed. Cash doesn't change.
    const grant = { ...stock, total: typed({ unit: "dollars", amount: 40000 }) } as Piece;
    const what = job("TX", salary(75000), grant);
    const before = told(person, what).now;
    const { story, now } = told(person, what, { price: -40 });
    expect(takeHome(now)).toBe(takeHome(before));
    expect(story.text).toBe("That’s $230 less in stock.");
  });
  test("doesn't blame tax for a step of rounding", () => {
    // Exercise the wording independently of which amounts the allocator rounds up.
    const grant = { ...stock, total: typed({ unit: "dollars", amount: 40000 }) } as Piece;
    const what = job("TX", salary(75000), grant);
    const before = told(person, what).now;
    const { now, year } = told(person, what, { price: -40 });
    const was = { ...before, stock: before.stock + 10, cash: before.cash - 10 };
    const story = tell({
      person,
      job: what,
      year,
      now,
      period: "month",
      price: { change: -40, was },
      typed: null,
      last: null,
      next: null,
      missing: null,
    });
    expect(story.text).toBe("That’s $240 less in stock and $10 more in cash.");
  });
  test("says nothing when there's nothing odd to explain", () => {
    // Sold as it arrives, stock is all cash, so a lower price only lowers cash.
    expect(at(-40, "sellAll")).toMatch(/^That’s \$[\d,]+ less in cash\.$/);
  });
});

describe("two typed share prices that differ", () => {
  const at = (today: number, grant: number | null, state = "CA") => ({
    ...job(state, salary(150000), { ...stock, grantPrice: grant ? typed(grant) : null } as Piece),
    sharePrice: typed(today),
  });
  const last: [Added, Person, Job] = ["stock", person, job("CA", salary(150000))];

  test("say what the difference costs after tax", () => {
    const what = at(45, 80);
    const { story, now } = told(person, what, { last, isTyped: true });
    const { now: then } = told(person, at(80, 80), { last });
    const lost = [then.stock - now.stock, takeHome(then) - takeHome(now)] as const;
    expect(lost[0]).toBeGreaterThan(0);
    expect(story.title).toBe(
      `At $45 a share, you keep ${money(lost[0] + lost[1])} less a month than at $80`,
    );
    expect(story.text).toContain(`After tax, that’s ${money(lost[0])} less in stock`);
    expect(story.note).toBeNull();
    expect(told(person, at(120, 80), { last, isTyped: true }).story.title).toMatch(
      /^At \$120 a share, you keep \$[\d,]+ more a month than at \$80$/,
    );
  });
  test("say why cash moved the other way from stock", () => {
    const what = at(45, 80);
    const paidMore = { ...what, pay: [salary(250000), ...what.pay.slice(1)] };
    expect(told(person, paidMore, { last, isTyped: true }).story.text).toMatch(
      /^After tax, that’s \$[\d,]+ less in stock, but lower tax leaves \$[\d,]+ more in cash\.$/,
    );
  });
  test("say nothing when they match, one is missing, or a price is tried on top", () => {
    for (const what of [at(80, 80), at(45, null)])
      expect(told(person, what, { last, isTyped: true }).story.title).toMatch(/ in stock$/);
    expect(told(person, at(45, 80), { last, isTyped: true, price: -30 }).story.title).toMatch(
      /^With shares 30% lower/,
    );
  });
});

test("sign-on cash says how often it's paid", () => {
  const paid = (...months: number[]) =>
    whenPaid(
      job(
        "CA",
        signOn(...months.map((m) => ({ monthsAfterStart: m, percent: 100 / months.length }))),
      ),
    );
  expect(paid(0)).toBe("Paid once, not every year.");
  expect(paid(0, 12)).toBe("Paid in 2 years, not every year.");
  expect(paid(0, 6)).toBe("Paid in parts, in one year only.");
});

describe("estimates", () => {
  const listed = (what: Job) => {
    const { year } = told(person, what);
    return guesses(person, what, year);
  };
  test("one mark on a total covers its parts", () => {
    const marks = estimates(listed(job("CA", salary(150000), bonus, stock)));
    expect([...marks].sort()).toEqual(["taxes", "vesting"]);
  });
  test("living in New York City is the first guess listed, with or without stock", () => {
    for (const pay of [[salary(150000)], [salary(150000), stock]])
      expect(listed(job("NY", ...pay))[0]?.text).toBe("you live in New York City");
  });
});

test("each part's percent of the pay", () => {
  // $20,000 of bonus in $220,000 is 9%.
  const { year } = told(person, job("TX", salary(200000), bonus));
  expect(share("salary", year.flow)).toBe("91%");
  expect(share("bonus", year.flow)).toBe("9%");
  expect(share("fromSavings", year.flow)).toBeNull();
});

test("total pay leaves out money from savings, like the percents beside it", () => {
  const spender: Person = { ...person, monthlySpending: typed(12000) };
  const { year, now } = told(spender, job("TX", salary(150000)));
  expect(now.fromSavings).toBeGreaterThan(0);
  // $150,000 a year is $12,500 a month.
  expect(totalPay(now)).toBe(12500);
  expect(income(year.flow)).toBeCloseTo(150000, 0);
});

describe("an employer match and a stock purchase plan", () => {
  const match = (rate: number): Piece => ({
    kind: "employerSavings",
    id: "savings",
    match401k: {
      ratePercent: typed(rate),
      limit: typed({ unit: "percent", amount: 6 }),
      next: null,
    },
    hsaYearly: null,
  });
  const plan: Piece = {
    kind: "stockPurchasePlan",
    id: "plan",
    discountPercent: assumed(15),
    looksBack: assumed(true),
    purchaseMonths: assumed([6, 12]),
  };
  const choosing = (choices: Partial<Person["choices"]>, more: Partial<Person> = {}): Person => ({
    ...person,
    ...more,
    choices: { ...person.choices, ...choices },
  });
  const saver = choosing({ percent401k: typed(10) });
  const buyer = (whenPlanBuys: "sellAll" | "keepAll") =>
    choosing({ stockPurchasePercent: typed(10), whenPlanBuys: typed(whenPlanBuys) });

  test("total pay and every percent share one base, with nothing counted twice", () => {
    // Kept shares, a match and spending that takes money from savings, all at once.
    const who = choosing(
      {
        percent401k: typed(10),
        stockPurchasePercent: typed(10),
        whenPlanBuys: typed("keepAll"),
      },
      { monthlySpending: typed(12000) },
    );
    const { year, now } = told(who, job("TX", salary(150000), match(50), plan));
    const { flow } = year;
    expect(flow.parts.fromSavings).toBeGreaterThan(0);
    // $15,000 buys $17,647 of shares at 15% off, so $2,647 is pay. Half of 6% of $150,000 is $4,500.
    const discount = 15000 / 0.85 - 15000;
    expect(flow.parts.planShares).toBeCloseTo(15000 / 0.85, 0);
    const pay = 150000 + 4500 + discount;
    expect(income(flow)).toBeCloseTo(pay, 0);
    expect(Math.abs(totalPay(now) - pay / 12)).toBeLessThan(10);
    expect(totalPay(now)).toBe(now.salary + now.match + now.purchasePlan);
    for (const id of ["salary", "match", "purchasePlan", "matchSaved", "planShares"] as const)
      expect(share(id, flow), id).toBe(`${Math.round((flow.parts[id] / pay) * 100)}%`);
    expect(share("match", flow)).toBe(share("matchSaved", flow));
    expect(share("fromSavings", flow)).toBeNull();
  });
  test("a match is named as money they can't spend, and take-home stays the same", () => {
    const { story, now, before } = told(saver, job("TX", salary(150000), match(50)), {
      last: ["match", saver, job("TX", salary(150000))],
    });
    expect(story.title).toBe(`Your employer adds ${money(now.match)} a month to your 401(k)`);
    expect(story.text).toBe("Take-home stays the same.");
    expect(story.note).toBeNull();
    expect(now.cash).toBe(before?.cash);
  });
  test("a match that cuts after-tax savings says why take-home rose", () => {
    const who = choosing({ percent401k: typed(10), afterTax401kYearly: typed(49500) });
    const { story, now, before } = told(who, job("WA", salary(400000), match(100)), {
      last: ["match", who, job("WA", salary(400000))],
    });
    if (!before) throw new Error("nothing to compare");
    expect(story.text).toContain("uses up part of the after-tax limit");
    expect(story.note).toBe(
      `${money(takeHome(now) - takeHome(before))} more a month than without a match`,
    );
  });
  test("a plan is what's kept of the discount, or what the shares cost", () => {
    const [what, without] = [job("TX", salary(150000), plan), job("TX", salary(150000))];
    const sold = told(buyer("sellAll"), what, { last: ["stockPlan", person, without] });
    expect(sold.story.title).toMatch(/^You keep \$1\d0 of \$220 a month in stock discount$/);
    expect(sold.story.text).toBe("Sold right away, so it’s cash.");
    const kept = told(buyer("keepAll"), what, { last: ["stockPlan", person, without] });
    expect(kept.story.title).toBe("Buying $1,470 a month of stock lowers take-home by $1,250");
    expect(sold.story.note).toMatch(/^\$1\d0 more a month than without a stock plan$/);
    expect(kept.story.note).toBe("$1,250 less a month than without a stock plan");
  });
  test("with this much coming in, what they'd keep of more pay leaves out their overall percent", () => {
    const who = choosing({ percent401k: typed(10), stockPurchasePercent: typed(10) });
    const all = told(who, job("CA", salary(150000), bonus, stock, match(50), plan)).story;
    expect(all.title).toMatch(/^You’d keep \$\d+ of your next \$1,000$/);
    expect(all.text).toMatch(/^The other \$\d+ goes to tax: /);
    // Nor does it say the same amount twice.
    const last: [Added, Person, Job] = [
      "stockPlan",
      saver,
      job("CA", salary(150000), bonus, stock, match(50)),
    ];
    const added = told(who, job("CA", salary(150000), bonus, stock, match(50), plan), { last });
    expect(added.story.title).toMatch(/ in stock discount$/);
    expect(added.story.note).toBeNull();
    const less = told(who, job("CA", salary(150000), bonus, stock, match(50))).story;
    expect(less.text).toMatch(/^You keep \d+% of your .* overall\. The other/);
  });
  test("a guessed discount marks take-home when shares are sold, and one mark covers kept shares", () => {
    const marks = (whenPlanBuys: "sellAll" | "keepAll") => {
      const what = job("TX", salary(150000), plan);
      const who = buyer(whenPlanBuys);
      return [...estimates(guesses(who, what, told(who, what).year))].sort();
    };
    expect(marks("sellAll")).toEqual(["cash", "purchasePlan", "taxes"]);
    expect(marks("keepAll")).toEqual(["purchasePlan", "taxes"]);
  });
});
