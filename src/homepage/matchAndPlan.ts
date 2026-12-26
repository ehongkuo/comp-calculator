import { dollars } from "../flow/words";
import { TAX_YEAR } from "../math/fromPay";
import { limits } from "../math/taxEngine";
import type { Choices, EmployerSavings, PercentOrDollars, StockPurchasePlan } from "../model/pay";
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

// ---- Asking ----

/** The limit in the other unit, keeping what it's worth. */
export function matchLimitIn(unit: Answers["matchUnit"], a: Answers): Partial<Answers> {
  if (unit === a.matchUnit || a.matchLimit == null || !a.salary) return { matchUnit: unit };
  const matchLimit =
    unit === "dollars"
      ? Math.round(a.salary * a.matchLimit) / 100
      : // Not rounded, so switching back gives the same dollars.
        (a.matchLimit / a.salary) * 100;
  return { matchUnit: unit, matchLimit };
}

/** The most the employer can add in a year. Pay above the yearly limit isn't matched. */
function mostAdded(a: Answers): number | null {
  if (!a.match || !a.matchLimit || !a.salary) return null;
  const pay = Math.min(a.salary, limits(TAX_YEAR).compensation);
  const matched = a.matchUnit === "percent" ? (pay * a.matchLimit) / 100 : a.matchLimit;
  return (Math.min(matched, pay) * a.match) / 100;
}

const orRemove = (isSaved: boolean, what: string) =>
  isSaved ? `or choose “Remove ${what}”` : "or leave it blank";

type Ask<T> = (a: Answers, saved: Answers) => T;
export const MATCH_AND_PLAN: {
  match: Ask<NumberQuestion>;
  matchLimit: Ask<NumberQuestion>;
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
          ? `At most ${dollars(most)} a year from your employer.`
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
  plan: (a, saved) => {
    const instead = orRemove(!!saved.plan, "stock purchase plan");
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
