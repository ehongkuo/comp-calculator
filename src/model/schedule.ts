import type { Step } from "./pay";

// How a stock grant's schedule is read and built. The saved record holds only the steps: how many years a grant
// covers, and how much arrives in each, are worked out from them.

export const MOST_YEARS = 6;

/** The percent of a grant that arrives in each year, the first one first. */
export type Yearly = number[];

const yearOf = (step: Step) => Math.max(1, Math.ceil(step.monthsAfterStart / 12));
const rounded = (n: number) => Math.round(n * 1000) / 1000;

export const yearsIn = (steps: Step[]) => Math.max(1, ...steps.map(yearOf));

export const yearlyIn = (steps: Step[]): Yearly =>
  Array.from({ length: yearsIn(steps) }, (_, i) =>
    rounded(steps.reduce((n, s) => (yearOf(s) === i + 1 ? n + s.percent : n), 0)),
  );

export const evenly = (years: number): Yearly => Array.from({ length: years }, () => 100 / years);

/** Close enough to 100% for the math to accept it. */
export const isWhole = (yearly: Yearly) =>
  Math.abs(yearly.reduce((n, percent) => n + percent, 0) - 100) < 0.01;

/** How often stock arrives, and how long the first of it waits (the cliff), both in months. Null is a guess. */
export type Timing = { every: number | null; cliff: number | null };

/** A year, unless the grant is for one year or gives clearly more than an even share up front. Then none. */
export const guessedCliff = (yearly: Yearly) =>
  yearly.length > 1 && (yearly[0] ?? 0) <= 100 / yearly.length + 1 ? 12 : 0;

/**
 * Every 3 months unless they say. A cliff, a year at most, holds back what would have arrived by then and pays it all
 * at once. One no longer than the time between arrivals changes nothing.
 */
export function stepsFor(yearly: Yearly, { every, cliff }: Timing = NOT_SAID): Step[] {
  const wait = cliff ?? guessedCliff(yearly);
  const apart = every ?? 3;
  const times = 12 / apart;
  return yearly.flatMap((percent, year) => {
    const steps = Array.from({ length: times }, (_, i) => ({
      monthsAfterStart: 12 * year + apart * (i + 1),
      percent: percent / times,
    }));
    if (year > 0 || wait <= apart) return steps;
    const first = { monthsAfterStart: wait, percent: percent * (wait / 12) };
    return [first, ...steps.filter((s) => s.monthsAfterStart > wait)];
  });
}
const NOT_SAID: Timing = { every: null, cliff: null };
