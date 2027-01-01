// The data model from docs/data-model.md. Everything here is something a person can enter.
// Results (taxes, take-home cash, the flow) are calculated from it and never belong here.
//
// Changing a shape here changes what's saved in people's browsers. See src/storage/README.md first.
//
// Dollars are plain numbers, and percents are written as people say them: 10 means 10%.

/** Typed by the person, read from a document they confirmed, or our default until they change it. */
export type Source = "typed" | "document" | "assumed";

/** One answer, and where it came from. `null` in place of a Value means we don't know. */
export type Value<T> = { value: T; source: Source };

/** A calendar date such as "2026-09-01". No time or time zone. */
export type IsoDate = string;

export type PercentOrDollars = { unit: "percent" | "dollars"; amount: number };
/** An amount, or the most the IRS allows. What that comes to depends on the year, their age and their pay. */
export type OrMax = number | "max";
export type DollarsOrShares = { unit: "dollars" | "shares"; amount: number };

/** Part of a total that arrives some months after the start. The steps of a schedule add up to 100%. */
export type Step = { monthsAfterStart: number; percent: number };

/** Everything we save: one person and the jobs they entered. */
export type PayRecord = { person: Person; jobs: Job[] };

// ---- Job ----

export type Job = {
  id: string;
  type: Value<"offer" | "current">;
  start: Value<IsoDate> | null;
  /** Usually one. Empty until they choose a state. */
  places: Place[];
  /** Today's price. */
  sharePrice: Value<number> | null;
  pay: Piece[];
};

export type Place = {
  /** Two-letter code, such as "CA". Includes states whose tax rules we don't have yet. */
  state: Value<string>;
  /** Their own rate, for a state whose tax rules we don't have. null means they haven't given one. */
  taxRatePercent: Value<number> | null;
  /** Whether they live in New York City, which has its own income tax. null means they haven't said, or it's not New York. */
  livesInNewYorkCity: Value<boolean> | null;
  /** null means from the start of the job. */
  start: Value<IsoDate> | null;
  /** Where they live. null means they haven't said, so we assume it's the state they work in. */
  home: Home | null;
};

/** Where someone lives, which can be the state they work in or another one. */
export type Home = {
  state: Value<string>;
  /** Their own rate, the same as a place's. */
  taxRatePercent: Value<number> | null;
  livesInNewYorkCity: Value<boolean> | null;
  /** Whether they do the work at home, for an office in New York. null means they haven't said, or it's another state. */
  worksAtHome: Value<boolean> | null;
};

export type Piece =
  Salary | Bonus | OneTimeCash | StockGrant | EmployerSavings | StockPurchasePlan | Deduction;

/** A raise is another salary with a later start. */
export type Salary = {
  kind: "salary";
  id: string;
  yearly: Value<number>;
  /** null means from the start of the job. */
  start: Value<IsoDate> | null;
};

export type Bonus = {
  kind: "bonus";
  id: string;
  /** Per year. A percent is of salary. */
  amount: Value<PercentOrDollars>;
  /** 1 to 12. */
  paidInMonth: Value<number> | null;
};

/** Sign-on or relocation cash. */
export type OneTimeCash = {
  kind: "oneTimeCash";
  id: string;
  total: Value<number>;
  /** Counted from the start of the job, so it works before they know their start date. */
  payments: Value<Step[]>;
};

export type StockGrant = {
  kind: "stockGrant";
  id: string;
  /** The whole grant, not one year of it. */
  total: Value<DollarsOrShares>;
  /** The price used to turn dollars into shares. */
  grantPrice: Value<number> | null;
  /** null means from the start of the job. */
  start: Value<IsoDate> | null;
  /** Counted from the start of the grant. */
  vesting: Value<Step[]>;
  /** How many months apart shares arrive: 1, 3, 6 or 12. `vesting` follows it. null means `vesting` guesses it. */
  everyMonths: Value<number> | null;
  /** How many months the first shares wait: 0, 6 or 12. What builds up arrives at once. The same goes for null. */
  cliffMonths: Value<number> | null;
};

export type MatchStep = { ratePercent: Value<number>; limit: Value<PercentOrDollars> };
export type EmployerSavings = {
  kind: "employerSavings";
  id: string;
  /**
   * "50% of what you put in, up to 6% of salary" is a rate of 50 and a limit of 6 percent. `next` is a second step, on
   * the money after that: "then 50% of the next 2%" is a rate of 50 and a limit of 2 percent.
   */
  match401k: (MatchStep & { next: MatchStep | null }) | null;
  /** Dollars per year. */
  hsaYearly: Value<number> | null;
};

export type StockPurchasePlan = {
  kind: "stockPurchasePlan";
  id: string;
  discountPercent: Value<number>;
  /** Whether the discount applies to the earlier price when that one is lower. */
  looksBack: Value<boolean>;
  /** Each 1 to 12. */
  purchaseMonths: Value<number[]>;
};

/** Taken out of each paycheck, such as health insurance. */
export type Deduction = {
  kind: "deduction";
  id: string;
  yearly: Value<number>;
  beforeTax: Value<boolean>;
};

// ---- Person ----

export type Person = {
  filing: Value<"single" | "marriedJointly">;
  age: Value<number> | null;
  /** Dollars per year. */
  otherHouseholdIncome: Value<number>;
  /** Pay from another job in the year named, which affects that year's brackets and limits. */
  earnedElsewhere: Value<{ taxYear: number; amount: number }> | null;
  choices: Choices;
  monthlySpending: Value<number> | null;
};

/** What the person decides. The job sets the limits. */
export type Choices = {
  /** Percent of salary. */
  percent401k: Value<OrMax>;
  type401k: Value<"traditional" | "roth">;
  /** Dollars per year, on top of the regular 401(k). */
  afterTax401kYearly: Value<OrMax>;
  /** Dollars per year from the person, not the employer. */
  hsaYearly: Value<OrMax>;
  hsaCoverage: Value<"self" | "family">;
  /** Percent of salary. */
  stockPurchasePercent: Value<number>;
  whenSharesVest: Value<"sellForTax" | "sellAll" | "keepAll">;
  /** What happens to shares bought through a stock purchase plan. */
  whenPlanBuys: Value<"sellAll" | "keepAll">;
};
