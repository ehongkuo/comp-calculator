import type { CashPayment, PayInput, RsuVest, SalaryPeriod, WorkPlace } from "./types";
import { utcDate, yearOf } from "./util";

// Which state taxes which pay, when someone changes states. Sources are in README.md.
//
// Everywhere: pay is taxed where the person lives and works when it's paid.
// After leaving a state that also taxes pay earned there, it still taxes its part of stock and bonuses, by the time
// worked there while earning them. A new state with no tax, or with a typed rate, gets only the rest. California, New York
// and Massachusetts tax all of what arrives while someone lives there, and give a credit for the other state's tax.
//
// Time is in months after January 1 of the tax year, and can be negative: -3 is October 1 of the year before.

/** States that tax pay earned there after someone leaves. Add a state here with its yearly rules in taxEngine.ts. */
export const taxesPayEarnedThere = (place: Pick<WorkPlace, "state">) =>
  place.state === "CA" || place.state === "NY" || place.state === "MA";

/** When the pay was earned, in months: from the start of the work to when it's all earned. */
type Earned = [from: number, to: number];

/** Months from January 1 of a year to the start of a date. */
export function monthsInto(date: string, year: number): number {
  const day = utcDate(date);
  const inMonth = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0)).getUTCDate();
  return 12 * (yearOf(date) - year) + day.getUTCMonth() + (day.getUTCDate() - 1) / inMonth;
}
/** The same, to the end of the date. */
export function monthsThrough(date: string, year: number): number {
  const next = utcDate(date);
  next.setUTCDate(next.getUTCDate() + 1);
  return monthsInto(next.toISOString().slice(0, 10), year);
}

export const overlap = (from: number, to: number, start: number, end: number) =>
  Math.max(0, Math.min(to, end) - Math.max(from, start));

/** The place someone is at a time. The first one counts from the beginning. */
export const placeAt = (places: WorkPlace[], month: number): number =>
  Math.max(
    0,
    places.findLastIndex((p) => p.from <= month),
  );

const monthsAt = (places: WorkPlace[], i: number, from: number, to: number) =>
  overlap(from, to, i ? (places[i]?.from ?? 0) : -Infinity, places[i + 1]?.from ?? Infinity);

/**
 * The part of one payment that's each place's own. The parts add up to 1. A place with rules like California's also taxes
 * the parts of the others when it's paid there, and gives a credit.
 */
export function payShares(places: WorkPlace[], paidAt: number, earned?: Earned): number[] {
  const here = placeAt(places, paidAt);
  const shares = places.map(() => 0);
  let rest = 1;
  const home = places[here];
  if (earned && earned[1] > earned[0] && home)
    places.forEach((place, i) => {
      if (i === here || !taxesPayEarnedThere(place) || place.state === home.state) return;
      const share = monthsAt(places, i, ...earned) / (earned[1] - earned[0]);
      shares[i] = share;
      rest -= share;
    });
  shares[here] = Math.max(0, rest);
  return shares;
}

/** The states among the places. Someone who leaves and comes back still has one tax bill from that state. */
export function statesAmong(places: WorkPlace[]): WorkPlace[] {
  return places.filter((p, i) => places.findIndex((q) => isSameState(p, q)) === i);
}
export const isSameState = (
  a: Pick<WorkPlace, "state" | "customStateRate" | "customTaxes">,
  b: Pick<WorkPlace, "state" | "customStateRate" | "customTaxes">,
) =>
  a.state === b.state &&
  a.customStateRate === b.customStateRate &&
  (a.customTaxes ?? null) === (b.customTaxes ?? null);
/** Adds up amounts by place into amounts by state, in the order of `statesAmong`. */
const byState = (places: WorkPlace[], amounts: number[]) =>
  statesAmong(places).map((s) =>
    amounts.reduce((n, v, i) => (places[i] && isSameState(s, places[i]) ? n + v : n), 0),
  );

/** The part of a year of salary paid in each place. */
export function salaryByPlace(places: WorkPlace[], salaries: SalaryPeriod[]): number[] {
  const paid = (from: number, to: number) =>
    salaries.reduce((n, s) => n + s.yearly * overlap(s.from, s.to, from, to), 0);
  const total = paid(0, 12);
  return places.map((p, i) =>
    total > 0
      ? paid(i ? Math.max(0, p.from) : 0, Math.min(12, places[i + 1]?.from ?? 12)) / total
      : Number(i === placeAt(places, 0)),
  );
}
/** The part of a year of salary each state taxes. */
export const salaryShares = (places: WorkPlace[], salaries: SalaryPeriod[]) =>
  byState(places, salaryByPlace(places, salaries));
/** Pay that's the same all year. */
export const ALL_YEAR: SalaryPeriod[] = [{ yearly: 1, from: 0, to: 12 }];

/** The places of a year, with the months counted from its January 1. None when one state has all of it. */
export function placesIn(c: PayInput, year: number): WorkPlace[] | null {
  const shift = 12 * (year - c.taxYear);
  const places = (c.places ?? [])
    .map((p) => ({ ...p, from: p.from - shift }))
    .filter((p, i) => !i || p.from < 12);
  return places.length > 1 ? places : null;
}

export const paymentShares = (places: WorkPlace[], p: CashPayment, year: number) => {
  const at = p.paidAt ?? monthsInto(p.date, year);
  return payShares(places, at, p.earnedFrom == null ? undefined : [p.earnedFrom, at]);
};
type Vest = Pick<RsuVest, "date" | "earnedFrom" | "vestsAt">;
const HALF_A_DAY = 0.5 / 31;
/** When stock arrives, to compare with a move. On a day of the job year, it's just before a move that same day. */
export const vestedAt = ({ date, vestsAt }: Vest, year: number) =>
  vestsAt == null ? monthsInto(date, year) : vestsAt - HALF_A_DAY;
export const vestShares = (places: WorkPlace[], vest: Vest, year: number) =>
  payShares(
    places,
    vestedAt(vest, year),
    vest.earnedFrom == null
      ? undefined
      : [vest.earnedFrom, vest.vestsAt ?? monthsThrough(vest.date, year)],
  );

/** Adds up amounts that are each split between places, by state. */
export function addShares(places: WorkPlace[], rows: { amount: number; shares: number[] }[]) {
  return byState(
    places,
    places.map((_, i) => rows.reduce((n, r) => n + r.amount * (r.shares[i] ?? 0), 0)),
  );
}
