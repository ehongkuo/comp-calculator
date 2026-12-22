import type { Job, Person, Piece, Step } from "../model/pay";
import { payDefaults } from "./compensation";
import { isCaliforniaEstimate, limits } from "./taxEngine";
import type { Espp, Grant, PayInput } from "./types";
import { addMonths, isoDate, merge, utcDate } from "./util";

// Turns what someone entered (src/model/pay.ts) into what the math takes in.
//
// It describes one year of the job, taxed as if it were one full calendar year. Month 1 of the job year
// lands in January and an anniversary lands on December 31, so stock that vests on it counts in the year
// just finished. Percents become fractions here.

/** The year whose tax rules are used. California's 2027 tables aren't published, so its tax is labeled an estimate. */
export const TAX_YEAR = 2027;

/** Something we need before we can show numbers. */
export type Problem =
  | { kind: "missing"; what: "salary" | "state" | "sharePrice" | "jobStart" }
  /** We don't have this state's tax rules, and they haven't given a rate of their own. */
  | { kind: "unsupportedState"; state: string }
  | { kind: "not100Percent"; pieceId: string };

/** Something we assumed or left out, to label wherever the numbers are shown. */
export type Assumption =
  | "age30"
  | "vestsAtGrantPrice"
  | "otherIncomeIsSpousePay"
  | "purchasedSharesSoldRightAway"
  | "onePurchaseAYear"
  | "firstStateAllYear"
  | "statePayrollTaxLeftOut"
  | "typedStateRate"
  /** California hasn't published this year's tax tables, so its income tax uses the last ones, raised for inflation. */
  | "californiaTaxEstimated"
  /** The California rate withheld from bonuses and stock is last year's. It changes what's withheld, not the tax due. */
  | "californiaWithholdingRateEstimated"
  | "onlyFirstMatchCounted"
  | "payElsewhereLeftOut";

export type Translation =
  | {
      ok: true;
      input: PayInput;
      /** The math has one bonus amount. This is what's in it. */
      cash: { bonus: number; oneTimeCash: number };
      yearlySpending: number | null;
      assumptions: Assumption[];
    }
  | { ok: false; problems: Problem[] };

const noWageTax = ["AK", "FL", "NV", "NH", "SD", "TN", "TX", "WA", "WY"];
// These take a small payroll contribution from employees that isn't in the math yet.
const payrollTaxLeftOut = ["AK", "WA"];

