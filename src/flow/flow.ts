import type { Bill } from "../math/bill";
import { calculatePay, cashFlow, type PayYear } from "../math/compensation";
import {
  type Assumption,
  type EarnedBefore,
  type EarnedPay,
  fromPay,
  fromPayTaxYear,
  type Problem,
  TAX_YEAR,
  type TwoStates,
} from "../math/fromPay";
import { monthsInto } from "../math/places";
import type { PayInput } from "../math/types";
import { addMonths, yearOf } from "../math/util";
import type { Home, IsoDate, Job, OrMax, Person, Place, Value } from "../model/pay";
import { yearsIn } from "../model/schedule";

// Turns a year of the job into parts and the money that moves between them. Values are dollars per year.
// Every screen reads this, so the diagram, the bars and the table can't disagree.

export type Kind = "cash" | "stock" | "savings" | "taxes";
type Side = "in" | "middle" | "out";

/** Every part a flow can have, in the order it's always shown. */
export const PARTS = {
  salary: { label: "Salary", kind: "cash", side: "in" },
  bonus: { label: "Bonus", kind: "cash", side: "in" },
  oneTimeCash: { label: "Sign-on cash", kind: "cash", side: "in" },
  earlierJob: { label: "Earlier job", kind: "cash", side: "in" },
  otherIncome: { label: "Other income", kind: "cash", side: "in" },
  fromSavings: { label: "From savings", kind: "cash", side: "in" },
  /** Only in a single month: what earlier paychecks set aside for the stock a plan buys in it. */
  setAside: { label: "Set aside earlier", kind: "cash", side: "in" },
  purchasePlan: { label: "Stock discount", kind: "stock", side: "in" },
  match: { label: "Employer match", kind: "savings", side: "in" },
  vesting: { label: "Stock vesting", kind: "stock", side: "in" },
  cashPay: { label: "Cash pay", kind: "cash", side: "middle" },
  taxes: { label: "Taxes", kind: "taxes", side: "middle" },
  spending: { label: "Spending", kind: "cash", side: "out" },
  cash: { label: "Take-home cash", kind: "cash", side: "out" },
  deductions: { label: "Paycheck deductions", kind: "cash", side: "out" },
  k401: { label: "401(k)", kind: "savings", side: "out" },
  matchSaved: { label: "Match in 401(k)", kind: "savings", side: "out" },
  afterTax401k: { label: "After-tax 401(k)", kind: "savings", side: "out" },
  hsa: { label: "HSA", kind: "savings", side: "out" },
  federal: { label: "Federal income tax", kind: "taxes", side: "out" },
  state: { label: "State income tax", kind: "taxes", side: "out" },
  city: { label: "New York City tax", kind: "taxes", side: "out" },
  payroll: { label: "Payroll taxes", kind: "taxes", side: "out" },
  waiting: { label: "Set aside to buy stock", kind: "stock", side: "out" },
  planShares: { label: "Shares you bought", kind: "stock", side: "out" },
  stock: { label: "Stock you keep", kind: "stock", side: "out" },
} as const satisfies Record<string, { label: string; kind: Kind; side: Side }>;

export type PartId = keyof typeof PARTS;
export const PART_IDS = Object.keys(PARTS) as PartId[];
const onSide = (side: Side) => PART_IDS.filter((id) => PARTS[id].side === side);
export const INS = onSide("in");
export const OUTS = onSide("out");
/**
 * The order amounts are rounded in, from what a share price can't change to what it can, so the first ones hold still when
 * the price moves. The match goes straight through, so it's first on both sides and comes to the same amount. Spending is
 * after savings, since it shrinks when cash runs short.
 */
const inOrder = (side: PartId[], ...first: PartId[][]): PartId[][] => [
  ...first,
  side.filter((id) => !first.flat().includes(id)),
];
const BEFORE_VESTING = INS.filter((id) => id !== "vesting");
const IN_GROUPS = inOrder(
  BEFORE_VESTING,
  ["match"],
  ["salary", "bonus", "oneTimeCash", "earlierJob", "otherIncome"],
);
export const TAXES = OUTS.filter((id) => PARTS[id].kind === "taxes");
/** The taxes are rounded as one amount, then split, so their subtotal is never more than a step off. */
const OUT_GROUPS = inOrder(
  [...OUTS.filter((id) => id !== "stock" && !TAXES.includes(id)), "taxes"],
  ["matchSaved"],
  ["deductions", "k401", "afterTax401k", "hsa"],
  ["spending"],
);

