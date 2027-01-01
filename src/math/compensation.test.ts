import { describe, expect, test } from "vitest";
import { calculatePay, cashFlow, payDefaults } from "./compensation";
import { sellLot } from "./espp";
import { attributeTaxes } from "./taxSources";
import type { Grant, PayInput } from "./types";
import { type DeepPartial, merge } from "./util";

// Made-up pay. Expected numbers are worked out by hand.
const pay = (changes: DeepPartial<PayInput> = {}, year = 2026) =>
  calculatePay(merge(merge(payDefaults(), { salary: 180000 }), changes), year);
const grant = (changes: Partial<Grant> = {}): Grant => ({
  value: 200000,
  start: "2025-12-31",
  months: 48,
  interval: 3,
  cliff: 12,
  grantPrice: 50,
  ...changes,
});
const total = <K extends string>(rows: Record<K, number>[], key: K) =>
  rows.reduce((n, r) => n + r[key], 0);

describe("401(k), 2026 (Notice 2025-67)", () => {
  test("traditional and Roth share $24,500", () => {
    const { traditional, roth } = pay({
      retirement: { traditional: 20000, roth: 9000 },
    }).contributions;
    expect(traditional + roth).toBeCloseTo(24500, 2);
  });
  test("catch-up is $8,000 from age 50 and $11,250 from 60 to 63", () => {
    const most = (age: number) =>
      pay({ age, retirement: { traditional: 50000 } }).contributions.traditional;
    expect([49, 50, 60, 63, 64].map(most)).toEqual([24500, 32500, 35750, 35750, 32500]);
  });
  test("catch-up must be Roth after earning more than $150,000 the year before", () => {
    const c = pay({ age: 55, retirement: { traditional: 32500, priorYearWages: 160000 } });
    expect(c.contributions.traditional).toBeCloseTo(24500, 2);
    expect(c.contributions.roth).toBeCloseTo(8000, 2);
  });
  test("employer match stops at its limit, and counts pay up to $360,000", () => {
    // Half of what's put in, up to 6% of 180,000.
    const half = pay({ retirement: { traditional: 18000, matchRate: 0.5, matchPercent: 0.06 } });
    expect(half.contributions.employer).toBeCloseTo(5400, 2);
    const high = pay({
      salary: 500000,
      retirement: { traditional: 24500, matchRate: 1, matchPercent: 0.06 },
    });
    expect(high.contributions.employer).toBeCloseTo(21600, 2);
  });
  test("after-tax money fills what's left of $72,000", () => {
    const c = pay({
      retirement: { traditional: 24500, employerAnnual: 10000, megaEnabled: true, mega: 60000 },
    });
    expect(c.contributions.mega).toBeCloseTo(37500, 2);
    expect(c.warnings).toContain("After-tax 401(k) capped at 37,500.");
  });
});

test("employer HSA money uses up the limit without costing the person (Rev. Proc. 2025-19)", () => {
  const c = pay({ hsa: { coverage: "family", employee: 9000, employer: 1500 } }).contributions;
  expect(c.hsa).toBeCloseTo(7250, 2);
  expect(c.hsaEmployer).toBeCloseTo(1500, 2);
});

describe("IRAs, 2026 (Notice 2025-67, Publication 590-A)", () => {
  const roth = (salary: number) =>
    pay({ salary, retirement: { ira: 7500, iraMode: "roth" } }).contributions.ira;
  test("Roth contributions phase out from $153,000 to $168,000, with a $200 minimum", () => {
    expect(roth(150000)).toBeCloseTo(7500, 2);
    expect(roth(160500)).toBeCloseTo(3750, 2);
    expect(roth(167900)).toBeCloseTo(200, 2);
    expect(roth(168000)).toBe(0);
  });
  test("a conversion is taxed in proportion to untaxed IRA money (Form 8606)", () => {
    const c = pay({ retirement: { ira: 7500, iraMode: "backdoor", iraPretaxBalance: 22500 } });
    // 22,500 of the 30,000 is untaxed, so three quarters of the conversion is income.
    expect(c.contributions.iraTaxableConversion).toBeCloseTo(5625, 2);
    expect(pay({ retirement: { ira: 7500, iraMode: "backdoor" } }).income.ordinary).toBe(0);
  });
});

