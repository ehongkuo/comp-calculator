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

/** A full year of what they chose to save. "max" becomes the most allowed, and other amounts stay as they are. */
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
}) {
  const { limits: l, age, salary, percent401k, afterTax, hsa } = chosen;
  const most = most401k(l, age, salary);
  const own = percent401k === "max" ? most : (salary * percent401k) / 100;
  const saved = Math.min(own, most);
  const room = planRoom(l, salary, saved) - matchOn(saved, chosen.match);
  return {
    own401k: own,
    afterTax: afterTax === "max" ? positive(room) : afterTax,
    hsa: hsa === "max" ? positive(mostHsa(l, age, chosen.isFamily) - chosen.employerHsa) : hsa,
  };
}