export type Link = { from: PartId; to: PartId; value: number };
export type Flow = { parts: Record<PartId, number>; links: Link[] };

/** Too small to draw: under a dollar a year. */
export const isShown = (value: number) => value > 0.5;
export const shown = (flow: Flow, ids: PartId[]) => ids.filter((id) => isShown(flow.parts[id]));
const sum = (values: number[]) => values.reduce((n, v) => n + v, 0);
/** Money that came in earlier, so it isn't pay. */
const NOT_PAY: PartId[] = ["fromSavings", "setAside"];
/** What came in, leaving out money taken from savings or set aside before. */
export const income = (flow: Flow) =>
  sum(INS.filter((id) => !NOT_PAY.includes(id)).map((id) => flow.parts[id]));

export type Year = {
  flow: Flow;
  /** What `months.ts` makes the year's 12 months from. */
  behind: { pay: PayYear; input: PayInput; monthlySpending: number };
  /** Whose tax rules it uses. */
  taxYear: number;
  /** A real year, from January to December, with pay from an earlier job. The others are years of this job. */
  isCalendar: boolean;
  assumptions: Assumption[];
  /** The rates that made up each tax. */
  bills: Bill[];
  /** The states that tax this year's pay, in order. More than one after a move, or with a home in another state. */
  places: Place[];
  /** Where they live in one state and work in another, and how the two share the tax. */
  twoStates: TwoStates[];
  /** What was partly earned in a state and paid after leaving it. */
  earnedBefore: EarnedBefore[];
  /** Pay whose date decides how much of it a state they left still taxes. It can be long after the move. */
  dateDecides: EarnedPay[];
  /** The states whose own payroll tax comes out of this year's pay. */
  payrollStates: string[];
  /** They move partway through, between places that tax differently, so the day something is paid changes its tax. */
  datesMatter: boolean;
  /** The day this year's bonus counts as paid, once there's a start date to work it out from. */
  bonusPaid: IsoDate | null;
  /**
   * Our guess at when this year's stock arrives. A date is the first of it, in a year before any arrives. Null for no
   * stock, or once they've said.
   */
  stockArrives: "yearEnd" | "along" | "after6Months" | "every3Months" | IsoDate | null;
  /** Savings the math cut because more was asked for than the rules allow. */
  limited: PartId[];
  /** In a real year, what's behind "max" there. `hsaMonths` is null without it. */
  most: { has401k: boolean; hsaMonths: number | null } | null;
  /** Stock plan money that comes back as cash, because of the yearly limit on what a plan can sell. */
  planRefund: number;
  /** After-tax savings that stay as cash because the employer match used up the yearly limit they share. */
  cutByMatch: number;
  /** Share prices behind this year's stock, before any "what if". Empty when no one entered one. */
  prices: number[];
  /** What would change if they turn out to live outside New York City. Empty once they've said. */
  cityChanges: PartId[];
};
export type Years = { ok: true; years: Year[] } | { ok: false; problems: Problem[] };

/** The calendar year this job starts in, when they earned pay at another job in it. Null when there's none to show. */
export function calendarYear(person: Person, job: Job): number | null {
  const { taxYear, amount } = person.earnedElsewhere?.value ?? {};
  const isShared = amount && taxYear === Number(job.start?.value.slice(0, 4));
  return isShared && fromPayTaxYear(person, job, taxYear).ok ? taxYear : null;
}

