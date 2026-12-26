import { dollars } from "../flow/words";
import { TAX_YEAR } from "../math/fromPay";
import { catchUp, most401k, mostInPlan, savingsFor } from "../math/mostSaved";
import { limits } from "../math/taxEngine";
import type { Answers } from "./answers";

// What "Max" fills in for each kind of savings, and which IRS limit that is.

/** Answers that can be the most allowed. */
export type CanMax = "k401" | "afterTax" | "hsa";
export type Max = {
  /** Whose button it is, for screen readers. */
  name: string;
  isOn: boolean;
  /** What goes in the field. */
  fills: number;
  /** The limit behind it. */
  says: string;
};

export function maxOf(id: CanMax, a: Answers): Max {
  const l = limits(TAX_YEAR);
  const age = a.age ?? 30;
  const salary = a.salary ?? 0;
  const isFamily = a.hsaCovers === "family";
  const pay = Math.min(salary, l.compensation);
  const matchLimit =
    a.matchUnit === "percent" ? (pay * (a.matchLimit ?? 0)) / 100 : (a.matchLimit ?? 0);
  const isOn = a[id] === "max";
  const saves = savingsFor({
    limits: l,
    age,
    salary,
    percent401k: id === "k401" ? "max" : (a.k401 ?? 0),
    afterTax: "max",
    hsa: "max",
    isFamily,
    matchOn: (own) => (Math.min(own, matchLimit, pay) * (a.match ?? 0)) / 100,
    employerHsa: 0,
    hsaMonths: 12,
  });

  if (id === "k401") {
    const most = most401k(l, age, Infinity);
    const isAll = saves.own401k < most;
    const extra = catchUp(l, age);
    const who = !extra
      ? "under age 50"
      : extra === l.superCatchup
        ? "at ages 60 to 63"
        : "from age 50";
    return {
      name: "401(k)",
      isOn,
      fills: salary ? (saves.own401k / salary) * 100 : 0,
      says: isAll
        ? `All of your salary, which is less than the ${TAX_YEAR} IRS limit of ${dollars(most)}.`
        : `${dollars(most)} a year, the ${TAX_YEAR} IRS limit ${who}.`,
    };
  }
  if (id === "afterTax") {
    const whole = mostInPlan(l, salary);
    const share = a.k401 === "max" ? 100 : (a.k401 ?? 0);
    const own = Math.min((share * salary) / 100, most401k(l, age, salary));
    // Their pay runs out before the limit does, so the match has nothing to do with it.
    const isPay = saves.afterTax >= salary - own;
    const limit =
      isPay || whole < l.total401k
        ? `your ${dollars(salary)} salary`
        : `the ${TAX_YEAR} IRS limit of ${dollars(whole)}`;
    const hasMatch = !isPay && !!a.match && !!a.matchLimit;
    // Without this, the amounts don't seem to add up from age 50.
    const extra =
      !isPay && own > l.deferral
        ? `, not counting the ${dollars(own - l.deferral)} extra from age 50`
        : "";
    return {
      name: "after-tax 401(k)",
      isOn,
      fills: Math.floor(saves.afterTax),
      says: `What’s left of ${limit} after your 401(k)${hasMatch ? " and its match" : ""}${extra}. Your plan may allow less.`,
    };
  }
  return {
    name: "HSA",
    isOn,
    fills: saves.hsa,
    says: `The ${TAX_YEAR} IRS limit for ${isFamily ? "a family" : "one person"}${age >= 55 ? `, with ${dollars(l.hsaCatchup)} more from age 55` : ""}.`,
  };
}
