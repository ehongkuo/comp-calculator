import { describe, expect, test } from "vitest";
import { calculatePay } from "../math/compensation";
import { fromPay } from "../math/fromPay";
import type { PayRecord } from "../model/pay";
import { emptyRecord } from "../model/start";
import { isPayRecord } from "../storage/check";
import { type Answers, OWNER, read, write } from "./answers";
import { type CanMax, maxOf } from "./most";
import { questionsIn } from "./questions";
import { answerText } from "./words";

// Every number here is made up, except the 2027 limits: Notice 2026-66 for a 401(k), Rev. Proc. 2026-24 for an HSA and
// Publication 969 for the $1,000 more from age 55.

const change = (record: PayRecord, changes: Partial<Answers>) =>
  (Object.keys(changes) as (keyof Answers)[]).reduce(
    (r, id) => write(r, OWNER[id] as Parameters<typeof write>[1], { ...read(r), ...changes }),
    record,
  );
const base = { salary: 180000, state: "TX" };
const max = { k401: "max", afterTax: "max", hsa: "max" } as const;
const contributions = (record: PayRecord) => {
  const [job] = record.jobs;
  const translated = job && fromPay(record.person, job);
  if (!translated?.ok) throw new Error("This pay can be worked out");
  const pay = calculatePay(translated.input);
  // Asking for the most is never asking for too much.
  expect(pay.warnings.filter((w) => w.includes("capped"))).toEqual([]);
  return pay.contributions;
};
/** What goes into the flow, after checking that each field shows the same. */
const saved = (some: Partial<Answers>) => {
  const record = change(emptyRecord(), { ...base, ...max, ...some });
  expect(isPayRecord(record)).toBe(true);
  const a = read(record);
  expect(a).toMatchObject(max);
  const c = contributions(record);
  const own = c.traditional + c.roth;
  expect((maxOf("k401", a).fills * (a.salary ?? 0)) / 100).toBeCloseTo(own, 2);
  expect(maxOf("afterTax", a).fills).toBeCloseTo(c.mega, 2);
  expect(maxOf("hsa", a).fills).toBeCloseTo(c.hsa, 2);
  return [own, c.mega, c.hsa].map(Math.round);
};
const says = (id: CanMax, some: Partial<Answers>) =>
  maxOf(id, read(change(emptyRecord(), { ...base, ...max, ...some }))).says;

describe("the most allowed in 2027, by hand", () => {
  test("by age: 401(k), after-tax 401(k), HSA", () => {
    // 75,000 less 25,500. Money added from age 50 doesn't use up the 75,000.
    expect(saved({})).toEqual([25500, 49500, 4500]);
    expect(saved({ age: 49 })).toEqual([25500, 49500, 4500]);
    expect(saved({ age: 50 })).toEqual([34000, 49500, 4500]);
    expect(saved({ age: 55 })).toEqual([34000, 49500, 5500]);
    expect(saved({ age: 60 })).toEqual([37250, 49500, 5500]);
    expect(saved({ age: 63 })).toEqual([37250, 49500, 5500]);
    expect(saved({ age: 64 })).toEqual([34000, 49500, 5500]);
  });
  test("a match uses up part of the after-tax limit", () => {
    // Half of 6% of 180,000 is 5,400.
    expect(saved({ match: 50, matchLimit: 6 })).toEqual([25500, 44100, 4500]);
    const dollars = { match: 100, matchLimit: 4000, matchUnit: "dollars" } as const;
    expect(saved(dollars)).toEqual([25500, 45500, 4500]);
    // Only 375,000 of pay is matched: half of 22,500 is 11,250.
    expect(saved({ salary: 500000, match: 50, matchLimit: 6 })).toEqual([25500, 38250, 4500]);
  });
  test("a match with two steps uses up room for both", () => {
    // All of 3% of 180,000 is 5,400, and half of the next 2% is 1,800.
    const steps = { match: 100, matchLimit: 3, isNextMatchOpen: true, nextMatch: 50 };
    expect(saved({ ...steps, nextMatchLimit: 2 })).toEqual([25500, 42300, 4500]);
  });
  test("a smaller 401(k) leaves more room for after-tax money", () => {
    // 10% of 180,000 is 18,000, and 75,000 less that is 57,000.
    expect(contributions(change(emptyRecord(), { ...base, k401: 10, afterTax: "max" })).mega).toBe(
      57000,
    );
  });
  test("HSA cover for a family", () => {
    expect(saved({ hsaCovers: "family" })).toEqual([25500, 49500, 9000]);
    expect(saved({ hsaCovers: "family", age: 55 })).toEqual([34000, 49500, 10000]);
  });
  test("no more than they're paid", () => {
    expect(saved({ salary: 20000 })).toEqual([20000, 0, 4500]);
    // The limit on everything is the smaller of 75,000 and their pay: 60,000 less 25,500.
    expect(saved({ salary: 60000 })).toEqual([25500, 34500, 4500]);
  });
  test("from age 50, both kinds together are no more than they're paid", () => {
    // The plan has room for 60,000 less 25,500, but only 60,000 less 34,000 of pay is left.
    expect(saved({ salary: 60000, age: 50 })).toEqual([34000, 26000, 4500]);
    expect(saved({ salary: 60000, age: 61 })).toEqual([37250, 22750, 5500]);
    expect(saved({ salary: 30000, age: 60 })).toEqual([30000, 0, 5500]);
    expect(saved({ salary: 34000, age: 50 })).toEqual([34000, 0, 4500]);
    // Enough pay for all of it.
    expect(saved({ salary: 100000, age: 50 })).toEqual([34000, 49500, 4500]);
  });
  test("from age 50, a match still counts toward the limit on everything", () => {
    // 60,000 less 25,500 less all of 3,600 leaves 30,900, more than the 26,000 of pay left.
    const match = { salary: 60000, age: 50, matchLimit: 6 };
    expect(saved({ ...match, match: 100 })).toEqual([34000, 26000, 4500]);
    // 5 times 3,600 is 18,000, which leaves 16,500.
    expect(saved({ ...match, match: 500 })).toEqual([34000, 16500, 4500]);
  });
  test("a Roth 401(k) has the same limit", () => {
    expect(saved({ k401Type: "roth", age: 50 })).toEqual([34000, 49500, 4500]);
  });
});