/** Every year of the job worth showing, after the calendar year it shares with an earlier job, if there is one. `priceChange` is a "what if": -0.2 means shares are worth 20% less. */
export function flowYears(person: Person, job: Job, priceChange = 0): Years {
  const years: Year[] = [];
  const outside = outsideTheCity(job);
  const calendar = calendarYear(person, job);
  for (let year = calendar ? 0 : 1; year <= yearCount(job); year++) {
    const isCalendar = calendar != null && year === 0;
    const translate = (what: Job) =>
      isCalendar ? fromPayTaxYear(person, what, calendar) : fromPay(person, what, year);
    const translated = translate(job);
    if (!translated.ok) return translated;
    const flowOf = ({ input, cash, yearlySpending }: typeof translated) => {
      const priced = atPrice(input, 1 + priceChange);
      const pay = calculatePay(priced);
      return { pay, priced, flow: toFlow(pay, cash, yearlySpending ?? 0) };
    };
    const { yearlySpending } = translated;
    const { pay, priced, flow } = flowOf(translated);
    const other = translated.assumptions.includes("livesInNewYorkCity") ? translate(outside) : null;
    const without = other?.ok ? flowOf(other).flow.parts : flow.parts;
    years.push({
      flow,
      behind: {
        pay,
        input: priced,
        monthlySpending: (yearlySpending ?? 0) / 12,
      },
      taxYear: isCalendar ? calendar : TAX_YEAR,
      isCalendar,
      bills: pay.taxes.audit.bills,
      payrollStates: pay.taxes.audit.payrollStates,
      assumptions: translated.assumptions,
      places: translated.places,
      twoStates: translated.twoStates,
      earnedBefore: translated.earnedBefore,
      dateDecides: translated.dateDecides,
      datesMatter: datesMatter(translated.input),
      bonusPaid: bonusPaid(job, isCalendar ? `${calendar}-01-01` : null, year),
      stockArrives: isStockGuessed(job, year < 2)
        ? stockArrives(job, translated.input, isCalendar)
        : null,
      limited: LIMITED.flatMap(([warning, id]) =>
        pay.warnings.some((w) => w.startsWith(`${warning} capped at`)) ? [id] : [],
      ),
      most: isCalendar ? mostIn(person, translated.input) : null,
      planRefund: pay.espp.refunds,
      cutByMatch: Math.min(
        pay.contributions.employer,
        Math.max(0, translated.input.retirement.mega - pay.contributions.mega),
      ),
      prices: sharePrices(job, translated.input),
      cityChanges: [...TAXES, "stock" as const].filter((id) =>
        isShown(Math.abs(flow.parts[id] - without[id])),
      ),
    });
  }
  return { ok: true, years };
}

/** Why state tax isn't in the numbers yet: no state, or one that needs their own rate. */
export type NoStateTax = "state" | "rate";
/**
 * The years of a job that may not have a state yet, or its rate. Until it does, they leave state tax out, and
 * `missing` says why. `shown` is the job behind the numbers.
 */
export function yearsSoFar(
  person: Person,
  job: Job,
  priceChange = 0,
): Years & { missing: NoStateTax | null; shown: Job } {
  const years = flowYears(person, job, priceChange);
  const isAboutState = (p: Problem) =>
    p.kind === "unsupportedState" || (p.kind === "missing" && p.what === "state");
  if (years.ok || !years.problems.every(isAboutState))
    return { ...years, missing: null, shown: job };
  const shown = { ...job, places: [NO_STATE_TAX] };
  const missing = years.problems.some((p) => p.kind === "unsupportedState") ? "rate" : "state";
  return { ...flowYears(person, shown, priceChange), missing, shown };
}
/** Texas taxes no pay and takes nothing from paychecks, which leaves federal tax only. It's never named or saved. */
const NO_STATE_TAX: Place = {
  state: { value: "TX", source: "assumed" },
  taxRatePercent: null,
  livesInNewYorkCity: null,
  start: null,
  // They can't be asked where they live before they've said where they work.
  home: {
    state: { value: "TX", source: "assumed" },
    taxRatePercent: null,
    livesInNewYorkCity: null,
    worksAtHome: null,
  },
};

/** What they'd keep of $1,000 more, and which taxes take the rest. All in steps of $10, adding up to $1,000. */
export type Next = { kept: number; federal: number; state: number; city: number; payroll: number };
/**
 * What they keep of $1,000 more in cash that year, as cash, savings or stock. `at` is 0 for year 1. Null when it can't be
 * worked out, or when they move partway through, since it would depend on which side of the move it's paid.
 */
