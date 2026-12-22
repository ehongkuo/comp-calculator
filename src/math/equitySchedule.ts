import { limits } from "./taxEngine";
import type { Espp, Grant, VestStep } from "./types";
import { clamp, positive } from "./util";

const wholeMonths = (n: number | undefined, fallback: number) =>
  Math.max(1, Math.round(n || fallback));

/** Percent of the grant that vests in each year. */
export function allocations(g: Grant): number[] {
  const months = wholeMonths(g.months, 48);
  const years = Math.ceil(months / 12);
  const given = g.annualAllocations;
  if (!given)
    return Array.from({ length: years }, (_, i) => (Math.min(12, months - i * 12) / months) * 100);
  if (
    given.length !== years ||
    given.some((x) => !Number.isFinite(x) || x < 0) ||
    Math.abs(given.reduce((n, x) => n + x, 0) - 100) > 0.0001
  )
    throw new Error(`Annual grant allocations must have ${years} entries totaling 100%.`);
  return given;
}

/** The part of the grant earned after this many months, from 0 to 1, before any wait or interval. */
export function cumulative(g: Grant, elapsed: number): number {
  const months = wholeMonths(g.months, 48);
  return allocations(g).reduce(
    (n, percent, i) =>
      n + (percent / 100) * clamp((elapsed - i * 12) / Math.min(12, months - i * 12), 0, 1),
    0,
  );
}

/** Every vest: months after the start, and the part of the grant that arrives. */
export function vestSteps(g: Grant): VestStep[] {
  if (g.steps) return g.steps;
  const months = wholeMonths(g.months, 48);
  const interval = wholeMonths(g.interval, 3);
  const cliff = clamp(g.cliff, 0, months);
  const steps: VestStep[] = [];
  let vested = 0;
  for (let elapsed = 1; elapsed <= months; elapsed++) {
    if (elapsed < cliff) continue;
    if (elapsed % interval !== 0 && elapsed !== cliff && elapsed !== months) continue;
    steps.push({ elapsed, fraction: cumulative(g, elapsed) - cumulative(g, vested) });
    vested = elapsed;
  }
  return steps;
}

// A Section 423 plan can sell someone at most $25,000 of stock a year, valued at the offering-date price.
// A plan may set a lower limit, never a higher one.
export function esppFmvLimit(e: Espp, year: number): number {
  return Math.min(limits(year).espp, positive(e.annualFmvLimit));
}

/** One purchase. `fmvRoom` is what's left of the yearly limit, which non-qualified plans don't have. */
export function esppPurchase(
  e: Espp,
  buy: { cash: number; offerPrice: number; purchasePrice: number; fmvRoom: number },
) {
  const grantPrice = Math.max(0.01, buy.offerPrice);
  const marketPrice = Math.max(0.01, buy.purchasePrice);
  const discount = clamp(e.discount, 0, 0.99);
  const price = (e.lookback ? Math.min(grantPrice, marketPrice) : marketPrice) * (1 - discount);
  const most = Math.min(
    buy.cash / price,
    positive(e.shareCap) || Infinity,
    e.qualifiedPlan ? positive(buy.fmvRoom) / grantPrice : Infinity,
  );
  const shares = e.fractional ? most : Math.floor(most);
  const cost = shares * price;
  return { shares, price, cost, refund: buy.cash - cost, grantPrice, marketPrice, discount };
}
