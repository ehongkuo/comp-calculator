import { esppFmvLimit, esppPurchase, vestSteps } from "./equitySchedule";
import { holdUntil, type Lot, offeringDates, sellLot } from "./espp";
import type { Paycheck } from "./payrollCalendar";
import type { PastYear, PayInput, RsuVest } from "./types";
import { addMonths, clamp, isoDate, monthOf, positive, utcDate, yearOf } from "./util";

// Stock for one calendar year: grants as they vest, and stock purchase plan deductions, purchases and sales.

export type EquityMonth = {
  rsu: number;
  rsuCash: number;
  rsuCoverEligible: number;
  /** Discount from a plan that isn't Section 423, taxed as wages at purchase. */
  esppSpread: number;
  esppContrib: number;
  esppProceeds: number;
  esppRefund: number;
  ordinary: number;
  shortGain: number;
  longGain: number;
};
export type SoldLot = Lot & {
  saleDate: string;
  refund: number;
  proceeds: number;
  ordinary: number;
  longGain: number;
  shortGain: number;
  qualified: boolean;
  held: boolean;
};
export type YearOptions = {
  employed?: boolean | undefined;
  stopYear?: number | undefined;
  history?: Record<number, PastYear> | undefined;
};

const notSold = { proceeds: 0, ordinary: 0, longGain: 0, shortGain: 0, qualified: false };

/** Paydays from the start of the job on. */
export function paydays(c: PayInput, year: number): string[] {
  const all = allPaydays(c, year);
  const { startDate } = c;
  if (!startDate || yearOf(startDate) < year) return all;
  const worked = all.filter((d) => d >= startDate);
  // Too late in the year for a payday, so it's paid on the last day.
  return worked.length || yearOf(startDate) > year ? worked : [`${year}-12-31`];
}

const paydayCache = new Map<string, string[]>();
/** Every payday in the year, whether or not they had started. */
export function allPaydays(c: PayInput, year: number): string[] {
  const key = `${c.frequency}:${c.firstPayday}:${year}`;
  const known = paydayCache.get(key);
  if (known) return known;
  const days: string[] = [];
  if (c.frequency === "biweekly" || c.frequency === "weekly") {
    const step = c.frequency === "weekly" ? 7 : 14;
    const d = utcDate(c.firstPayday);
    if (!Number.isFinite(d.getTime())) throw new Error("Enter a valid payday.");
    const toStart = (utcDate(`${year}-01-01`).getTime() - d.getTime()) / 86400000;
    d.setUTCDate(d.getUTCDate() + Math.ceil(toStart / step) * step);
    while (d.getUTCFullYear() === year) {
      days.push(isoDate(d));
      d.setUTCDate(d.getUTCDate() + step);
    }
  } else
    for (let m = 0; m < 12; m++) {
      if (c.frequency === "semimonthly") days.push(`${year}-${String(m + 1).padStart(2, "0")}-15`);
      days.push(isoDate(new Date(Date.UTC(year, m + 1, 0, 12))));
    }
  paydayCache.set(key, days);
  return days;
}

