import { MONTHS, stateName } from "../flow/words";
import { evenly } from "../model/schedule";
import { STATES } from "../model/states";
import {
  type Answers,
  asksCity,
  bonusIn,
  type Form,
  GRANT_YEARS,
  has,
  NAMED,
  needsRate,
  stockIn,
  USUAL_YEARS,
  yearlyFor,
} from "./answers";
import { MATCH_AND_PLAN } from "./matchAndPlan";
import { type CanMax, type Max, maxOf } from "./most";
import { overYears, removeText } from "./words";

// The words and limits of every question on the home page. Questions.tsx draws them.

/** Answers that are a number, a choice from a list, or one of a few options. */
type Of<T> = { [K in keyof Answers]: [Answers[K]] extends [T | null] ? K : never }[keyof Answers];
type NumberId = Of<number> | CanMax;
type ChoiceId = Exclude<Of<string>, CanMax | "state" | `${string}Unit`>;

export type NumberQuestion = {
  kind: "number";
  id: NumberId;
  label: string;
  before?: "$";
  after?: "%";
  most: number;
  /** What to say when it's too large, if there's more to say than the limit. */
  tooMuch?: string;
  /** What to say when it's 0, for the ones that can't be. */
  notZero?: string;
  example: string;
  /** Left blank, it goes back to what it was. Otherwise blank means none. */
  isAmount?: boolean;
  /** What to say when it's left blank, for the few that can't be. */
  required?: string | undefined;
  hint?: string | undefined;
  /** A button that fills in the most allowed, and keeps it right as other answers change. */
  max?: Max;
  units?: {
    id: "bonusUnit" | "stockUnit" | "matchUnit";
    chosen: string;
    options: {
      value: string;
      short: string;
      name: string;
      most: number;
      changes: Partial<Answers>;
    }[];
  };
};
/** What it takes to read and check a typed number, for questions that aren't one of the answers here. */
export type NumberRules = Omit<NumberQuestion, "id">;
export type ChoiceQuestion = {
  kind: "choice";
  id: ChoiceId;
  label: string;
  /** `null` is "Not sure". `heights` draws a small picture of the years. */
  options: {
    value: string | null;
    name: string;
    heights?: number[];
  }[];
  /** Short options, side by side. */
  isRow?: boolean;
  /** Asks for each year's percent, for this many years, while "own" is chosen. */
  splitInto?: number | undefined;
  hint?: string | undefined;
};
export type StateQuestion = { kind: "state"; id: "state"; label: string };
export type Question = NumberQuestion | ChoiceQuestion | StateQuestion;

/** Below this, a salary is probably half typed, so it waits until they leave the field. */
export const LIKELY_SALARY = 10_000;
const NO_SALARY = "Enter a yearly salary above $0. We can’t show a job without one yet.";

const NOT_SURE = { value: null, name: "Not sure" };
const list = new Intl.ListFormat("en-US");

/** What to say when an amount is blank or 0. `also` is another answer that means nothing without it. */
function needs(form: "bonus" | "stock" | "signOn", example: string, also: unknown, saved: Answers) {
  const isSaved = has(form, saved);
  const instead = isSaved ? `or choose “${removeText(form)}”` : "or leave it blank";
  return {
    isAmount: true,
    notZero: `Enter more than 0, ${instead}.`,
    required: isSaved
      ? `Enter an amount, ${instead}.`
      : also != null
        ? `Enter an amount, like ${example}.`
        : undefined,
  };
}
/** The grant in the other unit. When there's no price to work it out, the saved amount if it's in that unit. */
function grantIn(unit: Answers["stockUnit"], a: Answers, saved: Answers): Partial<Answers> {
  const grant = stockIn(unit, a);
  const isBack = unit !== a.stockUnit && unit === saved.stockUnit && grant.stock == null;
  return isBack ? { ...grant, stock: saved.stock } : grant;
}
/** The same for amounts that can be 0. */
const needsOrZero = (isNeeded: boolean) => ({
  isAmount: true,
  required: isNeeded ? "Enter a number, or 0 if you put in nothing." : undefined,
});

/** With the button on, the hint says which limit it used. */
const canMax = (id: CanMax, a: Answers, hint?: string) => {
  const max = maxOf(id, a);
  return { max, hint: max.isOn ? max.says : hint };
};

