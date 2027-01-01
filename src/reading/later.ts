import { isAside } from "./aside";

// What the rest of the letter says of pay it already gave: that it may change, needs a yes, or was another figure.
// Straight after the pay, a sentence that points back at it has to be made only of words known here.

export type Pay = "salary" | "bonus" | "signOn" | "stock";

const NAMES: Record<Pay, RegExp> = {
  salary: /\b(?:salary|base|base pay|pay(?= (?:is|may|might|could|can|will)\b)|wages?)\b/i,
  bonus:
    /(?<!\b(?:sign(?:ing)?[- ]?on|signing|joining|welcome|hiring|retention|referral|relocation|spot) )\b(?:bonus(?:es)?|incentive)\b/i,
  signOn: /\b(?:sign(?:ing)?[- ]?on|(?:signing|joining|welcome|hiring) bonus)\b/i,
  stock: /\b(?:rsus?|stock|shares?|equity|grants?|restricted|awards?)\b(?! purchase)/i,
};
/** "Up to 6% of salary" is about a bonus or a match. */
const SHARE_OF_PAY =
  /(?:%|percent) of (?:(?:your|annual|base|eligible|gross|the) )*(?:salary|pay|compensation|earnings)\b/gi;
/** All of their pay at once. "Your offer may be revoked" puts every part of it in doubt. */
const ALL_PAY =
  /\b(?:compensation|package|offer|(?:these|the|all|any) (?:terms|figures|numbers|amounts))\b/i;
/** Something else the letter gives, so the doubt is about that. */
const ELSE =
  /\b(?:benefits?|insurance|medical|dental|vision|health|coverage|vacation|pto|time off|holidays?|leave|401|match\w*|retirement|espp|purchase plan|parking|stipend|allowance|relocation|referral|retention|commission|polic(?:y|ies)|handbook|duties|title|manager|schedule|hours|location|office|visa|travel|remote|lunch\w*|laptop|start date|probation\w*|overtime|agreement|employment)\b/i;

const YES =
  "approv\\w*|sign(?:s|ed)?[- ]?(?:it )?off|consent|ratif\\w*|authori[sz]\\w*|blessing|green light";
const ASKERS =
  "board|committee|directors|finance|leadership|management|executives?|ceo|cfo|manager";
/** Someone has yet to say yes. */
const NEEDS_A_YES = new RegExp(
  [
    `\\b(?:subject to|contingent (?:up)?on|conditional (?:up)?on|conditioned (?:up)?on|depend\\w* on|pending|awaiting|requires?|needs?|once|until|unless|if|after|upon|following|assuming|still)\\b[^.;]{0,60}\\b(?:${YES})\\b`,
    `\\b(?:${YES})\\b[^.;]{0,30}\\b(?:required|needed|pending|outstanding)\\b`,
    `\\b(?:${ASKERS})\\b[^.;]{0,20}\\b(?:must|has to|have to|needs? to|still|yet|could|may|might|will (?:decide|vote|consider|review)|decides?|has the final)\\b`,
    `\\b(?:recommend\\w*|propos\\w*|ask(?:ing)?)\\b[^.;]{0,20}\\b(?:board|committee|directors)\\b`,
  ].join("|"),
  "i",
);
/** The offer itself waiting on a check, which every letter says, is not this. */
const USUAL_CHECK =
  /\b(?:background|references?|drug|eligib\w*|verif\w*|i-9|right to work|(?:tax|withh)\w*)\b/i;

const LOSES =
  "chang\\w*|differ\\w*|vary|adjust\\w*|revis\\w*|amend\\w*|modif\\w*|reduc\\w*|lower\\w*|cut|shrink|drop\\w*|cancel\\w*|withdr\\w*|withh[eo]ld|revok\\w*|rescind\\w*|end|ended|stop\\w*|discontinu\\w*|suspend\\w*|eliminat\\w*|remov\\w*|pull\\w*|go away|take\\w* (?:it |this )?back|be (?:less|lower|different|smaller|higher|more)|move|not (?:be )?(?:paid|made|happen|receive)";
