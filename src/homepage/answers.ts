import { fromPay } from "../math/fromPay";
import { isTaxedOnlyAtHome } from "../math/twoStates";
import type {
  Choices,
  DollarsOrShares,
  Home,
  Job,
  OrMax,
  PayRecord,
  PercentOrDollars,
  Person,
  Piece,
  Place,
  Step,
  StockGrant,
  Value,
} from "../model/pay";
import {
  evenly,
  isWhole,
  MOST_YEARS,
  stepsFor,
  type Timing,
  type Yearly,
  yearlyIn,
  yearsIn,
} from "../model/schedule";
import { emptyRecord } from "../model/start";
import { placesWithEarlierJob } from "./earlierJob";
import {
  hasMatch,
  type MatchAndPlanAnswers,
  matchPiece,
  planChoices,
  planPiece,
  readMatchAndPlan,
  withoutMatch,
} from "./matchAndPlan";
import { answer, assumed, given, typed } from "./value";

// Turns the saved record into answers to the questions on the home page, and answers back into the record.
// `null` means not answered, or "Not sure". The record then holds our default, marked as assumed.

/** "own" is a split they gave themselves. */
export type Vesting = "even" | "later" | "front" | "own";
export type GrantYears = "1" | "2" | "3" | "4" | "5" | "6";
/** Months between one arrival and the next. */
export type StockEvery = "1" | "3" | "6" | "12";
/** Months before the first stock arrives. */
export type StockCliff = "0" | "6" | "12";
export type Paid = "first" | "split";

export type Answers = MatchAndPlanAnswers & {
  salary: number | null;
  state: string | null;
  rate: number | null;
  /** Whether they live in New York City. Only asked in New York. */
  city: "yes" | "no" | null;
  /** The state they live in. Null until they say, and then it's the one they work in. */
  home: string | null;
  /** The same as `rate` and `city`, for a home in another state. */
  homeRate: number | null;
  homeCity: "yes" | "no" | null;
  /** Whether they do the work at home. Only asked about a job in New York with a home in another state. */
  worksAtHome: "yes" | "no" | null;
  bonus: number | null;
  bonusUnit: PercentOrDollars["unit"];
  /** The month it's paid, "1" to "12". */
  bonusMonth: string | null;
  stock: number | null;
  stockUnit: DollarsOrShares["unit"];
  /** How many years the grant covers. Null for a saved schedule longer than we ask about. */
  grantYears: GrantYears | null;
  vesting: Vesting | null;
  /** The percent that arrives in each year, for a split of their own. */
  yearly: Yearly | null;
  /** How many months apart stock arrives. */
  stockEvery: StockEvery | null;
  /** How many months the first stock waits, with all that built up arriving at once. */
  stockCliff: StockCliff | null;
  price: number | null;
  grantPrice: number | null;
  sales: Choices["whenSharesVest"]["value"] | null;
  signOn: number | null;
  paid: Paid | null;
  /** Percent of salary. */
  k401: OrMax | null;
  k401Type: Choices["type401k"]["value"] | null;
  afterTax: OrMax | null;
  hsa: OrMax | null;
  hsaCovers: Choices["hsaCoverage"]["value"] | null;
  spending: number | null;
  filing: Person["filing"]["value"] | null;
  age: number | null;
};

/** The groups of questions someone can open. */
export type Form =
  | "salary"
  | "state"
  | "home"
  | "bonus"
  | "stock"
  | "stockDates"
  | "signOn"
  | "k401"
  | "match"
  | "stockPlan"
  | "hsa"
  | "prices"
  | "sales"
  | "spending"
  | "filing"
  | "age"
  /** Everything that can make more go out than comes in. */
  | "shortfall";

/** What "What else do you get?" offers, in order. Add new kinds of pay here. */
export const PIECES = [
  "bonus",
  "stock",
  "signOn",
  "k401",
  "match",
  "stockPlan",
  "hsa",
] as const satisfies Form[];
/** What to offer now: only what they haven't added, and a match only once there's something to match. */
export const offered = (a: Answers) =>
  PIECES.filter((form) => !has(form, a) && (form !== "match" || !!a.k401));

/** Whether two answers say the same thing. */
export const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/**
 * The cliff that makes a difference. Stock that arrives every 6 months already waits 6, and once a year already waits
 * a year, so one that long is the same as none.
 */