describe("savings limits, 2027 (Notice 2026-66, Rev. Proc. 2026-24)", () => {
  const next = (changes: DeepPartial<PayInput>) => pay({ taxYear: 2027, ...changes }, 2027);
  test("401(k) limit is $25,500, with $8,500 more from age 50 and $11,750 from 60 to 63", () => {
    const most = (age: number) =>
      next({ age, retirement: { traditional: 50000 } }).contributions.traditional;
    expect([49, 50, 60, 64].map(most)).toEqual([25500, 34000, 37250, 34000]);
  });
  test("after-tax money fills what's left of $75,000", () => {
    const c = next({
      retirement: { traditional: 25500, employerAnnual: 10000, megaEnabled: true, mega: 60000 },
    });
    expect(c.contributions.mega).toBeCloseTo(39500, 2);
  });
  test("employer match stops at its limit, counts pay up to $375,000 and is never paid out", () => {
    const match = { matchRate: 0.5, matchPercent: 0.06 };
    const matched = (salary: number, traditional: number) =>
      next({ salary, retirement: { traditional, ...match } });
    // Half of the 9,000 that 6% of 150,000 allows, whether they put in 15,000 or 9,000. Half of 3,000 below that.
    expect(matched(150000, 15000).contributions.employer).toBeCloseTo(4500, 2);
    expect(matched(150000, 9000).contributions.employer).toBeCloseTo(4500, 2);
    expect(matched(150000, 3000).contributions.employer).toBeCloseTo(1500, 2);
    expect(matched(150000, 0).contributions.employer).toBe(0);
    // Half of 6% of 375,000, not of 500,000.
    expect(matched(500000, 25500).contributions.employer).toBeCloseTo(11250, 2);
    // Not income, and not in the bank (26 USC 402(a), 3121(a)(5)).
    const without = next({ salary: 150000, retirement: { traditional: 15000 } });
    const withMatch = matched(150000, 15000);
    expect(withMatch.taxes.total).toBeCloseTo(without.taxes.total, 2);
    expect(withMatch.afterTaxCash).toBeCloseTo(without.afterTaxCash, 2);
  });
  test("a match can't take the plan past $75,000", () => {
    const c = next({
      salary: 375000,
      retirement: { traditional: 25500, matchRate: 5, matchPercent: 0.06 },
    });
    // 5 times 22,500 is 112,500. 75,000 less their own 25,500 leaves 49,500.
    expect(c.contributions.employer).toBeCloseTo(49500, 2);
    expect(c.warnings).toContain("Employer contribution capped at 49,500.");
  });
  test("employer HSA money uses up the $9,000 family limit", () => {
    const c = next({ hsa: { coverage: "family", employee: 9500, employer: 1500 } });
    expect(c.contributions.hsa).toBeCloseTo(7500, 2);
  });
  test("Roth IRA phases out from $158,000 to $173,000, or $250,000 to $260,000 joint", () => {
    const roth = (salary: number, filing: "single" | "married") =>
      next({ salary, tax: { filing }, retirement: { ira: 7500 } }).contributions.ira;
    expect(roth(158000, "single")).toBeCloseTo(7500, 2);
    expect(roth(165500, "single")).toBeCloseTo(3750, 2);
    expect(roth(173000, "single")).toBe(0);
    expect(roth(255000, "married")).toBeCloseTo(3750, 2);
  });
  test("California disability insurance withheld is 1.4%, on stock too", () => {
    const c = next({ grants: [grant({ start: "2026-12-31" })], tax: { state: "CA" } });
    // 180,000 of salary and 50,000 of stock.
    expect(c.taxes.sdi).toBeCloseTo(3220, 2);
    // Each of the 26 paychecks rounds to the cent, so the total can be up to 13 cents off.
    expect(Math.abs(total(c.months, "sdi") - 3220)).toBeLessThanOrEqual(0.13);
  });
});