export function keepOfNext(
  person: Person,
  job: Job,
  at: number,
  priceChange = 0,
  isCalendar = false,
): Next | null {
  const start = job.start?.value ?? "";
  const year = isCalendar ? Number(start.slice(0, 4)) : TAX_YEAR;
  const translated = isCalendar ? fromPayTaxYear(person, job, year) : fromPay(person, job, at + 1);
  if (!translated.ok) return null;
  const { input } = translated;
  // Paid as the year of the job begins, and earned then, so no state they left before has a part of it.
  const date = isCalendar ? start : `${year}-01-01`;
  if (movesDuring(input).length) return null;
  const taxesWith = (more: number) => {
    const cashPayments = [...(input.cashPayments ?? []), ...(more ? [{ date, amount: more }] : [])];
    return calculatePay(atPrice({ ...input, cashPayments }, 1 + priceChange)).taxes;
  };
  const [now, more] = [taxesWith(0), taxesWith(1000)];
  const tens = {
    federal: (more.federal - now.federal) / 10,
    state: (more.state - more.city - now.state + now.city) / 10,
    city: (more.city - now.city) / 10,
    payroll: (more.fica + more.sdi - now.fica - now.sdi) / 10,
  };
  const ids = ["federal", "state", "city", "payroll"] as const;
  const kept = Math.round((1000 - (more.total - now.total)) / 10) * 10;
  // Round each tax down, then give what's missing to the ones that lost the most.
  const next = { kept, federal: 0, state: 0, city: 0, payroll: 0 };
  let missing = (1000 - kept) / 10 - sum(ids.map((id) => Math.floor(tens[id])));
  for (const id of ids.toSorted((a, b) => (tens[b] % 1) - (tens[a] % 1)))
    next[id] = (Math.floor(tens[id]) + (missing-- > 0 ? 1 : 0)) * 10;
  return next;
}

/** Every move in this year after the job starts, as the places in `input` it leads to. */
function movesDuring({ places = [], startDate, taxYear }: PayInput) {
  const from = startDate ? monthsInto(startDate, taxYear) : 0;
  return places.filter((p) => p.from > from && p.from < 12);
}
function datesMatter(input: PayInput): boolean {
  const { places = [] } = input;
  return movesDuring(input).some((to) => {
    const from = places[places.indexOf(to) - 1];
    return (
      !!from &&
      (from.state !== to.state ||
        from.customStateRate !== to.customStateRate ||
        from.newYorkCity !== to.newYorkCity ||
        JSON.stringify(from.home) !== JSON.stringify(to.home))
    );
  });
}

/** The first of the bonus's month, the first time it comes in the year. `from` is null for a year of the job. */
function bonusPaid({ start, pay }: Job, from: IsoDate | null, jobYear: number): IsoDate | null {
  const bonus = pay.find((p) => p.kind === "bonus");
  if (!start || !bonus) return null;
  const first = from ?? addMonths(start.value, 12 * (jobYear - 1));
  const month = String(bonus.paidInMonth?.value ?? 3).padStart(2, "0");
  const date = `${first.slice(0, 4)}-${month}-01`;
  return date < first ? addMonths(date, 12) : date;
}

/**
 * The first year's stock can wait, so its cliff is a question of its own. If it waits all year, how often stock arrives only
 * matters after that year.
 */
const isStockGuessed = (job: Job, isFirstYear: boolean) =>
  job.pay.some((p) => {
    if (p.kind !== "stockGrant") return false;
    if (isFirstYear && !p.start && p.cliffMonths?.value === 12) return false;
    return !p.everyMonths || (isFirstYear && p.everyMonths.value < 12 && !p.cliffMonths);
  });
