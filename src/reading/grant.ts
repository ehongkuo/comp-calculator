import { planOnlyIn } from "./extras";

// Whether a letter's stock plainly arrives bit by bit over four years. A list of wordings to refuse always misses some,
// so this works the other way round: every sentence about the grant has to be made only of words known here, and any
// other sentence with a time or a condition in it has to be clearly about something else.
//
// When it isn't plainly four years, the person is asked how many. The amount still has to be certain, so the same goes
// for its sentences, except that their times and shares can be any.

/**
 * "plain" is said to be four years. "ask" is some other time, or nothing said of when it arrives, with
 * nothing that puts the amount in doubt.
 */
export type Timing = "plain" | "ask" | "unclear";

const OF_GRANT =
  /\b(?:rsus?|stock|shares?|equity|vest\w*|unvested|cliffs?|tranches?|grants?|granted|grantees?|awards?|awarded|units?)\b/i;
const CLEARLY_STOCK =
  /\b(?:rsus?|stock|shares?|equity|vest(?:s|ed|ing)? (?:over|schedule|date))\b/i;
/** The same words, used for something else. */
const NOT_STOCK =
  /\b(?:to|please|will|can|could|may|and|not|don't|gladly|we|i|you|happily) shares?\b(?= (?:this|that|the|your|our|my|with|any|it|more|a|in|some|details|information|what|how)\b)|\bshares? (?:your|our|this|a) (?!grant|award|price)|\bbusiness units?\b|\baward-winning\b|\bpay equity\b|\bequity(?:,| and| &) (?:inclusion|diversity)\b|\b(?:diversity|inclusion)(?:,| and| &) equity\b|\b(?:purchase plan|espp)\b[^.;]*|\bemployee stock purchase\b[^.;]*|\bgrant(?:s|ed|ing)? (?:you )?(?:access|leave|time|permission)\b|\bin stock\b/gi;
const RETIREMENT = /\b401|\bmatch(?:es|ing)?\b|\bpension|\bretirement\b|\bprofit[- ]sharing\b/i;
const OTHER_PAY = /\b(?:bonus(?:es)?|incentive|sign[- ]?on|signing|commissions?)\b/i;

/** What nearly every letter says of a grant, which changes nothing about when it arrives. */
const SMALL_PRINT: RegExp[] = [
  /\b(?:and |which (?:is|are) |this (?:grant|award) is |all )?(?:subject (?:always )?to|provided(?: that)?|contingent (?:up)?on|conditioned (?:up)?on|conditional (?:up)?on|so long as|as long as|assuming|while|if|for as long as|based on|dependent on|requires?)(?: (?:you|you're|you are|your|the|a|an|remain\w*|remaining|continue\w*|continuing|continuous|continually|being|be|still|active|actively|regular|in|good|standing|ongoing|full-time))* (?:employed|employee|employment|service|services|with us|here|at the company)\b(?: relationship)?(?: (?:with|by|at|to|of) (?:us|the (?:company|firm)|(?:[A-Z][\w&'.-]* ?)+))?(?: (?:through|on|at|as of|until) (?:each|the|every|such|any|that|those|applicable|relevant|respective|scheduled|vesting|vest)*(?: (?:applicable|relevant|respective|scheduled|vesting|vest))* ?(?:dates?|event|milestone)\b)?/gi,
  /\b(?:(?:this|the|your) (?:grant|award|equity|recommendation) (?:is|will be|remains) )?(?:subject to|pending|following|upon|after|with|requires?|and) (?:(?:the|formal|final|customary|required|its) )*(?:approval|consent|ratification) (?:by|of|from) (?:the |our )?(?:[A-Z][\w&'.-]* )*(?:board(?: of directors)?|compensation committee|directors)(?: or its (?:compensation )?committee)?(?: at (?:its|the|their|our)(?: \w+){0,3} meeting)?/gi,
  /\b(?:subject to|pending) (?:board|committee|board of directors) approval\b/gi,
  /\b(?:(?:is|are|will be|shall be) )?(?:also )?(?:subject to|governed by|under|pursuant to|in accordance with|according to|described in|set (?:out|forth) in|documented in|detailed in|covered by|as provided in|on) (?:(?:all|the|our|its|a|an|separate|standard|usual|customary|applicable|terms|conditions|provisions|and|of|\d{4}|form) )*(?:[A-Z\d][\w&'.-]* )*(?:(?:equity|stock|share|omnibus|incentive|long-term|award|grant|restricted|unit|rsu|equity) )*(?:plan|agreement|notice|documents?|paperwork)\b(?:(?:,| and| &|, and) (?:the|your|our|a|an|any|related|applicable|separate|form|of|[A-Z][\w&'.-]*|standard|rsu|award|grant|equity|stock|restricted|unit) ?(?:(?:related|applicable|separate|form|of|standard|rsu|award|grant|equity|stock|restricted|unit) )*(?:plan|agreement|notice|documents?|terms))*/gi,
  /\b(?:the |exact |actual |final |precise )*number of (?:rsus?|shares|units|restricted stock units)(?: (?:you (?:will )?receive|granted|subject to (?:the|your) (?:award|grant)|will|shall|is|be|to be))* (?:determined|calculated|set|fixed|figured|computed|based)\b[^.;]*?\b(?:price|value|average)\b[^.;]*/gi,
  /\b(?:converted|convert|divided) (?:in)?to (?:rsus?|shares|units|a number)\b[^.;]*\b(?:price|average|value)\b[^.;]*/gi,
  /\b(?:based on|using|at) (?:the|our|a|an) (?:[\w-]+ ){0,6}?(?:price|average)(?: (?:of|for|on|over|per) (?:[\w-]+ ){0,8}?(?:stock|date|days|grant|share|month))?/gi,
  /\beach (?:rsu|unit|restricted stock unit) (?:represents|is|equals|gives you|entitles you to)[^.;]*\bone share\b[^.;]*/gi,
  /\b(?:and )?(?:the )?(?:vested )?shares (?:are|will be) (?:delivered|released|issued|deposited) (?:quarterly|monthly|as they vest|(?:on|upon|at) vesting)\b/gi,
  /\b(?:less|net of|subject to|withholding|after) (?:any )?(?:applicable |required |all )*(?:tax\w*|withh\w+)(?: (?:and )?(?:withholdings?|taxes|deductions))?\b/gi,
];

const NUMBER: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
  fifteen: 15,
  sixteen: 16,
  eighteen: 18,
  twenty: 20,
  "twenty-four": 24,
  thirty: 30,
  "thirty-six": 36,
  "forty-eight": 48,
  sixty: 60,
};
const COUNT = `(${Object.keys(NUMBER)
  .sort((x, y) => y.length - x.length)
  .join("|")}|\\d{1,3})`;
