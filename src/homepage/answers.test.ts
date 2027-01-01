import { describe, expect, test } from "vitest";
import { flowYears } from "../flow/flow";
import { fromPay } from "../math/fromPay";
import type { PayRecord } from "../model/pay";
import { isWhole, stepsFor, yearlyIn } from "../model/schedule";
import { emptyRecord } from "../model/start";
import { isPayRecord } from "../storage/check";
import {
  type Answers,
  bonusIn,
  chooseState,
  chooseVesting,
  chooseYears,
  forgetYears,
  GRANT_YEARS,
  has,
  NAMED,
  needsRate,
  offered,
  PIECES,
  paidSteps,
  read,
  remove,
  STOCK_EVERY,
  stockIn,
  write,
  yearlyFor,
} from "./answers";
import { basicsIn } from "./basics";
import { matchLimitIn, NO_NEXT_MATCH, withChanges, withUnit } from "./matchAndPlan";
import { checkSplit, questionsIn } from "./questions";
import { errorIn, parseNumber, readTyped } from "./typed";
import { answerText } from "./words";

// Every number here is made up.
type Owner = Parameters<typeof write>[1];
const change = (record: PayRecord, form: Owner, changes: Partial<Answers>) =>
  write(record, form, { ...read(record), ...changes });
const build = (...steps: [Owner, Partial<Answers>][]) =>
  steps.reduce((record, [form, changes]) => change(record, form, changes), emptyRecord());

const full = () =>
  build(
    ["salary", { salary: 150000 }],
    ["state", { state: "CA" }],
    ["bonus", { bonus: 12, bonusMonth: "9" }],
    ["stock", { stock: 240000, vesting: "later", stockEvery: "1", stockCliff: "0" }],
    ["stock", { price: 60, grantPrice: 40 }],
    ["sales", { sales: "sellAll" }],
    ["signOn", { signOn: 20000, paid: "split" }],
    ["k401", { k401: 8, k401Type: "roth", afterTax: 5000 }],
    ["match", { match: 50, matchLimit: 6 }],
    ["stockPlan", { plan: 10, planDiscount: 10, planShares: "keepAll" }],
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
    city: null,
    bonus: 12,
    bonusUnit: "percent",
    bonusMonth: "9",
    stock: 240000,
    stockUnit: "dollars",
    grantYears: "4",
    vesting: "later",
    yearly: null,
    stockEvery: "1",
    stockCliff: "0",
    price: 60,
    grantPrice: 40,
    sales: "sellAll",
    signOn: 20000,
    paid: "split",
    k401: 8,
    k401Type: "roth",
    afterTax: 5000,
    hsa: 3000,
    home: null,
    homeRate: null,
    homeCity: null,
    worksAtHome: null,
    hsaCovers: "family",
    spending: 4000,
    filing: "marriedJointly",
    age: 41,
    match: 50,
    matchLimit: 6,
    matchUnit: "percent",
    isNextMatchOpen: false,
    nextMatch: null,
    nextMatchLimit: null,
    plan: 10,
    planDiscount: 10,
    planShares: "keepAll",
  } satisfies Answers);
  expect(isPayRecord(record)).toBe(true);
  const [job] = record.jobs;
  expect(job && fromPay(record.person, job).ok).toBe(true);
});