export const cliffIn = ({ stockEvery, stockCliff }: Pick<Answers, "stockEvery" | "stockCliff">) =>
  stockCliff && Number(stockCliff) <= Number(stockEvery ?? 0) ? "0" : stockCliff;
const numberIn = (chosen: string | null) => (chosen == null ? null : Number(chosen));
const answerOrNull = <T>(given: T | null, old: Value<T> | null | undefined) =>
  given == null ? null : answer(given, old, typed(given));

export const USUAL_YEARS = "4" satisfies GrantYears;
export const STOCK_EVERY = ["1", "3", "6", "12"] as const satisfies StockEvery[];
export const STOCK_CLIFF = ["0", "6", "12"] as const satisfies StockCliff[];
export const GRANT_YEARS = ["1", "2", "3", "4", "5", "6"] as const satisfies GrantYears[];
/** Splits with a name. They're only for grants of the usual length. */
export const NAMED = {
  later: [5, 15, 40, 40],
  front: [40, 30, 20, 10],
} satisfies Partial<Record<Vesting, Yearly>>;
const isNamed = (vesting: Vesting | null): vesting is keyof typeof NAMED =>
  !!vesting && vesting in NAMED;

type Arrives = Pick<Answers, "grantYears" | "vesting" | "yearly">;
/** What arrives in each year. Null when they haven't said, or what they said isn't finished. */
export function yearlyFor({ grantYears, vesting, yearly }: Arrives): Yearly | null {
  const years = Number(grantYears);
  // All of a one-year grant arrives in that year, whatever else they said.
  if (years === 1) return evenly(1);
  if (vesting === "even" && years) return evenly(years);
  if (isNamed(vesting) && grantYears === USUAL_YEARS) return NAMED[vesting];
  if (vesting === "own" && yearly?.length === years && isWhole(yearly)) return yearly;
  return null;
}
/** The answers a schedule gives. A guess still holds how many years it's for. */
function readSchedule(grant: StockGrant | undefined): Arrives {
  const schedule = grant?.vesting;
  if (!schedule) return { grantYears: USUAL_YEARS, vesting: null, yearly: null };
  const steps = schedule.value;
  const years = yearsIn(steps);
  if (years > MOST_YEARS) return { grantYears: null, vesting: null, yearly: null };
  const grantYears = String(years) as GrantYears;
  if (schedule.source === "assumed") return { grantYears, vesting: null, yearly: null };
  const vesting = (["even", "later", "front"] as const).find((name) => {
    const yearly = yearlyFor({ grantYears, vesting: name, yearly: null });
    return yearly && isSame(stepsFor(yearly, timingOf(grant)), steps);
  });
  if (vesting) return { grantYears, vesting, yearly: null };
  return { grantYears, vesting: "own", yearly: yearlyIn(steps) };
}
const timingOf = (grant: StockGrant | undefined): Timing => ({
  every: grant?.everyMonths?.value ?? null,
  cliff: grant?.cliffMonths?.value ?? null,
});
/** Leaves a schedule alone unless its answers changed, so dates of their own aren't lost. */
function writeSchedule(grant: StockGrant | undefined, a: Answers): Value<Step[]> {
  const { grantYears, vesting, yearly } = a;
  const timing: Timing = {
    every: numberIn(a.stockEvery),
    cliff: numberIn(a.stockCliff),
  };
  const old = grant?.vesting;
  const before = readSchedule(grant);
  const isSameTiming = isSame(timing, timingOf(grant));
  if (old && isSameTiming && isSame(before, { grantYears, vesting, yearly })) return old;
  const split = yearlyFor(a);
  if (split) return typed(stepsFor(split, timing));
  // Longer than we ask about, or half a split, which isn't an answer yet. The last whole one stays, and only its dates
  // can change.
  if (old && (!grantYears || (vesting === "own" && before.grantYears === grantYears))) {
    if (isSameTiming) return old;
    const was = yearlyFor({ ...before, vesting: before.vesting ?? "even" });
    return { ...old, value: stepsFor(was ?? yearlyIn(old.value), timing) };
  }
  return assumed(stepsFor(evenly(Number(grantYears ?? USUAL_YEARS)), timing));
}
/** Notes how the grant arrives over this many years, along with the last split of their own. */
function noteYears(a: Answers, before: StateAnswers): StateAnswers {
  if (!a.grantYears) return before;
  const yearly = a.yearly ?? before[a.grantYears]?.yearly ?? null;
  return { ...before, [a.grantYears]: { vesting: a.vesting, yearly } };
}
/** Another number of years. Going back to one brings back how the grant arrived then. */
export function chooseYears(
  a: Answers,
  grantYears: GrantYears,
  before: StateAnswers,
): [Arrives, StateAnswers] {
  const known = noteYears(a, before);
  // One year has nothing to ask, so it says nothing of a longer one.
  const kept = a.grantYears === "1" || isNamed(a.vesting) ? null : a.vesting;
  const { vesting = grantYears === "1" ? "even" : kept } = known[grantYears] ?? {};
  const yearly = vesting === "own" ? (known[grantYears]?.yearly ?? null) : null;
  return [{ grantYears, vesting, yearly }, known];
}
/** Another way for the grant to arrive. Going back to a split of their own brings back its percents. */
export function chooseVesting(
  a: Answers,
  vesting: Vesting | null,
  before: StateAnswers,
): [Pick<Arrives, "vesting" | "yearly">, StateAnswers] {
  const known = noteYears(a, before);
  const yearly = (a.grantYears && known[a.grantYears]?.yearly) || null;
  return [{ vesting, yearly: vesting === "own" ? yearly : null }, known];
}
/** Lets go of how a grant arrived over each number of years, once it's removed. */
export const forgetYears = (before: StateAnswers): StateAnswers =>
  Object.fromEntries(
    Object.entries(before).filter(([key]) => !GRANT_YEARS.some((years) => years === key)),
  );
