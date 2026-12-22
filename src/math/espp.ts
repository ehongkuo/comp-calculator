import type { Espp } from "./types";
import { addMonths, isoDate, monthOf, positive, utcDate, yearOf } from "./util";

/** Shares bought on one purchase date. */
export type Lot = {
  grantDate: string;
  purchaseDate: string;
  shares: number;
  cost: number;
  /** Market price when the offering began. */
  grantPrice: number;
  /** Market price on the purchase date. */
  purchasePrice: number;
  discount: number;
};

// Tax on selling one lot from a Section 423 plan. Selling more than 2 years after the offering began and
// more than 1 year after the purchase is a "qualifying" sale: the income taxed at regular rates is the
// smaller of the offering-date discount and the actual gain. Any other sale is taxed on the purchase-date
// discount, even at a loss. Other plans were already taxed on the discount as wages at purchase.
export function sellLot(lot: Lot, saleDate: string, price: number, fee = 0, qualifiedPlan = true) {
  const gross = lot.shares * price;
  const proceeds = Math.max(0, gross - fee);
  const longTerm = saleDate > addMonths(lot.purchaseDate, 12);
  const qualified = qualifiedPlan && longTerm && saleDate > addMonths(lot.grantDate, 24);
  const spread =
    lot.shares * Math.max(0, lot.purchasePrice - lot.cost / Math.max(lot.shares, 1e-20));
  const discountAtStart = lot.shares * lot.grantPrice * lot.discount;
  const ordinary = !qualifiedPlan
    ? 0
    : qualified
      ? Math.max(0, Math.min(discountAtStart, gross - lot.cost))
      : spread;
  const gain = proceeds - lot.cost - (qualifiedPlan ? ordinary : spread);
  return {
    proceeds,
    ordinary,
    longGain: longTerm ? gain : 0,
    shortGain: longTerm ? 0 : gain,
    qualified,
  };
}

/** When the offering that starts on this date ends and buys shares. */
export function offeringDates(e: Espp, grantDate: string) {
  const next = addMonths(grantDate, Math.max(1, Math.round(e.periodMonths)));
  const start = e.start || grantDate;
  const offset = (yearOf(grantDate) - yearOf(start)) * 12 + monthOf(grantDate) - monthOf(start);
  const chosen = e.enrollments?.[grantDate];
  const dayBeforeNext = isoDate(new Date(utcDate(next).getTime() - 86400000));
  const endDate = chosen?.end || (e.end ? addMonths(e.end, offset) : dayBeforeNext);
  return { next, endDate, purchaseDate: chosen?.purchaseDate || endDate };
}

export const holdUntil = (e: Espp, purchaseDate: string) =>
  addMonths(purchaseDate, positive(e.holdMonths));
