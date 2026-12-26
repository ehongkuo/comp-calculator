import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { type Bill, totalOf } from "./bill";
import { ALL_SOURCES, sourcesFor } from "./officialSources";
import { calculateTax, type Income, type TaxSettings } from "./taxEngine";

// Every number here is made up.
const billsFor = (income: Partial<Income>, year: number, settings: Partial<TaxSettings>) => {
  const taxes = calculateTax(income, year, settings);
  const of = (id: Bill["id"]) => taxes.audit.bills.filter((b) => b.id === id);
  return { taxes, of };
};

describe("the lines of each bill add up to its tax", () => {
  const incomes = [0, 9000, 40000, 90000, 150000, 230000, 420000, 1300000, 6000000, 30000000];
  for (const state of ["CA", "NY", "MA", "none", "custom"] as const)
    test.each(["single", "married"] as const)(`${state}, %s`, (filing) => {
      for (const wages of incomes)
        for (const year of [2026, 2027, 2028])
          for (const extra of [
            {},
            { pretax: wages * 0.1, hsa: 2000, hsaPayroll: 2000, spouse: 60000 },
            { shortGain: 20000, longGain: 90000 },
          ]) {
            const settings = { state, filing, customStateRate: 0.05, newYorkCity: true };
            const { taxes, of } = billsFor({ wages, ...extra }, year, settings);
            const total = (id: Bill["id"]) => of(id).reduce((n, b) => n + totalOf(b.lines), 0);
            const where = `${wages} ${year} ${JSON.stringify(extra)}`;
            // Lines under 50 cents are left out.
            const near = (a: number, b: number) => expect(Math.abs(a - b), where).toBeLessThan(2);
            near(total("federal"), taxes.federal);
            near(total("state"), taxes.state - taxes.city);
            near(total("city"), taxes.city);
            near(total("payroll"), taxes.fica + taxes.sdi);
          }
    });
});

test("shows the rates a person could check by hand", () => {
  // Single in California in 2026, $150,000. Federal: less $16,100 leaves $133,900.
  const { of } = billsFor({ wages: 150000 }, 2026, { state: "CA" });
  const rows = (id: Bill["id"]) =>
    of(id)[0]?.lines.map((l) => [l.kind, l.rate, l.on, Math.round(l.tax)]);
  expect(of("federal")[0]).toMatchObject({ taxable: 133900, deduction: 16100, isItemized: false });
  expect(rows("federal")).toEqual([
    ["bracket", 0.1, 12400, 1240],
    ["bracket", 0.12, 38000, 4560],
    ["bracket", 0.22, 55300, 12166],
    ["bracket", 0.24, 28200, 6768],
  ]);
  expect(rows("payroll")).toEqual([
    ["socialSecurity", 0.062, 150000, 9300],
    ["medicare", 0.0145, 150000, 2175],
    ["californiaDisability", 0.013, 150000, 1950],
  ]);
  // Less $5,900 leaves $144,100. The last bracket holds 144,100 - 75,197.
  expect(rows("state")?.slice(-2)).toEqual([
    ["bracket", 0.093, 68903, 6408],
    ["personalCredit", null, null, -158],
  ]);
});

test("every official address is one the README gives as a source", () => {
  const readme = readFileSync(new URL("./README.md", import.meta.url), "utf8");
  for (const { url } of ALL_SOURCES) expect(readme).toContain(`(${url})`);
});

test("every tax but a typed rate has an official source, and none is listed twice", () => {
  for (const state of ["CA", "NY", "MA", "custom"] as const)
    for (const year of [2026, 2027]) {
      const income = { wages: 2000000, longGain: 50000 };
      const { taxes } = billsFor(income, year, { state, customStateRate: 0.05, newYorkCity: true });
      for (const bill of taxes.audit.bills) {
        const urls = sourcesFor(bill, year).map((s) => s.url);
        expect(new Set(urls).size, `${state} ${bill.id}`).toBe(urls.length);
        if (bill.state === "custom") expect(urls).toEqual([]);
        else expect(urls.length, `${state} ${bill.id}`).toBeGreaterThan(0);
      }
    }
});

test("official sources are on government sites", () => {
  for (const { url } of ALL_SOURCES) expect(new URL(url).hostname).toMatch(/\.gov$/);
});
