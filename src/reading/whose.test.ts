import { expect, test } from "vitest";
import { linesOf } from "./lines";
import { readPay } from "./read";
import WHOSE from "./whose.json";

// Made-up documents, written before the rule they test. The rule is about who is hired or paid, not these words.
test.each(WHOSE.theirs)("someone else's pay is blank: %s", (text) => {
  expect(readPay(linesOf(text)).found).toEqual([]);
});

test.each(WHOSE.yours)("the reader's own is read, whoever else it names: %s", (text) => {
  expect(readPay(linesOf(text)).found.map((f) => f.id)).toContain("salary");
});
