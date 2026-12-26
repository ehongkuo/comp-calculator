// Whether a document can be gone by at all: a real one, still on, and settled. Any sign it isn't leaves everything blank.

const PAPER =
  "offers?|letters?|documents?|paystubs?|pay ?stubs?|agreements?|statements?|templates?";
const PRETEND = "samples?|templates?|specimens?|examples?|mock(?:-?up)?|dummy|fictional|fictitious";
/** Said of the document: "Sample letter", "Offer letter (example)", "for training purposes". Not "for example". */
const NOT_REAL = new RegExp(
  [
    `\\b(?<![.@])(?:${PRETEND})\\W+(?:\\w+\\W+){0,3}?(?:${PAPER})\\b`,
    `\\b(?:${PAPER})\\W+(?:\\w+\\W+){0,2}?(?<!\\bfor |[.@])(?:${PRETEND})\\b`,
    `\\b(?:is|as) (?:only |just )?an? (?:${PRETEND})\\b`,
    "\\b(?:for|as an?) (?:\\w+ ){0,2}?(?:illustrati(?:on|ve)|demonstration|demo|training|reference|discussion|planning|testing)(?: purposes?)?(?: only|\\.|$)",
    "\\b(?:names?|figures?|numbers?|amounts?|persons?|people|details) (?:\\w+ ){0,4}?(?:made up|invented|fictional|fictitious|placeholders?|illustrative)\\b",
    "\\bnot (?:yet )?(?:an? |the )?(?:\\w+ )?(?:real|actual|formal|official|binding|final|live) (?:\\w+ )?(?:offer|letter|document)\\b",
    "(?:\\bnot|n't) (?:\\w+ )?(?:an offer|constitute an? (?:\\w+ )?offer)\\b",
    "(?:\\bnot|n't) (?:treat|take|consider|regard|read) (?:this|it|any of this)\\b[^.;]{0,30}\\b(?:offer|final|binding|promise|commitment)\\b",
    "\\bnon-?binding\\b",
    "\\[(?:your|candidate|employee|company|employer|insert|name|date|job|position|manager|first|last|start|amount|salary|title)\\b[^\\]]*\\]|\\{\\{",
  ].join("|"),
  "i",
);
/** A heading that's only the word, or the word and a little more. */
const PRETEND_HEADING = new RegExp(`^\\W*(?:${PRETEND})\\b[^$\\d]{0,30}$`, "i");

export const isNotReal = (lines: string[]) =>
  lines.some((l) => NOT_REAL.test(l) || PRETEND_HEADING.test(l));

const SUBJECT =
  "offers?|positions?|roles?|jobs?|openings?|letters?|requisitions?|headcount|start date";
const ENDED =
  "withdr[ae]wn?|withdrew|rescind(?:ed|ing)|revok(?:ed|ing)|retract(?:ed|ing)|cancell?(?:ed|ing)|void(?:ed)?|expired|lapsed|filled|eliminated|closed|pulled|paused|suspended|frozen|deferred|postponed|declined|superseded|replaced|delayed|pushed back|on hold|off the table|not (?:yet )?(?:approved|final(?:ized)?|authorized)|no longer";
