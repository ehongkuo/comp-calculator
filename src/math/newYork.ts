import { type Bill, bracketLines } from "./bill";
import { bracketRows, brackets } from "./brackets";
import { positive } from "./util";

// New York State and New York City. Sources and tax years are in README.md.

type Filing = "single" | "married";
/** From this New York income, the lower brackets are taken back. */
const RECAPTURE_START = 107650;
const RECAPTURE_WIDTH = 50000;
/** Above this income, all of it is taxed at the top rate. */
const FLAT_FROM = 25000000;
const TOP_RATE = 0.109;

const standardDeduction = { single: 8000, married: 16050 };

const stateEnds = {
  single: [8500, 11700, 13900, 80650, 215400, 1077550, 5000000, 25000000],
  married: [17150, 23600, 27900, 161550, 323200, 2155350, 5000000, 25000000],
};
/** Each step takes back `more` as income goes from `from` to $50,000 past it, on top of `before`. */
type Step = { from: number; before: number; more: number };
type StateYear = {
  rates: number[];
  /** Tax at the start of each bracket, in whole dollars as the law has it. */
  bases: { [F in Filing]: number[] };
  /** Taxable income up to `upTo` is taxed at one flat rate in the end. */
  first: { [F in Filing]: { upTo: number; rate: number } };
  steps: { [F in Filing]: Step[] };
};
const state2026: StateYear = {
  rates: [0.039, 0.044, 0.0515, 0.054, 0.059, 0.0685, 0.0965, 0.103, TOP_RATE],
  bases: {
    single: [0, 332, 473, 586, 4191, 12141, 71198, 449714, 2509714],
    married: [0, 669, 953, 1174, 8391, 17928, 143430, 417939, 2477939],
  },
  first: { single: { upTo: 215400, rate: 0.059 }, married: { upTo: 161550, rate: 0.054 } },
  steps: {
    single: [
      { from: 215400, before: 567, more: 2047 },
      { from: 1077550, before: 2614, more: 30172 },
      { from: 5000000, before: 32786, more: 32500 },
    ],
    married: [
      { from: 161550, before: 333, more: 807 },
      { from: 323200, before: 1140, more: 3071 },
      { from: 2155350, before: 4211, more: 60350 },
      { from: 5000000, before: 64561, more: 32500 },
    ],
  },
};
const state2027: StateYear = {
  rates: [0.038, 0.043, 0.0505, 0.053, 0.058, 0.0685, 0.0965, 0.103, TOP_RATE],
  bases: {
    single: [0, 323, 461, 572, 4110, 11926, 70983, 449499, 2509499],
    married: [0, 652, 929, 1146, 8229, 17605, 143107, 417616, 2477616],
  },
  first: { single: { upTo: 215400, rate: 0.058 }, married: { upTo: 161550, rate: 0.053 } },
  steps: {
    single: [
      { from: 215400, before: 568, more: 2261 },
      { from: 1077550, before: 2829, more: 30172 },
      { from: 5000000, before: 33001, more: 32500 },
    ],
    married: [
      { from: 161550, before: 333, more: 808 },
      { from: 323200, before: 1141, more: 3393 },
      { from: 2155350, before: 4534, more: 60350 },
      { from: 5000000, before: 64884, more: 32500 },
    ],
  },
};
const stateFor = (year: number) => (year >= 2027 ? state2027 : state2026);

export const newYorkDeduction = (filing: Filing) => standardDeduction[filing];
export const newYorkBrackets = (filing: Filing, year: number) => ({
  ends: stateEnds[filing],
  rates: stateFor(year).rates,
});

/** The law sets the state's brackets through 2032, and the city's through 2029. They don't rise with inflation. */
export const isNewYorkEstimate = (year: number) => year > 2029;

/** A full year of New York State tax. `income` is before the deduction and decides how much is taken back. */
export function newYorkTax(taxable: number, income: number, filing: Filing, year: number): number {
  const { rates, bases, first, steps } = stateFor(year);
  if (income > FLAT_FROM) return taxable * TOP_RATE;
  const ends = stateEnds[filing];
  const i = ends.filter((end) => taxable > end).length;
  const tax = (bases[filing][i] ?? 0) + (taxable - (ends[i - 1] ?? 0)) * (rates[i] ?? 0);
  const past = (start: number) => Math.min(1, Math.max(0, income - start) / RECAPTURE_WIDTH);
  const { upTo, rate } = first[filing];
  if (taxable <= upTo) return tax + Math.max(0, taxable * rate - tax) * past(RECAPTURE_START);
  const step = steps[filing].findLast((s) => taxable > s.from);
  return step ? tax + step.before + step.more * past(step.from) : tax;
}

