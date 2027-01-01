import { expect, test } from "vitest";
import { emptyRecord } from "../model/start";
import { type Answers, read } from "./answers";
import { alsoOffered, askFor, backToGrant, type Next, nextQuestion } from "./next";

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

test("someone whose share price moved is asked about it moving back first", () => {
  const fell = { ...stock, price: 45, grantPrice: 80 };
  const back = (some: Partial<Answers>, ...tried: Next[]) =>
    nextQuestion(answers(some), new Set(tried), true);
  expect(back(fell)).toBe("grantPrice");
  expect(back(fell, "price")).toBe("grantPrice");
  expect(back(fell, "price", "grantPrice")).toBe("bonus");
  expect(back({ ...fell, grantPrice: 45 })).toBe("price");
  // Too small a difference to show, or another price being tried.
  expect(ask(fell)).toBe("price");
  expect(ask(fell, "price")).toBe("bonus");
  expect(askFor("grantPrice", answers(fell))).toEqual({
    question: "What if shares climb back?",
    button: "Try $80 a share",
  });
  expect(askFor("grantPrice", answers({ ...fell, price: 120 })).question).toMatch(/fall back/);
  expect(45 * (1 + (backToGrant(answers(fell)) ?? 0) / 100)).toBeCloseTo(80, 8);
});

test("someone without stock isn't asked again, or asked about its price", () => {
  expect(ask(paid, "stock")).toBe("bonus");
  expect(ask({ ...paid, bonus: 10 }, "stock")).toBe("k401");
});

test("the next two kinds of pay show beside the suggestion, in the same order", () => {
  const beside = (some: Partial<Answers>, ...tried: Next[]) => {
    const [a, all] = [answers(some), new Set(tried)];
    return alsoOffered(a, all, nextQuestion(a, all), 2);
  };
  expect(beside(stock)).toEqual({
    shown: ["bonus", "k401"],
    rest: ["signOn", "hsa", "stockPlan"],
  });
  expect(beside(stock, "price").shown).toEqual(["k401", "signOn"]);
  expect(beside({ ...stock, bonus: 10, k401: 8 })).toEqual({
    shown: ["signOn", "hsa"],
    rest: ["match", "stockPlan"],
  });
  // Stock they said they don't get goes last, behind the button.
  expect(beside(paid, "stock")).toEqual({
    shown: ["k401", "signOn"],
    rest: ["hsa", "stockPlan", "stock"],
  });
  const all = { ...stock, bonus: 10, k401: 8, signOn: 20000, hsa: 3000, match: 50, matchLimit: 6 };
  expect(beside({ ...all, plan: 10 }, "price")).toEqual({ shown: [], rest: [] });
  expect(alsoOffered(answers(stock), new Set(), "price", 0).shown).toEqual([]);
  expect(alsoOffered(answers(stock), new Set(), "price", 1).shown).toEqual(["bonus"]);
});
