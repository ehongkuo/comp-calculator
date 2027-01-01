import type { Limits, TaxSettings } from "./taxEngine";

// What the math takes in. Rates are fractions here: 0.1 means 10%. The app's own record is in src/model,
// and fromPay.ts turns one into the other.

export type PayFrequency = "weekly" | "biweekly" | "semimonthly" | "monthly";
/** cover: sell enough to pay the tax withheld. sell: sell everything. hold: sell nothing. */
export type SaleMode = "cover" | "sell" | "hold";

/** Months after the grant starts, and the part of it that vests, from 0 to 1. */
export type VestStep = {
  elapsed: number;
  fraction: number;
  /**
   * When it vests, to the day, in months after the tax year starts. Only needed when that isn't the day `elapsed` gives,
   * and only for which side of a move it's on.
   */
  vestsAt?: number | undefined;
};

export type Grant = {
  name?: string | undefined;
  /** Dollars at the grant price, for the whole grant. */
  value: number;
  start: string;
  months: number;
  /** Months between vests. */
  interval: number;
  /** Months before the first vest. */
  cliff?: number | undefined;
  grantPrice: number;
  vestPrice?: number | undefined;
  /** Percent of the grant in each year. Leave out for the same amount every month. */
  annualAllocations?: number[] | undefined;
  /** Exact vests, for schedules the settings above can't describe. Used instead of them. */
  steps?: VestStep[] | undefined;
  /** A new grant like this one every year. */
  repeat?: boolean | undefined;
  saleMode?: SaleMode | undefined;
  /** When the work for it began, in months after the tax year starts. For splitting it after a move. */
  earnedFrom?: number | undefined;
};

/** Somewhere they live and work, and the months after the tax year starts when it begins. Can be negative. */
export type WorkPlace = Pick<TaxSettings, "state" | "customStateRate"> & {
  from: number;
  customTaxes?: TaxSettings["customTaxes"] | undefined;
  /** They live in New York City. */
  newYorkCity?: boolean | undefined;
  /** The two-letter code of a state with a typed rate. Only in a year when someone works outside their home state. */
  code?: string | undefined;
  /** Where they live, when it's another state. */
  home?: HomePlace | undefined;
};
/** Another state they live in, and how it and the state they work in share the tax. Rules are in twoStates.ts. */
export type HomePlace = Omit<WorkPlace, "from" | "home"> & {
  /** Only the home state taxes their pay. */
  taxesAlone: boolean;
  /** Which state takes the other's tax off its own. */
  credit: "home" | "work" | "none";
  /** They do the work at home, for an office in the other state. */
  worksAtHome: boolean;
};

/** A yearly salary, and the months after the tax year starts when it begins and ends. */
export type SalaryPeriod = { yearly: number; from: number; to: number };

/** Cash paid once, on or after a date. */
export type CashPayment = {
  date: string;
  amount: number;
  /** When the work for it began, in months after the tax year starts. For splitting it after a move. */
  earnedFrom?: number | undefined;
  /** When it's paid, in the same months, if `date` isn't exact. Decides which side of a move it's on. */
  paidAt?: number | undefined;
  /** Sign-on or relocation cash, not a bonus. The math treats both the same. */
  isOneTime?: boolean | undefined;
};

export type Enrollment = {
  enrolled?: boolean | undefined;
  rate?: number | undefined;
  end?: string | undefined;
  purchaseDate?: string | undefined;
  offerPrice?: number | undefined;
  purchasePrice?: number | undefined;
  salePrice?: number | undefined;
};

/** Employee stock purchase plan. */
export type Espp = {
  enabled: boolean;
  /** A Section 423 plan, the usual kind. */
  qualifiedPlan: boolean;
  rate: number;
  bonusEligible: boolean;
  discount: number;
  lookback: boolean;
  offerPrice: number;
  purchasePrice: number;
  salePrice: number;
  periodMonths: number;
  start: string;
  /** Last day of the first offering, when it isn't the day before the next one. */
  end?: string | undefined;
  holdMonths: number;
  holdShares: boolean;
  /** Most shares per purchase. 0 means no cap. */
  shareCap: number;
  annualFmvLimit: number;
  annualPayrollCap?: number | undefined;
  stopAtAnnualLimit?: boolean | undefined;
  payrollRounding?: boolean | undefined;
  fractional: boolean;
  fee: number;
  autoEnroll?: boolean | undefined;
  firstEnrollmentDate?: string | undefined;
  employmentStart?: string | undefined;
  employmentEnd?: string | undefined;
  minRate?: number | undefined;
  maxRate?: number | undefined;
  enrollments?: Record<string, Enrollment> | undefined;
  reserveFutureTax?: boolean | undefined;
  reserveSaleMonths?: number | undefined;
};