const OFF = new RegExp(
  [
    `\\b(?:${SUBJECT})\\b[^.;]{0,60}?\\b(?:is|are|was|were|been|has|have|had|now|being)\\b[^.;]{0,20}?\\b(?:${ENDED})\\b`,
    `\\b(?:offer|position|role|letter) (?:${ENDED})\\b`,
    `\\bwe(?:'ve|'re| have| are| must| had| hereby| need| now)?(?: \\w+){0,3} (?:withdraw|withdrew|withdrawn|withdrawing|rescind\\w*|revok\\w*|retract\\w*|cancel\\w*)\\b`,
    "\\b(?:unable|not able|cannot|can't|can not|won't|not going|decided not|decided against|not be|not in a position|chosen not|longer) (?:to )?(?:\\w+ ){0,3}?(?:proceed\\w*|mov(?:e|ing) (?:forward|ahead)|go(?:ing)? (?:forward|ahead)|honou?r|extend\\w*|hir(?:e|ing)|bring(?:ing)? you|offer(?:ing)? you|fill(?:ing)?|continu(?:e|ing) with)\\b",
    "\\b(?:chosen|gone with|selected|hired) (?:another|a different|other) (?:candidate|applicant|person)\\b",
    "\\bregret\\b(?! any)",
    "\\bhiring (?:freeze|pause)\\b",
    "\\bnull and void\\b",
    "\\b(?:ignore|disregard|discard) (?:this|the|my|our) (?:\\w+ )?(?:letter|offer|message|email|terms|figures|numbers|above|below|attached|attachment)\\b(?! (?:about|from|if))",
    "\\boffer (?:\\w+ )?as (?:declined|withdrawn|closed|cancell?ed)\\b",
    "\\bi(?:'m| am|'ve| have) (?:\\w+ )?(?:decided |going )?(?:to|not to|against) (?:pass|declin\\w+|stay|turn\\w*|accept\\w*|join\\w*|tak\\w+)\\b",
    "\\bi (?:won't|will not|can't|cannot|must|have to) (?:be )?(?:tak\\w+ (?:you|this|the)|accept\\w*|declin\\w+|join\\w*|pass)\\b",
    "\\byou(?:'ve| have)? (?:declined|turned (?:it|this|us|down)|passed on)|\\byour? (?:decision|choice) (?:to decline|not to)\\b",
    "\\b(?:replaces|supersedes) (?:this|the above|everything here)\\b",
    "\\boffered (?:the|this|your) (?:role|position|job) to\\b",
    "\\b(?:treat|consider|regard) [^.;]{0,40}\\b(?:cancell?ed|withdrawn|void|rescinded|closed)\\b",
  ].join("|"),
  "i",
);
/** What could happen, or the usual small print, which says nothing about now. */
const COULD =
  /\b(?:if|unless|may(?! \d)|until|reserves?|should you|in the event|might|could)\b|\bwill (?!not\b|no\b)/i;
export const isOff = (statements: string[]) =>
  statements.some((s) => OFF.test(s) && !COULD.test(s));

/** Waiting on a yes from someone. Stock always waits for the board, so that doesn't count. */
const WAITING =
  /\b(?:pending|awaiting|waiting (?:on|for)|still needs?|needs?|requires?|until|once|subject to|contingent (?:up)?on)(?: \w+){0,4}? (?:approval|sign-?off|authorization)\b/i;
/** What else someone might have to approve. */
const OTHER_YES =
  /\b(?:rsus?|shares?|stock|grants?|equity|units?|options?|awards?|board|time off|vacation|leave|overtime|expenses?|travel|background|references?|work|employment|immigration|visa|drug|outside)\b/i;
const OF_OFFER =
  /\b(?:offer|salary|package|position|role|compensation|headcount|terms|funding|budget|finance|figures?|numbers?)\b/i;
const UNSETTLED =
  /\b(?:(?:until|once|if|unless|before) (?:\w+ ){1,5}?(?:approves?|signs? off|gives? (?:us |me )?(?:the|their|its) (?:green light|go-?ahead|ok|okay|approval|blessing))|(?:asked for|requested|proposed|pushing for) on your behalf|tentative|preliminary|provisional|proposed (?:terms|salary|offer|package|compensation)|verbal(?:ly)? (?:offer )?only|only (?:an? )?verbal|still (?:finali[sz]ing|working out|being (?:finali[sz]ed|decided|reviewed)))\b/i;
export const isWaiting = (statements: string[]) =>
  statements.some(
    (s) =>
      (WAITING.test(s) &&
        !OTHER_YES.test(s) &&
        (OF_OFFER.test(s) || /^\W*(?:pending|awaiting)\b/i.test(s))) ||
      (UNSETTLED.test(s) && !/\b(?:rsus?|shares?|stock|grants?|equity|board)\b/i.test(s)),
  );

