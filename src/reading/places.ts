import { STATES } from "../model/states";

const names = Object.entries(STATES);
// "West Virginia" before "Virginia", and "Washington, DC" before "Washington".
const byLength = [...names].sort(([, a], [, b]) => b.length - a.length);
// Not the first word of a longer name, such as a street or Kansas City.
const NAMES = new RegExp(
  `\\bWashington,? D\\.?C\\b|\\b(?:${byLength.map(([, name]) => name.replaceAll(" ", "\\s+")).join("|")})\\b(?! (?!Office|Campus|Studio|HQ)[A-Z])`,
  "g",
);
export const CODE = names.map(([code]) => code).join("|");
/** Only after a city's comma, since "IN", "OR" and "ME" are words too. */
const CODES = new RegExp(`,\\s*(${CODE})\\b(?!\\.?\\w)`, "g");

/** The states a piece of text names, each once. */
export function statesIn(text: string): string[] {
  const found = new Set<string>();
  // The city, not the state, when its state follows.
  const rest = text.replace(/\bNew York(?: City)?(?=,\s*(?:New York|NY)\b)/g, "");
  for (const [match] of rest.matchAll(NAMES)) {
    const name = match.replace(/\s+/g, " ").toLowerCase();
    const known = names.find(([, n]) => n.toLowerCase() === name);
    found.add(known?.[0] ?? "DC");
  }
  for (const [, code] of rest.matchAll(CODES)) if (code) found.add(code);
  return [...found];
}