/** Only for the schedules our own questions give. A schedule of their own has dates we were told. */
function stockArrives(job: Job, { grants }: PayInput, isCalendar: boolean): Year["stockArrives"] {
  const months = grants.flatMap((g) => (g.steps ?? []).map((s) => s.elapsed));
  if (months.length) {
    if (!isCalendar && months.every((m) => m === 12)) return "yearEnd";
    // They've said how often, so what's left to guess is whether it waits.
    if (job.pay.some((p) => p.kind === "stockGrant" && p.everyMonths)) return "along";
    const isCliff = job.pay.some((p) => p.kind === "stockGrant" && p.cliffMonths?.value === 6);
    if (isCliff && Math.min(...months) === 6) return "after6Months";
    return months.every((m) => m % 3 === 0) ? "every3Months" : null;
  }
  const first = job.pay.flatMap((p) =>
    p.kind === "stockGrant" ? p.vesting.value.map((s) => s.monthsAfterStart) : [],
  );
  return isCalendar && first.length && job.start
    ? addMonths(job.start.value, Math.min(...first))
    : null;
}

function mostIn({ choices }: Person, { hsa }: PayInput): Year["most"] {
  const isMax = (choice: Value<OrMax>) => choice.value === "max";
  return {
    has401k: isMax(choices.percent401k) || isMax(choices.afterTax401kYearly),
    hsaMonths: isMax(choices.hsaYearly) ? hsa.eligibleMonths : null,
  };
}

/** The same job, with every guess about New York City turned the other way. */
const outsideTheCity = (job: Job): Job => ({
  ...job,
  places: job.places.map((p) => ({ ...outside(p), home: p.home && outside(p.home) })),
});
const outside = <T extends Place | Home>(at: T): T =>
  at.livesInNewYorkCity && at.livesInNewYorkCity.source !== "assumed"
    ? at
    : { ...at, livesInNewYorkCity: { value: false, source: "assumed" } };

/** How the math's warnings name the savings a limit can cut. */
const LIMITED: [string, PartId][] = [
  ["Traditional 401(k)", "k401"],
  ["Roth 401(k)", "k401"],
  ["Employer contribution", "matchSaved"],
  ["After-tax 401(k)", "afterTax401k"],
  ["Employee HSA", "hsa"],
];

/** The same job with every share still at its grant price. Null when today's price is no different, or either is missing. */
export function atGrantPrices(job: Job): Job | null {
  const today = job.sharePrice;
  const isMoved = job.pay.some(
    (p) => p.kind === "stockGrant" && p.grantPrice && p.grantPrice.value !== today?.value,
  );
  if (!today || !isMoved) return null;
  return {
    ...job,
    sharePrice: null,
    pay: job.pay.map((p) =>
      p.kind === "stockGrant" ? { ...p, grantPrice: p.grantPrice ?? today } : p,
    ),
  };
}

/** From the grants that vest this year, or from every grant when none do. */
function sharePrices(job: Job, { grants }: PayInput): number[] {
  if (job.sharePrice) return [job.sharePrice.value];
  const vesting = grants.filter((g) => g.steps?.length).map((g) => g.name);
  const prices = job.pay.flatMap((p) =>
    p.kind === "stockGrant" && p.grantPrice && (!vesting.length || vesting.includes(p.id))
      ? [p.grantPrice.value]
      : [],
  );
  return [...new Set(prices)].sort((a, b) => a - b);
}

/** How far the share price can be moved, in percent. */
export const PRICE_RANGE = { min: -80, max: 100 };

export type Scale = { tallest: number; longest: number };
/** The values that fill the diagram's height and the longest bar, with room for all of these years or months. */
export function scaleFor(flows: Flow[]): Scale {
  const ids = [...INS, ...OUTS, "taxes" as const];
  return {
    tallest: Math.max(...flows.map((f) => income(f) + sum(NOT_PAY.map((id) => f.parts[id])))),
    longest: Math.max(...flows.flatMap((f) => ids.map((id) => f.parts[id]))),
  };
}

/** Shares are worth this much more or less all year. The number of shares stays the same. */
function atPrice(input: PayInput, times: number): PayInput {
  const { espp } = input;
  return {
    ...input,
    grants: input.grants.map((g) => ({ ...g, vestPrice: (g.vestPrice ?? g.grantPrice) * times })),
    espp: {
      ...espp,
      offerPrice: espp.offerPrice * times,
      purchasePrice: espp.purchasePrice * times,
      salePrice: espp.salePrice * times,
    },
  };
}

