import type { Close, Company } from "../lookup/server";
import { payStore } from "./usePay";

// The company a share price was looked up for, and what it closed at. Only for the private or local lookup, so it's kept
// beside the record instead of in it: people's saved pay doesn't change for something the public site doesn't have.

const KEY = "comp-calculator-company";
export type Remembered = Company & Close;

const TEXTS = ["symbol", "name", "exchange", "mic", "date"] as const;
export function recallCompany(): Remembered | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    const isWhole =
      TEXTS.every((name) => typeof saved?.[name] === "string") && Number.isFinite(saved.price);
    return isWhole ? saved : null;
  } catch {
    return null;
  }
}

export function rememberCompany(company: Remembered) {
  try {
    localStorage.setItem(KEY, JSON.stringify(company));
  } catch {
    // It can't be saved, so next time they search again.
  }
}

/** Clearing their pay clears this too, here or from another tab. */
export const forgetCompanyOnClear = () =>
  payStore.subscribe(() => {
    if (payStore.get().hasData) return;
    try {
      localStorage.removeItem(KEY);
    } catch {
      // Nothing could be saved here either.
    }
  });
