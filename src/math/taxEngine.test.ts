import { describe, expect, test } from "vitest";
import { calculateTax, federalWithholding, limits } from "./taxEngine";

// Every expected number is worked out by hand from the published 2026 tables, not copied from the code.
// Sources are listed in README.md. All people and amounts are made up.

const tax = (income: Parameters<typeof calculateTax>[0], settings = {}) =>
  calculateTax(income, 2026, settings);

describe("federal income tax, 2026 (Rev. Proc. 2025-32)", () => {
  test("single, $180,000", () => {
    // 180,000 - 16,100 = 163,900. Tax is 17,966 + 24% of the amount over 105,700.
    expect(tax({ wages: 180000 }).federal).toBeCloseTo(17966 + 0.24 * 58200, 2);
  });
  test("married filing jointly, $300,000", () => {
    // 300,000 - 32,200 = 267,800. Tax is 35,932 + 24% of the amount over 211,400.
    const t = tax({ wages: 300000 }, { filing: "married" });
    expect(t.federal).toBeCloseTo(35932 + 0.24 * 56400, 2);
  });
  test("traditional 401(k) and benefits lower taxable income", () => {
    const t = tax({ wages: 180000, pretax: 18000, payrollDeduction: 2400 });
    expect(t.federalTaxable).toBeCloseTo(180000 - 18000 - 2400 - 16100, 2);
  });
  test("long-term gains stack on top of other income", () => {
    // 90,000 - 16,100 = 73,900, already past the 0% limit of 49,450, so all 10,000 is taxed at 15%.
    const gain = tax({ wages: 90000, longGain: 10000 }).federal - tax({ wages: 90000 }).federal;
    expect(gain).toBeCloseTo(1500, 2);
    // 50,000 - 16,100 = 33,900, which leaves 15,550 of the gain at 0%.
    const lower = tax({ wages: 50000, longGain: 20000 }).federal - tax({ wages: 50000 }).federal;
    expect(lower).toBeCloseTo(0.15 * (20000 - 15550), 2);
  });
  test("a net loss lowers other income by at most $3,000, and the rest carries forward", () => {
    const t = tax({ wages: 100000, shortGain: -8000 });
    expect(t.audit.federalAgi).toBeCloseTo(97000, 2);
    expect(t.lossCarryforward).toBeCloseTo(5000, 2);
  });
  test("credits can't go past zero", () => {
    expect(tax({ wages: 60000 }, { federalCredits: 50000 }).federal).toBe(0);
  });
});

describe("itemized deductions, 2026 (Publication 505, 26 USC 68)", () => {
  test("state tax deduction shrinks by 30% of income over $505,000", () => {
    // 40,400 - 30% of 35,000 = 29,900. California tax here is higher than that, so the cap applies.
    const t = tax({ wages: 540000 }, { state: "CA" });
    expect(t.deduction).toBeCloseTo(29900, 2);
    // 540,000 - 29,900 = 510,100. Tax is 58,448 + 35% of the amount over 256,225.
    expect(t.federal).toBeCloseTo(58448 + 0.35 * 253875, 2);
  });
  test("state tax deduction never drops below $10,000", () => {
    const t = tax({ wages: 590000, propertyTaxes: 30000, mortgageInterest: 20000 });
    // 40,400 - 30% of 85,000 = 14,900, plus 20,000 of mortgage interest.
    expect(t.deduction).toBeCloseTo(34900, 2);
    // At 640,000 the same sum falls below zero, so 10,000 is used.
    expect(tax({ wages: 640000, propertyTaxes: 30000, mortgageInterest: 20000 }).deduction).toBe(
      30000,
    );
  });
  test("itemized deductions shrink by 2/37 in the top bracket", () => {
    // 60,000 + 10,000 = 70,000, less 2/37 of it.
    const t = tax({ wages: 900000, mortgageInterest: 60000, propertyTaxes: 50000 });
    expect(t.deduction).toBeCloseTo(70000 - 140000 / 37, 2);
    expect(t.federal).toBeCloseTo(192979.25 + 0.37 * (900000 - 70000 + 140000 / 37 - 640600), 2);
  });
});

describe("alternative minimum tax, 2026 (Rev. Proc. 2025-32, 26 USC 55)", () => {
  test("long-term gains use the 15% room left by regular taxable income", () => {
    const t = tax({ wages: 100000, longGain: 1500000 });
    // Regular: 83,900 of other income is 5,800 + 22% of 33,500. Gains fill 15% up to 545,500, then 20%.
    const gains = 0.15 * (545500 - 83900) + 0.2 * (1583900 - 545500);
    const regular = 5800 + 0.22 * 33500 + gains;
    // AMT: no exemption or standard deduction left, so 26% of 100,000 plus the same tax on gains.
    expect(t.amt).toBeCloseTo(26000 + gains - regular, 2);
    expect(t.amt).toBeCloseTo(12830, 2);
  });
  test("doesn't apply to ordinary pay", () => {
    for (const wages of [50000, 180000, 400000, 700000, 2000000])
      expect(tax({ wages }, { state: "CA" }).amt).toBe(0);
  });
});

