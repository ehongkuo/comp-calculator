import type {
  Home,
  IsoDate,
  Job,
  MatchStep,
  OrMax,
  Person,
  Piece,
  Place,
  Step,
} from "../model/pay";
import { payDefaults } from "./compensation";
import { savingsFor } from "./mostSaved";
import { monthsInto, overlap, payShares, placeAt, taxesPayEarnedThere } from "./places";
import { isFederalEstimate, isStateEstimate, limits } from "./taxEngine";
import { creditFrom, isTaxedOnlyAtHome } from "./twoStates";
import type { CashPayment, Espp, Grant, PayInput, VestStep, WorkPlace } from "./types";
import { addMonths, isoDate, merge, monthOf, utcDate, yearOf } from "./util";

// Turns what someone entered (src/model/pay.ts) into what the math takes in. Percents become fractions here.
//
// fromPay describes one year of the job, taxed as if it were one full calendar year. Month 1 of the job year
// lands in January and an anniversary lands on December 31, so stock that vests on it counts in the year
// just finished, and pay on it counts in the new year.
//
// fromPayTaxYear describes a real calendar year, which can start partway through and follow another job.
//
// Both turn every date into months after January 1 of the year described. It's negative for earlier dates.

/**
 * The year whose tax rules are used. California's 2027 tables aren't published and Massachusetts' are a draft, so their
 * tax is labeled an estimate.
 */
export const TAX_YEAR = 2027;

/** Something we need before we can show numbers. */
export type Problem =
  | { kind: "missing"; what: "salary" | "state" | "sharePrice" | "jobStart" }
  /** We don't have this state's tax rules, and they haven't given a rate of their own. */
  | { kind: "unsupportedState"; state: string }
  | { kind: "not100Percent"; pieceId: string }
  /** Only for a real tax year: one before the job starts, or before the first one we have rules for. */
  | { kind: "taxYear"; why: "beforeJob" | "beforeRules" };

/** Something we assumed or left out, to label wherever the numbers are shown. */
export type Assumption =
  | "age30"
  | "vestsAtGrantPrice"
  | "otherIncomeIsSpousePay"
  | "purchasedSharesSoldRightAway"
  /** The share price is the same when a stock plan period starts and ends, so looking back changes nothing. */
  | "planPriceHolds"
  | "onePurchaseAYear"
  /** More than one state taxes this year. Other household income moves with them. */
  | "splitBetweenStates"
  /** A state whose rules we don't have may still tax stock or bonuses earned there before a move. We leave it out. */
  | "leftStateStopsTaxing"
  /** Something paid after leaving a state was partly earned there, evenly from when it began to when it's paid. */
  | "earnedBeforeMove"
  /** Two states tax some of that pay, and the one they live in gives a credit for the other's tax. */
  | "taxedByTwoStates"
  /** They haven't said where they live, so it's the state they work in. */
  | "livesWhereTheyWork"
  /** They live in another state, and all the work is done in the state they work in. */
  | "worksOnlyThere"
  /** They live in another state and work for a New York office, and haven't said that they do it at home. */
  | "worksInTheOffice"
  /** They live in another state, and other household income is taxed only there. */
  | "otherIncomeTaxedAtHome"
  /** Their home state gives a credit for the other state's tax. We haven't checked every state. */
  | "homeStateGivesCredit"
  /** Their home state gives no credit for New York's tax on work done at home. We haven't checked every state. */
  | "homeStateGivesNoCredit"
  /** They live in New York and haven't said whether it's in New York City, which has its own tax. */
  | "livesInNewYorkCity"
  | "statePayrollTaxLeftOut"
  | "typedStateRate"
  /** California hasn't published this year's tax tables, so its income tax uses the last ones, raised for inflation. */
  | "californiaTaxEstimated"
  /** Massachusetts hasn't finished this year's figures, so its income tax uses a draft. */
  | "massachusettsTaxEstimated"
  /** New York's law stops before this year, so its income tax uses the last one. */
  | "newYorkTaxEstimated"
  /** The California rate withheld from bonuses and stock is 2027's. It changes what's withheld, not the tax due. */
  | "californiaWithholdingRateEstimated"
  /** 2026's New York withholding uses 2027's rates. It changes what's withheld, not the tax due. */
  | "newYorkWithholdingFrom2027"
  | "onlyFirstMatchCounted"
  /** Years of the job are full years, so pay from another job isn't in them. */
  | "payElsewhereLeftOut"
  // The rest are only for a real tax year.
  /** Pay from another job was earned in the state they lived in as the year began. */
  | "payElsewhereSameState"
  /** Nothing went into a 401(k) or HSA at the other job, which shares this year's limits. */
  | "noSavingsElsewhere"
  /** A bonus covers the 12 months before it's paid, so the first one is smaller. */
  | "bonusForMonthsWorked"
  /** The year's federal tables aren't published, so it uses the last ones, raised for inflation. */
  | "federalTaxEstimated";

