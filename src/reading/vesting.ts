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
const PIECES = "(?:parts|portions|installments)";
const EVEN = `(?<even>equally|evenly|ratably|(?:in )?equal (?:(?:monthly|quarterly|annual|yearly) )?${PIECES})`;
const HOW = `(?:(?:${EVEN}|${PACE})(?:,? (?:and )?${PACE})?)`;
const PERCENT = "\\d{1,3}(?:\\.\\d+)? ?(?:%|percent)";
const JOB_START =
  "(?:start date|hire date|date of hire|first day|grant date|date of grant|vesting commencement date)";
const EACH_YEAR = `(?:(?:on )?(?:each|every)(?: annual)? anniversary(?: of (?:your|the) ${JOB_START})?|(?:each|every|per|a) year|annually)`;
/** Said with a count, so it also has to agree with any length. */
const COUNTED = `(?:(?:in )?(?<count>${N}) equal (?<pace>monthly|quarterly|annual|yearly) ${PIECES}|(?:in )?(?<parts>${N}) equal ${PIECES},? one (?:each|every|per) year)`;
const PACED = `(?<often>monthly|quarterly) in (?<times>${N}) equal ${PIECES}`;
const SHARE = "(?:one|a|1)[- /](?:half|third|fifth|sixth|2|3|5|6)|half";
/** The same share each year, which also has to agree with the length. */
const RATE = `(?:(?:at a rate of |with )?(?<rate>${PERCENT}|${SHARE})(?: vesting)? ${EACH_YEAR})`;
const SPLIT = `(?<split>${PERCENT}(?:(?: ?/ ?|, and |, | and )${PERCENT})+)`;
const WHEN = `(?:(?:on|at the end of|after|in) )(?:(?:the|your) )?(?:(?:first|second|third|fourth|fifth|sixth) (?:anniversary|year)|year ${N}|${N} years?)(?: of (?:your|the) (?:${JOB_START}|employment))?`;
/** Each year's percent beside its year. They have to be in order. */
const DATED = `(?<dated>${PERCENT}(?: vests?| vesting)? ${WHEN}(?:(?:, and |, | and )${PERCENT}(?: vests?| vesting)? ${WHEN})+)`;
const START = `(?: (?:from|starting on|beginning on|starting from) (?:your|the) ${JOB_START})`;
/** Yearly amounts that start with the first year's. */
const FIRST_YEAR = `(?:,? (?:starting|beginning) (?:on the first anniversary of|one year after) (?:your|the) ${JOB_START})`;
const STAY =
  "(?:,? (?:subject to (?:your )?continued (?:employment|service)(?: with (?:us|the company))?(?: (?:through|on) each vesting date)?|provided (?:that )?you (?:remain|are still) employed on each vesting date))";
const END = `${START}?${STAY}?\\.?$`;

/** What can follow "vest". */
const AFTER_VEST = [
  `(?:${HOW} )?${OVER}`,
  `${OVER},? ${HOW}`,
  `(?:${COUNTED}|${PACED})(?: ${OVER})?`,
  `${OVER},? ${COUNTED}`,
  `${RATE} (?:over|for|across) ${LENGTH}`,
  `${OVER},? ${RATE}`,
  `${SPLIT} ${OVER}`,
  `${OVER}(?:: |, | - )${SPLIT}`,
  `(?:${OVER}(?:: |, | - ))?${DATED}`,
].map((form) => new RegExp(`^${form}${END}`));
AFTER_VEST.push(
  new RegExp(`^in (?<count>${N}) equal (?<pace>annual|yearly) ${PIECES}${FIRST_YEAR}${STAY}?\\.?$`),
  new RegExp(`^(?<even>in equal (?:annual|yearly) ${PIECES}) ${OVER}${FIRST_YEAR}${STAY}?\\.?$`),
);
/** What can follow a "Vesting" heading as well. */
const LABELLED = [
  LENGTH,
  `${LENGTH},? ${HOW}`,
  `${LENGTH},? ${RATE}`,
  `${LENGTH}(?:: |, | - )${SPLIT}`,
].map((form) => new RegExp(`^${form}\\.?$`));
const THIRDS = new RegExp(
  `^(?<third>(?:one|a|1)[- /](?:third|3))(?: of (?:the|your|these) (?:rsus|shares|units|grant|award))? (?:vests?|will vest|vesting) ${EACH_YEAR}${STAY}?\\.?$`,
);
const NAMED = new RegExp(
  `^(?<before>.*?) (?:follows?|has|have|with|on) (?:a|an) (?<n>${N})[- ](?<unit>year|month) vesting (?:schedule|period)${END}`,
);
const IN_BRACKETS = new RegExp(
  `^(?<before>[a-z ]+) \\((?<n>${N})[- ](?<unit>year) (?:vest|vesting)\\):? \\$?[\\d,]+$`,
);

