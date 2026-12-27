import { describe, expect, test } from "vitest";
import { calculatePay } from "./compensation";
import { newYorkCityTax, newYorkCityWithholding, newYorkTax, newYorkWithholding } from "./newYork";
import { calculateTax } from "./taxEngine";

// Worked out by hand from the published tables, not copied from the code. Sources are in README.md. All amounts are
// made up.

const near = (value: number, hand: number) => expect(value).toBeCloseTo(hand, 1);
const tax = (wages: number, filing: "single" | "married", newYorkCity = false, year = 2027) =>
  calculateTax({ wages }, year, { state: "NY", filing, newYorkCity });

describe("New York State, 2027 (Tax Law 601)", () => {
  test("single, $150,000: the lower brackets are 84.7% taken back", () => {
    // 142,000 after the deduction: 4,110 + 5.8% of 61,350 = 7,668.30. All of it at 5.8% is 8,236.
    // The $567.70 between them times 42,350 / 50,000 is 480.84.
    near(tax(150000, "single").state, 7668.3 + 480.84);
  });
  test("single, $400,000: all taken back, so it's 6.85% of everything", () => {
    // 392,000: 11,926 + 6.85% of 176,600, then 568 + 2,261.
    near(tax(400000, "single").state, 11926 + 12097.1 + 2829);
    expect(Math.abs(tax(400000, "single").state - 0.0685 * 392000)).toBeLessThan(1);
  });
  test("married, $250,000", () => {
    // 233,950: 8,229 + 5.8% of 72,400, then 333 + 808.
    near(tax(250000, "married").state, 8229 + 4199.2 + 1141);
  });
  test("married, $180,000: partway through the second step", () => {
    // 163,950: 8,229 + 5.8% of 2,400, then 333 + 808 x 18,450 / 50,000.
    near(tax(180000, "married").state, 8229 + 139.2 + 333 + 298.15);
  });
  test("over $1 million", () => {
    // 1,492,000: 70,983 + 9.65% of 414,450, then 2,829 + 30,172.
    near(tax(1500000, "single").state, 70983 + 39994.43 + 33001);
    // 2,983,950: 143,107 + 9.65% of 828,600, then 4,534 + 60,350.
    near(tax(3000000, "married").state, 143107 + 79959.9 + 64884);
    // Past 25 million, the top rate applies to all of it.
    near(tax(30000000, "single").state, 0.109 * (30000000 - 8000));
  });
  test("nothing is taken back up to $107,650", () => {
    // 82,000: 4,110 + 5.8% of 1,350.
    near(tax(90000, "single").state, 4110 + 78.3);
  });
  test("401(k) and HSA money isn't taxed, and long-term gains are taxed like pay", () => {
    const base = { wages: 90000 };
    const of = (income: object) =>
      calculateTax({ ...base, ...income }, 2027, { state: "NY" }).stateTaxable;
    expect(of({ pretax: 10000, hsa: 3000 })).toBe(69000);
    expect(of({ longGain: 5000 })).toBe(87000);
    expect(of({ longGain: -5000 })).toBe(79000);
  });
  test("2026 has slightly higher rates", () => {
    // 142,000: 4,191 + 5.9% of 61,350 = 7,810.65. All at 5.9% is 8,378, and 84.7% of the difference is 480.54.
    near(tax(150000, "single", false, 2026).state, 7810.65 + 480.54);
    // 233,950: 8,391 + 5.9% of 72,400, then 1,140.
    near(tax(250000, "married", false, 2026).state, 8391 + 4271.6 + 1140);
  });
  test("the tax never drops as income rises", () => {
    for (const filing of ["single", "married"] as const)
      for (let before = 0, wages = 0; wages < 6000000; wages += 997) {
        const { state } = tax(wages, filing, true);
        // The law rounds each bracket's starting amount to a dollar.
        expect(state).toBeGreaterThan(before - 1);
        before = state;
      }
  });
});

describe("New York City, 2027 (Tax Law 1304, 1304-B and 606(ggg))", () => {
  test("single, $150,000", () => {
    // 142,000: 1,813.17 up to 50,000, then 3.876% of 92,000. The credit is 63 + 20.52 + 0.228% of 130,000.
    const { state, city } = tax(150000, "single", true);
    expect(city).toBeCloseTo(1813.17 + 3565.92 - 63 - 20.52 - 296.4, 2);
    expect(state - city).toBeCloseTo(tax(150000, "single").state, 6);
  });
  test("single, $1,500,000: no credit", () => {
    expect(tax(1500000, "single", true).city).toBeCloseTo(1813.17 + 0.03876 * 1442000, 2);
  });
  test("married, $250,000", () => {
    // 233,950: 664.85 + 880.31 + 1,718.55, then 3.876% of 143,950. The credit is 125 + 36.94 + 0.228% of 212,350.
    expect(tax(250000, "married", true).city).toBeCloseTo(3263.71 + 5579.5 - 646.09, 1);
  });
  test("married, $600,000: too much for either credit", () => {
    // 583,950: 3,263.71 + 3.876% of 493,950.
    expect(tax(600000, "married", true).city).toBeCloseTo(3263.71 + 19145.5, 1);
  });
  test("part of a year gets part of the deduction and the fixed credit, but the full brackets", () => {
    // 140,000 - 4,000 = 136,000: 1,813.17 + 3.876% of 86,000. The credit is 31.50 + 20.52 + 0.228% of 124,000.
    expect(newYorkCityTax(140000, 6, 230000, "single").tax).toBeCloseTo(5146.53 - 334.74, 2);
  });
  test("only people who live there owe it", () => {
    expect(tax(150000, "single").city).toBe(0);
    expect(calculateTax({ wages: 150000 }, 2027, { state: "MA", newYorkCity: true }).city).toBe(0);
  });
});