describe("stock grants", () => {
  test("a one-year wait pays a quarter of a four-year grant at once", () => {
    const c = pay({ grants: [grant()] });
    expect(c.rsuVests).toHaveLength(1);
    expect(c.rsuVests[0]).toMatchObject({ date: "2026-12-31", shares: 1000, value: 50000 });
  });
  test("the price at vesting sets the value, not the price at the grant", () => {
    expect(pay({ grants: [grant()], sharePrice: 60 }).rsuGross).toBeCloseTo(60000, 2);
    expect(pay({ grants: [grant({ vestPrice: 40 })] }).rsuGross).toBeCloseTo(40000, 2);
  });
  test("stock taxes are withheld at 22%, plus 10.23% in California", () => {
    // Pub. 15 and DE 44, 2026. Wages before the vest are past the Social Security limit.
    const c = pay({ salary: 250000, grants: [grant()], tax: { state: "CA" } });
    const medicare = 50000 * (0.0145 + 0.009);
    expect(c.rsuSellToCover).toBeCloseTo(50000 * (0.22 + 0.1023 + 0.013) + medicare, 2);
    expect(c.stockAssets).toBeCloseTo(50000 - c.rsuSellToCover, 2);
  });
  test("withholding on stock and bonuses rises to 37% past $1 million", () => {
    const c = pay({ grants: [grant({ value: 4800000 })] });
    const december = c.months[11];
    const payroll = december?.rsuPayrollTax ?? 0;
    expect((december?.rsuWithholding ?? 0) - payroll).toBeCloseTo(220000 + 74000, 2);
  });
  test("selling everything becomes cash, and keeping everything doesn't", () => {
    expect(pay({ grants: [grant({ saleMode: "sell" })] })).toMatchObject({
      rsuCash: 50000,
      stockAssets: 0,
    });
    expect(pay({ grants: [grant({ saleMode: "hold" })] })).toMatchObject({
      rsuCash: 0,
      stockAssets: 50000,
    });
  });
  test("uneven years and exact steps", () => {
    const uneven = grant({ annualAllocations: [40, 30, 20, 10], cliff: 0 });
    expect(pay({ grants: [uneven] }).rsuGross).toBeCloseTo(80000, 2);
    expect(pay({ grants: [uneven] }, 2029).rsuGross).toBeCloseTo(20000, 2);
    const steps = grant({ steps: [{ elapsed: 6, fraction: 0.05 }] });
    expect(pay({ grants: [steps] }).rsuGross).toBeCloseTo(10000, 2);
  });
});