const QUESTIONS: Record<
  Exclude<keyof Answers, `${string}Unit` | `is${string}` | "yearly">,
  (a: Answers, saved: Answers) => Question
> = {
  salary: () => ({
    kind: "number",
    id: "salary",
    label: "Yearly salary",
    before: "$",
    most: 1e7,
    example: "150,000 or 150k",
    required: NO_SALARY,
    notZero: NO_SALARY,
  }),
  state: () => ({ kind: "state", id: "state", label: "State you work in" }),
  rate: (a) => ({
    kind: "number",
    id: "rate",
    label: "Your state income tax rate",
    after: "%",
    most: 20,
    example: "5",
    required: "Enter a rate, like 5. Use 0 if you pay none.",
    hint: `We don’t have ${stateName(a.state ?? "")}’s tax rules yet, so we use one flat rate from you. It’s the share of your pay that goes to state income tax.`,
  }),
  city: (a) => ({
    kind: "choice",
    id: "city",
    label: "Do you live in New York City?",
    options: [{ value: "yes", name: "Yes" }, { value: "no", name: "No" }, NOT_SURE],
    hint: a.city ? undefined : "The city has its own income tax. We’ll assume you live there.",
  }),
  bonus: (a, saved) => ({
    kind: "number",
    id: "bonus",
    label: "Yearly bonus",
    most: a.bonusUnit === "percent" ? 500 : 1e7,
    ...(a.bonusUnit === "percent" && {
      tooMuch: "Enter 500% or less, or switch to $ for dollars.",
    }),
    example: a.bonusUnit === "percent" ? "10" : "15,000 or 15k",
    ...needs("bonus", "10", null, saved),
    units: {
      id: "bonusUnit",
      chosen: a.bonusUnit,
      options: [
        {
          value: "percent",
          short: "%",
          name: "Percent of salary",
          most: 500,
          changes: bonusIn("percent", a),
        },
        {
          value: "dollars",
          short: "$",
          name: "Dollars",
          most: 1e7,
          changes: bonusIn("dollars", a),
        },
      ],
    },
  }),
  bonusMonth: (a) => ({
    kind: "choice",
    id: "bonusMonth",
    label: "Month it’s paid",
    isRow: true,
    options: [
      ...MONTHS.map((name, i) => ({ value: `${i + 1}`, name: name.slice(0, 3) })),
      NOT_SURE,
    ],
    hint: a.bonusMonth ? undefined : "We’ll assume March.",
  }),
  stockEvery: (a) => ({
    kind: "choice",
    id: "stockEvery",
    label: "How often stock arrives",
    options: [
      { value: "1", name: "Every month" },
      { value: "3", name: "Every 3 months" },
      { value: "6", name: "Every 6 months" },
      { value: "12", name: "Once a year" },
      NOT_SURE,
    ],
    hint: a.stockEvery ? undefined : "We’ll assume every 3 months.",
  }),
  stockWaits: (a) => ({
    kind: "choice",
    id: "stockWaits",
    label: "Does the first year’s stock wait until that year ends?",
    options: [
      { value: "yes", name: "Yes, it all waits" },
      { value: "no", name: "No, it arrives along the way" },
      NOT_SURE,
    ],
    hint: a.stockWaits
      ? undefined
      : a.grantYears === "1" || a.vesting === "front"
        ? "We’ll assume it doesn’t."
        : "We’ll assume it does, as most grants do.",
  }),
  stock: (a, saved) => ({
    kind: "number",
    id: "stock",
    label: `Stock grant, total${overYears(a.grantYears)}`,
    most: 1e8,
    example: a.stockUnit === "dollars" ? "200,000 or 200k" : "2,000",
    ...needs(
      "stock",
      a.stockUnit === "dollars" ? "200,000 or 200k" : "2,000",
      a.vesting ?? a.price,
      saved,
    ),
    units: {
      id: "stockUnit",
      chosen: a.stockUnit,
      options: [
        {
          value: "dollars",
          short: "$",
          name: "Dollars",
          most: 1e8,
          changes: grantIn("dollars", a, saved),
        },
        {
          value: "shares",
          short: "Shares",
          name: "Shares",
          most: 1e8,
          changes: grantIn("shares", a, saved),
        },
      ],
    },
  }),
  price: (a) => ({
    kind: "number",
    id: "price",
    label: "Share price today",
    before: "$",
    most: 1e6,
    example: "50",
    notZero: "Enter a share price above $0.",
    ...(a.stockUnit === "shares" && {
      required: a.stock ? "Enter a share price, like 50." : undefined,
      hint: "Turns your shares into dollars.",
    }),
  }),
  grantPrice: () => ({
    kind: "number",
    id: "grantPrice",
    label: "Share price when it was granted",
    before: "$",
    most: 1e6,
    example: "50",
    notZero: "Enter a share price above $0, or leave it blank.",
    hint: "Leave this blank if it’s the same as today.",
  }),
  grantYears: () => ({
    kind: "choice",
    id: "grantYears",
    label: "Years it covers",
    isRow: true,
    options: GRANT_YEARS.map((value) => ({ value, name: value })),
  }),
  vesting: (a) => {
    const years = Number(a.grantYears ?? USUAL_YEARS);
    const split = a.vesting === "own" ? null : yearlyFor(a);
    return {
      kind: "choice",
      id: "vesting",
      label: "How it arrives",
      options: [
        { value: "even", name: "Same amount each year", heights: evenly(years) },
        ...(a.grantYears === USUAL_YEARS
          ? [
              { value: "later", name: "More later", heights: NAMED.later },
              { value: "front", name: "More up front", heights: NAMED.front },
            ]
          : []),
        { value: "own", name: "Another split" },
        NOT_SURE,
      ],
      splitInto: a.vesting === "own" ? years : undefined,
      hint: split
        ? `${list.format(split.map((p) => `${showNumber(p, 1)}%`))} in years 1 to ${years}.`
        : a.vesting
          ? undefined
          : "We’ll assume the same amount each year.",
    };
  },
  sales: () => ({
    kind: "choice",
    id: "sales",
    label: "What happens when shares arrive",
    options: [
      { value: "sellForTax", name: "Some are sold for tax" },
      { value: "sellAll", name: "All are sold" },
      { value: "keepAll", name: "None are sold" },
      NOT_SURE,
    ],
    hint: "Most employers sell some shares to cover the tax.",
  }),
  signOn: (a, saved) => ({
    kind: "number",
    id: "signOn",
    label: "Sign-on or relocation cash",
    before: "$",
    most: 1e7,
    example: "20,000 or 20k",
    ...needs("signOn", "20,000 or 20k", a.paid, saved),
  }),
  paid: (a) => ({
    kind: "choice",
    id: "paid",
    label: "When it’s paid",
    options: [
      { value: "first", name: "All when you start" },
      { value: "split", name: "Half when you start, half a year later" },
      NOT_SURE,
    ],
    hint: a.paid ? undefined : "We’ll assume all of it when you start.",
  }),
  k401: (a, saved) => ({
    kind: "number",
    id: "k401",
    label: "Share of salary you put in",
    after: "%",
    most: 100,
    example: "10",
    ...canMax("k401", a),
    // For someone new to it, an after-tax amount is enough by itself.
    ...needsOrZero(saved.k401 != null || (!a.afterTax && a.k401Type != null)),
  }),
  k401Type: (a) => ({
    kind: "choice",
    id: "k401Type",
    label: "Type",
    options: [
      { value: "traditional", name: "Traditional, taxed later" },
      { value: "roth", name: "Roth, taxed now" },
      NOT_SURE,
    ],
    hint: a.k401Type ? undefined : "We’ll assume traditional.",
  }),
  afterTax: (a) => ({
    kind: "number",
    id: "afterTax",
    label: "Extra after-tax 401(k), per year",
    before: "$",
    most: 1e6,
    example: "10,000 or 10k",
    ...canMax(
      "afterTax",
      a,
      "Also called a mega backdoor Roth. Leave it blank if you don’t use one.",
    ),
  }),
  ...MATCH_AND_PLAN,
  hsa: (a, saved) => ({
    kind: "number",
    id: "hsa",
    label: "What you put in, per year",
    before: "$",
    most: 1e5,
    example: "3,000 or 3k",
    ...canMax("hsa", a),
    ...needsOrZero(saved.hsa != null || a.hsaCovers != null),
  }),
  hsaCovers: (a) => ({
    kind: "choice",
    id: "hsaCovers",
    label: "Who the health plan covers",
    options: [
      { value: "self", name: "Just me" },
      { value: "family", name: "Me and family" },
      NOT_SURE,
    ],
    hint: a.hsaCovers ? undefined : "We’ll assume just you.",
  }),
  spending: () => ({
    kind: "number",
    id: "spending",
    label: "Monthly spending",
    before: "$",
    most: 1e6,
    example: "4,000 or 4k",
    hint: "Splits take-home cash into what you spend and what’s left over.",
  }),
  filing: (a) => ({
    kind: "choice",
    id: "filing",
    label: "How you file taxes",
    options: [
      { value: "single", name: "Single" },
      { value: "marriedJointly", name: "Married, filing together" },
      NOT_SURE,
    ],
    hint:
      a.filing === "marriedJointly"
        ? "Assumes no income from your spouse."
        : a.filing
          ? undefined
          : "We’ll assume single.",
  }),
  age: () => ({
    kind: "number",
    id: "age",
    label: "Your age",
    most: 120,
    notZero: "Enter your age, or leave it blank.",
    example: "35",
    hint: "The most you can save rises at 50 for a 401(k), and at 55 for an HSA.",
  }),
};

