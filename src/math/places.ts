import type { CashPayment, PayInput, RsuVest, SalaryPeriod, WorkPlace } from "./types";
import { utcDate, yearOf } from "./util";

// Which state taxes which pay, when someone changes states. Sources are in README.md.
//
// Everywhere: pay is taxed where the person lives and works when it's paid.
// After leaving a state that also taxes pay earned there, it still taxes its part of stock and bonuses, by the time
// worked there while earning them. A new state with no tax, or with a typed rate, gets only the rest. California, New York
// and Massachusetts tax all of what arrives while someone lives there, and give a credit for the other state's tax.
//
// Someone can also live in one state and work in another: see twoStates.ts.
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
 *
 * For someone whose home is another state, they're what each state in `taxersIn` taxes: the time worked there for the
 * state they work in, and everything for the one they live in.
 */
export function payShares(places: WorkPlace[], paidAt: number, earned?: Earned): number[] {
  const here = placeAt(places, paidAt);
  const shares = taxersIn(places).map(() => 0);
  let rest = 1;
  const place = places[here];
  const home = place?.home ?? place;
  const isEarned = !!earned && earned[1] > earned[0];
  const workedAt = (i: number) =>
    earned && isEarned ? monthsAt(places, i, ...earned) / (earned[1] - earned[0]) : 0;
  const isSame = (other: WorkPlace) => !!place && isSameState(other, place);
  if (isEarned && home)
    places.forEach((other, i) => {
      if (i === here || !taxesPayEarnedThere(other) || other.state === home.state) return;
      if (place?.home && isSame(other)) return;
      shares[i] = workedAt(i);
      rest -= shares[i];
    });
  if (place?.home) {
    const worked = isEarned
      ? places.reduce((n, other, i) => (isSame(other) ? n + workedAt(i) : n), 0)
      : 1;
    shares[here] = place.home.taxesAlone ? 0 : worked;
    if (taxesPayEarnedThere(place.home)) rest = 1;
  }
  shares[homeOf(places, here)] = Math.max(0, rest);
  return shares;
}

/** The states among the places. Someone who leaves and comes back still has one tax bill from that state. */
export function statesAmong(places: WorkPlace[]): WorkPlace[] {
  return places.filter((p, i) => places.findIndex((q) => isSameState(p, q)) === i);
}
export const isSameState = (
  a: Pick<WorkPlace, "state" | "code" | "customStateRate" | "customTaxes">,
  b: Pick<WorkPlace, "state" | "code" | "customStateRate" | "customTaxes">,
) =>
  a.state === b.state &&
  a.code === b.code &&
  a.customStateRate === b.customStateRate &&
  (a.customTaxes ?? null) === (b.customTaxes ?? null);
/** Adds up amounts by place into amounts by state, in the order of `statesAmong`. */
export const byState = (taxers: WorkPlace[], amounts: number[]) =>
  statesAmong(taxers).map((s) =>
    amounts.reduce((n, v, i) => (taxers[i] && isSameState(s, taxers[i]) ? n + v : n), 0),
  );

/**
 * Every state that can tax the year: where they work in each place, then where they live, for the places that are another
 * state. Parts are listed in this order.
 */
export const taxersIn = (places: WorkPlace[]): WorkPlace[] => [
  ...places,
  ...places.flatMap((p) => (p.home ? [{ ...p.home, from: p.from }] : [])),
];
/** Where the state they live in is among those, for one of the places. */
const homeOf = (places: WorkPlace[], i: number) =>
  places[i]?.home ? places.length + places.slice(0, i).filter((p) => p.home).length : i;
/** Where the state they do the work in is, which takes its own payroll tax. */
const workOf = (places: WorkPlace[], i: number) =>
  places[i]?.home?.worksAtHome ? homeOf(places, i) : i;
/** Moves each place's part to the state that counts it. */
const movedTo = (
  places: WorkPlace[],
  parts: number[],
  where: (places: WorkPlace[], i: number) => number,
) => {
  const moved = taxersIn(places).map(() => 0);
  parts.forEach((part, i) => {
    moved[where(places, i)] = part;
  });
  return moved;
};
/** Each place's part, for the state they live in then. */
export const byHome = (places: WorkPlace[], parts: number[]) => movedTo(places, parts, homeOf);
/** Each place's part, for the state they do the work in. */
export const byWork = (places: WorkPlace[], parts: number[]) => movedTo(places, parts, workOf);
/** Each place's part of pay for working there. With a home in another state, both can tax all of it. */
export const byTaxer = (places: WorkPlace[], parts: number[]) =>
  byHome(places, parts).map(
    (part, i) => part || (places[i]?.home?.taxesAlone ? 0 : (parts[i] ?? 0)),
  );
export const only = (places: WorkPlace[], i: number) => places.map((_, j) => Number(i === j));

/** Pay that two states tax, and which of them gives a credit for the other's tax. */
export type Twice = { from: number; by: number; share: number };
/** Who gives a credit to whom for pay earned in place `i`, for someone living in place `here`. */
const creditFor = (places: WorkPlace[], here: number, i: number, share: number): Twice[] => {
  const home = homeOf(places, here);
  const credit = i === here ? places[here]?.home?.credit : "home";
  if (i === home || !(share > 0) || !credit || credit === "none") return [];
  return [credit === "work" ? { from: i, by: home, share } : { from: home, by: i, share }];
};
/** The same for pay that's all for working in one place, such as salary. */
export const salaryTwice = (places: WorkPlace[], i: number): Twice[] =>
  places[i]?.home && !places[i].home.taxesAlone ? creditFor(places, i, i, 1) : [];
/** The same for one payment, from the parts `payShares` gives. */
export function paidTwice(places: WorkPlace[], paidAt: number, shares: number[]): Twice[] {
  const here = placeAt(places, paidAt);
  const place = places[here];
  if (!place || (!place.home && !taxesPayEarnedThere(place))) return [];
  return places.flatMap((_, i) => creditFor(places, here, i, shares[i] ?? 0));
}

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
/** Pay that's the same all year. */
export const ALL_YEAR: SalaryPeriod[] = [{ yearly: 1, from: 0, to: 12 }];

/** The places of a year, with the months counted from its January 1. None when one state is all there is. */
export function placesIn(c: PayInput, year: number): WorkPlace[] | null {
  const shift = 12 * (year - c.taxYear);
  const places = (c.places ?? [])
    .map((p) => ({ ...p, from: p.from - shift }))
    .filter((p, i) => !i || p.from < 12);
  return places.length > 1 || places[0]?.home ? places : null;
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
  const taxers = taxersIn(places);
  return byState(
    taxers,
    taxers.map((_, i) => rows.reduce((n, r) => n + r.amount * (r.shares[i] ?? 0), 0)),
  );
}