export const paidSteps = (paid: Paid): Step[] =>
  paid === "split"
    ? [
        { monthsAfterStart: 0, percent: 50 },
        { monthsAfterStart: 12, percent: 50 },
      ]
    : [{ monthsAfterStart: 0, percent: 100 }];

/** Which of our patterns a schedule is. Null for a guess, or a schedule of their own. */
function patternOf<T extends string>(
  schedule: Value<Step[]> | undefined,
  patterns: readonly T[],
  steps: (pattern: T) => Step[],
): T | null {
  const list = given(schedule);
  return (list && patterns.find((p) => JSON.stringify(steps(p)) === JSON.stringify(list))) ?? null;
}
/** Leaves a schedule alone unless its answer changed, so one we have no name for isn't lost. */
function schedule<T extends string>(
  old: Value<Step[]> | undefined,
  chosen: T | null,
  patterns: readonly [T, ...T[]],
  steps: (pattern: T) => Step[],
): Value<Step[]> {
  if (old && chosen === patternOf(old, patterns, steps)) return old;
  return chosen ? typed(steps(chosen)) : assumed(steps(patterns[0]));
}
const PAID = ["first", "split"] as const;

export const newJob = (): Job => ({
  id: "job-1",
  type: assumed("offer"),
  start: null,
  places: [],
  sharePrice: null,
  pay: [],
});
const find = <K extends Piece["kind"]>(job: Job | undefined, kind: K) =>
  job?.pay.find((p): p is Extract<Piece, { kind: K }> => p.kind === kind);

const yesOrNo = (value: Value<boolean> | null | undefined) => {
  const said = given(value);
  return said == null ? null : said ? "yes" : "no";
};

export function read({ person, jobs: [job] }: PayRecord): Answers {
  const { choices } = person;
  const bonusPiece = find(job, "bonus");
  const bonus = bonusPiece?.amount.value;
  const grant = find(job, "stockGrant");
  const signOn = find(job, "oneTimeCash");
  const place = job?.places[0];
  const home = place?.home;
  return {
    salary: find(job, "salary")?.yearly.value ?? null,
    state: job?.places[0]?.state.value ?? null,
    rate: job?.places[0]?.taxRatePercent?.value ?? null,
    city: yesOrNo(place?.livesInNewYorkCity),
    home: home?.state.value ?? null,
    homeRate: home?.taxRatePercent?.value ?? null,
    homeCity: yesOrNo(home?.livesInNewYorkCity),
    worksAtHome: yesOrNo(home?.worksAtHome),
    bonus: bonus?.amount ?? null,
    bonusUnit: bonus?.unit ?? "percent",
    bonusMonth: given(bonusPiece?.paidInMonth)?.toString() ?? null,
    stock: grant?.total.value.amount ?? null,
    stockUnit: grant?.total.value.unit ?? "dollars",
    ...readSchedule(grant),
    stockEvery: STOCK_EVERY.find((n) => n === given(grant?.everyMonths)?.toString()) ?? null,
    stockCliff: STOCK_CLIFF.find((n) => n === given(grant?.cliffMonths)?.toString()) ?? null,
    price: job?.sharePrice?.value ?? null,
    grantPrice: grant?.grantPrice?.value ?? null,
    sales: given(choices.whenSharesVest),
    signOn: signOn?.total.value ?? null,
    paid: patternOf(signOn?.payments, PAID, paidSteps),
    k401: given(choices.percent401k),
    k401Type: given(choices.type401k),
    afterTax: choices.afterTax401kYearly.value || null,
    hsa: given(choices.hsaYearly),
    hsaCovers: given(choices.hsaCoverage),
    spending: person.monthlySpending?.value ?? null,
    filing: given(person.filing),
    age: person.age?.value ?? null,
    ...readMatchAndPlan(find(job, "employerSavings"), find(job, "stockPurchasePlan"), choices),
  };
}

