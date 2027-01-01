import { expect, test } from "vitest";
import LEVELS from "./levels.json";
import { linesOf } from "./lines";
import { readPay } from "./read";

// Made-up letters and paystubs, each with what it plainly states ("clear"), what it states with a condition or a doubt
// ("doubt"), and what it gives two of or can't be settled ("blank"). Most were written before the reader had levels.
type Values = Record<string, string>;
type Document = { what: string; text: string; clear: Values; doubt: Values; blank: string[] };
const DOCUMENTS = (LEVELS as unknown as Document[]).map((d) => {
  const { found } = readPay(linesOf(d.text));
  // How stock arrives only comes with the stock.
  return { ...d, found: found.filter((f) => f.id !== "vesting") };
});

test.each(DOCUMENTS)("nothing wrong or doubtful is clear: $what", ({ clear, doubt, found }) => {
  for (const { id, value, check } of found) {
    expect(value, id).toBe(clear[id] ?? doubt[id]);
    if (!check) expect(Object.keys(clear)).toContain(id);
    else expect(check.why).toBeTruthy();
  }
});

test("at least 90% of plainly stated values are offered as clear", () => {
  const all = DOCUMENTS.flatMap((d) => Object.keys(d.clear).map((id) => ({ d, id })));
  const offered = all.filter(({ d, id }) => d.found.some((f) => f.id === id && !f.check));
  expect(all.length).toBeGreaterThan(200);
  expect(offered.length / all.length).toBeGreaterThanOrEqual(0.9);
});

test("most doubtful values are offered to check, not left out", () => {
  const all = DOCUMENTS.flatMap((d) => Object.keys(d.doubt).map((id) => ({ d, id })));
  const offered = all.filter(({ d, id }) => d.found.some((f) => f.id === id && f.check));
  expect(offered.length / all.length).toBeGreaterThanOrEqual(0.8);
});

test("a value to check comes with the line that caused the doubt", () => {
  const { found } = readPay(
    linesOf(
      "You will be granted RSUs worth $90,000, vesting over four years.\nIt may be cancelled.",
    ),
  );
  expect(found.find((f) => f.id === "stock")?.check).toEqual({
    why: "This could change how much it is.",
    line: "It may be cancelled.",
  });
});
