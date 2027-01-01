import { type Bill, bracketLines, type TaxLine, totalOf, withoutEmpty } from "./bill";
import { bracketRows, brackets } from "./brackets";
import {
  FAMILY_MEDICAL_LEAVE_RATE,
  isMassachusettsEstimate,
  massachusettsTax,
} from "./massachusetts";
import {
  DISABILITY,
  isNewYorkEstimate,
  NEW_YORK_BONUS_RATE,
  newYorkBrackets,
  newYorkCityTax,
  newYorkDeduction,
  newYorkTax,
  paidFamilyLeave,
} from "./newYork";
import { clamp, type DeepPartial, merge, positive } from "./util";

export type TaxSettings = {
  filing: "single" | "married";
  /** "custom" is one flat rate typed by the person. */
  state: "CA" | "NY" | "MA" | "none" | "custom";
  /** Lives in New York City, which has its own income tax. Only counts in New York. */
  newYorkCity: boolean;
  spouseIncome: number;
  otherIncome: number;
  federalDeduction: number;
  stateDeduction: number;
  federalCredits: number;
  stateCredits: number;
  federalAdjustment: number;
  stateAdjustment: number;
  customStateRate: number;
  /** Savings a state with a typed rate taxes on the way in, though the federal government doesn't. */
  customTaxes: "hsa" | "traditional401k" | null;
  localRate: number;
  federalExtra: number;
  stateExtra: number;
  salaryFederalRate: number | null;
  salaryStateRate: number | null;
  bonusFederalRate: number;
  /** null means the state's own rate, such as California's 10.23%, or the custom rate. */
  bonusStateRate: number | null;
  rsuFederalRate: number;
  rsuStateRate: number | null;
  rsuCoverRate: number | null;
  /** California disability insurance. null means the published rate for the year. */
  caSdi: number | null;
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
  /** The part of wages from another employer. */
  earnedElsewhere?: number;
  /** Months of the year with this job. 12 when left out. */
  jobMonths?: number;
  /** The part each state taxes, in a year with more than one. Used instead of the state in the settings. */
  states?: StatePart[];
  /** What was received while living in New York City, in a year split between states. */
  city?: { income: Partial<Omit<Income, "states">>; months: number } | undefined;
};

/** What one state taxes in a year split between states. */
export type StatePart = Pick<TaxSettings, "state" | "customStateRate"> & {
  customTaxes?: TaxSettings["customTaxes"] | undefined;
  income: Partial<Omit<Income, "states">>;
  /** Pay that owes this state's employee payroll tax. */
  payrollWages: number;
  /** Months of the year they live there. */
  months: number;
  /** Pay for work there, for the contributions New York and Massachusetts take. */
  work: Work;
  /** Income another state taxes too, by that state's place in the list. This state gives a credit for it. */
  taxedTwice: { by: number; income: Partial<Omit<Income, "states">> }[];
  /** The two-letter code of a state with a typed rate, when two could have the same rate. */
  code?: string | undefined;
};

/** A year of pay before anything comes out, and the months it was earned in. */
export type Work = {
  job: number;
  jobMonths: number;
  otherJob: number;
  otherJobMonths: number;
  spouse: number;
  spouseMonths: number;
};

