import { GRANT_YEARS, type GrantYears, USUAL_YEARS } from "../homepage/answers";
import { isWhole } from "../model/schedule";

/** How long a grant takes. `yearly` is null when the letter doesn't say how much arrives each year. */
export type Plain = { text: string; years: GrantYears; yearly: "even" | number[] | null };

// A whole statement has to match one of these forms from start to end. Letters add limits, waits and conditions in
// more ways than anyone could list, so any word we don't expect leaves the grant blank.
const NUMBERS = ["one", "two", "three", "four", "five", "six"];
const N = `(?:${NUMBERS.join("|")}|\\d{1,2})(?: \\(\\d{1,2}\\))?`;
const LENGTH = `(?:(?:a |the )?(?:total )?(?:period of )?(?<n>${N})[- ](?<unit>year|month)s?(?: period)?)`;
const OVER = `(?:over|across) ${LENGTH}`;
const PACE = "(?:monthly|quarterly|annually|yearly)";
const EVEN = `(?<even>equally|evenly|ratably|in equal (?:(?:monthly|quarterly|annual|yearly) )?(?:parts|portions|installments))`;
/** Said with a count, so it also has to agree with any length. */
const PARTS = `(?<parts>in ${N} equal (?:annual|yearly) (?:parts|portions|installments)|in ${N} equal (?:parts|portions|installments),? one (?:each|every|per) year)`;
const HOW = `(?:(?:${EVEN}|${PACE})(?:,? (?:and )?${PACE})?)`;
const PERCENT = "\\d{1,3}(?:\\.\\d+)? ?(?:%|percent)";
const SPLIT = `(?<split>${PERCENT}(?:(?: ?/ ?|, and |, | and )${PERCENT})+)`;
const START =
  "(?: (?:from|starting on|beginning on|starting from) (?:your|the) (?:start date|hire date|date of hire|first day|grant date|date of grant|vesting commencement date))";
const STAY =
  "(?:,? subject to (?:your )?continued (?:employment|service)(?: with (?:us|the company))?(?: (?:through|on) each vesting date)?)";
const END = `${START}?${STAY}?\\.?$`;
const THIRD =
  "(?<third>(?:one|a|1)[- /](?:third|3)(?: of (?:the|your|these) (?:rsus|shares|units|grant|award))?)";
const EACH_YEAR =
  "(?:(?:on )?(?:each|every)(?: annual)? anniversary(?: of your (?:start|hire) date)?|(?:each|every|per) year|annually)";

/** What can follow "vest". */
const AFTER_VEST = [
  `(?:${HOW} )?${OVER}`,
  `${OVER},? ${HOW}`,
  `${PARTS}(?: ${OVER})?`,
  `${SPLIT} ${OVER}`,
  `${OVER}(?:: |, | - )${SPLIT}`,
].map((form) => new RegExp(`^${form}${END}`));
/** What can follow a "Vesting" heading as well. */
const LABELLED = new RegExp(`^${LENGTH}\\.?$`);
const THIRDS = new RegExp(`^${THIRD} (?:vests?|will vest|vesting) ${EACH_YEAR}${STAY}?\\.?$`);
const NAMED = new RegExp(
  `^(?<before>.*?) (?:follows?|has|have|with|on) (?:a|an) (?<n>${N})[- ](?<unit>year|month) vesting (?:schedule|period)${END}`,
);
const IN_BRACKETS = new RegExp(
  `^(?<before>[a-z ]+) \\((?<n>${N})[- ](?<unit>year) (?:vest|vesting)\\):? \\$?[\\d,]+$`,
);

/** Words that say what's granted, and nothing about when or on what terms. */
const PLAIN_WORDS = new Set(
  "a all also an are as at award awarded be common company equity for get give given grant granted hire in is it new of offer offered our receive restricted rsu rsus share shares stock that the these they this to total unit units us valued value we we'll which will with worth you you'll your".split(
    " ",
  ),
);
/** Whether the words before the schedule are about the whole grant, and not a part of it. */
function isWholeGrant(before: string): boolean {
  const amounts = before.match(/\$? ?\d[\d,.]*[km]?\b/g) ?? [];
  const inDollars = amounts.filter((a) => a.startsWith("$")).length;
  if (inDollars > 1 || amounts.length - inDollars > 1) return false;
  // "1,000 RSUs vest" and "of the RSUs, 1,000 vest" may be some of a bigger grant.
  if (/^(?:\$? ?\d|of\b)|\bof which\b/.test(before)) return false;
  const words = before.replace(/\$? ?\d[\d,.]*[km]?\b/g, " ").match(/[^\s,:;()*•·-]+/g) ?? [];
  return words.every((word) => PLAIN_WORDS.has(word));
}

