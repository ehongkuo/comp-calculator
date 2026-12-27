import { dollars } from "../flow/words";
import { TAX_YEAR } from "../math/fromPay";
import { type MatchDollars, matchOn } from "../math/mostSaved";
import { limits } from "../math/taxEngine";
import type {
  Choices,
  EmployerSavings,
  MatchStep,
  PercentOrDollars,
  StockPurchasePlan,
} from "../model/pay";
import type { Answers } from "./answers";
import type { ChoiceQuestion, NumberQuestion } from "./questions";
import { answer, assumed, given, typed } from "./value";

// The employer's 401(k) match and the stock purchase plan: their answers, how they're saved, and their questions.

export type MatchAndPlanAnswers = {
  /** What the employer adds, as a percent of what the person puts in. */
  match: number | null;
  /** The most of the person's own money that's matched. */
  matchLimit: number | null;
  matchUnit: PercentOrDollars["unit"];
  /** Whether to ask about a second step. It's only saved with both of its amounts. */
  isNextMatchOpen: boolean;
  /** The second step, on the money after the first. Its limit has the same unit. */
  nextMatch: number | null;
  nextMatchLimit: number | null;
  /** Percent of salary put into the stock purchase plan. */
  plan: number | null;
  planDiscount: number | null;
  planShares: Choices["whenPlanBuys"]["value"] | null;
};

// ---- Saving ----

/** The most a standard plan can take off, and the usual discount. 26 USC 423(b)(6). */
const MOST_DISCOUNT = 15;

export function readMatchAndPlan(
  savings: EmployerSavings | undefined,
  plan: StockPurchasePlan | undefined,
  choices: Choices,
): MatchAndPlanAnswers {
  const match = savings?.match401k;
  return {
    match: match?.ratePercent.value ?? null,
    matchLimit: match?.limit.value.amount ?? null,
    matchUnit: match?.limit.value.unit ?? "percent",
    isNextMatchOpen: !!match?.next,
    nextMatch: match?.next?.ratePercent.value ?? null,
    nextMatchLimit: match?.next?.limit.value.amount ?? null,
    // Without the plan itself, the percent buys nothing.
    plan: (plan && given(choices.stockPurchasePercent)) || null,
    planDiscount: given(plan?.discountPercent),
    planShares: given(choices.whenPlanBuys),
  };
}

export const hasMatch = (a: Answers) => !!a.match && !!a.matchLimit;
export const hasNextMatch = (a: Answers) =>
  a.isNextMatchOpen && !!a.nextMatch && !!a.nextMatchLimit;

/** The match, once both amounts are there. Null changes nothing. */
export function matchPiece(a: Answers, old: EmployerSavings | undefined): EmployerSavings | null {
  if (!a.match || !a.matchLimit) return null;
  const step = (rate: number, amount: number, was: MatchStep | null | undefined): MatchStep => {
    const limit = { unit: a.matchUnit, amount };
    return {
      ratePercent: answer(rate, was?.ratePercent, typed(rate)),
      limit: answer(limit, was?.limit, typed(limit)),
    };
  };
  const before = old?.match401k;
  const { isNextMatchOpen, nextMatch, nextMatchLimit } = a;
  return {
    ...(old ?? { kind: "employerSavings", id: "employer-savings", hsaYearly: null }),
    match401k: {
      ...step(a.match, a.matchLimit, before),
      next:
        isNextMatchOpen && nextMatch && nextMatchLimit
          ? step(nextMatch, nextMatchLimit, before?.next)
          : null,
    },
  };
}
/** What's left without the match. Null when that was all of it. */
export const withoutMatch = (old: EmployerSavings | undefined): EmployerSavings | null =>
  old?.hsaYearly ? { ...old, match401k: null } : null;

export function planPiece(a: Answers, old: StockPurchasePlan | undefined): StockPurchasePlan {
  return {
    ...(old ?? {
      kind: "stockPurchasePlan",
      id: "stock-plan",
      // Neither changes a year's total while the share price holds still, so neither is asked.
      looksBack: assumed(true),
      purchaseMonths: assumed([6, 12]),
    }),
    discountPercent: answer(a.planDiscount, old?.discountPercent, assumed(MOST_DISCOUNT)),
  };
}
export const planChoices = (
  a: Answers,
  old: Choices,
): Pick<Choices, "stockPurchasePercent" | "whenPlanBuys"> => ({
  stockPurchasePercent: answer(a.plan, old.stockPurchasePercent, assumed(0)),
  whenPlanBuys: answer(a.planShares, old.whenPlanBuys, assumed("sellAll")),
});

