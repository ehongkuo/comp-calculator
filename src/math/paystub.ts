import { limits } from "./taxEngine";
import type {
  Benefit,
  BenefitCategory,
  BenefitSchedule,
  Elections,
  Field,
  PayInput,
  Paystub,
  PaystubAmounts,
} from "./types";
import { monthOf, yearOf } from "./util";

// What confirmed paystubs say about the paychecks still to come. Reading a paystub file is a separate job,
// for issue 14.

const labels = {
  traditional: "Traditional 401(k)",
  roth: "Roth 401(k)",
  mega: "After-tax 401(k)",
  espp: "Stock purchase plan",
  hsa: "HSA",
  health: "Pre-tax benefits",
  post: "Post-tax deductions",
  imputed: "Taxable benefits not paid in cash",
  allowance: "Cash allowance (not taxable)",
  taxableAllowance: "Taxable cash allowance",
};
const recurring = Object.keys(labels) as (keyof typeof labels)[];

/** The paycheck line each kind of benefit belongs to. */
export const benefitField: Record<BenefitCategory, Field | null> = {
  health: "health",
  fsa: "health",
  dependentCare: "health",
  commuter: "health",
  parking: "health",
  post: "post",
  restrictedPost: "post",
  allowance: "allowance",
  taxableAllowance: "taxableAllowance",
  imputed: "imputed",
  employerMedical: null,
};

const byDate = (a: Paystub, b: Paystub) => a.date.localeCompare(b.date);
const regularOnly = (records: Paystub[]) =>
  records.filter((r) => r.kind === "regular").sort(byDate);

export type Baseline = {
  record?: Paystub;
  elections: Elections;
  /** Tax withheld as a part of the wages it was taken from. */
  withholding: { federal?: number; state?: number };
  warnings: string[];
};

/** What the latest regular paystub says will keep happening. */
export function baselineFrom(records: Paystub[], c: PayInput): Baseline {
  const regular = regularOnly(records);
  const last = regular.at(-1);
  const elections: Elections = {};
  const withholding: Baseline["withholding"] = {};
  const warnings: string[] = [];
  if (!last) return { elections, withholding, warnings };

  // Funding above the self-only limit proves family coverage. Age isn't confirmed, so allow the catch-up.
  let coverage = c.hsa.coverage;
  const hsaSoFar = (last.ytd.hsa ?? 0) + (last.ytd.hsaEmployer ?? 0);
  if (hsaSoFar > 0) {
    const l = limits(yearOf(last.date), c.tax);
    if (hsaSoFar > l.hsaFamily + l.hsaCatchup + 0.01)
      warnings.push("HSA funding this year is above the family limit; check the HSA lines.");
    else if (hsaSoFar > l.hsaSingle + l.hsaCatchup + 0.01) coverage = "family";
  }

  // Once a yearly cap is reached, a paystub no longer shows what the person chose.
  const capped = (record: Paystub, key: keyof PaystubAmounts) => {
    const year = yearOf(record.date);
    const l = limits(year, c.tax);
    const age = c.age + year - c.taxYear;
    const y = record.ytd;
    const deferrals = (y.traditional ?? 0) + (y.roth ?? 0);
    const catchup = age >= 60 && age <= 63 ? l.superCatchup : age >= 50 ? l.catchup : 0;
    if (key === "traditional" || key === "roth") {
      return deferrals >= l.deferral + catchup - 0.02;
    }
    const used = y[key];
    if (used == null) return false;
    if (key === "mega") {
      const room = l.total401k - Math.min(l.deferral, deferrals) - (y.employer ?? 0);
      return used >= Math.min(c.retirement.megaAnnualCap ?? Infinity, Math.max(0, room)) - 0.02;
    }
    if (key === "hsa") {
      const full =
        (coverage === "family" ? l.hsaFamily : l.hsaSingle) + (age >= 55 ? l.hsaCatchup : 0);
      const cap = (full * Math.min(12, c.hsa.eligibleMonths)) / 12 - (y.hsaEmployer ?? 0);
      return used >= Math.max(0, cap) - 0.02;
    }
    return key === "espp" && used >= (c.espp.annualPayrollCap || Infinity) - 0.02;
  };

  for (const key of recurring) {
    let source = last;
    if (capped(last, key)) {
      const earlier = regular
        .slice(0, -1)
        .findLast((r) => (r.current[key] ?? 0) > 0 && !capped(r, key));
      if (!earlier) {
        const chosen = c.payroll.elections[key];
        if (chosen) elections[key] = chosen;
        else
          warnings.push(
            `${labels[key]} is already at its yearly cap, so the yearly setting is used until an earlier paystub shows the amount.`,
          );
        continue;
      }
      source = earlier;
    }
    const paid = source.current[key];
    if (paid == null) continue;
    if (key !== "traditional" && key !== "roth" && key !== "mega" && key !== "espp") {
      elections[key] = { mode: "fixed", value: paid, sourceDate: source.date };
      continue;
    }
    const countsBonus = key === "espp" ? c.espp.bonusEligible : c.retirement.bonusEligible;
    const basis = (source.current.salary ?? 0) + (countsBonus ? (source.current.bonus ?? 0) : 0);
    if (basis <= 0) {
      warnings.push(`${labels[key]} has no eligible pay to compare with; confirm the percent.`);
      continue;
    }
    elections[key] = {
      mode: "percent",
      value: paid / Math.max(0.01, basis),
      sourceDate: source.date,
    };
  }

  const v = last.current;
  if (v.federal != null && (v.taxableFederal ?? 0) > 0)
    withholding.federal = v.federal / (v.taxableFederal ?? 1);
  // State withholding here includes local tax.
  const cash = (v.salary ?? 0) + (v.bonus ?? 0);
  if (v.state != null && cash > 0) withholding.state = (v.state + (v.local ?? 0)) / cash;
  return { record: last, elections, withholding, warnings };
}

