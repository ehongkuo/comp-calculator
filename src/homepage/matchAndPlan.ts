import { TAX_YEAR } from "../math/fromPay";
import type { MatchDollars } from "../math/mostSaved";
import { limits } from "../math/taxEngine";
import type {
  Choices,
  EmployerSavings,
  MatchStep,
  PercentOrDollars,
  StockPurchasePlan,
} from "../model/pay";
import type { Answers } from "./answers";
import { answer, assumed, given, typed } from "./value";

// The employer's 401(k) match and the stock purchase plan: their answers, and how they're saved. Their questions
// are in matchAndPlanQuestions.ts.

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
export const MOST_DISCOUNT = 15;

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

// ---- Changing ----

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

/** What closes the second step, and forgets what was typed there. */
export const NO_NEXT_MATCH = {
  isNextMatchOpen: false,
  nextMatch: null,
  nextMatchLimit: null,
} satisfies Partial<Answers>;
