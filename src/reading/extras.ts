import { DATE_RANGE } from "../homepage/dates";
import type { IsoDate } from "../model/pay";
import { excerpt, type Finding } from "./found";

// The start date, the employer's 401(k) match and the stock purchase plan in an offer letter. Each is read only from a
// wording known here, with nothing left over, and any other sentence about it that could change it leaves it blank.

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
/** The dates in some words. Null for one that doesn't exist or isn't the weekday it says. */
function datesIn(text: string): { date: IsoDate | null; from: number; to: number }[] {
  return [...text.matchAll(DATE)].map((m) => {
    const [all, weekday, m1, d1, y1, d2, m2, y2, m3, d3, y3, y4, m4, d4] = m;
    const year = Number(y1 ?? y2 ?? y3 ?? y4);
    const month = m1 ? at(m1) : m2 ? at(m2) : Number(m3 ?? m4);
    const day = Number(d1 ?? d2 ?? d3 ?? d4);
    const date = new Date(Date.UTC(year, month - 1, day));
    const isReal =
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day &&
      (!weekday || DAYS[date.getUTCDay()] === weekday.slice(0, 3).toLowerCase());
    const iso = isReal ? date.toISOString().slice(0, 10) : null;
    const isUsable = iso && iso >= DATE_RANGE.min && iso <= DATE_RANGE.max;
    return { date: isUsable ? iso : null, from: m.index, to: m.index + all.length };
  });
}

