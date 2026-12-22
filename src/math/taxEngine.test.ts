import { describe, expect, test } from "vitest";
import { calculateTax, californiaWithholding, federalWithholding, limits } from "./taxEngine";

// Every expected number is worked out by hand from the published tables, not copied from the code.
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

describe("2027 (Rev. Proc. 2026-35, SSA, EDD)", () => {
  const next = (income: Parameters<typeof calculateTax>[0], settings = {}) =>
    calculateTax(income, 2027, settings);

  test("federal tax, single, $180,000", () => {
    // 180,000 - 16,600 = 163,400. Tax is 18,549 + 24% of the amount over 109,125.
    expect(next({ wages: 180000 }).federal).toBeCloseTo(18549 + 0.24 * 54275, 2);
  });
  test("federal tax, married filing jointly, $300,000", () => {
    // 300,000 - 33,200 = 266,800. Tax is 37,098 + 24% of the amount over 218,250.
    const t = next({ wages: 300000 }, { filing: "married" });
    expect(t.federal).toBeCloseTo(37098 + 0.24 * 48550, 2);
  });
  test("federal tax in the top bracket", () => {
    // 900,000 - 16,600 = 883,400, which is 222,025 past 661,375.
    expect(next({ wages: 900000 }).federal).toBeCloseTo(199237.75 + 0.37 * 222025, 2);
    // 1,000,000 - 33,200 = 966,800, which is 173,150 past 793,650.
    const joint = next({ wages: 1000000 }, { filing: "married" });
    expect(joint.federal).toBeCloseTo(213290.5 + 0.37 * 173150, 2);
  });
  test("long-term gains are taxed at 0% up to $51,050", () => {
    // 50,000 - 16,600 = 33,400, which leaves 17,650 of the gain at 0%.
    const gain = next({ wages: 50000, longGain: 20000 }).federal - next({ wages: 50000 }).federal;
    expect(gain).toBeCloseTo(0.15 * (20000 - 17650), 2);
  });
  test("large long-term gains, single", () => {
    // Other income is 83,400. The gain fills 15% up to 563,200, then 520,200 is taxed at 20%.
    const t = next({ wages: 100000, longGain: 1000000 });
    expect(t.audit.capitalTax).toBeCloseTo(0.15 * 479800 + 0.2 * 520200, 2);
  });
  test("large long-term gains, married filing jointly", () => {
    // Other income is 66,800. The gain is taxed at 0% up to 102,100 and 15% up to 633,600, then 433,200 at 20%.
    const t = next({ wages: 100000, longGain: 1000000 }, { filing: "married" });
    expect(t.audit.capitalTax).toBeCloseTo(0.15 * 531500 + 0.2 * 433200, 2);
  });
  test("state and local tax deduction grows 1% (26 USC 164)", () => {
    // 40,400 x 1.01, before any reduction.
    const full = next({ wages: 500000, propertyTaxes: 60000 });
    expect(full.deduction).toBeCloseTo(40804, 2);
    // 505,000 x 1.01 = 510,050. Income is 50,000 past it, so the limit drops by 15,000.
    const less = next({ wages: 560050, propertyTaxes: 60000 });
    expect(less.deduction).toBeCloseTo(25804, 2);
  });
  test("itemized deductions shrink by 2/37 of income past $661,375", () => {
    // 21,000 past the start, less than the 60,000 + 10,000 of deductions.
    const t = next({ wages: 682375, mortgageInterest: 60000, propertyTaxes: 50000 });
    expect(t.deduction).toBeCloseTo(70000 - 42000 / 37, 2);
  });
  test("alternative minimum tax", () => {
    const t = next({ wages: 300000, longGain: 3000000 });
    // Gains are taxed the same both ways, and there's no exemption left.
    // Regular tax on 283,400 is 60,349 + 35% of 18,850. AMT is 26% of 252,500 + 28% of 47,500.
    expect(t.amt).toBeCloseTo(65650 + 13300 - (60349 + 0.35 * 18850), 2);
    // The exemption shrinks by half of the income past 515,950, or 1,031,900 for joint filers.
    expect(next({ wages: 600000 }).audit.amtExemption).toBeCloseTo(93000 - 42025, 2);
    const joint = next({ wages: 1100000 }, { filing: "married" });
    expect(joint.audit.amtExemption).toBeCloseTo(144700 - 34050, 2);
  });
  test("Social Security stops at $192,300 for each person", () => {
    // SSA gives this maximum as $11,922.60.
    expect(next({ wages: 300000 }).ss).toBeCloseTo(11922.6, 2);
  });
  test("California disability insurance is 1.4% of all wages", () => {
    expect(next({ wages: 180000 }, { state: "CA" }).sdi).toBeCloseTo(2520, 2);
    const typed = next({ wages: 180000 }, { state: "CA", caSdi: 0.01 });
    expect(typed.sdi).toBeCloseTo(1800, 2);
  });
  test("paycheck withholding (Publication 15-T)", () => {
    expect(federalWithholding(180000, 2027)).toBeCloseTo(31575, 2);
    // Half of the tax on 2 x 180,000 - 16,600 = 343,400.
    const full = 60349 + 0.35 * (343400 - 264550);
    expect(federalWithholding(180000, 2027, { w4MultipleJobs: true })).toBeCloseTo(full / 2, 2);
  });
  test("federal amounts are official, and California's tables are still an estimate", () => {
    const { audit, state } = next({ wages: 180000 }, { state: "CA" });
    expect(audit).toMatchObject({ projectedFederal: false, projectedState: true });
    // California's 2026 tables raised 2.5%: 180,000 - 6,047.50 = 173,952.50 taxable.
    const estimate = 1.025 * 3310.88 + 0.093 * (173952.5 - 1.025 * 75197) - 1.025 * 158;
    expect(state).toBeCloseTo(estimate, 1);
  });
  test("yearly limits (Notice 2026-66, Rev. Procs. 2026-24 and 2026-35, SSA)", () => {
    expect(limits(2027)).toMatchObject({
      projected: false,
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
      hsaCatchup: 1000,
      ssBase: 192300,
      healthFsa: 3500,
      dependentCare: 7500,
      commuterMonthly: 350,
      espp: 25000,
      federalDeduction: { single: 16600, married: 33200 },
    });
  });
});

