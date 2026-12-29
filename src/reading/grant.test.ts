import { expect, test } from "vitest";
import GRANTS from "./grants.json";
import { linesOf } from "./lines";
import { readPay } from "./read";

// Made-up letters by someone who hadn't seen the reader. Each has something besides four plain years, and was once read
// as a four-year grant.
test.each(Object.entries(GRANTS))("no four-year grant: %s", (_, letter) => {
  expect(
    readPay(linesOf(letter))
      .found.filter((f) => !f.asks)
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
