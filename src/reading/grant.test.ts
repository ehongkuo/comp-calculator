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