describe("California paycheck withholding, 2027 (EDD withholding schedules, Method B)", () => {
  const withheld = (pay: number, filing: "single" | "married" = "single", year = 2027) =>
    californiaWithholding(pay, year, { state: "CA", filing });
  test("single, $180,000", () => {
    // 180,000 - 5,900 = 174,100. Table 5: 3,641.97 + 10.23% of the amount over 75,197, less 173.80.
    expect(withheld(180000)).toBeCloseTo(3641.97 + 0.1023 * 98903 - 173.8, 1);
  });
  test("married, $57,600, from the EDD's example E", () => {
    // Its tax is 755.57 before allowances. The example claims four, and we claim two, worth 347.60.
    expect(withheld(57600, "married")).toBeCloseTo(755.57 - 347.6, 1);
  });
  test("past $1 million", () => {
    // 1,205,900 - 5,900 = 1,200,000. Table 5: 113,503.58 + 14.63% of the amount over 1,000,000.
    expect(withheld(1205900)).toBeCloseTo(113503.58 + 0.1463 * 200000 - 173.8, 1);
    // 1,211,800 - 11,800 = 1,200,000. Table 6: 97,607.83 + 13.53% of the amount over 1,000,000.
    expect(withheld(1211800, "married")).toBeCloseTo(97607.83 + 0.1353 * 200000 - 347.6, 1);
  });
  test("nothing up to the low income limit", () => {
    expect(withheld(19528)).toBe(0);
    expect(withheld(39056, "married")).toBe(0);
    // 25,000 - 5,900 = 19,100. Table 5: 126.02 + 2.2% of the amount over 11,456, less 173.80.
    expect(withheld(25000)).toBeCloseTo(126.02 + 0.022 * 7644 - 173.8, 1);
  });
  test("later years grow from 2027's", () => {
    // Every amount in the schedule is 2.5% higher, so 2.5% more pay has 2.5% more withheld.
    expect(withheld(180000 * 1.025, "single", 2028)).toBeCloseTo(withheld(180000) * 1.025, 2);
  });
});

describe("years after 2027 are estimates", () => {
  test("federal amounts grow from 2027 and round down like the real limits", () => {
    const l = limits(2028);
    expect(l.projected).toBe(true);
    // 25,500 x 1.025 = 26,137.50, down to the nearest 500.
    expect(l.deferral).toBe(26000);
    expect(l.federalDeduction.single).toBeCloseTo(17015, 2);
    // 192,300 x 1.035 = 199,030.50, to the nearest 300.
    expect(l.ssBase).toBe(198900);
    // Set by law without yearly increases.
    expect(l.espp).toBe(25000);
    expect(l.additionalMedicare.single).toBe(200000);
  });
  test("no limit ever falls from one year to the next", () => {
    // Some limits are a single and a married amount, such as the standard deduction.
    const amounts = (year: number) =>
      Object.entries(limits(year)).flatMap(([key, value]) =>
        typeof value === "object"
          ? Object.entries(value).map(([status, v]): [string, number] => [`${key} ${status}`, v])
          : [[key, Number(value)] as [string, number]],
      );
    expect(amounts(2027).map(([key]) => key)).toEqual(
      expect.arrayContaining(["federalDeduction single", "rothIraPhaseoutStart married"]),
    );
    for (let year = 2026; year < 2080; year++) {
      const now = new Map(amounts(year));
      for (const [key, value] of amounts(year + 1).filter(([key]) => key !== "projected"))
        expect(value, `${key}, ${year + 1}`).toBeGreaterThanOrEqual(now.get(key) ?? Infinity);
    }
  });
  test("California disability insurance stays at 1.4%", () => {
    expect(calculateTax({ wages: 100000 }, 2030, { state: "CA" }).sdi).toBeCloseTo(1400, 2);
  });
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
