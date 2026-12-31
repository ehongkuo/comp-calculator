import type { Found, Latest, Problem } from "../../dev/sharePrices";

// Asks the local dev server, which holds the key and asks Twelve Data. Only what's searched for or chosen is sent.

export const SORRY: Record<Problem, string> = {
  limit: "That’s all the free lookups for now. Try again in a minute, or type the price.",
  key: "The lookup’s key didn’t work. Check it in .env.local, or type the price.",
  noPrice: "There’s no price for that company. Choose another, or type the price.",
  failed: "The lookup didn’t work. Try again, or type the price.",
};

/** Throws the words to show when there's no answer. */
async function ask<T>(path: string, details: Record<string, string>, signal: AbortSignal) {
  let problem: Problem = "failed";
  try {
    const response = await fetch(`/local/${path}?${new URLSearchParams(details)}`, { signal });
    const answer = await response.json();
    if (response.ok) return answer as T;
    problem = answer.problem;
  } catch {
    // No connection to the dev server, or not an answer.
  }
  throw new Error(SORRY[problem] ?? SORRY.failed);
}

export const findCompanies = (search: string, signal: AbortSignal) =>
  ask<Found[]>("companies", { search }, signal);
export const latestPrice = ({ symbol, market }: Found, signal: AbortSignal) =>
  ask<Latest>("price", { symbol, market }, signal);
