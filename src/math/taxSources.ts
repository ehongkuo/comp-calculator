import type { BracketRow } from "./brackets";
import type { PayYear } from "./compensation";
import type { Taxes } from "./taxEngine";
import { positive } from "./util";

// Splits one tax bill across the kinds of pay that caused it, for showing where the money goes. The law taxes
// the total, so this is a way to explain it, not a separate bill for each kind. Every split adds back up.

export type SourceId =
  | "salary"
  | "bonus"
  | "spouse"
  | "imputed"
  | "other-wages"
  | "rsu"
  | "espp"
  | "espp-spread"
  | "conversion"
  | "other"
  | "gains";
export type SourceGroup = "cash" | "rsu" | "espp" | "other";
export type TaxSource = {
  id: SourceId;
  label: string;
  group: SourceGroup;
  wage: boolean;
  gross: number;
  /** Long-term gains, which have their own lower rates. */
  capitalGross: number;
  /** Traditional 401(k), HSA and benefits taken from this kind of pay. */
  payrollDeduction: number;
  afterPretax: number;
  taxable: number;
  slices: BracketRow[];
  federalOrdinary: number;
  capitalTaxable: number;
  capitalTax: number;
  federal: number;
  state: number;
  payroll: number;
  total: number;
};

const add = <T>(rows: T[], value: (row: T) => number) => rows.reduce((n, r) => n + value(r), 0);

