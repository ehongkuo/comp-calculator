import type { Answers } from "../homepage/answers";
import type { IsoDate } from "../model/pay";

export type Id =
  | "salary"
  | "state"
  | "start"
  | "bonus"
  | "stock"
  | "vesting"
  | "signOn"
  | "match"
  | "stockPlan"
  | "k401"
  | "afterTax"
  | "hsa"
  | "filing";

export const LABELS: Record<Id, string> = {
  salary: "Yearly salary",
  state: "State you work in",
  start: "Start date",
  bonus: "Yearly bonus",
  stock: "Stock grant, total over 4 years",
  vesting: "How stock arrives",
  signOn: "Sign-on cash",
  match: "401(k) match",
  stockPlan: "Stock purchase plan discount",
  k401: "401(k), share of salary",
  afterTax: "After-tax 401(k), per year",
  hsa: "HSA, per year",
  filing: "How you file taxes",
};

/** A value, and the words in the document it came from. Not used until the person confirms it. */
export type Found = {
  id: Id;
  /** How the value reads. */
  value: string;
  answers: Partial<Answers>;
  /** The day the job starts, which isn't one of the answers. */
  start?: IsoDate;
  /** The document's own words. */
  words: string;
  /** How we got from those words to the value, when they don't say it outright. */
  how?: string;
  /** What only the person can say. It can't be used until they do. */
  asks?: "years";
  /** Why it may not hold. Without one, it's stated plainly. */
  check?: { why: string; line?: string };
};
/** Something the document mentions but doesn't settle. */
export type Doubt = { id: Id; why: string };
/** A reason to check the one likely value, and the line that gives it when that isn't the value's own. */
export type Check = { id: Id; check: string; line?: string };
export type Reading = { found: Found[]; blank: Doubt[] };
export type Finding = Found | Doubt | Check;

/** One that asks for the years ends in a box for them. */
export const labelOf = ({ id, asks }: Found) => (asks ? "Stock grant, total over" : LABELS[id]);

export const isFound = (f: Finding): f is Found => "value" in f;
const isDoubt = (f: Finding): f is Doubt => "why" in f;
const isCheck = (f: Finding): f is Check => !isFound(f) && !isDoubt(f);
const MOST: Partial<Record<keyof Answers, number>> = {
  salary: 1e7,
  bonus: 1e7,
  stock: 1e8,
  signOn: 1e7,
  match: 1000,
  matchLimit: 100,
  nextMatch: 1000,
  nextMatchLimit: 100,
  planDiscount: 15,
  k401: 100,
  afterTax: 1e6,
  hsa: 1e5,
};
const isUsable = ({ answers }: Found) =>
  Object.entries(answers).every(
    ([id, n]) => typeof n !== "number" || (n > 0 && n <= (MOST[id as keyof Answers] ?? 0)),
  ) &&
  (answers.salary ?? 10_000) >= 10_000 &&
  !(answers.bonusUnit === "percent" && (answers.bonus ?? 0) > 500);

const NOT_FOUND = "We couldn’t find it.";
/** Whether it says something about their pay that we couldn't settle, not only that things are missing. */
export const isUnsettled = ({ why }: Doubt) => why !== NOT_FOUND;
/** Nothing in it can be used. */
export const unusable = (why: string): Reading => ({ found: [], blank: [{ id: "salary", why }] });

/**
 * One value for each thing, or a reason there isn't one. A doubt, or two answers, leaves it blank. A reason to check
 * the only answer stays with it, so it's never offered as clear.
 */
export function settle(findings: Finding[], expected: Id[]): Reading {
  const found: Found[] = [];
  const blank: Doubt[] = [];
  for (const id of Object.keys(LABELS) as Id[]) {
    const mine = findings.filter((f) => f.id === id);
    const values = mine.filter(isFound);
    const [first] = values;
    const doubt = mine.find(isDoubt);
    const check = mine.find(isCheck);
    if (doubt) blank.push(doubt);
    else if (!first) {
      if (check) blank.push({ id, why: check.check });
      else if (expected.includes(id)) blank.push({ id, why: NOT_FOUND });
    } else if (values.some((f) => f.value !== first.value))
      blank.push({ id, why: "It shows more than one, and we can’t tell which is right." });
    else if (!isUsable(first)) blank.push({ id, why: "The number we found doesn’t look right." });
    else if (check)
      found.push({
        ...first,
        check: { why: check.check, ...(check.line && { line: check.line }) },
      });
    else found.push(first);
  }
  // How stock arrives means nothing without the stock.
  const hasStock = found.some((f) => f.id === "stock");
  const isKept = (f: { id: Id }) => f.id !== "vesting" || hasStock;
  return { found: found.filter(isKept), blank: blank.filter(isKept) };
}

/** Enough of the words around a match to recognize them on the page. */
export function excerpt(text: string, at = 0, length = 0): string {
  const MOST_SHOWN = 160;
  if (text.length <= MOST_SHOWN) return text;
  const spare = Math.max(0, MOST_SHOWN - length);
  let from = Math.max(0, at - Math.round(spare * 0.6));
  if (from > 0) from = text.indexOf(" ", from) + 1;
  let to = Math.min(text.length, from + MOST_SHOWN);
  if (to < text.length) to = Math.max(at + length, text.lastIndexOf(" ", to));
  return `${from > 0 ? "… " : ""}${text.slice(from, to)}${to < text.length ? " …" : ""}`;
}