/**
 * Where they live stays the same when the state they work in changes. What they said about a state is kept with the place
 * while they live and work there, and with their home once it's only that.
 */
function homeAfter(place: Place | undefined, state: string): Home | null {
  const home = place?.home ?? null;
  const isSameNow = home?.state.value === place?.state.value;
  const isSameNext = home?.state.value === state;
  if (!home || !place || isSameNow === isSameNext) return home;
  if (isSameNext) return { ...home, taxRatePercent: null, livesInNewYorkCity: null };
  return {
    ...home,
    taxRatePercent: place.taxRatePercent,
    livesInNewYorkCity: place.livesInNewYorkCity,
  };
}

type Owner = Exclude<Form, "prices" | "stockDates" | "shortfall">;
/** The group that saves each answer. */
export const OWNER: Record<keyof Answers, Owner> = {
  salary: "salary",
  state: "state",
  rate: "state",
  city: "state",
  home: "home",
  homeRate: "home",
  homeCity: "home",
  worksAtHome: "home",
  bonus: "bonus",
  bonusUnit: "bonus",
  bonusMonth: "bonus",
  stock: "stock",
  stockUnit: "stock",
  grantYears: "stock",
  vesting: "stock",
  yearly: "stock",
  stockEvery: "stock",
  stockCliff: "stock",
  price: "stock",
  grantPrice: "stock",
  sales: "sales",
  signOn: "signOn",
  paid: "signOn",
  k401: "k401",
  k401Type: "k401",
  afterTax: "k401",
  match: "match",
  matchLimit: "match",
  matchUnit: "match",
  isNextMatchOpen: "match",
  nextMatch: "match",
  nextMatchLimit: "match",
  plan: "stockPlan",
  planDiscount: "stockPlan",
  planShares: "stockPlan",
  hsa: "hsa",
  hsaCovers: "hsa",
  spending: "spending",
  filing: "filing",
  age: "age",
};

/**
 * The record with one group's answers changed. Answers from other groups are never touched.
 * A piece of pay or savings without an amount changes nothing. Only `remove` takes one away.
 */