describe("stock purchase plan (Section 423, Publication 525)", () => {
  const plan = { enabled: true, rate: 0.1, fractional: true };
  test("selling right away is taxed on the discount only, with no payroll tax", () => {
    const c = pay({ salary: 100000, espp: plan });
    // 10,000 buys shares worth 10,000 / 0.85.
    expect(c.espp.ordinary).toBeCloseTo(10000 / 0.85 - 10000, 1);
    expect(c.taxes.fica).toBeCloseTo(7650, 2);
  });
  test("buys at most $25,000 of stock a year, at the offering price", () => {
    const c = pay({ salary: 400000, espp: { ...plan, rate: 0.15 } });
    // 250 shares at 85 cost 21,250. The rest of the 60,000 comes back.
    expect(c.espp.proceeds).toBeCloseTo(25000, 2);
    // Each of the 26 deductions rounds to the cent, so totals can be a few cents off.
    expect(c.espp.refunds).toBeCloseTo(38750, 0);
  });
  test("looking back uses the lower price", () => {
    const c = pay({
      salary: 100000,
      espp: { ...plan, periodMonths: 12, offerPrice: 80, purchasePrice: 100, salePrice: 100 },
    });
    expect(c.espp.lots[0]?.cost).toBeCloseTo(10000, 0);
    expect(c.espp.lots[0]?.shares).toBeCloseTo(10000 / 68, 1);
  });
  test("in 2027, when the price falls before the purchase: a lower price, and the same $25,000 limit", () => {
    const fell = (salary: number) =>
      pay(
        {
          taxYear: 2027,
          salary,
          espp: {
            ...plan,
            start: "2027-01-01",
            periodMonths: 12,
            offerPrice: 100,
            purchasePrice: 60,
            salePrice: 60,
          },
        },
        2027,
      );
    // 10,000 buys at 85% of 60, which is 51 a share. The discount is 9 a share, and that's what is taxed.
    const small = fell(100000);
    expect(small.espp.lots[0]?.shares).toBeCloseTo(10000 / 51, 1);
    expect(small.espp.ordinary).toBeCloseTo((10000 / 51) * 9, 0);
    expect(small.espp.refunds).toBeCloseTo(0, 2);
    // The limit counts shares at the 100 they started at: 250 shares cost 12,750, and the rest of 40,000 comes back.
    const large = fell(400000);
    expect(large.espp.lots[0]?.shares).toBeCloseTo(250, 6);
    expect(large.espp.proceeds).toBeCloseTo(15000, 2);
    expect(large.espp.refunds).toBeCloseTo(27250, 0);
  });
  test("a sale qualifies after 2 years from the offering and 1 from the purchase", () => {
    const lot = {
      grantDate: "2026-01-01",
      purchaseDate: "2026-06-30",
      shares: 10,
      cost: 680,
      grantPrice: 80,
      purchasePrice: 100,
      discount: 0.15,
    };
    // Too early: the full 32 a share discount is income, and the 10 a share since is a long-term gain.
    expect(sellLot(lot, "2028-01-01", 110)).toMatchObject({ ordinary: 320, longGain: 100 });
    // Qualifying: only 15% of the 80 starting price is income.
    expect(sellLot(lot, "2028-01-02", 110)).toMatchObject({ ordinary: 120, longGain: 300 });
    // Qualifying at a small gain: income is no more than the gain.
    expect(sellLot(lot, "2028-01-02", 70)).toMatchObject({ ordinary: 20, longGain: 0 });
  });
});

describe("everything adds up", () => {
  const full = pay({
    bonusPercent: 0.1,
    tax: { state: "CA", filing: "married", spouseIncome: 90000 },
    retirement: { traditional: 18000, matchRate: 0.5, matchPercent: 0.06 },
    hsa: { coverage: "family", employee: 3000, employer: 1000 },
    benefits: { health: 200, otherPosttax: 25 },
    espp: { enabled: true, rate: 0.1, fractional: true },
    grants: [grant(), grant({ start: "2025-06-15", interval: 1, cliff: 0, saleMode: "sell" })],
  });
  const flow = cashFlow(full, { expenses: 48000 });

  test("paychecks add up to the year, to the cent", () => {
    expect(full.paychecks).toHaveLength(26);
    expect(total(full.paychecks, "salary")).toBeCloseTo(180000, 2);
    expect(total(full.paychecks, "bonus")).toBeCloseTo(18000, 2);
    expect(total(full.paychecks, "traditional")).toBeCloseTo(18000, 2);
  });
  test("cash in, less cash out, is what the months end with", () => {
    expect(total(flow.months, "netCashFlow")).toBeCloseTo(flow.netCashFlow, 2);
    expect(flow.afterTaxCash).toBeCloseTo(full.afterTaxCash, 2);
    expect(flow.netCashFlow).toBeCloseTo(flow.afterTaxCash - 48000, 2);
  });
  test("tax split by kind of pay adds back up to the bill", () => {
    const { sources, groups } = attributeTaxes(full);
    for (const parts of [sources, groups]) {
      expect(total(parts, "total")).toBeCloseTo(full.taxes.total, 2);
      expect(total(parts, "federal")).toBeCloseTo(full.taxes.federal, 2);
      expect(total(parts, "state")).toBeCloseTo(full.taxes.state, 2);
    }
    expect(total(groups, "balance")).toBeCloseTo(full.taxBalance, 2);
  });
  test("California disability insurance withheld matches the year's bill", () => {
    expect(total(full.months, "sdi")).toBeCloseTo(full.taxes.sdi, 1);
  });
  test("no pay means no contributions", () => {
    const none = pay({ salary: 0, retirement: { traditional: 20000 }, hsa: { employee: 4000 } });
    expect(none.contributions.totalEmployee).toBe(0);
    expect(none.taxes.total).toBe(0);
  });
});