// ---- Asking ----

/** The limit in the other unit, keeping what it's worth. */
export function matchLimitIn(unit: Answers["matchUnit"], a: Answers): Partial<Answers> {
  const { salary } = a;
  if (unit === a.matchUnit) return { matchUnit: unit };
  // With no salary to work it out, blank is better than a limit in the wrong unit.
  if (!salary) return { matchUnit: unit, matchLimit: null, nextMatchLimit: null };
  const convert = (limit: number) =>
    unit === "dollars"
      ? Math.round(salary * limit) / 100
      : // Not rounded, so switching back gives the same dollars.
        (limit / salary) * 100;
  return {
    matchUnit: unit,
    ...(a.matchLimit != null && { matchLimit: convert(a.matchLimit) }),
    ...(a.nextMatchLimit != null && { nextMatchLimit: convert(a.nextMatchLimit) }),
  };
}

/** Both limits share a unit, so an amount means nothing without it. These three are saved and put back together. */
const LIMITS = ["matchUnit", "matchLimit", "nextMatchLimit"] as const;
type Limit = (typeof LIMITS)[number];
const hasLimit = (some: Partial<Answers>) => LIMITS.some((id) => some[id] !== undefined);
export const isLimit = (id: keyof Answers): id is Limit => LIMITS.some((limit) => limit === id);

/** Changes to a limit, with the unit it was entered in. */
export const withUnit = (changes: Partial<Answers>, unit: Answers["matchUnit"]) =>
  hasLimit(changes) ? { matchUnit: unit, ...changes } : changes;
/** The answers with some changed. A limit that isn't one of them moves to the changed one's unit. */
export const withChanges = (a: Answers, changes: Partial<Answers>): Answers => ({
  ...a,
  ...(changes.matchUnit && matchLimitIn(changes.matchUnit, a)),
  ...changes,
});
/** Changing one limit can change them all, so they count as changed together. */
export const withLimits = (ids: (keyof Answers)[]): (keyof Answers)[] =>
  ids.some(isLimit) ? [...new Set([...ids, ...LIMITS])] : ids;

/** Each step of the match for a full year. Pay above the yearly limit isn't matched. */
export function matchSteps(a: Answers): MatchDollars[] {
  if (!hasMatch(a)) return [];
  const pay = Math.min(a.salary ?? 0, limits(TAX_YEAR).compensation);
  const step = (rate: number | null, limit: number | null) => ({
    rate: (rate ?? 0) / 100,
    upTo: a.matchUnit === "percent" ? (pay * (limit ?? 0)) / 100 : (limit ?? 0),
  });
  const next = hasNextMatch(a) ? [step(a.nextMatch, a.nextMatchLimit)] : [];
  return [step(a.match, a.matchLimit), ...next];
}

/** The most the employer can add in a year. */
function mostAdded(a: Answers): number | null {
  if (!hasMatch(a) || !a.salary) return null;
  return matchOn(Math.min(a.salary, limits(TAX_YEAR).compensation), matchSteps(a));
}
/** What closes the second step, and forgets what was typed there. */
export const NO_NEXT_MATCH = {
  isNextMatchOpen: false,
  nextMatch: null,
  nextMatchLimit: null,
} satisfies Partial<Answers>;

const orRemove = (isSaved: boolean, what: string) =>
  isSaved ? `or choose “Remove ${what}”` : "or leave it blank";

const OR_REMOVE_STEP = "or choose “Remove second step”";