/** "four years", "48 equal monthly installments", "4-year", "16 quarters", "4 yrs". */
const LENGTH = new RegExp(
  `\\b${COUNT}(?: ?\\(\\d{1,3}\\))?[- ](?:(?:substantially|equal|successive|consecutive|full|further|more|additional|approximately)[- ]){0,3}(year|yr|annual|month|quarter)(?:s|ly|')?(?: (?:installments?|instalments?|parts|portions|increments|tranches|amounts))?\\b`,
  "gi",
);
const PARTS: [RegExp, "quarter" | "month" | "rest"][] = [
  [
    /\b25(?:\.0+)? ?(?:%|percent)|\bone[- ](?:quarter|fourth)\b|\b(?:a|1) quarter (?=of|vest)|\b1\/4(?:th)?\b|\btwenty-five percent(?: \(25%\))?/gi,
    "quarter",
  ],
  [
    /\b(?:1\/48(?:th)?|1\/16(?:th)?|1\/36(?:th)?|1\/12(?:th)?|6\.25 ?%|2\.08\d* ?%)(?=\W|$)/gi,
    "month",
  ],
  [/\b(?:75 ?(?:%|percent)|three[- ](?:quarters|fourths)|3\/4(?:ths)?)/gi, "rest"],
];

const NTH = ["one|1|first|1st", "two|2|second|2nd", "three|3|third|3rd", "four|4|fourth|4th"];
const YEAR_NAMED = `(?:(?:in|after|at|on|by|during|for|upon|at the end of|after the end of|by the end of|on completing|after completing) )?(?:(?:the|your) )?(?:(?:end of )?year (one|two|three|four|[1-4])|(first|second|third|fourth|1st|2nd|3rd|4th)(?: year| anniversary|(?! (?:month|quarter|half|day|week|of)\\b)))\\b(?: of (?:employment|service|the grant(?: date)?|your start date|vesting))?`;
/** "5% in year one", "40% after the first year", "Year 1: 25%". A share of what's left is another amount, so it isn't one. */
const SHARE_IN_YEAR = new RegExp(
  `(\\d{1,3}(?:\\.\\d+)?) ?(?:%|percent)(?: \\(\\d+%\\))?(?: (?:of (?:the|your) (?:(?:total|full|entire|original|initial|granted|restricted|stock|equity|rsu|new[- ]hire) ){0,2}(?:rsus?|units|shares|grant|award|total)|vests?|vesting|will vest|more|another)){0,2},? ${YEAR_NAMED}`,
  "gi",
);
const YEAR_THEN_SHARE = new RegExp(
  `${YEAR_NAMED}[:,]?(?: -| –)? (\\d{1,3}(?:\\.\\d+)?) ?(?:%|percent)`,
  "gi",
);
/** The words without a share for each of four years in turn, adding up to all of it. Null when that isn't what they say. */
function withoutYears(text: string): string | null {
  for (const [pattern, share, year] of [
    [SHARE_IN_YEAR, 1, 2],
    [YEAR_THEN_SHARE, 3, 1],
  ] as const) {
    const all = [...text.matchAll(pattern)];
    const total = all.reduce((sum, m) => sum + Number(m[share]), 0);
    const isInTurn = all.every((m, i) =>
      (NTH[i] ?? "").split("|").includes((m[year] ?? m[year + 1] ?? "").toLowerCase()),
    );
    // "The first" and "the fourth" can be days of the month, so one of them has to say it's a year.
    const saysYear = all.some((m) => /year|anniversar/i.test(m[0]));
    if (all.length === 4 && isInTurn && saysYear && Math.abs(total - 100) < 0.01)
      return text.replace(pattern, " ");
  }
  return null;
}

/** Words that can sit around a plain grant and its schedule. Any other word could change what it means. */
const KNOWN = new Set(
  "a an the this that these those it its it's they they'll them their there i we we'll we're we've we'd us our you you'll you're you'd your yours and or plus also as at by for from in into of on over per to with is are be been being will shall would have has had can may do does not-to so then thereafter afterwards afterward across both each every all total whole any such which who whose new hire hires new-hire joining join start starting begin beginning begins commencing commence commencement date dates day first anniversary anniversaries year years yearly annual annually month months monthly quarter quarters quarterly equal equally evenly even ratable ratably pro-rata rata pro installment installments instalment instalments increment increments portion portions part parts remainder remaining rest balance following subsequent next succeeding period schedule scheduled standard usual typical normal customary cliff vest vests vesting vested rsu rsus restricted stock common class aggregate fair market having total added made shareholder shareholders we're giving give gives finally connection basis unit units share shares equity grant grants granted granting award awards awarded receive receiving get getting offer offered offering recommend recommended recommending recommendation propose board directors committee management approve approved value valued valuing worth amount amounts initial one-time target approximate common company company's company’s firm employer inc llc corp plan agreement notice document documents terms conditions details letter separately separate paperwork portal issued usd dollars dollar gross base salary bonus sign-on signing pay paid payable cash compensation package consist consists consisting includes include including included addition additionally eligible participate summary long-term long term ownership owner stake welcome happy pleased glad delighted excited thrilled because want feel like part team everyone here's here what employment hired role position title location manager reports report reporting office remote full-time exempt benefits health medical dental vision insurance pto vacation 401 k match paid-time-off holidays days weeks biweekly semi-monthly bi-weekly weekly semimonthly installments: other key our: type item element component description frequency number see below above follows after-tax before taxes tax withholding withholdings income ordinary treated taxed deposited brokerage account administrator accept acceptance online sent provided provide will: percent percentage continuing continued continues continue service employed remain remaining-time vesting: calculated measured same way thru through until-date".split(
    " ",
  ),
);
/** Capitals usually only name something, but these say something wherever they come. */
const TELLING =
  /^(?:only|if|unless|until|once|when|upon|after|except|however|but|provided|should|level|grade|executives?|senior|change|sale|ipo|acquisition|liquidity|performance|milestones?|either|double|note|instead|no|not|none|nothing|never|half|some|most|additional|second|third|fourth|fifth|options?)$/i;

type Facts = {
  isFour: boolean;
  hasWait: boolean;
  isRestOfFour: boolean;
  hasQuarter: boolean;
  hasSteps: boolean;
  isEveryYear: boolean;
  isAtEnd: boolean;
};

/** Everyday remarks about a grant: taxes, how the share count is set, what it may be worth, what happens on leaving. */
const REMARK: RegExp[] = [
  /\b(?:tax\w*|withh\w+)\b/i,
  /\b(?:number of (?:rsus?|shares|units|restricted stock units)|share count|how many (?:rsus?|shares|units))\b/i,
  /\b(?:closing|average|market|stock|share|future) (?:share |stock )?(?:price|value)\b/i,
  /\bvalue\b.*\b(?:not guaranteed|estimates?|go up or down|may change|will depend on the market)\b/i,
  /\b(?:must|need to|have to|requires? that you|requires?)\b.*\b(?:employed|employment|still work|service)\b/i,
  /\bun(?:vested|earned)\b.*\b(?:forfeited|cancell?ed|lost|lapse)\b|\bnot (?:yet )?vested (?:are|is|will be) (?:forfeited|cancell?ed|lost)\b|\bvesting (?:stops|ends) (?:if|when) (?:you leave|your (?:employment|service) ends)\b/i,
  /\bone share (?:of|per|for)\b/i,
];
/** Anything that could still move the dates, so it isn't only a remark. */
const COULD_MOVE =
  /\b(?:until|unless|only|once|later|earlier|sooner|delay\w*|defer\w*|h[eo]ld|release\w*|deliver\w*|performance|goals?|full(?:y)?|entire|whole award|all at once|years?|months|anniversar\w+|quarter\w*|percent|accelerat\w*|suspend\w*|paus\w*|however|instead|second|both|but|except|twice|half|another|additional|never|if (?!you leave|your (?:employment|service) ends)|period|season|window|sold|sale|public|approv\w*|first|third|fourth|fifth|last|end of|level|grade|depending|schedule|start(?:s|ed)?\b(?! date)|begins?)\b|\d ?%/i;