const cityEnds = { single: [12000, 25000, 50000], married: [21600, 45000, 90000] };
const cityRates = [0.03078, 0.03762, 0.03819, 0.03876];
/** The school tax credit: a fixed amount, and a small cut in the rates. */
const cityCredit = { single: 63, married: 125 };
const cityCreditEnd = { fixed: 250000, rates: 500000 };

/**
 * New York City's income tax, after its school tax credit. Only residents owe it, on what they receive while they
 * live there, less a deduction for those months.
 */
export function newYorkCityTax(
  received: number,
  months: number,
  federalIncome: number,
  filing: Filing,
  chosenDeduction = 0,
): { tax: number; bill: Omit<Bill, "pay" | "pretax"> } {
  const part = months / 12;
  const deduction = Math.max(standardDeduction[filing], positive(chosenDeduction)) * part;
  const taxable = Math.max(0, received - deduction);
  const ends = cityEnds[filing];
  const fixed = federalIncome <= cityCreditEnd.fixed ? cityCredit[filing] * part : 0;
  const rateCut =
    federalIncome <= cityCreditEnd.rates
      ? brackets(taxable, ends.slice(0, 1), [0.00171, 0.00228])
      : 0;
  const before = brackets(taxable, ends, cityRates);
  const tax = Math.max(0, before - fixed - rateCut);
  const lines = [
    ...bracketLines(bracketRows(taxable, ends, cityRates)),
    { kind: "schoolCredit" as const, rate: null, on: null, tax: tax - before },
  ];
  return { tax, bill: { id: "city", state: null, taxable, deduction, isItemized: false, lines } };
}

// ---- Withheld from pay ----

/** Withheld from bonuses and stock. */
export const NEW_YORK_BONUS_RATE = 0.117;
export const NEW_YORK_CITY_BONUS_RATE = 0.0425;

/** The 2027 schedules: for yearly pay past `from`, `base` plus `rate` of the rest. */
type Row = [from: number, base: number, rate: number];
const withheldStart: Row[] = [
  [0, 0, 0.038],
  [8500, 323, 0.043],
  [11700, 461, 0.0505],
  [13900, 572, 0.053],
  [80650, 4109, 0.058],
];
const withheld: { [F in Filing]: Row[] } = {
  single: [
    ...withheldStart,
    [96800, 5046, 0.0694],
    [107650, 5799, 0.0744],
    [157650, 9517, 0.063],
    [215400, 13155, 0.1187],
    [265400, 19091, 0.0735],
  ],
  married: [
    ...withheldStart,
    [96800, 5046, 0.0647],
    [107650, 5748, 0.0697],
    [157650, 9231, 0.0792],
    [211550, 13497, 0.063],
    [323200, 20531, 0.1414],
    [373200, 27599, 0.0735],
    [1077550, 79369, 0.0765],
  ],
};
/** Past these amounts, one rate applies to all of the pay. */
const withheldFlat: { [F in Filing]: [from: number, rate: number][] } = {
  single: [
    [1077550, 0.1045],
    [5000000, 0.111],
    [25000000, 0.117],
  ],
  married: [
    [2155350, 0.1045],
    [5000000, 0.111],
    [25000000, 0.117],
  ],
};
const cityWithheld: Row[] = [
  [0, 0, 0.0205],
  [8000, 164, 0.028],
  [8700, 184, 0.0325],
  [15000, 388, 0.0395],
  [25000, 783, 0.0415],
  [60000, 2236, 0.0425],
];
const withholdingDeduction = {
  state: { single: 7400, married: 7950 },
  city: { single: 5000, married: 5500 },
};
const fromRows = (pay: number, rows: Row[]) => {
  const [from, base, rate] = rows.findLast((r) => pay > r[0]) ?? [0, 0, 0];
  return base + (pay - from) * rate;
};

/** State tax to withhold from a year of regular pay. Each exemption claimed takes $1,000 off. */
export function newYorkWithholding(yearlyPay: number, filing: Filing, exemptions = 0): number {
  const pay = Math.max(0, yearlyPay - withholdingDeduction.state[filing] - 1000 * exemptions);
  const flat = withheldFlat[filing].findLast(([from]) => pay > from);
  return flat ? pay * flat[1] : fromRows(pay, withheld[filing]);
}
export function newYorkCityWithholding(yearlyPay: number, filing: Filing, exemptions = 0): number {
  return fromRows(
    Math.max(0, yearlyPay - withholdingDeduction.city[filing] - 1000 * exemptions),
    cityWithheld,
  );
}

// ---- Paid Family Leave and disability insurance ----

/** Paid Family Leave takes a share of pay up to a yearly most, at each employer. */
export const paidFamilyLeave = (year: number) =>
  year >= 2027 ? { rate: 0.00452, most: 451.81 } : { rate: 0.00432, most: 411.91 };
/** Disability insurance takes 0.5% of pay, and at most 60 cents a week. */
export const DISABILITY = { rate: 0.005, mostPerYear: 0.6 * 52 };