export const STATE_OPTIONS = Object.entries(STATES);

/** One more question at most, for the few states that need it. */
const aboutState = (state: string | null) => [
  ...(needsRate(state) ? ["rate" as const] : []),
  ...(asksCity(state) ? ["city" as const] : []),
];
const ids = (form: Form | "basics", a: Answers): (keyof typeof QUESTIONS)[] =>
  ({
    basics: ["salary" as const, "state" as const, ...aboutState(a.state)],
    salary: ["salary" as const],
    state: ["state" as const, ...aboutState(a.state)],
    bonus: ["bonus" as const, "bonusMonth" as const],
    stockDates: [
      "stockEvery" as const,
      // Once a year is always as a year ends.
      ...(a.stockEvery === "12" ? [] : ["stockWaits" as const]),
    ],
    stock: [
      "stock" as const,
      ...(a.stockUnit === "shares" ? ["price" as const] : []),
      "grantYears" as const,
      // All of a one-year grant arrives in that year.
      ...(a.grantYears === "1" ? [] : ["vesting" as const]),
    ],
    signOn: ["signOn" as const, "paid" as const],
    k401: ["k401" as const, "k401Type" as const, "afterTax" as const],
    match: [
      "match" as const,
      "matchLimit" as const,
      ...(a.isNextMatchOpen ? ["nextMatch" as const, "nextMatchLimit" as const] : []),
    ],
    stockPlan: ["plan" as const, "planDiscount" as const, "planShares" as const],
    hsa: ["hsa" as const, "hsaCovers" as const],
    prices: ["price" as const, "grantPrice" as const],
    sales: ["sales" as const],
    spending: ["spending" as const],
    filing: ["filing" as const],
    age: ["age" as const],
    // Four at most. The later ones give way, since their own parts of the flow ask too.
    shortfall: [
      ...[
        ...(a.k401 ? ["k401" as const] : []),
        ...(a.afterTax ? ["afterTax" as const] : []),
        ...(a.stock ? ["sales" as const] : []),
        ...(a.plan && a.planShares === "keepAll" ? ["plan" as const] : []),
        ...(a.hsa ? ["hsa" as const] : []),
      ].slice(0, 3),
      "spending" as const,
    ],
  })[form];

