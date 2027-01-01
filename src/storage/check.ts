import type {
  DollarsOrShares,
  Home,
  OrMax,
  PayRecord,
  PercentOrDollars,
  Person,
  Piece,
  Place,
  Source,
  Step,
  Value,
} from "../model/pay";

// Tells a good saved record from a damaged one. TypeScript compares each check with its type in src/model/pay.ts, so
// adding a detail there without checking it here is an error. Details we don't recognize are allowed and kept.

type Check<T> = (x: unknown) => x is T;

const text: Check<string> = (x) => typeof x === "string";
const number: Check<number> = (x): x is number => Number.isFinite(x);
const flag: Check<boolean> = (x) => typeof x === "boolean";

const oneOf =
  <T extends string>(...options: T[]): Check<T> =>
  (x): x is T =>
    options.some((option) => option === x);

const numberFrom =
  (...options: number[]): Check<number> =>
  (x): x is number =>
    options.some((option) => option === x);

const listOf =
  <T>(check: Check<T>): Check<T[]> =>
  (x): x is T[] =>
    Array.isArray(x) && x.every(check);

const maybe =
  <T>(check: Check<T>): Check<T | null> =>
  (x): x is T | null =>
    x === null || check(x);

const shape =
  <T>(checks: { [K in keyof T]-?: Check<T[K]> }): Check<T> =>
  (x): x is T =>
    typeof x === "object" &&
    x !== null &&
    Object.entries<Check<unknown>>(checks).every(([key, check]) =>
      check((x as Record<string, unknown>)[key]),
    );

const source = oneOf<Source>("typed", "document", "assumed");
const value = <T>(check: Check<T>) => shape<Value<T>>({ value: check, source });

const amount = value(number);
const orMax = value<OrMax>((x): x is OrMax => x === "max" || number(x));
const date = maybe(value(text));
const steps = value(listOf(shape<Step>({ monthsAfterStart: number, percent: number })));
const percentOrDollars = value(
  shape<PercentOrDollars>({ unit: oneOf("percent", "dollars"), amount: number }),
);
const dollarsOrShares = value(
  shape<DollarsOrShares>({ unit: oneOf("dollars", "shares"), amount: number }),
);

const pieces: { [K in Piece["kind"]]: Check<Extract<Piece, { kind: K }>> } = {
  salary: shape({ kind: oneOf("salary"), id: text, yearly: amount, start: date }),
  bonus: shape({
    kind: oneOf("bonus"),
    id: text,
    amount: percentOrDollars,
    paidInMonth: maybe(amount),
  }),
  oneTimeCash: shape({ kind: oneOf("oneTimeCash"), id: text, total: amount, payments: steps }),
  stockGrant: shape({
    kind: oneOf("stockGrant"),
    id: text,
    total: dollarsOrShares,
    grantPrice: maybe(amount),
    start: date,
    vesting: steps,
    everyMonths: maybe(value(numberFrom(1, 3, 6, 12))),
    cliffMonths: maybe(value(numberFrom(0, 6, 12))),
  }),
  employerSavings: shape({
    kind: oneOf("employerSavings"),
    id: text,
    match401k: maybe(
      shape({
        ratePercent: amount,
        limit: percentOrDollars,
        next: maybe(shape({ ratePercent: amount, limit: percentOrDollars })),
      }),
    ),
    hsaYearly: maybe(amount),
  }),
  stockPurchasePlan: shape({
    kind: oneOf("stockPurchasePlan"),
    id: text,
    discountPercent: amount,
    looksBack: value(flag),
    purchaseMonths: value(listOf(number)),
  }),
  deduction: shape({
    kind: oneOf("deduction"),
    id: text,
    yearly: amount,
    beforeTax: value(flag),
  }),
};
const pieceChecks: Check<Piece>[] = Object.values(pieces);
const piece: Check<Piece> = (x): x is Piece => pieceChecks.some((check) => check(x));

const person = shape<Person>({
  filing: value(oneOf("single", "marriedJointly")),
  age: maybe(amount),
  otherHouseholdIncome: amount,
  earnedElsewhere: maybe(value(shape({ taxYear: number, amount: number }))),
  choices: shape({
    percent401k: orMax,
    type401k: value(oneOf("traditional", "roth")),
    afterTax401kYearly: orMax,
    hsaYearly: orMax,
    hsaCoverage: value(oneOf("self", "family")),
    stockPurchasePercent: amount,
    whenSharesVest: value(oneOf("sellForTax", "sellAll", "keepAll")),
    whenPlanBuys: value(oneOf("sellAll", "keepAll")),
  }),
  monthlySpending: maybe(amount),
});

export const isPayRecord: Check<PayRecord> = shape<PayRecord>({
  person,
  jobs: listOf(
    shape({
      id: text,
      type: value(oneOf("offer", "current")),
      start: date,
      places: listOf(
        shape<Place>({
          state: value(text),
          taxRatePercent: maybe(amount),
          livesInNewYorkCity: maybe(value(flag)),
          start: date,
          home: maybe(
            shape<Home>({
              state: value(text),
              taxRatePercent: maybe(amount),
              livesInNewYorkCity: maybe(value(flag)),
              worksAtHome: maybe(value(flag)),
            }),
          ),
        }),
      ),
      sharePrice: maybe(amount),
      pay: listOf(piece),
    }),
  ),
});
