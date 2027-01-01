import { expect, test } from "vitest";
import GRANTS from "./grants.json";
import { linesOf } from "./lines";
import { readPay } from "./read";

// Made-up letters by someone who hadn't seen the reader. Each has something besides four plain years, and was once read
// as a four-year grant.
test.each(Object.entries(GRANTS))("no four-year grant: %s", (_, letter) => {
  expect(
    readPay(linesOf(letter))
      .found.filter((f) => !f.asks && !f.check)
      .map((f) => f.id),
  ).not.toContain("stock");
});

const GRANT =
  "Your base salary will be $171,000 per year.\nYou will receive RSUs worth $210,000. They vest ";
/** What it reads without asking how many years a grant covers. */
const idsOf = (vests: string) =>
  readPay(linesOf(GRANT + vests))
    .found.filter((f) => !f.asks)
    .map((f) => f.id);

test.each([
  "25% in year one, 25% of the remaining units in year two, 25% in year three and 25% in year four.",
  "25% in year one, 25% of the unvested units in year two, 25% in year three and 25% in year four.",
  "25% on the first, 25% on the second, 25% on the third and 25% on the fourth of each month.",
  "25% on the first, 25% on the second, 25% on the third and 25% on the fourth.",
  "25% in the first year, 25% on the second, 25% on the third and 25% on the fourth of each month.",
])("not a share for each of four years: %s", (vests) => {
  expect(idsOf(vests)).toEqual(["salary"]);
  // Asked about at most, with nothing filled in about when it comes.
  const { found } = readPay(linesOf(GRANT + vests));
  for (const { answers } of found.filter((f) => f.asks))
    expect(answers).toEqual({ stock: 210_000, stockUnit: "dollars" });
  expect(found.map((f) => f.id)).not.toContain("vesting");
});

test.each([
  "25% on the first, 25% on the second, 25% on the third and 25% on the fourth anniversary of your start date.",
  "25% of the units in year one, 25% of the units in year two, 25% of the units in year three and 25% of the units in year four.",
  "5% in year one, 15% in year two, 40% in year three and 40% in year four.",
])("a share for each of four years: %s", (vests) => {
  expect(idsOf(vests)).toEqual(["salary", "stock"]);
});

/** The grant and the plan's discount, when they're offered as plainly stated. */
const bothIn = (text: string) => {
  const found = readPay(linesOf(text)).found.filter((f) => !f.check);
  const of = (id: string) => found.find((f) => f.id === id);
  return { stock: of("stock"), plan: of("stockPlan")?.value };
};
const FOUR = "You will be granted RSUs worth $90,000, vesting over four years.";

test.each([
  "You can join our Employee Stock Purchase Plan and buy shares at a 15% discount.",
  "ESPP: 15% discount",
  "Our ESPP lets you buy company stock at 85% of the market price.",
  "We have an employee stock purchase plan.\nIt lets you buy shares at a discount of 15%.",
  "You can buy company stock at a 15% discount through our employee stock purchase plan.",
  "Employee stock purchase plan with a 15% discount",
  "Through the ESPP, you can purchase shares at a 15% discount.",
  "Larkspur Kite Works offers an employee stock purchase plan with a 15% discount and a six-month lookback.",
  "Our employee stock purchase plan, which offers a 15% discount, is open to you.",
  "You can buy up to $25,000 of company stock a year at a 15% discount through our ESPP.",
  "The Larkspur Kite Works Employee Stock Purchase Plan has a 15% discount.",
  "Our ESPP has a 15% discount.\nIt includes a six-month lookback.",
  "Our ESPP has a 15% discount.\nIt is open to all employees.",
  "Our ESPP has a 15% discount.\nThe purchase price is set twice a year.",
  "Our ESPP has a 15% discount.\nIt is available to all employees.",
  "Our ESPP has a 15% discount.\nPurchases happen every six months.",
])("a grant beside a stock purchase plan: %s", (plan) => {
  for (const text of [`${FOUR}\n${plan}`, `${plan}\n${FOUR}`]) {
    const { stock, plan: off } = bothIn(text);
    expect(stock).toMatchObject({
      value: "$90,000",
      answers: { stock: 90_000, stockUnit: "dollars", grantYears: "4" },
    });
    expect(off).toBe("15% off the share price");
  }
  // One that isn't four years is still asked about.
  const { stock } = bothIn(
    `You will be granted RSUs worth $90,000.\n${plan}\nThe RSUs vest over three years.`,
  );
  expect(stock).toMatchObject({ value: "$90,000", asks: "years" });
});

test.each([
  "Larkspur offers an ESPP with a 15% discount.",
  "Larkspur Kite Works has an ESPP with a 15% discount.",
  "ESPP: up to $25,000 of company stock a year at a 15% discount.",
  "Our ESPP has a 15% discount.\nThe next purchase date is June 1.",
])("a grant beside a plan whose discount is left out: %s", (plan) => {
  expect(bothIn(`${FOUR}\n${plan}`).stock).toMatchObject({ value: "$90,000" });
});