type Ask<T> = (a: Answers, saved: Answers) => T;
export const MATCH_AND_PLAN: {
  match: Ask<NumberQuestion>;
  matchLimit: Ask<NumberQuestion>;
  nextMatch: Ask<NumberQuestion>;
  nextMatchLimit: Ask<NumberQuestion>;
  plan: Ask<NumberQuestion>;
  planDiscount: Ask<NumberQuestion>;
  planShares: Ask<ChoiceQuestion>;
} = {
  match: (a, saved) => {
    const instead = orRemove(hasMatch(saved), "401(k) match");
    return {
      kind: "number",
      id: "match",
      label: "How much your employer adds",
      after: "%",
      most: 1000,
      example: "50",
      isAmount: true,
      notZero: `Enter more than 0, ${instead}.`,
      required: hasMatch(saved)
        ? `Enter an amount, ${instead}.`
        : a.matchLimit != null
          ? "Enter an amount, like 50."
          : undefined,
      hint: "50% means 50 cents for each dollar you put in.",
    };
  },
  matchLimit: (a, saved) => {
    const most = mostAdded(a);
    const instead = orRemove(hasMatch(saved), "401(k) match");
    const isPercent = a.matchUnit === "percent";
    return {
      kind: "number",
      id: "matchLimit",
      label: isPercent ? "Up to how much of your salary" : "Up to how much of what you put in",
      most: isPercent ? 100 : 1e6,
      ...(isPercent && { tooMuch: "Enter 100% or less, or switch to $ for dollars." }),
      example: isPercent ? "6" : "5,000 or 5k",
      isAmount: true,
      notZero: `Enter more than 0, ${instead}.`,
      required: hasMatch(saved)
        ? `Enter a limit, ${instead}.`
        : a.match != null
          ? `Enter a limit, like ${isPercent ? "6" : "5,000"}.`
          : undefined,
      hint: !a.k401
        ? "Nothing is matched until you put money in a 401(k)."
        : most != null
          ? a.isNextMatchOpen
            ? undefined // The second step's limit says it for both.
            : `At most ${dollars(most)} a year from your employer.`
          : "For “50% up to 6% of salary”, enter 50 above and 6 here.",
      units: {
        id: "matchUnit",
        chosen: a.matchUnit,
        options: [
          {
            value: "percent",
            short: "%",
            name: "Percent of salary",
            most: 100,
            changes: matchLimitIn("percent", a),
          },
          {
            value: "dollars",
            short: "$",
            name: "Dollars",
            most: 1e6,
            changes: matchLimitIn("dollars", a),
          },
        ],
      },
    };
  },
  nextMatch: () => ({
    kind: "number",
    id: "nextMatch",
    label: "How much it adds after that",
    after: "%",
    most: 1000,
    example: "50",
    isAmount: true,
    notZero: `Enter more than 0, ${OR_REMOVE_STEP}.`,
    required: `Enter an amount, ${OR_REMOVE_STEP}.`,
  }),
  nextMatchLimit: (a) => {
    const isPercent = a.matchUnit === "percent";
    const most = hasNextMatch(a) ? mostAdded(a) : null;
    return {
      kind: "number",
      id: "nextMatchLimit",
      label: isPercent ? "On how much more of your salary" : "On how much more of what you put in",
      ...(isPercent ? { after: "%" as const } : { before: "$" as const }),
      most: isPercent ? 100 : 1e6,
      example: isPercent ? "2" : "2,000 or 2k",
      isAmount: true,
      notZero: `Enter more than 0, ${OR_REMOVE_STEP}.`,
      required: `Enter a limit, ${OR_REMOVE_STEP}.`,
      hint:
        most != null
          ? `At most ${dollars(most)} a year from your employer, with both steps.`
          : isPercent
            ? "For “then 50% of the next 2%”, enter 50 above and 2 here."
            : undefined,
    };
  },
  plan: (a, saved) => {
    const instead = orRemove(!!saved.plan, "stock plan");
    return {
      kind: "number",
      id: "plan",
      label: "Share of salary you put in",
      after: "%",
      most: 100,
      example: "10",
      isAmount: true,
      notZero: `Enter more than 0, ${instead}.`,
      required: saved.plan
        ? `Enter an amount, ${instead}.`
        : (a.planDiscount ?? a.planShares) != null
          ? "Enter an amount, like 10."
          : undefined,
    };
  },
  planDiscount: (a) => ({
    kind: "number",
    id: "planDiscount",
    label: "Discount on the share price",
    after: "%",
    most: MOST_DISCOUNT,
    tooMuch: `Enter ${MOST_DISCOUNT}% or less, the most a standard plan can take off.`,
    example: "10",
    hint: a.planDiscount == null ? `Leave it blank and we’ll assume ${MOST_DISCOUNT}%.` : undefined,
  }),
  planShares: (a) => ({
    kind: "choice",
    id: "planShares",
    label: "What happens to the shares",
    options: [
      { value: "sellAll", name: "Sold right away" },
      { value: "keepAll", name: "Kept" },
      { value: null, name: "Not sure" },
    ],
    hint: a.planShares ? undefined : "We’ll assume they’re sold right away.",
  }),
};