const MAY_LOSE = new RegExp(
  [
    `\\b(?:may|might|could|can|(?:reserves? the )?right to|free to|(?:is|are) (?:likely|expected|going) to)\\b[^.;]{0,40}\\b(?:${LOSES})\\b`,
    "\\b(?:subject to|open to) (?:\\w+ ){0,2}?(?:change|revision|adjustment|review|reduction|cancell?ation|withdrawal)s?\\b",
    "\\b(?:not|n't|never|no|nothing|none)\\b[^.;]{0,30}\\b(?:guarant\\w*|promis\\w*|final\\w*|certain|settled|assured|fixed|firm|confirmed|set in stone|count on)\\b",
    "\\b(?:sole|absolute|our|company's|complete|full|management's|board's|its|the) (?:\\w+ )?discretion\\b",
    "\\b(?:estimat\\w*|rough\\w*|ballpark|tentative\\w*|provisional\\w*|placeholder|preliminary|proposal|proposed|guess\\w*|approximate\\w*)\\b",
    "\\b(?:some years|may not|might not|(?:may|might|could) (?:be (?:zero|nothing|none)|go down|come down))\\b",
    "\\bdiscretionary\\b",
    "(?:\\bnot|n't|\\byet to)\\b[^.;]{0,20}\\b(?:approved?|ok(?:ay)?(?:ed)?|agreed?|signed|cleared)\\b",
    "\\bwaiting (?:to hear|on|for)\\b|\\b(?:still being|being|be) worked out\\b",
    "\\bto be (?:confirmed|decided|determined|finali[sz]ed)\\b",
    "\\bdepend(?:s|ing|ent)? on\\b",
  ].join("|"),
  "i",
);
/** How pay changes over the years, which takes nothing from what they start on. */
const OVER_TIME =
  /\b(?:from time to time|periodic\w*|annual(?:ly)?|yearly|(?:each|every|per) year|once a year|performance reviews?|merit|raises?|increases?)\b/i;