/** Words that say what's granted, and nothing about when or on what terms. */
const PLAIN_WORDS = new Set(
  "a addition all also an are as at award awarded be common company equity for get give given grant granted granting hire in is it new of offer offered our receive restricted rsu rsus share shares stock that the these they this to total unit units us valued value we we'll we're which will with worth you you'll your".split(
    " ",
  ),
);
/** Whether the words before the schedule are about the whole grant, and not a part of it. */
function isWholeGrant(given: string): boolean {
  const before = given
    .replace(/^subject to (?:the )?approval (?:by|of) (?:the|our) board(?: of directors)?, /, "")
    .replace(/ under (?:the|our) (?:company's )?(?:20\d\d )?[a-z' -]+ plan\b/, "")
    .replace(/ ?\("?(?:the )?"?rsus"?\)/, "");
  const amounts = before.match(/\$? ?\d[\d,.]*[km]?\b/g) ?? [];
  const inDollars = amounts.filter((a) => a.startsWith("$")).length;
  if (inDollars > 1 || amounts.length - inDollars > 1) return false;
  // "1,000 RSUs vest" and "of the RSUs, 1,000 vest" may be some of a bigger grant.
  if (/^(?:\$? ?\d|of\b)|\bof which\b/.test(before)) return false;
  const words = before.replace(/\$? ?\d[\d,.]*[km]?\b/g, " ").match(/[^\s,.:;()*•·-]+/g) ?? [];
  return words.every((word) => PLAIN_WORDS.has(word));
}

const numberIn = (text = "") => NUMBERS.indexOf(text.split(" ")[0] ?? "") + 1 || parseInt(text, 10);

const simplify = (text: string) =>
  text
    .toLowerCase()
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/’/g, "'")
    .replace(/\s+/g, " ")
    .replace(/^[-•*·▪● ]+/, "")
    .trim();

function readStatement(text: string, isUnderHeading: boolean): Omit<Plain, "text"> | null {
  const plain = simplify(text);
  const label = plain.match(
    /^(?:(?:rsus?|equity|stock) )?vesting(?: schedule| period)?(?: ?[:-] | )(.*)$/,
  )?.[1];
  const labelled = isUnderHeading ? plain : label;
  const [, before = "", after = ""] = plain.match(/^(.*?)\b(?:vests?|vesting) (.*)$/) ?? [];
  // "60% vest after one year and 40% after two years" starts with the first percent.
  const [, sooner = "", first = "", rest = ""] =
    plain.match(/^(.*?)\b(\d[\d.]* ?%|\d[\d.]* percent) (?:vests?|vesting|will vest) (.*)$/) ?? [];
  const [, held = "", share = "", yearly = ""] =
    plain.match(new RegExp(`^(.*?)\\b(${SHARE}) (?:vests?|vesting) (.*)$`)) ?? [];
  const find = (text: string, forms: RegExp[]) =>
    forms.map((form) => text.match(form)).find(Boolean);
  const match =
    (labelled != null && find(labelled, [...LABELLED, ...AFTER_VEST])) ||
    plain.match(THIRDS) ||
    [NAMED, IN_BRACKETS]
      .map((form) => plain.match(form))
      .find((m) => m && isWholeGrant(m.groups?.before ?? "")) ||
    (before && isWholeGrant(before) && find(after, AFTER_VEST)) ||
    (sooner && isWholeGrant(sooner) && find(`${first} ${rest}`, AFTER_VEST)) ||
    (held && isWholeGrant(held) && find(`${share} ${yearly}`, AFTER_VEST));
  if (!match) return null;

  const { n, unit, even, count, pace, parts, often, times, rate, split, dated, third } =
    match.groups ?? {};
  // "Three (4) years" isn't plain.
  for (const said of [n, count, parts, times]) {
    const inBrackets = said?.match(/\((\d+)\)/)?.[1];
    if (inBrackets && Number(inBrackets) !== numberIn(said)) return null;
  }
  const inYear = (each = "") => ({ monthly: 12, quarterly: 4 })[each] ?? 1;
  const percents = split
    ? [...split.matchAll(/\d+(?:\.\d+)?/g)].map(Number)
    : dated
      ? inOrder(dated)
      : null;
  if (dated && !percents) return null;
  /** Every way it says how long, which all have to agree. */
  const lengths = [
    n && numberIn(n) / (unit === "month" ? 12 : 1),
    count && numberIn(count) / inYear(pace),
    parts && numberIn(parts),
    times && numberIn(times) / inYear(often),
    rate && yearsAt(rate),
    third && 3,
    percents?.length,
  ].filter((length) => length != null && length !== "");
  if (new Set(lengths).size !== 1) return null;
  const years = GRANT_YEARS.find((y) => Number(y) === lengths[0]);
  // Four years is read elsewhere. One year is mostly a wait, so it has to be what the grant arrives over.
  if (!years || years === USUAL_YEARS) return null;
  if (years === "1" && !count && !times && !/\b(?:over|across) /.test(plain)) return null;
  if (percents && !isWhole(percents)) return null;
  const isEven = even || count || parts || times || rate || third;
  return { years, yearly: percents ?? (isEven ? "even" : null) };
}

const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth"];
/** The percent beside each year, or null when the years aren't 1, 2, 3 and so on. */
function inOrder(dated: string): number[] | null {
  const each = [...dated.matchAll(new RegExp(`(${PERCENT})(?: vests?| vesting)? (${WHEN})`, "g"))];
  const isInOrder = each.every(([, , when = ""], i) => {
    const ordinal = ORDINALS.findIndex((o) => new RegExp(`\\b${o}\\b`).test(when)) + 1;
    const number = when.match(new RegExp(`\\byear (${N})|\\b(${N}) years?\\b`));
    return (ordinal || numberIn(number?.[1] ?? number?.[2])) === i + 1;
  });
  return isInOrder ? each.map(([, percent = ""]) => parseFloat(percent)) : null;
}
/** How many years a share of the grant each year takes. */
function yearsAt(rate: string): number {
  if (/%|percent/.test(rate)) return 100 / parseFloat(rate);
  if (/half|2$/.test(rate)) return 2;
  return (
    { third: 3, "3": 3, fifth: 5, "5": 5, sixth: 6, "6": 6 }[rate.split(/[- /]/)[1] ?? ""] ?? 0
  );
}

const HEADING = /^\W*vesting(?: schedule| period)?\W*$/;
/** Anything about the grant itself, or shares in general. */
const STOCK =
  /\b(?:rsus?|stocks?|shares?|equity|grant\w*|awards?|units?|options?|vest\w*|unvested|tranches?|ownership)\b/;
/** Numbers, dates and shares of a whole, in figures or words. */
const TIMING =
  /\d|%|\b(?:years?|yearly|annual\w*|months?|monthly|quarter\w*|weeks?|days?|decades?|anniversar\w+|percent|half|halves|thirds?|fourths?|fifths?|sixths?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|eighteen|twenty|thirty|cliff|first|second|seventh|eighth|january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|autumn|fall|winter)\b/;
/** Kinds of pay and terms a letter has besides stock. Their sentences can hold any date or percent. */
const OTHER_TOPIC =
  /\b(?:salary|base pay|will be paid|offer of employment|form i-9|confidentiality|overtime|phone allowance|paid leave|bonus|401 ?\(?k\)?|sign-?on|signing|health|medical|dental|vision|insurance|hsa|vacation|pto|paid time off|holidays?|sick|parental leave|start date|first day|at-will|at will|(?:offer|letter) (?:valid|expires|is open|is valid|remains open)|expires|accept|sign and return|background check|orientation|relocation|commut\w+|stipend|paychecks?|payroll|paid (?:semi-?monthly|bi-?weekly|weekly|monthly|twice)|hours|full-time|office|hybrid|remote|report to|reporting to|references)\b/;
/** Points at something said elsewhere, or limits it. It could be the grant. */
const POINTS =
  "this|that|these|those|it|its|they|them|their|everything|anything|nothing|none|all|any|most|some|rest|remainder|remaining|balance|portion|part|schedules?|arriv\\w+|deliver\\w*|releas\\w+|settle\\w*|unlock\\w*|waits?|waiting|delay\\w*|until|unless|except\\w*|however|but|instead|although|though|lump|loaded|exten\\w+|clock";
const POINTS_BACK = new RegExp(`\\b(?:${POINTS})\\b`);
/** With nothing to say what a sentence is about, even these could be about the grant. */
const COULD_POINT = new RegExp(
  `\\b(?:${POINTS}|both|each|receiv\\w+|earn\\w*|pay ?outs?|only|not|no|never|later|then|once|after|before|end|ends|stay|must|count\\w*|begin\\w*)\\b`,
);
const DATE =
  "(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day, )?(?:january|february|march|april|may|june|july|august|september|october|november|december) \\d{1,2}(?:, 20\\d\\d)?";
const PLAN_TERMS =
  "(?:(?:the|your|this|these|all) )?(?:rsus?|grant|award|equity|equity award|units|restricted stock units)(?: grant| award)? (?:is|are|will be)";
/** Whole sentences many letters have, that change nothing about when a grant arrives. */
const USUAL = [
  `please (?:sign|reply|respond|accept|let us know|sign and return .{0,30})(?: by| no later than| on or before) ${DATE}`,
  `(?:we|i) (?:hope|look forward) to (?:see|seeing) you on ${DATE}`,
  `(?:we would|we'd) like you to start(?: on)? ${DATE}`,
  `we hope you can start on ${DATE}`,
  `the offer (?:remains|is|will remain) (?:open|valid|good) (?:until|through) ${DATE}`,
  // What's left of "expires at 5:00 p.m. Pacific on December 18".
  `(?:pacific|mountain|central|eastern)(?: time)?(?: on)? ${DATE}`,
  "(?:dear|hi|hello) [a-z'-]+(?: [a-z'-]+)?[,:]?",
  "(?:congratulations|welcome(?: aboard| to the team)?|talk soon)",
  "it was (?:great|good|nice|a pleasure) (?:speaking|talking|meeting) with you(?: this week| today| yesterday)?",
  "thank you for (?:taking the time to meet with us|your time|your interest)",
  "(?:we|i) look forward to (?:working with you|having you (?:on|join) (?:the|our) team|hearing from you)",
  "please let (?:me|us) know if you have any questions",
  "(?:the key terms are:?|here are the details:?|item detail|compensation|benefits|retirement|other terms|next steps|contingencies):?",
  "(?:your )?employment (?:is|will be) at[- ]will(?:, meaning(?: that)?|, so| and) (?:either (?:you or the company|party) may end it|may be ended by either party) at any time(?:,? with or without (?:cause|notice))?",
  "nothing in the offer creates a contract of employment(?: for any fixed term)?",
  "performance and pay are reviewed (?:every|each) (?:year|spring|fall)",
  "if you (?:resign|leave) within (?:12|twelve|24|twenty-four) months, you agree to repay the full amount",
  "(?:equity|stock) plan:? 20\\d\\d [a-z -]+ plan",
  // Under a plan, on terms given somewhere else.
  `${PLAN_TERMS} (?:subject to|governed by|made under|granted under) (?:the )?(?:terms (?:and conditions )?of )?(?:the|our) (?:20\\d\\d )?[a-z' -]*\\b(?:plan|agreement)(?: and (?:the|your|an|our) [a-z' -]*\\bagreement)?`,
  `${PLAN_TERMS} subject to (?:the )?approval (?:by|of) (?:the|our) board(?: of directors)?`,
  // Leaving ends any grant.
  "vesting is subject to (?:your )?continued (?:employment|service)",
  "(?:any )?(?:unvested (?:rsus|units|shares)|units that have not vested when you leave) (?:are|will be) forfeited(?: (?:if|when) (?:you leave|your employment ends)(?: for any reason)?)?",
  "shares will be withheld to cover taxes as units vest",
].map((form) => new RegExp(`^${form}[.!]?$`));
const isUsual = (statement: string) => {
  const text = named(simplify(statement));
  return USUAL.some((form) => form.test(text));
};
const named = (text: string) =>
  text.replace(/\b(?:this|the) (?:offer|letter|position|role|job)\b/g, "the offer");

/** A row or sentence that names the job. It can't hold anything that could be about when. */
const JOB =
  /^(?:position|role|title|job title|prepared for|department|location|company|questions|offer summary|offer terms)\b|\boffer you the offer of\b/;
const SIGN_OFF =
  /^(?:sincerely|(?:kind |best |warm )?regards|best|warmly|thanks|thank you|cheers),?$/;
/** A person's or a company's name, which a letter has at the top and under its sign-off. */
const NAME = /^[A-Z][\w'’.-]*(?:,? (?:[A-Z][\w'’.-]*|&|and|of)){0,5},?$/;

