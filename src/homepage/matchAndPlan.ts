import type { Choices, EmployerSavings, PercentOrDollars, StockPurchasePlan } from "../model/pay";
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
  /** Percent of salary put into the stock purchase plan. */
  plan: number | null;
  planDiscount: number | null;
  planShares: Choices["whenPlanBuys"]["value"] | null;
};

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
    // Without the plan itself, the percent buys nothing.
    plan: (plan && given(choices.stockPurchasePercent)) || null,
    planDiscount: given(plan?.discountPercent),
    planShares: given(choices.whenPlanBuys),
  };
}

export const hasMatch = (a: Answers) => !!a.match && !!a.matchLimit;

/** The match, once both amounts are there. Null changes nothing. */
export function matchPiece(a: Answers, old: EmployerSavings | undefined): EmployerSavings | null {
  if (!a.match || !a.matchLimit) return null;
  const limit = { unit: a.matchUnit, amount: a.matchLimit };
  return {
    ...(old ?? { kind: "employerSavings", id: "employer-savings", hsaYearly: null }),
    match401k: {
      ratePercent: answer(a.match, old?.match401k?.ratePercent, typed(a.match)),
      limit: answer(limit, old?.match401k?.limit, typed(limit)),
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