describe("Social Security, Medicare and investment tax, 2026", () => {
  test("Social Security stops at $184,500 for each person", () => {
    expect(tax({ wages: 180000 }).ss).toBeCloseTo(11160, 2);
    expect(tax({ wages: 300000 }).ss).toBeCloseTo(0.062 * 184500, 2);
    const both = tax({ wages: 300000, spouse: 100000 }, { filing: "married" });
    expect(both.ss).toBeCloseTo(0.062 * 184500 + 6200, 2);
  });
  test("extra 0.9% Medicare tax starts at $200,000 single and $250,000 married", () => {
    expect(tax({ wages: 300000 }).medicare).toBeCloseTo(4350, 2);
    expect(tax({ wages: 300000 }).additionalMedicare).toBeCloseTo(900, 2);
    expect(tax({ wages: 300000 }, { filing: "married" }).additionalMedicare).toBeCloseTo(450, 2);
  });
  test("401(k) contributions don't lower payroll tax, but paycheck HSA contributions do", () => {
    const base = tax({ wages: 100000 }).fica;
    expect(tax({ wages: 100000, pretax: 10000 }).fica).toBeCloseTo(base, 2);
    const hsa = tax({ wages: 100000, hsa: 4000, hsaPayroll: 4000 });
    expect(base - hsa.fica).toBeCloseTo(4000 * 0.0765, 2);
  });
  test("3.8% investment tax on the smaller of gains and income past the threshold", () => {
    expect(tax({ wages: 195000, longGain: 10000 }).niit).toBeCloseTo(0.038 * 5000, 2);
    expect(tax({ wages: 250000, longGain: 10000 }).niit).toBeCloseTo(380, 2);
  });
});

describe("California, 2026 (FTB Tax News, October 2026)", () => {
  const ca = (income: Parameters<typeof calculateTax>[0], filing = "single") =>
    tax(income, { state: "CA", filing });
  test("single, $180,000", () => {
    // 180,000 - 5,900 = 174,100. Tax is 3,310.88 + 9.3% of the amount over 75,197, less the $158 credit.
    expect(ca({ wages: 180000 }).state).toBeCloseTo(3310.88 + 0.093 * 98903 - 158, 1);
  });
  test("married filing jointly, $300,000", () => {
    // 300,000 - 11,800 = 288,200. Tax is 6,621.76 + 9.3% of the amount over 150,394, less $316.
    const t = ca({ wages: 300000 }, "married");
    expect(t.state).toBeCloseTo(6621.76 + 0.093 * 137806 - 316, 1);
  });
  test("credit shrinks by $6 a person for each $2,500 of higher income", () => {
    // 270,000 is 9,222 past 260,778: four steps, so the credit is 158 - 24.
    expect(ca({ wages: 270000 }).state).toBeCloseTo(3310.88 + 0.093 * 188903 - 134, 1);
    // 560,000 is 38,439 past 521,561: sixteen steps for two people, so 2 x (158 - 96).
    const joint = ca({ wages: 560000 }, "married");
    expect(joint.state).toBeCloseTo(6621.76 + 0.093 * 397806 - 124, 1);
  });
  test("extra 1% on income past $1 million", () => {
    // 1,194,100 taxable: 74,675.27 + 12.3% of the amount over 768,213, plus 1% of 194,100.
    const t = ca({ wages: 1200000 });
    expect(t.state).toBeCloseTo(74675.27 + 0.123 * 425887 + 1941, 1);
  });
  test("HSA money, yours or your employer's, is still taxed", () => {
    const base = ca({ wages: 100000 });
    expect(ca({ wages: 100000, hsa: 4000, hsaPayroll: 4000 }).state).toBeCloseTo(base.state, 2);
    const employer = ca({ wages: 100000, employerHsa: 1000 });
    expect(employer.state - base.state).toBeCloseTo(93, 2);
    expect(employer.sdi - base.sdi).toBeCloseTo(13, 2);
  });
  test("disability insurance is 1.3% of all wages, with no limit (EDD, 2026)", () => {
    expect(ca({ wages: 180000 }).sdi).toBeCloseTo(2340, 2);
    expect(ca({ wages: 1000000 }).sdi).toBeCloseTo(13000, 2);
  });
});

test("no state means no state tax, and a typed rate applies to all state income", () => {
  expect(tax({ wages: 180000 })).toMatchObject({ state: 0, sdi: 0 });
  const typed = tax({ wages: 180000 }, { state: "custom", customStateRate: 0.05 });
  expect(typed.state).toBeCloseTo(9000, 2);
});

test("yearly limits, 2026 (Notice 2025-67, Rev. Procs. 2025-19 and 2025-32, SSA)", () => {
  expect(limits(2026)).toMatchObject({
    deferral: 24500,
    total401k: 72000,
    compensation: 360000,
    catchup: 8000,
    superCatchup: 11250,
    rothCatchupThreshold: 150000,
    ira: 7500,
    iraCatchup: 1100,
    hsaSingle: 4400,
    hsaFamily: 8750,
    hsaCatchup: 1000,
    ssBase: 184500,
    healthFsa: 3400,
    dependentCare: 7500,
    commuterMonthly: 340,
    espp: 25000,
  });
});

test("later years are estimates that round down like the real limits", () => {
  const l = limits(2030);
  expect(l.projected).toBe(true);
  expect(l.deferral % 500).toBe(0);
  expect(l.deferral).toBeGreaterThan(24500);
  // Set by law without yearly increases.
  expect(l.espp).toBe(25000);
  expect(l.additionalMedicare.single).toBe(200000);
});

describe("paycheck withholding, 2026 (Publication 15-T)", () => {
  test("matches yearly tax when there's one job", () => {
    expect(federalWithholding(180000, 2026)).toBeCloseTo(31934, 2);
  });
  test("the two-jobs box halves the brackets and the deduction", () => {
    // Half of the tax on 2 x 180,000 - 16,100 = 343,900.
    const full = 58448 + 0.35 * (343900 - 256225);
    expect(federalWithholding(180000, 2026, { w4MultipleJobs: true })).toBeCloseTo(full / 2, 2);
  });
});
