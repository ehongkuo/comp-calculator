import { expect, test } from "vitest";
import { emptyRecord } from "../model/start";
import { type Answers, read } from "./answers";
import { type Next, nextQuestion } from "./next";

// Every number here is made up.
const answers = (some: Partial<Answers>): Answers => ({ ...read(emptyRecord()), ...some });
const paid = { salary: 150000, state: "CA" };
const stock = { ...paid, stock: 200000 };
const ask = (some: Partial<Answers>, ...tried: Next[]) =>
  nextQuestion(answers(some), new Set(tried));

test("the first two answers come before any suggestion", () => {
  expect(ask({})).toBeNull();
  expect(ask({ salary: 150000 })).toBeNull();
  expect(ask({ state: "CA" })).toBeNull();
});

test("one suggestion at a time, from what they've answered", () => {
  expect(ask(paid)).toBe("stock");
  expect(ask(stock)).toBe("price");
  expect(ask(stock, "price")).toBe("bonus");
  expect(ask({ ...stock, bonus: 10 }, "price")).toBe("k401");
  expect(ask({ ...stock, bonus: 10, k401: 8 }, "price")).toBe("signOn");
  expect(ask({ ...stock, bonus: 10, k401: 8, signOn: 20000 }, "price")).toBe("hsa");
  expect(ask({ ...stock, bonus: 10, k401: 8, signOn: 20000, hsa: 3000 }, "price")).toBe("match");
});

test("a match and a stock purchase plan come last, and a match only with a 401(k)", () => {
  const rest = { ...stock, bonus: 10, signOn: 20000, hsa: 3000 };
  const matched = { ...rest, k401: 8, match: 50, matchLimit: 6 };
  expect(ask(rest, "price", "k401")).toBe("stockPlan");
  expect(ask(matched, "price")).toBe("stockPlan");
  expect(ask({ ...matched, plan: 10 }, "price")).toBeNull();
});

test("someone without stock isn't asked again, or asked about its price", () => {
  expect(ask(paid, "stock")).toBe("bonus");
  expect(ask({ ...paid, bonus: 10 }, "stock")).toBe("k401");
});