const EXPECTED = "(?:(?:anticipated|expected|planned|scheduled|agreed|official) )?";
/** What comes right before the date. */
const STARTS = new RegExp(
  [
    `^\\W*(?:your )?${EXPECTED}(?:employment |job |hire )?(?:start date|start|first day(?: of (?:work|employment))?|date of hire|hire date)(?: (?:is|will be))?\\W{0,4}$`,
    `\\b(?:your|the) ${EXPECTED}(?:employment )?(?:start date|first day(?: (?:of (?:work|employment)|with us|here|at [A-Z][\\w&' -]{1,40}))?)(?: (?:with us|in this role|for this (?:role|position)|at [A-Z][\\w&' -]{1,40}))?,? (?:is|will be|is set for|is scheduled for)(?: on)? $`,
    `\\byour employment(?: with (?:us|the company|[A-Z][\\w&' -]{1,40}))? (?:will (?:begin|start|commence)|begins|starts|commences)(?: on)? $`,
    `\\b(?:you will|you'll|you would|you'd|you) (?:be )?(?:start|begin|starting|beginning|join us|joining us)(?: (?:work|working|employment|with us|your (?:new )?(?:role|job|position|employment)|in this role))?(?: on)? $`,
    `\\bwe (?:look forward to|are excited to|can't wait to) (?:welcoming you|welcome you|having you (?:start|join us)|seeing you)(?: on)? $`,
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

function startIn(statements: string[]): Finding[] {
  const found: Finding[] = [];
  const doubt = (why: string) => found.push({ id: "start", why });
  for (const [i, raw] of statements.entries()) {
    const s = raw.replace(/’/g, "'");
    const before = (statements[i - 1] ?? "").replace(/’/g, "'");
    const dates = datesIn(s);
    // A date alone under its label.
    const isUnder = !!dates.length && dates[0]?.from === 0 && STARTS.test(`${before} `);
    const mine = dates.filter((d) => isUnder || STARTS.test(s.slice(0, d.from)));
    const [first] = mine;
    if (first) {
      const rest = s.slice(0, first.from).replace(/\bmay\b/g, " ") + s.slice(first.to);
      if (!first.date) doubt("The date doesn’t look right.");
      else if (dates.length > 1 || COULD_MOVE.test(rest)) doubt("It may not be the final date.");
      else
        found.push({
          id: "start",
          value: spelled(first.date),
          start: first.date,
          answers: {},
          words: excerpt(isUnder ? `${statements[i - 1]} ${raw}` : raw),
        });
    } else if (OF_START.test(s) && COULD_MOVE.test(s) && !ABOUT_OFFER.test(s))
      doubt("It may not be the final date.");
    else if (
      /^\W*(?:your )?(?:\w+ )?start date\b/i.test(s) &&
      !ABOUT_OFFER.test(s) &&
      // The date can be on the next line.
      datesIn(statements[i + 1] ?? "")[0]?.from !== 0
    )
      doubt("It doesn’t give a full date.");
  }
  const isFound = found.some((f) => "value" in f);
  if (isFound && statements.some((s) => OTHER_START.test(s)))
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

function matchIn(statements: string[]): Finding[] {
  const found: Finding[] = [];
  const doubt = (why: string) => found.push({ id: "match", why });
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
        doubt("It may not start right away.");
      continue;
    }
    if (/\bvest/i.test(s) && !/%.*%/.test(s) && !/\bup to\b/i.test(s)) continue;
    const steps = [...s.matchAll(FIRST_STEP)];
    const [step] = steps;
    if (!step) {
      if (/\d ?%|percent|\$|dollar|half/i.test(s))
        doubt("It doesn’t clearly say how much is added, and up to what.");
      else if (CHANGES_MATCH.test(s)) doubt("It may change, or not start right away.");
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
    if (steps.length > 1 || CHANGES_MATCH.test(left) || !isAll(words, AROUND_MATCH))
      doubt("We’re not sure what the words around it mean.");
    else {
      const more = next && {
        rate: rateOf(
          [...next].map((x) => x ?? ""),
          1,
        ),
        limit: Number(next[5]),
      };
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
const PLAN_LIMIT =
  /\b(?:contribute|set aside|put in|defer|use|with)? ?(?:(?:from|between) )?(?:\d{1,2} ?(?:%|percent)? ?(?:to|and|-|–) )?(?:up to )?\d{1,2} ?(?:%|percent) of (?:(?:your|eligible|base|gross|annual) )*(?:pay|salary|compensation|earnings)\b/gi;
const AROUND_PLAN = new Set(
  "a an the we our your you you'll you're will be is are and also in to of on with into as by for at it its can may company employer firm employee employees stock share shares purchase plan program espp eligible eligibility participate participation enroll enrollment buy purchase purchases common offer offers offered provide provides includes include including plus benefit benefits which that this lets allows allow let through payroll deductions paycheck paychecks contribute contributions up after-tax twice year each every six-month offering period periods lookback look-back feature opportunity join open health medical dental vision insurance paid time off pto 401 k match vacation days from day one first".split(
    " ",
  ),
);
const CHANGES_PLAN =
  /\b(?:after|until|once|if|when|unless|only|discretion\w*|might|chang\w*|decid\w*|suspend\w*|paus\w*|reduc\w*|depend\w*|levels?|tenure|not|no|maximum|as much as|previous\w*|last year|next year|launch\w*|planned|planning|hope|soon|consider\w*|propos\w*|currently closed|closed|ended|expected)\b/i;

function planIn(statements: string[]): Finding[] {
  const found: Finding[] = [];
  const doubt = (why: string) => found.push({ id: "stockPlan", why });
  for (const [i, raw] of statements.entries()) {
    const s = raw.replace(/’/g, "'");
    const isOf = OF_PLAN.test(s);
    // "It lets you buy shares at a 15% discount", after the sentence that names the plan.
    const follows =
      OF_PLAN.test(statements[i - 1] ?? "") &&
      /\bdiscount\b|\b(?:the plan|enroll\w*|participat\w*)\b/i.test(s);
    if (!isOf && !follows) continue;
    const said = [...s.matchAll(DISCOUNT)].map((m) => ({ m, n: Number(m[1] ?? m[2]) }));
    const priced = [...s.matchAll(AT_PRICE)].map((m) => ({ m, n: 100 - Number(m[1]) }));
    const all = [...said, ...priced];
    const [one] = all;
    if (!one) {
      if (CHANGES_PLAN.test(s)) doubt("It may change, or not start right away.");
      else if (/\bdiscount/i.test(s)) doubt("It doesn’t give the discount.");
      continue;
    }
    const left = `${s.slice(0, one.m.index)} ${s.slice(one.m.index + one.m[0].length)}`.replace(
      PLAN_LIMIT,
      " ",
    );
    const words = left.replace(/\b[A-Z][\w&'-]*(?: [A-Z][\w&'-]*)+/g, " ");
    if (
      all.length > 1 ||
      /\bup to\W*$/i.test(s.slice(0, one.m.index)) ||
      CHANGES_PLAN.test(left) ||
      !isAll(words, AROUND_PLAN)
    )
      doubt("We’re not sure what the words around it mean.");
    else
      found.push({
        id: "stockPlan",
        value: `${one.n}% off the share price`,
        answers: { planDiscount: one.n },
        words: excerpt(raw, one.m.index, one.m[0].length),
        ...(priced.length && { how: `Paying ${100 - one.n}% of the price is ${one.n}% off` }),
      });
  }
  return found;
}

// ---- Said elsewhere in the letter ----

const WHEN =
  /\b(?:after|until|once|when|unless|only|if|starts?|starting|begins?|beginning|opens?|resum\w*|restart\w*|stop\w*|suspend\w*|paus\w*|hold|closed|wait\w*|later|next(?! \d)|hope|plan to|depend\w*|chang\w*|review\w*|no longer|months?|(?<!\b(?:each|every|per|a) )years?)\b/i;
/** These say it's theirs right away. */
const AT_ONCE =
  /\b(?:from|on|starting|beginning|as of|effective|open from) (?:on )?(?:your |the )?(?:first day|day one|start date|date of hire|hire date)\b|\bimmediately\b|\bright away\b/gi;
const OF_MATCH =
  /\bmatch(?:es|ed|ing)?\b|\b(?:retirement|employer|company(?:'s)?|401 ?\(?k\)?) (?:\w+ )?contributions?\b|\bcontributions? to (?:the|your) (?:plan|401|retirement)/i;
const OF_BUYING =
  /\b(?:espp|(?:stock|share|purchase) (?:purchase )?(?:plan|program)|buy(?:ing)? (?:\w+ )?(?:stock|shares)|purchase (?:window|period))\b/i;
/** Nothing but pay may be theirs until this is over. */
const PROBATION = /\b(?:probation\w*|(?:introductory|trial|waiting|qualifying) period)\b/i;
const HEADS_A_WAIT = /\b(?:after|once|when|upon|following|until|if|later|complet\w*)\b.*:\W*$/i;
const OF_THE_DATE =
  /\b(?:by then|(?:that|this|the|another|a different|a new|a) (?:start(?: date)?|date|day))\b/i;
const ON_A_VISA = /\b(?:visa|petition|work permit|immigration)\b/i;

/** What another sentence puts in doubt, wherever it is. */
function elsewhere(statements: string[]): Finding[] {
  const found: Finding[] = [];
  const doubt = (id: Finding["id"], why: string) => found.push({ id, why });
  for (const raw of statements) {
    const s = raw.replace(/’/g, "'");
    if (PROBATION.test(s) || HEADS_A_WAIT.test(s)) {
      doubt("match", "It may not start right away.");
      doubt("stockPlan", "It may not start right away.");
    }
    if (!/\bvest/i.test(s)) {
      const isWaiting = WHEN.test(s.replace(AT_ONCE, " "));
      if (isWaiting && OF_MATCH.test(s) && !OTHER_MATCH.test(s))
        doubt("match", "It may change, or not start right away.");
      if (isWaiting && OF_BUYING.test(s))
        doubt("stockPlan", "It may change, or not start right away.");
    }
    const hasNote =
      datesIn(s).some((d) => s[d.to] === "*") && STARTS.test(s.slice(0, datesIn(s)[0]?.from));
    if (
      hasNote ||
      ON_A_VISA.test(s) ||
      (OF_THE_DATE.test(s) && COULD_MOVE.test(s) && !datesIn(s).length && !ABOUT_OFFER.test(s)) ||
      /\b(?:push|move|shift|delay|postpone)\w* (?:the|your|that|this) (?:start|date|day|first day)\b/i.test(
        s,
      ) ||
      /\b(?:date|day) that (?:works|suits)\b/i.test(s)
    )
      doubt("start", "It may not be the final date.");
  }
  return found;
}

/** Only what was found can be put in doubt, so a letter without a match says nothing about one. */
export const extrasIn = (statements: string[]): Finding[] => {
  const found = [...startIn(statements), ...matchIn(statements), ...planIn(statements)];
  return [
    ...found,
    ...elsewhere(statements).filter((d) => found.some((f) => f.id === d.id && "value" in f)),
  ];
};