/** Kinds of pay that can be earned in one state and paid in another. */
export type EarnedPay = "stock" | "stockDiscount" | "bonus" | "oneTimeCash";
/** What was partly earned in a state and paid this year after leaving it. */
export type EarnedBefore = { state: string; pay: EarnedPay[] };
/** Living in one state and working in another for some of the year, and how the two share the tax. */
export type TwoStates = {
  work: string;
  home: string;
  /** Only the home state taxes their pay, by an agreement or the other state's law. */
  taxesAlone: boolean;
  credit: "home" | "work" | "none";
  worksAtHome: boolean;
};

export type Translation =
  | {
      ok: true;
      input: PayInput;
      /** Where their pay is taxed this year, in order. More than one after a move. A rate is there only if it's used. */
      places: Place[];
      /** Each state that taxes pay earned there before a move, and which pay. */
      earnedBefore: EarnedBefore[];
      /** Where they live in one state and work in another. */
      twoStates: TwoStates[];
      /** Pay whose date decides how much of it a state they left still taxes, whenever this year it's paid. */
      dateDecides: EarnedPay[];
      /** The math has one bonus amount. This is what's in it. */
      cash: { bonus: number; oneTimeCash: number };
      yearlySpending: number | null;
      assumptions: Assumption[];
    }
  | { ok: false; problems: Problem[] };

/** States whose own tax rules we have. */
const withRules = ["CA", "NY", "MA"] as const;
const estimated = {
  CA: "californiaTaxEstimated",
  MA: "massachusettsTaxEstimated",
  NY: "newYorkTaxEstimated",
} as const;
/**
 * States with a typed rate that tax some savings going in. We found no others, and README.md has the sources and what we
 * didn't check.
 */
export const taxedSavings: Record<string, WorkPlace["customTaxes"]> = {
  NJ: "hsa",
  PA: "traditional401k",
};
const noWageTax = ["AK", "FL", "NV", "NH", "SD", "TN", "TX", "WA", "WY"];
// These take a small payroll contribution from employees that isn't in the math yet.
const payrollTaxLeftOut = ["AK", "WA"];

/** Whether a state taxes pay at all. */
export const taxesPay = (state: string) => !noWageTax.includes(state);
/** Where they live, if it's not the state they work in. */
export const homeElsewhere = (place: Place | undefined): Home | null =>
  place?.home && place.home.state.value !== place.state.value ? place.home : null;
/** Whether we need their own rate for a state, and don't have it. */
export const lacksRate = (at: Place | Home) => !rulesIn(at).hasRules && !at.taxRatePercent;
/** One state's rules for the math, and the typed rate if it uses one. */
function rulesIn({ state: { value: state }, taxRatePercent, livesInNewYorkCity }: Place | Home) {
  const own = withRules.find((s) => s === state);
  const hasRules = !!own || !taxesPay(state);
  // A state whose rules we have ignores a typed rate.
  const rate = hasRules ? null : (taxRatePercent?.value ?? null);
  return {
    hasRules,
    rate,
    math: {
      state: own ?? (hasRules ? ("none" as const) : ("custom" as const)),
      customStateRate: (rate ?? 0) / 100,
      customTaxes: hasRules ? null : (taxedSavings[state] ?? null),
      // Most people who move to New York for a job live in the city, so that's assumed until they say.
      newYorkCity: state === "NY" && (livesInNewYorkCity?.value ?? true),
    },
  };
}

/**
 * Months from the start of the job to a move, counting part of a month by its days. A move on day 11 of a 30-day month
 * has 10 of its days before it.
 */
function monthsUntil(start: string, date: string): number {
  if (date <= start) return 0;
  const through = monthsBetween(start, date);
  if (addMonths(start, through) === date) return through;
  const daysTo = (to: string) => (+utcDate(to) - +utcDate(addMonths(start, through - 1))) / 864e5;
  const part = daysTo(date) / daysTo(addMonths(start, through));
  // Stock that vests on an anniversary comes on the last day of a calendar month, so any earlier move is before it.
  const days = new Date(Date.UTC(TAX_YEAR, ((through - 1) % 12) + 1, 0)).getUTCDate();
  // Counted from a later January 1, two equal times can come out a hair apart, so this one is clearly earlier.
  return through - 1 + Math.min(part, (days - 1) / days - 1e-6);
}

