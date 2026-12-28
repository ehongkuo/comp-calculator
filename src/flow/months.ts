import { addMonths, isoDate, monthOf, utcDate, yearOf } from "../math/util";
import type { IsoDate, Job } from "../model/pay";
import { amounts, connect, type Flow, isShown, takeHome, type Year } from "./flow";
import { evenMonths, isClose } from "./monthsDiffer";
import type { Story } from "./story";
import { dollars, MONTHS } from "./words";

// The 12 months of a year side by side: what each one brings, and how they add up to the year.

/** One month as it really goes, with the tax withheld in it instead of a twelfth of the year's. */
export type Month = {
  flow: Flow;
  /** Money that reaches the bank account. */
  cash: number;
};

/**
 * The year's months, each with what's paid and withheld in it. A stock plan sets money aside from every paycheck, and
 * it comes back in the month the plan buys.
 */
export function toMonths(year: Year): Month[] {
  const { pay, input, monthlySpending: spending } = year.behind;
  return evenMonths(year).map((m) => {
    const isIn = (date: IsoDate) => yearOf(date) === pay.year && monthOf(date) === m.month;
    const once = (input.cashPayments ?? []).filter((p) => p.isOneTime && isIn(p.date));
    const oneTimeCash = Math.min(m.bonus, sum(once.map((p) => p.amount)));
    const bought = pay.espp.lots.filter((x) => isIn(x.purchaseDate));
    const spent = sum(bought.map((x) => x.cost)) + m.esppRefund;
    const planShares = sum(bought.map((x) => (x.held ? x.shares * x.purchasePrice : 0)));
    const left = m.bankCash - spending;
    const sold = m.rsuCash + m.rsuSellToCover;
    const parts: Flow["parts"] = {
      salary: m.salary,
      bonus: m.bonus - oneTimeCash,
      oneTimeCash,
      earlierJob: m.earnedElsewhere,
      otherIncome: m.spouseIncome + m.otherIncome,
      fromSavings: Math.max(0, -left),
      setAside: Math.max(0, spent - m.esppContributions),
      purchasePlan: m.esppSaleProceeds + planShares + m.esppRefund - spent,
      match: m.employer,
      vesting: m.rsu,
      cashPay: 0,
      taxes: m.withholding,
      spending,
      cash: Math.max(0, left),
      deductions: m.benefits,
      k401: m.k401,
      matchSaved: m.employer,
      afterTax401k: m.afterTax401k,
      hsa: m.hsa,
      federal: m.federal,
      state: m.state - m.city,
      city: m.city,
      payroll: m.fica + m.sdi,
      waiting: Math.max(0, m.esppContributions - spent),
      planShares,
      stock: m.rsu - sold,
    };
    const stockTax = m.rsuCash > 0 ? Math.min(m.rsuWithholding, sold) : m.rsuSellToCover;
    return { flow: connect(parts, sold, stockTax), cash: m.bankCash };
  });
}

/** Rounded the same way as the flow for that month, so the two always show the same amounts. */
export type MonthSum = {
  /** "March". */
  name: string;
  /** Cash that reaches the bank account. Below 0 when tax and savings take more than the cash that month. */
  cash: number;
  /** What the stock that arrives is worth, before tax. */
  stock: number;
};

/**
 * What each month is called. `number` is the year of the job. Without a start date, the job starts in January. A year
 * of the job can start partway through a month, and then each month goes by the one it ends in.
 */
export function monthNames(job: Job, year: Year, number: number): string[] {
  const start = job.start?.value;
  if (year.isCalendar || !start) return MONTHS;
  return MONTHS.map((_, i) => {
    const last = utcDate(addMonths(start, 12 * (number - 1) + i + 1));
    last.setUTCDate(last.getUTCDate() - 1);
    return MONTHS[monthOf(isoDate(last)) - 1] ?? "";
  });
}

export const monthSums = (year: Year, names: string[]): MonthSum[] =>
  toMonths(year).map((month, i) => {
    const shown = amounts(month.flow, "oneMonth");
    return { name: names[i] ?? "", cash: takeHome(shown), stock: shown.vesting };
  });

/** The month most like the others: the first of the cash amounts that comes up most often. */
export function normalMonth(months: MonthSum[]): number {
  const alike = months.map((m) => months.filter((other) => isClose(other.cash, m.cash)).length);
  return alike.indexOf(Math.max(...alike));
}

/** Tax still owed when filing, because too little was withheld. Below 0, it's money back. */
export const atTaxTime = (year: Year) =>
  year.behind.pay.taxes.total - sum(evenMonths(year).map((m) => m.withholding));

/** What the 12 months bring, and what settling the year's tax does to it. The three add up exactly. */
export function yearSum(year: Year, months: MonthSum[]) {
  const paid = months.reduce((n, m) => n + m.cash, 0);
  // Under $50, rounding the months could be all of it.
  const isSettled = Math.abs(atTaxTime(year)) < 50;
  const left = isSettled ? paid : Math.round(takeHome(year.flow.parts) / 10) * 10;
  return { paid, owed: paid - left, left };
}

const sum = (values: number[]) => values.reduce((n, v) => n + v, 0);
const list = (names: string[]) => new Intl.ListFormat("en-US").format(names);

/** The headline over the months: a normal one, and which ones bring more or less. */
export function tellMonths(months: MonthSum[]): Story {
  const normal = months[normalMonth(months)]?.cash ?? 0;
  const others = months.filter((m) => !isClose(m.cash, normal));
  const by = (m: MonthSum) => m.cash - normal;
  const [more, less] = [others.filter((m) => by(m) > 0), others.filter((m) => by(m) < 0)];
  const [most, ...rest] = more.toSorted((a, b) => by(b) - by(a));
  // Social Security stops partway through a year for some, which leaves other months a little lower. Only a real drop counts.
  const least = less
    .filter((m) => by(m) < -0.15 * Math.abs(normal))
    .toSorted((a, b) => by(a) - by(b))[0];
  const next = rest[0];
  const texts = [
    most && `${most.name} brings ${dollars(by(most))} more`,
    next &&
      (rest.length > 1
        ? `${rest.length} other months bring up to ${dollars(by(next))} more`
        : `${next.name} ${dollars(by(next))} more`),
    least && `${least.name} ${most ? "" : "brings "}${dollars(-by(least))} less`,
  ].filter((text) => !!text) as string[];
  const cash = texts.length ? `${list(texts)}.` : "Every month brings about the same cash.";
  const stock = months.filter((m) => m.stock > 0).map((m) => m.name);
  const arrives =
    stock.length === 12
      ? " Stock arrives every month."
      : stock.length > 4
        ? ` Stock arrives in ${stock.length} months.`
        : stock.length
          ? ` Stock arrives in ${list(stock)}.`
          : "";
  return {
    title: `A normal month brings ${dollars(normal)} in cash`,
    text: `${cash}${arrives}`,
    note: null,
  };
}

/** More for "How we worked this out", about what one month brings. */
export function monthNotes(job: Job, year: Year): string[] {
  const list = [
    `Each month’s tax is what an employer takes out of two paychecks, by the IRS’s ${year.taxYear} rules (Publication 15-T). We assume a W-4 form with nothing extra on it.`,
    "Employers take a flat 22% federal tax out of bonuses and stock, and 37% past $1,000,000 a year. When that isn’t the tax due, the difference is settled at tax time.",
  ];
  if (!year.isCalendar && job.start?.value.endsWith("-01") && isShown(year.flow.parts.vesting))
    list.push("Stock that arrives on the first of a month shows in the month before.");
  return list;
}