export function write(record: PayRecord, form: Owner, a: Answers): PayRecord {
  const defaults = emptyRecord().person;
  const { choices } = record.person;
  const job = record.jobs[0] ?? newJob();
  const withJob = (changes: Partial<Job>): PayRecord => ({
    ...record,
    jobs: [{ ...job, ...changes }, ...record.jobs.slice(1)],
  });
  const withPerson = (changes: Partial<Person>): PayRecord => ({
    ...record,
    person: { ...record.person, ...changes },
  });
  const withChoices = (changes: Partial<Choices>) =>
    withPerson({ choices: { ...record.person.choices, ...changes } });
  /** Changes the first piece of its kind, adds one, or takes it away. */
  const withPiece = (kind: Piece["kind"], piece: Piece | null, changes: Partial<Job> = {}) => {
    const at = job.pay.findIndex((p) => p.kind === kind);
    const pay = job.pay.filter((_, i) => i !== at);
    if (piece) pay.splice(at < 0 ? pay.length : at, 0, piece);
    return withJob({ pay, ...changes });
  };

  switch (form) {
    case "salary": {
      const old = find(job, "salary") ?? { kind: "salary", id: "salary", start: null };
      return withPiece(
        "salary",
        a.salary
          ? { ...old, yearly: answer(a.salary, find(job, "salary")?.yearly, typed(a.salary)) }
          : null,
      );
    }
    case "state": {
      if (!a.state) return record;
      const isNewState = job.places[0]?.state.value !== a.state;
      const home = job.places[0]?.home;
      // Starting to work where they live, they've already said its rate and whether it's in the city.
      const known = isNewState && home?.state.value === a.state ? home : null;
      const place = {
        state: answer(a.state, job.places[0]?.state, typed(a.state)),
        taxRatePercent:
          answerOrNull(a.rate, job.places[0]?.taxRatePercent) ?? known?.taxRatePercent ?? null,
        livesInNewYorkCity: asksCity(a.state)
          ? (answerOrNull(a.city && a.city === "yes", job.places[0]?.livesInNewYorkCity) ??
            known?.livesInNewYorkCity ??
            null)
          : null,
        start: job.places[0]?.start ?? null,
        home: homeAfter(job.places[0], a.state),
      };
      // Moves and the earlier job's state are their own answers, so they stay.
      const places = isNewState ? placesWithEarlierJob(record, job) : job.places;
      return withJob({ places: [place, ...places.slice(1)] });
    }
    case "home": {
      const [place, ...others] = job.places;
      // A state that needs their rate can't be counted until there's one, so what was there before stays.
      if (!place || !a.home || (asksHomeRate(a) && a.homeRate == null)) return record;
      const old = place.home;
      const isElsewhere = livesElsewhere(a);
      const home: Home = {
        state: answer(a.home, old?.state, typed(a.home)),
        taxRatePercent: isElsewhere ? answerOrNull(a.homeRate, old?.taxRatePercent) : null,
        livesInNewYorkCity:
          isElsewhere && asksCity(a.home)
            ? answerOrNull(a.homeCity && a.homeCity === "yes", old?.livesInNewYorkCity)
            : null,
        worksAtHome: asksWhereWorkIs(a)
          ? answerOrNull(a.worksAtHome && a.worksAtHome === "yes", old?.worksAtHome)
          : null,
      };
      return withJob({ places: [{ ...place, home }, ...others] });
    }
    case "bonus": {
      if (!a.bonus) return record;
      const old = find(job, "bonus");
      const amount = { unit: a.bonusUnit, amount: a.bonus };
      return withPiece("bonus", {
        ...(old ?? { kind: "bonus", id: "bonus", paidInMonth: null }),
        amount: answer(amount, old?.amount, typed(amount)),
        paidInMonth: answerOrNull(numberIn(a.bonusMonth), old?.paidInMonth),
      });
    }
    case "stock": {
      // Shares can't be counted until there's a price, so what was there before stays.
      if (!a.stock || (a.stockUnit === "shares" && a.price == null)) return record;
      const total = { unit: a.stockUnit, amount: a.stock };
      const old = find(job, "stockGrant");
      return withPiece(
        "stockGrant",
        {
          ...(old ?? { kind: "stockGrant", id: "stock", start: null }),
          total: answer(total, old?.total, typed(total)),
          grantPrice: answerOrNull(a.grantPrice, old?.grantPrice),
          vesting: writeSchedule(old, a),
          everyMonths: answerOrNull(numberIn(a.stockEvery), old?.everyMonths),
          cliffMonths: answerOrNull(numberIn(a.stockCliff), old?.cliffMonths),
        },
        { sharePrice: answerOrNull(a.price, job.sharePrice) },
      );
    }
    case "signOn": {
      if (!a.signOn) return record;
      const old = find(job, "oneTimeCash");
      return withPiece("oneTimeCash", {
        ...(old ?? { kind: "oneTimeCash", id: "sign-on" }),
        total: answer(a.signOn, old?.total, typed(a.signOn)),
        payments: schedule(old?.payments, a.paid, PAID, paidSteps),
      });
    }
    case "k401":
      if (!hasAmount(form, a)) return record;
      return withChoices({
        percent401k:
          a.k401 == null && a.afterTax ? typed(0) : answer(a.k401, choices.percent401k, assumed(0)),
        type401k: answer(a.k401Type, choices.type401k, defaults.choices.type401k),
        afterTax401kYearly: answer(a.afterTax, choices.afterTax401kYearly, assumed(0)),
      });
    case "match": {
      const piece = matchPiece(a, find(job, "employerSavings"));
      return piece ? withPiece("employerSavings", piece) : record;
    }
    case "stockPlan":
      if (!a.plan) return record;
      return {
        ...withPiece("stockPurchasePlan", planPiece(a, find(job, "stockPurchasePlan"))),
        person: withChoices(planChoices(a, choices)).person,
      };
    case "hsa":
      if (!hasAmount(form, a)) return record;
      return withChoices({
        hsaYearly: answer(a.hsa, choices.hsaYearly, assumed(0)),
        hsaCoverage: answer(a.hsaCovers, choices.hsaCoverage, defaults.choices.hsaCoverage),
      });
    case "sales":
      return withChoices({
        whenSharesVest: answer(a.sales, choices.whenSharesVest, defaults.choices.whenSharesVest),
      });
    case "spending":
      return withPerson({
        monthlySpending: answerOrNull(a.spending || null, record.person.monthlySpending),
      });
    case "filing":
      return withPerson({ filing: answer(a.filing, record.person.filing, defaults.filing) });
    case "age":
      return withPerson({ age: answerOrNull(a.age, record.person.age) });
  }
}

