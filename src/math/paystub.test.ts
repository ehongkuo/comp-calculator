import { expect, test } from "vitest";
import { calculatePay } from "./compensation";
import type { Benefit, Paystub } from "./types";

// Made-up paystubs for someone paid $5,000 every two weeks.
const benefit = (id: Benefit["category"], current: number, checks: number): Benefit => ({
  id,
  label: id,
  category: id,
  current,
  ytd: current * checks,
  schedule: "paycheck",
});
const stub = (date: string, checks: number, benefits: Benefit[] = []): Paystub => {
  const health = benefits.reduce((n, b) => n + (b.current ?? 0), 0);
  const current = {
    salary: 5000,
    traditional: 500,
    federal: 700,
    ss: 300,
    medicare: 70,
    health,
    taxablePayroll: 5000 - health,
    taxableFederal: 4500 - health,
  };
  const ytd = Object.fromEntries(Object.entries(current).map(([k, v]) => [k, v * checks]));
  return { date, kind: "regular", current, ytd, netPay: 0, benefits };
};
const withStubs = (records: Paystub[], state: "CA" | "none" = "none") =>
  calculatePay({ salary: 130000, tax: { state }, payroll: { records } });

test("paystubs replace the forecast, and later checks follow the latest one", () => {
  const c = withStubs([stub("2026-02-13", 4), stub("2026-02-27", 5)]);
  expect(c.salary).toBeCloseTo(130000, 2);
  expect(c.contributions.traditional).toBeCloseTo(13000, 2);
  expect(c.paychecks.map((p) => p.source).slice(0, 6)).toEqual([
    "history-estimate",
    "history-estimate",
    "history-estimate",
    "uploaded",
    "uploaded",
    "forecast",
  ]);
  // Later checks withhold at the rate the paystub shows: 700 of 4,500.
  expect(c.paychecks[6]?.federal).toBeCloseTo(700, 2);
});

test("year-to-date totals show when a job started", () => {
  // Three checks so far by the fifth payday means the first two weren't paid.
  const c = withStubs([stub("2026-02-13", 2), stub("2026-02-27", 3)]);
  expect(c.paychecks.slice(0, 3).map((p) => p.salary)).toEqual([0, 0, 5000]);
  expect(c.salary).toBeCloseTo(120000, 2);
});

test("benefit limits, 2026 (Rev. Proc. 2025-32, 26 USC 129)", () => {
  const paid = (category: Benefit["category"], each: number, state: "CA" | "none" = "none") => {
    const c = withStubs(
      [
        stub("2026-01-02", 1, [benefit(category, each, 1)]),
        stub("2026-01-16", 2, [benefit(category, each, 2)]),
      ],
      state,
    );
    return { c, total: c.benefitDetails.reduce((n, b) => n + b.value, 0) };
  };
  expect(paid("fsa", 200).total).toBeCloseTo(3400, 2);
  expect(paid("dependentCare", 400).total).toBeCloseTo(7500, 2);
  // California still excludes only $5,000 of dependent care, so $2,500 is taxed again there.
  expect(paid("dependentCare", 400, "CA").c.income.stateBenefitAddback).toBeCloseTo(2500, 2);
  // Transit: $340 a month. January's two real paystubs are left at 400.
  expect(paid("commuter", 200).total).toBeCloseTo(400 + 340 * 11, 2);
});