test("changing one group never touches another's answers", () => {
  const before = read(full());
  const changes: [Owner, Partial<Answers>][] = [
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

test("an answer that didn't change keeps where it came from", () => {
  const record = full();
  record.person.choices.percent401k = { value: 8, source: "document" };
  const { choices } = change(record, "k401", { k401Type: "traditional" }).person;
  expect(choices.percent401k.source).toBe("document");
  expect(choices.type401k).toEqual({ value: "traditional", source: "typed" });
});

test("a missing amount never takes a piece away", () => {
  const record = full();
  expect(change(record, "stock", { stock: null, vesting: "front" })).toBe(record);
  expect(change(record, "bonus", { bonus: null })).toBe(record);
  expect(change(record, "signOn", { signOn: null, paid: null })).toBe(record);
});

describe("when stock arrives", () => {
  const start = build(["salary", { salary: 180000 }], ["state", { state: "TX" }]);
  const months = (changes: Partial<Answers>) => {
    const after = change(start, "stock", { stock: 80000, ...changes });
    const grant = after.jobs[0]?.pay.find((p) => p.kind === "stockGrant");
    return [grant?.vesting.value.map((s) => s.monthsAfterStart).slice(0, 4), grant?.vesting.source];
  };
  test("follows how often, and whether the first year waits", () => {
    expect(months({})).toEqual([[12, 15, 18, 21], "assumed"]);
    expect(months({ stockEvery: "6" })).toEqual([[12, 18, 24, 30], "assumed"]);
    expect(months({ stockCliff: "0" })).toEqual([[3, 6, 9, 12], "assumed"]);
    expect(months({ stockEvery: "1", stockCliff: "0", vesting: "even" })).toEqual([
      [1, 2, 3, 4],
      "typed",
    ]);
    expect(months({ stockEvery: "12", vesting: "later" })).toEqual([[12, 24, 36, 48], "typed"]);
  });
  test("keeps how much arrives each year, and never says more than they did", () => {
    const front = change(start, "stock", { stock: 80000, vesting: "front" });
    const often = change(front, "stock", { stockEvery: "6", stockCliff: "12" });
    expect(read(often)).toMatchObject({ vesting: "front", stockEvery: "6", stockCliff: "12" });
    expect(change(often, "stock", { stockEvery: null, stockCliff: null })).toEqual(front);
    const own = change(often, "stock", { vesting: "own", yearly: [10, 20, 30, 40] });
    expect(read(own)).toMatchObject({ yearly: [10, 20, 30, 40], stockEvery: "6" });
    expect(isPayRecord(own)).toBe(true);
  });
  test("a 6-month cliff is kept through every schedule, and read back", () => {
    for (const stockEvery of STOCK_EVERY)
      for (const grantYears of GRANT_YEARS) {
        const after = change(start, "stock", {
          ...{ stock: 80000, grantYears, vesting: "even" },
          ...{ stockEvery, stockCliff: "6" },
        });
        expect(read(after)).toMatchObject({
          ...{ grantYears, vesting: "even", stockEvery, stockCliff: "6" },
        });
        expect(isPayRecord(after)).toBe(true);
      }
    expect(months({ stockCliff: "6" })).toEqual([[6, 9, 12, 15], "assumed"]);
  });
  test("a new timing counts while a split of their own isn't finished", () => {
    for (const vesting of ["even", null] as const) {
      const even = change(start, "stock", { stock: 90000, grantYears: "3", vesting });
      const half = { vesting: "own", yearly: [50, Number.NaN, Number.NaN] } as const;
      const timed = { stockEvery: "1", stockCliff: "0" } as const;
      const after = change(even, "stock", { ...half, yearly: [...half.yearly], ...timed });
      // What they had before the split, on the new dates.
      expect(after).toEqual(change(even, "stock", timed));
    }
  });
  test("asks at most four questions at once, with the last two taking turns when it's shares", () => {
    const ask = (changes: Partial<Answers>) => {
      const a = { ...read(start), ...changes };
      return questionsIn("stock", a, a).map((q) => [q.id, q.kind === "choice" && !!q.turn]);
    };
    const four = [
      ["stock", false],
      ["vesting", false],
      ["stockEvery", false],
      ["stockCliff", false],
    ];
    expect(ask({})).toEqual(four);
    expect(ask({ stockEvery: "12" })).toEqual(four.slice(0, 3));
    expect(ask({ stockUnit: "shares" })).toEqual([
      ["stock", false],
      ["price", false],
      ["vesting", false],
      ["stockEvery", true],
      ["stockCliff", true],
    ]);
    expect(ask({ stockUnit: "shares", stockEvery: "12" })).toHaveLength(4);
    expect(ask({ stockUnit: "shares", grantYears: "1" }).some(([, turn]) => turn)).toBe(false);
  });
  test("offers only the cliffs that make a difference, and says what it assumes", () => {
    const cliff = (changes: Partial<Answers>) => {
      const a = { ...read(start), ...changes };
      const q = questionsIn("stockDates", a, a).find((one) => one.id === "stockCliff");
      if (q?.kind !== "choice") throw new Error("There's a cliff to ask about");
      const chosen = q.options.find((o) => o.value === a.stockCliff)?.name;
      return { names: q.options.map((o) => o.name), chosen, hint: q.hint };
    };
    const AT_ONCE = "What builds up by then arrives all at once.";
    expect(cliff({})).toEqual({
      names: ["None", "6 months", "1 year", "Not sure"],
      chosen: "Not sure",
      hint: `We’ll assume 1 year. ${AT_ONCE}`,
    });
    expect(cliff({ vesting: "front" }).hint).toBe("We’ll assume none.");
    const uneven = { vesting: "own", yearly: [40, 20, 20, 20] } as const;
    expect(cliff({ ...uneven, yearly: [...uneven.yearly] }).hint).toBe("We’ll assume none.");
    // Half a split isn't saved yet, so what they chose before it still decides.
    const front = { ...read(start), stock: 80000, vesting: "front" } as const;
    const half = { ...front, vesting: "own", yearly: null } as const;
    const asked = questionsIn("stockDates", half, front).find((q) => q.id === "stockCliff");
    expect(asked?.kind === "choice" && asked.hint).toBe("We’ll assume none.");
    expect(cliff({ stockCliff: "6" })).toMatchObject({ chosen: "6 months", hint: AT_ONCE });
    expect(cliff({ stockCliff: "0" }).hint).toBeUndefined();
    // One as long as the time between arrivals is the same as none, and isn't lost.
    for (const stockCliff of ["0", "6"] as const)
      expect(cliff({ stockEvery: "6", stockCliff })).toEqual({
        names: ["None", "1 year", "Not sure"],
        chosen: "None",
        hint: "Every 6 months already means a 6-month wait.",
      });
  });
  test("the list of answers says both", () => {
    const text = (stockEvery: Answers["stockEvery"], stockCliff: Answers["stockCliff"]) =>
      answerText("stockDates", { ...read(start), stockEvery, stockCliff });
    expect(text("3", "6")).toBe("Every 3 months, 6-month cliff");
    expect(text("6", "6")).toBe("Every 6 months, no cliff");
    expect(text("12", "6")).toBe("Once a year");
    expect(text(null, "12")).toBe("1-year cliff");
    expect(text("1", null)).toBe("Every month");
  });
});

test("the bonus month is saved as an answer, and 'Not sure' goes back to our guess", () => {
  const record = build(["bonus", { bonus: 10, bonusMonth: "9" }]);
  expect(record.jobs[0]?.pay[0]).toMatchObject({ paidInMonth: { value: 9, source: "typed" } });
  expect(change(record, "bonus", { bonusMonth: null }).jobs[0]?.pay[0]).toMatchObject({
    paidInMonth: null,
  });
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

describe("a grant that doesn't last four years", () => {
  const start = build(["salary", { salary: 180000 }], ["state", { state: "TX" }]);
  const stockIn = (record: PayRecord) => {
    const [job] = record.jobs;
    const result = job && flowYears(record.person, job);
    if (!result?.ok) throw new Error("no years");
    return result.years.map((y) => Math.round(y.flow.parts.vesting));
  };

  test("arrives evenly in each of its years, and then stops", () => {
    const after = change(start, "stock", { stock: 150000, grantYears: "3" });
    expect(stockIn(after)).toEqual([50000, 50000, 50000, 0]);
    // They said how long. How it's split is still our guess.
    expect(after.jobs[0]?.pay[1]).toMatchObject({ vesting: { source: "assumed" } });
    expect(read(after)).toMatchObject({ grantYears: "3", vesting: null, yearly: null });
    expect(stockIn(change(start, "stock", { stock: 60000, grantYears: "1" }))).toEqual([60000, 0]);
    const six = change(start, "stock", { stock: 60000, grantYears: "6", vesting: "even" });
    expect(stockIn(six)).toEqual(Array(6).fill(10000));
  });

  test("can have its own amount in each year", () => {
    const own = { grantYears: "3", vesting: "own", yearly: [50, 30, 20] } as const;
    const after = change(start, "stock", { stock: 150000, ...own, yearly: [...own.yearly] });
    expect(stockIn(after)).toEqual([75000, 45000, 30000, 0]);
    expect(read(after)).toMatchObject(own);
    expect(isPayRecord(after)).toBe(true);
    // Another amount keeps the split.
    expect(stockIn(change(after, "stock", { stock: 300000 }))).toEqual([150000, 90000, 60000, 0]);
    const none = change(start, "stock", { ...own, stock: 100000, yearly: [0, 100, 0] });
    expect(stockIn(none)).toEqual([0, 100000, 0, 0]);
    expect(read(none)).toMatchObject({ yearly: [0, 100, 0] });
  });

  test("a split that isn't finished doesn't change the last whole one", () => {
    const after = change(start, "stock", {
      stock: 150000,
      grantYears: "3",
      vesting: "own",
      yearly: [50, 30, 20],
    });
    expect(change(after, "stock", { yearly: [50, 30, 0] })).toEqual(after);
    const longer = change(after, "stock", chooseYears(read(after), "5", {})[0]);
    expect(stockIn(longer)).toEqual(Array(5).fill(30000));
  });

  test("another length keeps only what still means something", () => {
    const a = { ...read(start), grantYears: "4" } as const;
    const next = (...[some, years]: [Partial<Answers>, "1" | "3"]) =>
      chooseYears({ ...a, ...some }, years, {})[0];
    expect(next({ vesting: "even" }, "3")).toMatchObject({ vesting: "even" });
    expect(next({ vesting: "front" }, "3")).toMatchObject({ vesting: null });
    expect(next({}, "1")).toMatchObject({ vesting: "even" });
  });

  test("going back to a length brings back how it arrived", () => {
    const own = { grantYears: "3", vesting: "own" } as const;
    const three = { ...read(start), ...own, yearly: [50, 30, 20] };
    const [four, known] = chooseYears(three, "4", {});
    expect(four).toEqual({ grantYears: "4", vesting: "own", yearly: null });
    const later = { ...three, ...four, vesting: "later" } as const;
    const [back, both] = chooseYears(later, "3", known);
    expect(back).toEqual({ grantYears: "3", vesting: "own", yearly: [50, 30, 20] });
    const [one, all] = chooseYears({ ...later, ...back }, "1", both);
    expect(chooseYears({ ...later, ...one }, "4", all)[0].vesting).toBe("later");
    // A new grant starts over, and the states' answers stay.
    expect(forgetYears({ ...all, NJ: { rate: 6 } })).toEqual({ NJ: { rate: 6 } });
  });

  test("going back to their own split brings back its percents", () => {
    const own = { grantYears: "3", vesting: "own" } as const;
    const three = { ...read(start), ...own, yearly: [50, 30, 20] };
    const [even, known] = chooseVesting(three, "even", {});
    expect(even).toEqual({ vesting: "even", yearly: null });
    const now = { ...three, ...even };
    expect(chooseVesting(now, "own", known)[0].yearly).toEqual([50, 30, 20]);
    // Even by way of another length, which has none of its own.
    const [five, both] = chooseYears(now, "5", known);
    expect(chooseVesting({ ...now, ...five }, "own", both)[0].yearly).toBeNull();
    const [back, all] = chooseYears({ ...now, ...five }, "3", both);
    expect(back).toEqual({ grantYears: "3", vesting: "even", yearly: null });
    expect(chooseVesting({ ...now, ...back }, "own", all)[0].yearly).toEqual([50, 30, 20]);
  });

  test("all of a one-year grant arrives in that year, so it's never a guess", () => {
    const record = change(start, "stock", { stock: 60000, grantYears: "1", vesting: null });
    const grant = record.jobs[0]?.pay.find((p) => p.kind === "stockGrant");
    expect(grant?.vesting.source).toBe("typed");
    expect(stockIn(record)).toEqual([60000, 0]);
  });

  test("each year's percent is checked against the whole", () => {
    expect(checkSplit(["50", "30", "20%"])).toMatchObject({ isDone: true, yearly: [50, 30, 20] });
    // Thirds never quite add up when they're written out.
    const thirds = checkSplit(["33.3", "33.3", "33.3"]);
    expect(thirds).toMatchObject({ isDone: true, yearly: [33.3, 33.3, 33.4] });
    expect(checkSplit(["50", "", ""])).toMatchObject({
      isDone: false,
      isBad: [false, true, true],
      yearly: [50, NaN, NaN],
      text: "50% left to place, so the years add up to 100%.",
    });
    expect(checkSplit(["60", "30", "20"]).text).toMatch(/10% over/);
    expect(checkSplit(["lots", "", ""])).toMatchObject({ isBad: [true, false, false] });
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
  for (const grantYears of GRANT_YEARS)
    for (const vesting of ["even", "later", "front"] as const) {
      const yearly = yearlyFor({ grantYears, vesting, yearly: null });
      // A named split means something only over four years, and one year has nothing to split.
      const isKnown = vesting === "even" || grantYears === "4" || grantYears === "1";
      expect(yearly?.length ?? 0).toBe(isKnown ? +grantYears : 0);
      if (yearly) expect(isWhole(yearlyIn(stepsFor(yearly)))).toBe(true);
    }
  for (const paid of ["first", "split"] as const)
    expect(paidSteps(paid).reduce((n, s) => n + s.percent, 0)).toBe(100);
  const yearly = yearlyIn(stepsFor(NAMED.later));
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
  test("switching back gives the same dollars", () => {
    const b = { ...a, salary: 187000, bonusUnit: "dollars", bonus: 15000 } as const;
    expect(bonusIn("dollars", { ...b, ...bonusIn("percent", b) }).bonus).toBe(15000);
    const s = { ...a, stock: 200000, price: 70, grantPrice: null };
    expect(stockIn("dollars", { ...s, ...stockIn("shares", s) }).stock).toBe(200000);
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
    expect(["CA", "NY", "MA", "TX", "WA"].map(needsRate)).toEqual(Array(5).fill(false));
    expect(["OH", "OR", "NJ"].map(needsRate)).toEqual([true, true, true]);
    expect(needsRate(null)).toBe(false);
  });
  test("a rate stays with its state", () => {
    const start = { ...read(full()), state: "OR", rate: 6 };
    const [jersey, known] = chooseState(start, "NJ", {});
    expect(jersey).toEqual({ state: "NJ", rate: null, city: null });
    expect(chooseState({ ...start, ...jersey }, "OR", known)[0]).toMatchObject({
      state: "OR",
      rate: 6,
    });
  });
  test("so does the answer about New York City", () => {
    const start = { ...read(full()), state: "NY", city: "no" as const };
    const [texas, known] = chooseState(start, "TX", {});
    expect(texas.city).toBeNull();
    expect(chooseState({ ...start, ...texas }, "NY", known)[0].city).toBe("no");
  });
  test("New York City is asked about in New York only, and saved with the state", () => {
    const asked = (state: string) => basicsIn({ ...read(full()), state }).map((q) => q.id);
    expect(asked("NY")).toEqual(["salary", "state", "city"]);
    for (const state of ["CA", "MA", "TX"]) expect(asked(state)).toEqual(["salary", "state"]);
    expect(asked("NJ")).toEqual(["salary", "state", "rate"]);

    const lives = (record: PayRecord) => record.jobs[0]?.places[0]?.livesInNewYorkCity;
    const york = change(full(), "state", { state: "NY" });
    expect(lives(york)).toBeNull();
    const no = change(york, "state", { city: "no" });
    expect(lives(no)).toEqual({ value: false, source: "typed" });
    expect(read(no).city).toBe("no");
    expect(lives(change(no, "state", { city: null }))).toBeNull();
    expect(lives(change(no, "state", { state: "MA" }))).toBeNull();
  });
});

describe("questions", () => {
  test("never more than four at once", () => {
    const forms = ["salary", "state", "stock", "k401", "prices", "signOn", "hsa"] as const;
    for (const form of forms) {
      const a = { ...read(full()), state: "NY", stockUnit: "shares" } as const;
      const asked = questionsIn(form, a, read(full()));
      // Of the ones that take turns, one shows.
      const turns = asked.filter((q) => q.kind === "choice" && q.turn).length;
      expect(asked.length - Math.max(0, turns - 1), form).toBeLessThanOrEqual(4);
    }
  });
  test("the first questions are three at most", () => {
    for (const state of ["CA", "NJ", "NY"])
      expect(basicsIn({ ...read(full()), state }).length).toBeLessThanOrEqual(3);
  });
  test("numbers can be written the way people write them", () => {
    expect(
      ["150,000", "$150k", "1.5m", " 12 % ", ".5", "1.525m", "180 000"].map(parseNumber),
    ).toEqual([150000, 150000, 1500000, 12, 0.5, 1525000, 180000]);
    for (const text of ["abc", "-5", "1e5", "", "5 5x", "180.000,50", "180.000", "1,50", "."])
      expect(parseNumber(text)).toBeNaN();
  });
  test("a share price or a piece of pay can't be 0", () => {
    const answers = read(full());
    for (const [form, id] of [
      ["prices", "price"],
      ["prices", "grantPrice"],
      ["stock", "stock"],
      ["bonus", "bonus"],
    ] as const) {
      const q = questionsIn(form, answers, answers).find((x) => x.id === id);
      if (q?.kind !== "number") throw new Error(`${id} is a number`);
      expect(errorIn(q, "0"), id).toMatch(/above \$0|more than 0/);
    }
  });
  test("a typed symbol says which unit it is", () => {
    const answers = read(full());
    const bonus = (unit: "percent" | "dollars") => {
      const [q] = questionsIn("bonus", { ...answers, bonusUnit: unit }, answers);
      if (q?.kind !== "number") throw new Error("A bonus is a number");
      return q;
    };
    expect(readTyped(bonus("dollars"), "15%")).toEqual({ n: 15, unit: "percent" });
    expect(readTyped(bonus("percent"), "$400")).toEqual({ n: 400, unit: "dollars" });
    expect(readTyped(bonus("percent"), "15%")).toEqual({ n: 15 });
    expect(readTyped(bonus("percent"), "$15%").n).toBeNaN();
    expect(errorIn(bonus("percent"), "15000")).toBe(
      "Enter 500% or less, or switch to $ for dollars.",
    );
    const [k401] = questionsIn("k401", answers, answers);
    if (k401?.kind !== "number") throw new Error("A 401(k) percent is a number");
    expect(errorIn(k401, "$500")).toContain("Enter a number");
  });
  test("errors say how to fix it", () => {
    const [salary] = questionsIn("salary", read(full()), read(full()));
    if (salary?.kind !== "number") throw new Error("Salary is a number");
    expect(errorIn(salary, "0")).toContain("above $0");
    expect(errorIn(salary, "")).toContain("above $0");
    expect(errorIn(salary, "lots")).toBe("Enter a number, like 150,000 or 150k.");
    expect(errorIn(salary, "99m")).toBe("Enter 10,000,000 or less.");
    expect(errorIn(salary, "120k")).toBeNull();
  });
});

test("changing the first state keeps any moves", () => {
  const record = full();
  const [job] = record.jobs;
  if (!job) throw new Error("A full record has a job");
  const at = (state: string, start: string | null) => ({
    state: { value: state, source: "typed" as const },
    taxRatePercent: null,
    home: null,
    livesInNewYorkCity: null,
    start: start ? { value: start, source: "typed" as const } : null,
  });
  const places = [at("CA", null), at("OR", "2027-07-01")];
  const moved = { ...record, jobs: [{ ...job, places }] };
  // Answering again with the same state changes nothing.
  expect(change(moved, "state", { state: "CA" }).jobs[0]?.places).toEqual(places);
  expect(change(moved, "state", { state: "TX", rate: null }).jobs[0]?.places).toEqual([
    at("TX", null),
    places[1],
  ]);
});

test("from savings asks about whatever can cause it, four at most", () => {
  const asks = (some: Partial<Answers>) => {
    const answers = {
      ...read(full()),
      k401: null,
      afterTax: null,
      hsa: null,
      stock: null,
      plan: null,
      ...some,
    };
    return questionsIn("shortfall", answers, answers).map((q) => q.id);
  };
  expect(asks({})).toEqual(["spending"]);
  expect(asks({ afterTax: 5000, hsa: 3000 })).toEqual(["afterTax", "hsa", "spending"]);
  // Money for stock plan shares only goes out when they're kept.
  expect(asks({ plan: 10 })).toEqual(["plan", "spending"]);
  expect(asks({ plan: 10, planShares: null })).toEqual(["spending"]);
  expect(asks({ k401: 8, afterTax: 5000, hsa: 3000, stock: 9000 })).toEqual([
    "k401",
    "afterTax",
    "sales",
    "spending",
  ]);
});

describe("the 401(k) match and the stock purchase plan", () => {
  const paid = () => build(["salary", { salary: 150000 }], ["state", { state: "TX" }]);
  const pieces = (record: PayRecord) => record.jobs[0]?.pay.map((p) => p.kind);
  test("a match is offered once there's a 401(k) to match", () => {
    expect(offered(read(paid()))).not.toContain("match");
    expect(offered(read(paid()))).toContain("stockPlan");
    expect(offered(read(change(paid(), "k401", { k401: 5 })))).toContain("match");
    expect(offered(read(full()))).toEqual([]);
  });
  test("a match waits for both of its amounts", () => {
    expect(change(paid(), "match", { match: 50 })).toEqual(paid());
    expect(change(paid(), "match", { matchLimit: 6 })).toEqual(paid());
    const both = change(paid(), "match", { match: 50, matchLimit: 6 });
    expect(pieces(both)).toEqual(["salary", "employerSavings"]);
    expect(isPayRecord(both)).toBe(true);
  });
  test("a limit is worth the same in percent and dollars", () => {
    const before = { ...read(full()), match: 50, matchLimit: 6 };
    const dollars = { ...before, ...matchLimitIn("dollars", before) };
    expect(dollars).toMatchObject({ matchUnit: "dollars", matchLimit: 9000 });
    expect(matchLimitIn("percent", dollars).matchLimit).toBeCloseTo(6, 9);
  });
  test("a second step waits for both of its amounts, and can be taken away", () => {
    const one = change(paid(), "match", { match: 100, matchLimit: 3 });
    expect(change(one, "match", { isNextMatchOpen: true, nextMatch: 50 })).toEqual(one);
    const two = change(one, "match", { isNextMatchOpen: true, nextMatch: 50, nextMatchLimit: 2 });
    expect(isPayRecord(two)).toBe(true);
    expect(read(two)).toMatchObject({ isNextMatchOpen: true, nextMatch: 50, nextMatchLimit: 2 });
    expect(answerText("match", read(two))).toBe("100% up to 3%, then 50% of the next 2%");
    expect(change(two, "match", NO_NEXT_MATCH)).toEqual(one);
    // Changing the first step leaves the second alone.
    expect(read(change(two, "match", { match: 75 }))).toMatchObject({ nextMatch: 50 });
  });
  test("both limits change unit together", () => {
    const before = { ...read(full()), matchLimit: 3, isNextMatchOpen: true, nextMatchLimit: 2 };
    const dollars = { ...before, ...matchLimitIn("dollars", before) };
    expect(dollars).toMatchObject({ matchLimit: 4500, nextMatchLimit: 3000 });
    expect(matchLimitIn("percent", dollars).nextMatchLimit).toBeCloseTo(2, 9);
  });
  test("a change to one limit moves the other to its unit", () => {
    const a = { ...read(full()), salary: 100000, matchLimit: 3, nextMatchLimit: 2 };
    const typed = withChanges(a, { matchUnit: "dollars", matchLimit: 4000 });
    expect(typed).toMatchObject({ matchLimit: 4000, nextMatchLimit: 2000 });
    const next = withChanges(a, { matchUnit: "dollars", nextMatchLimit: 1000 });
    expect(next).toMatchObject({ matchLimit: 3000, nextMatchLimit: 1000 });
    expect(withChanges(a, { matchUnit: "percent", matchLimit: 4 }).nextMatchLimit).toBe(2);
    expect(withChanges(a, { match: 75 })).toEqual({ ...a, match: 75 });
    // With no salary there's nothing to work it out from.
    expect(withChanges({ ...a, salary: null }, { matchUnit: "dollars" }).matchLimit).toBeNull();
    expect(withUnit({ nextMatchLimit: 2 }, "percent").matchUnit).toBe("percent");
    expect(withUnit({ match: 50 }, "percent")).toEqual({ match: 50 });
  });
  test("removing the match keeps what the employer puts in an HSA", () => {
    const record = full();
    const withHsa = {
      ...record,
      jobs: record.jobs.map((job) => ({
        ...job,
        pay: job.pay.map((p) =>
          p.kind === "employerSavings"
            ? { ...p, hsaYearly: { value: 500, source: "document" as const } }
            : p,
        ),
      })),
    };
    const after = remove(withHsa, "match");
    expect(has("match", read(after))).toBe(false);
    expect(after.jobs[0]?.pay.find((p) => p.kind === "employerSavings")).toMatchObject({
      match401k: null,
      hsaYearly: { value: 500 },
    });
    expect(pieces(remove(full(), "match"))).not.toContain("employerSavings");
  });
  test("a plan with only a percent assumes the rest, and removing it leaves nothing behind", () => {
    const record = change(paid(), "stockPlan", { plan: 10 });
    expect(record.jobs[0]?.pay.at(-1)).toMatchObject({
      kind: "stockPurchasePlan",
      discountPercent: { value: 15, source: "assumed" },
    });
    expect(record.person.choices.whenPlanBuys).toEqual({ value: "sellAll", source: "assumed" });
    expect(isPayRecord(record)).toBe(true);
    expect(remove(change(record, "stockPlan", { planShares: "keepAll" }), "stockPlan")).toEqual(
      paid(),
    );
  });
});