/** The amount each of these needs, and the piece of the job it's kept in, if any. */
const AMOUNTS = {
  bonus: "bonus",
  stock: "stockGrant",
  signOn: "oneTimeCash",
  k401: null,
  match: "employerSavings",
  stockPlan: "stockPurchasePlan",
  hsa: null,
  spending: null,
} as const;
const isRemovable = (form: Form): form is keyof typeof AMOUNTS => form in AMOUNTS;
export const canRemove = isRemovable;
/** A bonus, grant or sign-on, which isn't there at all without its amount. */
export const isPiece = (form: string) => form === "bonus" || form === "stock" || form === "signOn";
export function remove(record: PayRecord, form: Form): PayRecord {
  if (!isRemovable(form)) return record;
  const { person } = record;
  const defaults = emptyRecord().person.choices;
  const withChoices = (changes: Partial<Choices>) => ({
    ...record,
    person: { ...person, choices: { ...person.choices, ...changes } },
  });
  if (form === "spending") return { ...record, person: { ...person, monthlySpending: null } };
  if (form === "k401")
    return withChoices({
      percent401k: defaults.percent401k,
      type401k: defaults.type401k,
      afterTax401kYearly: defaults.afterTax401kYearly,
    });
  if (form === "hsa")
    return withChoices({ hsaYearly: defaults.hsaYearly, hsaCoverage: defaults.hsaCoverage });
  const kind = AMOUNTS[form];
  const jobs = record.jobs.map((job, i) =>
    i > 0
      ? job
      : {
          ...job,
          pay: job.pay.flatMap((p) => {
            if (p !== find(job, kind)) return [p];
            return (form === "match" && withoutMatch(find(job, "employerSavings"))) || [];
          }),
          ...(form === "stock" && { sharePrice: null }),
        },
  );
  if (form === "stockPlan")
    return {
      ...withChoices({
        stockPurchasePercent: defaults.stockPurchasePercent,
        whenPlanBuys: defaults.whenPlanBuys,
      }),
      jobs,
    };
  return { ...record, jobs };
}
/** Whether there's an amount, without which the other answers in the group mean nothing. 0 counts for savings. */
function hasAmount(form: keyof typeof AMOUNTS, a: Answers): boolean {
  if (form === "k401") return a.k401 != null || a.afterTax != null;
  if (form === "match") return hasMatch(a);
  if (form === "stockPlan") return !!a.plan;
  return isPiece(form) ? !!a[form] : a[form] != null;
}

/** Puts some answers in a group back to what they were, including not being there at all. */
export function restore(record: PayRecord, form: Owner, before: Partial<Answers>): PayRecord {
  const answers = { ...read(record), ...before };
  // They hadn't said where they live, so it's our guess again.
  if (form === "home" && !answers.home)
    return {
      ...record,
      jobs: record.jobs.map((job, i) => ({
        ...job,
        places: job.places.map((place, j) => (i || j ? place : { ...place, home: null })),
      })),
    };
  const isGone = isRemovable(form) && !hasAmount(form, answers);
  return isGone ? remove(record, form) : write(record, form, answers);
}