const isRemark = (s: string) =>
  REMARK.some((r) => r.test(s)) &&
  !COULD_MOVE.test(
    s
      .replace(
        /\b(?:over|for|in|on|ending on) (?:the )?(?:\d+|\w+) (?:trading |calendar )?days\b.*$/i,
        " ",
      )
      .replace(/\bbut (?=not guaranteed)/i, " "),
  );
/** A share of the grant, and how often it comes, that add up to four years. */
const STEP_OF_FOUR = new RegExp(
  [
    "(?:12\\.5 ?(?:%|percent)|one[- ]eighth(?: \\(1/8(?:th)?\\))?|1/8(?:th)?)(?: \\w+){0,8}? every (?:six|6) months",
    "(?:six and one-quarter percent(?: \\(6\\.25%\\))?|6\\.25 ?(?:%|percent)|one[- ]sixteenth(?: \\(1/16(?:th)?\\))?|1/16(?:th)?)(?: \\w+){0,8}? (?:each|every|per) (?:calendar )?(?:quarter|(?:three|3)[- ]months?(?: period)?)",
    "(?:one[- ]forty-eighth(?: \\(1/48(?:th)?\\))?|1/48(?:th)?)(?: \\w+){0,8}? (?:each|every|per) month",
    "(?:four|4) equal (?:annual|yearly) (?:installments|instalments|parts|amounts|portions)",
    "(?:eight|8) equal (?:semi-?annual|half-yearly|six-month) (?:installments|instalments|parts|amounts|portions)",
  ].join("|"),
  "gi",
);

/** A sentence about the grant without its small print, other pay and amounts. */
function withoutAsides(said: string): string {
  let text = said.replace(/[’]/g, "'").replace(NOT_STOCK, " ");
  for (const pattern of SMALL_PRINT) text = text.replace(pattern, " ");
  // Other pay in the same sentence.
  return text
    .replace(
      /\b(?:target(?:ed)? )?(?:annual |yearly |performance |cash |target )*bonus(?: target| opportunity)?(?: (?:is|of|at|equal to|targeted at))*:? \(?(?:up to )?\d[\d.]*%\)?(?: of (?:your |annual |base |eligible )*(?:salary|pay|earnings))?/gi,
      " ",
    )
    .replace(
      /\b\d[\d.]*% (?:annual |target |performance |yearly |cash )*bonus\b(?: target)?/gi,
      " ",
    )
    .replace(/(?:US)?\$ ?\d[\d,.]*\d(?: ?[km]\b)?|\$ ?\d+ ?[km]?\b/gi, " ")
    .replace(/\b\d{1,3}(?:,\d{3})+\b|\b\d{3,6}\b(?! ?%)/g, " ");
}