describe("New York withholding, 2027 (NYS-50-T-NYS and NYS-50-T-NYC)", () => {
  test("the guide's own examples", () => {
    expect(newYorkWithholding(600000, "single", 3) / 12).toBeCloseTo(3576.63, 1);
    expect(newYorkWithholding(120000, "single", 1) / 24).toBeCloseTo(253.91, 1);
    expect(newYorkWithholding(600000, "married", 3) / 12).toBeCloseTo(3622.01, 1);
    expect(newYorkCityWithholding(600000, "single", 3) / 12).toBeCloseTo(2070.5, 1);
    expect(newYorkCityWithholding(600000, "married", 3) / 12).toBeCloseTo(2068.73, 1);
  });
  test("past $1,077,550, one rate applies to all of it", () => {
    expect(newYorkWithholding(1207400, "single")).toBeCloseTo(0.1045 * 1200000, 2);
    // A little below it: 19,091 + 7.35% of the amount over 265,400.
    expect(newYorkWithholding(1007400, "single")).toBeCloseTo(19091 + 0.0735 * 734600, 2);
  });
  test("paychecks, a bonus and stock", () => {
    const pay = calculatePay({
      taxYear: 2027,
      salary: 120000,
      frequency: "monthly",
      cashPayments: [{ date: "2027-03-01", amount: 10000 }],
      grants: [
        {
          value: 40000,
          start: "2026-06-15",
          months: 12,
          interval: 12,
          grantPrice: 50,
          vestPrice: 50,
        },
      ],
      tax: { state: "NY", newYorkCity: true },
    });
    // 112,600 a year after the deduction: 5,799 + 7.44% of 4,950. The city: 115,000, so 2,236 + 4.25% of 55,000.
    const state = (5799 + 368.28) / 12;
    const city = (2236 + 2337.5) / 12;
    expect(pay.paychecks[0]?.state).toBeCloseTo(state, 2);
    expect(pay.paychecks[0]?.local).toBeCloseTo(city, 2);
    // 11.70% and 4.25% of everything else.
    expect(pay.months[2]?.state).toBeCloseTo(state + city + 0.1595 * 10000, 1);
    expect(pay.months[5]?.state).toBeCloseTo(state + city + 0.1595 * 40000, 1);
  });
});

describe("New York Paid Family Leave and disability insurance", () => {
  test("each stops at its yearly limit", () => {
    // 0.452% of 50,000 is 226. Disability is 60 cents a week.
    expect(tax(50000, "single").sdi).toBeCloseTo(226 + 31.2, 2);
    expect(tax(150000, "single").sdi).toBeCloseTo(451.81 + 31.2, 2);
    // 2026: 0.432%, up to 411.91.
    expect(tax(50000, "single", false, 2026).sdi).toBeCloseTo(216 + 31.2, 2);
    expect(tax(150000, "single", false, 2026).sdi).toBeCloseTo(411.91 + 31.2, 2);
  });
  test("each person and each employer has its own limit", () => {
    const { sdi } = calculateTax({ wages: 300000, earnedElsewhere: 150000, spouse: 50000 }, 2027, {
      state: "NY",
      filing: "married",
    });
    expect(sdi).toBeCloseTo(2 * 451.81 + 226 + 3 * 31.2, 2);
  });
  test("paychecks take exactly what's owed", () => {
    const pay = calculatePay({
      taxYear: 2027,
      salary: 180000,
      firstPayday: "2027-01-08",
      tax: { state: "NY", filing: "married", spouseIncome: 60000 },
    });
    expect(pay.taxes.sdi).toBeCloseTo(451.81 + 271.2 + 62.4, 2);
    expect(pay.months.reduce((n, m) => n + m.sdi, 0)).toBeCloseTo(pay.taxes.sdi, 1);
  });
});

test("later years keep the last brackets the law has", () => {
  expect(newYorkTax(142000, 150000, "single", 2031)).toBe(
    newYorkTax(142000, 150000, "single", 2027),
  );
});