/** The offer lapsing when they do something, as every offer does. */
const IF_THEY =
  /\b(?:if|unless|until|should) (?:you(?! (?:accept|join|start)\b)|your|we do not|we don't|not|it is not|this is not)\b/i;
/** Ordinary small print on a grant. What it turns out to be worth isn't what they were granted. */
const WORTH_LATER =
  /\b(?:stock|share|market|future)(?:'s)? (?:price|value)|\b(?:number|amount) of (?:rsus?|shares|units)\b|\b(?:value of (?:the |your )?(?:shares|stock|rsus|units))\b|\bun(?:vested|earned)\b|\btax\w*\b/i;

/** Whether a sentence says pay may not hold, without saying which. */
const isDoubt = (s: string) =>
  (NEEDS_A_YES.test(s) && !USUAL_CHECK.test(s)) || (MAY_LOSE.test(s) && !USUAL_CHECK.test(s));

/** "No promises, though.", right after something and naming nothing. */
export const isBareDoubt = (s: string) =>
  isDoubt(s) && !ELSE.test(s) && !Object.values(NAMES).some((name) => name.test(s));

/** The same pay meant for several people. */
const SHARED =
  /\b(?:for|among|amongst|across|between|by|with) (?:(?:the|your|our|both|all) )?(?:(?:whole|entire|full) )?(?:team|group|department|staff|both of you|all of you|of you)\b/i;
/** "Actually, make that $112,000", "Yours will be $110,000" and "We have since lowered this to $70,000". */
const CORRECTS =
  /^\W*(?:actually|sorry|oops|correction|rather|instead|no,|yours|scratch|wait)\b|\bmake (?:that|it)\b|\b(?:lowered|raised|reduced|increased|changed|cut|bumped|moved|revised|updated|dropped) (?:\w+ ){0,3}?to \W?\d|\bshould (?:be|have been|read)\b|\b(?:is|it's) (?:now|really|actually)\b|\bmeant\b/i;

/** The other figure, whatever leads up to it: "The right number is $112,000" and "We've trimmed it to $7,500". */
const SETS =
  /\b(?:final|right|correct|actual|real|new|true) (?:figure|amount|number|salary|base|bonus|total)\b|\b(?:it|this|that|it's|that's)\b[^.;]{0,25}(?:\bto|\bis|\bbe|'s) \$/i;
const PAY_PERIODS = [12, 24, 26, 52];
/** "Here are the numbers we hope to get:", which covers all that follows. */
const HOPED =
  /\b(?:hop\w*|want\w*|aim\w*|try\w*|propos\w*|rough\w*|discuss\w*|thinking|ask\w*)\b[^.;]*:\W*$/i;

const POINTS =
  /^\W*(?:(?:and|but|also|so|however|though|note(?: that)?|please note(?: that)?),? )?(?:it|it's|its|this|that|that's|these|those|they|they're|both|either|the (?:figure|amount|number))\b(?! (?:offer|letter|role|position|job|agreement|team|week|email|document|summary|package|company)\b)/i;
/** What can be said of pay just given: how and when it's paid, and what it's made of. */
const KNOWN = new Set(
  "a an the this that these those it it's its they both is are be will shall has been was you you'll your yours we we'll our us i i'm of in on at by for from with to and or as per plus also each every all which amount figure number rate total sum paid payable pay payment payments made regular normal standard usual customary payroll paycheck paychecks payday schedule schedules practice practices accordance policy twice once month monthly week weeks weekly biweekly bi-weekly semi-monthly semimonthly year yearly annual annually annum quarter quarterly day days period periods equal equally installments instalments first second next one two three four twelve twenty-four twenty-six before after less gross applicable required tax taxes taxed taxable income withholding withholdings deductions subject salary base bonus sign-on signing cash grant rsus shares units stock award vest vests vesting over years months anniversary start date starting hire join joining comes works out equals about-to represents covers includes including full-time full time exempt non-exempt salaried position role hourly repay repaid returned return back must if leave resign within employed still when fully great strong solid generous competitive fair reviewed reflects experience level based target performance goals individual company addition on-target everything else same direct deposit end beginning calendar fiscal lump single early late march february january april recognition welcome help moving through part parts other like raise last job two five ten".split(
    " ",
  ),
);
const isKnown = (s: string) =>
  (s.match(/[A-Za-z][\w'-]*/g) ?? []).every((w) => KNOWN.has(w.toLowerCase()));

export type Later = { kind: "another" } | { kind: "check"; line: string };

/** What the letter says later, or just before, that changes one kind of pay. `own` is where that pay was given. */
export function laterOf(
  statements: string[],
  id: Pay,
  own: Set<number>,
  amounts: number[],
  isPay: (i: number) => boolean,
): Later | null {
  let first: Later | null = null;
  let isNear = 0;
  for (const [i, raw] of statements.entries()) {
    const s = raw.replace(/\u2019/g, "'");
    if (own.has(i)) {
      isNear = 2;
      // In the sentence itself, other rules read all but who has yet to say yes.
      if (
        NEEDS_A_YES.test(
          s.replace(/\b(?:less|subject to) (?:\w+ ){0,3}?(?:tax|withh)\w*/gi, " "),
        ) &&
        !USUAL_CHECK.test(s)
      )
        first ??= { kind: "check", line: raw };
      continue;
    }
    const near = isNear;
    isNear = Math.max(0, isNear - 1);
    if (HOPED.test(s) && !/\d/.test(s) && !ELSE.test(s)) first ??= { kind: "check", line: raw };
    const isAll = ALL_PAY.test(s) && !ELSE.test(s) && !IF_THEY.test(s);
    if (isAside(s) && !(isAll && isDoubt(s))) {
      // "This is a full-time position." is passed over.
      isNear = near;
      continue;
    }
    const named = s.replace(SHARE_OF_PAY, " ");
    const isNamed = NAMES[id].test(named);
    const isOther = (Object.keys(NAMES) as Pay[]).some((k) => k !== id && NAMES[k].test(named));
    const numbers = [...s.matchAll(/\$ ?(\d[\d,]*(?:\.\d+)?) ?(k\b)?|(\d+(?:\.\d+)?) ?%/gi)].map(
      (m) => Number((m[1] ?? m[3] ?? "").replaceAll(",", "")) * (m[2] ? 1000 : 1),
    );
    const isAbout = isNamed || (near > 0 && !isOther && !ELSE.test(s));
    const isNew = (n: number) =>
      !amounts.some((a) => a === n || PAY_PERIODS.some((p) => Math.abs(n * p - a) <= p));
    if (isAbout && (CORRECTS.test(s) || SETS.test(s)) && numbers.some(isNew))
      return { kind: "another" };
    if (isAbout && !numbers.length && SHARED.test(s) && (isNamed || POINTS.test(s)))
      return { kind: "another" };
    // Another promise of pay has its own words, which are about that.
    if (isPay(i)) {
      isNear = 0;
      continue;
    }
    const isBare = near > 0 && !isNamed && !isOther && !ELSE.test(s) && !ALL_PAY.test(s);
    const isHeld =
      (isNamed || isBare || (isAll && !isOther)) &&
      isDoubt(s) &&
      !(id === "stock" && WORTH_LATER.test(s)) &&
      !(id === "salary" && OVER_TIME.test(s));
    const isUnknown = near === 2 && !isOther && POINTS.test(s) && !ELSE.test(s) && !isKnown(s);
    // The grant has its own rules for what isn't known.
    if (isHeld || (isUnknown && id !== "stock")) first ??= { kind: "check", line: raw };
  }
  return first;
}