/** Whole months from one date to another, rounded up, so an exact anniversary is 12 and a day later is 13. */
function monthsBetween(from: string, to: string): number {
  const whole =
    (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
    Number(to.slice(5, 7)) -
    Number(from.slice(5, 7));
  return addMonths(from, whole) < to ? whole + 1 : whole;
}

const addsTo100 = (steps: Step[]) =>
  Math.abs(steps.reduce((n, s) => n + s.percent, 0) - 100) < 0.01;

/** One year of the job, counted from its start date. */
export function fromPay(person: Person, job: Job, jobYear = 1): Translation {
  const start = job.start?.value;
  const toJanuary = 12 * (jobYear - 1);
  return translate(person, job, {
    taxYear: TAX_YEAR,
    isTaxYear: false,
    start: -toJanuary,
    // A raise partway through a month counts from the next one. A move doesn't: see `moved`.
    at: (date) => (start ? Math.max(0, monthsBetween(start, date)) : 0) - toJanuary,
    moved: (date) => (start ? monthsUntil(start, date) : 0) - toJanuary,
    paid: (months) => {
      const month = Math.floor(months) - toJanuary;
      return { month, date: firstOf(TAX_YEAR, month) };
    },
    // Stock that vests on the first day counts in the first month.
    vested: (from, months) => Math.max(1, from + toJanuary + months) - toJanuary,
    // Month 1 is the month the job starts in.
    monthOfYear: (month) => (start ? (month - monthOf(start) + 12) % 12 : month - 1),
    firstOfMonth: (month) => {
      if (!start) return month - 1;
      // Its real date in this year of the job. A leap year's February has another day, so another year's date can fall
      // on the other side of a move.
      const from = addMonths(start, toJanuary);
      const first = `${from.slice(0, 5)}${String(month).padStart(2, "0")}-01`;
      return monthsUntil(start, first < from ? addMonths(first, 12) : first) - toJanuary;
    },
  });
}

/**
 * A real calendar year: only the pay from the start date on, on its real dates, plus what they earned elsewhere that
 * year. Needs a start date.
 */
export function fromPayTaxYear(person: Person, job: Job, taxYear: number): Translation {
  const start = job.start?.value;
  if (!start) return { ok: false, problems: [{ kind: "missing", what: "jobStart" }] };
  if (taxYear < yearOf(start))
    return { ok: false, problems: [{ kind: "taxYear", why: "beforeJob" }] };
  if (taxYear < FIRST_RULES)
    return { ok: false, problems: [{ kind: "taxYear", why: "beforeRules" }] };
  const at = (date: IsoDate) => monthsInto(date < start ? start : date, taxYear);
  return translate(person, job, {
    taxYear,
    isTaxYear: true,
    start: at(start),
    at,
    // Where they lived before the job counts too. It can tax what they earned then.
    moved: (date) => monthsInto(date, taxYear),
    paid: (months) => {
      const date = addMonths(start, months);
      return { month: at(date), date };
    },
    vested: (_, months, date) => at(addMonths(date && date > start ? date : start, months)),
    monthOfYear: (month) => month - 1,
    firstOfMonth: (month) => month - 1,
  });
}

/** The first tax year whose rules we have. */
const FIRST_RULES = 2026;

/** How dates turn into months after January 1 of the year described. */
type Calendar = {
  taxYear: number;
  isTaxYear: boolean;
  /** When the job starts. */
  start: number;
  at: (date: IsoDate) => number;
  /** When they move, to the day. */
  moved: (date: IsoDate) => number;
  /** One-time cash, some months after the job starts. */
  paid: (months: number) => { month: number; date: IsoDate };
  /** Stock, some months after its grant starts. */
  vested: (grantStart: number, months: number, grantDate: IsoDate | undefined) => number;
  /** Where a month such as 3, for March, falls in the year: 0 to 11. */
  monthOfYear: (month: number) => number;
  /** When the first day of that month comes, to the day. A year of the job can start partway through a month. */
  firstOfMonth: (month: number) => number;
};

const firstOf = (year: number, month: number) => addMonths(`${year}-01-01`, month);

function translate(person: Person, job: Job, calendar: Calendar): Translation {
  const { taxYear, isTaxYear, start } = calendar;
  const problems: Problem[] = [];
  const assumptions = new Set<Assumption>();
  const need = (what: "salary" | "state" | "sharePrice" | "jobStart") => {
    if (!problems.some((p) => p.kind === "missing" && p.what === what))
      problems.push({ kind: "missing", what });
  };
  const pieces = <K extends Piece["kind"]>(kind: K) =>
    job.pay.filter((p): p is Extract<Piece, { kind: K }> => p.kind === kind);
  /** No date means the start of the job. */
  const startOf = (date: { value: IsoDate } | null, when = calendar.at) => {
    if (!date) return start;
    if (!job.start) need("jobStart");
    return when(date.value);
  };
  /** Part of the year they have the job. */
  const worked = overlap(start, 12, 0, 12) / 12;

  const salaries = pieces("salary")
    .map((s) => ({ from: startOf(s.start), yearly: s.yearly.value }))
    .sort((a, b) => a.from - b.from);
  // The first one counts from the start of the job.
  const periods = salaries.map((s, i) => ({
    yearly: s.yearly,
    from: i ? s.from : start,
    to: salaries[i + 1]?.from ?? Infinity,
  }));
  /** Salary paid between two times. */
  const salaryBetween = (from: number, to: number) =>
    periods.reduce((n, s) => n + (s.yearly / 12) * overlap(from, to, s.from, s.to), 0);
  const add = (values: number[]) => values.reduce((n, v) => n + v, 0);
  const monthly = (from: number) =>
    Array.from({ length: 12 }, (_, m) => salaryBetween(from + m, from + m + 1));
  const salary = add(monthly(0));
  if (!(salary > 0)) need("salary");

  /** Bonuses in the year, or in the one before it when `year` is -1. */
  const bonusesIn = (year: 0 | -1): CashPayment[] =>
    pieces("bonus").flatMap(({ amount: { value }, paidInMonth }) => {
      const month = calendar.firstOfMonth(paidInMonth?.value ?? 3) + 12 * year;
      // Earned over the 12 months before it's paid.
      const earnedFrom = Math.max(start, month - 12);
      const date = firstOf(taxYear, Math.floor(month));
      const share = value.unit === "percent" ? value.amount / 100 : 0;
      if (!isTaxYear) {
        const pay = share ? add(monthly(12 * year)) * share : 0;
        const amount = value.unit === "percent" ? pay : value.amount;
        return [{ date, amount, earnedFrom, paidAt: month }];
      }
      const months = Math.max(0, month - earnedFrom);
      if (months < 12 && value.amount > 0) assumptions.add("bonusForMonthsWorked");
      const amount =
        value.unit === "percent"
          ? salaryBetween(earnedFrom, month) * share
          : (value.amount * months) / 12;
      return months > 0 ? [{ date, amount, earnedFrom }] : [];
    });
  // Sign-on cash usually has to be paid back by someone who leaves early, so it's earned from the first day.
  const oneTimeCashIn = (year: 0 | -1): CashPayment[] =>
    pieces("oneTimeCash").flatMap((p) =>
      p.payments.value.flatMap((s) => {
        const { month, date } = calendar.paid(s.monthsAfterStart);
        const amount = (p.total.value * s.percent) / 100;
        return month >= 12 * year && month < 12 * year + 12
          ? [{ date, amount, earnedFrom: start, isOneTime: true }]
          : [];
      }),
    );
  for (const p of pieces("oneTimeCash"))
    if (!addsTo100(p.payments.value)) problems.push({ kind: "not100Percent", pieceId: p.id });

  /** Every grant, with the steps that vest in the year, or in the one before it when `year` is -1. */
  const grantsIn = (year: 0 | -1) =>
    pieces("stockGrant").map((g): Grant & { steps: VestStep[] } => {
      const price = job.sharePrice?.value ?? g.grantPrice?.value;
      const grantPrice = g.grantPrice?.value ?? price ?? 1;
      const { unit, amount } = g.total.value;
      if (unit === "shares" && price == null) need("sharePrice");
      const from = startOf(g.start);
      const jobStart = job.start?.value ?? "";
      const granted = g.start && g.start.value > jobStart ? g.start.value : jobStart;
      /**
       * A year of the job counts stock at the end of a month of the job. It really vests earlier when its grant starts
       * partway through one, and a move can come between the two.
       */
      const vestsAt = (months: number, counted: number) => {
        if (isTaxYear || !job.start) return undefined;
        const real = calendar.moved(addMonths(granted, months));
        return real === counted ? undefined : real;
      };
      return {
        name: g.id,
        value: unit === "shares" ? amount * grantPrice : amount,
        grantPrice,
        vestPrice: price ?? grantPrice,
        start: isTaxYear ? granted : `${taxYear - 1}-12-31`,
        months: 12,
        interval: 1,
        saleMode: saleModes[person.choices.whenSharesVest.value],
        earnedFrom: isTaxYear ? from : startOf(g.start, calendar.moved),
        steps: g.vesting.value.flatMap((s) => {
          const month = calendar.vested(from, s.monthsAfterStart, g.start?.value);
          const fraction = s.percent / 100;
          // A year of the job includes the anniversary it ends on. A tax year ends the day before January 1.
          const isIn = isTaxYear
            ? month >= 12 * year && month < 12 * year + 12
            : month > 12 * year && month <= 12 * year + 12;
          const elapsed = isTaxYear ? s.monthsAfterStart : month;
          return isIn ? [{ elapsed, fraction, vestsAt: vestsAt(s.monthsAfterStart, month) }] : [];
        }),
      };
    });
  for (const g of pieces("stockGrant"))
    if (!addsTo100(g.vesting.value)) problems.push({ kind: "not100Percent", pieceId: g.id });
  const grants = grantsIn(0);
  if (grants.length && !job.sharePrice) assumptions.add("vestsAtGrantPrice");

  const bonuses = bonusesIn(0);
  const oneTimeCash = oneTimeCashIn(0);
  const plan = purchasePlan();
  const joint = person.filing.value === "marriedJointly";
  const otherIncome = person.otherHouseholdIncome.value;
  const elsewhere = person.earnedElsewhere?.value;
  const earnedElsewhere = isTaxYear && elsewhere?.taxYear === taxYear ? elsewhere.amount : 0;
  const places = placesThisYear();

  if (problems.length) return { ok: false, problems };

  const { choices } = person;
  const savings = pieces("employerSavings");
  const matches = savings.flatMap((s) => (s.match401k ? [s.match401k] : []));
  if (matches.length > 1) assumptions.add("onlyFirstMatchCounted");
  const match = matches[0];
  const l = limits(taxYear);
  const matchedPay = Math.min(salary, l.compensation);
  /** A step of the match, as shares of the money put in and of pay. */
  const shares = (step: MatchStep | null | undefined) => {
    const { unit, amount } = step?.limit.value ?? { unit: "percent", amount: 0 };
    return {
      rate: (step?.ratePercent.value ?? 0) / 100,
      percent: unit === "percent" ? amount / 100 : amount / matchedPay,
    };
  };
  const [first, next] = [shares(match), shares(match?.next)];
  const employerHsa = add(savings.map((s) => s.hsaYearly?.value ?? 0)) * worked;
  const isFamily = choices.hsaCoverage.value === "family";
  const age = person.age?.value ?? 30;
  /** Typed amounts are for a full year, so they're cut to the months worked. */
  const part = (yearly: OrMax) => (yearly === "max" ? yearly : yearly * worked);
  const hsaMonths = 12 - Math.ceil(overlap(0, start, 0, 12));
  const saves = savingsFor({
    limits: l,
    age,
    salary,
    percent401k: choices.percent401k.value,
    afterTax: part(choices.afterTax401kYearly.value),
    hsa: part(choices.hsaYearly.value),
    isFamily,
    match: [first, next].map((m) => ({ rate: m.rate, upTo: matchedPay * m.percent })),
    employerHsa,
    hsaMonths,
  });
  const ownContribution = saves.own401k;
  const deductions = (beforeTax: boolean) =>
    pieces("deduction")
      .filter((d) => d.beforeTax.value === beforeTax)
      .reduce((n, d) => n + (d.yearly.value / 12) * worked, 0);

  if (joint && otherIncome > 0) assumptions.add("otherIncomeIsSpousePay");
  if (elsewhere && !isTaxYear) assumptions.add("payElsewhereLeftOut");
  if (earnedElsewhere > 0) {
    if (job.places.length > 1 || places.work[0]?.state !== "none")
      assumptions.add("payElsewhereSameState");
    assumptions.add("noSavingsElsewhere");
  }
  if (isFederalEstimate(taxYear)) assumptions.add("federalTaxEstimated");
  if (!person.age) assumptions.add("age30");

  // From age 50, last year's pay at this job decides whether catch-up contributions must be Roth.
  const paidLastYear =
    start < 0
      ? add(monthly(-12)) +
        add([...bonusesIn(-1), ...oneTimeCashIn(-1)].map((p) => p.amount)) +
        add(grantsIn(-1).map((g) => worthOf(g, add(g.steps.map((s) => s.fraction)))))
      : 0;

  const home = places.work[0];
  const input = merge(payDefaults(), {
    taxYear,
    age,
    // Every two weeks from January 8 is always 26 paychecks. Some calendars have 27, such as 2027 from January 1.
    firstPayday: `${taxYear}-01-08`,
    startDate: isTaxYear && start >= 0 ? job.start?.value : undefined,
    salary,
    salaries: periods,
    cashPayments: [...bonuses, ...oneTimeCash],
    earnedElsewhere,
    grants,
    places: places.work.length > 1 || home?.home ? places.work : undefined,
    tax: {
      filing: joint ? "married" : "single",
      state: home?.state ?? "none",
      customStateRate: home?.customStateRate ?? 0,
      customTaxes: home?.customTaxes ?? null,
      newYorkCity: home?.newYorkCity ?? false,
      spouseIncome: joint ? otherIncome : 0,
      otherIncome: joint ? 0 : otherIncome,
    },
    retirement: {
      traditional: choices.type401k.value === "traditional" ? ownContribution : 0,
      roth: choices.type401k.value === "roth" ? ownContribution : 0,
      megaEnabled: saves.afterTax > 0,
      mega: saves.afterTax,
      matchRate: first.rate,
      matchPercent: first.percent,
      nextMatchRate: next.rate,
      nextMatchPercent: next.percent,
      // The person's 401(k) percent is of salary.
      bonusEligible: false,
      priorYearWages: paidLastYear,
    },
    hsa: {
      coverage: isFamily ? "family" : "single",
      employee: saves.hsa,
      employer: employerHsa,
      eligibleMonths: choices.hsaYearly.value === "max" ? hsaMonths : 12,
    },
    benefits: { health: deductions(true), otherPosttax: deductions(false) },
    espp: plan,
  });
  const spending = person.monthlySpending;
  return {
    ok: true,
    input,
    places: places.taxing,
    earnedBefore: places.earnedBefore,
    twoStates: places.twoStates,
    dateDecides: places.dateDecides,
    cash: {
      bonus: add(bonuses.map((p) => p.amount)),
      oneTimeCash: add(oneTimeCash.map((p) => p.amount)),
    },
    yearlySpending: spending ? spending.value * 12 : null,
    assumptions: [...assumptions],
  };

  /** Where they live and work up to the end of this year, and which of those places tax it. */
  function placesThisYear() {
    // No date means from the start of the job, just before any other that starts that day.
    const dated = job.places
      .map((place) => ({ place, date: place.start?.value ?? job.start?.value ?? "" }))
      .sort(
        (a, b) => a.date.localeCompare(b.date) || Number(!!a.place.start) - Number(!!b.place.start),
      )
      .map(({ place }) => ({
        place,
        from: startOf(place.start, calendar.moved),
      }));
    // A year of the job has only the last place they had moved to by its start.
    const first = isTaxYear
      ? 0
      : Math.max(
          0,
          dated.findLastIndex((p) => p.from <= start),
        );
    /** Two states with the same typed rate are still two states once one gives a credit for the other's tax. */
    const needsCode = dated.some(({ place }) => homeElsewhere(place));
    const withCode = <T extends { state: WorkPlace["state"] }>(math: T, state: string) =>
      needsCode && math.state === "custom" ? { ...math, code: state } : math;
    const all = dated
      .slice(first)
      // One that lasts no time has nothing to tax.
      .filter((p, i, list) => !i || p.from < (list[i + 1]?.from ?? Infinity))
      .filter((p, i) => !i || p.from < 12)
      .map(({ place, from }) => {
        const state = place.state.value;
        const { hasRules, rate, math } = rulesIn(place);
        const elsewhere = homeElsewhere(place);
        const work: WorkPlace = { ...withCode(math, state), from };
        if (!elsewhere) return { place, hasRules, rate, work, home: null };
        const homeState = elsewhere.state.value;
        const at = rulesIn(elsewhere);
        const taxesAlone = isTaxedOnlyAtHome(state, homeState);
        const worksAtHome = state === "NY" && !!elsewhere.worksAtHome?.value;
        const credit = creditFrom(state, homeState, worksAtHome);
        const two: TwoStates = { work: state, home: homeState, taxesAlone, credit, worksAtHome };
        work.newYorkCity = false;
        work.home = { ...withCode(at.math, homeState), taxesAlone, credit, worksAtHome };
        const home = { ...elsewhere, ...at, two };
        return { place, hasRules, rate: taxesAlone ? null : rate, work, home };
      })
      // Two in a row in one state is no move.
      .filter(
        (p, i, list) =>
          p.place.state.value !== list[i - 1]?.place.state.value ||
          p.rate !== list[i - 1]?.rate ||
          JSON.stringify(p.work.home) !== JSON.stringify(list[i - 1]?.work.home) ||
          p.work.newYorkCity !== list[i - 1]?.work.newYorkCity,
      );
    const work = all.map((p) => p.work);
    const until = (i: number) => work[i + 1]?.from ?? Infinity;

    // Every payment that a state they left could still tax a part of.
    const payments = [
      ...[
        ...bonuses.map((p) => ({ ...p, kind: "bonus" as EarnedPay })),
        ...oneTimeCash.map((p) => ({ ...p, kind: "oneTimeCash" as EarnedPay })),
      ].map(({ kind, amount, date, earnedFrom, ...exact }) => {
        const paidAt = exact.paidAt ?? monthsInto(date, taxYear);
        return { kind, amount, paidAt, from: earnedFrom ?? paidAt, to: paidAt };
      }),
      ...grants.flatMap((g) =>
        g.steps.map((s) => {
          const to = isTaxYear
            ? monthsInto(addMonths(g.start, s.elapsed), taxYear)
            : (s.vestsAt ?? s.elapsed);
          // An anniversary belongs to the year just finished, so it comes before a move that day.
          const paidAt = isTaxYear ? to : to - 0.01;
          return {
            kind: "stock" as EarnedPay,
            amount: worthOf(g, s.fraction),
            paidAt,
            from: g.earnedFrom ?? to,
            to,
          };
        }),
      ),
    ].filter((p) => p.amount > 0);
    /**
     * The same for stock plan offerings. Their tax isn't withheld, and their prices don't matter here. Shares they keep
     * owe no tax until they're sold.
     */
    const offerings: typeof payments = [];
    if (plan.enabled && !plan.holdShares) {
      const began = monthsInto(plan.start ?? `${taxYear}-01-01`, taxYear);
      const period = plan.periodMonths ?? 12;
      for (let from = began; from + period <= 12.01; from += period)
        offerings.push({
          kind: "stockDiscount",
          amount: 1,
          paidAt: from + period - 0.01,
          from: Math.max(start, from),
          to: from + period,
        });
    }
    const shareOf = (i: number, p: (typeof payments)[number]) =>
      payShares(work, p.paidAt, [p.from, p.to])[i] ?? 0;
    /** Whether they have any pay while they live there this year. */
    const isHere = (i: number) =>
      until(i) > Math.max(0, start) ||
      (until(i) > 0 && otherIncome > 0) ||
      (earnedElsewhere > 0 && i === placeAt(work, 0));
    const taxing = all.flatMap((p, i) => {
      if (isHere(i)) return [p];
      // A state they left can still tax what they earned there, but where they lived then no longer matters.
      return [...payments, ...offerings].some((x) => shareOf(i, x) > 0)
        ? [{ ...p, home: null, work: { ...p.work, home: undefined } }]
        : [];
    });

    if (!all.length) need("state");
    all.forEach(({ place, hasRules, rate, home }, i) => {
      const state = place.state.value;
      if (isHere(i)) {
        if (rate != null) assumptions.add("typedStateRate");
        else if (!hasRules && !home?.two.taxesAlone)
          problems.push({ kind: "unsupportedState", state });
        if (payrollTaxLeftOut.includes(home?.two.worksAtHome ? home.two.home : state))
          assumptions.add("statePayrollTaxLeftOut");
        const livesIn = home ?? place;
        const city = livesIn.livesInNewYorkCity;
        // Whether they live in the city says which state they live in too.
        const isCityUnsure = livesIn.state.value === "NY" && (!city || city.source === "assumed");
        if (isCityUnsure) assumptions.add("livesInNewYorkCity");
        if (!place.home && (isCityUnsure || !city?.value)) assumptions.add("livesWhereTheyWork");
        if (home) livesElsewhere(home, state);
      }
      if (
        !hasRules &&
        [...payments, ...offerings].some((p) => p.from < until(i) && p.paidAt >= until(i))
      )
        assumptions.add("leftStateStopsTaxing");
    });
    // Moving in or out of New York City doesn't change the state.
    if (taxing.length > 1 && taxing.some((p) => p.work.state !== "NY"))
      assumptions.add("splitBetweenStates");
    const earnedBefore: EarnedBefore[] = [];
    for (const p of [...payments, ...offerings]) {
      const here = placeAt(work, p.paidAt);
      const home = work[here];
      all.forEach(({ place }, i) => {
        if (i === here || !(shareOf(i, p) > 0)) return;
        const state = place.state.value;
        const known = earnedBefore.find((e) => e.state === state);
        if (!known) earnedBefore.push({ state, pay: [p.kind] });
        else if (!known.pay.includes(p.kind)) known.pay.push(p.kind);
        assumptions.add("earnedBeforeMove");
        if (home && taxesPayEarnedThere(home.home ?? home)) assumptions.add("taxedByTwoStates");
      });
    }
    for (const w of taxing.flatMap((p) => [p.work, ...(p.work.home ? [p.work.home] : [])]))
      if (w.state in estimated && isStateEstimate(w.state, taxYear))
        assumptions.add(estimated[w.state as keyof typeof estimated]);
    if (taxYear < 2027 && taxing.some((p) => [p.work.state, p.work.home?.state].includes("NY")))
      assumptions.add("newYorkWithholdingFrom2027");
    const isCa = (p: (typeof all)[number]) => p.work.state === "CA";
    if (
      taxYear > 2027 &&
      taxing.some(isCa) &&
      payments.some((p) => all.some((a, i) => isCa(a) && shareOf(i, p) > 0))
    )
      assumptions.add("californiaWithholdingRateEstimated");
    // A bonus is earned over the 12 months before it's paid. In another month, it could reach back to a state they left
    // even when the one we count doesn't. Not if they've moved back by then: that state taxes all of it.
    const couldReachBack = work.some(
      (left, i) =>
        taxesPayEarnedThere(left) &&
        until(i) > start &&
        work.some((home, j) => {
          const paidFrom = Math.max(home.from, start, 0);
          return (
            j > i &&
            home.state !== left.state &&
            paidFrom < Math.min(until(j), 12) &&
            paidFrom - 12 < until(i)
          );
        }),
    );
    const dateDecides: EarnedPay[] = [
      ...(couldReachBack && bonuses.some((p) => p.amount > 0) ? (["bonus"] as const) : []),
      ...(earnedBefore.some((e) => e.pay.includes("stock")) ? (["stock"] as const) : []),
    ];
    return {
      dateDecides,
      work:
        taxing.length > 1
          ? work.map((w, i) => (isHere(i) ? w : { ...w, home: undefined }))
          : taxing.map((p) => p.work),
      taxing: taxing.flatMap(({ place, hasRules, home }): Place[] => {
        const own = hasRules ? { ...place, taxRatePercent: null } : place;
        if (!home) return [own];
        const livesIn: Place = {
          state: home.state,
          taxRatePercent: home.hasRules ? null : home.taxRatePercent,
          livesInNewYorkCity: home.livesInNewYorkCity,
          start: place.start,
          home: null,
        };
        if (home.two.taxesAlone) return [livesIn];
        return [{ ...own, livesInNewYorkCity: { value: false, source: "typed" } }, livesIn];
      }),
      earnedBefore,
      twoStates: taxing.flatMap(({ home }) => (home ? [home.two] : [])),
    };

    /** What we assumed about someone who lives in another state. */
    function livesElsewhere(home: NonNullable<(typeof all)[number]["home"]>, workState: string) {
      const { two, rate, hasRules } = home;
      if (rate != null) assumptions.add("typedStateRate");
      else if (!hasRules) problems.push({ kind: "unsupportedState", state: two.home });
      if (otherIncome > 0) assumptions.add("otherIncomeTaxedAtHome");
      if (workState === "NY" && !home.worksAtHome) assumptions.add("worksInTheOffice");
      if (two.taxesAlone || !taxesPay(workState)) return;
      if (workState !== "NY") assumptions.add("worksOnlyThere");
      if (!taxesPay(two.home)) return;
      if (two.credit === "none" && two.home !== "CA") assumptions.add("homeStateGivesNoCredit");
      if (two.credit === "home" && (!hasRules || two.worksAtHome))
        assumptions.add("homeStateGivesCredit");
    }
  }

  function purchasePlan(): Partial<Espp> {
    const plan = pieces("stockPurchasePlan")[0];
    if (!plan || !(person.choices.stockPurchasePercent.value > 0)) return { enabled: false };
    const isKept = person.choices.whenPlanBuys.value === "keepAll";
    if (!isKept) assumptions.add("purchasedSharesSoldRightAway");
    assumptions.add("planPriceHolds");
    // When no one has said, a year of the job counts them from its first month, so it ends on a purchase.
    const counts = !isTaxYear && plan.purchaseMonths.source === "assumed";
    const months = plan.purchaseMonths.value.map((m) => (counts ? m : calendar.monthOfYear(m) + 1));
    const buys = [...new Set(months)].sort((a, b) => a - b);
    const last = buys.at(-1) ?? 12;
    const gap = 12 / Math.max(1, buys.length);
    // The math needs evenly spaced purchases. Otherwise, treat the year as one purchase.
    const even = buys.every((m, i) => m === last - gap * (buys.length - 1 - i));
    if (!even) assumptions.add("onePurchaseAYear");
    const price = job.sharePrice?.value ?? 100;
    return {
      enabled: true,
      rate: person.choices.stockPurchasePercent.value / 100,
      discount: plan.discountPercent.value / 100,
      lookback: plan.looksBack.value,
      periodMonths: even ? gap : 12,
      // The first day after last year's final purchase.
      start: isoDate(new Date(utcDate(`${taxYear - 1}-01-01`).setUTCMonth(last))),
      // Nothing is set aside before the first paycheck.
      employmentStart: isTaxYear ? job.start?.value : start === 0 ? `${taxYear}-01-01` : undefined,
      holdShares: isKept,
      offerPrice: price,
      purchasePrice: price,
      salePrice: price,
      fractional: true,
    };
  }
}

/** What part of a grant is worth when it vests. */
const worthOf = (g: Grant, fraction: number) =>
  (g.value / g.grantPrice) * (g.vestPrice ?? 0) * fraction;

const saleModes = { sellForTax: "cover", sellAll: "sell", keepAll: "hold" } as const;
