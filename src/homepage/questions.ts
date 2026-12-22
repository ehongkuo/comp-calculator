import { stateName } from "../flow/words";
import { STATES } from "../model/states";
import { type Answers, bonusIn, type Form, needsRate, stockIn, VESTING } from "./answers";

// The words and limits of every question on the home page. Questions.tsx draws them.

/** Answers that are a number, a choice from a list, or one of a few options. */
type Of<T> = { [K in keyof Answers]: [Answers[K]] extends [T | null] ? K : never }[keyof Answers];
type NumberId = Of<number>;
type ChoiceId = Exclude<Of<string>, "state" | "bonusUnit" | "stockUnit">;

export type NumberQuestion = {
  kind: "number";
  id: NumberId;
  label: string;
  before?: "$";
  after?: "%";
  most: number;
  example: string;
  /** What to say when it's left blank, for the few that can't be. */
  required?: string | undefined;
  hint?: string | undefined;
  units?: {
    chosen: string;
    options: { value: string; short: string; name: string; changes: Partial<Answers> }[];
  };
};
export type ChoiceQuestion = {
  kind: "choice";
  id: ChoiceId;
  label: string;
  /** `null` is "Not sure". `heights` draws a small picture of the years. */
  options: { value: string | null; name: string; heights?: number[] }[];
  hint?: string | undefined;
};
export type StateQuestion = { kind: "state"; id: "state"; label: string };
export type Question = NumberQuestion | ChoiceQuestion | StateQuestion;

/** Below this, a salary is probably half typed, so it waits until they leave the field. */
export const LIKELY_SALARY = 10_000;
const NO_SALARY = "Enter a yearly salary above $0. We can’t show a job without one yet.";

const NOT_SURE = { value: null, name: "Not sure" };
const list = new Intl.ListFormat("en-US");

const QUESTIONS: Record<Exclude<keyof Answers, `${string}Unit`>, (a: Answers) => Question> = {
  salary: () => ({
    kind: "number",
    id: "salary",
    label: "Yearly salary",
    before: "$",
    most: 1e7,
    example: "150,000 or 150k",
    required: NO_SALARY,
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
  bonus: (a) => ({
    kind: "number",
    id: "bonus",
    label: "Yearly bonus",
    most: a.bonusUnit === "percent" ? 500 : 1e7,
    example: a.bonusUnit === "percent" ? "10" : "15,000 or 15k",
    units: {
      chosen: a.bonusUnit,
      options: [
        { value: "percent", short: "%", name: "Percent of salary", changes: bonusIn("percent", a) },
        { value: "dollars", short: "$", name: "Dollars", changes: bonusIn("dollars", a) },
      ],
    },
  }),
  stock: (a) => ({
    kind: "number",
    id: "stock",
    label: "Stock grant, total over 4 years",
    most: 1e8,
    example: a.stockUnit === "dollars" ? "200,000 or 200k" : "2,000",
    units: {
      chosen: a.stockUnit,
      options: [
        { value: "dollars", short: "$", name: "Dollars", changes: stockIn("dollars", a) },
        { value: "shares", short: "Shares", name: "Shares", changes: stockIn("shares", a) },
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
    hint: "Leave this blank if it’s the same as today.",
  }),
  vesting: (a) => ({
    kind: "choice",
    id: "vesting",
    label: "How it arrives",
    options: [
      { value: "even", name: "Same amount each year", heights: VESTING.even },
      { value: "later", name: "More later", heights: VESTING.later },
      { value: "front", name: "More up front", heights: VESTING.front },
      NOT_SURE,
    ],
    hint: a.vesting
      ? `${list.format(VESTING[a.vesting].map((p) => `${p}%`))} in years 1 to 4.`
      : "We’ll assume the same amount each year.",
  }),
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
  signOn: () => ({
    kind: "number",
    id: "signOn",
    label: "Sign-on or relocation cash",
    before: "$",
    most: 1e7,
    example: "20,000 or 20k",
  }),
  paid: (a) => ({
    kind: "choice",
    id: "paid",
    label: "When it’s paid",
    options: [
      { value: "first", name: "All in year 1" },
      { value: "split", name: "Half in year 1, half in year 2" },
      NOT_SURE,
    ],
    hint: a.paid ? undefined : "We’ll assume all in year 1.",
  }),
  k401: () => ({
    kind: "number",
    id: "k401",
    label: "Share of salary you put in",
    after: "%",
    most: 100,
    example: "10",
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
  afterTax: () => ({
    kind: "number",
    id: "afterTax",
    label: "Extra after-tax 401(k), per year",
    before: "$",
    most: 1e6,
    example: "10,000 or 10k",
    hint: "Also called a mega backdoor Roth. Leave it blank if you don’t use one.",
  }),
  hsa: () => ({
    kind: "number",
    id: "hsa",
    label: "What you put in, per year",
    before: "$",
    most: 1e5,
    example: "3,000 or 3k",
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
    example: "35",
    hint: "The most you can save rises at 50 for a 401(k), and at 55 for an HSA.",
  }),
};

export const STATE_OPTIONS = Object.entries(STATES);

const ids = (form: Form | "basics", a: Answers): (keyof typeof QUESTIONS)[] =>
  ({
    basics: ["salary" as const, "state" as const, ...(needsRate(a.state) ? ["rate" as const] : [])],
    salary: ["salary" as const],
    state: ["state" as const, ...(needsRate(a.state) ? ["rate" as const] : [])],
    bonus: ["bonus" as const],
    stock: [
      "stock" as const,
      ...(a.stockUnit === "shares" ? ["price" as const] : []),
      "vesting" as const,
    ],
    signOn: ["signOn" as const, "paid" as const],
    k401: ["k401" as const, "k401Type" as const, "afterTax" as const],
    hsa: ["hsa" as const, "hsaCovers" as const],
    prices: ["price" as const, "grantPrice" as const],
    sales: ["sales" as const],
    spending: ["spending" as const],
    filing: ["filing" as const],
    age: ["age" as const],
  })[form];

/** What a group asks right now. Never more than four. */
export const questionsIn = (form: Form | "basics", a: Answers) =>
  ids(form, a).map((id) => QUESTIONS[id](a));

/** Reads "150,000", "$150k" and "1.5m". NaN when it isn't a number. */
export function parseNumber(text: string): number {
  const match = text.replace(/[$,%\s]/g, "").match(/^(\d+\.?\d*|\.\d+)([km]?)$/i);
  if (!match) return Number.NaN;
  const times = { k: 1e3, m: 1e6 }[match[2]?.toLowerCase() ?? ""] ?? 1;
  return Math.round(Number(match[1]) * times * 100) / 100;
}
export const showNumber = (n: number | null) =>
  n == null ? "" : n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** How to fix what's in the field, or null when it's fine. */
export function errorIn(q: NumberQuestion, text: string): string | null {
  if (!text.trim()) return q.required ?? null;
  const n = parseNumber(text);
  if (Number.isNaN(n)) return `Enter a number, like ${q.example}.`;
  if (n > q.most) return `Enter ${showNumber(q.most)} or less.`;
  if (q.id === "salary" && n === 0) return NO_SALARY;
  return null;
}
