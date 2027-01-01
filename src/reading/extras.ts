import { DATE_RANGE } from "../homepage/dates";
import type { IsoDate } from "../model/pay";
import { isAside } from "./aside";
import { excerpt, type Finding, isFound } from "./found";
import { isBareDoubt } from "./later";

// The start date, the employer's 401(k) match and the stock purchase plan in an offer letter. Each is read only from a
// wording known here, with nothing left over, and any other sentence about it that could change it leaves it blank.

const NOT_KNOWN = "We’re not sure what the words around it mean.";
const NUMBER = "(\\d{1,3}(?:\\.\\d+)?) ?(?:%|percent)(?: \\(\\d{1,3}(?:\\.\\d+)?%\\))?";

const isAll = (text: string, known: Set<string>) =>
  !/[\d$%]/.test(text.replace(/\b401\b/g, "")) &&
  (text.match(/[A-Za-z][\w'-]*/g) ?? []).every((w) => known.has(w.toLowerCase()));

// ---- Start date ----

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const DAYS = "sun mon tue wed thu fri sat".split(" ");
const MONTH =
  "(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?";
const WEEKDAY =
  "(?:(Sun|Mon|Tues?|Wed(?:nes)?|Thu(?:rs?)?|Fri|Sat(?:ur)?)(?:day)?\\.?,? (?:the )?)?";
const DATE = new RegExp(
  `${WEEKDAY}(?:${MONTH} (\\d{1,2})(?:st|nd|rd|th)?,? (\\d{4})|(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MONTH},? (\\d{4})|(\\d{1,2})/(\\d{1,2})/(\\d{4})|(\\d{4})-(\\d{2})-(\\d{2}))(?!\\d)`,
  "gi",
);
const at = (word: string) => MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1;
const isoOf = (year: number, month: number, day: number) => {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? { iso: date.toISOString().slice(0, 10), weekday: DAYS[date.getUTCDay()] }
    : null;
};
/** Whether the letter writes 7/6 for June 7. Null when nothing in it says which way round it goes. */
type Order = "month first" | "day first" | null;
function orderIn(statements: string[]): Order {
  const orders = new Set<Order>();
  for (const [, weekday, , , , , , , a, b, y] of statements.flatMap((s) => [...s.matchAll(DATE)])) {
    const [first, second] = [Number(a), Number(b)];
    if (!a || first === second) continue;
    const day = weekday?.slice(0, 3).toLowerCase();
    const isMonthFirst = isoOf(Number(y), first, second);
    const isDayFirst = isoOf(Number(y), second, first);
    const fits = (d: typeof isMonthFirst) => !!d && (!day || d.weekday === day);
    if (fits(isMonthFirst) && !fits(isDayFirst)) orders.add("month first");
    if (fits(isDayFirst) && !fits(isMonthFirst)) orders.add("day first");
  }
  return orders.size === 1 ? ([...orders][0] ?? null) : null;
}
/** The dates in some words. Null for one that doesn't exist, isn't the weekday it says, or could be read two ways. */
function datesIn(
  text: string,
  order: Order,
): { date: IsoDate | null; from: number; to: number; isTwoWays: boolean }[] {
  return [...text.matchAll(DATE)].map((m) => {
    const [all, weekday, m1, d1, y1, d2, m2, y2, a, b, y3, y4, m4, d4] = m;
    const isSlashed = !!a;
    const isTwoWays = isSlashed && a !== b && Number(a) !== Number(b) && !order;
    const [month3, day3] = order === "day first" ? [b, a] : [a, b];
    const real = isoOf(
      Number(y1 ?? y2 ?? y3 ?? y4),
      m1 ? at(m1) : m2 ? at(m2) : Number(month3 ?? m4),
      Number(d1 ?? d2 ?? day3 ?? d4),
    );
    const isDay = !weekday || real?.weekday === weekday.slice(0, 3).toLowerCase();
    const isUsable =
      real && isDay && !isTwoWays && real.iso >= DATE_RANGE.min && real.iso <= DATE_RANGE.max;
    return {
      date: isUsable ? real.iso : null,
      from: m.index,
      to: m.index + all.length,
      isTwoWays,
    };
  });
}

const EXPECTED = "(?:(?:anticipated|expected|planned|scheduled|agreed|official) )?";
/** What comes right before the date. */
const STARTS = new RegExp(
  [
    `^\\W*(?:your )?${EXPECTED}(?:employment |job |hire )?(?:start date|start|first day(?: of (?:work|employment))?|date of hire|hire date)(?: (?:is|will be))?\\W{0,4}$`,
    `\\b(?:your|the) ${EXPECTED}(?:employment )?(?:start date|first day(?: (?:of (?:work|employment)|with us|here|at [A-Z][\\w&' -]{1,40}))?)(?: (?:with us|in this role|for this (?:role|position)|at [A-Z][\\w&' -]{1,40}))?,? (?:is|will be|would be|is set for|is scheduled for)(?: on(?: or (?:about|around))?)? $`,
    `\\byour employment(?: with (?:us|the company|[A-Z][\\w&' -]{1,40}))? (?:will (?:begin|start|commence)|begins|starts|commences)(?: on(?: or (?:about|around))?)? $`,
    `\\b(?:you will|you'll|you would|you'd|you) (?:be )?(?:start|begin|starting|beginning|join us|joining us)(?: (?:work|working|employment|with us|your (?:new )?(?:role|job|position|employment)|in this role))?(?: on(?: or (?:about|around))?)? $`,
    `\\b(?:we'd|we would) like you to (?:start|begin|join us)(?: (?:work|with us))? on $`,
    `\\bwe (?:look forward to|are excited to|can't wait to) (?:welcoming you|welcome you|having you (?:start|join us)|seeing you)(?: on(?: or (?:about|around))?)? $`,
  ].join("|"),
  "i",
);
const OF_START =
  /\bstart(?:ing)? date\b|\bfirst day\b|\bdate of hire\b|\bhire date\b|\byou(?:'ll| will|'d| would)? (?:be )?(?:start|begin|join|starting|beginning|joining)\b|\byour employment\b.{0,60}\b(?:begin|start|commence)s?\b/i;
/** The date could still be another one. */
const COULD_MOVE =
  /\b(?:flexib\w*|tentativ\w*|provisional\w*|proposed?|mov(?:e|es|ed|ing)|chang\w*|shift\w*|confirm\w*|depend\w*|clear(?:s|ed|ance)?|approx\w*|around|about|roughly|or|no later|at least|earliest|latest|later|earlier|sooner|push\w*|delay\w*|postpone\w*|defer\w*|different|another|other|alternat\w*|adjust\w*|tbd|to be (?:determined|agreed|set|decided)|if|unless|until|once|previous\w*|original\w*|instead|rather|between|subject to|contingent|conditional|provided|assuming|pending|whichever|prefer|not|n't|before|after|target|hope|week of|possible|may|might|could|would like|exact|last|current\w*)\b|~|\?/i;
/** The offer waits on something, not the date. */
const ABOUT_OFFER =
  /^\W*(?:this|the|your|our) (?:offer|employment)(?: letter)? (?:is|will be|remains) (?:contingent|conditional|conditioned|subject)\b|\b(?:benefits?|coverage|insurance|vest\w*|rsus?|shares?|grant|pto|vacation|bonus|repay|background check|drug|i-9|documents?|identification|orientation|laptop|equipment|sign this|sign and return)\b/i;
const OTHER_START =
  /\b(?:promot\w+|transferr?(?:ed|ing)?|rehired?|internal move|new role with(?:in)? us|current role)\b/i;

/** Which sentences gave each value, so the rest can be checked against it. */
type Own = Record<"start" | "match" | "stockPlan", Set<number>>;

function startIn(statements: string[], own: Own): Finding[] {
  const order = orderIn(statements);
  const found: Finding[] = [];
  const doubt = (why: string) => found.push({ id: "start", why });
  for (const [i, raw] of statements.entries()) {
    const s = raw.replace(/’/g, "'");
    const before = (statements[i - 1] ?? "").replace(/’/g, "'");
    const dates = datesIn(s, order);
    // A date alone under its label.
    const isUnder = !!dates.length && dates[0]?.from === 0 && STARTS.test(`${before} `);
    const mine = dates.filter((d) => isUnder || STARTS.test(s.slice(0, d.from)));
    const [first] = mine;
    if (first) {
      const rest =
        s
          .slice(0, first.from)
          .replace(/\bmay\b|\bwould like(?= you to \w+(?: \w+){0,2} on $)/gi, " ") +
        s.slice(first.to);
      own.start.add(i);
      if (isUnder) own.start.add(i - 1);
      if (first.isTwoWays) doubt("It could be read as two different dates.");
      else if (!first.date) doubt("The date doesn’t look right.");
      else if (dates.length > 1) doubt("It may not be the final date.");
      else {
        if (COULD_MOVE.test(rest) || /\bwe (?:anticipate|expect)\b/i.test(rest))
          found.push({ id: "start", check: "It may not be the final date." });
        found.push({
          id: "start",
          value: spelled(first.date),
          start: first.date,
          answers: {},
          words: excerpt(isUnder ? `${statements[i - 1]} ${raw}` : raw),
        });
      }
    } else if (OF_START.test(s) && COULD_MOVE.test(s) && !ABOUT_OFFER.test(s))
      if (dates.length)
        // Another date in it could be the one that holds.
        doubt("It may not be the final date.");
      else found.push({ id: "start", check: "It may not be the final date.", line: excerpt(raw) });
    else if (
      /^\W*(?:your )?(?:\w+ )?start date\b/i.test(s) &&
      !ABOUT_OFFER.test(s) &&
      // The date can be on the next line.
      datesIn(statements[i + 1] ?? "", order)[0]?.from !== 0 &&
      // Or this is a heading, with a sentence under it.
      !(/^\W*(?:your )?start date\W*$/i.test(s) && OF_START.test(statements[i + 1] ?? ""))
    )
      doubt("It doesn’t give a full date.");
  }
  if (found.some(isFound) && statements.some((s) => OTHER_START.test(s)))
    doubt("You may work there already, so this may not be when you started.");
  // Said only when there's a date to doubt, or a line for one.
  return found;
}
const spelled = (date: IsoDate) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

// ---- 401(k) match ----

const PAY =
  "(?:(?:your|the|an employee's|each employee's|of|annual|base|eligible|gross|yearly|regular|earned) )*(?:salary|pay|compensation|earnings|wages)";
const TO_PLAN =
  "(?: (?:to|into|in) (?:(?:the|your|our|a) )?(?:401\\(k\\)|retirement)(?: (?:plan|account))?)?";
const PUT_IN = `(?:(?:of|on) )?(?:(?:your|the|all|any|employee|own|elective|pre-tax|401\\(k\\)|salary) )*(?:contributions?|deferrals?|(?:what|money|amount|dollars?) (?:that )?you (?:contribute|put in|save|defer))${TO_PLAN}`;
const THAT_YOU = `(?: (?:that )?you (?:contribute|put in|save|defer|set aside)${TO_PLAN})?`;
/** How much of each dollar is added. */
const RATE = `(?:${NUMBER}|(dollar[- ]for[- ]dollar)|(half)|(\\d{1,3}) cents (?:for|on|of|per) (?:each|every|the) dollar${THAT_YOU})`;
const FIRST_STEP = new RegExp(
  `${RATE}(?: match(?:ing)?)?(?: ${PUT_IN})?,? (?:of |on )?(?:up to|the first|your first|for the first|on the first) (?:the first )?${NUMBER}(?: (?:of|in) ${PAY})?${THAT_YOU}`,
  "gi",
);
const NEXT_STEP = new RegExp(
  `^,? ?(?:and|plus|then|and then|followed by) (?:then )?(?:another )?${RATE} (?:of |on |up to )?(?:the |your )?next ${NUMBER}(?: (?:of|in) ${PAY})?${THAT_YOU}`,
  "i",
);
const OF_RETIREMENT = /\b401 ?\(?k\)?|\bretirement (?:plan|savings)\b|\bsafe harbor\b/i;
const MATCHES = /\bmatch(?:es|ed|ing)?\b/i;
/** Money that's matched for something else. */
const OTHER_MATCH =
  /\b(?:charit\w+|donat\w+|gifts?|nonprofits?|volunteer\w*|student loans?|hsa|health savings|good match|great match|perfect match|match for|background)\b/i;
/** Words that change nothing when they're around a match. */
const AROUND_MATCH = new Set(
  "a an the we we'll will our your you you'll and also in to is are be of on with into as by for at it its company employer firm offer offers offered provide provides includes include including plus currently plan plans retirement savings 401 k 401k traditional roth contribution contributions contribute employee employees match matches matching matched benefits benefit eligible participate enroll part full pay paycheck period each every year annual annually summary package which that this comes come generous health medical dental vision insurance paid time off pto days vacation holidays life disability make makes get can through from day one first immediately safe harbor vested fully 100 every payroll".split(
    " ",
  ),
);
const CHANGES_MATCH =
  /\b(?:after|until|once|if|when|unless|only|discretion\w*|may|might|subject to change|decid\w*|review\w*|suspend\w*|paus\w*|resum\w*|reduc\w*|chang\w*|increas\w*|years? of service|months|depend\w*|levels?|tenure|tiers?|additional|another|extra|instead|not|no|maximum|cap\w*|profit|future|previous\w*|last year|this year|next year|new|estimated?|between|to \d)\b/i;

const rateOf = (m: string[], from: number) =>
  m[from] ? Number(m[from]) : m[from + 1] ? 100 : m[from + 2] ? 50 : Number(m[from + 3]);

function matchIn(statements: string[], own: Own): Finding[] {
  const found: Finding[] = [];
  const doubt = (why: string) => found.push({ id: "match", why });
  const check = (why: string, line: string) =>
    found.push({ id: "match", check: why, line: excerpt(line) });
  const isWithin = (i: number) =>
    OF_RETIREMENT.test(statements[i] ?? "") ||
    (MATCHES.test(statements[i] ?? "") && OF_RETIREMENT.test(statements[i - 1] ?? ""));
  if (statements.some((s) => /\b403 ?\(?b\)?|\b457\b|\bSIMPLE IRA\b/.test(s))) return found;
  for (const [i, raw] of statements.entries()) {
    const s = raw.replace(/’/g, "'");
    if (!isWithin(i) && !(MATCHES.test(s) && !OTHER_MATCH.test(s) && /%|percent|dollar/i.test(s)))
      continue;
    if (!MATCHES.test(s) && !/\b(?:employer|company) contribut/i.test(s)) {
      // "Eligible after 90 days" is when the match starts too.
      if (
        /\b(?:after|until|once|months|days)\b/i.test(s) &&
        /\b(?:eligible|enroll|join|participate)\b/i.test(s)
      )
        check("It may not start right away.", raw);
      continue;
    }
    if (/\bvest/i.test(s) && !/%.*%/.test(s) && !/\bup to\b/i.test(s)) continue;
    const steps = [...s.matchAll(FIRST_STEP)];
    const [step] = steps;
    if (!step) {
      if (/\d ?%|percent|\$|dollar|half/i.test(s))
        doubt("It doesn’t clearly say how much is added, and up to what.");
      else if (CHANGES_MATCH.test(s)) check("It may change, or not start right away.", raw);
      continue;
    }
    const rate = rateOf(
      [...step].map((x) => x ?? ""),
      1,
    );
    const limit = Number(step[5]);
    const tail = s.slice(step.index + step[0].length);
    const next = tail.match(NEXT_STEP);
    const left = `${s.slice(0, step.index)} ${next ? tail.slice(next[0].length) : tail}`;
    const words = left
      .replace(/\b[A-Z][\w&'-]*(?: [A-Z][\w&'-]*)+/g, " ")
      .replace(
        /\b\d+ (?:days|holidays|weeks) (?:of )?(?:pto|vacation|paid time off|holidays?)?/gi,
        " ",
      );
    if (steps.length > 1) doubt("It shows more than one, and we can’t tell which is right.");
    else {
      if (CHANGES_MATCH.test(left))
        found.push({ id: "match", check: "It may change, or not start right away." });
      else if (!isAll(words, AROUND_MATCH)) found.push({ id: "match", check: NOT_KNOWN });
      const more = next && {
        rate: rateOf(
          [...next].map((x) => x ?? ""),
          1,
        ),
        limit: Number(next[5]),
      };
      own.match.add(i);
      found.push({
        id: "match",
        value: `${rate}% up to ${limit}% of salary${more ? `, then ${more.rate}% of the next ${more.limit}%` : ""}`,
        answers: {
          match: rate,
          matchLimit: limit,
          matchUnit: "percent",
          ...(more
            ? { isNextMatchOpen: true, nextMatch: more.rate, nextMatchLimit: more.limit }
            : { isNextMatchOpen: false, nextMatch: null, nextMatchLimit: null }),
        },
        words: excerpt(raw, step.index, step[0].length),
      });
    }
  }
  return found;
}

// ---- Stock purchase plan ----

const OF_PLAN = /\bespp\b|\b(?:stock|share) purchase (?:plan|program)\b/i;
const PRICE =
  "(?:(?:the|our|its|company|fair|current|closing|lower|market|stock|share|common|a) )*(?:price|value|stock|shares)";
const DISCOUNT = new RegExp(
  [
    `(?:at )?(?:a |an )?${NUMBER} (?:discount|off)(?: (?:on|from|to|off|of) ${PRICE})?`,
    `(?:at )?(?:a )?discount of ${NUMBER}(?: (?:on|from|to|off) ${PRICE})?`,
  ].join("|"),
  "gi",
);
const AT_PRICE = new RegExp(`(?:at|for) (8[5-9]|9\\d)(?: ?%| percent) of ${PRICE}`, "gi");
/** What someone may put in, which is theirs to choose. */
const PAY_LIMIT =
  /\b(?:contribute|set aside|put in|defer|use|with)? ?(?:(?:from|between) )?(?:\d{1,2} ?(?:%|percent)? ?(?:to|and|-|–) )?(?:up to )?\d{1,2} ?(?:%|percent) of (?:(?:your|eligible|base|gross|annual) )*(?:pay|salary|compensation|earnings)\b/gi;
const STOCK_LIMIT =
  /\bup to \$ ?\d[\d,]* (?:worth )?(?:of|in) (?:(?:our|company|common) )*(?:stock|shares)\b(?: (?:a|per|each|every|in any|in a) (?:calendar )?year\b)?/gi;
const PLAN_LIMIT = new RegExp(`${PAY_LIMIT.source}|${STOCK_LIMIT.source}`, "gi");
const AROUND_PLAN = new Set(
  "a an the we our your you you'll you're will be is are and also in to of on with into as by for at it its can may company employer firm employee employees stock share shares purchase plan program espp eligible eligibility participate participation enroll enrollment buy purchase purchases common offer offers offered provide provides includes include including plus benefit benefits which that this lets allows allow let through payroll deductions paycheck paychecks contribute contributions up after-tax twice year each every six-month offering period periods lookback look-back feature opportunity join open health medical dental vision insurance paid time off pto 401 k match vacation days has have from day one first".split(
    " ",
  ),
);
const CHANGES_PLAN =
  /\b(?:after|until|once|if|when|unless|only|discretion\w*|might|chang\w*|decid\w*|suspend\w*|paus\w*|reduc\w*|depend\w*|levels?|tenure|not|no|maximum|as much as|previous\w*|last year|next year|launch\w*|planned|planning|hope|soon|consider\w*|propos\w*|currently closed|closed|ended|expected)\b/i;

/** The company's name, or the plan's. */
const withoutLongNames = (s: string) => s.replace(/\b[A-Z][\w&'-]*(?: [A-Z][\w&'-]*)+/g, " ");
/** "It lets you buy shares at a 15% discount", after the sentence that names the plan. */
const isUnderPlan = (s: string, before = "") =>
  OF_PLAN.test(before) && /\bdiscount\b|\b(?:the plan|enroll\w*|participat\w*)\b/i.test(s);

const OF_A_GRANT = /\b(?:rsus?|restricted|grant\w*|award\w*|equity|units?|vest\w*|options?)\b/i;
/** Stock someone buys. "The shares" or "your shares" could be the grant's, so they aren't here. */
const STOCK_BOUGHT =
  /\b(?:buy|purchase) (?:(?:our|its|the company's|company|employer|common) )*(?:stock|shares?)\b/gi;
/** "Buy up to $25,000 of company stock a year", or "ESPP: up to". On its own, the stock could be given to them. */
const LIMIT_BOUGHT =
  /\b(?:buy|purchase|(?:espp|(?:stock|share) purchase (?:plan|program))\)?:) up to \$ ?\d[\d,]* (?:worth )?(?:of|in) (?:(?:our|company|common) )*(?:stock|shares)\b(?: (?:a|per|each|every|in any|in a) (?:calendar )?year\b)?/gi;
/** "Larkspur Kite Works offers". "Half has" isn't a name, so only what a company does counts. */
const OPENING_NAME =
  /^\W*(?:(?!(?:Subject|To|Upon|On|With|Without|Before|During|While|Pending|Provided|Depending|Assuming|Half|All|Any|Some|Most|None|Nothing|Everything|Neither|Either|Both|Each|Rest|Remainder|Part|Instead|Otherwise|Permitting|Approved|Approval)\b)[A-Z][\w&'-]* ){1,5}(?=(?:also )?(?:offers|provides|has|includes|lets)\b)/;
/** "The Larkspur Kite Works Employee Stock Purchase Plan". */
const NAME_OF_PLAN =
  /\b([Tt]he|[Oo]ur) (?:(?!(?:And|Or|Plus|With)\b)[A-Z][\w&'-]* ){1,5}(?=(?:Employee )?(?:Stock|Share) Purchase (?:Plan|Program)\b|ESPP\b)/g;
/** "The plan, which offers", where the word can only be about the plan. */
const PLAN_THAT = /\b(espp|plan|program),? (?:that|which)\b/gi;
/** "It", said of something before. */
const POINTS = /\b(?:it|its|this|that|which)\b/i;
/** What only a purchase plan has, straight after a sentence about one: "It includes a six-month lookback." */
const MORE_OF_PLAN =
  /^\W*(?:(?:it|this)\b.*\b(?:lookback|look-back|offering periods?|payroll deductions|(?:open|available) to|perks?)\b|(?:the )?offering periods?\b|(?:the )?(?:next )?purchase (?:price|dates?|periods?)\b|purchases\b)/i;
const DAY =
  /\b(?:january|february|march|april|may|june|july|august|september|october|november|december) \d{1,2}\b/gi;
const IN_MORE_OF_PLAN = new Set([
  ...AROUND_PLAN,
  ..."all every available popular perk full-time two six twelve price date dates next set happen happens made months".split(
    " ",
  ),
]);
/**
 * Which sentences are only about a stock purchase plan, so they say nothing of a grant. Every word has to be one we
 * know, and any stock in it has to be stock they buy. "You buy it" could be about the grant.
 */
export function planOnlyIn(statements: string[]): Set<number> {
  const only = new Set<number>();
  for (const [i, raw] of statements.entries()) {
    const s = raw.replace(/’/g, "'");
    const isMore = only.has(i - 1) && MORE_OF_PLAN.test(s);
    if (!isMore && !OF_PLAN.test(s) && !isUnderPlan(s, statements[i - 1])) continue;
    const left = s
      .replace(DISCOUNT, " ")
      .replace(AT_PRICE, " ")
      .replace(LIMIT_BOUGHT, "buy stock")
      .replace(PAY_LIMIT, " ")
      .replace(/\bdiscount\b/gi, " ")
      .replace(PLAN_THAT, "$1");
    const other = left
      .replace(/\b(?:employee )?(?:stock|share) purchase (?:plan|program)\b/gi, " ")
      .replace(STOCK_BOUGHT, " ")
      // Straight after a sentence about the plan, an opening "it" is the plan.
      .replace(only.has(i - 1) ? /^\W*(?:it|this)\b/i : /^$/, " ");
    if (
      !OF_A_GRANT.test(s) &&
      !/\b(?:stock|shares?)\b/i.test(other) &&
      !POINTS.test(other) &&
      !CHANGES_PLAN.test(left) &&
      // Names go last, so a word that matters still counts inside one, as in "Your Stock".
      isAll(
        left
          .replace(OPENING_NAME, " ")
          .replace(NAME_OF_PLAN, "$1 ")
          .replace(isMore ? DAY : /^$/, " "),
        isMore ? IN_MORE_OF_PLAN : AROUND_PLAN,
      )
    )
      only.add(i);
  }
  return only;
}

function planIn(statements: string[], own: Own): Finding[] {
  const found: Finding[] = [];
  const doubt = (why: string) => found.push({ id: "stockPlan", why });
  const LATER = "It may change, or not start right away.";
  for (const [i, raw] of statements.entries()) {
    const s = raw.replace(/’/g, "'");
    const isOf = OF_PLAN.test(s);
    if (!isOf && !isUnderPlan(s, statements[i - 1])) continue;
    const said = [...s.matchAll(DISCOUNT)].map((m) => ({ m, n: Number(m[1] ?? m[2]) }));
    const priced = [...s.matchAll(AT_PRICE)].map((m) => ({ m, n: 100 - Number(m[1]) }));
    const all = [...said, ...priced];
    const [one] = all;
    if (!one) {
      if (CHANGES_PLAN.test(s)) found.push({ id: "stockPlan", check: LATER, line: excerpt(raw) });
      else if (/\bdiscount/i.test(s)) doubt("It doesn’t give the discount.");
      continue;
    }
    const left = `${s.slice(0, one.m.index)} ${s.slice(one.m.index + one.m[0].length)}`.replace(
      PLAN_LIMIT,
      " ",
    );
    const words = withoutLongNames(left);
    if (all.length > 1) doubt("It shows more than one, and we can’t tell which is right.");
    else if (/\bup to\W*$/i.test(s.slice(0, one.m.index)))
      doubt("It gives the most you could get, not what to expect.");
    else {
      if (CHANGES_PLAN.test(left)) found.push({ id: "stockPlan", check: LATER });
      else if (!isAll(words, AROUND_PLAN)) found.push({ id: "stockPlan", check: NOT_KNOWN });
      own.stockPlan.add(i);
      found.push({
        id: "stockPlan",
        value: `${one.n}% off the share price`,
        answers: { planDiscount: one.n },
        words: excerpt(raw, one.m.index, one.m[0].length),
        ...(priced.length && { how: `Paying ${100 - one.n}% of the price is ${one.n}% off` }),
      });
    }
  }
  return found;
}

// ---- Said elsewhere in the letter ----
// A list of what could change a value always misses some. So every other sentence about it has to be one we know changes
// nothing, down to each word.

const wordsOf = (text: string) => text.split(" ");
/** Ways to say when, where the day itself isn't in question: "bring your passport on your first day". */
const A_TIME =
  /\b(?:on|from|by|before|after|until|at|since|starting|beginning|effective|following|as of|prior to|ahead of|eligible|entry:?|(?:within )?(?:\w+ )?(?:days?|weeks?|months?|years?) (?:of|after|from|before)|(?:first|second|third|each) anniversary of) (?:on )?(?:your |the )?(?:(?:start(?:ing)?|commencement|report|hire) date|date of hire|first day(?: of (?:work|employment))?|day one)\b|\b(?:when|once|before|after|until|as soon as) you (?:start|begin|join|arrive)(?: with us| us)?\b|^\W*(?:start date|date of hire|hire date|first day)\W*$/gi;
const OF_START_DAY =
  /\b(?:(?:your|the|a|an|this|that|our|new|another|different|any) (?:\w+ )?(?:start|date|day|arrival)|start(?:ing)? date|first day|date of hire|hire date|by then|you(?:'ll| will| would|'d| can| may| could)? (?:be )?(?:start|begin|starting|beginning)|your (?:employment|job|role|work) (?:\w+ )?(?:start|begin|commence)s?)\b/i;
/** In a sentence about a benefit, "that day" is when the benefit is theirs. */
const OF_START_DATE =
  /\b(?:start(?:ing)? date|first day|date of hire|hire date|your (?:start|employment))\b/i;
/** The day could move, whatever the sentence is about. */
const MOVES =
  /\b(?:postpon\w*|delay\w*|reschedul\w*|slip\w*|(?:will|may|might|could|would|has|have|been|be) shift(?:ed)?|push(?:ed|ing)? (?:\w+ ){0,3}(?:back|out)|visa|petition|work permit|immigration|(?:date|day) that (?:works|suits))\b/i;
const OF_ANY_DATE =
  /\b(?:dates?|start|begin|first day)\b.*\b(?:mov(?:e|es|ed|ing)|chang\w*|depend\w*|later|earlier|confirm\w*|tentative\w*|flexib\w*|assum\w*)\b|\b(?:mov(?:e|es|ed|ing)|chang\w*|depend\w*|later|earlier|confirm\w*|assum\w*)\b.*\b(?:dates?|start|begin|first day)\b/i;
/** "You may be placed in the July group": a month with no day, in a sentence about nothing else we know. */
const ANOTHER_MONTH = new RegExp(`\\b(?!May\\b)${MONTH}(?! ?\\d)(?=\\W|$)`);
const OF_ANOTHER_THING =
  /\b(?:vest\w*|bonus\w*|review\w*|raise|pay|paid|salary|rsus?|grants?|shares?|stock|plans?|match\w*|contribut\w*|benefits?|insurance|coverage|holidays?|vacation|leave|closed|retreat|party|picnic|sign|offer|budget|fiscal)\b/i;
const AROUND_START = new Set(
  wordsOf(
    "a an the we we're we'll i i'm look looking forward to see seeing meet meeting welcome welcoming you your on of at in and with for is will be can't wait excited excitement great first day start starting date team here us everyone whole job new employment work",
  ),
);

const OF_MATCH =
  /\bmatch(?:es|ed|ing)?\b|\bretirement\b|\b401\b|\b(?:employer|company(?:'s)?|plan) (?:\w+ )?contributions?\b|\bcontributions? to (?:the|your) plan\b/i;
const OF_BUYING =
  /\b(?:espp|(?:stock|share|purchase) (?:purchase )?(?:plan|program)s?|employee stock|buy(?:ing)? (?:\w+ )?(?:stock|shares)|purchase (?:window|period|date)s?|offering periods?|enrollment (?:window|period)s?)\b/i;
/** Named together: "both programs", "these benefits", "the plans above". */
const OF_BENEFITS =
  /\b(?:both|neither|each|every|no|its|of|these|those|all|any|some|our|the|your|other|full|company|employee) (?:\w+ )?(?:programs?|plans?|benefits?|perks?|package|extras)\b|\bbenefits?\b/i;
/** Another kind of benefit, which says nothing about these. */
const OF_OTHERS =
  /\b(?:health|medical|dental|vision|insurance|life|disability|wellness|relocation|severance|pto|vacation|leave|bonus|commission|rsus?|equity|pet|parental|tuition|training|floor|project|business)\b/i;
/** Jobs whose benefits are often not everyone's. */
const LESS_THAN_REGULAR =
  /\b(?:fixed|limited)[- ]term\b|\bshort[- ]term (?:role|job|position|contract|assignment|employees?|staff)\b|\b(?:temporary|seasonal|interns?|internship|contractor|part[- ]time|per[- ]diem|on[- ]call|temp)\b|\bprobation\w*|\b(?:introductory|trial|waiting|qualifying) period\b/i;
const HEADS_A_WAIT =
  /\b(?:after|once|when|upon|following|until|if|later|complet\w*|eventually|future|next)\b.*:\W*$/i;
const AROUND_BENEFITS = new Set([
  ...AROUND_MATCH,
  ...AROUND_PLAN,
  ...wordsOf(
    "these those both all program programs benefits summary guide enclosed attached details detail more information see find describes described describe explains covers overview document documents separate separately sheet page portal website online hr human resources team contact questions question ask help happy walk through during orientation receive get send have has had save saving use open available hire hired upon active brief key generous part same access take taking advantage put money paychecks team member staff new use co dollars arrive about session first-day way simple easy list listed following also we're i i'll account automatically enrolled enrolling set choose right away starting start starts begin begins effective immediately yours own always keep vest vests vesting vested great competitive comprehensive excellent full-time regular administered managed run provider packet welcome email link there here among",
  ),
]);
const AROUND_VESTING = new Set([
  ...AROUND_BENEFITS,
  ...wordsOf("over after two three four five six years schedule graded cliff equal service"),
]);

const OF_LETTER =
  /\b(?:(?:this|the|your|our) (?:\w+ )?(?:offer|letter)|these terms|(?:the|all|any|everything|described|listed|shown|stated|details|terms|items|numbers|figures) (?:of )?(?:the )?above|everything (?:in|here)|(?:these|the) (?:\w+ )?(?:figures|numbers|terms))\b/i;
/** Asks them to sign, or to ask, and says nothing about the terms. */
const ASKS =
  /^\W*(?:(?:to accept|if you|once you|when you)[^,]*, )?(?:please|kindly)(?: \w+)? (?:sign|countersign|return|review|read|send|reply|contact|call|email|let|keep|initial|date)\b|\bquestions?\b/i;
const SAYS_A_CHANGE =
  /\b(?:chang\w*|final\w*|until|pending|supersed\w*|correct\w*|revis\w*|replac\w*|updat\w*|adjust\w*|amend\w*|draft|estimat\w*|not|n't|may|might|error|mistake|wrong|instead|ignore|disregard|unless|except|exclud\w*|void|withdraw\w*)\b/i;
/** Said of "it" or "both" straight after a value: "The company may cancel both." */
const MAY_NOT_LAST =
  /\b(?:cancel\w*|chang\w*|withdr\w*|end|drop|stop|reduc\w*|(?:expect|hope|plan|aim) to|confirm\w*|depend\w*|approv\w*)\b/i;
const AROUND_LETTER = new Set(
  wordsOf(
    "a an the this that these those our your you you'll we we're we'd we'll i i'm i'd me my us it is are be been being was will would can to of in on at by for from with and or as if until after upon please sign signed signing signature return returning copy below letter offer offers offered terms accept accepted accepting acceptance agree agreed agreeing formally formal confirm confirms confirming indicate by enclosed attached contingent conditional conditioned subject background check checks reference references drug screen screening test verification verify verifying eligibility eligible legal right proof identity employment work united states u.s form i-9 required law federal successful successfully satisfactory satisfactorily complete completing completion passing results standard usual routine customary confidentiality proprietary information inventions agreement expires expire expiring valid open good stands remains deadline date days day week weeks business end close five seven ten three two questions question call email write contact reach know let any happy glad pleased delighted thrilled excited hope hopes look forward hearing extend extending make making at-will at will means either party you time reason notice cause without not contract guarantee summarizes summary sets outlines describes reflects contains covers position role job title join joining team company welcome details full here entire supersedes replaces prior previous discussions conversations understanding written oral intend intended create term period any specific response reply have hear back soon sincerely regards best thank thanks congratulations behalf writing writing put together outlined discussed spoke conversation interview interviews interviewing great everyone meeting main key part office happy these electronically link sent send sending desk front mail address hand separately courier follows along review reviewed comfortable meets one two both copies governed laws state delaware generous location depends physical pre-employment motor vehicle driving clean record records exam numbers lead sets annual salary each per our call spoken as countersign kindly initial page pages original receipt received noon p.m a.m midnight decide decision made has had there here's following pleasure gives good firm rewards payroll people recruiter recruiting department",
  ),
);
const ONLY_HOPED =
  /\b(?:hop\w*|want\w*|aim\w*|expect\w*|try\w*|plan(?:ned|ning)?|think\w*|could|would|if|propos\w*|target\w*|rough\w*|discuss\w*)\b/i;
/** "Here's the package:" and "As promised, here is a recap of the offer from Bellwether Maps:". */
const INTRODUCES =
  /^\W*(?:[\w ]{1,20}, )?(?:here(?:'s| is| are)|below (?:is|are)|these are) [^.;:$%\d]{1,80}:\W*$/i;
/** Dates and names say nothing here about whether the terms hold. */
const withoutNames = (s: string) =>
  s
    .replace(/\$ ?\d[\d,.]*[km]?\b/gi, " ")
    .replace(DATE, " ")
    .replace(
      new RegExp(
        `\\b(?:${MONTH} \\d{1,2}(?:st|nd|rd|th)?|(?:${DAYS.join("|")})[a-z]*day)\\b`,
        "gi",
      ),
      " ",
    )
    .replace(/(?<=[a-z,&] )(?!I\b)[A-Z][\w&'.-]*/g, " ")
    .replace(/\b\d{1,2}(?::\d\d)? ?(?:[ap]\.?m\b\.?)?/gi, " ");
const isKnown = (text: string, known: Set<string>) =>
  isAll(text.replace(/[^\w\s$%'.&-]/g, " ").replace(/\.(?=\s|$)/g, " "), known);

/** Values that something else in the letter could change. */
function elsewhere(statements: string[], own: Own): Finding[] {
  const found: Finding[] = [];
  const IDS = ["start", "match", "stockPlan"] as const;
  const marked = new Set(
    IDS.filter((id) => [...own[id]].some((n) => /[\w)%]\*/.test(statements[n] ?? ""))),
  );
  for (const [i, raw] of statements.entries()) {
    const s = raw.replace(/’/g, "'").trim();
    if (
      INTRODUCES.test(s) &&
      !SAYS_A_CHANGE.test(s) &&
      !ONLY_HOPED.test(s) &&
      !HEADS_A_WAIT.test(s)
    )
      continue;
    const check = (id: keyof Own) =>
      found.push({ id, check: "This could change it.", line: excerpt(raw) });
    const isNote = /^\*+(?=[\w(])/.test(s);
    // A note is about what has the mark, or could be about anything.
    const notes = (id: keyof Own) => isNote && (!marked.size || marked.has(id));
    const follows = (id: keyof Own) =>
      own[id].has(i - 1) &&
      !isAside(s) &&
      !OF_LETTER.test(s) &&
      (isBareDoubt(s) ||
        /^\W*(?:it|they|this|that|these|those|both|which|subject to|pending|contingent|conditional|provided|only|unless|but)\b/i.test(
          s,
        ) ||
        (/\b(?:it|them|this|these|those|both)\b/i.test(s) &&
          MAY_NOT_LAST.test(s) &&
          !/\bat[- ]will\b|\bend (?:it|this) at any time\b/i.test(s)));
    const isAbout = (id: keyof Own, about: RegExp) =>
      !own[id].has(i) && (about.test(s) || follows(id));

    const isVesting = /\bvest/i.test(s);
    const plain = s
      .replace(A_TIME, " ")
      .replace(/^\W*(?:\d{1,2}|[a-z])[.)] /i, " ")
      .replace(
        /\benroll\w*(?: you)? at \d{1,2} ?(?:%|percent)(?: of (?:your )?(?:pay|salary))?/gi,
        " ",
      );
    const isHarmless = isKnown(
      (isVesting ? plain.replace(/\b\d{1,3} ?(?:%|percent)/gi, " ") : plain).replace(
        /(?<=[a-z,&] )(?<!\b(?:in|for|outside|near|to) )(?!(?:I|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b)[A-Z][\w&'.-]*/g,
        " ",
      ),
      isVesting ? AROUND_VESTING : AROUND_BENEFITS,
    );

    // Start date.
    const isOnBenefits = OF_MATCH.test(s) || OF_BUYING.test(s);
    const rest = s.replace(A_TIME, " ").replace(/\bno later than\b/gi, " by ");
    if (
      MOVES.test(s) ||
      (ANOTHER_MONTH.test(s) && !OF_ANOTHER_THING.test(s)) ||
      notes("start") ||
      (own.start.has(i) && marked.has("start")) ||
      (!own.start.has(i) &&
        !/\bvest/i.test(s) &&
        (OF_ANY_DATE.test(rest) ||
          (isAbout("start", isOnBenefits ? OF_START_DATE : OF_START_DAY) &&
            (OF_START_DAY.test(rest) || follows("start")) &&
            !isHarmless &&
            !isKnown(rest, AROUND_START) &&
            !isKnown(withoutNames(rest), AROUND_LETTER))))
    )
      check("start");

    // Match and purchase plan.
    const isShared = LESS_THAN_REGULAR.test(s) || HEADS_A_WAIT.test(s);
    const isGeneral =
      OF_BENEFITS.test(s) && !isOnBenefits && !OF_OTHERS.test(s) && !isHarmless && !isAside(s);
    if (
      isShared ||
      (!own.match.has(i) &&
        (isGeneral ||
          (isAbout("match", OF_MATCH) &&
            !isHarmless &&
            !OTHER_MATCH.test(s) &&
            !own.stockPlan.has(i))))
    )
      check("match");
    if (
      isShared ||
      (!own.stockPlan.has(i) &&
        (isGeneral || (isAbout("stockPlan", OF_BUYING) && !isHarmless && !own.match.has(i))))
    )
      check("stockPlan");

    // The letter as a whole.
    const isAsking = ASKS.test(s) && !SAYS_A_CHANGE.test(s);
    if (
      OF_LETTER.test(s) &&
      !isAsking &&
      !isKnown(withoutNames(s.replace(A_TIME, " ")), AROUND_LETTER)
    )
      for (const id of IDS) if (!own[id].has(i)) check(id);
    for (const id of ["match", "stockPlan"] as const)
      if (notes(id) || (own[id].has(i) && marked.has(id))) check(id);
  }
  return found;
}

/** Plans in other countries, which work in other ways. */
const NOT_401K = /\b(?:RRSP|TFSA|superannuation|KiwiSaver|provident fund|pension)\b/i;

/** Only what was found can be put in doubt, so a letter without a match says nothing about one. */
export function extrasIn(statements: string[]): Finding[] {
  const own: Own = { start: new Set(), match: new Set(), stockPlan: new Set() };
  const found = [
    ...startIn(statements, own),
    ...matchIn(statements, own),
    ...planIn(statements, own),
  ];
  const doubts: Finding[] = elsewhere(statements, own);
  if (statements.some((s) => NOT_401K.test(s)))
    doubts.push({ id: "match", why: "It may not be a 401(k) in the US." });
  return [...found, ...doubts.filter((d) => found.some((f) => f.id === d.id && isFound(f)))];
}