const numberIn = (text = "") => NUMBERS.indexOf(text.split(" ")[0] ?? "") + 1 || parseInt(text, 10);

function readStatement(text: string, isUnderHeading: boolean): Omit<Plain, "text"> | null {
  const plain = text
    .toLowerCase()
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/’/g, "'")
    .replace(/\s+/g, " ")
    .replace(/^[-•*·▪● ]+/, "")
    .trim();
  const label = plain.match(/^vesting(?: schedule| period)?(?: ?[:-] | )(.*)$/)?.[1];
  const labelled = isUnderHeading ? plain : label;
  const [, before = "", after = ""] = plain.match(/^(.*?)\b(?:vests?|vesting) (.*)$/) ?? [];
  const match =
    (labelled != null &&
      [LABELLED, ...AFTER_VEST].map((form) => labelled.match(form)).find(Boolean)) ||
    plain.match(THIRDS) ||
    [NAMED, IN_BRACKETS]
      .map((form) => plain.match(form))
      .find((m) => m && isWholeGrant(m.groups?.before ?? "")) ||
    (before && isWholeGrant(before) && AFTER_VEST.map((form) => after.match(form)).find(Boolean));
  if (!match) return null;

  const { n, unit, even, parts, split, third } = match.groups ?? {};
  // "Three (4) years" isn't plain.
  const inBrackets = n?.match(/\((\d+)\)/)?.[1];
  if (inBrackets && Number(inBrackets) !== numberIn(n)) return null;
  const length = n ? numberIn(n) / (unit === "month" ? 12 : 1) : null;
  const count = third ? 3 : parts ? numberIn(parts.slice("in ".length)) : null;
  const percents = split ? [...split.matchAll(/\d+(?:\.\d+)?/g)].map(Number) : null;
  if (length && count && length !== count) return null;
  const years = GRANT_YEARS.find((y) => Number(y) === (length ?? count));
  // Four years is read elsewhere. One year is mostly a wait, so it has to be what the grant arrives over.
  if (!years || years === USUAL_YEARS) return null;
  if (years === "1" && !/\b(?:over|across) /.test(plain)) return null;
  if (percents && (percents.length !== Number(years) || !isWhole(percents))) return null;
  return { years, yearly: percents ?? (even || count ? "even" : null) };
}

const HEADING = /^\W*vesting(?: schedule| period)?\W*$/i;
const STOCK = /\b(?:rsus?|stock|shares?|equity|grants?|awards?|units?|tranches?|installments?)\b/i;
const TIMING =
  /\b(?:years?|months?|quarters?|quarterly|monthly|anniversar\w+|cliff|january|february|march|april|june|july|august|september|october|november|december|arriv\w+|releas\w+|deliver\w+|schedule|the end|lump sum|all at once|loaded)\b|\d ?%|\bpercent\b/i;
/** Goes on about whatever came just before. */
const GOES_ON =
  /^\W*(?:this|that|these|those|it|they|the (?:first|last|schedule|rest|remain\w*|balance)|nothing|none|no|there|then|but|all|half|most|each)\b/i;
const OTHER_PLANS = /\b401|\bmatch|retirement|pension|purchase plan|\bespp\b/i;

/** The schedule of a grant that doesn't take four years, only when one statement gives it in plain words. */
export function plainVesting(vesting: string[], statements: string[]): Plain | null {
  const [text, ...more] = vesting.filter((s) => !HEADING.test(s));
  if (!text || more.length) return null;
  const at = statements.indexOf(text);
  const isMore = statements.some(
    (s, i) =>
      i !== at &&
      !OTHER_PLANS.test(s) &&
      (STOCK.test(s) || (i === at + 1 && GOES_ON.test(s))) &&
      // A salary "per year" says nothing about stock.
      TIMING.test(s.replace(/\b(?:per|a|each) year\b|\b\d+(?:\.\d+)? ?% (?:target )?bonus/gi, " ")),
  );
  if (isMore) return null;
  const found = readStatement(text, HEADING.test(statements[at - 1] ?? ""));
  return found && { text, ...found };
}
