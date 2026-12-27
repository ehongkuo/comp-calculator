import { isShown, type Year } from "./flow";

// Apart from the rest of the month by month view, which only loads when someone opens it.

/** Too little to call one month different from another. */
export const isClose = (a: number, b: number) =>
  Math.abs(a - b) <= Math.max(20, 0.01 * Math.abs(b));

/** Whether the months of any of these years differ. If not, the average already says it all. */
export const monthsDiffer = (years: Year[]) =>
  years.some(({ behind: { pay } }) =>
    pay.months.some((m) => isShown(m.rsu) || !isClose(m.bankCash, pay.months[0]?.bankCash ?? 0)),
  );