/** Whether a sentence is sure to change nothing about when the grant arrives. When we can't tell, it might. */
function isApart(statement: string, at: number, statements: string[]): boolean {
  if (isUsual(statement)) return true;
  const text = named(simplify(statement))
    // Not a part of the grant, or its schedule.
    .replace(/\btake part in\b|\b(?:hybrid|remote|work|full-time) schedule\b/g, "office")
    // Amounts, and "a year" beside a salary, say nothing about when.
    .replace(/\$ ?\d[\d,.]*[km]?\b(?: ?\/ ?(?:yr|year)| (?:per|a) year)?/g, " ");
  // A match in a 401(k) vests too.
  const isMatch =
    /\b401 ?\(?k/.test(text) && !STOCK.test(text.replace(/\b(?:fully )?vest\w*/g, " "));
  if (STOCK.test(text) && !isMatch) return isWholeGrant(simplify(statement));
  if (OTHER_TOPIC.test(text)) return !POINTS_BACK.test(text);
  if (TIMING.test(text) || COULD_POINT.test(text)) return false;
  // Anything we can't place could be about the grant, such as "Or longer."
  const isSigned = statements
    .slice(Math.max(0, at - 3), at)
    .some((s) => SIGN_OFF.test(simplify(s)));
  return JOB.test(text) || SIGN_OFF.test(text) || (NAME.test(statement) && (at < 2 || isSigned));
}

/**
 * The schedule of a grant that doesn't take four years. Only when one statement gives it in plain words, and every
 * other one is sure to be about something else.
 */
export function plainVesting(vesting: string[], statements: string[]): Plain | null {
  const isHeading = (s = "") => HEADING.test(simplify(s));
  const [text, ...more] = vesting.filter((s) => !isHeading(s) && !isUsual(s));
  if (!text || more.length) return null;
  const at = statements.indexOf(text);
  if (!statements.every((s, i) => i === at || isHeading(s) || isApart(s, i, statements)))
    return null;
  const found = readStatement(text, isHeading(statements[at - 1]));
  return found && { text, ...found };
}
