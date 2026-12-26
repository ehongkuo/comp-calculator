import type { Bill, TaxLine } from "../math/bill";
import { TAX_YEAR } from "../math/fromPay";
import type { Year } from "./flow";
import { dollars, stateName, typedRates } from "./words";

// What "Tax rates and official sources" says about each tax.

/** 0.0145 is "1.45%". */
const rateText = (rate: number) => `${Number((rate * 100).toFixed(3))}%`;
const list = (items: string[]) => new Intl.ListFormat("en-US").format(items);

/** The states behind a bill. One typed rate can belong to two of them. */
function namesOf(bill: Bill, year: Year): string {
  if (bill.state !== "custom") return stateName(bill.state ?? "");
  const [line] = bill.lines;
  const same = typedRates(year).filter((r) => Math.abs(r.value / 100 - (line?.rate ?? 0)) < 1e-9);
  return list([...new Set(same.map((r) => r.name))]) || "State";
}

export function billTitle(bill: Bill, year: Year): string {
  if (bill.id === "federal") return "Federal income tax";
  if (bill.id === "city") return "New York City tax";
  if (bill.id === "payroll") return "Payroll taxes";
  return `${namesOf(bill, year)} income tax`;
}

/** What the rates apply to, and why they might not match the official page exactly. */
export function billText(bill: Bill, year: Year): string {
  const { taxable, deduction, state, id } = bill;
  if (taxable == null) return "Taken from pay, with no standard deduction.";
  if (state === "custom") return "The flat rate you entered, with no brackets or deductions.";
  const less = bill.isItemized
    ? `${dollars(deduction)} deducted for state and local tax`
    : id === "federal"
      ? `the standard deduction of ${dollars(deduction)}`
      : `${dollars(deduction)} in deductions`;
  const pretax = bill.pretax > 0.5 ? " and money taken out before tax" : "";
  const isPart = bill.lines.some((l) => l.kind === "part");
  const text = `On ${dollars(taxable)} of ${isPart ? "the whole year’s " : ""}income, after ${less}${pretax}.`;
  const estimate = estimateText(bill, year);
  return estimate ? `${text} ${estimate}` : text;
}

function estimateText({ id, state }: Bill, { assumptions, taxYear }: Year): string | null {
  const has = (a: Year["assumptions"][number]) => assumptions.includes(a);
  if (id === "federal" && has("federalTaxEstimated"))
    return `These are ${TAX_YEAR}’s brackets, raised for inflation to ${taxYear}.`;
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
