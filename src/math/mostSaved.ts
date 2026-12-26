import type { OrMax } from "../model/pay";
import type { Limits } from "./taxEngine";
import { positive } from "./util";

// The most someone can save in a year, by the IRS limits in taxEngine.ts. The sources are in README.md.

/** What someone can add to a 401(k) on top of the regular limit, by the age they reach that year. */
export const catchUp = (l: Limits, age: number) =>
  age >= 60 && age <= 63 ? l.superCatchup : age >= 50 ? l.catchup : 0;

/** The most of their own pay in a traditional or Roth 401(k). It can't be more than they're paid. */
export const most401k = (l: Limits, age: number, pay: number) =>
  Math.min(pay, l.compensation, l.deferral + catchUp(l, age));

/** The most from them and their employer together. Catch-up money sits on top of it. */
export const mostInPlan = (l: Limits, pay: number) => Math.min(pay, l.compensation, l.total401k);

/** What's left of that for after-tax money and the employer, after what they put in themselves. */
export const planRoom = (l: Limits, pay: number, own: number) =>
  mostInPlan(l, pay) - Math.min(l.deferral, own);

/** The most in an HSA from them and their employer together. */
export const mostHsa = (l: Limits, age: number, isFamily: boolean) =>
  (isFamily ? l.hsaFamily : l.hsaSingle) + (age >= 55 ? l.hsaCatchup : 0);

/** One step of an employer match: what it adds to each dollar, and how many of the person's dollars it covers. */
export type MatchDollars = { rate: number; upTo: number };
/** What the employer adds. Each step starts where the one before it stops. */
export function matchOn(own: number, steps: MatchDollars[]): number {
  let left = own;
  return steps.reduce((sum, { rate, upTo }) => {
    const matched = Math.min(left, upTo);
    left -= matched;
    return sum + matched * rate;
  }, 0);
}

/**
 * What they chose to save in a year, from this job's pay in it. "max" becomes the most allowed, and other amounts stay as
 * they are. Starting partway through a year doesn't lower the 401(k) limits, but an HSA's is by the month.
 */
export function savingsFor(chosen: {
  limits: Limits;
  age: number;
  salary: number;
  percent401k: OrMax;
  afterTax: OrMax;
  hsa: OrMax;
  isFamily: boolean;
  match: MatchDollars[];
  employerHsa: number;
  /** Months of the year with a health plan that allows an HSA, counted on the first of each. */
  hsaMonths: number;
}) {
  const { limits: l, age, salary, percent401k, afterTax, hsa } = chosen;
  const most = most401k(l, age, salary);
  const own = percent401k === "max" ? most : (salary * percent401k) / 100;
  const saved = Math.min(own, most);
  const room = planRoom(l, salary, saved) - matchOn(saved, chosen.match);
  const mostInHsa = (mostHsa(l, age, chosen.isFamily) * chosen.hsaMonths) / 12;
  return {
    own401k: own,
    // Catch-up money doesn't use up the room, but it does use up their pay.
    afterTax: afterTax === "max" ? positive(Math.min(room, salary - saved)) : afterTax,
    hsa: hsa === "max" ? positive(mostInHsa - chosen.employerHsa) : hsa,
  };
}