export function equityYear(
  c: PayInput,
  year: number,
  salary: number,
  bonus: number,
  options: YearOptions,
  checks?: Paycheck[],
) {
  const months: EquityMonth[] = Array.from({ length: 12 }, () => ({
    rsu: 0,
    rsuCash: 0,
    rsuCoverEligible: 0,
    esppSpread: 0,
    esppContrib: 0,
    esppProceeds: 0,
    esppRefund: 0,
    ordinary: 0,
    shortGain: 0,
    longGain: 0,
  }));
  const inMonth = (date: string, change: (m: EquityMonth) => void) => {
    const m = months[monthOf(date) - 1];
    if (m) change(m);
  };
  const worked = (y: number) =>
    !(options.stopYear && y >= options.stopYear) &&
    options.history?.[y]?.employed !== false &&
    !(y === year && options.employed === false);
  /** Shares still owned at the end of the year. */
  let stockAssets = 0;

  const growth = (y: number) => (1 + c.stockGrowth) ** Math.max(0, y - c.taxYear);
  // A price the person set stays flat until a vest. Growth only applies to shares they keep.
  const vestGrowth = (y: number) => (positive(c.sharePrice) ? 1 : growth(y));
  const rsuVests: RsuVest[] = [];
  const grants = c.grants.flatMap((g, grantIndex) => {
    const copies = g.repeat ? Math.max(0, year - yearOf(g.start) + 1) : 1;
    return Array.from({ length: copies }, (_, i) => ({
      ...g,
      grantIndex,
      start: g.repeat ? addMonths(g.start, 12 * i) : g.start,
    }));
  });
  for (const grant of grants) {
    const grantPrice = positive(grant.grantPrice) || 100;
    const vestPrice = positive(grant.vestPrice) || grantPrice;
    const mode = grant.saleMode ?? "cover";
    for (const { elapsed, fraction, vestsAt } of vestSteps(grant)) {
      const date = addMonths(grant.start, elapsed);
      const y = yearOf(date);
      if (y < c.taxYear || y > year || !worked(y)) continue;
      const shares = (positive(grant.value) * fraction) / grantPrice;
      const value = shares * vestPrice * vestGrowth(y);
      if (mode !== "sell") stockAssets += (value / growth(y)) * growth(year);
      if (y !== year) continue;
      inMonth(date, (m) => {
        m.rsu += value;
        if (mode === "sell") m.rsuCash += value;
        if (mode === "cover") m.rsuCoverEligible += value;
      });
      rsuVests.push({
        grantIndex: grant.grantIndex,
        name: grant.name || "RSU grant",
        date,
        shares,
        value,
        mode,
        earnedFrom: grant.earnedFrom,
        vestsAt,
      });
    }
  }

  const esppByDate: Record<string, number> = {};
  const lots: SoldLot[] = [];
  if (c.espp.enabled) purchasePlan();
  return { months, stockAssets, lots, rsuVests, esppByDate };

  function purchasePlan() {
    const e = c.espp;
    const period = Math.max(1, Math.round(e.periodMonths));
    const start = e.start || `${c.taxYear}-01-01`;
    const usedFmv = new Map<number, number>();
    const usedPayroll = new Map<number, number>();
    const uploaded = (payday: string) =>
      checks?.find((x) => x.date === payday)?.source === "uploaded";

    /** Taken from paychecks during one offering, up to the end of the modeled year. */
    const collect = (grantDate: string, rate: number) => {
      const { next, endDate, purchaseDate } = offeringDates(e, grantDate);
      let cash = 0;
      for (let y = yearOf(grantDate); y <= Math.min(year, yearOf(purchaseDate)); y++) {
        if (!worked(y)) continue;
        const past = options.history?.[y];
        const annual =
          y === year
            ? salary
            : (past?.salary ?? c.salary * (1 + c.salaryGrowth) ** Math.max(0, y - c.taxYear));
        const annualBonus = y === year ? bonus : annual * (past?.bonusPercent ?? c.bonusPercent);
        const real = y === year ? checks : undefined;
        const days = real ? real.map((x) => x.date) : paydays(c, y);
        // Pay from the start date on is spread over the days since. An earlier year's is a full year of salary.
        const count = y === year ? days.length : allPaydays(c, y).length;
        const bonusDays = days.filter((d) => monthOf(d) === c.bonusMonth).length;
        for (const payday of days) {
          if (payday < grantDate || payday >= next || payday > endDate || payday > purchaseDate)
            continue;
          if (e.employmentStart && payday < e.employmentStart) continue;
          if (e.employmentEnd && payday > e.employmentEnd) continue;
          const isReal = uploaded(payday);
          if (
            !isReal &&
            e.stopAtAnnualLimit &&
            (usedFmv.get(y) ?? 0) >= esppFmvLimit(e, y) - 0.000001
          )
            continue;
          let deduction = (annual / count) * rate;
          if (e.bonusEligible && monthOf(payday) === c.bonusMonth)
            deduction += (annualBonus / Math.max(1, bonusDays)) * rate;
          if (real)
            deduction = real.filter((x) => x.date === payday).reduce((n, x) => n + x.espp, 0);
          if (e.payrollRounding) deduction = Math.round(deduction * 100) / 100;
          const used = usedPayroll.get(y) ?? 0;
          if (!isReal)
            deduction = Math.min(
              deduction,
              Math.max(0, (positive(e.annualPayrollCap) || Infinity) - used),
            );
          usedPayroll.set(y, used + deduction);
          cash += deduction;
          if (y !== year) continue;
          esppByDate[payday] = deduction;
          inMonth(payday, (m) => {
            m.esppContrib += deduction;
          });
        }
      }
      return cash;
    };

    for (let i = 0; i < 1200; i++) {
      const grantDate = addMonths(start, i * period);
      if (yearOf(grantDate) > year) break;
      const election = e.enrollments?.[grantDate];
      const joined = !e.firstEnrollmentDate || grantDate >= e.firstEnrollmentDate;
      if (!(election?.enrolled ?? ((e.autoEnroll ?? true) && joined))) continue;
      const { purchaseDate } = offeringDates(e, grantDate);
      const boughtIn = yearOf(purchaseDate);
      const cash = collect(
        grantDate,
        clamp(election?.rate ?? e.rate, e.minRate ?? 0, e.maxRate ?? 1),
      );
      if (e.employmentEnd && e.employmentEnd < purchaseDate) {
        if (yearOf(e.employmentEnd) === year)
          inMonth(e.employmentEnd, (m) => {
            m.esppRefund += cash;
          });
        continue;
      }
      if (boughtIn > year) {
        stockAssets += cash;
        continue;
      }
      // The $25,000 limit is tracked by purchase year and shared by every offering. The rule itself
      // (Reg. 1.423-2(i)) can allow more when an offering spans a year with unused room, never less.
      const used = usedFmv.get(boughtIn) ?? 0;
      // Offerings after the modeled year start at today's price, since the typed one is for this offering.
      const laterPrice =
        positive(c.sharePrice) && yearOf(grantDate) > c.taxYear ? c.sharePrice : e.offerPrice;
      const buy = esppPurchase(e, {
        cash,
        offerPrice: election?.offerPrice ?? laterPrice,
        purchasePrice: election?.purchasePrice ?? e.purchasePrice,
        fmvRoom: esppFmvLimit(e, boughtIn) - used,
      });
      usedFmv.set(boughtIn, used + buy.shares * buy.grantPrice);
      const saleDate = holdUntil(e, purchaseDate);
      const soldIn = e.holdShares ? Infinity : yearOf(saleDate);
      const lot: Lot = {
        grantDate,
        purchaseDate,
        shares: buy.shares,
        cost: buy.cost,
        grantPrice: buy.grantPrice,
        purchasePrice: buy.marketPrice,
        discount: buy.discount,
      };
      const sale = e.holdShares
        ? notSold
        : sellLot(lot, saleDate, election?.salePrice ?? e.salePrice, e.fee, e.qualifiedPlan);
      if (boughtIn === year)
        inMonth(purchaseDate, (m) => {
          m.esppRefund += buy.refund;
          if (!e.qualifiedPlan) m.esppSpread += buy.shares * (buy.marketPrice - buy.price);
        });
      if (soldIn === year)
        inMonth(saleDate, (m) => {
          m.esppProceeds += sale.proceeds;
          m.ordinary += sale.ordinary;
          m.shortGain += sale.shortGain;
          m.longGain += sale.longGain;
        });
      if (soldIn > year) stockAssets += buy.shares * buy.marketPrice;
      if (boughtIn === year || soldIn === year)
        lots.push({ ...lot, ...sale, saleDate, refund: buy.refund, held: e.holdShares });
    }
  }
}
export type EquityYear = ReturnType<typeof equityYear>;