// Dates count the way fromPay counts them, so the years shown and the words match its numbers.

/** Whole months into the job, rounded up. Anything earlier counts as the first day. */
function monthOfJob(job: Job, date: Value<IsoDate> | null): number {
  const start = job.start?.value;
  if (!start || !date || date.value <= start) return 0;
  const part = (from: number, to: number) =>
    Number(date.value.slice(from, to)) - Number(start.slice(from, to));
  const months = part(0, 4) * 12 + part(5, 7);
  return addMonths(start, months) < date.value ? months + 1 : months;
}
const byStart = <T extends { start: Value<IsoDate> | null }>(job: Job, items: T[]) =>
  items
    .map((item) => ({ item, from: monthOfJob(job, item.start) }))
    .sort((a, b) => a.from - b.from);

/**
 * The last year of the job its stock grant brings anything, when there are years after it to show. Null when there's no
 * grant, or it lasts as long as the years do.
 */
export function grantEndsAfter(years: Year[]): number | null {
  const last = years.findLastIndex((y) => isShown(y.flow.parts.vesting));
  if (last < 0 || last === years.length - 1) return null;
  return years[0]?.isCalendar ? last : last + 1;
}

const MOST_YEARS = 60;
/** How many years most grants cover. */
const USUAL_GRANT = 4;
/** The last year of the job in which something changes. */
export function yearCount(job: Job): number {
  const ends = job.pay.flatMap((piece) => {
    // Stock that vests on an anniversary belongs to the year just finished.
    if (piece.kind === "stockGrant") {
      const from = monthOfJob(job, piece.start);
      const last = Math.ceil(
        Math.max(0, ...piece.vesting.value.map((s) => from + s.monthsAfterStart)) / 12,
      );
      // One more year, to show pay after a grant that ends sooner than most do.
      const endsSoon = !piece.start && yearsIn(piece.vesting.value) < USUAL_GRANT;
      return [endsSoon ? last + 1 : last];
    }
    // One more year, to show it without the one-time cash.
    if (piece.kind === "oneTimeCash")
      return piece.payments.value.map((s) => Math.floor(s.monthsAfterStart / 12) + 2);
    return [];
  });
  // A raise or a move partway through a year only counts in full the year after.
  const salaries = job.pay.filter((p) => p.kind === "salary");
  const changes = [byStart(job, salaries), byStart(job, job.places)].flatMap((all) =>
    all.slice(1).map(({ from }) => Math.ceil(from / 12) + 1),
  );
  return Math.min(MOST_YEARS, Math.max(1, ...ends, ...changes));
}

export function toFlow(
  pay: PayYear,
  cash: { bonus: number; oneTimeCash: number },
  spending: number,
): Flow {
  const { taxes, contributions, espp } = pay;
  const { afterTaxCash } = cashFlow(pay);
  const bonusShare = cash.oneTimeCash > 0 ? cash.bonus / (cash.bonus + cash.oneTimeCash) : 1;
  const left = afterTaxCash - spending;

  // Shares sold to pay their own tax, and shares sold for cash.
  const sold = pay.rsuCash + pay.rsuSellToCover;
  const withheld = pay.rsuCash > 0 ? sum(pay.months.map((m) => m.rsuWithholding)) : 0;
  const stockTax = Math.min(pay.rsuSellToCover + Math.min(withheld, pay.rsuCash), taxes.total);
  const stockKept = pay.rsuGross - sold;
  const bought = espp.lots.filter((x) => yearOf(x.purchaseDate) === pay.year);
  const planShares = sum(bought.map((x) => (x.held ? x.shares * x.purchasePrice : 0)));
  // Purchase plan money that hasn't bought anything by the end of the year, beyond what was waiting when it began.
  const unspent = Math.max(0, pay.stockAssets - stockKept - planShares);
  const waitingBefore =
    sum(bought.map((x) => x.cost)) + espp.refunds + unspent - espp.contributions;
  const waiting = Math.max(0, unspent - Math.max(0, waitingBefore));

  const parts: Flow["parts"] = {
    salary: pay.salary,
    bonus: pay.bonus * bonusShare,
    oneTimeCash: pay.bonus * (1 - bonusShare),
    earlierJob: pay.earnedElsewhere,
    otherIncome: pay.income.spouse + pay.otherIncome,
    fromSavings: Math.max(0, -left),
    setAside: 0,
    // What the shares are worth beyond what was paid for them. When they're sold, the payments come straight back.
    purchasePlan: espp.proceeds + planShares + espp.refunds + waiting - espp.contributions,
    // Goes straight into the 401(k), never through cash pay. It can still leave more cash, by using up the yearly
    // limit it shares with after-tax savings. `cutByMatch` says how much.
    match: contributions.employer,
    vesting: pay.rsuGross,
    cashPay: 0,
    taxes: taxes.total,
    spending,
    cash: Math.max(0, left),
    deductions: pay.benefits,
    k401: contributions.traditional + contributions.roth,
    matchSaved: contributions.employer,
    afterTax401k: contributions.mega,
    hsa: contributions.hsa,
    federal: taxes.federal,
    state: taxes.state - taxes.city,
    city: taxes.city,
    payroll: taxes.fica + taxes.sdi,
    waiting,
    planShares,
    stock: stockKept,
  };
  return connect(parts, sold, stockTax);
}