// How often a benefit is paid. On every paystub means every paycheck; otherwise the usual gap decides.
function cadence(seen: { date: string; current: number }[]): BenefitSchedule | null {
  const paid = seen.filter((o) => o.current > 0);
  if (seen.length < 2 || !paid.length) return null;
  if (paid.length === seen.length) return "paycheck";
  const months = paid.map((o) => yearOf(o.date) * 12 + monthOf(o.date));
  const gaps = months
    .slice(1)
    .map((m, i) => m - (months[i] ?? 0))
    .sort((a, b) => a - b);
  const usual = gaps[Math.floor(gaps.length / 2)];
  return usual === 1 ? "monthly" : usual === 3 ? "quarterly" : usual === 12 ? "annual" : null;
}

const isSpaced = (s: BenefitSchedule) => s === "monthly" || s === "quarterly" || s === "annual";

/** Benefits the regular paystubs show, with the latest amount and how often each is paid. */
export function benefitPlans(records: Paystub[]): Benefit[] {
  const plans = new Map<string, Benefit>();
  const seen = new Map<string, { date: string; current: number }[]>();
  for (const record of regularOnly(records))
    for (const b of record.benefits ?? []) {
      const previous = plans.get(b.id);
      seen.set(b.id, [...(seen.get(b.id) ?? []), { date: record.date, current: b.current ?? 0 }]);
      const skipped = isSpaced(b.schedule) && !((b.current ?? 0) > 0) && previous;
      const current = skipped ? previous.current : b.current;
      plans.set(b.id, { ...b, current: current ?? previous?.current ?? 0 });
    }
  for (const [id, plan] of plans) {
    const history = seen.get(id) ?? [];
    const lastPaid = history.findLast((o) => o.current > 0);
    const chosen = plan.scheduleSet || plan.schedule !== "paycheck";
    if (!chosen) plan.schedule = cadence(history) ?? plan.schedule;
    if (!lastPaid) continue;
    if (isSpaced(plan.schedule)) plan.current = lastPaid.current;
    plan.anchorMonth = monthOf(lastPaid.date);
  }
  return [...plans.values()];
}
