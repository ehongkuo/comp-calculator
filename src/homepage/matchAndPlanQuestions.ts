import { dollars } from "../flow/words";
import { TAX_YEAR } from "../math/fromPay";
import { matchOn } from "../math/mostSaved";
import { limits } from "../math/taxEngine";
import type { Answers } from "./answers";
import { hasMatch, hasNextMatch, MOST_DISCOUNT, matchLimitIn, matchSteps } from "./matchAndPlan";
import type { ChoiceQuestion, NumberQuestion } from "./typed";

// What we ask about the employer's 401(k) match and the stock purchase plan.

/** The most the employer can add in a year. */
function mostAdded(a: Answers): number | null {
  if (!hasMatch(a) || !a.salary) return null;
  return matchOn(Math.min(a.salary, limits(TAX_YEAR).compensation), matchSteps(a));
}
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