/** Draws the links between the parts. `sold` is this year's stock turned into cash, and `stockTax` the part of it that pays tax. */
export function connect(parts: Flow["parts"], sold: number, stockTax: number): Flow {
  const { planShares } = parts;
  // The discount on shares they keep is never cash. The rest of what those shares are worth is paid from cash.
  const discountKept = Math.min(parts.purchasePlan, planShares);

  // Shares sold beyond their tax become cash. That goes to what's left over, then spending, and only
  // joins the cash pay when taxes and savings need it.
  let fromStock = sold - stockTax;
  const take = (most: number) => {
    const taken = Math.min(fromStock, most);
    fromStock -= taken;
    return taken;
  };
  const stockToCash = take(parts.cash);
  const stockToSpending = take(parts.spending);
  const stockToPay = fromStock;
  const cashIns = INS.filter((id) => PARTS[id].kind === "cash");
  const discountToPay = parts.purchasePlan - discountKept;
  parts.cashPay = sum(cashIns.map((id) => parts[id])) + discountToPay + stockToPay;

  // In the order they leave each part, top to bottom, so ribbons cross as little as possible.
  const links: Link[] = [
    ...cashIns.map((id): Link => ({ from: id, to: "cashPay", value: parts[id] })),
    { from: "purchasePlan", to: "cashPay", value: discountToPay },
    { from: "vesting", to: "cashPay", value: stockToPay },
    { from: "cashPay", to: "spending", value: parts.spending - stockToSpending },
    { from: "cashPay", to: "cash", value: parts.cash - stockToCash },
    { from: "cashPay", to: "deductions", value: parts.deductions },
    { from: "cashPay", to: "k401", value: parts.k401 },
    { from: "cashPay", to: "afterTax401k", value: parts.afterTax401k },
    { from: "cashPay", to: "hsa", value: parts.hsa },
    { from: "cashPay", to: "taxes", value: parts.taxes - stockTax },
    { from: "cashPay", to: "waiting", value: parts.waiting },
    { from: "cashPay", to: "planShares", value: planShares - discountKept },
    { from: "purchasePlan", to: "planShares", value: discountKept },
    { from: "match", to: "matchSaved", value: parts.match },
    { from: "vesting", to: "spending", value: stockToSpending },
    { from: "vesting", to: "cash", value: stockToCash },
    { from: "vesting", to: "taxes", value: stockTax },
    ...TAXES.map((id): Link => ({ from: "taxes", to: id, value: parts[id] })),
    { from: "vesting", to: "stock", value: parts.stock },
  ];
  return { parts, links };
}

