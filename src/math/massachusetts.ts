import type { TaxLine } from "./bill";
import { positive } from "./util";

// Massachusetts. Sources and tax years are in README.md.

type Filing = "single" | "married";
const RATE = 0.05;
const SHORT_GAIN_RATE = 0.085;
/** Added to the tax on all taxable income past the threshold. */
const SURTAX = 0.04;
const exemption = { single: 4400, married: 8800 };
/** Social Security and Medicare come off taxable pay, up to this much for each person. */
const PAYROLL_TAX_DEDUCTION = 2000;

/** 2027's is from the state's draft. The threshold rises with inflation each year. */
export const isMassachusettsEstimate = (year: number) => year !== 2026;
/** Taxable income past this pays the surtax. We don't cut it for part of a year. */
export const surtaxStart = (year: number, growth = 0) =>
  year >= 2027 ? 1143700 * (1 + growth) ** (year - 2027) : 1107750;

export type MassachusettsIncome = {
  /** Pay and other regular income, after 401(k), health and HSA money. */
  regular: number;
  /** Social Security and Medicare that each person paid on the pay in it. */
  payrollTaxes: number[];
  shortGain: number;
  longGain: number;
  /** The part of the yearly exemption allowed, from 0 to 1. */
  exemptionShare: number;
};
/** A year's tax. Losses on shares don't lower the tax on pay. */
export function massachusettsTax(
  income: MassachusettsIncome,
  filing: Filing,
  year: number,
  growth = 0,
  chosenDeduction = 0,
) {
  const payrollTaxes = income.payrollTaxes.reduce(
    (n, v) => n + Math.min(PAYROLL_TAX_DEDUCTION, positive(v)),
    0,
  );
  const exempt = exemption[filing] * income.exemptionShare;
  let left = exempt + payrollTaxes + positive(chosenDeduction) * income.exemptionShare;
  const deduction = left;
  // What pay doesn't use comes off gains.
  const after = (value: number) => {
    const used = Math.min(left, positive(value));
    left -= used;
    return positive(value) - used;
  };
  const net = income.shortGain + income.longGain;
  const long = Math.max(0, Math.min(income.longGain, net));
  const regular = after(income.regular);
  const shortGain = after(Math.max(0, net - long));
  const longGain = after(long);
  const taxable = regular + shortGain + longGain;
  const from = surtaxStart(year, growth);
  const past = Math.max(0, taxable - from);
  const surtax = SURTAX * past;
  const lines: TaxLine[] = [
    { kind: "flat", rate: RATE, on: regular + longGain, tax: (regular + longGain) * RATE },
    { kind: "shortGains", rate: SHORT_GAIN_RATE, on: shortGain, tax: shortGain * SHORT_GAIN_RATE },
    { kind: "highIncome", rate: SURTAX, on: past, from, tax: surtax },
  ];
  return {
    tax: (regular + longGain) * RATE + shortGain * SHORT_GAIN_RATE + surtax,
    taxable,
    deduction,
    lines,
  };
}

// ---- Withheld from pay ----

/** A married person claims their spouse too, unless the spouse has pay. */
const claimed = (filing: Filing, spouseWorks: boolean) =>
  filing === "married" && !spouseWorks ? 8400 : 4400;

/** Yearly regular pay as the withholding rules count it. `payrollTaxes` is a year of Social Security and Medicare. */
export const massachusettsNetPay = (
  yearlyPay: number,
  payrollTaxes: number,
  filing: Filing,
  spouseWorks: boolean,
) =>
  Math.max(
    0,
    yearlyPay - Math.min(PAYROLL_TAX_DEDUCTION, payrollTaxes) - claimed(filing, spouseWorks),
  );
/** To withhold from a year of regular pay. */
export const massachusettsWithholding = (netPay: number, year: number, growth = 0) =>
  netPay * RATE + SURTAX * Math.max(0, netPay - surtaxStart(year, growth));

/** To withhold from a bonus or stock. `before` is a year of net regular pay plus earlier bonuses and stock. */
export function massachusettsBonusWithholding(
  payment: number,
  before: number,
  year: number,
  growth = 0,
): number {
  const over = Math.max(0, before + payment - surtaxStart(year, growth));
  return payment * RATE + SURTAX * Math.min(payment, over);
}

/** Paid Family and Medical Leave takes this share of pay, up to the Social Security wage limit. */
export const FAMILY_MEDICAL_LEAVE_RATE = 0.0046;