test.each([
  "Either you or the company may end your employment at any time.",
  "Either party may end this relationship at any time, with or without cause.",
  "Neither this letter nor any policy is a contract of employment.",
  "Either way, we hope you will join us.",
  "If you accept this offer, please sign below.",
  "This is a full-time position.",
  "If you have questions, email Robin Vale.",
  "This is a full-time, exempt position, paid twice a month.",
  "This is not a guarantee of employment.",
  "If your start date changes, please let us know.",
  "If you need to change your start date, please email Robin Vale.",
  "You will work in both our Ohio and Texas offices.",
  "Either party may cancel the employment relationship at any time.",
])("how a letter with both ends leaves the grant alone: %s", (end) => {
  for (const plan of ["Our ESPP has a 15% discount.", "We offer an ESPP with a 15% discount."]) {
    expect(bothIn(`${FOUR}\n${plan}\n${end}`).stock).toMatchObject({ value: "$90,000" });
    expect(bothIn(`${plan}\n${FOUR}\n${end}`).stock).toMatchObject({ value: "$90,000" });
  }
});

test("a purchase plan that doesn't give its discount leaves the grant alone", () => {
  expect(bothIn(`${FOUR}\nYou can buy shares through the ESPP at a discount.`)).toMatchObject({
    stock: { value: "$90,000" },
    plan: undefined,
  });
});

test.each([
  // The shares could be the grant's.
  "You buy the shares through the ESPP at a 15% discount.",
  "Your shares are at a 15% discount through our employee stock purchase plan.",
  // No plan is named.
  "Employees can buy company stock at a 15% discount.",
  "The ESPP has a 15% discount.\nBoth depend on results.",
  "The ESPP has a 15% discount.\nThey are only for the first $20,000.",
  "The ESPP has a 15% discount.\nHalf of the grant is paid in cash.",
  "Our ESPP has a 15% discount.\nBut only if the company does well.",
  "Our ESPP has a 15% discount.\nThe two depend on results.",
  "Our ESPP has a 15% discount.\nAny of this may change.",
  "Our ESPP has a 15% discount.\nYou get a third of it a year until it's all paid out.",
  "You buy it through the ESPP at a 15% discount.",
  "That lets you buy up to $90,000 of company stock through the ESPP.",
  "The ESPP has a 15% discount, Subject To Results.",
  "The ESPP has a 15% discount And Replaces Everything Above.",
  "The ESPP and your grant come with a 15% discount.",
  "Up to $25,000 of company stock a year is yours.",
  "Your offer includes up to $20,000 in company stock and our ESPP with a 15% discount.",
  "You will be offered up to $20,000 of company stock and an ESPP with a 15% discount.",
  "Your Stock has a 15% discount through the ESPP.",
  "Half has a 15% discount through the ESPP.",
  "Everything Above has an ESPP with a 15% discount.",
  "If Approved Larkspur offers an ESPP with a 15% discount.",
  "Our ESPP has a 15% discount.\nBoth are subject to board approval.",
  "Our ESPP has a 15% discount.\nThe two are subject to approval.",
  "Our ESPP has a 15% discount.\nIt may be cancelled.",
  "Our ESPP has a 15% discount.\nThis is not guaranteed.",
  "Our ESPP has a 15% discount.\nIt is paid each year.",
  "Our ESPP has a 15% discount.\nThe company may cancel both.",
  "Our ESPP has a 15% discount.\nEverything is subject to approval.",
  "Our ESPP has a 15% discount.\nBoth are subject to company policy.",
  "Our ESPP has a 15% discount.\nSubject to board approval.",
  "Subject To Results Larkspur offers an ESPP with a 15% discount.",
  "Our ESPP has a 15% discount.\nWe value curiosity.\nBoth are at our discretion.",
  "Our ESPP has a 15% discount.\nBoth are contingent on your performance review.",
  "Our ESPP has a 15% discount.\nBoth depend on your performance review.",
  "Our ESPP has a 15% discount.\nEither may be withdrawn under our policy.",
  "Our ESPP has a 15% discount.\nBoth may be reduced under our policy.",
  "Our ESPP has a 15% discount.\nBoth require sign-off by your manager.",
  "Our ESPP has a 15% discount.\nBoth the company and the board must approve this.",
  "Our ESPP has a 15% discount.\nEither the company or the board may cancel this.",
  "Our ESPP has a 15% discount.\nThis is a full-time position, and both are subject to approval.",
  "Our ESPP has a 15% discount.\nIf you change your start date, please note that it may be withdrawn.",
  "Our ESPP has a 15% discount.\nWe may change the terms of both in our offices.",
  "The plan: up to $20,000 of company stock a year, and an ESPP.",
])("a grant that something beside the plan puts in doubt: %s", (other) => {
  expect(bothIn(`${FOUR}\n${other}`).stock).toBeUndefined();
  const noLength = "You will be granted RSUs worth $90,000.";
  expect(bothIn(`${noLength}\n${other}`).stock).toBeUndefined();
});
