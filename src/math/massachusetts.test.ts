import { describe, expect, test } from "vitest";
import { calculatePay } from "./compensation";
import {
  massachusettsBonusWithholding,
  massachusettsNetPay,
  massachusettsWithholding,
} from "./massachusetts";
import { calculateTax } from "./taxEngine";

// Worked out by hand, not copied from the code. Sources are in README.md. All amounts are made up.

const tax = (income: Parameters<typeof calculateTax>[0], filing: "single" | "married" = "single") =>
  calculateTax(income, 2027, { state: "MA", filing });

describe("Massachusetts, 2027", () => {
  test("single, $150,000", () => {
    // Less 4,400, and 2,000 of Social Security and Medicare: 5% of 143,600.
    expect(tax({ wages: 150000 }).state).toBeCloseTo(7180, 2);
  });
  test("single, $1,500,000: 4% more past $1,143,700", () => {
    // 1,493,600: 74,680, then 4% of 349,900.
    expect(tax({ wages: 1500000 }).state).toBeCloseTo(74680 + 13996, 2);
  });
  test("married, $250,000", () => {
    // Less 8,800 and one person's 2,000: 5% of 239,200.
    expect(tax({ wages: 250000 }, "married").state).toBeCloseTo(11960, 2);
    // With two people paid, each has 2,000.
    expect(tax({ wages: 150000, spouse: 100000 }, "married").state).toBeCloseTo(11860, 2);
  });
  test("married, $1,500,000: the same threshold as one person", () => {
    // 1,489,200: 74,460, then 4% of 345,500.
    expect(tax({ wages: 1500000 }, "married").state).toBeCloseTo(74460 + 13820, 2);
  });
  test("the threshold was $1,107,750 in 2026", () => {
    const { state } = calculateTax({ wages: 1500000 }, 2026, { state: "MA" });
    expect(state).toBeCloseTo(74680 + 0.04 * (1493600 - 1107750), 2);
  });
  test("401(k) and HSA money isn't taxed", () => {
    expect(tax({ wages: 150000, pretax: 20000, hsa: 3000 }).state).toBeCloseTo(0.05 * 120600, 2);
  });
  test("short-term gains have their own rate, and losses don't lower the tax on pay", () => {
    const base = { wages: 150000 };
    expect(tax({ ...base, shortGain: 10000 }).state).toBeCloseTo(7180 + 850, 2);
    expect(tax({ ...base, longGain: 10000 }).state).toBeCloseTo(7180 + 500, 2);
    expect(tax({ ...base, longGain: 10000, shortGain: -4000 }).state).toBeCloseTo(7180 + 300, 2);
    expect(tax({ ...base, shortGain: -10000 }).state).toBeCloseTo(7180, 2);
  });
  test("someone with little pay deducts only the Social Security and Medicare they paid", () => {
    // 7.65% of 20,000 is 1,530.
    expect(tax({ wages: 20000 }).state).toBeCloseTo(0.05 * (20000 - 4400 - 1530), 2);
  });
});

describe("Massachusetts withholding, 2027 (draft Circular M)", () => {
  test("the circular's own example of a bonus that crosses the threshold", () => {
    // A 1,032,000 salary less 2,000 and 4,400, then a 500,000 bonus: 9% of 381,900 and 5% of 118,100.
    const before = massachusettsNetPay(1032000, 80000, "single", false);
    expect(massachusettsBonusWithholding(500000, before, 2027)).toBeCloseTo(40276, 2);
  });
  test("regular pay past the threshold", () => {
    expect(massachusettsWithholding(1243700, 2027)).toBeCloseTo(0.05 * 1243700 + 4000, 2);
  });
  test("a married person claims a spouse who isn't paid", () => {
    expect(massachusettsNetPay(100000, 7650, "married", false)).toBe(100000 - 2000 - 8400);
    expect(massachusettsNetPay(100000, 7650, "married", true)).toBe(100000 - 2000 - 4400);
  });
  test("paychecks and stock", () => {
    const pay = calculatePay({
      taxYear: 2027,
      salary: 120000,
      frequency: "monthly",
      grants: [
        {
          value: 1200000,
          start: "2026-06-15",
          months: 12,
          interval: 12,
          grantPrice: 50,
          vestPrice: 50,
        },
      ],
      tax: { state: "MA" },
    });
    expect(pay.paychecks[0]?.state).toBeCloseTo((0.05 * 113600) / 12, 2);
    // 113,600 and 1,200,000 are 169,900 past the threshold.
    expect(pay.months[5]?.state).toBeCloseTo((0.05 * 113600) / 12 + 60000 + 0.04 * 169900, 1);
  });
});

test("Paid Family and Medical Leave takes 0.46%, up to the Social Security limit for each person", () => {
  expect(tax({ wages: 150000 }).sdi).toBeCloseTo(690, 2);
  expect(tax({ wages: 400000, spouse: 50000 }, "married").sdi).toBeCloseTo(884.58 + 230, 2);
  const pay = calculatePay({ taxYear: 2027, salary: 400000, tax: { state: "MA" } });
  expect(pay.months.reduce((n, m) => n + m.sdi, 0)).toBeCloseTo(884.58, 1);
});