// Published federal amounts by year. Sources are in README.md.
const federal2026 = {
  deferral: 24500,
  total401k: 72000,
  compensation: 360000,
  catchup: 8000,
  superCatchup: 11250,
  rothCatchupThreshold: 150000,
  ira: 7500,
  iraCatchup: 1100,
  rothIraPhaseoutStart: { single: 153000, married: 242000 },
  hsaSingle: 4400,
  hsaFamily: 8750,
  ssBase: 184500,
  healthFsa: 3400,
  commuterMonthly: 340,
  standardDeduction: { single: 16100, married: 32200 },
  bracketEnds: {
    single: [12400, 50400, 105700, 201775, 256225, 640600],
    married: [24800, 100800, 211400, 403550, 512450, 768700],
  },
  gainsEnds: { single: [49450, 545500], married: [98900, 613700] },
  amtExemption: { single: 90100, married: 140200 },
  amtPhaseoutStart: { single: 500000, married: 1000000 },
  amtBracketEnd: 244500,
};
const federal2027: typeof federal2026 = {
  deferral: 25500,
  total401k: 75000,
  compensation: 375000,
  catchup: 8500,
  superCatchup: 11750,
  rothCatchupThreshold: 155000,
  ira: 7500,
  iraCatchup: 1100,
  rothIraPhaseoutStart: { single: 158000, married: 250000 },
  hsaSingle: 4500,
  hsaFamily: 9000,
  ssBase: 192300,
  healthFsa: 3500,
  commuterMonthly: 350,
  standardDeduction: { single: 16600, married: 33200 },
  bracketEnds: {
    single: [12800, 52025, 109125, 208325, 264550, 661375],
    married: [25600, 104050, 218250, 416650, 529100, 793650],
  },
  gainsEnds: { single: [51050, 563200], married: [102100, 633600] },
  amtExemption: { single: 93000, married: 144700 },
  amtPhaseoutStart: { single: 515950, married: 1031900 },
  amtBracketEnd: 252500,
};
const federalRates = [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37];

/** The latest published federal amounts for a year, and how many years past them it is. */
function federalFor(year: number) {
  return year >= 2027
    ? { published: federal2027, yearsPast: year - 2027 }
    : { published: federal2026, yearsPast: 0 };
}
export const isFederalEstimate = (year: number) => year !== 2026 && year !== 2027;

/** California's 2027 tax tables aren't published. Neither is a 2027 withholding rate for bonuses and stock, so 2026's stays. */
export const isCaliforniaEstimate = (year: number) => year !== 2026;

/** Whether a state's yearly tax uses figures that aren't final for the year. */
export const isStateEstimate = (state: TaxSettings["state"], year: number): boolean =>
  (state === "CA" && isCaliforniaEstimate(year)) ||
  (state === "NY" && isNewYorkEstimate(year)) ||
  (state === "MA" && isMassachusettsEstimate(year));

/** The share of pay taken for California disability insurance. Years after 2027 keep 2027's rate. */
export const caSdiRate = (t: TaxSettings, year: number): number =>
  t.caSdi ?? (year >= 2027 ? 0.014 : 0.013);

// California for 2026, from Tax News, October 2026. Joint filers have exactly double each amount.
const caBracketEnds = [11456, 27157, 42861, 59498, 75197, 384109, 460927, 768213];
const caRates = [0.01, 0.02, 0.04, 0.06, 0.08, 0.093, 0.103, 0.113, 0.123];
const caStandardDeduction = 5900;
const caExemptionCredit = 158;
// No tax is withheld from yearly pay up to this much for each person (EDD, 2027).
const caNothingWithheld = 19528;
// Not published yet, so these are 2025's amounts raised by the 3.4% California used for everything else.
const caCreditPhaseoutStart = { single: 252203 * 1.034, married: 504411 * 1.034 };

export type Limits = ReturnType<typeof limits>;
export type Taxes = ReturnType<typeof calculateTax>;
type Settings = DeepPartial<TaxSettings>;

