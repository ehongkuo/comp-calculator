import { clamp, type DeepPartial, merge, positive } from "./util";

export type TaxSettings = {
  filing: "single" | "married";
  /** "custom" is one flat rate typed by the person. */
  state: "CA" | "none" | "custom";
  spouseIncome: number;
  otherIncome: number;
  federalDeduction: number;
  stateDeduction: number;
  federalCredits: number;
  stateCredits: number;
  federalAdjustment: number;
  stateAdjustment: number;
  customStateRate: number;
  localRate: number;
  federalExtra: number;
  stateExtra: number;
  salaryFederalRate: number | null;
  salaryStateRate: number | null;
  bonusFederalRate: number;
  /** null means California's 10.23%, or the custom rate. */
  bonusStateRate: number | null;
  rsuFederalRate: number;
  rsuStateRate: number | null;
  rsuCoverRate: number | null;
  caSdi: number;
  limitGrowth: number;
  bracketGrowth: number;
  wageGrowth: number;
  capitalLossCarry: number;
  estimatedPayments: number;
  withholdingMethod: "annual-estimate" | "w4";
  w4Credits: number;
  w4OtherIncome: number;
  w4Deductions: number;
  w4MultipleJobs: boolean;
  stateTaxPaid: number | null;
  spouseFederalWithholding: number | null;
};

/** One year of income, as the tax rules group it. */
export type Income = {
  wages: number;
  spouse: number;
  /** Taxed at regular rates, but not wages. */
  ordinary: number;
  federalOnly: number;
  shortGain: number;
  longGain: number;
  /** Traditional 401(k). */
  pretax: number;
  /** Benefits paid before tax. */
  payrollDeduction: number;
  hsa: number;
  /** The part of hsa taken from paychecks. */
  hsaPayroll: number;
  employerHsa: number;
  stateBenefitAddback: number;
  stateItemized: number;
  mortgageInterest: number;
  propertyTaxes: number;
};

export type BracketRow = {
  lower: number;
  upper: number;
  rate: number;
  income: number;
  tax: number;
};

// California for 2026, from Tax News, October 2026. Joint filers have exactly double each amount.
const caBracketEnds = [11456, 27157, 42861, 59498, 75197, 384109, 460927, 768213];
const caRates = [0.01, 0.02, 0.04, 0.06, 0.08, 0.093, 0.103, 0.113, 0.123];
const caStandardDeduction = 5900;
const caExemptionCredit = 158;
// Not published yet, so these are 2025's amounts raised by the 3.4% California used for everything else.
const caCreditPhaseoutStart = { single: 252203 * 1.034, married: 504411 * 1.034 };

export type Limits = ReturnType<typeof limits>;
export type Taxes = ReturnType<typeof calculateTax>;
type Settings = DeepPartial<TaxSettings>;