/** Whether they've told us about this. */
export function has(form: Form, a: Answers): boolean {
  if (form === "k401") return a.k401 != null || a.afterTax != null;
  if (form === "match") return hasMatch(a);
  if (form === "stockPlan") return !!a.plan;
  if (form === "stock") return !!a.stock;
  if (form === "prices") return !!a.stock && a.stockUnit === "dollars" && a.price != null;
  if (form === "stockDates") return !!a.stock && (a.stockEvery != null || a.stockCliff != null);
  if (form === "shortfall") return false;
  if (form === "sales") return !!a.stock && a.sales != null;
  return !!a[form];
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** The bonus in the other unit, keeping what it's worth. */
export function bonusIn(unit: Answers["bonusUnit"], a: Answers): Partial<Answers> {
  if (unit === a.bonusUnit || a.bonus == null || !a.salary) return { bonusUnit: unit };
  const bonus =
    unit === "dollars"
      ? cents((a.salary * a.bonus) / 100)
      : // Not rounded, so switching back gives the same dollars.
        (a.bonus / a.salary) * 100;
  return { bonusUnit: unit, bonus };
}
/** The grant in the other unit, keeping what it was worth at grant. Blank when there's no price to work it out. */
export function stockIn(unit: Answers["stockUnit"], a: Answers): Partial<Answers> {
  if (unit === a.stockUnit) return {};
  const price = a.grantPrice ?? a.price;
  const stock =
    a.stock && price ? (unit === "dollars" ? cents(a.stock * price) : a.stock / price) : null;
  return { stockUnit: unit, stock };
}

type ByState = Pick<Answers, "rate" | "city">;
/**
 * What they said about each state, so going back to a state brings its answers back. How a grant arrives is kept the
 * same way, under its number of years.
 */
export type StateAnswers = Record<string, Partial<ByState & Arrives>>;
/** The same for the state they live in. */
export function chooseHome(
  a: Answers,
  home: string,
  before: StateAnswers,
): [Pick<Answers, "home" | "homeRate" | "homeCity">, StateAnswers] {
  const key = (state: string) => `home ${state}`;
  const known = a.home
    ? { ...before, [key(a.home)]: { rate: a.homeRate, city: a.homeCity } }
    : before;
  const { rate = null, city = null } = known[key(home)] ?? {};
  return [{ home, homeRate: rate, homeCity: city }, known];
}
/** A tax rate or a city belongs to its state, so choosing another state doesn't carry it over. */
export function chooseState(
  a: Answers,
  state: string,
  before: StateAnswers,
): [Pick<Answers, "state"> & ByState, StateAnswers] {
  const known = a.state ? { ...before, [a.state]: { rate: a.rate, city: a.city } } : before;
  const { rate = null, city = null } = known[state] ?? {};
  // Starting to work where they live, what they said about it as their home still holds.
  const isHome = a.home === state && livesElsewhere(a);
  return [
    {
      state,
      rate: isHome ? a.homeRate : rate,
      city: isHome ? a.homeCity : city,
    },
    known,
  ];
}

/** Only New York City has its own tax on pay that we count. */
export const asksCity = (state: string | null) => state === "NY";

type Lives = Pick<Answers, "state" | "home">;
/** Whether they've said they live in another state than the one they work in. */
export const livesElsewhere = ({ state, home }: Lives) => home != null && home !== state;
/** Where the work is done matters for a New York office: see src/math/twoStates.ts. */
export const asksWhereWorkIs = (a: Lives) => a.state === "NY" && livesElsewhere(a);
/** Whether we need their own rate for the state they live in. */
export const asksHomeRate = (a: Lives) => livesElsewhere(a) && needsRate(a.home);
/** The same for the state they work in, which doesn't tax them if only their home state does. */
export const asksRate = (a: Lives) =>
  needsRate(a.state) &&
  !(a.state && a.home && livesElsewhere(a) && isTaxedOnlyAtHome(a.state, a.home));
/** Whether to ask if they live in New York City, with the state they work in. */
export const asksWorkCity = (a: Lives) => asksCity(a.state) && !livesElsewhere(a);

/** Whether we need the person's own tax rate for this state, because we don't have its rules. */
export function needsRate(state: string | null): boolean {
  if (!state) return false;
  const places = [
    {
      state: typed(state),
      taxRatePercent: null,
      livesInNewYorkCity: null,
      start: null,
      home: null,
    },
  ];
  const result = fromPay(emptyRecord().person, { ...newJob(), places });
  return !result.ok && result.problems.some((p) => p.kind === "unsupportedState");
}