/** Other groups have a heading that says what these are for. */
const LABELS_ALONE: Partial<Record<keyof Answers, string>> = {
  k401: "Share of salary you put in a 401(k)",
  plan: "Share of salary you put in a stock purchase plan",
  hsa: "What you put in an HSA, per year",
};
/**
 * What a group asks right now. Never more than four. `opened` is the answers when it opened: what's behind a
 * shortfall is settled then, so a question doesn't leave while they're answering it.
 */
export const questionsIn = (form: Form | "basics", a: Answers, saved: Answers, opened = a) =>
  ids(form, form === "shortfall" ? opened : a).map((id): Question => {
    const question = QUESTIONS[id](a, saved);
    const label = form === "shortfall" && LABELS_ALONE[id];
    return label ? { ...question, label } : question;
  });

/**
 * Reads "150,000", "$150k" and "1.5m". NaN when it isn't clearly a number: "180.000,50" and "180.000" could be read
 * two ways, so neither is guessed at.
 */
export function parseNumber(text: string, decimals = 2): number {
  const match = text
    .replace(/[$%\s]/g, "")
    .match(/^(\d{1,3}(?:,\d{3})+|\d+|(?=\.\d))(?:\.(\d*))?([km]?)$/i);
  if (!match) return Number.NaN;
  const [, whole = "", part = "", letter = ""] = match;
  if (!letter && part.length > decimals) return Number.NaN;
  const times = { k: 1e3, m: 1e6 }[letter.toLowerCase()] ?? 1;
  return Math.round(Number(`${whole.replaceAll(",", "")}.${part}0`) * times * 1000) / 1000;
}
const PERCENT_DECIMALS = 3;
const isPercent = (q: NumberRules) => (q.units ? q.units.chosen === "percent" : q.after === "%");