export function taxDefaults(): TaxSettings {
  return {
    filing: "single",
    state: "none",
    spouseIncome: 0,
    otherIncome: 0,
    federalDeduction: 0,
    stateDeduction: 0,
    federalCredits: 0,
    stateCredits: 0,
    federalAdjustment: 0,
    stateAdjustment: 0,
    customStateRate: 0,
    localRate: 0,
    federalExtra: 0,
    stateExtra: 0,
    salaryFederalRate: null,
    salaryStateRate: null,
    bonusFederalRate: 0.22,
    bonusStateRate: null,
    rsuFederalRate: 0.22,
    rsuStateRate: null,
    rsuCoverRate: null,
    caSdi: 0.013,
    limitGrowth: 0.025,
    bracketGrowth: 0.025,
    wageGrowth: 0.035,
    capitalLossCarry: 0,
    estimatedPayments: 0,
    withholdingMethod: "annual-estimate",
    w4Credits: 0,
    w4OtherIncome: 0,
    w4Deductions: 0,
    w4MultipleJobs: false,
    stateTaxPaid: null,
    spouseFederalWithholding: null,
  };
}
export function limits(year: number, settings: Settings = {}) {
  const t = merge(taxDefaults(), settings);
  const n = Math.max(0, year - 2026);
  const round = (v: number, step: number, rate = t.limitGrowth) =>
    Math.floor((v * (1 + rate) ** n + 1e-7) / step) * step;
  return {
    year,
    projected: year !== 2026,
    deferral: round(24500, 500),
    total401k: round(72000, 1000),
    compensation: round(360000, 5000),
    catchup: round(8000, 500),
    superCatchup: round(11250, 250),
    rothCatchupThreshold: round(150000, 5000, t.wageGrowth),
    ira: round(7500, 500),
    iraCatchup: round(1100, 100),
    hsaSingle: round(4400, 50),
    hsaFamily: round(8750, 50),
    hsaCatchup: 1000,
    ssBase: Math.round((184500 * (1 + t.wageGrowth) ** n) / 300) * 300,
    healthFsa: round(3400, 50),
    dependentCare: 7500,
    commuterMonthly: round(340, 5),
    espp: 25000,
    additionalMedicare: { single: 200000, married: 250000 },
    niit: { single: 200000, married: 250000 },
    federalDeduction: {
      single: 16100 * (1 + t.bracketGrowth) ** n,
      married: 32200 * (1 + t.bracketGrowth) ** n,
    },
  };
}
function brackets(income: number, ends: number[], rates: number[], mult = 1): number {
  let prev = 0,
    total = 0;
  ends.concat(Infinity).forEach((end, i) => {
    const upper = end * mult;
    total += Math.max(0, Math.min(income, upper) - prev) * (rates[i] ?? 0);
    prev = upper;
  });
  return total;
}
export function calculateTax(income: Partial<Income>, year: number, settings: Settings = {}) {
  const t = merge(taxDefaults(), settings),
    l = limits(year, t);
  const married = t.filing === "married",
    status = married ? "married" : "single";
  const f = (1 + t.bracketGrowth) ** Math.max(0, year - 2026);
  const wages = positive(income.wages),
    spouse = positive(income.spouse);
  const payrollDed = positive(income.payrollDeduction);
  const hsa = positive(income.hsa),
    employerHsa = positive(income.employerHsa);
  const pretax = positive(income.pretax);
  const ordinary = Number(income.ordinary) || 0;
  const st = Number(income.shortGain) || 0,
    lt = Number(income.longGain) || 0;
  const net = st + lt,
    loss = Math.max(-3000, Math.min(0, net));
  const longGain = Math.max(0, Math.min(lt, net));
  const shortGain = Math.max(0, net - longGain);
  const fedAgi =
    wages +
    spouse +
    ordinary +
    positive(income.federalOnly) -
    pretax -
    payrollDed -
    hsa +
    shortGain +
    loss;
  const caAgi =
    positive(income.stateBenefitAddback) +
    wages +
    spouse +
    ordinary -
    pretax -
    payrollDed +
    (t.state === "CA" ? employerHsa : -hsa) +
    shortGain +
    loss;
  const isCa = t.state === "CA";
  const people = married ? 2 : 1;
  const magi = fedAgi + longGain;
  const caEnds = caBracketEnds.map((v) => v * people);
  const stateDed = Math.max(
    isCa ? caStandardDeduction * people * f : 0,
    positive(t.stateDeduction),
    positive(income.stateItemized),
  );
  const stateTaxable = Math.max(0, caAgi + longGain - stateDed);
  let state = 0;
  if (t.state === "custom") state = stateTaxable * clamp(t.customStateRate, 0, 1);
  if (isCa) {
    // Each person's credit shrinks by $6 for every $2,500, or part of it, of federal income past the start.
    const steps = Math.ceil(Math.max(0, magi - caCreditPhaseoutStart[status] * f) / 2500);
    const credit = Math.max(0, caExemptionCredit * f - 6 * steps) * people;
    state =
      brackets(stateTaxable, caEnds, caRates, f) +
      Math.max(0, stateTaxable - 1000000) * 0.01 -
      credit;
  }
  state = Math.max(0, state - positive(t.stateCredits) + (Number(t.stateAdjustment) || 0));
  // City, local and school income tax: an effective rate on wages (the
  // basis the paystub inference uses), reported within state tax.
  const local = wages * clamp(t.localRate, 0, 1);
  state += local;
  const saltBase = year <= 2029 ? 40400 * 1.01 ** (year - 2026) : 10000;
  const saltThreshold = year <= 2029 ? 505000 * 1.01 ** (year - 2026) : Infinity;
  const salt = Math.max(10000, saltBase - 0.3 * Math.max(0, magi - saltThreshold));
  const statePayrollTax =
    t.state === "CA" ? (Math.max(0, wages - payrollDed) + spouse + employerHsa) * t.caSdi : 0;
  const itemized =
    positive(income.mortgageInterest) +
    Math.min(
      salt,
      (t.stateTaxPaid == null ? state + statePayrollTax : positive(t.stateTaxPaid)) +
        positive(income.propertyTaxes),
    );
  const totalItemized = Math.max(positive(t.federalDeduction), itemized);
  const limitedItemized =
    totalItemized -
    (2 / 37) * Math.min(totalItemized, Math.max(0, magi - (married ? 768700 : 640600) * f));
  const deduction = Math.max(l.federalDeduction[status], limitedItemized);
  const taxable = Math.max(0, fedAgi - deduction);
  const taxableLong = Math.max(0, longGain - Math.max(0, deduction - fedAgi));
  const fedEnds = married
    ? [24800, 100800, 211400, 403550, 512450, 768700]
    : [12400, 50400, 105700, 201775, 256225, 640600];
  const rates = [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37];
  const cgEnds = married ? [98900, 613700] : [49450, 545500];
  const capitalTax =
    brackets(taxable + taxableLong, cgEnds, [0, 0.15, 0.2], f) -
    brackets(taxable, cgEnds, [0, 0.15, 0.2], f);
  const regular = brackets(taxable, fedEnds, rates, f) + capitalTax;
  const amtIncome = Math.max(0, magi - positive(income.mortgageInterest));
  const exemption = Math.max(
    0,
    (married ? 140200 : 90100) * f -
      0.5 * Math.max(0, amtIncome - (married ? 1000000 : 500000) * f),
  );
  const amtTaxable = Math.max(0, amtIncome - exemption);
  const amtLong = Math.min(longGain, amtTaxable);
  const amtOrdinary = amtTaxable - amtLong;
  // Gains keep the 0% and 15% room left by regular taxable income, not by AMT income (section 55(b)(3)).
  const amtCapitalTax =
    brackets(taxable + amtLong, cgEnds, [0, 0.15, 0.2], f) -
    brackets(taxable, cgEnds, [0, 0.15, 0.2], f);
  const amt = Math.max(
    0,
    brackets(amtOrdinary, [244500], [0.26, 0.28], f) + amtCapitalTax - regular,
  );
  const niit = 0.038 * Math.min(Math.max(0, net), Math.max(0, magi - l.niit[status]));
  const federal = Math.max(
    0,
    Math.max(0, regular + amt - positive(t.federalCredits)) +
      niit +
      (Number(t.federalAdjustment) || 0),
  );
  const w = Math.max(0, wages - payrollDed - positive(income.hsaPayroll));
  const ss = 0.062 * (Math.min(w, l.ssBase) + Math.min(spouse, l.ssBase));
  const medicare = 0.0145 * (w + spouse);
  const additionalMedicare = 0.009 * Math.max(0, w + spouse - l.additionalMedicare[status]);
  const sdi = statePayrollTax;
  const federalBrackets = bracketRows(taxable, fedEnds, rates, f);
  const capitalBrackets = bracketRows(taxableLong, cgEnds, [0, 0.15, 0.2], f, taxable);
  const stateBrackets =
    t.state === "CA"
      ? bracketRows(stateTaxable, caEnds, caRates, f)
      : t.state === "custom"
        ? bracketRows(stateTaxable, [], [clamp(t.customStateRate, 0, 1)])
        : [];
  const audit = {
    year,
    settings: t,
    income: { ...income },
    federalAgi: magi,
    stateAgi: caAgi + longGain,
    grossIncome: wages + spouse + ordinary + positive(income.federalOnly) + st + lt,
    pretax,
    payrollDeduction: payrollDed,
    hsa,
    capitalLossDeduction: -loss,
    standardDeduction: l.federalDeduction[status],
    itemizedDeduction: limitedItemized,
    deduction,
    deductionMethod: limitedItemized > l.federalDeduction[status] ? "Itemized" : "Standard",
    federalBrackets,
    capitalBrackets,
    stateBrackets,
    ordinaryTax: brackets(taxable, fedEnds, rates, f),
    capitalTax,
    regular,
    federalCreditsApplied: Math.min(positive(t.federalCredits), regular + amt),
    federalAdjustment: federal - (Math.max(0, regular + amt - positive(t.federalCredits)) + niit),
    stateBracketTax: stateBrackets.reduce((s, r) => s + r.tax, 0),
    stateNetAdjustments: state - local - stateBrackets.reduce((s, r) => s + r.tax, 0),
    localTax: local,
    payrollWages: w,
    spousePayrollWages: spouse,
    amtIncome,
    amtExemption: exemption,
    amtTaxable,
    projectedFederal: year !== 2026,
    projectedState: isCa && year !== 2026,
    saltCap: salt,
  };
  return {
    audit,
    federal,
    state,
    ss,
    medicare,
    additionalMedicare,
    sdi,
    niit,
    amt,
    fica: ss + medicare + additionalMedicare,
    total: federal + state + ss + medicare + additionalMedicare + sdi,
    federalTaxable: taxable + taxableLong,
    stateTaxable,
    deduction,
    stateDeduction: stateDed,
    lossCarryforward: Math.max(0, -net - 3000),
  };
}

