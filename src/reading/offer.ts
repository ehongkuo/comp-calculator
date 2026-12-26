import { dollars } from "../flow/words";
import { STATES } from "../model/states";
import { excerpt, type Finding, type Id, type Reading, settle } from "./found";
import { type Line, statementsOf } from "./lines";
import { statesIn } from "./places";

// An offer letter is sentences. Each amount belongs to the kind of pay named right beside it, in the same sentence,
// and an amount that could belong to two is left alone.

type Kind = "salary" | "bonus" | "signOn" | "stock" | "options" | "other";
/** First match wins, so "sign-on bonus" isn't a bonus and "stock options" aren't stock. */
const KINDS: [Kind, RegExp][] = [
  ["signOn", /\b(?:sign(?:ing)?[- ]?on|signing|joining)(?:[- ](?:bonus|cash|payment|award))?\b/gi],
  [
    "other",
    /\b(?:retention|referral|relocation|spot|severance|commission)s?(?: (?:bonus|pay|assistance))?\b|\b(?:401 ?\(?k\)?|match(?:es|ing)?|stipend|insurance|benefits|purchase plan|espp|reimburse\w*|allowance)/gi,
  ],
  // What a share is worth isn't what the grant is worth.
  [
    "other",
    /\b(?:(?:share|stock|market|strike|exercise|grant|preferred) price|market value|valuation)\b/gi,
  ],
  [
    "options",
    /\b(?:stock |share )?options?\b(?= to purchase| to buy| grant| award| at | with |s?\b)|\b(?:isos?|nsos?)\b/gi,
  ],
  [
    "stock",
    /\brestricted (?:stock|share) (?:units?|awards?)\b(?: \(?["']?rsus?["']?\)?)?|\brsus?\b|\b(?:equity|stock|share)(?: (?:grant|award|value))?\b/gi,
  ],
  ["bonus", /\b(?:bonus(?:es)?|incentive(?: (?:compensation|plan|target|pay))?)\b/gi],
  ["salary", /\b(?:salary|base pay|base compensation|base rate|base)\b/gi],
];

type Mention = { kind: Kind; from: number; to: number };
function mentionsIn(text: string): Mention[] {
  const found: Mention[] = [];
  for (const [kind, pattern] of KINDS)
    for (const m of text.matchAll(pattern)) {
      const [from, to] = [m.index, m.index + m[0].length];
      if (found.some((f) => from < f.to && to > f.from)) continue;
      // "15% of your base salary" is about the bonus. So is "bonus of 15%, based on salary".
      const isMeasure =
        kind === "salary" && /(?:%|percent)\)? of (?:\S+ ){0,3}$/i.test(text.slice(0, from));
      if (!isMeasure) found.push({ kind, from, to });
    }
  return found.sort((a, b) => a.from - b.from);
}

type Unit = "dollars" | "percent" | "shares";
type Amount = {
  unit: Unit;
  n: number;
  from: number;
  to: number;
  kind: Kind | null;
  /** Another amount sits between this one and what it's about. */
  isLater: boolean;
  /** "Up to" or "maximum", which isn't what they'll get. */
  isMost: boolean;
  before: string;
  after: string;
};
const AMOUNT =
  /(?<![A-Z\d.,])(?:US)?\$ ?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?(?: ?(k|m|thousand|million)\b)?(?![\d,]*\d)|(?<![\d.,$])(\d{1,3}(?:\.\d{1,3})?) ?(?:%|percent\b)|(?<![\d.,$])(\d{1,3}(?:,\d{3})+|\d+)(?= (?:\w+ ){0,2}?(?:shares|units|rsus?|restricted (?:stock|share))\b)/gi;
const OTHER_MONEY = /^ ?(?:CAD|AUD|NZD|SGD|HKD|C\$)/;
/** Words that tie an amount to the kind of pay after it, as in "a $25,000 one-time signing bonus". */
const TIES =
  /^[ (]*(?:(?:in|of|worth|a|an|as|the|your|one-time|target|annual|yearly|annualized|gross|cash|total|value|new|hire|initial|usd|per|year|performance|discretionary|base|starting|shares|company|common|granted|form|our)[ -]+)*$/i;

function amountsIn(text: string): Amount[] {
  const mentions = mentionsIn(text);
  const found: Amount[] = [];
  for (const m of text.matchAll(AMOUNT)) {
    const [all, whole, part = "", letter = "", percent, shares] = m;
    const [from, to] = [m.index, m.index + all.length];
    const after = text.slice(to, to + 60);
    if (OTHER_MONEY.test(after)) continue;
    const times = { k: 1e3, t: 1e3, m: 1e6 }[letter[0]?.toLowerCase() ?? ""] ?? 1;
    const n = percent
      ? Number(percent)
      : Number(`${(whole ?? shares ?? "").replaceAll(",", "")}${part}`) * times;
    const next = mentions.find((k) => k.from >= to);
    const last = mentions.findLast((k) => k.to <= from);
    const isTied = next && TIES.test(text.slice(to, next.from));
    const isLater = !isTied && !!last && found.some((a) => a.from >= last.to);
    const before = text.slice(Math.max(0, from - 40), from);
    found.push({
      unit: percent ? "percent" : shares ? "shares" : "dollars",
      n,
      from,
      to,
      kind: (isTied ? next.kind : last?.kind) ?? null,
      isLater,
      isMost:
        /\b(?:up to|maximum(?: of)?|max(?: of)?|as much as|no more than|cap(?:ped)? (?:of|at))[^\d]{0,12}$/i.test(
          before,
        ),
      before,
      after,
    });
  }
  return found;
}

const YEARLY =
  /^[ (,]*(?:usd )?(?:on an )?(?:gross )?(?:(?:per|a|each) (?:year|annum)|\/ ?(?:yr|year)|annual|yearly|p\.a\.)/i;
const MONTHLY = /^[ (,]*(?:usd )?(?:(?:per|a|each) month|\/ ?(?:mo|month)|monthly)/i;
/** Right after the amount. "$168,000, paid semi-monthly" only says when it's paid. */
const OTHER_PERIOD =
  /^[ (]*(?:usd )?(?:(?:per|a|an|each|every) (?:hour|day|week|pay|semi|bi|two)|\/ ?(?:hr|hour|wk|week)|hourly|weekly|bi-?weekly|semi-?monthly)/i;

const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
/** How many years stock takes to arrive, wherever the letter says so. */
function vestingYears(statements: string[]): number[] {
  return statements
    .filter((s) => /\bvest/i.test(s))
    .flatMap((s) =>
      [
        ...s.matchAll(
          /\b(?:over|period of|across) (?:\w+ ){0,4}?(\w+)(?: \(\d+\))?[- ](year|month|quarter)s?\b/gi,
        ),
      ].map(
        ([, n = "", unit = ""]) =>
          (NUMBERS[n.toLowerCase()] ?? Number(n)) /
          ({ month: 12, quarter: 4 }[unit.toLowerCase()] ?? 1),
      ),
    )
    .filter((n) => n > 0);
}

export function readOffer(lines: Line[]): Reading {
  const statements = statementsOf(lines);
  const findings: Finding[] = [];
  const doubt = (id: Id, why: string) => findings.push({ id, why });
  const years = vestingYears(statements);
  // "Four years", or the rest of four after the first.
  const isFourYears =
    years.length > 0 && Math.max(...years) === 4 && years.every((n) => n === 4 || n === 3);

  for (const text of statements) {
    const amounts = amountsIn(text);
    const quote = (a: Amount) => excerpt(text, a.from, a.to - a.from);
    const of = (kind: Kind) => amounts.filter((a) => a.kind === kind);

    for (const a of of("salary")) {
      if (a.unit !== "dollars") continue;
      const isRaise = /increase|raise/i.test(a.before);
      const isYearly = YEARLY.test(a.after) || /annual|yearly|per year/i.test(a.before);
      if (a.isMost || isRaise) doubt("salary", "It doesn’t give one plain amount.");
      else if (OTHER_PERIOD.test(a.after)) {
        if (/^\W*(?:usd )?(?:(?:per|an|each) hour|\/ ?h|hourly)/i.test(a.after))
          doubt("salary", "It’s paid by the hour, and we don’t know how many hours.");
      } else if (MONTHLY.test(a.after))
        findings.push({
          id: "salary",
          value: dollars(a.n * 12),
          answers: { salary: a.n * 12 },
          words: quote(a),
          how: `${dollars(a.n)} × 12 months`,
        });
      else if (isYearly || (!a.isLater && a.n >= 20_000))
        findings.push({
          id: "salary",
          value: dollars(a.n),
          answers: { salary: a.n },
          words: quote(a),
          ...(!isYearly && { how: "Read as a yearly amount" }),
        });
    }

    const bonuses = of("bonus").filter((a) => a.unit !== "shares");
    const hasPercent = bonuses.some((a) => a.unit === "percent");
    for (const [i, a] of bonuses.entries()) {
      const isPercent = a.unit === "percent";
      // "10%, up to 20%" is 10%. "10% of salary ($18,000)" is the percent.
      if ((i > 0 && a.isMost) || (hasPercent && !isPercent)) continue;
      if (a.isMost) doubt("bonus", "It gives the most you could get, not what to expect.");
      else if (
        /quarter|month|half|semi|one[- ]time/i.test(text.slice(Math.max(0, a.from - 60), a.to + 20))
      )
        doubt("bonus", "It isn’t clearly a yearly amount.");
      else
        findings.push({
          id: "bonus",
          value: isPercent ? `${a.n}% of salary` : dollars(a.n),
          answers: { bonus: a.n, bonusUnit: isPercent ? "percent" : "dollars" },
          words: quote(a),
        });
    }

    for (const a of of("signOn")) {
      if (a.unit !== "dollars") continue;
      if (a.isMost) doubt("signOn", "It gives the most you could get, not what to expect.");
      else
        findings.push({
          id: "signOn",
          value: dollars(a.n),
          answers: { signOn: a.n },
          words: quote(a),
        });
    }

    if (of("options").some((a) => a.unit !== "percent"))
      doubt("stock", "It’s for stock options, which this page doesn’t handle yet.");
    // A price for each share isn't the grant.
    const grants = of("stock").filter(
      (a) => a.unit !== "percent" && !/^ ?(?:per|a|\/|each) ?(?:share|unit|rsu)/i.test(a.after),
    );
    const hasDollars = grants.some((a) => a.unit === "dollars");
    for (const a of grants) {
      // Dollars settle the grant when it gives both. The shares are worked out from them.
      if (hasDollars && a.unit === "shares") continue;
      const nearby = `${a.before.slice(-25)} ${a.after.slice(0, 30)}`;
      if (a.isMost) doubt("stock", "It gives the most you could get, not what to expect.");
      else if (/annual|per year|each year|every year|a year|yearly|refresh/i.test(nearby))
        doubt("stock", "It may be for one year, and we need the total.");
      else if (years.length && !isFourYears)
        doubt("stock", "It doesn’t arrive over 4 years, which is all this page handles so far.");
      else
        findings.push({
          id: "stock",
          value: a.unit === "shares" ? `${a.n.toLocaleString("en-US")} shares` : dollars(a.n),
          answers: { stock: a.n, stockUnit: a.unit === "shares" ? "shares" : "dollars" },
          words: quote(a),
        });
    }

    if (/\bvest/i.test(text)) {
      const vesting = vestingIn(text, isFourYears);
      if (vesting) findings.push(vesting);
    }

    if (isWorkplace(text)) {
      const states = statesIn(text);
      if (states.length > 1) doubt("state", "It shows more than one state.");
      for (const state of states)
        findings.push({
          id: "state",
          value: STATES[state] ?? state,
          answers: { state },
          words: excerpt(text),
        });
    }
  }
  return settle(findings, ["salary", "state"]);
}

const isWorkplace = (text: string) =>
  !/\blaws?\b|govern|arbitrat|court|venue|headquarter|incorporated/i.test(text) &&
  (/^\W*(?:(?:primary |your )?(?:work|office|job|position)? ?location|work state|office)\s*:?\s/i.test(
    text,
  ) ||
    (/\b(?:you|your|position|role)\b/i.test(text) &&
      /\b(?:based|located|work(?:ing)? (?:from|in|at|out)|report to|office)\b/i.test(text)));

function vestingIn(text: string, isFourYears: boolean): Finding | null {
  const percents = [...text.matchAll(/(\d{1,3}(?:\.\d+)?) ?(?:%|percent)/gi)].map(([, n]) =>
    Number(n),
  );
  const words = excerpt(text, Math.max(0, text.search(/\d ?%|\bvest/i)));
  const found = (vesting: "even" | "later" | "front", value: string): Finding => ({
    id: "vesting",
    value,
    answers: { vesting },
    words,
  });
  const all = percents.join();
  if (all === "5,15,40,40") return found("later", "More later: 5%, 15%, 40% and 40%");
  if (all === "40,30,20,10") return found("front", "More up front: 40%, 30%, 20% and 10%");
  const isEven =
    all === "25,25,25,25" ||
    (isFourYears &&
      percents.every((p) => [25, 75, 6.25, 2.08, 2.083, 2.0833].includes(p)) &&
      (/\bequal(?:ly)?\b/i.test(text) ||
        /\b(?:25 ?%|one[- ]fourth|one[- ]quarter|1\/4)[^.]*\b(?:anniversary|each year|every year|per year|annually)/i.test(
          text,
        )));
  if (isEven) return found("even", "Same amount each year");
  return percents.length
    ? { id: "vesting", why: "We don’t have a match for this schedule." }
    : null;
}