/** Partway between two flows, for motion. Both have the same links in the same order, so it still balances. */
export function between(a: Flow, b: Flow, t: number): Flow {
  const mix = (x: number, y: number) => x + (y - x) * t;
  return {
    parts: Object.fromEntries(
      PART_IDS.map((id) => [id, mix(a.parts[id], b.parts[id])]),
    ) as Flow["parts"],
    links: b.links.map((l, i) => ({ ...l, value: mix(a.links[i]?.value ?? 0, l.value) })),
  };
}

/** The part, and everything before and after it. */
export function trace(flow: Flow, id: PartId): Set<PartId> {
  const found = new Set([id]);
  const walk = (at: PartId, near: "from" | "to", far: "from" | "to") => {
    for (const link of flow.links)
      if (link[near] === at && isShown(link.value) && !found.has(link[far])) {
        found.add(link[far]);
        walk(link[far], near, far);
      }
  };
  walk(id, "to", "from");
  walk(id, "from", "to");
  return found;
}

/** An average month, a whole year, or one real month. */
export type Period = "month" | "year" | "oneMonth";
/** How many months an amount in the flow is spread over, and what it's rounded to. */
export const ROUNDING: Record<Period, { months: number; unit: number }> = {
  month: { months: 12, unit: 10 },
  year: { months: 1, unit: 100 },
  oneMonth: { months: 1, unit: 10 },
};
export type Amounts = Record<PartId, number> & { total: number };
/** Cash that reaches the bank account, before any spending. Below zero when savings and taxes take more than the cash. */
export const takeHome = (a: Record<PartId, number>) => a.cash + a.spending - a.fromSavings;
/** What comes in without money taken from savings, since that isn't pay. Matches `income`, rounded. */
export const totalPay = (a: Amounts) => a.total - sum(NOT_PAY.map((id) => a[id]));

/** The rounded amounts to show. What comes in, and where it goes, each add up to the same total exactly. */
export function amounts(flow: Flow, period: Period): Amounts {
  const { months, unit } = ROUNDING[period];
  const units = (id: PartId): number => {
    if (id === "taxes") return sum(TAXES.map(units));
    return isShown(flow.parts[id]) ? flow.parts[id] / months / unit : 0;
  };
  // Round the same subtotal on both sides when all shares are kept. Only an actual
  // sale can increase the amount that leaves as something other than stock.
  const beforeVesting = sum(BEFORE_VESTING.map(units));
  const vesting = units("vesting");
  const sold = Math.max(0, vesting - units("stock"));
  const total = Math.round(beforeVesting + vesting);
  const incoming = Math.round(beforeVesting);
  const outgoing = Math.round(beforeVesting + sold);
  const out = Object.fromEntries(PART_IDS.map((id) => [id, 0])) as Amounts;
  out.total = total * unit;
  out.vesting = (total - incoming) * unit;
  out.stock = (total - outgoing) * unit;
  // Round every part down, then give what's missing to the parts that lost the most.
  const split = (whole: number, ids: PartId[]) => {
    const byLoss = ids.toSorted((a, b) => (units(b) % 1) - (units(a) % 1));
    let missing = whole - sum(byLoss.map((id) => Math.floor(units(id))));
    for (const id of byLoss) out[id] = (Math.floor(units(id)) + (missing-- > 0 ? 1 : 0)) * unit;
  };
  // Each side is rounded a group at a time, so a group's amounts depend only on it and the ones before it.
  const allocate = (groups: PartId[][], subtotal: number) => {
    let soFar = 0;
    let given = 0;
    groups.forEach((ids, i) => {
      soFar += sum(ids.map(units));
      const whole = (i === groups.length - 1 ? subtotal : Math.round(soFar)) - given;
      given += whole;
      split(whole, ids);
    });
  };
  allocate(IN_GROUPS, incoming);
  allocate(OUT_GROUPS, outgoing);
  split(out.taxes / unit, TAXES);
  // A part that's all cash pay counts as the amount shown for it.
  out.cashPay = sum(
    flow.links
      .filter((l) => l.to === "cashPay")
      .map(({ from, value }) =>
        value > 0 && Math.abs(value - flow.parts[from]) < 0.01
          ? out[from]
          : Math.round(value / months / unit) * unit,
      ),
  );
  return out;
}
