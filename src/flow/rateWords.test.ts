import { expect, test } from "vitest";
import { type Bill, totalOf } from "../math/bill";
import { sourcesFor } from "../math/officialSources";
import type { Job, Person, Place, Value } from "../model/pay";
import { emptyRecord } from "../model/start";
import { flowYears, type Year } from "./flow";
import { billText, billTitle, lineText } from "./rateWords";
import { sampleJob, samplePerson } from "./sample";

// Every number here is made up.
const typed = <T>(value: T): Value<T> => ({ value, source: "typed" });
const { person } = emptyRecord();
const place = (state: string, start: string | null = null, rate: number | null = null): Place => ({
  state: typed(state),
  taxRatePercent: rate == null ? null : typed(rate),
  livesInNewYorkCity: null,
  start: start ? typed(start) : null,
});
const job = (salary: number, stock: number, ...places: Place[]): Job => ({
  id: "job",
  type: typed("offer"),
  start: typed("2026-09-01"),
  places,
  sharePrice: null,
  pay: [
    { kind: "salary", id: "salary", yearly: typed(salary), start: null },
    {
      kind: "bonus",
      id: "bonus",
      amount: typed({ unit: "percent", amount: 10 }),
      paidInMonth: null,
    },
    {
      kind: "stockGrant",
      id: "stock",
      total: typed({ unit: "dollars", amount: stock }),
      grantPrice: null,
      start: null,
      vesting: typed([12, 24, 36, 48].map((m) => ({ monthsAfterStart: m, percent: 25 }))),
    },
  ],
});
const yearsOf = (who: Person, what: Job): Year[] => {
  const years = flowYears(who, what);
  if (!years.ok) throw new Error(JSON.stringify(years.problems));
  return years.years;
};
const said = (year: Year, id: Bill["id"]) =>
  year.bills
    .filter((b) => b.id === id)
    .map((b) => [billTitle(b, year), billText(b, year), ...b.lines.map(lineText)]);

test("the rates add up to the taxes in the flow, in every year around a move", () => {
  const states = ["CA", "NY", "MA", "TX", "NJ"];
  const rate = (state: string) => (state === "NJ" ? 5 : null);
  const earlier = { ...person, earnedElsewhere: typed({ taxYear: 2026, amount: 90000 }) };
  for (const from of states)
    for (const to of states)
      for (const salary of [60000, 180000, 1400000])
        for (const who of [person, earlier]) {
          if (from === to) continue;
          const what = job(
            salary,
            400000,
            place(from, null, rate(from)),
            place(to, "2027-03-15", rate(to)),
          );
          for (const year of yearsOf(who, what)) {
            const { parts } = year.flow;
            for (const id of ["federal", "state", "city", "payroll"] as const) {
              const total = year.bills
                .filter((b) => b.id === id)
                .reduce((n, b) => n + totalOf(b.lines), 0);
              const where = `${from} to ${to}, ${salary}, ${year.taxYear}, ${id}`;
              expect(Math.abs(total - parts[id]), where).toBeLessThan(2);
            }
          }
        }
});

test("says what each rate applies to, and when figures aren't final", () => {
  const [year] = yearsOf(samplePerson, sampleJob) as [Year];
  const [federal] = said(year, "federal");
  // $180,000, 10% bonus and $80,000 of stock, less 10% of salary into a 401(k).
  expect(federal?.[0]).toBe("Federal income tax");
  expect(federal?.[1]).toMatch(
    /^On \$[\d,]+ of income, after .+ and money taken out before tax\.$/,
  );
  expect(federal?.[2]).toBe("10% of $12,800");
  const [state] = said(year, "state");
  expect(state?.[0]).toBe("California income tax");
  expect(state?.[1]).toContain("These are 2026’s brackets, raised for inflation to 2027.");
  expect(state?.at(-1)).toBe("Personal credit");
  expect(said(year, "payroll")[0]).toEqual([
    "Payroll taxes",
    "Taken from pay, with no standard deduction.",
    "Social Security, 6.2% of $192,300",
    expect.stringMatching(/^Medicare, 1\.45% of \$/),
    expect.stringMatching(/^Additional Medicare, 0\.9% of \$[\d,]+, the part past \$200,000$/),
    expect.stringMatching(/^California disability insurance, 1\.4% of \$/),
  ]);
});

test("a move shows each state's part, and a typed rate says it's theirs", () => {
  const [year] = yearsOf(person, job(180000, 0, place("CA"), place("NJ", "2027-03-15", 5))) as [
    Year,
  ];
  const [california, newJersey] = said(year, "state");
  expect(california?.[1]).toContain("of the whole year’s income");
  expect(california?.at(-1)).toMatch(/^Only the \d+(\.\d)?% of income it taxes counts$/);
  expect(newJersey?.[0]).toBe("New Jersey income tax");
  expect(newJersey?.[1]).toContain("The flat rate you entered");
  const bills = year.bills.filter((b) => b.id === "state");
  expect(bills.map((b) => sourcesFor(b, 2027).length)).toEqual([2, 0]);
});
