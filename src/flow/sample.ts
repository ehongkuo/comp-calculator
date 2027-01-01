import type { Job, Person, Step, Value } from "../model/pay";
import { emptyRecord, SAMPLE_JOB_ID } from "../model/start";

// A made-up job to look at before someone enters their own. It's never saved: storage refuses this id.

const set = <T>(value: T): Value<T> => ({ value, source: "typed" });
const { person } = emptyRecord();

/** Every 3 months, with more in the earlier years, so the years have something to show. */
const overFourYears: Step[] = [40, 30, 20, 10].flatMap((percent, year) =>
  [3, 6, 9, 12].map((month) => ({ monthsAfterStart: 12 * year + month, percent: percent / 4 })),
);

export const samplePerson: Person = {
  ...person,
  filing: set("single"),
  age: set(30),
  choices: {
    ...person.choices,
    percent401k: set(10),
    type401k: set("traditional"),
    whenSharesVest: set("sellForTax"),
  },
};

export const sampleJob: Job = {
  id: SAMPLE_JOB_ID,
  type: set("offer"),
  start: null,
  places: [
    {
      state: set("CA"),
      taxRatePercent: null,
      livesInNewYorkCity: null,
      start: null,
      home: {
        state: set("CA"),
        taxRatePercent: null,
        livesInNewYorkCity: null,
        worksAtHome: null,
      },
    },
  ],
  sharePrice: set(50),
  pay: [
    { kind: "salary", id: "sample-salary", yearly: set(180000), start: null },
    {
      kind: "bonus",
      id: "sample-bonus",
      amount: set({ unit: "percent", amount: 10 }),
      paidInMonth: null,
    },
    {
      kind: "stockGrant",
      everyMonths: null,
      cliffMonths: null,
      id: "sample-grant",
      total: set({ unit: "dollars", amount: 200000 }),
      grantPrice: set(50),
      start: null,
      vesting: set(overFourYears),
    },
  ],
};