export function attributeTaxes(taxes: Taxes, pay: PayYear, estimatedPayments = 0) {
  const a = taxes.audit;
  const i = a.income;
  const net = (i.shortGain ?? 0) + (i.longGain ?? 0);
  const long = Math.max(0, Math.min(i.longGain ?? 0, net));
  const short = Math.max(0, net - long);
  const conversion = pay.contributions.iraTaxableConversion + pay.contributions.conversionEarnings;
  // This plan's part of the year's gains, when other losses offset some of them.
  const part = (own: number, all: number) => (positive(own) ? Math.min(all, positive(own)) : 0);
  const esppShort = part(pay.espp.shortGain, short);
  const esppLong = part(pay.espp.longGain, long);

  const source = (
    id: SourceId,
    label: string,
    group: SourceGroup,
    wage: boolean,
    gross: number,
    capitalGross = 0,
  ): TaxSource => {
    const deduction = Math.min(positive(gross), positive(pay.deductionSources[id]));
    return {
      id,
      label,
      group,
      wage,
      gross: positive(gross),
      capitalGross,
      payrollDeduction: deduction,
      afterPretax: positive(gross) - deduction,
      taxable: 0,
      slices: [],
      federalOrdinary: 0,
      capitalTaxable: 0,
      capitalTax: 0,
      federal: 0,
      state: 0,
      payroll: 0,
      total: 0,
    };
  };
  const otherWages =
    (i.wages ?? 0) - pay.salary - pay.bonus - pay.rsuGross - pay.esppSpread - pay.imputedIncome;
  const otherIncome =
    (i.ordinary ?? 0) - positive(pay.espp.ordinary) - conversion + (i.federalOnly ?? 0);
  const rsu = source("rsu", "Stock that vested", "rsu", true, pay.rsuGross);
  const other = source("other", "Other income", "other", false, otherIncome);
  const sources = [
    source("salary", "Salary", "cash", true, pay.salary),
    source("bonus", "Bonus", "cash", true, pay.bonus),
    source("spouse", "Spouse's pay", "cash", true, i.spouse ?? 0),
    source("imputed", "Taxable benefits not paid in cash", "cash", true, pay.imputedIncome),
    source("other-wages", "Other wages", "cash", true, otherWages),
    rsu,
    source(
      "espp",
      "Stock purchase plan sales",
      "espp",
      false,
      positive(pay.espp.ordinary) + esppShort,
      esppLong,
    ),
    source("espp-spread", "Stock purchase plan discount", "espp", true, pay.esppSpread),
    source("conversion", "Taxable part of a Roth conversion", "other", false, conversion),
    other,
    source("gains", "Other gains", "other", false, short - esppShort, long - esppLong),
  ];

  // Stack the kinds of pay in the order above, squeezed to the taxable total, and cut at each bracket.
  const pretaxTotal = add(sources, (s) => s.afterPretax);
  const ordinaryTaxable = add(a.federalBrackets, (r) => r.income);
  const capitalTaxable = add(a.capitalBrackets, (r) => r.income);
  let start = 0;
  for (const s of sources) {
    const end = start + (pretaxTotal ? (s.afterPretax / pretaxTotal) * ordinaryTaxable : 0);
    let floor = 0;
    for (const r of a.federalBrackets) {
      const ceiling = floor + r.income;
      const income = Math.max(0, Math.min(end, ceiling) - Math.max(start, floor));
      if (income > 1e-7) s.slices.push({ ...r, income, tax: income * r.rate });
      floor = ceiling;
    }
    start = end;
    s.taxable = add(s.slices, (r) => r.income);
    s.federalOrdinary = add(s.slices, (r) => r.tax);
    s.capitalTaxable = long ? (s.capitalGross / long) * capitalTaxable : 0;
    s.capitalTax = long ? (s.capitalGross / long) * a.capitalTax : 0;
    s.federal = s.federalOrdinary + s.capitalTax;
  }

  const distribute = (
    total: number,
    key: "federal" | "state" | "payroll",
    weight: (s: TaxSource) => number,
  ) => {
    const weights = sources.map((s) => ({ s, w: weight(s) }));
    const all = add(weights, (x) => x.w);
    if (!all) other[key] += total;
    else for (const { s, w } of weights) s[key] += (total * w) / all;
  };
  // Credits, AMT and the investment tax follow regular federal tax. State tax follows gross pay.
  distribute(taxes.federal - a.regular, "federal", (s) => s.federalOrdinary + s.capitalTax);
  if (pay.stateShares) {
    const split = add(a.states, (s) => s.tax);
    pay.stateShares.forEach((shares, i) => {
      distribute(
        a.states[i]?.tax ?? 0,
        "state",
        (s) => (s.gross + s.capitalGross) * (shares[s.id] ?? 0),
      );
    });
    distribute(taxes.state - split, "state", (s) => s.gross + s.capitalGross);
  } else distribute(taxes.state, "state", (s) => s.gross + s.capitalGross);
  // Stock keeps the payroll tax worked out on each vest date. Cash wages share the rest.
  const payrollTax = taxes.fica + taxes.sdi;
  rsu.payroll = Math.min(
    payrollTax,
    add(pay.months, (m) => m.rsuPayrollTax),
  );
  distribute(payrollTax - rsu.payroll, "payroll", (s) => (s.wage && s !== rsu ? s.gross : 0));
  for (const s of sources) s.total = s.federal + s.state + s.payroll;

  // Who has already paid: paychecks, shares sold at vesting, or estimated payments.
  const rsuFromCash = Math.min(
    positive(pay.cashWithholding),
    positive(add(pay.months, (m) => m.rsuWithholding) - pay.rsuSellToCover),
  );
  const groups = (["cash", "rsu", "espp", "other"] as const).map((id) => {
    const members = sources.filter((s) => s.group === id);
    const total = add(members, (s) => s.total);
    const cover = id === "rsu" ? pay.rsuSellToCover : 0;
    const cashWithholding =
      id === "rsu" ? rsuFromCash : id === "cash" ? pay.cashWithholding - rsuFromCash : 0;
    const estimated = taxes.total
      ? (positive(estimatedPayments) * Math.max(0, total)) / taxes.total
      : id === "other"
        ? positive(estimatedPayments)
        : 0;
    return {
      id,
      gross: add(members, (s) => s.gross),
      capitalGross: add(members, (s) => s.capitalGross),
      taxable: add(members, (s) => s.taxable),
      federal: add(members, (s) => s.federal),
      state: add(members, (s) => s.state),
      payroll: add(members, (s) => s.payroll),
      total,
      cover,
      cashWithholding,
      estimatedPayments: estimated,
      /** Still owed when positive, overpaid when negative. */
      balance: total - cashWithholding - cover - estimated,
    };
  });
  return {
    sources: sources.filter((s) => s.gross + s.capitalGross + Math.abs(s.total) > 1e-8),
    groups,
    total: taxes.total,
  };
}
