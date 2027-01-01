import type { BracketRow } from "./brackets";

// Which rates made up each tax, for showing. taxEngine.ts fills these in as it works out the tax, so they can't disagree.
// The lines of a bill add up to its tax.

export type LineKind =
  | "bracket"
  /** Long-term gains, which have their own federal rates. */
  | "gains"
  | "minimumTax"
  | "investmentTax"
  | "flat"
  | "shortGains"
  /** California's credit for each person. */
  | "personalCredit"
  /** New York takes back what the lower brackets saved. */
  | "takenBack"
  /** More tax past a high income: California's 1% and Massachusetts' 4%. */
  | "highIncome"
  /** Takes the tax on a full year down to the state's part of it. `rate` is that part. */
  | "part"
  | "otherStateCredit"
  | "schoolCredit"
  | "socialSecurity"
  | "medicare"
  | "extraMedicare"
  | "californiaDisability"
  | "newYorkLeave"
  | "newYorkDisability"
  | "massachusettsLeave";

export type TaxLine = {
  kind: LineKind;
  /** 0.22 for 22%. Null for a credit, or tax that isn't one rate. */
  rate: number | null;
  /** The income it applies to. */
  on: number | null;
  /** Only income past this counts. */
  from?: number;
  /** The most it can be in a year. */
  most?: number;
  /** Below zero for a credit. */
  tax: number;
};
export type Bill = {
  id: "federal" | "state" | "city" | "payroll";
  /** The state, the way the math names it. Null for the others. */
  state: "CA" | "NY" | "MA" | "none" | "custom" | null;
  /** Savings a state with a typed rate taxes, which tells apart two states with the same rate. */
  customTaxes?: "hsa" | "traditional401k" | null;
  /** The two-letter code of a state with a typed rate, when two could have the same rate. */
  code?: string | undefined;
  /** Everything this tax counts, before anything comes off. That can be only what arrived while they lived there. */
  pay: number;
  /** The income taxed, after the deduction. Null for payroll taxes, which have none. */
  taxable: number | null;
  deduction: number;
  /** The federal deduction is for state and local tax, since that's more than the standard one. */
  isItemized: boolean;
  /**
   * 401(k), HSA and benefit money that came off `pay` before this tax. Not HSA money the state taxes, or savings from pay
   * this tax doesn't count.
   */
  pretax: number;
  lines: TaxLine[];
};

export const bracketLines = (rows: BracketRow[], kind: LineKind = "bracket"): TaxLine[] =>
  rows
    .filter((r) => r.income > 0)
    .map(({ rate, income, tax }) => ({ kind, rate, on: income, tax }));
export const totalOf = (lines: TaxLine[]) => lines.reduce((n, l) => n + l.tax, 0);
/** Leaves out lines too small to matter, such as a fraction of a dollar from rounding in a law's own table. */
export const withoutEmpty = (lines: TaxLine[]) => lines.filter((l) => Math.abs(l.tax) >= 0.5);
