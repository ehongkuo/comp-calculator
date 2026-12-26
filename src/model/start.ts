import type { PayRecord, Value } from "./pay";

const assumed = <T>(value: T): Value<T> => ({ value, source: "assumed" });

/** The record before anyone has entered anything: no jobs, and our defaults marked as assumed. */
export function emptyRecord(): PayRecord {
  return {
    person: {
      filing: assumed("single"),
      age: null,
      otherHouseholdIncome: assumed(0),
      earnedElsewhere: null,
      choices: {
        percent401k: assumed(0),
        type401k: assumed("traditional"),
        afterTax401kYearly: assumed(0),
        hsaYearly: assumed(0),
        hsaCoverage: assumed("self"),
        stockPurchasePercent: assumed(0),
        whenSharesVest: assumed("sellForTax"),
        whenPlanBuys: assumed("sellAll"),
      },
      monthlySpending: null,
    },
    jobs: [],
  };
}

/** The id of the sample job. Storage refuses to save a job with this id. */
export const SAMPLE_JOB_ID = "sample";