/** What they typed, and the unit when they typed a $ or % that isn't the one chosen. */
export function readTyped(q: NumberRules, text: string): { n: number; unit?: string } {
  const symbols = [...new Set(text.match(/[$%]/g))];
  if (!symbols.length) return { n: parseNumber(text, isPercent(q) ? PERCENT_DECIMALS : 2) };
  const option = q.units?.options.find((o) => o.short === symbols[0]);
  const fits = q.units ? option : symbols[0] === (q.before ?? q.after);
  if (symbols.length > 1 || !fits) return { n: Number.NaN };
  const n = parseNumber(text, symbols[0] === "%" ? PERCENT_DECIMALS : 2);
  return option && option.value !== q.units?.chosen ? { n, unit: option.value } : { n };
}
/** How an answer looks in its field. */
export const showIn = (q: NumberRules, n: number | null) =>
  showNumber(n, isPercent(q) ? PERCENT_DECIMALS : 2);
export const showNumber = (n: number | null, decimals = 2) =>
  n == null ? "" : n.toLocaleString("en-US", { maximumFractionDigits: decimals });

/** How to fix what's in the field, or null when it's fine. */
export function errorIn(q: NumberRules, text: string): string | null {
  if (!text.trim()) return q.required ?? null;
  const { n, unit } = readTyped(q, text);
  if (Number.isNaN(n)) return `Enter a number, like ${q.example}.`;
  const other = unit && q.units?.options.find((o) => o.value === unit);
  const most = other ? other.most : q.most;
  if (n > most) return (!other && q.tooMuch) || `Enter ${showNumber(most)} or less.`;
  if (n === 0 && q.notZero) return q.notZero;
  return null;
}

/** As far off as rounding takes three thirds written as 33.3%. The last year takes the difference. */
const ROUNDING = 0.1;
/**
 * Reads each year's percent, and says what's left to do. A blank year is NaN until the others add up to 100%, and
 * then it counts as 0.
 */
export function checkSplit(texts: string[]) {
  const yearly = texts.map((text) => (text.trim() ? parseNumber(text, PERCENT_DECIMALS) : 0));
  const isUnclear = yearly.map((n) => !(n <= 100));
  const left = 100 - yearly.reduce((n, percent) => n + percent, 0);
  const last = (yearly.at(-1) ?? 0) + left;
  const isDone = !isUnclear.includes(true) && Math.abs(left) < ROUNDING + 1e-6 && last >= 0;
  const off = `${showNumber(Math.abs(left), PERCENT_DECIMALS)}%`;
  const text = isUnclear.includes(true)
    ? "Enter a percent from 0 to 100, like 30."
    : isDone
      ? "Adds up to 100%."
      : left < 0
        ? `That’s ${off} over 100%. Lower one of the years.`
        : `${off} left to place, so the years add up to 100%.`;
  // Blank years are what to fix first. With none, any of them could be.
  const isBlank = texts.map((typed) => !typed.trim());
  const isBad = [isUnclear, isBlank].find((some) => some.includes(true)) ?? texts.map(() => true);
  const whole = yearly.with(-1, Math.round(last * 1000) / 1000);
  return {
    yearly: isDone ? whole : yearly.map((n, i) => (isBlank[i] ? NaN : n)),
    isDone,
    isBad,
    text,
  };
}
