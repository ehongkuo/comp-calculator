import { createRoot } from "react-dom/client";
import { MoneyFlow } from "../../src/flow/MoneyFlow";
import { sampleJob, samplePerson } from "../../src/flow/sample";
import type { Job, Person, Piece, StockGrant, Value } from "../../src/model/pay";
import { emptyRecord } from "../../src/model/start";
import "../../src/styles/tokens.css";
import "../../src/styles/global.css";

// Shows the money flow with one of these made-up jobs, named in the address after the #. Not part of the built app.

const typed = <T,>(value: T): Value<T> => ({ value, source: "typed" });
const assumed = <T,>(value: T): Value<T> => ({ value, source: "assumed" });
const { person } = emptyRecord();

const salary = (yearly: number): Piece => ({
  kind: "salary",
  id: "salary",
  yearly: typed(yearly),
  start: null,
});
const bonus: Piece = {
  kind: "bonus",
  id: "bonus",
  amount: typed({ unit: "percent", amount: 15 }),
  paidInMonth: null,
};
const grant = (amount: number, years = 4): StockGrant => ({
  kind: "stockGrant",
  everyMonths: null,
  cliffMonths: null,
  id: "grant",
  total: typed({ unit: "dollars", amount }),
  grantPrice: null,
  start: null,
  vesting: assumed(
    Array.from({ length: years }, (_, i) => ({
      monthsAfterStart: 12 * (i + 1),
      percent: 100 / years,
    })),
  ),
});
const job = (state: string, pay: Piece[], changes: Partial<Job> = {}): Job => ({
  id: "job",
  type: typed("offer"),
  start: null,
  places: [
    {
      state: typed(state),
      taxRatePercent: null,
      home: null,
      livesInNewYorkCity: null,
      start: null,
    },
  ],
  sharePrice: typed(40),
  pay,
  ...changes,
});

const everything: Piece[] = [
  salary(240000),
  bonus,
  grant(300000, 7),
  {
    kind: "oneTimeCash",
    id: "sign-on",
    total: typed(30000),
    payments: assumed([{ monthsAfterStart: 0, percent: 100 }]),
  },
  {
    kind: "stockPurchasePlan",
    id: "plan",
    discountPercent: typed(15),
    looksBack: typed(true),
    purchaseMonths: typed([5, 11]),
  },
  { kind: "deduction", id: "health", yearly: typed(3000), beforeTax: typed(true) },
];

const CASES: Record<string, [Person, Job]> = {
  // The sample's numbers as someone's own job, which has the years, the share price and the guesses.
  "full-job": [samplePerson, { ...sampleJob, id: "job" }],
  "no-stock-or-bonus": [person, job("TX", [salary(120000)])],
  "huge-grant": [person, job("CA", [salary(180000), bonus, grant(2000000)])],
  "no-salary": [person, job("CA", [grant(200000)])],
  "unsupported-state": [person, job("NJ", [salary(150000)])],
  "new-york-city": [person, job("NY", [salary(180000), bonus, grant(200000)])],
  massachusetts: [person, job("MA", [salary(180000), bonus, grant(200000)])],
  "two-states-tax-it": [
    person,
    job("MA", [salary(180000), bonus, grant(200000)], {
      start: typed("2026-01-01"),
      places: ["MA", "NY"].map((state, i) => ({
        state: typed(state),
        taxRatePercent: null,
        home: null,
        livesInNewYorkCity: null,
        start: i ? typed("2026-07-01") : null,
      })),
    }),
  ],
  "more-out-than-in": [
    {
      ...person,
      monthlySpending: typed(9000),
      choices: { ...person.choices, percent401k: typed(10) },
    },
    job("CA", [salary(130000)]),
  ],
  everything: [
    {
      ...person,
      otherHouseholdIncome: typed(12000),
      monthlySpending: typed(5000),
      choices: {
        ...person.choices,
        percent401k: typed(8),
        afterTax401kYearly: typed(6000),
        hsaYearly: typed(3000),
        stockPurchasePercent: typed(5),
      },
    },
    job("CA", everything),
  ],
  "moves-states": [
    person,
    job("CA", [salary(180000), bonus, grant(200000)], {
      start: typed("2026-01-01"),
      places: [
        {
          state: typed("CA"),
          taxRatePercent: null,
          home: null,
          livesInNewYorkCity: null,
          start: null,
        },
        {
          state: typed("WA"),
          taxRatePercent: null,
          home: null,
          livesInNewYorkCity: null,
          start: typed("2026-07-01"),
        },
      ],
    }),
  ],
  "grant-price-only": [
    { ...person, choices: { ...person.choices, percent401k: typed(30) } },
    job("CA", [salary(180000), { ...grant(200000), grantPrice: typed(80) }], { sharePrice: null }),
  ],
  "all-shares-sold": [
    { ...person, choices: { ...person.choices, whenSharesVest: typed("sellAll") } },
    job("WA", [salary(160000), grant(400000)], { sharePrice: null }),
  ],
};

const chosen = CASES[location.hash.slice(1)];
const root = document.getElementById("root");
if (!chosen || !root) throw new Error(`No made-up job called ${location.hash}`);
createRoot(root).render(<MoneyFlow person={chosen[0]} job={chosen[1]} />);
