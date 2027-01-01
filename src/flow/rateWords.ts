import type { Bill, TaxLine } from "../math/bill";
import { TAX_YEAR, taxedSavings } from "../math/fromPay";
import type { Year } from "./flow";
import { dollars, stateName } from "./words";

// What "Tax rates and official sources" says about each tax.

/** 0.0145 is "1.45%". */
const rateText = (rate: number) => `${Number((rate * 100).toFixed(3))}%`;
const list = (items: string[]) => new Intl.ListFormat("en-US").format(items);

/** The states behind a bill. Two with the same typed rate share one, unless only one of them taxes some savings. */
function namesOf(bill: Bill, year: Year): string {
  if (bill.state !== "custom") return stateName(bill.state ?? "");
  if (bill.code) return stateName(bill.code);
  const [line] = bill.lines;
  const same = year.places.filter(
    ({ state, taxRatePercent }) =>
      taxRatePercent &&
      Math.abs(taxRatePercent.value / 100 - (line?.rate ?? 0)) < 1e-9 &&
      (taxedSavings[state.value] ?? null) === (bill.customTaxes ?? null),
  );
  return list([...new Set(same.map((p) => stateName(p.state.value)))]) || "State";
}

export function billTitle(bill: Bill, year: Year): string {
  if (bill.id === "federal") return "Federal income tax";
  if (bill.id === "city") return "New York City tax";
  if (bill.id === "payroll") return "Payroll taxes";
  return `${namesOf(bill, year)} income tax`;
}

/** What the rates apply to, and why they might not match the official page exactly. */
export function billText(bill: Bill, year: Year): string {
  const { taxable, state, id } = bill;
  const estimate = estimateText(bill, year);
  const withEstimate = (text: string) => (estimate ? `${text} ${estimate}` : text);
  if (taxable == null) return withEstimate("Taken from pay, with no standard deduction.");
  const hasPretax = bill.pretax > 0.5;
  if (state === "custom")
    return hasPretax
      ? "The flat rate you entered, on income after money taken out before tax. It has no brackets or deductions."
      : "The flat rate you entered, with no brackets or deductions.";
  const whole = wholeDollars(bill, taxable);
  const deduction = hasPretax ? whole.deduction : bill.deduction;
  const less = bill.isItemized
    ? `${dollars(deduction)} deducted for state and local tax`
    : id === "federal"
      ? `the standard deduction of ${dollars(deduction)}`
      : `${dollars(deduction)} in deductions`;
  const whose = bill.lines.some((l) => l.kind === "part") ? "the whole year’s " : "";
  if (!hasPretax) return withEstimate(`On ${dollars(taxable)} of ${whose}income, after ${less}.`);
  // Each amount on its own, or the deduction looks like it should hold the 401(k) too.
  return withEstimate(
    `On ${dollars(whole.taxable)} of ${whose}${dollars(whole.pay)} in income, after ${dollars(whole.pretax)} taken out before tax and ${less}.`,
  );
}

/**
 * To the dollar, so the amounts add up. Rounding each one can leave them a dollar apart. What they typed stays exact, and
 * so does a deduction that's a whole number in the rules, so the least familiar amount takes the difference.
 */
function wholeDollars({ pay, deduction, pretax }: Bill, taxable: number) {
  const whole = {
    pay: Math.round(pay),
    pretax: Math.round(pretax),
    deduction: Math.round(deduction),
    taxable: Math.round(taxable),
  };
  const apart = whole.pay - whole.pretax - whole.deduction - whole.taxable;
  // Further apart isn't rounding: the deductions came to more than the pay.
  if (Math.abs(apart) <= 2) whole[Number.isInteger(deduction) ? "taxable" : "deduction"] += apart;
  return whole;
}

function estimateText({ id, state, lines }: Bill, { assumptions, taxYear }: Year): string | null {
  const has = (a: Year["assumptions"][number]) => assumptions.includes(a);
  if (id === "federal" && has("federalTaxEstimated"))
    return `These are ${TAX_YEAR}’s brackets, raised for inflation to ${taxYear}.`;
  const paid = (kind: TaxLine["kind"]) => lines.find((l) => l.kind === kind)?.on ?? 0;
  // Medicare has no limit, so less pay in Social Security means its limit was reached.
  const isLimited = paid("medicare") - paid("socialSecurity") > 0.5;
  if (id === "payroll" && isLimited && has("federalTaxEstimated"))
    return `The Social Security limit is ${TAX_YEAR}’s, raised for inflation to ${taxYear}.`;
  if (state === "CA" && has("californiaTaxEstimated"))
    return `These are 2026’s brackets, raised for inflation to ${taxYear}.`;
  if (state === "MA" && has("massachusettsTaxEstimated"))
    return `Its ${TAX_YEAR} figures are still a draft.`;
  return null;
}

/** One rate and what it applies to: "24% of $30,000". */
export function lineText({ kind, rate, on, from, most }: TaxLine): string {
  const of = `${rateText(rate ?? 0)}${on == null ? "" : ` of ${dollars(on)}`}`;
  const past = `, the part past ${dollars(from ?? 0)}`;
  const upTo = `${of}, up to ${dollars(most ?? 0)} a year at each job`;
  return {
    bracket: of,
    flat: of,
    gains: `Long-term gains, ${of}`,
    shortGains: `Short-term gains, ${of}`,
    minimumTax: "Alternative minimum tax",
    investmentTax: `Net investment income tax, ${of}`,
    personalCredit: "Personal credit",
    takenBack: "Savings from the lower rates, taken back at higher incomes",
    highIncome: `Extra ${of}${past}`,
    part: `Only the ${rateText(Math.round((rate ?? 0) * 1000) / 1000)} of income it taxes counts`,
    otherStateCredit: "Credit for another state’s tax",
    schoolCredit: "School tax credit",
    socialSecurity: `Social Security, ${of}`,
    medicare: `Medicare, ${of}`,
    extraMedicare: `Additional Medicare, ${of}${past}`,
    californiaDisability: `California disability insurance, ${of}`,
    newYorkLeave: `New York family leave, ${upTo}`,
    newYorkDisability: `New York disability insurance, ${upTo}`,
    massachusettsLeave: `Massachusetts family and medical leave, ${of}`,
  }[kind];
}
