import { calculatePay, type PayYear } from "../math/compensation";
import { isShown, type Year } from "./flow";

// Apart from the rest of the month by month view, which loads after the first screen.

const done = new WeakMap<Year, PayYear["months"]>();
/**
 * The year with two paychecks every month, so no month has an extra one. The year itself counts one every two weeks.
 * That changes how much of the Social Security limit is left when stock arrives, and so how many shares are sold for
 * tax. Here it's the year's count of shares, and its stock plan, so the months add up to the year. The tax those
 * shares cover beyond what these paychecks need counts as federal tax withheld, which is settled at tax time. So the
 * cash each month is still what the withholding rules leave.
 */
export function evenMonths(year: Year): PayYear["months"] {
  const known = done.get(year);
  if (known) return known;
  const { pay, input } = year.behind;
  const even = calculatePay({ ...input, frequency: "semimonthly" });
  const put = pay.espp.contributions / Math.max(0.01, even.espp.contributions);
  const months = even.months.map((m, i) => {
    const same = pay.months[i] ?? m;
    const { rsuSellToCover, esppSpread, esppSaleProceeds, esppRefund } = same;
    const more = rsuSellToCover - m.rsuSellToCover;
    const esppContributions = m.esppContributions * put;
    const plan = (x: typeof m) => x.esppSaleProceeds + x.esppRefund - x.esppContributions;
    return {
      ...m,
      rsuSellToCover,
      federal: m.federal + more,
      withholding: m.withholding + more,
      ...{ esppSpread, esppSaleProceeds, esppRefund, esppContributions },
      bankCash: m.bankCash + (plan({ ...same, esppContributions }) - plan(m)),
    };
  });
  done.set(year, months);
  return months;
}

/** Too little to call one month different from another. */
export const isClose = (a: number, b: number) =>
  Math.abs(a - b) <= Math.max(20, 0.01 * Math.abs(b));

/** Whether the months of any of these years differ. If not, the average already says it all. */
export const monthsDiffer = (years: Year[]) =>
  years.some((year) => {
    const months = evenMonths(year);
    return months.some((m) => isShown(m.rsu) || !isClose(m.bankCash, months[0]?.bankCash ?? 0));
  });
