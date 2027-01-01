import { STATES } from "../model/states";
import type { Answers } from "./answers";
import type { CanMax, Max } from "./most";

// What a question is made of, and how typed numbers are read and checked.

/** Answers that are a number, a choice from a list, or one of a few options. */
type Of<T> = { [K in keyof Answers]: [Answers[K]] extends [T | null] ? K : never }[keyof Answers];
type NumberId = Of<number> | CanMax;
type ChoiceId = Exclude<Of<string>, CanMax | "state" | "home" | `${string}Unit`>;

export type NumberQuestion = {
  kind: "number";
  id: NumberId;
  label: string;
  /** The label up to a box for the number of years the grant covers, which finishes it. `label` still says it all. */
  labelToYears?: string;
  before?: "$";
  after?: "%";
  most: number;
  /** What to say when it's too large, if there's more to say than the limit. */
  tooMuch?: string;
  /** What to say when it's 0, for the ones that can't be. */
  notZero?: string;
  example: string;
  /** Left blank, it goes back to what it was. Otherwise blank means none. */
  isAmount?: boolean;
  /** What to say when it's left blank, for the few that can't be. */
  required?: string | undefined;
  hint?: string | undefined;
  /** A button that fills in the most allowed, and keeps it right as other answers change. */
  max?: Max;
  units?: {
    id: "bonusUnit" | "stockUnit" | "matchUnit";
    chosen: string;
    options: {
      value: string;
      short: string;
      name: string;
      most: number;
      changes: Partial<Answers>;
    }[];
  };
};
/** What it takes to read and check a typed number, for questions that aren't one of the answers here. */
export type NumberRules = Omit<NumberQuestion, "id">;
export type ChoiceQuestion = {
  kind: "choice";
  id: ChoiceId;
  label: string;
  /** `null` is "Not sure". `heights` draws a small picture of the years. */
  options: {
    value: string | null;
    name: string;
    heights?: number[];
  }[];
  /** Short options, side by side. */
  isRow?: boolean;
  /** Two to a line, so the group stays short. On phones every list is. */
  isPaired?: boolean;
  /** Asks for each year's percent, for this many years, while "own" is chosen. */
  splitInto?: number | undefined;
  /** It takes turns with another question that has one of these: the button that asks it instead. */
  turn?: string;
  hint?: string | undefined;
};
export type StateQuestion = {
  kind: "state";
  id: "state" | "home";
  label: string;
  hint?: string | undefined;
};
export type Question = NumberQuestion | ChoiceQuestion | StateQuestion;

/** Below this, a salary is probably half typed, so it waits until they leave the field. */
export const LIKELY_SALARY = 10_000;

export const STATE_OPTIONS = Object.entries(STATES);

/**
 * Reads "150,000", "$150k" and "1.5m". NaN when it isn't clearly a number: "180.000,50" and "180.000" could be read
 * two ways, so neither is guessed at.
 */
export function parseNumber(text: string, decimals = 2): number {
  const match = text
    .replace(/[$%\s]/g, "")
    .match(/^(\d{1,3}(?:,\d{3})+|\d+|(?=\.\d))(?:\.(\d*))?([km]?)$/i);
  if (!match) return Number.NaN;
  const [, whole = "", part = "", letter = ""] = match;
  if (!letter && part.length > decimals) return Number.NaN;
  const times = { k: 1e3, m: 1e6 }[letter.toLowerCase()] ?? 1;
  return Math.round(Number(`${whole.replaceAll(",", "")}.${part}0`) * times * 1000) / 1000;
}
export const PERCENT_DECIMALS = 3;
const isPercent = (q: NumberRules) => (q.units ? q.units.chosen === "percent" : q.after === "%");

/** What they typed, and the unit when they typed a $ or % that isn't the one chosen. */
export function readTyped(q: NumberRules, text: string): { n: number; unit?: string } {
  const symbols = [...new Set(text.match(/[$%]/g))];
  if (!symbols.length) return { n: parseNumber(text, isPercent(q) ? PERCENT_DECIMALS : 2) };
  const option = q.units?.options.find((o) => o.short === symbols[0]);
  const fits = q.units ? option : symbols[0] === (q.before ?? q.after);
  if (symbols.length > 1 || !fits) return { n: Number.NaN };
  const n = parseNumber(text, symbols[0] === "%" ? PERCENT_DECIMALS : 2);
  return option && option.value !== q.units?.chosen ? { n, unit: option.value } : { n };
}
/** How an answer looks in its field. */
export const showIn = (q: NumberRules, n: number | null) =>
  showNumber(n, isPercent(q) ? PERCENT_DECIMALS : 2);
export const showNumber = (n: number | null, decimals = 2) =>
  n == null ? "" : n.toLocaleString("en-US", { maximumFractionDigits: decimals });

/** How to fix what's in the field, or null when it's fine. */
export function errorIn(q: NumberRules, text: string): string | null {
  if (!text.trim()) return q.required ?? null;
  const { n, unit } = readTyped(q, text);
  if (Number.isNaN(n)) return `Enter a number, like ${q.example}.`;
  const other = unit && q.units?.options.find((o) => o.value === unit);
  const most = other ? other.most : q.most;
  if (n > most) return (!other && q.tooMuch) || `Enter ${showNumber(most)} or less.`;
  if (n === 0 && q.notZero) return q.notZero;
  return null;
}
