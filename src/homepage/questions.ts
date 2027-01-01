import { MONTHS, stateName } from "../flow/words";
import { evenly, guessedCliff, MOST_YEARS } from "../model/schedule";
import {
  type Answers,
  asksCity,
  asksHomeRate,
  asksWhereWorkIs,
  bonusIn,
  cliffIn,
  type Form,
  has,
  livesElsewhere,
  NAMED,
  stockIn,
  USUAL_YEARS,
  yearlyFor,
} from "./answers";
import { aboutState, BASICS, NOT_SURE } from "./basics";
import { removeText } from "./editorWords";
import { MATCH_AND_PLAN } from "./matchAndPlanQuestions";
import { type CanMax, maxOf } from "./most";
import { PERCENT_DECIMALS, parseNumber, type Question, showNumber } from "./typed";
import { overYears } from "./words";

// The words and limits of every question on the home page. Fields.tsx draws them. This loads with the questions they
// open, so nothing on the first screen can import it.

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
  Exclude<keyof Answers, `${string}Unit` | `is${string}` | "grantYears" | "yearly">,
  (a: Answers, saved: Answers) => Question
> = {
  ...BASICS,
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
    label: "How often it arrives (vests)",
    isPaired: true,
    options: [
      { value: "1", name: "Every month" },
      { value: "3", name: "Every 3 months" },
      { value: "6", name: "Every 6 months" },
      { value: "12", name: "Once a year" },
      NOT_SURE,
    ],
    hint: a.stockEvery ? undefined : "We’ll assume every 3 months.",
  }),
  stockCliff: (a, saved) => {
    const cliff = cliffIn(a);
    const isHalfYearly = a.stockEvery === "6";
    // While a split is half typed, the last whole one still counts.
    const isHalfSplit = a.vesting === "own" && a.grantYears === saved.grantYears;
    const yearly =
      yearlyFor(a) ??
      (isHalfSplit ? yearlyFor(saved) : null) ??
      evenly(Number(a.grantYears ?? USUAL_YEARS));
    const months = cliff ?? guessedCliff(yearly);
    const hints = [
      cliff == null && `We’ll assume ${Number(months) ? "1 year" : "none"}.`,
      Number(months) > 0 && "What builds up by then arrives all at once.",
      cliff === "0" && isHalfYearly && "Every 6 months already means a 6-month wait.",
    ];
    return {
      kind: "choice",
      id: "stockCliff",
      label: "Wait before the first stock (cliff)",
      isPaired: true,
      options: [
        // A cliff that changes nothing is still kept, in case they change how often stock arrives.
        { value: cliff === "0" ? a.stockCliff : "0", name: "None" },
        ...(isHalfYearly ? [] : [{ value: "6", name: "6 months" }]),
        { value: "12", name: "1 year" },
        NOT_SURE,
      ],
      hint: hints.filter(Boolean).join(" ") || undefined,
    };
  },
  stock: (a, saved) => ({
    kind: "number",
    id: "stock",
    label: `Stock grant, total${overYears(a.grantYears) || ` over more than ${MOST_YEARS} years`}`,
    labelToYears: "Stock grant, total over",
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
  home: (a) => ({
    kind: "state",
    id: "home",
    label: "State you live in",
    hint:
      a.state === "NY" || livesElsewhere(a)
        ? undefined
        : "Work at home for a New York office? Choose New York as the state you work in, since it usually taxes that pay.",
  }),
  homeRate: (a) => ({
    ...BASICS.rate({ ...a, state: a.home }),
    id: "homeRate",
    label: `${stateName(a.home ?? "")}’s income tax rate`,
    hint: "Enter the share of your pay this state would take, not its top rate. Leave out any credit for another state’s tax, since we work that out.",
  }),
  homeCity: (a) => ({ ...BASICS.city({ ...a, city: a.homeCity }), id: "homeCity" }),
  worksAtHome: (a) => ({
    kind: "choice",
    id: "worksAtHome",
    label: "Where you do the work",
    options: [
      { value: "no", name: "At the New York office" },
      { value: "yes", name: "At home" },
      NOT_SURE,
    ],
    hint: a.worksAtHome
      ? "New York usually taxes the pay either way. Your home state’s credit can differ."
      : "We’ll assume at the office. New York usually taxes the pay either way.",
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

/** Once a year already means waiting a year, so then there's no cliff to ask about. */
const whenStock = (a: Answers) => [
  "stockEvery" as const,
  ...(a.stockEvery === "12" ? [] : ["stockCliff" as const]),
];

const ids = (form: Form, a: Answers): (keyof typeof QUESTIONS)[] =>
  ({
    salary: ["salary" as const],
    state: ["state" as const, ...aboutState(a)],
    home: [
      "home" as const,
      ...(asksHomeRate(a) ? ["homeRate" as const] : []),
      ...(livesElsewhere(a) && asksCity(a.home) ? ["homeCity" as const] : []),
      ...(asksWhereWorkIs(a) ? ["worksAtHome" as const] : []),
    ],
    bonus: ["bonus" as const, "bonusMonth" as const],
    stockDates: whenStock(a),
    stock: [
      "stock" as const,
      ...(a.stockUnit === "shares" ? ["price" as const] : []),
      // All of a one-year grant arrives in that year.
      ...(a.grantYears === "1" ? [] : ["vesting" as const]),
      ...whenStock(a),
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
export const questionsIn = (form: Form, a: Answers, saved: Answers, opened = a) =>
  ids(form, form === "shortfall" ? opened : a).map((id, _, all): Question => {
    const question = QUESTIONS[id](a, saved);
    const label = form === "shortfall" && LABELS_ALONE[id];
    const turn = all.length > MOST_ASKED && question.kind === "choice" && TURNS[id];
    return { ...question, ...(label && { label }), ...(turn && { turn }) };
  });
const MOST_ASKED = 4;
/** With one question too many, these two take turns. Each waits behind a button while the other is asked. */
const TURNS: Partial<Record<keyof Answers, string>> = {
  stockEvery: "Change how often it arrives",
  stockCliff: "Change the first wait (cliff)",
};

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