/** Written to someone about another person's pay, such as a manager. */
const NOT_THEIRS =
  /\byour (?:team member|direct report|new hire|cost cent(?:er|re))\b|\b(?:hire|starter|joining|member) (?:on|of|for) your team\b|\b(?:she|he)(?:'ll| will) be (?:your|our)(?: \w+)? [A-Z]|\btheir (?:new |starting )?(?:salary|terms)\b|\b(?:his|her) (?:\w+ ){0,2}?(?:salary|pay|offer|bonus|compensation|raise|terms)\b|\b(?:the candidate|he|she) (?:will|would|has|is) (?:\w+ )?(?:receive|get|earn|be paid|accept\w*|sign\w*)\b/i;
export const isAboutSomeoneElse = (statements: string[]) =>
  statements.some((s) => NOT_THEIRS.test(s));

const MONTH = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*";
const DATE = new RegExp(
  `\\b${MONTH}\\.? \\d{1,2}(?:,? \\d{4})?\\b|\\b\\d{1,2}/\\d{1,2}/\\d{2,4}\\b|\\b${MONTH} \\d{4}\\b`,
);
const STARTS_WORK = /\b(?:start|join|begin|first day|employment|position|role)\b/i;
const PAY = "rate|salary|pay|wage|amount|figure|compensation";
const LATER = new RegExp(
  [
    `\\b(?:this|that|the|your|new|full)(?: \\w+){0,2} (?:${PAY})(?: \\w+)? (?:applies|appl(?:y|ied)|takes? effect|begins?|starts?|kicks? in|becomes? (?:effective|payable))\\b`,
    "\\b(?:your|the) (?:first|initial) (?:\\w+ )?(?:days?|weeks?|months?) (?:is|are|will be) (?:paid|at)\\b",
    "\\bstart you (?:off )?(?:on|at)\\b|\\bmove you (?:up|to)\\b",
    "\\b(?:until then|in the (?:meantime|interim)|up to that point)\\b",
  ].join("|"),
  "i",
);
/** The same without saying what: "It only applies after your sixth month". Benefits often wait too, and don't count. */
const WAITS =
  /\b(?:appl(?:y|ies)|takes? effect|kicks? in|comes? into (?:effect|force)|begins?)\b[^.;]{0,20}\b(?:once|after|following|from (?:your|the) (?:\w+ )?(?:month|year)|when you (?:finish|complete|pass))\b/i;
const NOT_PAY =
  /\b(?:benefits?|insurance|coverage|medical|dental|health|401|match\w*|vacation|pto|time off|leave|bonus\w*|rsus?|stock|shares?|grants?|equity|vest\w*|espp|purchase plan|employment|enrol\w*|policy|covenants?|obligations?|restrictions?)\b/i;
/** "Takes effect on your start date" is now, as far as an offer goes. */
const AT_START =
  /\b(?:on|from|upon|as of|with) (?:your|the) (?:start|first day|hire|date of hire|commencement|joining)/i;
const EARLY =
  /\b(?:(?:for|during|in|over|throughout|while (?:in|on)) (?:the|your|this)?(?: \w+)? ?(?:(?:first|initial) (?:\w+|\d+)[ -](?:day|week|month)s?|probation\w*|training|introductory|trial|onboarding|orientation)|(?:probation\w*|training|introductory|trial|starter) (?:rate|pay|wage|salary))\b/i;
const EARLY_PAY =
  /\$ ?\d|\b\d+ ?(?:%|percent)|\b(?:salary|wages?|rate)\b|\b(?:be|are) paid\b(?! time)|\breduced\b/i;
/** Whether pay starts out as something else, whichever sentence says so. */
export function isPayLater(statements: string[]): boolean {
  const starts = statements.filter((s) => STARTS_WORK.test(s) && !/\$/.test(s));
  return statements.some((s) => {
    if (LATER.test(s) && !AT_START.test(s)) return true;
    if (WAITS.test(s) && !NOT_PAY.test(s)) return true;
    if (EARLY.test(s) && EARLY_PAY.test(s)) return true;
    // A salary with its own date, when that isn't the day they start.
    if (!/\bsalary\b|\bbase pay\b/i.test(s) || !/\$/.test(s)) return false;
    const at = s.match(
      new RegExp(
        `\\b(?:effective|beginning|starting|commencing|as of|from)(?: on| in)? (${DATE.source})`,
        "i",
      ),
    )?.[1];
    return (
      !!at &&
      !STARTS_WORK.test(s.replace(/\bstarting\b/gi, "")) &&
      !starts.some((o) => o.includes(at))
    );
  });
}

/** Signs a job is outside the US, where "$" can mean something else. Only used when no US state is given. */
export const isAbroad = (text: string) =>
  /\b(?:Canada|Ontario|British Columbia|Alberta|Qu[ée]bec|Manitoba|Saskatchewan|Nova Scotia|Toronto|Vancouver|Montr[ée]al|Calgary|Ottawa|United Kingdom|UK|England|Scotland|London|Ireland|Dublin|Germany|Berlin|Munich|France|Paris|Netherlands|Amsterdam|Spain|Madrid|Barcelona|Poland|Warsaw|Switzerland|Zurich|Israel|Tel Aviv|India|Bangalore|Bengaluru|Hyderabad|Mumbai|Pune|Australia|Sydney|Melbourne|Brisbane|New Zealand|Auckland|Singapore|Hong Kong|Japan|Tokyo|Mexico City|Guadalajara|Brazil)\b|, (?:ON|BC|AB|QC)\b/.test(
    text,
  );