/** Whether every word left is one we know, or only a name. Any number left is one we haven't explained. */
function isAllKnown(text: string): boolean {
  const words = text.match(/[A-Za-z][\w'-]*/g) ?? [];
  const isKnown = words.every((word, i) => {
    const plain = word.toLowerCase().replace(/^'|'s?$/g, "");
    if (KNOWN.has(plain) || plain.split("-").every((p) => KNOWN.has(p) || /^\d*$/.test(p)))
      return true;
    // A name, such as of a plan or a company. A lone word that starts the sentence may not be one.
    const isName = /^[A-Z]/.test(word) && !TELLING.test(word);
    return (
      isName &&
      (i > 0 || /^[A-Z]/.test(words[1] ?? "") || /^(?:is|will|would|has)$/.test(words[1] ?? ""))
    );
  });
  return (
    isKnown &&
    !/\d/.test(
      text.replace(
        /\b(?:401 ?\(?k?\)?|20\d\d|\d{1,2}\/\d{1,2}\/\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2})/g,
        "",
      ),
    )
  );
}

/** Takes out everything understood in a sentence about the grant. False when something in it isn't. */
function understand(said: string, facts: Facts): boolean {
  let text = withoutAsides(said)
    .replace(STEP_OF_FOUR, () => {
      facts.isFour = true;
      facts.hasSteps = true;
      return " ";
    })
    .replace(/\bevery (?:three|3|six|6) months\b/gi, () => {
      facts.hasSteps = true;
      return " ";
    })
    .replace(
      /\b(?:until|such that|so that|with) (?:all (?:of )?(?:it|them|the (?:units|shares|rsus)|units|shares)|it|the (?:whole )?(?:\w+ )?(?:award|grant)) (?:has|have|is|are|shall be|will be|being) (?:fully )?vested\b/gi,
      " ",
    )
    .replace(/\b(?:there is |with )?no (?:one-year )?cliff\b/gi, " ")
    .replace(
      /\b(?:on|counting from|measured from|from) (?:the )?(?:date of grant|grant date|your first day(?: of employment)?|vesting commencement date|your start date|date you (?:start|started|join))\b/gi,
      " ",
    )
    .replace(
      /\b(?:which|that|this) (?:the )?(?:[A-Z]\w* )*(?:board|committee) is expected to approve\b.*$/i,
      " ",
    );
  text = text
    .replace(/\buntil fully vested\b|\bsubject to (?:that approval|its terms)\b/gi, " ")
    .replace(
      /\b(?:and )?(?:is|are|be) fully vested(?= (?:on|at|by|after|your|the)\b|\s{2})/gi,
      " ",
    );
  const rest = withoutYears(text);
  if (rest !== null) {
    facts.isFour = true;
    facts.hasSteps = true;
    text = rest;
  }
  let isUnclear = false;
  const percents = [...text.matchAll(/(\d{1,3}(?:\.\d+)?) ?(?:%|percent)/gi)].map(([, n]) =>
    Number(n),
  );
  if (percents.length === 4 && Math.abs(percents.reduce((x, y) => x + y, 0) - 100) < 0.01) {
    facts.isFour = true;
    facts.hasSteps = true;
    text = text.replace(/\d{1,3}(?:\.\d+)? ?(?:%|percent)/gi, " ");
  }
  if (
    /\bfirst four anniversaries\b|\b(?:first, second, third,? and fourth|1st, 2nd, 3rd,? (?:and|&) 4th)\b/i.test(
      text,
    )
  ) {
    facts.isFour = true;
    facts.hasSteps = true;
    text = text.replace(
      /\bfirst four\b|\bfirst, second, third,? and fourth\b|\b1st, 2nd, 3rd,? (?:and|&) 4th\b/gi,
      " ",
    );
  }
  for (const [pattern, what] of PARTS)
    text = text.replace(pattern, () => {
      if (what === "quarter") facts.hasQuarter = true;
      if (what === "month") facts.hasSteps = true;
      return " ";
    });
  text = text.replace(LENGTH, (all, count: string, unit: string, at: number, whole: string) => {
    const before = whole.slice(0, at);
    const after = whole.slice(at + all.length);
    const n = NUMBER[count.toLowerCase()] ?? Number(count);
    const per = { month: 12, quarter: 4 }[unit.toLowerCase()] ?? 1;
    const years = n / per;
    if (
      /quarterly|monthly|annual|installment|instalment|increment|parts|portions/i.test(all) &&
      n > 1
    )
      facts.hasSteps = true;
    if (years === 4) {
      facts.isFour = true;
      // "After four years" is all of it at the end, unless it says it comes in steps.
      if (
        /\b(?:after|at|on|completing|completion of|until|by|within|following|upon|in|end of)\W*(?:your |the |a )?$/i.test(
          before,
        ) &&
        !/installment|instalment|increment|parts|portions|quarterly|monthly|annual/i.test(all)
      )
        facts.isAtEnd = true;
    } else if (
      years === 3 &&
      /\b(?:remaining|next|following|subsequent|succeeding|over|across|for|then|thereafter,?|in|the)\W*(?:the )?$/i.test(
        before,
      ) &&
      // Three years are the rest of four only beside a first one.
      /\b(?:remain\w*|rest|balance|other|then|thereafter|next|following|subsequent|succeeding|after|first|1st|quarter|one-year|12-month)\b|\b(?:25|75)\b|\bthree[- ]quarters\b/i.test(
        said,
      )
    )
      facts.isRestOfFour = true;
    else if (years === 1 && /^\W*cliff\b/i.test(after)) facts.hasWait = true;
    else if (
      years === 1 &&
      /\b(?:after|at|on|following|first|of|completing|completion of)\W*(?:your |the )?(?:first )?$/i.test(
        before,
      )
    )
      facts.hasWait = true;
    // "Once a year", "a quarter".
    else if (years <= 1 && /^an? /i.test(all)) facts.hasSteps = true;
    else isUnclear = true;
    return " ";
  });
  if (isUnclear) return false;
  text = text
    .replace(
      /\b(?:after|at the end of|following|through) (?:your )?(?:year one|(?:the |your )?first year)\b/gi,
      () => {
        facts.hasWait = true;
        return " ";
      },
    )
    .replace(/\b(?:at|by|through) (?:the end of )?(?:year four|year 4|the fourth year)\b/gi, () => {
      facts.isAtEnd = true;
      return " ";
    })
    .replace(
      /,? so(?: that)? (?:the (?:award|grant)|it|they|you|all (?:of the )?(?:units|shares|rsus)|the (?:rsus|units|shares)) (?:is|are|will be) (?:fully|100%|completely) vested\b/gi,
      " ",
    );
  if (/\b(?:first|1st|one-year|12-month) anniversary\b|\bfirst year\b/i.test(text))
    facts.hasWait = true;
  if (
    /\b(?:each|every|per) (?:year|anniversary|(?:\w+ )?anniversary)\b|\bannually\b|\byearly\b/i.test(
      text,
    )
  )
    facts.isEveryYear = true;
  if (
    /\b(?:monthly|quarterly|annually|yearly|installments?|instalments?|each|every|equally|evenly|ratabl[ey])\b/i.test(
      text,
    )
  )
    facts.hasSteps = true;
  if (/\b(?:fourth|4th) anniversary\b/i.test(text)) facts.isAtEnd = true;
  text = text
    .replace(
      /\b(?:first|1st|fourth|4th) (?:year |month |quarter )?anniversar(?:y|ies)\b|\bfirst year\b/gi,
      " ",
    )
    // "After" a set time is a schedule. After anything else is a condition.
    .replace(
      /\b(?:after|upon|following|on|until|through)(?=\s{2,}|\s+(?:of |the |your |each |that,? |the date|vesting\b|which\b|cliff))/gi,
      " ",
    )
    .replace(/\bthereafter\b|\bafter that\b|\bfully[- ]vested\b(?= (?:at|on|by))/gi, " ");

  return isAllKnown(text);
}

const ORDINAL = "first|second|third|fourth|fifth|sixth|\\d{1,2}(?:st|nd|rd|th)";
/** Any time or share of the grant, whatever it comes to. */
const ANY_TIME: RegExp[] = [
  /\b\d{1,3}(?:\.\d+)? ?(?:%|percent\b)/gi,
  /\b\d{1,2}\/\d{1,3}(?:ths?|rds?)?\b/gi,
  LENGTH,
  /\b(?:(?:one|two|three|four|a|1|2|3|4)[- ])?(?:half|halves|thirds?|fourths?|fifths?|sixths?|eighths?|tenths?|twelfths?|sixteenths?)\b/gi,
  new RegExp(`\\b(?:${ORDINAL}|final|last)\\b`, "gi"),
  /\b(?:semi-?annual(?:ly)?|twice a year|half-yearly|bi-?annually)\b/gi,
  new RegExp(`\\b(?:years? |months? )?${COUNT}\\b`, "gi"),
  /\b(?:forty|fifty|seventy|eighty|ninety)\b/gi,
  /\b(?:further|another|other|additional)(?=\s+(?:$|half\b|percent\b|(?:of|on|vests?|vesting)\b))/gi,
  /\b(?:with )?no cliff\b|\b(?:no|nothing|no units) vests?(?:ing)?\b(?: (?:in between|before then|in the first year))?/gi,
  /\b(?:as follows|successive|consecutive|in between|spread|pieces?|become|becomes|entire|completes?|you are|period of|back-weighted|continuous|such that|so that|dates?|during|ending|takes place|shortly|one-time|mentioned above|(?:given|issued?|make)(?= (?:to )?(?:you|a)\b)|new employee|which means you'll own all of it)\b/gi,
  /\b(?:hundred|thousand)\b(?=[^$]{0,60}\(\$)/gi,
  /\b(?:after|upon|following|on|until|through|then|once|when(?= (?:you|they|it) (?:vest|reach|join|start)))\b/gi,
  /\b(?:fully|full|gradually|slowly|sooner|later|earlier|early|late|front-loaded|back-loaded|staggered|completed?|completing|completion|end|ends|mark)\b/gi,
];
/** Said near a grant, these can change how much it is, not only when it comes. */
const CHANGES_AMOUNT =
  /\b(?:refresh\w*|perform\w*|targets?|max\w*|min|minimum|most|least|options?|cash|approximate\w*|tentative\w*|similar|top-?up|retention|existing|current|old|repeat\w*|again|renew\w*|per|salary|bonus|plus|extra|more|only|if|unless|provided|depend\w*|subject)\b/i;
const OFTEN = /\b(?:each|every|annual(?:ly)?|yearly|(?:a|per) year)\b/i;
const VEST = /\b(?:vest\w*|unvested|schedule|installments?|instalments?|tranches?)\b/i;
/** "Annual base salary" says nothing of how often stock comes. */
const YEARLY_PAY =
  /\b(?:annual|yearly) (?:(?:base|gross|target|cash|performance) )*(?:salary|pay|bonus|compensation)\b|\b(?:per|a|each) year(?=,? (?:and|plus|with)\b)/gi;
/** Remarks that leave the amount alone. What isn't here has to be understood word by word. */
const KEEPS: RegExp[] = [
  /^any (?:units|rsus|shares) that (?:have not|haven't|are not|aren't) (?:yet )?vested (?:when|if) you leave (?:will be|are) (?:forfeited|cancell?ed|lost)\W*$/i,
  /^you must still be (?:working for us|employed|working here)(?: by us)? on (?:a|each|the) vesting date to receive the (?:units|rsus|shares) that vest(?: that day| then)?\W*$/i,
  /^you are responsible for any taxes due on the (?:award|grant)(?:, and we will (?:hold back|withhold) (?:shares|units) to pay them)?\W*$/i,
  /^you will be able to (?:view|see) the (?:award|grant) in your brokerage account(?: (?:after|once) you accept it)?\W*$/i,
  /^(?:any )?(?:unvested|un-vested) (?:units|rsus|shares|stock) (?:is|are|will be) (?:forfeited|cancell?ed|lost) (?:if|when) (?:you (?:leave|resign|quit)(?: or are (?:dismissed|let go))?|your employment ends(?: for any reason)?)\W*$/i,
  /^if you leave before then, (?:the|any|all) (?:unvested )?(?:units|rsus|shares) are (?:forfeited|cancell?ed|lost)\W*$/i,
  /^if you (?:die|become disabled|die or become disabled), all unvested (?:units|rsus|shares) vest (?:at once|immediately|in full)\W*$/i,
  /^if we let you go without cause before that date, vesting will accelerate in full\W*$/i,
  /^if you (?:go|are) on (?:unpaid )?leave\b[^.;$%]{0,40}, vesting pauses until you return\W*$/i,
  /^the value of the (?:shares|units|rsus) when they vest may be higher or lower\W*$/i,
  /^(?:the|your) vesting (?:schedule|dates) will be (?:set out|described|given|listed) in your award agreement\b[^$%]{0,60}$/i,
  /^the (?:compensation committee|board) will set the vesting (?:schedule|dates) when it approves the (?:grant|award)\W*$/i,
  /^you will (?:also )?participate in our equity program\W*$/i,
  /^each unit is the right to receive one share of common stock\W*$/i,
  /^you will need to open a brokerage account\b[^$%\d]{0,60}$/i,
  /^you keep what has vested and lose the rest\W*$/i,
  /^we will hold back enough (?:shares|units) to cover the required (?:withholding|taxes)\W*$/i,
  /^you will owe (?:income )?tax\w* when (?:the )?(?:units|shares|rsus) vest\W*$/i,
  /^the terms of the (?:[A-Z\d][\w&'-]* ){1,8}(?:and the related agreement )?apply\W*$/i,
];
/** The grant, what it's worth or the offer could still change. That blanks a four-year grant too. */
const GIVEN =
  "(?:grants?|awards?|equity|rsus?|restricted stock units?|offer|(?:stock|rsu|equity|grant|award|dollar) (?:amounts?|values?|figures?|numbers?)|amounts?|figures?|numbers?)";
const CHANGE =
  "(?:chang(?:e|ed)|differ|vary|adjust(?:ed)?|revis(?:e|ed)|amend(?:ed)?|modif(?:y|ied)|reduc(?:e|ed)|increased?|decreased?|lowered|raised|updated?|recalculated?|go up|go down|rise|fall|move|be (?:higher|lower|different|less|more|smaller|larger))";
const MAY_CHANGE = new RegExp(
  [
    `\\b${GIVEN}\\b(?! price)[^.;$]{0,60}\\b(?:may|might|could|can|(?:is|are) (?:likely|going|expected|bound) to|(?:is|are) subject to|(?:is|are) still)\\b(?: \\w+){0,2}? (?:be )?(?:${CHANGE}|changes?|adjustments?|revisions?|changing)\\b`,
    `\\b(?:may|might|could|can|right to|free to)(?: \\w+)? ${CHANGE}\\b[^.;$]{0,30}\\b${GIVEN}\\b`,
  ].join("|"),
  "i",
);
/** The same, pointing back from the next sentence: "Its value may change." */
const IT_MAY_CHANGE = new RegExp(
  `\\b(?:it|its (?:value|size|worth|amount)|this|that|these|those|they(?= (?:may|might|could|can|are)\\b))\\b[^.;$]{0,30}\\b(?:may|might|could|can|(?:is|are) (?:likely|subject) to)\\b(?: \\w+){0,2}? (?:be )?${CHANGE}\\b`,
  "i",
);
/** Someone has yet to say yes, whatever it's to. */
const NOT_YET =
  /\b(?:approv\w*|sign-?off|board|committee|directors)\b[^.;$]{0,80}\b(?:(?:has|have|had) not|hasn't|haven't|not yet|yet to|still|pending|outstanding|will (?:meet|vote|decide|consider|review|discuss)|(?:is|are) expected to|next meets?|meets next)\b|\b(?:not yet|yet to be|still (?:needs?|awaiting|waiting for|pending)|awaiting|awaits|pending)\b[^.;$]{0,40}\b(?:approv\w*|sign-?off|board|committee)\b/i;
/** The same before the grant, where "subject to approval" is about all that follows. */
const NEEDS_YES =
  /\b(?:subject to|contingent (?:up)?on|conditional (?:up)?on|depend\w* on|until|once|if|assuming|needs?|requires?)\b[^.;$]{0,40}\b(?:(?:approv\w*|consent|agree\w*|sign-?off)\b[^.;$]{0,30}\b(?:board|committee|directors|management|leadership|finance|executives?|headquarters|owners?)|(?:board|committee|directors|management|leadership|finance|executives?|headquarters|owners?)(?:'s)?\b[^.;$]{0,30}\b(?:approv\w*|consent|agree\w*|signs?[- ]?off))\b/i;
/** Whether the grant, or this offer of it, may not hold. Read wherever it's said. */
const MAY_NOT_HOLD =
  /\b(?:conditional (?:up)?on (?!(?:your )?(?:background|continued|employment))|evaporat\w*|negotiat\w*|profit(?:s|able|ability)?\b(?! sharing)|(?:targets?|goals?|milestones?) (?:is|are|was|were|being) (?:met|hit|reached)|(?:meet|hit|reach)(?:ing)? (?:\w+ ){0,3}(?:targets?|goals?|milestones?)|you (?:may|can|could) instead|instead (?:ask|choose|take|opt|pick)|as many options|you (?:pay|buy|purchase)\b[^.;]{0,20}\b(?:it|them|these|those)|out of your (?:wages|pay|salary|paychecks?)|(?:it's|it is|this is) a loan|(?:split|divide|trim|cut|reduce|shrink) (?:it|this|that|them|these)|budget (?:allowing|permitting)|owe back|(?:give|hand|pay|send) back (?:everything|all|any|the (?:shares|stock))|approved only|only (?:approved|the first)|supervisor on|(?:previous|old|former|earlier) (?:program|plan|version|draft)|no longer|retired with|promot(?:ed|ion)|repriced?|(?:cut|reduc\w+|scal\w+|multipl\w+|prorat\w+|pro-rated) (?:by|to|if|your|the|this|that|it)|instead of (?:stock|rsus?|equity|shares)|(?:halv|doubl|tripl)\w+)\b/i;
/** Why they give a grant, where the company can be named: "In connection with your hire, Alder Foods will grant you". */
export const GRANT_REASON =
  /^(?:as (?:part of your (?:package|offer)|an inducement)|in connection with your (?:hire|employment)|to recogni[sz]e|upon joining|we want every new|on the first (?:\w+ )?day of the month after you join)\b[^,$\d]{0,90},? (?=(?:so )?(?:you|you'll|we|(?:the company|[A-Z][\w&'.-]*(?: [A-Z&][\w&'.-]*){0,4}) will)\b)/i;
/** Who gives it, which every letter says. */
export const GIVER =
  /^\s*(?:the company|[A-Z][\w&'.-]*(?:,? [A-Z&][\w&'.-]*){0,4}),? (?=(?:will|is) (?:grant|award|issu|giv|mak)\w* you\b)/;

/** Whether a sentence leaves the grant's amount certain, whatever it says of when it comes. */
function keepsAmount(said: string): boolean {
  if (KEEPS.some((r) => r.test(said.trim()))) return true;
  const plain = said.replace(/[\u2019]/g, "'").replace(YEARLY_PAY, " ");
  const at = plain.search(VEST);
  // "RSUs worth $60,000 every year" is a grant a year. Only vesting can happen every year.
  if (
    OFTEN.test(at < 0 ? plain : plain.slice(0, at)) &&
    !/^\W*(?:\S+ ){0,6}anniversar/i.test(plain)
  )
    return false;
  // "$60,000 will vest each year for three years" could be the whole or a part.
  if (/\d[^.;%\d]{0,60}\bvest\w* (?:each|every|per)\b/i.test(plain) && !SHARE.test(plain))
    return false;
  let text = withoutAsides(said.replace(GRANT_REASON, " ").replace(GIVER, " "))
    .replace(YEARLY_PAY, " ")
    // "20% per year" is a share that vests, beside an amount that's already the total.
    .replace(
      /(?:%|percent|1\/\d{1,2}|third|fifth|quarter|half) (?:per|a|each|every) year\b/gi,
      "% ",
    )
    .replace(/\bif you (?:remain|are still|stay) employed\b/gi, " ");
  // A share of it has to be one that vests, not one that's paid some other way.
  if (SHARE.test(text) && !VEST.test(text) && !/\b(?:years?|months?|anniversar\w+)\b/i.test(text))
    return false;
  if (CHANGES_AMOUNT.test(text)) return false;
  // Shares that come to more than all of it.
  const shares = [...text.matchAll(/(\d{1,3}(?:\.\d+)?) ?(?:%|percent)/gi)].map(([, n]) =>
    Number(n),
  );
  if (shares.reduce((sum, n) => sum + n, 0) > 100.5) return false;
  for (const pattern of ANY_TIME) text = text.replace(pattern, " ");
  return isAllKnown(text);
}
const SHARE = /\d ?%|\bpercent\b|\b(?:half|thirds?|fourths?|fifths?|sixths?|quarter of)\b|\d\/\d/i;
/** The same, in a sentence that isn't beside the grant. A lone "it" there is about something nearer. */
const POINTS_FAR =
  /\b(?:above|below|figures?|numbers?|amounts?|totals?|package|piece|values?|former|latter)\b|\$|\d ?%/i;
/** Any time, share or condition. */
const TIMED =
  /\b(?:years?|yrs?|months?|quarters?|anniversar\w+|installments?|instalments?|schedule|halfway|half|thirds?|percent|until|unless|once|only|if|when|whenever|before|after|upon|except|however|instead|provided|contingent|depend\w*|conditional|condition|exact timing|delay\w*|defer\w*|accelerat\w*|forfeit\w*|release\w*|deliver\w*|hold|held|lock\w*|earlier|later|sooner|slower|faster)\b|\d ?%/i;
/** What else a letter talks about. A sentence with a time in it has to be about one of these. */
const ELSE =
  /\b(?:salary|base|payouts?|wages?|pay|paid|payroll|paychecks?|bonus\w*|commissions?|sign[- ]?on|signing|relocat\w*|moving|vacation|pto|time off|holidays?|sick|leave|parental|parents?|sabbatical|benefits?|insurance|health|medical|dental|vision|wellness|gym|stipend|allowance|reimburse\w*|expenses?|budget|401|retire\w*|pension|match\w*|start date|start|starts|started|starting|join\w*|first day|begin\w*|orientation|onboarding|training|offer|letter|sign|signed|signature|reply|respond|accept\w*|call|questions?|email|contact|background|references?|drug|screening|verif\w*|eligib\w*|i-9|visa|employment|at[- ]will|terminat\w*|resign\w*|notice|confidential\w*|agreement|policy|policies|handbook|review\w*|probation\w*|office|location|located|remote\w*|hybrid|on-?site|home|commut\w*|parking|travel\w*|hours|shift|weekends?|overtime|meet\w*|interview\w*|team|teams|manager|report\w*|laptop|equipment|phone|dress|lunch\w*|snacks?|desk|city|law|laws|arbitrat\w*|mediation|enrol\w*|coverage|premiums?|deductible|hsa|fsa|tuition|degree|license|certif\w*|(?<!of )course\w*|conference\w*|learning|founded|customers?|clients?|launched|hiring|hired|role|position|title|responsib\w*|duties)\b/i;
/** Something that happens to a company, which stock often waits for. */
const DEAL =
  /\b(?:ipo|go(?:es|ing)? public|public offering|listing|listed|liquidity|(?<!talent )acqui(?:red|res?|sition)|change (?:in|of) control|exit|merger|merges?|(?:company|business|firm|we) (?:is|are|were|gets?|be) (?:sold|bought)|sale of|sells?|lenders?|investors?)\b/i;
/** The grant is one of two things to pick from, or may not happen at all. */
const NOT_SURE =
  /\b(?:one or the other|either[- ]or|tick (?:the|a|one) box|which (?:one )?(?:you'd|you would|you) (?:like|prefer|want|choose|pick)|(?:your|a) choice (?:of|between)|choose (?:between|one|either)|pick (?:one|between)|not both|in place of|in lieu of|trade (?:it|this|some|all)|swap|opt(?:ed|ing)? (?:for|out|in)|(?:will|would|may|might|does|do)(?: not|n't) happen|won't happen|fall(?:s)? through|goes? through|regulators?|become part of|(?:joins?|joining) forces)\b/i;
/** Points back at the grant without naming it. */
const POINTS_BACK =
  /^(?:\W*|p\.?s\.?\W*|note:?\W*)(?:they|these|those|none|nothing|half|all of (?:it|them|these)|delivery|release|settlement|the (?:schedule|clock|four years|first (?:portion|part|quarter)|remainder|balance|rest|timing))\b/i;

/** "You get a third of it a year", straight after the grant. An offer can be called "it" too. */
const SAYS_IT = /\b(?:it|it's|they|them|these|those)\b/i;
const OF_OFFER = /\b(?:offer|letter|accept\w*|sign|questions?|benefits?|policy|policies)\b/i;

/** Set phrases with a "no" or a time in them that say nothing. */
const SET_PHRASES =
  /\b(?:(?:can't|cannot|can not|couldn't) (?:wait|be (?:happier|more \w+))|(?:don't|do not) (?:hesitate|be (?:shy|a stranger))|(?:said|say|says) (?:yes|hello|hi)|take your time|(?:talk|think) it over|rest assured|give (?:me|us) a|(?:if|when|whenever) (?:you're (?:in|around|nearby)|you (?:like|want to|need|have any|would like))|should (?:you|anything)[^.;$%\d]{0,40}(?=, (?:please |just )?(?:ask|call|write|email|get in touch|reach out|let (?:me|us) know))|once again|(?:one|first) of (?:us|the team)|more than (?:happy|welcome|glad)|all the best|(?:every|the very|very) (?:best|success)|all of us|(?:day|time) one|if you have any questions|years? to come)\b/gi;
/** Anything that could be about the grant: stock, amounts, times, conditions, second thoughts or someone else. */
const MATTERS = new RegExp(
  [
    "[\\d$%]",
    "\\b(?:rsus?|restricted|stock|shares?|sharing|shared|equity|grant\\w*|award\\w*|units?|vest\\w*|unvested|options?|refresh\\w*|package|schedule|piece|deal)\\b",
    "\\b(?:figures?|numbers?|amounts?|totals?|values?|worth|sums?|hal(?:f|ves?|ved)|thirds?|fourths?|quarters?|tenths?|one|two|three|four|five|six|seven|eight|nine|ten|dozen|hundred|thousand|sixty|percent|doubl\\w*|tripl\\w*|twice|times|less|fewer|more|most|least|rest|remainder|parts?|portions?|slices?|splits?|divid\\w*|minus|plus|extra|cuts?|reduc\\w*|gaps?|middle|first|last|next|second|backwards?|reverse\\w*|max\\w*|min|minimum|ceiling|caps?|capped|limit\\w*|estimat\\w*|ranges?|examples?|samples?|lower\\w*|higher|smaller|larger|bigger|trim\\w*|shr[aiu]nk\\w*|approv\\w*|budget|allowing|loans?|pool|taken)\\b",
    "\\b(?:years?|months?|annual\\w*|yearly|dates?|once|until|till|when|whenever|while|after|before|later|sooner|soon as|delay\\w*|wait\\w*|hold\\w*|held)\\b",
    "\\b(?:if|unless|except|provided|only|depend\\w*|subject|condition\\w*|contingent|instead|but|however|although|though|either|or|might|may|could|should|perhaps|maybe|assum\\w*|suppos\\w*|hypothetical\\w*|imagin\\w*|pretend\\w*)\\b",
    "\\b(?:no|not|none|nothing|never|neither|nor|without|\\w+n't)\\b",
    "\\b(?:still|decid\\w*|pending|drafts?|errors?|mistakes?|mistaken|sorry|oops|typo|wrong|ignore|disregard|scratch|correct\\w*|chang\\w*|final\\w*|confirm\\w*|cancel\\w*|kidding|jok\\w*|anyway|actually|rather|meant|means?|says?|said|speak|old|former|previous\\w*|earlier|used to|above|below|again|same|guess\\w*|rough\\w*|unpaid|forget|legal|terms?|clauses?)\\b",
    "\\b(?:he|she|his|hers?|him|they|their|theirs|them|someone|somebody|others?|another|else|give|gives|gave|given|belongs?|goes|replac\\w*|colleagues?|contractors?|part-timers?)\\b",
  ].join("|"),
  "i",
);
const WARM =
  "(?:welcom\\w+|pleas(?:ure|ed)|thrill\\w*|excit\\w+|delight\\w*|glad|happy|happiest|hop(?:e|ing)|thanks?|grateful|gratitude|congrat\\w*|proud|enjoy\\w*|love|great|good|best|wonderful|fantastic|amazing|special|official|joy|fun|honou?r|lucky?|sure|confident|believe|think|know)";
/** "It was a joy" and "you'll love it" point at nothing in the letter. "It was trimmed" does. */
const WARM_POINTERS = new RegExp(
  [
    `\\b(?:it|this|that)(?:'s| is| was| has| been| will| be| going| to| an?| the| such| so| really| truly)* (?=${WARM}\\b)`,
    "\\b(?:it|this|that) means (?:a lot|so much|the world)\\b",
    "\\b(?:love|like|enjoy) it(?= here| with us|\\W*$)",
    `\\b${WARM} that\\b`,
    "\\bto us that\\b|\\bthat's all(?: from us| for now)?(?=\\W*$)|\\bconsider(?:ing)? this(?=\\W*$)",
    "\\b(?:this|that|each|every|all|both) (?=(?:letter|role|team|company|place|week|day|person|step|one of you)\\b)",
  ].join("|"),
  "gi",
);
const POINTS_NEAR = /\b(?:it|its|it's|this|that|that's|these|those|both|each|everything|such)\b/i;
/** Could be about a grant and a purchase plan together, or either one. */
const POINTS_TO_TWO =
  /^\W*(?:both|either|neither|each of|the two|(?:all|each|everything|such benefits)(?: of (?:this|it|them|these|the above))? (?:is|are|may|might|will|can|depends?))\b|\b(?:in both\b(?! (?:[\w-]+,? ){1,6}(?:offices|locations|sites|cities|states|countries)\W*$)|(?:of|cancel|change|end|stop) both\b)/i;
/** "Either party may end this at any time" is about people, and "Either way" about nothing. */
const TWO_PEOPLE =
  /^\W*(?:both|either|neither)(?: of)? (?:you|us|party|parties|side|sides|the company|we|way|this (?:letter|offer|agreement))\b/i;
/** These still count in a sentence about something else, as in "Both are subject to the policy." */
const CONDITION =
  /\b(?:subject to|contingent|discretion\w*|depend\w*|approv\w*|requir\w*|cancel\w*|withdr\w*|reduc\w*|chang\w*|guarante\w*|paid)\b/i;
/** "Either the company or the board may cancel this" is about people, but also about the grant. */
const PEOPLE_DECIDE = /\b(?:approv|cancel)\w*\b(?!.*\b(?:employment|relationship)\b)/i;
/** "This is a full-time position, paid twice a month" and "If your start date changes, please let us know." */
const ABOUT_THE_JOB =
  /^\W*(?:this is (?:not )?an? (?:[\w-]+,? ){0,4}(?:position|role|job|(?:guarantee|contract|promise) of (?:continued )?employment)\b|if your? [^,]*, please\b)/i;
/** What makes one of those say something of the grant too. */
const ALSO_OF_GRANT =
  /\b(?:subject to|contingent|discretion\w*|depend\w*|approv\w*|cancel\w*|withdr\w*|reduc\w*|both|either|neither|it|they|them|these|those)\b|\bthis (?!is (?:not )?an? |role|position|job)/i;
const POINTS_TO_ONE = /\b(?:it|it's|this|that|that's|these|those|they|them)\b/i;
/** "It is paid each year" or "Subject to approval", where nothing says which one it's about. */
const OPENS_ON_ONE =
  /^\W*(?:(?:it|this|that|these|those|they) (?:is|are|was|were|will|may|might|can|could|has|have|does|do|gets?|comes?|depends?)|it's|that's|they're|subject to|but|only|if|unless|provided|pending|contingent|conditional)\b/i;
/** Openings, closings and good wishes. They say nothing that could be about the grant, however they're worded. */
const isSmallTalk = (said: string) => {
  if (/^\W*\d{1,2}\W*$/.test(said)) return true;
  const s = said
    .replace(/[\u2019]/g, "'")
    .replace(SET_PHRASES, " ")
    .replace(WARM_POINTERS, " ");
  return !MATTERS.test(s) && !POINTS_NEAR.test(s);
};
/** A short heading or label, such as "Benefits" or a name under the letter. */
const NAMES = /^\W*(?:[A-Z][\w'&-]*(?![\w'&-])[\s,:.]*){1,5}$/;

/** The sentences about the grant, and what they come to. */
export function timingOf(statements: string[]): { timing: Timing; about: string[] } {
  const facts: Facts = {
    isFour: false,
    hasWait: false,
    isRestOfFour: false,
    hasQuarter: false,
    hasSteps: false,
    isEveryYear: false,
    isAtEnd: false,
  };
  const about: string[] = [];
  let isUnclear = false;
  /** Whether something puts the amount in doubt, not only when it arrives. */
  let isAmountUnclear = false;
  /** The same, from a sentence whose every word is known, as in a list of all the pay. It only counts with a schedule. */
  let isListUnclear = false;
  let wasGrant = false;
  let hasGrant = false;
  const planOnly = planOnlyIn(statements);
  for (const [i, s] of statements.entries()) {
    // What comes next can still be about the grant before it, as in "Both depend on results."
    if (planOnly.has(i)) continue;
    const isTalk = isSmallTalk(s);
    const plain = s.replace(NOT_STOCK, " ");
    const isRetirement =
      RETIREMENT.test(s) &&
      !/\b(?:rsus?|restricted|shares?|equity|awards?|grants?|units?)\b/i.test(plain);
    const isGrant =
      OF_GRANT.test(plain) &&
      !isRetirement &&
      (CLEARLY_STOCK.test(plain) || !OTHER_PAY.test(plain));
    const straight = s.replace(/’/g, "'");
    const isUndecided =
      MAY_CHANGE.test(straight) ||
      (wasGrant && IT_MAY_CHANGE.test(straight)) ||
      NOT_YET.test(straight) ||
      (!hasGrant && !isGrant && NEEDS_YES.test(straight));
    if (isGrant) hasGrant = true;
    if (isUndecided || DEAL.test(s) || NOT_SURE.test(straight)) {
      isUnclear = true;
      isAmountUnclear = true;
    }
    if (MAY_NOT_HOLD.test(s)) isAmountUnclear = true;
    // What follows the grant can be about it without saying so, as in "That holds for the first tenth."
    const isBesidePlan =
      planOnly.size > 0 && !isTalk && (!TWO_PEOPLE.test(s) || PEOPLE_DECIDE.test(s));
    const isOfJob = ABOUT_THE_JOB.test(straight) && !ALSO_OF_GRANT.test(straight);
    if (wasGrant && !isGrant && !isRetirement && !ELSE.test(s) && !NAMES.test(s) && !isTalk) {
      isAmountUnclear = true;
      if (isBesidePlan && POINTS_TO_ONE.test(straight)) isUnclear = true;
    }
    const isEither =
      POINTS_TO_TWO.test(s) || (wasGrant && !isGrant && !isOfJob && OPENS_ON_ONE.test(straight));
    if (hasGrant && isBesidePlan && isEither && (!ELSE.test(s) || CONDITION.test(s))) {
      isUnclear = true;
      isAmountUnclear = true;
    }
    if (
      isGrant ||
      (wasGrant &&
        !isTalk &&
        (POINTS_BACK.test(s) || (SAYS_IT.test(s) && TIMED.test(s) && !OF_OFFER.test(s))))
    ) {
      about.push(s);
      if (!isRemark(s)) {
        const isKnown = understand(s, facts);
        if (!isKnown) isUnclear = true;
        if (!keepsAmount(s)) {
          if (isKnown) isListUnclear = true;
          else isAmountUnclear = true;
        }
      }
    } else if (
      TIMED.test(s.replace(/\belectronic delivery\b/i, " ")) &&
      !ELSE.test(s) &&
      !isTalk &&
      // An amount for each year on its own is a salary, unless it follows the grant.
      (wasGrant ||
        !/^[^a-z]*(?:[a-z']+\W+){0,3}\$[\d,.]+k? ?(?:\/|an?|per) ?(?:year|yr|annum)\W*$/i.test(s))
    ) {
      isUnclear = true;
      if (wasGrant || POINTS_FAR.test(s)) isAmountUnclear = true;
    }
    // A heading, a value under it or a sentence that carries on.
    wasGrant = isGrant || (wasGrant && s.length < 30);
  }
  const isPlain =
    (facts.isFour && (!facts.isAtEnd || facts.hasSteps)) ||
    (facts.isRestOfFour && (facts.hasWait || facts.hasQuarter)) ||
    (facts.hasQuarter && facts.isEveryYear);
  const saysWhen =
    isUnclear ||
    Object.values(facts).some(Boolean) ||
    statements.some((s) => /\bvest|\bcliff\b/i.test(s));
  const other = isAmountUnclear || (isListUnclear && saysWhen) ? "unclear" : "ask";
  if (isUnclear) return { timing: other, about };
  if (isPlain && (!facts.isRestOfFour || facts.hasWait || facts.hasQuarter))
    return { timing: "plain", about };
  return { timing: other, about };
}