test("money an employer puts in an HSA uses up part of its limit", () => {
  const record = change(emptyRecord(), { ...base, hsa: "max", match: 50, matchLimit: 6 });
  const jobs = record.jobs.map((job) => ({
    ...job,
    pay: job.pay.map((p) =>
      p.kind === "employerSavings"
        ? { ...p, hsaYearly: { value: 1000, source: "typed" as const } }
        : p,
    ),
  }));
  expect(contributions({ ...record, jobs }).hsa).toBe(3500);
});

test("it follows later answers until an amount is typed", () => {
  const record = change(emptyRecord(), { ...base, ...max });
  const later = change(record, { age: 52, match: 100, matchLimit: 5, hsaCovers: "family" });
  // 5% of 180,000 is 9,000.
  expect(contributions(later)).toMatchObject({ mega: 40500, hsa: 9000 });
  expect(contributions(later).traditional).toBeCloseTo(34000, 2);
  const typed = change(later, { k401: 10 });
  expect(contributions(change(typed, { age: 30 })).traditional).toBeCloseTo(18000, 2);
});

test("the hint says which limit it used, only while it's used", () => {
  expect(says("k401", {})).toBe("$25,500 a year, the 2027 IRS limit under age 50.");
  expect(says("k401", { age: 50 })).toBe("$34,000 a year, the 2027 IRS limit from age 50.");
  expect(says("k401", { age: 61 })).toBe("$37,250 a year, the 2027 IRS limit at ages 60 to 63.");
  expect(says("k401", { salary: 20000 })).toBe(
    "All of your salary, which is less than the 2027 IRS limit of $25,500.",
  );
  expect(says("afterTax", {})).toBe(
    "What’s left of the 2027 IRS limit of $75,000 after your 401(k). Your plan may allow less.",
  );
  expect(says("afterTax", { match: 50, matchLimit: 6 })).toContain("your 401(k) and its match.");
  expect(says("afterTax", { salary: 60000 })).toContain("your $60,000 salary");
  // 75,000 less 34,000 isn't 49,500, so it says what doesn't count.
  expect(says("afterTax", { age: 50 })).toBe(
    "What’s left of the 2027 IRS limit of $75,000 after your 401(k), not counting the $8,500 extra from age 50. Your plan may allow less.",
  );
  expect(says("afterTax", { age: 61 })).toContain(
    "not counting the $11,750 extra at ages 60 to 63.",
  );
  expect(says("afterTax", { age: 64 })).toContain("not counting the $8,500 extra from age 50.");
  expect(says("afterTax", { age: 50, k401: 10 })).not.toContain("not counting");
  // Here it does add up: 60,000 less 34,000 is 26,000, whatever the match.
  expect(says("afterTax", { salary: 60000, age: 50, match: 50, matchLimit: 6 })).toBe(
    "What’s left of your $60,000 salary after your 401(k). Your plan may allow less.",
  );
  expect(says("hsa", {})).toBe("The 2027 IRS limit for one person.");
  expect(says("hsa", { hsaCovers: "family", age: 55 })).toBe(
    "The 2027 IRS limit for a family, with $1,000 more from age 55.",
  );
  const hint = (amount: Answers["hsa"]) => {
    const a = read(change(emptyRecord(), { ...base, hsa: amount }));
    const [hsa] = questionsIn("hsa", a, a);
    return hsa?.kind === "number" ? hsa.hint : null;
  };
  expect(hint(3000)).toBeUndefined();
  expect(hint("max")).toContain("IRS limit");
});

test("the list of answers says Max", () => {
  const text = (form: "k401" | "hsa", some: Partial<Answers>) =>
    answerText(form, read(change(emptyRecord(), { ...base, ...some })));
  expect(text("k401", { k401: "max" })).toBe("Max");
  expect(text("k401", { k401: "max", afterTax: "max" })).toBe("Max + max after-tax");
  expect(text("k401", { k401: 8, afterTax: 5000 })).toBe("8% + $5,000");
  expect(text("hsa", { hsa: "max" })).toBe("Max");
});