export type Retirement = {
  traditional: number;
  roth: number;
  max401k: boolean;
  /** After-tax 401(k) moved to Roth. */
  mega: number;
  megaEnabled: boolean;
  maxMega: boolean;
  megaAnnualCap?: number | undefined;
  employerAnnual: number;
  matchRate: number;
  matchPercent: number;
  /** A second step of the match, on the money after the first. */
  nextMatchRate: number;
  nextMatchPercent: number;
  bonusEligible: boolean;
  rsuEligible: boolean;
  contributionGrowth: number;
  priorDeferrals: number;
  priorEmployer: number;
  priorAfterTax: number;
  ira: number;
  maxIra: boolean;
  iraMode: "roth" | "backdoor";
  iraPretaxBalance: number;
  iraBasis: number;
  conversionDelayMonths: number;
  priorYearWages: number;
};

export type Hsa = {
  eligible: boolean;
  coverage: "single" | "family";
  employee: number;
  maxContribution: boolean;
  employer: number;
  /** Taken from the paycheck, so it skips Social Security and Medicare too. */
  payroll: boolean;
  eligibleMonths: number;
  prior: number;
};

/** Dollars per month. */
export type Benefits = {
  health: number;
  dental: number;
  vision: number;
  fsa: number;
  otherPretax: number;
  otherPosttax: number;
};

// The amounts on one paycheck.
export const fields = [
  "salary",
  "bonus",
  "allowance",
  "taxableAllowance",
  "imputed",
  "traditional",
  "roth",
  "mega",
  "hsa",
  "health",
  "post",
  "espp",
  "employer",
  "hsaEmployer",
  "federal",
  "state",
  "ss",
  "medicare",
  "sdi",
  "local",
] as const;
export type Field = (typeof fields)[number];
export type Amounts = Record<Field, number>;
type Taxable = "taxablePayroll" | "taxableFederal" | "taxableMedicare";
export type PaystubAmounts = Partial<
  Record<Field | Taxable | "rsu" | "rsuOffset" | "employerMedical", number>
>;

export type BenefitCategory =
  | "health"
  | "fsa"
  | "dependentCare"
  | "commuter"
  | "parking"
  | "post"
  | "restrictedPost"
  | "allowance"
  | "taxableAllowance"
  | "imputed"
  | "employerMedical";
export type BenefitSchedule = "paycheck" | "monthly" | "quarterly" | "annual" | "review";
export type Benefit = {
  id: string;
  label: string;
  category: BenefitCategory;
  current: number | null;
  ytd: number | null;
  annualCap?: number | null | undefined;
  schedule: BenefitSchedule;
  /** The person chose the schedule. */
  scheduleSet?: boolean | undefined;
  anchorMonth?: number | undefined;
};
export type BenefitAmount = Benefit & { value: number };

export type PaystubKind = "regular" | "equity" | "bonus";
/** One paystub, already read and confirmed. */
export type Paystub = {
  id?: string | undefined;
  date: string;
  kind: PaystubKind;
  periodStart?: string | undefined;
  periodEnd?: string | undefined;
  current: PaystubAmounts;
  ytd: PaystubAmounts;
  netPay: number;
  benefits?: Benefit[] | undefined;
};

export type Election = {
  mode: "percent" | "fixed";
  value: number;
  sourceDate?: string | undefined;
  manual?: boolean | undefined;
};
export type Elections = { [K in Field]?: Election | undefined };

export type Payroll = {
  useYtd: boolean;
  elections: Elections;
  records: Paystub[];
  bonusDate?: string | undefined;
  uploadBaseline?: boolean | undefined;
  benefitPlans?: Benefit[] | undefined;
  /** Names of settings the person typed, which beat what a paystub shows. */
  manualFields?: string[] | undefined;
  annualSettingKeys?: Field[] | undefined;
};

export type PayInput = {
  taxYear: number;
  age: number;
  salary: number;
  salaryGrowth: number;
  bonusPercent: number;
  /** 1 to 12. */
  bonusMonth: number;
  /** Bonuses and one-time cash, each on its own date in the tax year. Used instead of the two settings above. */
  cashPayments?: CashPayment[] | undefined;
  /** The first day of the job, when it's in the tax year. `salary` is then what's paid from that day. */
  startDate?: string | undefined;
  /** Wages from another employer in the tax year. */
  earnedElsewhere: number;
  /** Every place that matters this year, in order, when there's more than one. Used instead of `tax.state`. */
  places?: WorkPlace[] | undefined;
  /** Each salary and when it's paid, for splitting the year after a move. Leave out when it's the same all year. */
  salaries?: SalaryPeriod[] | undefined;
  frequency: PayFrequency;
  /** Any one payday, for weekly and biweekly pay. */
  firstPayday: string;
  stockGrowth: number;
  /** Today's price. When above 0, every vest, purchase and sale uses it. */
  sharePrice: number;
  grants: Grant[];
  tax: TaxSettings;
  retirement: Retirement;
  hsa: Hsa;
  benefits: Benefits;
  espp: Espp;
  payroll: Payroll;
};

/** What was known about an earlier year, when it differs from the forecast. */
export type PastYear = {
  employed?: boolean | undefined;
  salary?: number | undefined;
  bonusPercent?: number | undefined;
  rsuSellToCover?: number | undefined;
};

export type RsuVest = {
  grantIndex: number;
  name: string;
  date: string;
  shares: number;
  value: number;
  mode: SaleMode;
  earnedFrom?: number | undefined;
  vestsAt?: number | undefined;
};

export type { Limits, TaxSettings };
