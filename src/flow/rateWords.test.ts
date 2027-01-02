import { expect, test } from "vitest";
import { type Bill, totalOf } from "../math/bill";
import { sourcesFor } from "../math/officialSources";
import type { Job, Person, Place, Value } from "../model/pay";
import { emptyRecord } from "../model/start";
import { flowYears, type Year } from "./flow";
import { madeUpJob, madeUpPerson } from "./madeUpJob";
import { billText, billTitle, lineText } from "./rateWords";

// Every number here is made up.
const typed = <T>(value: T): Value<T> => ({ value, source: "typed" });
const { person } = emptyRecord();
const place = (state: string, start: string | null = null, rate: number | null = null): Place => ({
  state: typed(state),
  taxRatePercent: rate == null ? null : typed(rate),
  home: null,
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
      everyMonths: null,
      cliffMonths: null,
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
  const [year] = yearsOf(madeUpPerson, madeUpJob) as [Year];
  const [federal] = said(year, "federal");
  // $180,000, 10% bonus and $80,000 of stock, less 10% of salary into a 401(k).
  expect(federal?.[0]).toBe("Federal income tax");
  expect(federal?.[1]).toMatch(
    /^On \$[\d,]+ of \$278,000 in income, after \$18,000 taken out before tax and .+\.$/,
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

test("a 401(k) is beside the deduction, and the amounts add up", () => {
  const who = { ...person, choices: { ...person.choices, percent401k: typed(10) } };
  // $210,000 and a 10% bonus is $231,000, and 10% of the salary is $21,000.
  const [year] = yearsOf(who, job(210000, 0, place("CA"))) as [Year];
  const text = said(year, "federal")[0]?.[1] ?? "";
  expect(text).toMatch(
    /^On \$[\d,]+ of \$231,000 in income, after \$21,000 taken out before tax and \$[\d,]+ deducted for state and local tax\.$/,
  );
  // Odd salaries round differently, and still add up.
  for (const state of ["CA", "NY", "MA"])
    for (let salary = 61250; salary < 400000; salary += 7777)
      for (const bill of yearsOf(who, job(salary, 0, place(state)))[0]?.bills ?? []) {
        if (bill.id === "payroll") continue;
        const said = billText(bill, year).split(/ (?:These|Its) /)[0] ?? "";
        const [taxable, pay, ...less] = (said.match(/\$[\d,]+/g) ?? []).map((a) =>
          Number(a.replace(/[$,]/g, "")),
        );
        expect(less, said).toHaveLength(2);
        // What they chose to save is never the amount that moves.
        expect(less[0], said).toBe(Math.round(bill.pretax));
        expect((taxable ?? 0) + less.reduce((n, v) => n + v, 0), said).toBe(pay);
      }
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

test("two states with the same typed rate share a section, unless one taxes savings the other doesn't", () => {
  const titles = (from: string, to: string) => {
    const what = job(120000, 0, place(from, null, 5), place(to, "2027-03-15", 5));
    return said(yearsOf(person, what)[0] as Year, "state").map(([title]) => title);
  };
  expect(titles("NJ", "OR")).toEqual(["New Jersey income tax", "Oregon income tax"]);
  expect(titles("OR", "PA")).toEqual(["Oregon income tax", "Pennsylvania income tax"]);
  expect(titles("NJ", "PA")).toEqual(["New Jersey income tax", "Pennsylvania income tax"]);
  expect(titles("OR", "CO")).toEqual(["Oregon and Colorado income tax"]);
});

test("only says money was taken out before a tax that leaves it out", () => {
  const saving = (choices: Partial<Person["choices"]>): Person => ({
    ...person,
    choices: { ...person.choices, ...choices },
  });
  const texts = (who: Person, state: string, rate: number | null = null) => {
    const [year] = yearsOf(who, job(150000, 0, place(state, null, rate))) as [Year];
    const of = (id: Bill["id"]) => said(year, id)[0]?.[1];
    return { federal: of("federal"), state: of("state"), city: of("city") };
  };
  const taken = "taken out before tax";
  const hsa = saving({ hsaYearly: typed(3000) });
  const k401 = saving({ percent401k: typed(10) });
  const roth = saving({ percent401k: typed(10), type401k: typed("roth") });
  // California and New Jersey tax HSA money. New York, its city, Massachusetts and other typed rates don't.
  expect(texts(hsa, "CA").federal).toContain(taken);
  expect(texts(hsa, "CA").state).toMatch(/^On \$[\d,]+ of income, after \$[\d,]+ in deductions\. /);
  expect(texts(hsa, "NY").state).toContain(taken);
  expect(texts(hsa, "NY").city).toContain(taken);
  expect(texts(hsa, "MA").state).toContain(taken);
  expect(texts(hsa, "NJ", 5).state).not.toContain(taken);
  expect(texts(hsa, "OR", 9).state).toContain(taken);
  // Pennsylvania taxes a traditional 401(k). The other states here leave it out, and none leaves out a Roth one.
  expect(texts(k401, "PA", 3.07).state).not.toContain(taken);
  for (const state of ["CA", "NY", "MA", "NJ"]) {
    const rate = state === "NJ" ? 5 : null;
    expect(texts(k401, state, rate).state, state).toContain(taken);
    expect(texts(roth, state, rate).state, state).not.toContain(taken);
    expect(texts(person, state, rate).state, state).not.toContain(taken);
  }
});

test("says when the Social Security limit is a projection", () => {
  const paidIn = (year: number, salary: number) => {
    const who = { ...person, earnedElsewhere: typed({ taxYear: year, amount: 50000 }) };
    const what = { ...job(salary, 0, place("CA")), start: typed(`${year}-03-01`) };
    const [first] = yearsOf(who, what) as [Year];
    expect(first).toMatchObject({ isCalendar: true, taxYear: year });
    return said(first, "payroll")[0] ?? [];
  };
  const raised = "The Social Security limit is 2027’s, raised for inflation to 2028.";
  expect(paidIn(2028, 400000)[1]).toContain(raised);
  expect(paidIn(2028, 400000)[2]).toBe("Social Security, 6.2% of $198,900");
  // It doesn't matter to someone who earns less than the limit, and 2027's is published.
  expect(paidIn(2028, 90000)[1]).not.toContain("limit");
  expect(paidIn(2027, 400000)[1]).not.toContain("limit");
});

test("a place left before this job has none of this job's savings taken off its tax", () => {
  const who: Person = {
    ...person,
    earnedElsewhere: typed({ taxYear: 2027, amount: 90000 }),
    choices: { ...person.choices, percent401k: typed(25), hsaYearly: typed(3000) },
  };
  const from = (state: string) => {
    const places = [
      place("TX"),
      { ...place(state, "2026-06-01"), livesInNewYorkCity: typed(true) },
    ];
    const [year] = yearsOf(who, { ...job(150000, 0, ...places), start: typed("2027-06-01") }) as [
      Year,
    ];
    expect(year.isCalendar).toBe(true);
    return (id: Bill["id"]) => said(year, id)[0]?.[1];
  };
  // $90,000 less $3,833: five months of the $4,400 exemption is $1,833, and $2,000 is Social Security and Medicare.
  expect(from("MA")("state")).toBe(
    "On $86,167 of income, after $3,833 in deductions. Its 2027 figures are still a draft.",
  );
  // Five months of New York's $8,000 deduction is $3,333.
  expect(from("NY")("city")).toBe("On $86,667 of income, after $3,333 in deductions.");
  // New York State works its tax out on the whole year first, which does have the savings in it.
  expect(from("NY")("state")).toMatch(
    /whole year’s \$[\d,]+ in income, after \$[\d,]+ taken out before tax and /,
  );
  expect(from("NY")("federal")).toContain(" taken out before tax and ");
});