export function bracketRows(
  amount: number,
  ends: number[],
  rates: number[],
  mult = 1,
  offset = 0,
): BracketRow[] {
  let lower = 0;
  return ends.concat(Infinity).map((end, i) => {
    const upper = end * mult,
      income = Math.max(0, Math.min(offset + Math.max(0, amount), upper) - Math.max(lower, offset));
    const row = {
      lower,
      upper,
      rate: rates[i] ?? 0,
      income,
      tax: income * (rates[i] ?? 0),
    };
    lower = upper;
    return row;
  });
}
/** The state part withheld from bonuses and stock. */
export function supplementalStateRate(t: TaxSettings, chosen: number | null): number {
  if (t.state === "none") return 0;
  return chosen ?? (t.state === "CA" ? 0.1023 : clamp(t.customStateRate, 0, 1));
}

export function federalWithholding(
  annualTaxable: number,
  year: number,
  settings: Settings = {},
): number {
  const t = merge(taxDefaults(), settings),
    married = t.filing === "married",
    f = (1 + t.bracketGrowth) ** Math.max(0, year - 2026);
  const divisor = t.w4MultipleJobs ? 2 : 1;
  const ends = (
    married
      ? [24800, 100800, 211400, 403550, 512450, 768700]
      : [12400, 50400, 105700, 201775, 256225, 640600]
  ).map((v) => v / divisor);
  const base = Math.max(
    0,
    annualTaxable +
      positive(t.w4OtherIncome) -
      positive(t.w4Deductions) -
      limits(year, t).federalDeduction[married ? "married" : "single"] / divisor,
  );
  return Math.max(
    0,
    brackets(base, ends, [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37], f) - positive(t.w4Credits),
  );
}
export function funding(
  taxes: { total: number },
  payroll: { withholding: number; rsuSellToCover: number },
  estimatedPayments = 0,
) {
  const payments = positive(estimatedPayments),
    rsuWithholding = payroll.rsuSellToCover;
  return {
    liability: taxes.total,
    cashWithholding: payroll.withholding - rsuWithholding,
    rsuWithholding,
    estimatedPayments: payments,
    remainingLiability: taxes.total - payroll.withholding - payments,
    additionalReserve: Math.max(0, taxes.total - payroll.withholding - payments),
    overpayment: Math.max(0, payroll.withholding + payments - taxes.total),
  };
}