export function taxDefaults(): TaxSettings {
  return {
    filing: "single",
    state: "none",
    newYorkCity: false,
    spouseIncome: 0,
    otherIncome: 0,
    federalDeduction: 0,
    stateDeduction: 0,
    federalCredits: 0,
    stateCredits: 0,
    federalAdjustment: 0,
    stateAdjustment: 0,
    customStateRate: 0,
    customTaxes: null,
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
    caSdi: null,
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
  const { published: p, yearsPast: n } = federalFor(year);
  const round = (v: number, step: number, rate = t.limitGrowth) =>
    Math.floor((v * (1 + rate) ** n + 1e-7) / step) * step;
  const f = (1 + t.bracketGrowth) ** n;
  return {
    year,
    projected: isFederalEstimate(year),
    deferral: round(p.deferral, 500),
    total401k: round(p.total401k, 1000),
    compensation: round(p.compensation, 5000),
    catchup: round(p.catchup, 500),
    superCatchup: round(p.superCatchup, 250),
    rothCatchupThreshold: round(p.rothCatchupThreshold, 5000, t.wageGrowth),
    ira: round(p.ira, 500),
    iraCatchup: round(p.iraCatchup, 100),
    rothIraPhaseoutStart: {
      single: p.rothIraPhaseoutStart.single * f,
      married: p.rothIraPhaseoutStart.married * f,
    },
    hsaSingle: round(p.hsaSingle, 50),
    hsaFamily: round(p.hsaFamily, 50),
    hsaCatchup: 1000,
    ssBase: Math.round((p.ssBase * (1 + t.wageGrowth) ** n) / 300) * 300,
    healthFsa: round(p.healthFsa, 50),
    dependentCare: 7500,
    commuterMonthly: round(p.commuterMonthly, 5),
    espp: 25000,
    additionalMedicare: { single: 200000, married: 250000 },
    niit: { single: 200000, married: 250000 },
    federalDeduction: {
      single: p.standardDeduction.single * f,
      married: p.standardDeduction.married * f,
    },
  };
}
/** Whether a state taxes HSA money going in. */
export const taxesHsa = (t: Pick<TaxSettings, "state" | "customTaxes">) =>
  t.state === "CA" || (t.state === "custom" && t.customTaxes === "hsa");
/** Whether a state taxes traditional 401(k) money going in. */
export const taxes401k = (t: Pick<TaxSettings, "state" | "customTaxes">) =>
  t.state === "custom" && t.customTaxes === "traditional401k";
/** Pay and other income as a state counts it, and the money taken out before its tax. */
function stateIncome(
  t: Pick<TaxSettings, "state" | "customTaxes">,
  income: Partial<Income>,
): Pick<Bill, "pay" | "pretax"> {
  const { state } = t;
  const short = Number(income.shortGain) || 0,
    long = Number(income.longGain) || 0;
  return {
    pay:
      positive(income.wages) +
      positive(income.spouse) +
      (Number(income.ordinary) || 0) +
      (state === "CA" ? positive(income.employerHsa) : 0) +
      Math.max(state === "MA" ? 0 : -3000, short + long),
    pretax:
      (taxes401k(t) ? 0 : positive(income.pretax)) +
      positive(income.payrollDeduction) -
      positive(income.stateBenefitAddback) +
      (taxesHsa(t) ? 0 : positive(income.hsa)),
  };
}
const afterPretax = ({ pay, pretax }: Pick<Bill, "pay" | "pretax">) => pay - pretax;

/**
 * One state's income tax for the year. Each state's own rules go here. With `part`, the state taxes only that much:
 * its tax on the whole year's income, times its part of that income (Form 540NR, Form IT-203). Massachusetts taxes its
 * part on its own, with part of the exemption (Form 1-NR/PY).
 */
function stateYear(
  t: TaxSettings,
  income: Partial<Income>,
  year: number,
  federalIncome: number,
  fica: { own: number; spouse: number },
  part?: StatePart,
) {
  const isCa = t.state === "CA";
  const status = t.filing === "married" ? "married" : "single";
  const people = status === "married" ? 2 : 1;
  // California's latest tables are for 2026.
  const growth = (1 + t.bracketGrowth) ** Math.max(0, year - 2026);
  const counted = stateIncome(t, income);
  const countedHere = part ? stateIncome(t, part.income) : counted;
  const whole = afterPretax(counted);
  const own = part ? Math.max(0, afterPretax(countedHere)) : whole;
  const share = part ? (whole > 0 ? Math.min(1, own / whole) : 0) : 1;
  if (t.state === "MA") {
    const from = part ? part.income : income;
    const of = (key: "wages" | "spouse") => {
      const all = positive(income[key]);
      return all > 0 ? positive(from[key]) / all : 0;
    };
    const shortGain = Number(from.shortGain) || 0,
      longGain = Number(from.longGain) || 0;
    const { tax, taxable, deduction, lines } = massachusettsTax(
      {
        regular: own - Math.max(0, shortGain + longGain),
        payrollTaxes: [fica.own * of("wages"), fica.spouse * of("spouse")],
        shortGain,
        longGain,
        exemptionShare: part ? (part.months > 0 ? part.months / 12 : share) : 1,
      },
      status,
      year,
      t.bracketGrowth,
      t.stateDeduction,
    );
    const bill = { ...countedHere, taxable, deduction, lines };
    return { state: t.state, tax, share, agi: own, taxable, deduction, brackets: [], bill };
  }
  const newYork = t.state === "NY" ? newYorkBrackets(status, year) : null;
  const deduction = Math.max(
    isCa ? caStandardDeduction * people * growth : newYork ? newYorkDeduction(status) : 0,
    positive(t.stateDeduction),
    positive(income.stateItemized),
  );
  const wholeTaxable = Math.max(0, whole - deduction);
  const taxable = wholeTaxable * share;
  const rate = clamp(t.customStateRate, 0, 1);
  const ends = caBracketEnds.map((v) => v * people);
  let tax = 0;
  /** The tax on the whole year's income. */
  let lines: TaxLine[] = [];
  /** More tax on only this state's part. */
  const more: TaxLine[] = [];
  if (t.state === "custom") {
    tax = taxable * rate;
    lines = [{ kind: "flat", rate, on: wholeTaxable, tax: wholeTaxable * rate }];
  }
  if (newYork) {
    const wholeTax = newYorkTax(wholeTaxable, whole, status, year);
    tax = wholeTax * share;
    lines = bracketLines(bracketRows(wholeTaxable, newYork.ends, newYork.rates));
    lines.push({ kind: "takenBack", rate: null, on: null, tax: wholeTax - totalOf(lines) });
  }
  if (isCa) {
    // Each person's credit shrinks by $6 for every $2,500, or part of it, of federal income past the start.
    const over = Math.max(0, federalIncome - caCreditPhaseoutStart[status] * growth);
    const credit = Math.max(0, caExemptionCredit * growth - 6 * Math.ceil(over / 2500)) * people;
    const beforeCredit = brackets(wholeTaxable, ends, caRates, growth);
    const past = Math.max(0, taxable - 1000000);
    tax = (beforeCredit - credit) * share + past * 0.01;
    lines = bracketLines(bracketRows(wholeTaxable, ends, caRates, growth));
    // It can't take the tax below zero.
    const used = Math.min(credit, beforeCredit);
    lines.push({ kind: "personalCredit", rate: null, on: null, tax: -used });
    more.push({ kind: "highIncome", rate: 0.01, on: past, from: 1000000, tax: past * 0.01 });
  }
  const toShare = (share - 1) * totalOf(lines);
  const bill = {
    ...counted,
    customTaxes: t.state === "custom" ? t.customTaxes : null,
    taxable: wholeTaxable,
    deduction,
    lines: [...lines, { kind: "part" as const, rate: share, on: null, tax: toShare }, ...more],
  };
  return {
    state: t.state,
    // A credit one state doesn't use can't lower another state's tax.
    tax: part ? Math.max(0, tax) : tax,
    share,
    agi: own,
    taxable,
    deduction: deduction * share,
    brackets: isCa
      ? bracketRows(taxable, ends, caRates, growth)
      : newYork
        ? bracketRows(taxable, newYork.ends, newYork.rates)
        : t.state === "custom"
          ? bracketRows(taxable, [], [rate])
          : [],
    bill,
  };
}

const add = <T>(rows: T[], value: (row: T) => number) => rows.reduce((n, r) => n + value(r), 0);

function wholeYearWork(income: Partial<Income>): Work {
  const otherJob = positive(income.earnedElsewhere);
  const jobMonths = income.jobMonths ?? 12;
  return {
    job: positive(income.wages) - otherJob,
    jobMonths,
    otherJob,
    // The other job came first, unless this one lasts all year.
    otherJobMonths: 12 - jobMonths || 12,
    spouse: positive(income.spouse),
    spouseMonths: 12,
  };
}

/**
 * What New York and Massachusetts take from paychecks for family leave and disability insurance. A private insurer often
 * runs New York's family leave, so it isn't counted as a state tax that federal law lets people deduct.
 */
function contributions(state: TaxSettings["state"], work: Work, year: number, wageLimit: number) {
  const none = { total: 0, spouse: 0, deductible: 0, lines: [] as TaxLine[] };
  if (state === "MA") {
    const on = (pay: number) => FAMILY_MEDICAL_LEAVE_RATE * Math.min(pay, wageLimit);
    const spouse = on(work.spouse);
    const total = on(work.job + work.otherJob) + spouse;
    const lines: TaxLine[] = [
      {
        kind: "massachusettsLeave",
        rate: FAMILY_MEDICAL_LEAVE_RATE,
        on: total / FAMILY_MEDICAL_LEAVE_RATE,
        tax: total,
      },
    ];
    return { total, spouse, deductible: total, lines };
  }
  if (state !== "NY") return none;
  const { rate, most } = paidFamilyLeave(year);
  const leave = (pay: number) => Math.min(pay * rate, most);
  const disability = (pay: number, months: number) =>
    Math.min(pay * DISABILITY.rate, (DISABILITY.mostPerYear * months) / 12);
  const spouseDisability = disability(work.spouse, work.spouseMonths);
  const deductible =
    disability(work.job, work.jobMonths) +
    disability(work.otherJob, work.otherJobMonths) +
    spouseDisability;
  const spouseLeave = leave(work.spouse);
  const allLeave = leave(work.job) + leave(work.otherJob) + spouseLeave;
  const lines: TaxLine[] = [
    { kind: "newYorkLeave", rate, on: null, most, tax: allLeave },
    {
      kind: "newYorkDisability",
      rate: DISABILITY.rate,
      on: null,
      most: DISABILITY.mostPerYear,
      tax: deductible,
    },
  ];
  return {
    lines,
    total: allLeave + deductible,
    spouse: spouseLeave + spouseDisability,
    deductible,
  };
}

/**
 * Takes off the credit a state gives for another state's tax on the same income: the smaller of that tax and its own tax
 * on that income (Schedule S, Form IT-112-R, Schedule OJC).
 */
function withCredits(rows: ReturnType<typeof stateYear>[], parts: StatePart[]) {
  /** One state's tax on some of its income, as that state counts it. */
  const taxOn = (i: number, income: StatePart["income"]) => {
    const row = rows[i];
    const state = parts[i];
    if (!row || !state || !(row.agi > 0)) return 0;
    const counted = afterPretax(
      stateIncome({ ...state, customTaxes: state.customTaxes ?? null }, income),
    );
    return row.tax * clamp(counted / row.agi, 0, 1);
  };
  return rows.map((row, i) => {
    const credit = (parts[i]?.taxedTwice ?? []).reduce(
      (n, twice) => n + Math.min(taxOn(twice.by, twice.income), taxOn(i, twice.income)),
      0,
    );
    return { ...row, credit, tax: credit ? Math.max(0, row.tax - credit) : row.tax };
  });
}

export function calculateTax(income: Partial<Income>, year: number, settings: Settings = {}) {
  const t = merge(taxDefaults(), settings),
    l = limits(year, t);
  const married = t.filing === "married",
    status = married ? "married" : "single";
  const { published, yearsPast } = federalFor(year);
  const f = (1 + t.bracketGrowth) ** yearsPast;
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
  const fedPretax = pretax + payrollDed + hsa;
  const fedPay =
    wages + spouse + ordinary + positive(income.federalOnly) + shortGain + longGain + loss;
  const fedAgi = fedPay - longGain - fedPretax;
  const isCa = t.state === "CA";
  const magi = fedAgi + longGain;
  const w = Math.max(0, wages - payrollDed - positive(income.hsaPayroll));
  const ssAndMedicare = (pay: number) => 0.062 * Math.min(pay, l.ssBase) + 0.0145 * pay;
  const fica = { own: ssAndMedicare(w), spouse: ssAndMedicare(spouse) };
  const byState = income.states
    ? withCredits(
        income.states.map((part) =>
          stateYear(
            { ...t, ...part, customTaxes: part.customTaxes ?? null },
            income,
            year,
            magi,
            fica,
            part,
          ),
        ),
        income.states,
      )
    : [{ ...stateYear(t, income, year, magi, fica), credit: 0 }];
  let state = byState.reduce((n, s) => n + s.tax, 0);
  state = Math.max(0, state - positive(t.stateCredits) + (Number(t.stateAdjustment) || 0));
  // City, local and school income tax: an effective rate on wages (the
  // basis the paystub inference uses), reported within state tax.
  const local = wages * clamp(t.localRate, 0, 1);
  state += local;
  const inCity = income.states
    ? income.city
    : t.state === "NY" && t.newYorkCity
      ? { income, months: 12 }
      : undefined;
  const countedInCity = inCity
    ? stateIncome({ state: "NY", customTaxes: null }, inCity.income)
    : { pay: 0, pretax: 0 };
  const cityTax = inCity
    ? newYorkCityTax(afterPretax(countedInCity), inCity.months, magi, status, t.stateDeduction)
    : null;
  const city = cityTax?.tax ?? 0;
  state += city;
  const fedEnds = published.bracketEnds[status];
  const topBracketStart = fedEnds.at(-1) ?? Infinity;
  const saltBase = year <= 2029 ? 40400 * 1.01 ** (year - 2026) : 10000;
  const saltThreshold = year <= 2029 ? 505000 * 1.01 ** (year - 2026) : Infinity;
  const salt = Math.max(10000, saltBase - 0.3 * Math.max(0, magi - saltThreshold));
  const insured = income.states
    ? income.states.reduce((n, p) => n + (p.state === "CA" ? p.payrollWages : 0), 0)
    : isCa
      ? Math.max(0, wages - payrollDed) + spouse + employerHsa
      : 0;
  const taken = income.states
    ? income.states.map((p) => contributions(p.state, p.work, year, l.ssBase))
    : [contributions(t.state, wholeYearWork(income), year, l.ssBase)];
  const statePayrollTax = insured * caSdiRate(t, year) + add(taken, (c) => c.total);
  /** The states that take a payroll tax this year. One someone has left can still tax their stock, but not this way. */
  const payrollStates = (income.states ?? [{ state: t.state, payrollWages: insured }]).flatMap(
    (p, i) => ((p.state === "CA" ? p.payrollWages : (taken[i]?.total ?? 0)) > 0 ? [p.state] : []),
  );
  const deductiblePayrollTax = insured * caSdiRate(t, year) + add(taken, (c) => c.deductible);
  const itemized =
    positive(income.mortgageInterest) +
    Math.min(
      salt,
      (t.stateTaxPaid == null ? state + deductiblePayrollTax : positive(t.stateTaxPaid)) +
        positive(income.propertyTaxes),
    );
  const totalItemized = Math.max(positive(t.federalDeduction), itemized);
  const limitedItemized =
    totalItemized - (2 / 37) * Math.min(totalItemized, Math.max(0, magi - topBracketStart * f));
  const deduction = Math.max(l.federalDeduction[status], limitedItemized);
  const taxable = Math.max(0, fedAgi - deduction);
  const taxableLong = Math.max(0, longGain - Math.max(0, deduction - fedAgi));
  const cgEnds = published.gainsEnds[status];
  const capitalTax =
    brackets(taxable + taxableLong, cgEnds, [0, 0.15, 0.2], f) -
    brackets(taxable, cgEnds, [0, 0.15, 0.2], f);
  const regular = brackets(taxable, fedEnds, federalRates, f) + capitalTax;
  const amtIncome = Math.max(0, magi - positive(income.mortgageInterest));
  const exemption = Math.max(
    0,
    published.amtExemption[status] * f -
      0.5 * Math.max(0, amtIncome - published.amtPhaseoutStart[status] * f),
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
    brackets(amtOrdinary, [published.amtBracketEnd], [0.26, 0.28], f) + amtCapitalTax - regular,
  );
  const niit = 0.038 * Math.min(Math.max(0, net), Math.max(0, magi - l.niit[status]));
  const federal = Math.max(
    0,
    Math.max(0, regular + amt - positive(t.federalCredits)) +
      niit +
      (Number(t.federalAdjustment) || 0),
  );
  const ss = 0.062 * (Math.min(w, l.ssBase) + Math.min(spouse, l.ssBase));
  const medicare = 0.0145 * (w + spouse);
  const additionalMedicare = 0.009 * Math.max(0, w + spouse - l.additionalMedicare[status]);
  const sdi = statePayrollTax;
  const federalBrackets = bracketRows(taxable, fedEnds, federalRates, f);
  const capitalBrackets = bracketRows(taxableLong, cgEnds, [0, 0.15, 0.2], f, taxable);
  const stateBrackets = income.states ? [] : (byState[0]?.brackets ?? []);
  const socialSecurityPay = Math.min(w, l.ssBase) + Math.min(spouse, l.ssBase);
  const extraFrom = l.additionalMedicare[status];
  const bills = [
    {
      id: "federal" as const,
      state: null,
      pay: fedPay,
      pretax: fedPretax,
      taxable: taxable + taxableLong,
      deduction,
      isItemized: limitedItemized > l.federalDeduction[status],
      lines: [
        ...bracketLines(federalBrackets),
        ...bracketLines(capitalBrackets, "gains"),
        { kind: "minimumTax" as const, rate: null, on: null, tax: amt },
        { kind: "investmentTax" as const, rate: 0.038, on: niit / 0.038, tax: niit },
      ],
    },
    ...byState.flatMap((s, i) => {
      // With an agreement, the state they work in taxes none of it.
      if (income.states && !s.tax && !s.agi) return [];
      return {
        ...s.bill,
        id: "state" as const,
        state: s.state,
        code: income.states?.[i]?.code,
        isItemized: false,
        lines: [
          ...s.bill.lines,
          { kind: "otherStateCredit" as const, rate: null, on: null, tax: -s.credit },
        ],
      };
    }),
    ...(cityTax ? [{ ...cityTax.bill, ...countedInCity }] : []),
    {
      id: "payroll" as const,
      state: null,
      pay: wages + spouse,
      pretax: wages - w,
      taxable: null,
      deduction: 0,
      isItemized: false,
      lines: [
        { kind: "socialSecurity" as const, rate: 0.062, on: socialSecurityPay, tax: ss },
        { kind: "medicare" as const, rate: 0.0145, on: w + spouse, tax: medicare },
        {
          kind: "extraMedicare" as const,
          rate: 0.009,
          on: Math.max(0, w + spouse - extraFrom),
          from: extraFrom,
          tax: additionalMedicare,
        },
        {
          kind: "californiaDisability" as const,
          rate: caSdiRate(t, year),
          on: insured,
          tax: insured * caSdiRate(t, year),
        },
        ...taken.flatMap((c) => c.lines),
      ],
    },
  ].map((bill): Bill => ({ ...bill, lines: withoutEmpty(bill.lines) }));
  const audit = {
    year,
    settings: t,
    /** The rates behind each tax. */
    bills,
    income: { ...income },
    federalAgi: magi,
    stateAgi: byState.reduce((n, s) => n + s.agi, 0),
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
    /** Empty in a year split between states, where `states` has each one's tax. */
    stateBrackets,
    states: byState.map((s) => ({
      state: s.state,
      share: s.share,
      tax: s.tax,
      /** Already taken off the tax, for another state's tax on the same income. */
      credit: s.credit,
    })),
    ordinaryTax: brackets(taxable, fedEnds, federalRates, f),
    capitalTax,
    regular,
    federalCreditsApplied: Math.min(positive(t.federalCredits), regular + amt),
    federalAdjustment: federal - (Math.max(0, regular + amt - positive(t.federalCredits)) + niit),
    stateBracketTax: stateBrackets.reduce((s, r) => s + r.tax, 0),
    stateNetAdjustments: state - local - city - stateBrackets.reduce((s, r) => s + r.tax, 0),
    localTax: local,
    /** What a spouse pays in New York or Massachusetts for family leave and disability insurance. */
    spouseContributions: add(taken, (c) => c.spouse),
    payrollStates,
    payrollWages: w,
    spousePayrollWages: spouse,
    amtIncome,
    amtExemption: exemption,
    amtTaxable,
    projectedFederal: isFederalEstimate(year),
    projectedState: byState.some((s) => isStateEstimate(s.state, year)),
    saltCap: salt,
  };
  return {
    audit,
    federal,
    /** Every state's income tax, and New York City's. */
    state,
    /** The part of `state` that's New York City's. */
    city,
    ss,
    medicare,
    additionalMedicare,
    sdi,
    niit,
    amt,
    fica: ss + medicare + additionalMedicare,
    total: federal + state + ss + medicare + additionalMedicare + sdi,
    federalTaxable: taxable + taxableLong,
    stateTaxable: byState.reduce((n, s) => n + s.taxable, 0),
    deduction,
    stateDeduction: byState.reduce((n, s) => n + s.deduction, 0),
    lossCarryforward: Math.max(0, -net - 3000),
  };
}

/** The state part withheld from bonuses and stock. Massachusetts adds more past its surtax threshold. */
export function supplementalStateRate(t: TaxSettings, chosen: number | null): number {
  if (t.state === "none") return 0;
  const published = { CA: 0.1023, NY: NEW_YORK_BONUS_RATE, MA: 0.05, custom: null }[t.state];
  return chosen ?? published ?? clamp(t.customStateRate, 0, 1);
}

/**
 * California tax to withhold from a year of regular pay, from the EDD's 2027 schedule (Method B). It's 10% above the
 * tax on 2026's brackets, with the 2026 deduction and credit. Single claims one allowance and married two.
 */
export function californiaWithholding(
  yearlyPay: number,
  year: number,
  settings: Settings = {},
): number {
  const t = merge(taxDefaults(), settings);
  const people = t.filing === "married" ? 2 : 1;
  const growth = (1 + t.bracketGrowth) ** Math.max(0, year - 2027);
  if (yearlyPay <= caNothingWithheld * people * growth) return 0;
  const deduction = Math.max(caStandardDeduction * people * growth, positive(t.stateDeduction));
  const taxable = Math.max(0, yearlyPay - deduction);
  const ends = caBracketEnds.map((v) => v * people);
  const tax = brackets(taxable, ends, caRates, growth) + 0.01 * Math.max(0, taxable - 1000000);
  return Math.max(
    0,
    1.1 * (tax - caExemptionCredit * people * growth) -
      positive(t.stateCredits) +
      (Number(t.stateAdjustment) || 0),
  );
}

export function federalWithholding(
  annualTaxable: number,
  year: number,
  settings: Settings = {},
): number {
  const t = merge(taxDefaults(), settings),
    status = t.filing === "married" ? "married" : "single",
    { published, yearsPast } = federalFor(year),
    f = (1 + t.bracketGrowth) ** yearsPast;
  const divisor = t.w4MultipleJobs ? 2 : 1;
  const ends = published.bracketEnds[status].map((v) => v / divisor);
  const base = Math.max(
    0,
    annualTaxable +
      positive(t.w4OtherIncome) -
      positive(t.w4Deductions) -
      limits(year, t).federalDeduction[status] / divisor,
  );
  return Math.max(0, brackets(base, ends, federalRates, f) - positive(t.w4Credits));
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
