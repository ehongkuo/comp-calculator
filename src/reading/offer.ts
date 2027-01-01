import { dollars } from "../flow/words";
import { USUAL_YEARS } from "../homepage/answers";
import { STATES } from "../model/states";
import { extrasIn, planOnlyIn } from "./extras";
import { excerpt, type Finding, type Id, isFound, type Reading, settle, unusable } from "./found";
import { GIVER, GRANT_REASON, timingOf } from "./grant";
import { laterOf, type Pay } from "./later";
import { type Line, statementsOf } from "./lines";
import { hasOtherMoney, NOT_US } from "./money";
import { isOnly, startOfEnd } from "./only";
import { CODE, statesIn } from "./places";
import {
  isAboutSomeoneElse,
  isAbroad,
  isOff,
  isPayLater,
  isStockYearly,
  isWaiting,
  mayAllChange,
} from "./standing";
import { hasOddYear } from "./year";

// An offer letter is sentences. Each amount belongs to the kind of pay named right beside it, in the same sentence,
// and an amount that could belong to two is left alone.

type Kind = "salary" | "bonus" | "signOn" | "stock" | "options" | "other";
/** First match wins, so "sign-on bonus" isn't a bonus and "stock options" aren't stock. */
const KINDS: [Kind, RegExp][] = [
  [
    "signOn",
    /\b(?:sign(?:ing)?[- ]?on|signing|joining|(?:hiring|welcome)(?= bonus))(?:[- ](?:bonus|cash|payment|award))?\b/gi,
  ],
  [
    "other",
    /\b(?:retention|referral|relocation|spot|severance|commission)s?(?: (?:bonus|pay|assistance))?\b|\b(?:401 ?\(?k\)?|match(?:es|ing)?|stipend|insurance|benefits|purchase plan|espp|reimburse\w*|allowance)/gi,
  ],
  [
    "other",
    /\b(?:total|on-target|overall|combined)(?: \w+){0,3}? (?:compensation|earnings|pay|package)\b|\bote\b/gi,
  ],
  // How many arrive depends on results.
  [
    "other",
    /\bperformance(?:[- ]based)? (?:(?:restricted )?(?:stock|share)s?|rsus?|units?)(?: (?:units?|awards?|grants?))?\b|\bpsus?\b/gi,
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
  [
    "bonus",
    /(?<!\bbonus )\btarget (?:is|will be)(?= (?:[a-z-]{3,12} percent \()?\d+(?:\.\d+)? ?(?:%|percent)\)? of (?:your )?(?:annual |base |eligible )*(?:salary|pay|earnings)\b)|\b(?:bonus(?:es)?|incentive(?: (?:compensation|plan|target|pay))?)\b/gi,
  ],
  ["salary", /\b(?:salary|base (?:pay|compensation|rate|wages?)|base)\b/gi],
  // "You'll earn $120,000 a year" names no kind of pay, but it can only be one.
  [
    "salary",
    /\b(?:annual(?:ized)?|yearly|starting|fixed) (?:pay|wages?|rate of pay)\b|(?:\b(?:your|the) |^\W*)pay(?: is| will be|:)?(?= \$)|\b(?:job|role|position) pays(?= \$)|\b(?:(?:will|you'll|to) (?:be paid|earn)|(?:we will|we'll|the (?:company|firm) will) pay you)(?= (?:[a-z -]{3,70} \()?\$ ?[\d,]+(?:\.\d\d)?k?\)?(?: per (?:year|annum)| (?:a|each) year| annually|\/(?:yr|year))\W*(?:$|in \d+ equal|paid|payable|less|before|gross|plus|with|and a\b))/gi,
  ],
];

/** Named without "salary", so it could be everything they're paid. */
const COULD_BE_ALL =
  /\b(?:includ\w+|inclusive|compris\w+|consist\w*|made up|combin\w+|total|package|all-in|(?:in|of) (?:\w+ )?(?:rsus?|stock|equity|commissions?))\b/i;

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
  /** One end of a range, a rough figure or one of several payments. */
  isPartial: boolean;
  /** Only a rough figure, as in "about $120,000". */
  isRough: boolean;
  /** What leads up to it is all words we know, so it's plainly theirs, whatever follows. */
  isTheirs: boolean;
  /** So is what comes right after, so there's nothing we could have misread. */
  isPlain: boolean;
  before: string;
  after: string;
};
const AMOUNT =
  /(?:(?<![A-Z\d.,])(?:US)?\$ ?|\bUSD ?\$?|(?<=^[^:\d]{2,30}(?::| -) ?)(?=\d{2,3}k\b))(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?(?: ?(k|m|thousand|million)\b)?(?![\d,]*\d)|(?<![\d.,$])(\d{1,3}(?:\.\d{1,3})?) ?(?:%|percent\b)|(?<![\d.,$])(\d{1,3}(?:,\d{3})+|\d+)(?= (?:\w+ ){0,2}?(?:shares|units|rsus?|restricted (?:stock|share))\b)/gi;
const OTHER_MONEY = /^ ?(?:CAD|AUD|NZD|SGD|HKD|C\$)/;
// The only wordings we accept around an amount. A list of what to refuse would always miss some, and a wrong value is
// worse than a blank one.

const QUALIFIERS =
  "management|corporate|company|short-term|annual|annualized|yearly|base|starting|initial|target|gross|cash|total|one-time|new|hire|performance|discretionary|guaranteed|incentive|equity|stock|rsu|usd";
/** What can lead up to the pay: the start, "your", "a", "you will receive". Not "Dana's" or "no". */
const LEAD = new RegExp(
  `(?:^|[,:;(/•*|.\\d)-]|\\b(?:your|our|company's|a|an|the|and|plus|with|for|of|on|in|receive|get|earn|offer|offering|include|includes|including|grant|granted|award|awarded|is|be|paid|pay|you|as|at))\\s*(?:(?:${QUALIFIERS})[\\s-]+)*$`,
  "i",
);
/**
 * Everything before that in the sentence: a promise to this person, a list of other pay, a heading, or names, which
 * start with a capital. Any other word could change whose pay it is or when.
 */
const OPENING =
  /[\s,:;()&/•*.|"'+-]+|\$?\d[\d,.]*[km%]?|[A-Z][\w.'&-]*|take part(?= in\b)|\b(?:i|we|we're|we'd|we'll|we've|you|you'd|you'll|you're|your|yours|it|it's|this|that|the|a|an|our|will|shall|be|is|are|am|to|of|for|in|on|at|as|and|with|plus|also|both|by|from|up|not|have|which|considered|year-end|participant|chance|opportunity|firm|us|pleased|delighted|thrilled|excited|happy|glad|like|love|offer|offering|offers|offered|extend|confirm|confirms|letter|following|receive|get|earn|earning|paid|pay|payable|eligible|entitled|participate|participation|position|role|job|title|full-time|exempt|regular|employment|join|joining|include|includes|including|consist|consists|consisting|compensation|package|rewards|summary|terms|details|addition|additionally|consideration|services|work|subject|approval|board|directors|committee|granted|grant|award|awarded|start|starting|date|company|company's|target|annual|annually|yearly|top|calendar|fiscal|per|year|annum|month|monthly|week|weeks|two|every|biweekly|bi-weekly|semi-monthly|equal|installments|base|salary|bonus|sign-on|signing|one-time|stock|equity|restricted|units?|rsus?|shares?|valued|value|total|worth|cash|gross|usd|new|hire|initial|applicable|withholdings?|taxes|less|vesting|over|four|years|annualized|recommend|recommended|recommending|that|based|performance|individual|goals|plan|program|so|here's|what|these|are|each|made|up|discretionary|guaranteed|incentive)(?!\w|'\w)/y;
/** What can stand between the pay and its amount, as in "salary will be" or "units with a total value of". */
const LINK = new RegExp(
  `[\\s:=("'–)-]+|,(?= (?:with|targeted)\\b)|for (?:this|the|your) (?:position|role|job)\\b|for the year\\b|under (?:the|our) (?:(?!old|former|last)\\w+ )?plan\\b|;(?= the target amount is\\b)|one time\\b|on file\\b|(?:bi-?weekly|semi-?monthly|monthly)(?= (?:base )?(?:rate|salary))|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\\w+teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|thousand|dollars|percent|and)\\b(?=[^$]*\\($)|(?:${QUALIFIERS}|of|is|will|be|are|at|a|an|the|with|in|for|to|amount|aggregate|value|valued|worth|paid|rate|set|equal|equals|grant|award|pay|payment|bonus|program|plan|opportunity|targeted|units?|shares?|covering|representing|your)\\b`,
  "iy",
);
/** What can come after it: nothing, a pause, or how it's paid. Not "per certification" or "for the period". */
const AFTER =
  /^[)\]"']*\s*(?:$|[.,;:)•|/-]|\((?:first|paid|payable|single|one-time|once|gross|usd|us|annual\w*|yearly|before|less|subject|the|which|\$|\d|[a-z -]*(?:hundred|thousand))\b|\(\$|(?<=\)\s*)\$\d|new[- ]hire (?:grant|award)\b|at grant|cash(?=,|$)|p\.a\b|(?:gross|usd|us|dollars|annual\w*|yearly|(?:per|a|an|each|every) (?:(?:calendar|fiscal) )?(?:year|annum|month|hour|week|two weeks|(?:bi-?weekly |semi-?monthly )?pay ?period|pay ?check)|\/ ?(?:yr|year|mo|month|hr|hour)|semi|bi-?weekly|weekly|monthly|hourly|paid|payable|will be paid|(?:less|before)(?= (?:\w+ ){0,2}?(?:tax\w*|deductions?|withh\w+))|subject|which|that|vest\w*|and(?! (?:under|over|below|above|less|more|up))|plus|with|effective|in (?:rsus?|restricted|stock|equity|cash|gross|base|annual)|of (?:your|that|base|annual|the|salary|eligible|gross|restricted|common|rsus?|company|target)|on (?:hire|joining|your)|within (?:\d+|[a-z]+(?:-[a-z]+)?) (?:days|weeks)|in your (?:first|second) (?:regular )?(?:paycheck|payroll|pay ?period)|grants?|awards?|one[- ]time|upon|if|over|shares?|rsus?|units?|restricted|common|target|base|salary|bonus|based)\b)/i;

/**
 * The rest of the sentence after an amount. A word we don't know could take some of it away or put it off, as in "offset
 * by your notice pay" or "from your third year".
 */
const REST = new Set(
  "participation level amount work under fiscal ending arrears distributed split exchange commitment new p evenly included measured against team reviewed salaried thirty sixty ninety calendar yrs cliff single ordinary final fifteenth business payday paydays up effective yr mo hr annualized twice sixteen forty-eight being met meeting a an the and or but of to in on at by for from with as per plus also both each every all any this that these which it its is are be will shall have has been you your you'll we our us company company's employer year years yearly annual annually annum month months monthly week weeks weekly biweekly bi-weekly semi-monthly semimonthly quarter quarters quarterly day days hour hourly period periods paycheck paychecks payroll first one two three four twelve anniversary once equal equally installments instalments payable paid pay payment payments made regular normal standard customary schedule practices practice policy policies accordance pursuant subject less before gross applicable required usual tax taxes withholding withholdings deductions deduction law laws employment employed remain remaining continued continuing active service start starting starts begin beginning commencing commencement hire date join joining within after upon following when if leave repay must back rest over vest vests vesting vested thereafter base salary bonus bonuses signing sign-on sign one-time lump sum cash target targeted performance individual goals objectives results metrics based eligible participate receive earn get granted grant grants award awards awarded equity stock restricted unit units rsu rsus share shares common value valued worth total approximately approval approved board directors committee terms conditions plan program agreement agreements set forth described below above discretionary discretion guaranteed compensation package benefits benefit including include includes health medical dental vision insurance retirement 401 k match matching contributions paid-time-off vacation pto holiday holidays days' location office remote remotely role position title reporting report reports full-time exempt non-exempt usd dollars percent current so here's what".split(
    " ",
  ),
);
const isRestKnown = (rest: string) =>
  (
    rest
      .replace(/["“”()]/g, " ")
      .replace(/\bevery other\b/gi, "every")
      .replace(/\bonce only\b/gi, "once")
      .replace(
        /\b(?:first|second|next) (?:regular )?(?:payroll|paycheck|payday|pay run|pay ?period|pay date|check)\b|\b(?:paid|goes) out\b|\bone time\b/gi,
        " ",
      )
      .match(/(?<![\w$'’])[a-z][\w'’-]*/g) ?? []
  ).every((said) => {
    const word = said.replace("’", "'");
    return REST.has(word) || word.split("-").every((part) => REST.has(part));
  });

/**
 * How a grant vests is read word by word in `grant.ts`, for every sentence about it. That includes what leads up to it,
 * as in "half of which vests" or "spread evenly over three vesting dates".
 */
const TO_VESTING =
  /(?:a|the|all|full|entire|whole|amount|half|one|two|three|four|five|six|quarter|thirds?|fourths?|fifths?|sixths?|tenths?|twelfths?|percent|of|on|it|them|which|and|in|with|will|shall|become|becomes|fully|spread|evenly|equally|over|equal|yearly|annual|quarterly|monthly|installments|\d[\d,]*)\b|[\s,.():%-]+/iy;
function restOf(kind: Kind, rest: string): string {
  const vests = kind === "stock" ? rest.search(/\bvest(?:s|ing|ed)?\b/i) : -1;
  if (vests < 0) return rest;
  const before = rest.slice(0, vests);
  return before.slice(0, startOfEnd(before, TO_VESTING));
}

/** What the shares are, which says nothing about them yet. */
const COUNTED =
  /^ (?:rsus?|shares?|units?|restricted (?:stock|share) units?)\b(?: of (?:\w+ ){0,2}?stock)?/i;

/** What comes right before or after an amount that isn't the whole, exact amount. */
const NOT_EXACT_BEFORE =
  /(?:\b(?:from|between|at least|minimum(?: of)?|min|starts?(?:ing)? at|over|above|under|below|approximately|approx\.?|about|around|roughly|nearly|almost|estimated(?: at)?|payments? of|instal?lments? of|parts? of|tranches? of|halves of|additional|another|extra|further|second|first|next|remaining)|~|\d[\d,.]*[km]? ?(?:-|to|through|or|\/|\+|~)|\d(?:[\d,.]*\d)?[km]? ?and) ?$/i;
const ROUGHLY =
  /(?:\b(?:approximately|approx\.?|about|around|roughly|nearly|almost|estimated(?: at)?)|~) ?$/i;
const NOT_EXACT_AFTER =
  /^ ?(?:\+|(?:-|to|through|thru|until|or|and|\/|~|up to) ?(?:(?:about|up to|around) )?(?:US)?\$? ?\d|(?:or|and) (?:more|up|above|higher)|each\b|apiece|twice|(?:\w+ )?times\b|x ?\d|now\b|upfront|up front|minimum|maximum|max\b|at (?:most|least))/i;
/** Words that tie an amount to the kind of pay after it, as in "a $25,000 one-time signing bonus". */
const TIES =
  /^[ (]*(?:(?:in|of|worth|a|an|as|the|your|one-time|target|annual|yearly|annualized|gross|cash|total|value|new|hire|initial|usd|per|year|performance|discretionary|base|starting|shares|company|common|granted|form|our)[ -]+)*$/i;

/** A plan's name can come first too, as in "you'll be in the Larkwood bonus plan". */
const hasLead = (text: string) =>
  LEAD.test(text) ||
  (/\byou\b/i.test(text) && /\b(?:the|our|your) (?:[A-Z][\w&-]* ){1,3}$/.test(text));

/** Why they're paying it, which changes nothing about it: "Because this role is hard to fill, you will also receive". */
const REASON =
  /^(?:because|as a member|to help|in recognition|in addition to)\b[^,$\d]{0,120}, (?=(?:you|we)\b)/i;

/** Other ways to say what a plain grant says, each no shorter than the words it becomes. */
const GRANT_WORDS: [RegExp, string][] = [
  [/\bwill (?=(?:grant|award|issue|give|make) you\b)/gi, "We'd"],
  [/\b(?:issued?|given|granting|grants(?= you\b))\b/gi, "grant"],
  [/\b(?:give|make)(?= you\b)/gi, "get"],
  [/\bhaving\b/gi, "with"],
  [/\b(?:grant date (?:fair )?value|fair value on the grant date|fair value)\b/gi, "value"],
  [/\bwelcome (?=(?:grant|award)\b)/gi, ""],
  [/\((?:total|new hire grant|the ["“][A-Z][\w ]{2,30}["”])\)/g, ""],
  [/(?<=\$[\d,]{3,12}) total grant value(?=,)/gi, ""],
  [/\bin total(?=[:,.])/gi, ""],
  [/\bwhen you (?:join|start)(?=[.,]|$)/gi, ""],
  [/\bto start(?=[.,]|$)|\bas (?:a|your) new (?:employee|hire) (?:award|grant)\b/gi, ""],
  [
    /\bwill be (?:granted|awarded|issued) to you(?: (?:shortly after you join|on the \d{1,2}(?:st|nd|rd|th) of the month following your start date))?(?=[.,]|$)/gi,
    "",
  ],
];

function amountsIn(all: string): Amount[] {
  // Blanked out, so places in the sentence stay the same.
  const blank = (words: string) => " ".repeat(words.length);
  const isGrant =
    /\b(?:rsus?|restricted stock)\b/i.test(all) && !/\b(?:salary|bonus|cash)\b/i.test(all);
  const text = isGrant
    ? GRANT_WORDS.reduce(
        (said, [pattern, plain]) =>
          said.replace(pattern, (words) => plain.padEnd(words.length).slice(0, words.length)),
        all.replace(REASON, blank).replace(GRANT_REASON, blank).replace(GIVER, blank),
      )
    : all.replace(REASON, blank);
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
    const unit: Unit = percent ? "percent" : shares ? "shares" : "dollars";
    const next = mentions.find((k) => k.from >= to);
    const last = mentions.findLast((k) => k.to <= from);
    const isTied = next && TIES.test(text.slice(to, next.from));
    // "Sign-on bonus: $8,000 in RSUs" is about both, so it's neither's plain amount.
    const isShared =
      isTied && last && last.kind !== next.kind && isOnly(text.slice(last.to, from), LINK);
    const isLater = !isTied && !!last && found.some((a) => a.from >= last.to);
    const before = text.slice(Math.max(0, from - 40), from);
    /** One of several under the same name, as in "10% ($18,000)". */
    const isListed =
      isLater &&
      (/\($|%\) ?$|(?:%|percent) of (?:\w+ ){0,2}salary\)?,? ?$/i.test(before) ||
        found.some((a) => a.unit === unit && a.from >= last.to));
    const named = isTied ? from : last?.from;
    const isTheirs =
      isListed ||
      (named != null &&
        !isShared &&
        isOnly(text.slice(0, named).replace(ROUGHLY, ""), OPENING) &&
        hasLead(text.slice(0, named).replace(ROUGHLY, "")) &&
        (isTied || !last || isOnly(text.slice(last.to, from).replace(ROUGHLY, ""), LINK)));
    found.push({
      unit,
      n,
      from,
      to,
      kind: (isTied ? next.kind : last?.kind) ?? null,
      isLater,
      isMost:
        /\b(?:up to|maximum(?: of)?|max(?: of)?|as much as|no more than|cap(?:ped)? (?:of|at))[^\d]{0,12}$/i.test(
          before,
        ),
      isTheirs,
      isPlain:
        isTheirs &&
        (isListed || AFTER.test(text.slice(isTied ? next.to : to).replace(COUNTED, ""))),
      isPartial: NOT_EXACT_BEFORE.test(before) || NOT_EXACT_AFTER.test(after),
      isRough: ROUGHLY.test(before) && !NOT_EXACT_AFTER.test(after),
      before,
      after,
    });
  }
  return found;
}

/**
 * "You will be paid $3,500.00 biweekly, which equals $91,000 a year" names no kind of pay, but a paycheck that comes to
 * exactly the yearly amount beside it can only be salary.
 */
function yearlyBeside(text: string, all: Amount[]): Amount | null {
  const [each, year] = all;
  if (!each || !year || all.length !== 2 || each.unit !== "dollars" || year.unit !== "dollars")
    return null;
  if (!/\b(?:pay|paid|earn|payroll|receive)\b/i.test(text) || COULD_BE_ALL.test(text)) return null;
  const isYearly =
    YEARLY.test(year.after) ||
    /^ (?:on an annual(?:ized)? basis|over a full year)\b/i.test(year.after);
  const isMatch = [12, 24, 26, 52].some(
    (times) => Math.abs(each.n * times - year.n) <= times * 0.51,
  );
  return isYearly && isMatch && year.n >= 20_000 && !each.isMost && !year.isMost ? year : null;
}

/** Paid again and again, so it isn't a total. How often it vests doesn't count. */
const isRecurring = ({ before, after }: Amount) =>
  /^ (?:\w+ )?vests? (?:each|every|per|annually|yearly)\b/i.test(after) ||
  /\b(?:annual\w*|yearly|every|each|per (?!share)|a (?:year|month|quarter)|refresh\w*|recurring)\b/i.test(
    `${before.replace(/.*[,;(]/, "").slice(-25)} ${after.replace(/\bvest.*/i, "")}`,
  );
const YEARLY =
  /^[ (,]*(?:usd )?(?:on an )?(?:gross )?(?:(?:per|a|each) (?:year|annum)|\/ ?(?:yr|year)|annual|yearly|p\.a\.)/i;
const MONTHLY = /^[ (,]*(?:usd )?(?:(?:per|a|each) month|\/ ?(?:mo|month)|monthly)/i;
/** Right after the amount. "$168,000, paid semi-monthly" only says when it's paid. */
const OTHER_PERIOD =
  /^[ (]*(?:usd )?(?:(?:per|a|an|each|every) (?:hour|day|week|pay|semi|bi|two)|\/ ?(?:hr|hour|wk|week)|hourly|weekly|bi-?weekly|semi-?monthly)/i;

// Which sentences say what this offer pays. Only a plain promise counts, so anything about another job, another time,
// an example or a condition is left out, whatever amounts it has.

const ELSEWHERE =
  /\b(?:previous\w*|prior|former\w*|past|existing|last (?:year|month|quarter|cycle|season)\w*|histor\w+|averag\w+|typical\w*|usual\w*|forfeit\w*|unvested|outstanding|leaving behind|giv(?:e|ing) up|walk\w* away|old (?:job|role|employer|company|firm)|other (?:employees|people|staff|candidates|offers?|compan\w+|employers?|roles?|jobs?|teams?)|colleagues|peers|teammates|competitors?|competing|counter-?offers?|another (?:company|employer|offer|firm|job)|elsewhere|used to|to date|so far|(?:for|an) example|e\.g|illustrati\w+|hypothetical\w*|(?:from|with|by|at) them|their (?:bonus|stock|equity|salary|offer)|was|were|paid you|gave|today|now)\b|\bcurrent(?:ly)?\b(?! (?:fair|market|share|stock price|trading|policy|policies|plan|benefit))|(?<!\bso )\byou (?!will|shall|can|may|would|to)(?:\w+ )?(?:received|earned|had|made|got|held|left|get|have|earn|make|earning|making|getting|hold|told|said|mentioned|asked|requested|wanted|want|proposed|need|needed)\b/i;
/** A promise, said or as a heading. "You asked for a salary of" isn't one. */
const PROMISE =
  /\b(?:will|shall|can|offer\w*|is|are|includes?|including|receive|get|granted|pay|paid|be|we|we're|plus|with|you'll)\b|'ll\b|\byou'd (?:join|be|get|receive|earn|start)\b/i;
/** Said of a group, as in "Executives receive". */
const OTHERS =
  /^(?:all |our |most |some |each |every )?(?!rsus|shares|units)[\w-]+(?:s|one|body|staff|people) (?:receives?|gets?|earns?|have|has|makes?|can|may|are (?:paid|eligible))\b/i;
const isPromise = (text: string, mention: number) =>
  !OTHERS.test(text) &&
  (PROMISE.test(text) ||
    !/\b(?:(?!valued|restricted|hundred|targeted)[a-z]+ed|you|i|they|he|she)\b/i.test(
      text.slice(0, mention),
    ));
/** Starts a part of the letter about another job. It lasts until something says "we", "will" or "offer". */
const OTHER_JOB =
  /\b(?:current|previous|prior|former|old|existing|present|last) (?:\w+ ){0,2}?(?:employer|job|role|company|position|package|pay|compensation|salary|firm)\b/i;
const OFFERS =
  /\b(?:we|we're|we'll|will|shall|offer\w*|eligible|new (?:package|role|job|position))\b/i;
const PAID_BACK =
  /\b(?:repay\w*|pay back|paid back|return the|reimburse the company|clawback|recoup\w*|recover)\b/i;

/** Conditions every letter has, such as still working there. They don't make an amount less certain. */
const USUAL =
  /\b(?:if|provided|as long as|assuming|subject to|contingent (?:up)?on|conditional (?:up)?on|while|when|until)\b[^.;,]{0,40}\b(?:employ\w+|remain\w*|service|background|approv\w+|withh\w+|tax\w*|deductions)\b|\bwithin [^.;,]{0,30} (?:after|of|following)\b|\b(?:upon|when|once|after|following) (?:hire|joining|starting|you (?:join|start)|your (?:start|first (?:day|paycheck|payroll)))\b|\bwould (?:like|be (?:happy|pleased|delighted))\b|\bonce only\b|\bpaid once(?= within| on| in|[,.;]|$)|\bonce (?:a|per|each|every) year\b|\bfor each (?:calendar|fiscal) year\b/gi;
const CONDITION =
  /\b(?:if|unless|provided|contingent|conditional|depend\w*|when|whenever|once|upon|after|following|should (?:you|we|the)|as long as|might|could|would|potential\w*|possib\w+|hope\w*|expect\w*|estimat\w+|project(?:ed|ion)s?|anticipat\w+|achiev\w+|hits?|hitting|meets?|meeting|reach\w*|exceed\w*|assuming|assumes|net of|after[- ]tax|take-home|grossed[- ]up|discretion\w*|opportunity|only|except|for each|for every|per (?:project|sale|deal|referral|event|shift))\b/i;
/** A target is what's paid for meeting goals, so talk of goals is part of it. */
const OF_TARGETS =
  /\b(?:depend\w*|upon|achiev\w+|meets?|meeting|discretion\w*|opportunity|expect\w*|following)\b/gi;
function isConditional(text: string, kind: Kind): boolean {
  let rest = text.replace(USUAL, " ");
  if (kind === "bonus" && /\btargets?\b/i.test(text)) rest = rest.replace(OF_TARGETS, " ");
  if (kind === "salary") rest = rest.replace(/\bdiscretion\w*/gi, " ");
  // Stock always waits for something.
  if (kind === "stock") rest = rest.replace(/\b(?:after|upon|following|once|when)\b/gi, " ");
  return CONDITION.test(rest) || /\bmay\b/.test(rest);
}
/** Said to be different later, so the amount isn't settled. */
const CHANGES =
  /\b(?:becom(?:e|es|ing)|chang(?:e|es|ing)|convert\w*|ris(?:e|es|ing)|increas\w*|grow(?:s|ing)?|reduc\w*|decreas\w*|drop(?:s|ping)?|adjust\w*|split)\b/i;
/** Not offered, only the most it could be, or before or after tax in a way that changes the number. */
const NOT_THIS_MUCH =
  /\b(?:not|never|no|without|up to|exceed|maximum|at most|would have|in lieu|instead)\b|n't\b/i;
const OF_TAX = /\b(?:net of|net\b|after[- ]tax|take-home|grossed[- ]up)\b/i;
/** For pay that comes every year, a later start means something else is paid until then. */
const STARTS_LATER =
  /\b(?:after|once|upon|until|beginning|starting|from|second|third|next|later|while|during|replac\w*)\b/i;
/** How often or how it's counted, which can sit between an amount and the rest of the sentence. */
const COUNTED_AS =
  /^(?:[)\]"']*\s*(?:(?:gross|usd|us|dollars|annual(?:ly|ized)?|yearly|(?:per|a|an|each) (?:year|annum)|\/ ?(?:yr|year)|p\.a\.?|of (?:(?:your|annual|base|eligible|gross|the) )*(?:salary|pay|earnings)|rsus?|shares|units|restricted stock(?: units)?|(?:in|of) (?:(?:company|common|restricted) )*(?:rsus?|stock|equity|shares|cash)(?: units)?|(?:(?:annual|target|one-time|yearly) )*(?:sign-on|signing|salary|base|bonus|target|grant|award))\b)?)*/i;
/** After that, only a pause, a condition or what else they get. Any other word could say it's another amount. */
const THEN =
  /^\s*(?:$|[.,;:()*-]|(?:if|unless|provided|assuming|subject|pending|contingent|conditional|depending|depends|once|when|upon|after|until|and|plus|with|but|though|which|that|based|vest\w*|over|payable|paid|may|might|could|effective|(?:less|before)(?= (?:\w+ ){0,2}?(?:tax\w*|deductions?|withh\w+)))\b(?! (?:than|about)\b))/i;
/** Said of pay that isn't one person's for one year. */
const NOT_ONE_PERSONS =
  /\b(?:in total|for the (?:period|term)|shared?|split|combined|(?:two|three|four|\d+) (?:years|people|employees)|both of you|team|for (?:\w+ )?(?:directors|managers|executives|applicants|candidates)|(?:\w+'s))\b/i;
/** Paid to someone else, or between several people. */
const SHARED_OUT =
  /\b(?:divided|shared|split) (?:among|amongst|between|with|by|across|out)\b|\bpaid to (?!you\b|employees\b)/i;
/** "$120,000, including your bonus" is more than the salary. */
const WITH_OTHER_PAY =
  /\bincluding [^.;$%\d]{0,30}\b(?:bonus(?:es)?|stock|rsus?|equity|commissions?)\b(?! of)|\b(?:bonus(?:es)?|stock|rsus?|equity|commissions?) (?:is |are )?included\b/i;
const isAnotherAmount = (text: string, { from, to }: Amount, id: Id) =>
  NOT_THIS_MUCH.test(text.slice(0, from)) ||
  OF_TAX.test(text) ||
  /\?\W*$|\bloans?\b/i.test(text) ||
  SHARED_OUT.test(text.slice(to)) ||
  (id === "salary" && /\b(?:\w+|\d+) months\b/i.test(text.slice(to))) ||
  !THEN.test(text.slice(to).replace(COUNTED_AS, "")) ||
  (id !== "stock" && NOT_ONE_PERSONS.test(text.slice(to))) ||
  ((id === "salary" || id === "bonus") &&
    STARTS_LATER.test(`${text.slice(0, from)} ${text.slice(to)}`));
const NOT_PLAIN = "It isn’t one exact amount.";
const NOT_KNOWN = "We’re not sure what the words around it mean.";
const NOT_CERTAIN = "It depends on something, so it may not be paid.";
const NOT_FULL_TIME = "It may be for part of a schedule or part of a year.";
const PART_SCHEDULE =
  /\bfte\b|full[- ]time[- ]equivalent|part[- ]time|\b\d{1,2}(?:\.\d+)? ?(?:%|percent) (?:schedule|time|appointment|position|basis|role|workload|effort)|reduced (?:schedule|hours|workload)|\b(?:[12]?\d|3[0-4])(?:\.\d+)?[- ]hours?(?: per| a| each|\/| of work)? ?(?:week|wk)|\b(?:one|two|three|four|[1-4])[- ]days?(?: per| a| each)? ?week/i;
/** Words like the ones above that say nothing about a part of a schedule. */
const FULL_TIME =
  /\b1(?:\.0+)? ?fte\b|\b\w+ days (?:a|per|each) week in (?:the|our) (?:[A-Z]\w+ )?office\b|\bfrom our [^.;$]{3,60}? (?:headquarters|office) \w+ days (?:a|per|each) week\b|\b\w+[- ](?:work[- ]from[- ]home|remote|in-office|on-?site) days?(?: per| a| each)? ?week\b|\b(?:work(?:ing)? from home|remote(?:ly)?|on-?site|in (?:the )?office)\b[^.;\n]{0,15}?\b\w+[- ]days?(?: per| a| each)? ?week\b|\b\w+[- ]days?(?: per| a| each)? ?week (?:(?:and )?(?:from|at) home|remote(?:ly)?|on-?site|in person|in (?:the )?office)\b/gi;
const SHORT_TERM =
  /\w[- ](?:month|week)s? (?:\w+ )?(?:contract|term|assignment|appointment|engagement|internship|fellowship|project)|(?<!\b(?:not|any|no)\b[^.;]{0,40})fixed[- ]term|\btemporary (?:position|role|job|employ)|\bintern(?:ship)?\b|\bseasonal\b/i;

/** Other ways of saying when stock arrives. They count only with a time or a share of it. */
const ARRIVES =
  /\b(?:releas\w+|split|exercisable|pieces|over (?:an? )?[\w-]{2,12}[- ](?:year|month|quarter)s?|converts?|lands?|schedule|deliver\w*|earn(?:ed|s)?|arrives?|unlock\w*|distribut\w+|transfer\w*|ownership|settles?|become(?:s)? (?:\w+ )?(?:yours|available)|(?:fully|all) yours|is yours|are yours|paid out|issued|in (?:\w+ ){0,3}(?:installments|instalments|tranches))\b/i;
const TIME_OR_SHARE =
  /\b(?:years?|months?|quarters?|quarterly|annual(?:ly)?|yearly|anniversar\w+|half|halves|thirds?|fourths?|fifths?|sixths?)\b|\d ?%|\bpercent\b|\d\/\d/i;
const VESTS = /\bvest|\bcliff\b|\banniversar|\bone[- ]third\b|\bequal (?:parts|portions)\b/i;
/** What the letter says about when stock arrives. A 401(k) match can vest too, and says nothing about stock. */
const vestingOf = (statements: string[]) =>
  statements.filter(
    (s, i) =>
      // The words can sit under a "Vesting" heading.
      (VESTS.test(s) ||
        (ARRIVES.test(s) &&
          TIME_OR_SHARE.test(s) &&
          (OF_STOCK.test(s) || OF_STOCK.test(statements[i - 1] ?? "")) &&
          !/\b(?:bonus|salary)\b/i.test(s)) ||
        /^\W*vesting\b.{0,20}$/i.test(statements[i - 1] ?? "")) &&
      (!/\b401|\bmatch|retirement|pension/i.test(s) ||
        /\b(?:rsus?|stock|shares?|equity)\b/i.test(s)),
  );
const OLD_DRAFT = /\b(?:replaces|supersedes) (?:the|any|all|our) (?:\w+ )?drafts?\b/i;
/** Words saying the numbers aren't the ones to go by. */
const NOT_FINAL =
  /\b(?:typo|should (?:read|say)|superseded?|supersedes(?! (?:all|any) (?:\w+ )?(?:prior|previous|earlier|other)\b)|corrected|correction|disregard|in error|draft|not final|error in)\b/i;

const WITHDRAWN =
  /\b(?:been|is|was|were|are|now|we|hereby) (?:\w+ )?(?:withdr[ae]w\w*|rescind\w*|revok\w*|cancell?ed|void)\b|\bno longer (?:valid|available|stands?|offering|able to offer)\b|\b(?:decided|writing) to (?:withdraw|rescind)\b|\boffer (?:has |is )?expired\b/i;
/** Said of pay in this sentence, or of what came just before when it names none. */
const NOT_ELIGIBLE =
  /\b(?:not|n't|never)(?: \w+){0,2} eligible\b(?! for (?:overtime|benefits|health|medical|paid))|\bineligible\b(?! for overtime)|\bfirst be(?:come)? eligible\b|\bno bonus (?:in|for|during) (?:your|the) first year\b|\b(?:not|n't) (?:\w+ )?(?:receive|get|be paid|start|begin)\b[^.;]*\b(?:until|before)\b/i;

export function readOffer(lines: Line[]): Reading {
  if (lines.some((l) => NOT_FINAL.test(l.text.replace(OLD_DRAFT, ""))))
    return unusable("It looks like a draft, or something in it was corrected.");
  const statements = statementsOf(lines);
  if (isOff(statements)) return unusable("It says the offer is off, or was replaced.");
  if (isAboutSomeoneElse(statements)) return unusable("It may be about someone else’s pay.");
  if (isWaiting(statements)) return unusable("It isn’t settled yet.");
  if (
    statements.some(
      (s) =>
        WITHDRAWN.test(s) &&
        !/\b(?:rsus?|stock|shares?|units?|equity|grants?|unvested)\b/i.test(s) &&
        !/\b(?:if|unless|may(?! \d)|will|until|reserves?)\b/i.test(s),
    )
  )
    return unusable("It says the offer was withdrawn.");
  const findings: Finding[] = [];
  const doubt = (id: Id, why: string) => findings.push({ id, why });
  /** The value may still be right, so it's offered with the reason. */
  const check = (id: Id, why: string, line?: string) =>
    findings.push({ id, check: why, ...(line && { line: excerpt(line) }) });
  const vestingWords = vestingOf(statements);
  const { timing, doubt: grantDoubt } = timingOf(statements);
  const isFourYears = timing === "plain";
  /** Statements about stock, and the grants found in them. */
  const aboutStock: { text: string; amounts: Amount[] }[] = [];

  const whole = statements.join("\n");
  const isPartSchedule = PART_SCHEDULE.test(whole.replace(FULL_TIME, " "));
  const isPartYear =
    SHORT_TERM.test(whole) || hasOddYear(statements.filter((s) => !VESTS.test(s)).join("\n"));
  const isRemote = REMOTE.test(whole);
  let isOtherJob = false;
  const planOnly = planOnlyIn(statements);
  /** Which sentences gave each kind of pay, and how much, so the rest can be checked against it. */
  const own: Record<Pay, { at: Set<number>; amounts: number[] }> = {
    salary: { at: new Set(), amounts: [] },
    bonus: { at: new Set(), amounts: [] },
    signOn: { at: new Set(), amounts: [] },
    stock: { at: new Set(), amounts: [] },
  };
  let seen = 0;
  const keep = (i: number, amounts: Amount[]) => {
    for (const f of findings.slice(seen))
      if (isFound(f) && f.id in own) {
        own[f.id as Pay].at.add(i);
        own[f.id as Pay].amounts.push(...amounts.map((a) => a.n));
      }
    seen = findings.length;
  };

  for (const [i, text] of statements.entries()) {
    const isPlanOnly = planOnly.has(i);
    // Stock they can buy through a purchase plan isn't granted to them.
    const all = amountsIn(text).filter((a) => !isPlanOnly || a.kind !== "stock");
    const isElsewhere = ELSEWHERE.test(text) || PAID_BACK.test(text);
    if (OTHER_JOB.test(text) || (isElsewhere && !all.length && text.length < 60)) isOtherJob = true;
    else if (OFFERS.test(text)) isOtherJob = false;
    if (!isElsewhere && !isOtherJob && !isPlanOnly && OF_STOCK.test(text))
      aboutStock.push({ text, amounts: all });
    if (NOT_ELIGIBLE.test(text)) {
      const named = mentionsIn(text).map((m) => m.kind);
      const later = (["bonus", "signOn", "stock"] as const).filter((k) => named.includes(k));
      for (const id of later.length ? later : (["bonus", "signOn", "stock"] as const))
        if (later.length || findings.some((f) => f.id === id))
          doubt(id, "It says you’re not eligible, or not yet.");
    }
    if (isElsewhere || isOtherJob || !isPromise(text, all[0]?.from ?? 0)) continue;

    const quote = (a: Amount) => excerpt(text, a.from, a.to - a.from);
    /** The amounts for one kind of pay, once the sentence makes a plain promise of them. */
    const of = (kind: Kind, id: Id, units: Unit[]) => {
      const amounts = all.filter((a) => a.kind === kind && units.includes(a.unit));
      // "10%, up to 20%" is still 10%.
      const mine = amounts.filter((a, i) => i === 0 || !a.isMost || amounts[0]?.isMost);
      if (mine.some((a) => a.isMost))
        doubt(id, "It gives the most you could get, not what to expect.");
      else if (mine.some((a) => a.isPartial && !a.isRough)) doubt(id, NOT_PLAIN);
      // Two amounts are two payments, even when they're the same. Salary is compared below.
      else if (id !== "salary" && units.some((u) => mine.filter((a) => a.unit === u).length > 1))
        doubt(id, "It shows more than one amount.");
      else {
        const why = mine.some((a) => a.isRough)
          ? NOT_PLAIN
          : mine.length && isConditional(text, kind)
            ? NOT_CERTAIN
            : mine.length && CHANGES.test(text)
              ? "It may change later."
              : mine.some((a) => !a.isPlain || !isRestKnown(restOf(kind, text.slice(a.to))))
                ? NOT_KNOWN
                : null;
        if (!why) return mine;
        // The amount has to be theirs, and the amount itself, before it's worth checking.
        if (mine.every((a) => a.isTheirs) && !mine.some((a) => isAnotherAmount(text, a, id))) {
          check(id, why);
          return mine;
        }
        doubt(id, why);
      }
      return [];
    };

    const salaryKinds = all.some((a) => a.kind === "salary");
    const salaries = of("salary", "salary", ["dollars"]);
    /** Each as a year of pay, where the words say how. */
    const yearly = salaries.map((a) => {
      if (/increase|raise|month|week|hour/i.test(a.before.slice(-30)) && !YEARLY.test(a.after))
        return null;
      if (YEARLY.test(a.after)) return a.n;
      if (MONTHLY.test(a.after)) return a.n * 12;
      if (OTHER_PERIOD.test(a.after)) return null;
      return /annual|yearly|per year/i.test(a.before) || a.n >= 20_000 ? a.n : null;
    });
    const [first] = yearly.filter((n) => n != null);
    const at = first == null ? -1 : yearly.indexOf(first);
    const pay = salaries[at];
    const isHourly = salaries.some((a) =>
      /^\W*(?:usd )?(?:(?:per|an|each) hour|\/ ?h|hourly)/i.test(a.after),
    );
    /** The same pay said another way, such as "$7,000 per pay period" beside $168,000. */
    const agrees = (a: Amount, i: number) =>
      first == null ||
      yearly[i] === first ||
      (yearly[i] == null &&
        [12, 24, 26, 52, 2080].some((times) => Math.abs(a.n * times - first) <= times * 0.51));
    if (
      (salaries.length && !/\b(?:salary|base)\b/i.test(text) && COULD_BE_ALL.test(text)) ||
      (salaries[0] && WITH_OTHER_PAY.test(text.slice(salaries[0].to)))
    )
      doubt("salary", "It may be more than salary.");
    else if (salaries.length) {
      if (pay == null || first == null) {
        if (isHourly) doubt("salary", "It’s paid by the hour, and we don’t know how many hours.");
        else doubt("salary", "It isn’t clearly a yearly amount.");
      } else if (!salaries.every(agrees)) doubt("salary", NOT_PLAIN);
      else if (isPartSchedule || isPartYear) doubt("salary", NOT_FULL_TIME);
      else {
        const isMonthly = !YEARLY.test(pay.after) && MONTHLY.test(pay.after);
        const isSaid = YEARLY.test(pay.after) || /annual|yearly|per year/i.test(pay.before);
        findings.push({
          id: "salary",
          value: dollars(first),
          answers: { salary: first },
          words: quote(pay),
          ...(isMonthly
            ? { how: `${dollars(pay.n)} × 12 months` }
            : !isSaid && { how: "Read as a yearly amount" }),
        });
      }
    }

    if (!salaries.length && !salaryKinds) {
      const year = yearlyBeside(text, all);
      if (year && !isConditional(text, "salary") && !CHANGES.test(text)) {
        if (isPartSchedule || isPartYear) doubt("salary", NOT_FULL_TIME);
        else
          findings.push({
            id: "salary",
            value: dollars(year.n),
            answers: { salary: year.n },
            words: quote(year),
          });
      }
    }

    const bonuses = of("bonus", "bonus", ["dollars", "percent"]);
    const hasPercent = bonuses.some((a) => a.unit === "percent");
    const isYearlyBonus = /\b(?:annual\w*|yearly|(?:per|a|each|every) year|target)\b/i.test(text);
    for (const a of bonuses) {
      const isPercent = a.unit === "percent";
      // "10% of salary ($18,000)" is the percent.
      if (hasPercent && !isPercent) continue;
      if (NOT_YEARLY.test(text.replace(ONCE_FOR_OTHER, "")) || (!isPercent && !isYearlyBonus))
        doubt("bonus", "It isn’t clearly a yearly amount.");
      else if (
        isPercent &&
        /^\)? of (?!(?:your |that |the |an? |annual |yearly |eligible |gross |starting )*(?:base|salary|pay|earnings|target|amount\b)\b)/i.test(
          a.after,
        )
      )
        doubt("bonus", "It isn’t a share of your salary.");
      else if (
        /^(?:(?! (?:and|plus|with)\b)[^.;,$]){0,40}\bin (?:\w+ ){0,2}(?:stock|shares|equity|rsus?)\b/i.test(
          a.after,
        )
      )
        doubt("bonus", "It may be paid in stock.");
      else
        findings.push({
          id: "bonus",
          value: isPercent ? `${a.n}% of salary` : dollars(a.n),
          answers: { bonus: a.n, bonusUnit: isPercent ? "percent" : "dollars" },
          words: quote(a),
        });
    }

    for (const a of of("signOn", "signOn", ["dollars"]))
      if (isRecurring(a)) doubt("signOn", "It isn’t clearly paid once.");
      else if (
        /^(?:(?! (?:and|plus|with)\b)[^.;,$]){0,40}\bin (?:\w+ ){0,2}(?:stock|shares|equity|rsus?)\b/i.test(
          a.after,
        )
      )
        doubt("signOn", "It may be paid in stock.");
      else
        findings.push({
          id: "signOn",
          value: dollars(a.n),
          answers: { signOn: a.n },
          words: quote(a),
        });

    if (all.some((a) => a.kind === "options" && a.unit !== "percent"))
      doubt("stock", "It’s for stock options, which this page doesn’t handle yet.");
    // A price for each share isn't the grant.
    const grants = of("stock", "stock", ["dollars", "shares"]).filter(
      (a) => !/^ ?(?:per|a|\/|each) ?(?:share|unit|rsu)/i.test(a.after),
    );
    const hasDollars = grants.some((a) => a.unit === "dollars");
    for (const a of grants) {
      // Dollars settle the grant when it gives both. The shares are worked out from them.
      if (hasDollars && a.unit === "shares") continue;
      if (isRecurring(a)) doubt("stock", "It may be for one year, and we need the total.");
      else
        findings.push({
          id: "stock",
          value: a.unit === "shares" ? `${a.n.toLocaleString("en-US")} shares` : dollars(a.n),
          answers: {
            stock: a.n,
            stockUnit: a.unit === "shares" ? "shares" : "dollars",
            ...(isFourYears && { grantYears: USUAL_YEARS }),
          },
          words: [quote(a), ...vestingWords.filter((v) => v !== text).map((v) => excerpt(v))].join(
            " … ",
          ),
          ...(timing === "ask" && { asks: "years" as const }),
        });
    }

    keep(i, all);

    // The person says how many years, and starts from the same amount each year.
    if (isFourYears && /\bvest/i.test(text)) {
      const vesting = vestingIn(text, isFourYears);
      if (vesting) findings.push(vesting);
    }

    const place = workplaceIn(text);
    const states = place ? statesIn(place) : [];
    const around = text.replace(/\bOR\b/g, "Oregon").replace(ON_SITE, " ");
    if (states.length > 1) doubt("state", "It shows more than one state.");
    // "New York or Newark", and a first stretch somewhere else.
    else if (
      states.length &&
      UNSETTLED.test(around) &&
      (/\b(?:or|either)\b/i.test(around) || statesIn(text).length > 1)
    )
      doubt("state", "Where you’d work isn’t settled.");
    // On its own, it could be the country.
    else if (states[0] === "GA" && !/, (?:Georgia|GA)\b/.test(place ?? ""))
      doubt("state", "It could be Georgia the country.");
    // An office someone doesn't go to says nothing about them.
    else if (states.length && isRemote && !REMOTE.test(text) && !/\bhome\b/i.test(text))
      doubt("state", "It says you’d work remotely.");
    else {
      if (UNSETTLED.test(around) && states.length)
        check("state", "Where you’d work isn’t settled.");
      for (const state of states)
        findings.push({
          id: "state",
          value: STATES[state] ?? state,
          answers: { state },
          words: excerpt(text),
        });
    }
    if (/\b(?:relocat\w*|transfer\w*|mov(?:e|ing) to)\b/i.test(text) && statesIn(text).length)
      doubt("state", "Where you’d work isn’t settled.");
  }
  const grant = findings.find((f) => f.id === "stock" && isFound(f));
  if (grant && hasAnotherGrant(aboutStock))
    doubt("stock", "There may be more than one grant, and this page needs their total.");
  if (grant && grantDoubt) check("stock", "This could change how much it is.", grantDoubt);
  const isPay = (i: number) => Object.values(own).some(({ at }) => at.has(i));
  for (const id of ["salary", "bonus", "signOn", "stock"] as const) {
    const later = own[id].at.size
      ? laterOf(statements, id, own[id].at, own[id].amounts, isPay)
      : null;
    if (later?.kind === "another")
      doubt(id, "The letter gives another amount, or shares this one.");
    else if (later) check(id, "This could change it.", later.line);
  }
  if (isPayLater(statements)) doubt("salary", "It may start later, with other pay until then.");
  const isInUS = findings.some((f) => f.id === "state" && "value" in f);
  if (!isInUS && isAbroad(statements))
    for (const id of ["salary", "bonus", "signOn", "stock"] as const)
      if (id === "salary" || findings.some((f) => f.id === id))
        doubt(id, "The job may be outside the US.");
  if (isStockYearly(statements) && findings.some((f) => f.id === "stock"))
    doubt("stock", "It may be for one year, and we need the total.");
  findings.push(...extrasIn(statements));
  if (hasOtherMoney(whole) || (!isInUS && isAbroad(statements)))
    for (const id of ["match", "stockPlan"] as const)
      if (findings.some((f) => f.id === id)) doubt(id, "The job may be outside the US.");
  if (hasOtherMoney(whole))
    for (const id of ["salary", "bonus", "signOn", "stock"] as const)
      if (id === "salary" || findings.some((f) => f.id === id)) doubt(id, NOT_US);
  // A state is where the job is, which none of these change.
  const mayChange = statements.find(mayAllChange);
  if (mayChange)
    for (const id of new Set(
      findings.filter((f) => isFound(f) && f.id !== "state").map((f) => f.id),
    ))
      check(id, "This could change it.", mayChange);
  return settle(findings, ["salary", "state"]);
}

const OF_STOCK = /\b(?:rsus?|shares?|stock|grants?|equity|units?|vest\w*)\b/i;
/** Whether stock has a number that isn't the grant we found, or the same one twice, or words saying there's another. */
function hasAnotherGrant(about: { text: string; amounts: Amount[] }[]): boolean {
  const known = new Set(
    about.flatMap(({ amounts }) => amounts.filter((a) => a.kind === "stock").map((a) => a.n)),
  );
  const seen = new Set<string>();
  return about.some(({ text, amounts }) => {
    if (
      /\b(?:another|second(?! anniversar)|additional|further|separate|two|both|refresh\w*|extra|more)(?: [\w$,.-]+){0,3} (?:grants?|awards?|rsus?|shares?|equity|stock|units?)\b/i.test(
        text,
      )
    )
      return true;
    return [...text.matchAll(/\$?\d[\d,]*(?:\.\d+)?(?! ?\(?k\b)/gi)].some((m) => {
      const n = Number(m[0].replace(/[$,]/g, ""));
      const isYear = /^(?:19|20)\d\d,?$/.test(m[0]);
      const isOther = amounts.some(
        (a) =>
          m.index >= a.from &&
          m.index < a.to &&
          // A count of shares is stock, whatever pay is named near it.
          a.unit !== "shares" &&
          a.kind &&
          a.kind !== "stock",
      );
      if (n < 100 || isYear || isOther) return false;
      // Two grants can be the same size. The same one said twice looks no different.
      const isAgain = seen.has(m[0]);
      seen.add(m[0]);
      return isAgain || !known.has(n);
    });
  });
}

/** "One-time" said of other pay in the same sentence. */
const ONCE_FOR_OTHER =
  /\bone[- ]time,? (?:(?:cash|new|hire|new-hire) )*(?:sign|joining|retention|relocation|equity|stock|rsu|restricted)/gi;
const NOT_YEARLY =
  /quarter|month|\bhalf\b|semi|one[- ]time|\bfirst[- ]year|\byear (?:one|1)\b|\bonly\b|per (?:project|sale|deal)|launch|referral/i;

const REMOTE =
  /\b(?:remote(?:ly)?|telecommut\w*|telework\w*|work(?:ing)? from home|home[- ]based|home office)\b/i;
/** Some days in the office still means that office. */
const ON_SITE =
  /\b\w+ days (?:a|per|each) week and (?:from|at) home\b|\bMonday (?:to|through|-) Friday\b|\(hybrid\b[^()]*\)|\b\w+ (?:work-from-home|remote) days\b(?: (?:a|per|each) week)?|\bMay(?= \d)|\bfirst day\b|\b(?:mon|tues|wednes|thurs|fri)day,? (?=[A-Z][a-z]+ \d)|(?<=\b(?:office|campus|headquarters) )\w+ days (?:a|per|each) week\b|\b(?:at|from|in|out of) our (?:\w+ )?(?:headquarters|hq) in\b|(?<=, [A-Z][A-Za-z ]{1,20}) (?:headquarters|hq)\b|\b(?:\w+ )?days?(?: (?:(?:a|per|each) week|weekly))? (?:on-?site|on site|in (?:the )?office|in person)\b/gi;
const UNSETTLED =
  /\b(?:or|may|until|then|initial\w*|first|temporar\w*|visit\w*|travel\w*|occasional\w*|sometimes|days?|weeks?|months?|quarterly|training|orientation|onboarding|relocat\w*|mov(?:e|ing)|transfer\w*|either|before|clients?|customers?|(?:mon|tues|wednes|thurs|fri|satur|sun)days?|not|if|unless|hq|headquarters)\b/i;
const CITY_AND_STATE = new RegExp(
  `[A-Z][\\w.-]*(?: [A-Z][\\w.-]*){0,3}, (?:${Object.values(STATES).join("|")}|${CODE})\\b`,
  "g",
);
const ABOUT_THEIR_JOB =
  /\b(?:offer\w*|join\w*|welcome|appoint\w*|remain|confirm\w*|hire|serve|employ you|have you|like you|want you)\b|^(?:the|this) (?:role|position|job)\b/i;
/** Someone else, or a visit. Titles have capitals, so "Engineering Manager" isn't one. */
const ANOTHER_REASON =
  /\b(?:manager|partner|colleague|recruiter|mentor|predecessor|took|told|interview\w*|meet\w*|training|orientation)\b/;
const SITE =
  "office|studio|campus|branch|location|plant|site|facility|lab|laboratory|warehouse|shop|newsroom|terminal|clinic|hospital|store|factory|headquarters";
/** "at our laboratory in", with the place still to come. */
const AT_SITE = new RegExp(
  `\\b(?:at|on|in|from|out of|join) (?:our|the) (?:(?!clients?|customers?|partners?|suppliers?)[a-z]+ ){0,2}(?:${SITE}) in $`,
);
/** Said of someone else, or another job. */
const NOT_THEIR_SITE =
  /\b(?:teams?|groups?|support\w*|who|served|after|former\w*|replac\w+|with|sits?|works?|spell)\b[^.;]{0,30}$/i;
const IS_SITE = new RegExp(`^ (?:${SITE})\\b`, "i");
/** Where the job itself is said to be: "the Analyst role in Boise, Idaho" or "a position at our Boise, Idaho office". */
function jobPlacesIn(text: string): string[] {
  if (!ABOUT_THEIR_JOB.test(text) || ANOTHER_REASON.test(text)) return [];
  return [...text.matchAll(CITY_AND_STATE)].flatMap(({ 0: place, index }) => {
    const before = text.slice(Math.max(0, index - 80), index);
    const after = text.slice(index + place.length, index + place.length + 20);
    const isJob =
      /\b(?:role|position|post|job) (?:(?:is|sits|based|located) ){0,2}in $/i.test(before) ||
      /\bas (?:our|an?|the) (?:[\w&-]+,? ){1,6}in $/i.test(before) ||
      (!NOT_THEIR_SITE.test(before) &&
        (/\bas (?:[A-Z][\w&-]*,? ){1,6}in $/.test(before) || AT_SITE.test(before)));
    const isOffice =
      /\b(?:in|at|from|join) (?:our|the|[A-Z]\w*'s) $/.test(before) && IS_SITE.test(after);
    return isJob || isOffice ? [place] : [];
  });
}
// Where this person works, said of them or their job. What follows can only be a place, so a manager, a team or a
// visit named later in the sentence doesn't count.
const WORKS = new RegExp(
  [
    /\byou(?:'ll|'re|'d| will| shall| are| would)?(?: \w+ly)?(?: (?:be|expected to|required to|continue to))?(?: \w+ly)? (?:work|working|based|located|stationed|employed)\b/,
    /\b(?:your|this|the|employee's) (?:position|role|job|work|desk|(?:primary |principal |regular |main |assigned |designated )?(?:work ?place|place of work|work (?:site|location)|office))(?: \w+ly)? (?:is|will be|shall be|can be|could be)(?: \w+ly)?(?: (?:based|located|performed))?\b/,
    /\byou(?:'ll| will| shall) report to(?= (?:our|the) (?:[A-Z][\w.'-]*,? )+(?:office|campus)\b)/,
    /^\W*based(?= in [\w .'-]+, [\w ]+$)/,
    /\bworking(?= from your home in )/,
    /(?<=^You(?:'ll| will) report to [^$;]{3,80}, and )(?:will )?(?:work|be based)\b/,
    /\byou(?:'d| would|'ll| will) be(?= (?:in|at) our [A-Z][^$;,]{1,30}, [A-Z][A-Za-z ]{1,20} (?:office|plant|campus|branch|site|store|warehouse|lab)\b)/,
    /^\W*where(?: you(?:'ll| will) (?:work|be based))?(?=:)/,
    /\byour (?:duties|services) (?:will|shall) be performed\b/,
    /\byou (?:will|shall) perform (?:your|the) (?:duties|services|work)\b/,
    /^\W*(?:(?:primary|principal|regular|your) )*(?:(?:(?:work|job|position|office) ?)?(?:location|site|state)|work ?place|work ?site|office|facility|home base)\b:?(?! (?:of|for)\b)/,
  ]
    .map((r) => r.source)
    .join("|"),
  "gi",
);
const PLACE =
  /^(?:\s+(?:remotely|primarily|mainly|full-time|onsite|on-site|on site|located|based))*\s+(?:in|at|from|out of)\b(?:[\s,]+(?:(?:in|at|of|our|the|your|home|main|new|downtown|office|offices|campus|studio|lab|site|location|facility|headquarters|plant|warehouse|store|clinic|branch|terminal|city|located|based)\b|[A-Z][\w.'&-]*|\d[\w-]*))+(?=$|[.,;)]|\s+(?:and|or|with|as|starting|beginning|reporting|on [A-Z]|\w+ days|[A-Z][a-z]+day)\b)/;
/** Each word is taken whole, so a run of capitals or digits can only be read one way. */
const LABELLED =
  /^[\s:=-]*(?:our (?=[A-Z]))?(?:\d+(?:st|nd|rd|th) floor,)?(?:[\s,]*(?:[A-Z][\w.'&-]*(?![\w'&-])|\d[\w-]*(?![\w-])))+(?=$|[.,;]|\s\(|\s(?:office|plant|campus|distribution center)\b)/;
const SITE_FIRST = new RegExp(
  `^ (?:at|on|in|from|out of) (?:our|the) (?:(?!clients?|customers?|partners?|suppliers?)[a-z]+ ){0,2}(?:${SITE}) in (?=[A-Z])`,
);
/** The words that name the place, or null when the sentence doesn't say where they work. */
function workplaceIn(text: string): string | null {
  if (/\blaws?\b|govern|arbitrat|court|venue|interview|incorporated/i.test(text)) return null;
  const places = [...text.matchAll(WORKS)].flatMap((m) => {
    const rest = text.slice(m.index + m[0].length);
    const isLabel =
      /(?:location|site|worksite|state|place|office|facility|where|where you(?:'ll| will) (?:work|be based)|home base)(?::| is| will be)?$/i.test(
        m[0],
      );
    const isOffice = / report to$/i.test(m[0]);
    return (
      (isOffice || /^ (?:the|our) [^.;]*\boffice in\b/.test(rest)
        ? ` in${rest}`
        : rest.replace(SITE_FIRST, " in ")
      ).match(PLACE)?.[0] ??
      (isLabel ? rest.match(LABELLED)?.[0] : null) ??
      []
    );
  });
  return [...places, ...jobPlacesIn(text)].join("; ") || null;
}

const percentsIn = (text: string) =>
  [...text.matchAll(/(\d{1,3}(?:\.\d+)?) ?(?:%|percent)/gi)].map(([, n]) => Number(n));
/** Schedules this page has, by the percent that arrives each year. */
const FOUR_YEARS: Record<string, ["even" | "later" | "front", string]> = {
  "25,25,25,25": ["even", "Same amount each year"],
  "5,15,40,40": ["later", "More later: 5%, 15%, 40% and 40%"],
  "40,30,20,10": ["front", "More up front: 40%, 30%, 20% and 10%"],
};
function vestingIn(text: string, isFourYears: boolean): Finding | null {
  const percents = percentsIn(text);
  const words = excerpt(text, Math.max(0, text.search(/\d ?%|\bvest/i)));
  const found = (vesting: "even" | "later" | "front", value: string): Finding => ({
    id: "vesting",
    value,
    answers: { grantYears: USUAL_YEARS, vesting },
    words,
  });
  const all = percents.join();
  const known = isFourYears ? FOUR_YEARS[all] : undefined;
  if (known) return found(...known);
  const isEven =
    isFourYears &&
    percents.every((p) => [25, 75, 6.25, 2.08, 2.083, 2.0833].includes(p)) &&
    (/\bequal(?:ly)?\b/i.test(text) ||
      /\b(?:25 ?%|one[- ]fourth|one[- ]quarter|1\/4)[^.]*\b(?:anniversary|each year|every year|per year|annually)/i.test(
        text,
      ));
  if (isEven) return found("even", "Same amount each year");
  return percents.length
    ? { id: "vesting", why: "We don’t have a match for this schedule." }
    : null;
}
