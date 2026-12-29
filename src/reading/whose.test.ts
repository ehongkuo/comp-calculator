import { expect, test } from "vitest";
import { linesOf } from "./lines";
import { readPay } from "./read";
import WHOSE from "./whose.json";

// Made-up documents, written before the rule they test. Where a text doesn't say whose pay it is, its values
// show, and people check them before adding any.
test.each(WHOSE.theirs)("someone else's pay is blank: %s", (text) => {
  expect(readPay(linesOf(text)).found).toEqual([]);
});

test.each(WHOSE.yours)("the reader's own is read, whoever else it names: %s", (text) => {
  expect(readPay(linesOf(text)).found.map((f) => f.id)).toContain("salary");
});

test.each(WHOSE.ordinary as [string, string[]][])("an ordinary offer fills in: %s", (text, ids) => {
  const found = readPay(linesOf(text)).found.map((f) => f.id);
  expect(found.sort()).toEqual([...ids].sort());
});