/** Whole months from one date to another, rounded up, so an exact anniversary is 12 and a day later is 13. */
function monthsBetween(from: string, to: string): number {
  const whole =
    (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
    Number(to.slice(5, 7)) -
    Number(from.slice(5, 7));
  return addMonths(from, whole) < to ? whole + 1 : whole;
}

const addsTo100 = (steps: Step[]) =>
  Math.abs(steps.reduce((n, s) => n + s.percent, 0) - 100) < 0.01;

/** The last item to have started by a month of the job, or the earliest one if none has. */
const inEffect = <T extends { from: number }>(items: T[], month: number): T | undefined =>
  items.findLast((x) => x.from <= month) ?? items[0];

export function fromPay(person: Person, job: Job, jobYear = 1): Translation {
  const problems: Problem[] = [];
  const assumptions = new Set<Assumption>();
  const need = (what: "salary" | "state" | "sharePrice" | "jobStart") => {
    if (!problems.some((p) => p.kind === "missing" && p.what === what))
      problems.push({ kind: "missing", what });
  };
  const pieces = <K extends Piece["kind"]>(kind: K) =>
    job.pay.filter((p): p is Extract<Piece, { kind: K }> => p.kind === kind);
  /** Months from the start of the job. No date means the start itself. */
  const monthOfJob = (date: { value: string } | null) => {
    if (!date) return 0;
    if (job.start) return Math.max(0, monthsBetween(job.start.value, date.value));
    need("jobStart");
    return 0;
  };
  const startMonth = 12 * (jobYear - 1);

  const salaries = pieces("salary")
    .map((s) => ({ from: monthOfJob(s.start), yearly: s.yearly.value }))
    .sort((a, b) => a.from - b.from);
  /** A raise partway through a year counts for the months after it. */
  const salaryIn = (year: number) => {
    const months = Array.from({ length: 12 }, (_, i) => 12 * (year - 1) + i);
    return months.reduce((n, m) => n + (inEffect(salaries, m)?.yearly ?? 0) / 12, 0);
  };
  const salary = salaryIn(jobYear);
  if (!(salary > 0)) need("salary");

  const bonusIn = (year: number) =>
    pieces("bonus").reduce((n, { amount: { value } }) => {
      return n + (value.unit === "percent" ? (salaryIn(year) * value.amount) / 100 : value.amount);
    }, 0);
  const oneTimeCashIn = (year: number) =>
    pieces("oneTimeCash").reduce((n, p) => {
      const inYear = p.payments.value.filter(
        (s) => Math.floor(s.monthsAfterStart / 12) + 1 === year,
      );
      return n + (p.total.value * inYear.reduce((t, s) => t + s.percent, 0)) / 100;
    }, 0);
  for (const p of pieces("oneTimeCash"))
    if (!addsTo100(p.payments.value)) problems.push({ kind: "not100Percent", pieceId: p.id });

  const grantsIn = (year: number) =>
    pieces("stockGrant").map((g): Grant => {
      const price = job.sharePrice?.value ?? g.grantPrice?.value;
      const grantPrice = g.grantPrice?.value ?? price ?? 1;
      const { unit, amount } = g.total.value;
      if (unit === "shares" && price == null) need("sharePrice");
      const from = monthOfJob(g.start);
      return {
        name: g.id,
        value: unit === "shares" ? amount * grantPrice : amount,
        grantPrice,
        vestPrice: price ?? grantPrice,
        start: `${TAX_YEAR - 1}-12-31`,
        months: 12,
        interval: 1,
        saleMode: saleModes[person.choices.whenSharesVest.value],
        steps: g.vesting.value
          .map((s) => ({
            // Stock that vests on the first day counts in the first month.
            elapsed: Math.max(1, from + s.monthsAfterStart) - 12 * (year - 1),
            fraction: s.percent / 100,
          }))
          .filter((s) => s.elapsed >= 1 && s.elapsed <= 12),
      };
    });
  for (const g of pieces("stockGrant"))
    if (!addsTo100(g.vesting.value)) problems.push({ kind: "not100Percent", pieceId: g.id });
  const grants = grantsIn(jobYear);
  if (grants.length && !job.sharePrice) assumptions.add("vestsAtGrantPrice");

  const places = job.places
    .map((p) => ({ from: monthOfJob(p.start), state: p.state.value, rate: p.taxRatePercent }))
    .sort((a, b) => a.from - b.from);
  const place = inEffect(places, startMonth);
  const state = place?.state;
  const hasRules = state === "CA" || (state != null && noWageTax.includes(state));
  // A state whose rules we have ignores a typed rate.
  const typedRate = hasRules ? null : (place?.rate?.value ?? null);
  if (!state) need("state");
  else if (typedRate != null) assumptions.add("typedStateRate");
  else if (!hasRules) problems.push({ kind: "unsupportedState", state });
  else if (payrollTaxLeftOut.includes(state)) assumptions.add("statePayrollTaxLeftOut");
  // Someone's first place counts from day one, whatever its date.
  if (places.slice(1).some((p) => p.from > startMonth && p.from < startMonth + 12))
    assumptions.add("firstStateAllYear");

  if (problems.length) return { ok: false, problems };

  const { choices } = person;
  const bonus = bonusIn(jobYear);
  const oneTimeCash = oneTimeCashIn(jobYear);
  if (state === "CA" && isCaliforniaEstimate(TAX_YEAR)) {
    assumptions.add("californiaTaxEstimated");
    if (bonus + oneTimeCash > 0 || grants.some((g) => g.steps?.length))
      assumptions.add("californiaWithholdingRateEstimated");
  }
  const ownContribution = (salary * choices.percent401k.value) / 100;
  const savings = pieces("employerSavings");
  const matches = savings.flatMap((s) => (s.match401k ? [s.match401k] : []));
  if (matches.length > 1) assumptions.add("onlyFirstMatchCounted");
  const match = matches[0];
  const matchedPay = Math.min(salary, limits(TAX_YEAR).compensation);
  const matchLimit = match?.limit.value;
  const deductions = (beforeTax: boolean) =>
    pieces("deduction")
      .filter((d) => d.beforeTax.value === beforeTax)
      .reduce((n, d) => n + d.yearly.value / 12, 0);

  const joint = person.filing.value === "marriedJointly";
  const otherIncome = person.otherHouseholdIncome.value;
  if (joint && otherIncome > 0) assumptions.add("otherIncomeIsSpousePay");
  if (person.earnedElsewhere) assumptions.add("payElsewhereLeftOut");
  if (!person.age) assumptions.add("age30");

  // From age 50, last year's pay at this job decides whether catch-up contributions must be Roth.
  const lastYear = jobYear - 1;
  const paidLastYear = lastYear
    ? salaryIn(lastYear) +
      bonusIn(lastYear) +
      oneTimeCashIn(lastYear) +
      grantsIn(lastYear).reduce((n, g) => {
        const vested = (g.steps ?? []).reduce((t, s) => t + s.fraction, 0);
        return n + (g.value / g.grantPrice) * (g.vestPrice ?? 0) * vested;
      }, 0)
    : 0;

  const input = merge(payDefaults(), {
    taxYear: TAX_YEAR,
    age: person.age?.value ?? 30,
    // Every two weeks from January 8 is always 26 paychecks. Some calendars have 27, such as 2027 from January 1.
    firstPayday: `${TAX_YEAR}-01-08`,
    salary,
    bonusPercent: (bonus + oneTimeCash) / salary,
    bonusMonth: pieces("bonus")[0]?.paidInMonth?.value ?? 3,
    grants,
    tax: {
      filing: joint ? "married" : "single",
      state: state === "CA" ? "CA" : typedRate == null ? "none" : "custom",
      customStateRate: (typedRate ?? 0) / 100,
      spouseIncome: joint ? otherIncome : 0,
      otherIncome: joint ? 0 : otherIncome,
    },
    retirement: {
      traditional: choices.type401k.value === "traditional" ? ownContribution : 0,
      roth: choices.type401k.value === "roth" ? ownContribution : 0,
      megaEnabled: choices.afterTax401kYearly.value > 0,
      mega: choices.afterTax401kYearly.value,
      matchRate: (match?.ratePercent.value ?? 0) / 100,
      matchPercent: matchLimit
        ? matchLimit.unit === "percent"
          ? matchLimit.amount / 100
          : matchLimit.amount / matchedPay
        : 0,
      // The person's 401(k) percent is of salary.
      bonusEligible: false,
      priorYearWages: paidLastYear,
    },
    hsa: {
      coverage: choices.hsaCoverage.value === "family" ? "family" : "single",
      employee: choices.hsaYearly.value,
      employer: savings.reduce((n, s) => n + (s.hsaYearly?.value ?? 0), 0),
    },
    benefits: { health: deductions(true), otherPosttax: deductions(false) },
    espp: purchasePlan(),
  });
  const spending = person.monthlySpending;
  return {
    ok: true,
    input,
    cash: { bonus, oneTimeCash },
    yearlySpending: spending ? spending.value * 12 : null,
    assumptions: [...assumptions],
  };

  function purchasePlan(): Partial<Espp> {
    const plan = pieces("stockPurchasePlan")[0];
    if (!plan || !(choices.stockPurchasePercent.value > 0)) return { enabled: false };
    assumptions.add("purchasedSharesSoldRightAway");
    const buys = [...new Set(plan.purchaseMonths.value)].sort((a, b) => a - b);
    const last = buys.at(-1) ?? 12;
    const gap = 12 / Math.max(1, buys.length);
    // The math needs evenly spaced purchases. Otherwise, treat the year as one purchase.
    const even = buys.every((m, i) => m === last - gap * (buys.length - 1 - i));
    if (!even) assumptions.add("onePurchaseAYear");
    const price = job.sharePrice?.value ?? 100;
    return {
      enabled: true,
      rate: choices.stockPurchasePercent.value / 100,
      discount: plan.discountPercent.value / 100,
      lookback: plan.looksBack.value,
      periodMonths: even ? gap : 12,
      // The first day after last year's final purchase.
      start: isoDate(new Date(utcDate(`${TAX_YEAR - 1}-01-01`).setUTCMonth(last))),
      offerPrice: price,
      purchasePrice: price,
      salePrice: price,
      fractional: true,
    };
  }
}

const saleModes = { sellForTax: "cover", sellAll: "sell", keepAll: "hold" } as const;
