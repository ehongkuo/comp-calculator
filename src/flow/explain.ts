import { type Assumption, taxesPay } from "../math/fromPay";
import type { Job, Person } from "../model/pay";
import { type Amounts, isShown, type PartId, type Period, ROUNDING, type Year } from "./flow";
import {
  amount,
  changesState,
  dollars,
  hasBrackets,
  isIn,
  joined,
  per,
  pool,
  possessive,
  share,
  stateName,
  whenPaid,
} from "./words";

// What each part is, in words. useExplain.ts loads it once someone chooses a part.

/** What each state takes from paychecks. */
const payrollTaxes: Record<string, string> = {
  CA: "disability insurance",
  NY: "family leave and disability insurance",
  MA: "family and medical leave",
};

const stateEstimates: Assumption[] = [
  "californiaTaxEstimated",
  "massachusettsTaxEstimated",
  "newYorkTaxEstimated",
];

/** Why more than one state taxes the year. */
function whyStates({ isCalendar, taxYear, places, twoStates }: Year): string {
  const homes = twoStates.filter((t) => !t.taxesAlone).length;
  const moves = places.filter((p) => p.start?.value.startsWith(`${taxYear}-`)).length;
  // Someone who only moves has one more place than moves.
  if (!isCalendar || places.length - homes <= moves + 1) return "after a move";
  return moves ? "for two jobs and a move" : "for your earlier job and this one";
}

/** Who taxes the pay of someone who lives in one state and works in another. */
function twoStatesText({ twoStates: [two] }: Year, isEstimate: boolean): string | null {
  if (!two) return null;
  const [there, here] = [stateName(two.work), stateName(two.home)];
  const only = (state: string, why: string) =>
    `${isEstimate ? "An estimate of" : "Only"} ${possessive(state)} tax, ${why}.`;
  if (two.taxesAlone || !taxesPay(two.work)) return only(here, "where home is");
  if (!taxesPay(two.home)) return only(there, "where the work is");
  return `${isEstimate ? "An estimate of tax" : "Tax"} for ${there}, where the work is, and ${here}, where home is.`;
}

/** Only the states that take something from this year's paychecks. One they left can still tax stock, but not pay. */
function payrollText({ payrollStates }: Year): string {
  const [state, ...others] = [...new Set(payrollStates)];
  if (!state) return "Social Security and Medicare.";
  const own = others.length
    ? `payroll taxes in ${joined([state, ...others].map(stateName))}`
    : `${possessive(stateName(state))} ${payrollTaxes[state]}`;
  return `Social Security, Medicare, and ${own}.`;
}

/** What a part is, and how much of the pay it is. Two sentences: the amount, then one more. `isShort` is for where the
 * amount is already in sight, and leaves out the first. */
export function explain(
  id: PartId,
  { job, year, shown, period, person, whose }: Explained,
  isShort = false,
): string {
  const { flow, places, taxYear } = year;
  const { parts, links } = flow;
  const stockSoldForTax = links.find((l) => l.from === "vesting" && l.to === "taxes")?.value ?? 0;
  const { months, unit } = ROUNDING[period];
  const fromStock = Math.min(shown.taxes, Math.round(stockSoldForTax / months / unit) * unit);
  const isEstimate = stateEstimates.some((a) => year.assumptions.includes(a));
  const taxed = places.filter((p) => hasBrackets(p) || p.taxRatePercent);
  const taxing = joined([...new Set(taxed.map((p) => stateName(p.state.value)))]);
  const why: Record<PartId, string> = {
    salary: "Paid in cash through the year.",
    bonus: "Paid in cash.",
    oneTimeCash: whenPaid(job),
    earlierJob: `What an earlier job paid in ${taxYear}, before taxes.`,
    otherIncome: "Income from outside this job, which changes how much tax is due.",
    purchasePlan: "What stock plan shares are worth beyond the discounted price paid for them.",
    match: "Added by the employer for money put into the 401(k).",
    matchSaved: "It goes straight into the 401(k), so it can’t be spent now.",
    fromSavings: `More goes out than comes in this ${period === "oneMonth" ? "month" : "year"}, so the rest has to come from somewhere else.`,
    setAside: "Taken from earlier paychecks for the stock bought that month.",
    vesting: "Shares are taxed as pay on the day they arrive.",
    cashPay: "All the cash, before taxes and savings.",
    taxes:
      fromStock > 0
        ? `${amount(shown.taxes - fromStock, period)} comes out of cash and ${dollars(fromStock)} from selling shares.`
        : "Taken out of cash pay.",
    spending: "The amount entered for spending.",
    cash: isShown(parts.spending)
      ? "What’s left after spending."
      : "What reaches the bank account.",
    deductions: "Taken out of paychecks, such as health insurance.",
    k401:
      person.choices.type401k.value === "roth"
        ? "Taxed now, not when it’s taken out."
        : "Lowers income tax now, and is taxed when it’s taken out.",
    afterTax401k: "Saved from money that’s already taxed.",
    hsa: "A health savings account, which isn’t counted for federal income tax.",
    federal: year.assumptions.includes("federalTaxEstimated")
      ? `An estimate, because ${taxYear} tax brackets aren’t published.`
      : `Based on ${taxYear} tax brackets.`,
    state: changesState(year)
      ? !isEstimate && !taxing.includes(" and ")
        ? `${possessive(taxing)} tax on its part of the year.`
        : `${isEstimate ? "An estimate of" : "Each state’s"} tax for ${taxing}, ${whyStates(year)}.`
      : year.twoStates.length
        ? (twoStatesText(year, isEstimate) ?? "")
        : !places.some(hasBrackets)
          ? `A flat rate, not ${possessive(taxing)} real brackets.`
          : year.assumptions.includes("massachusettsTaxEstimated")
            ? "An estimate, because Massachusetts’ figures for the year are still a draft."
            : isEstimate
              ? `An estimate, because ${taxing} hasn’t published its ${taxYear} tax brackets.`
              : `Based on ${possessive(taxing)} ${taxYear} tax ${places.some(isIn("MA")) ? "rates" : "brackets"}.`,
    city: "On top of New York’s tax, for people who live in the city.",
    payroll: payrollText(year),
    waiting: `Taken from paychecks for a stock purchase that happens ${period === "oneMonth" ? "later" : "next year"}.`,
    planShares: "Their full value on the day they’re bought, with tax due once they’re sold.",
    stock: isShown(parts.vesting - parts.stock)
      ? "What’s left after some shares are sold, worth more or less as the share price moves."
      : "Its value moves with the share price.",
  };
  // Settling up happens once, when they file, so a month's tax is only what's withheld in it.
  if (period === "oneMonth")
    for (const tax of ["federal", "state", "city"] as const)
      why[tax] = "What the employer takes out, which can be more or less than the tax due.";
  if (isShort) return why[id];
  const part = share(id, flow);
  const ofPay = part ? `, ${part} of ${whose} ${pool(flow)}` : "";
  return `${amount(shown[id], period)} ${per(period)}${ofPay}. ${why[id]}`;
}
export type Explained = {
  job: Job;
  year: Year;
  shown: Amounts;
  period: Period;
  person: Person;
  whose: "your" | "this";
};
