import { STATES } from "../model/states";
import { CODE } from "./places";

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
    "\\b(?:exercise|figure) \\d|\\b(?:this|training|workshop|classroom) (?:exercise|workshop|packet|module)\\b|\\btrainees:|\\bstudents? (?:should|will|can|must)\\b",
    "\\b(?:pretend|made[- ]up|invented|fake|bracketed)\\b|^(?:imagine|suppose)\\b|\\b(?:might|could|should|would) look like\\b|\\bfor practice\\b",
    "\\b(?:test (?:record|data|account|employee)|staging environment|demo (?:account|data)|model letter|downloadable|editable|no such (?:employee|person))\\b",
    "\\[(?:your|candidate|employee|company|employer|insert|name|date|job|position|manager|first|last|start|amount|salary|title)\\b[^\\]]*\\]|\\{\\{",
  ].join("|"),
  "i",
);
/** A heading that's only the word, or the word and a little more. */
const PRETEND_HEADING = new RegExp(`^\\W*(?:${PRETEND})\\b[^$\\d]{0,30}$`, "i");

/** Lessons, games, test systems and the like. */
const PLAYED = new RegExp(
  [
    "\\b(?:module|lesson|question|scene|role|worksheet|unit) (?:\\d+|[A-C])\\b[^$]{0,15}[:.,]|\\bexercise:|\\bcase study\\b|\\bworkshop\\b[^.]{0,30}\\b(?:participants?|rewrite|letter)\\b|\\bread the (?:passage|letter below)\\b|\\bthe letter below\\W*$",
    "\\b(?:uat|sandbox|staging|test) (?:environment|tenant|system|server)\\b|\\bsimulated\\b|\\bdummy\\b|\\blorem ipsum\\b|\\bno legal effect\\b|\\bactual values will\\b|\\bapril fool|\\bno such job\\b|\\bdoes not exist\\b",
    "\\bplayer!|\\b(?:your character|game card|prop document|mock negotiation|you (?:are|play|take) the part of)\\b|\\btake the part of\\b|\\bas a guide (?:when|for|to)\\b|\\btemplate (?:last|version|owner)\\b|\\bfields? in \\w+ populate\\b",
    "\\bacme\\b|\\banytown\\b|\\b(?:jane|john) (?:q\\.? \\w+|doe)\\b",
  ].join("|"),
  "i",
);
export const isNotReal = (lines: string[]) =>
  lines.some((l) => PLAYED.test(l) || NOT_REAL.test(l) || PRETEND_HEADING.test(l));

const SUBJECT =
  "offers?|positions?|roles?|jobs?|openings?|letters?|requisitions?|headcount|start date|documents?|versions?";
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
/** A stamp or a status, which stands alone: "VOID", "Status: lapsed", "Expired - do not sign". */
const STAMP = new RegExp(
  [
    "^\\W*(?:(?:offer|letter|document|current)? ?(?:status|state)\\W+)?(?:void(?:ed)?|superseded|replaced(?: (?:by|with))|expired|lapsed|withdrawn|rescinded|revoked|cancell?ed|declined|obsolete|archived|inactive)\\b(?! (?:if|after|unless|when|holidays?|checks?))",
    "\\b(?:do not|don't) (?:sign|use|rely on|return|act on)\\b(?! (?:until|before|if))",
    "\\b(?:obsolete|outdated|out[- ]of[- ]date|no longer current|audit (?:purposes|copy|trail)|historical (?:copy|record|purposes)|superseded (?:copy|version|letter))\\b",
    "\\b(?:did not|didn't|never) (?:receive|get|sign|return|respond|hear)\\b[^.;]{0,40}\\b(?:signature|signed|acceptance|response|reply|answer|time|deadline|back|it)\\b",
    "\\b(?:was|were) (?:only )?(?:open|valid|good|available) (?:for \\w+ )?(?:until|through|for|till)\\b",
    // Said of this letter, or the one below.
    `\\b(?:offer|letter|envelope|document|version|copy|one)\\b[^.;]{0,30}?\\b(?:replaced (?:by|with)|voided|inactive|retracted|terminated|rejected|scrapped|(?:auto\\w+ )?withdrawn|has ended|is over)\\b`,
    "\\b(?:status|state|outcome|result)\\b[^.;]{0,30}?[:=>][^.;]{0,20}?(?:expired|void|retracted|rejected|declined|withdrawn|inactive|closed|cancell?ed|superseded|rescinded|lapsed)",
    "\\bwithdrawal of (?:\\w+ ){0,3}offer\\b|\\b(?:rejected|declined) by\\b|\\bcandidate's (?:decline|withdrawal|rejection)\\b|\\bbacked out\\b",
    "\\bnot (?:the )?current(?: version)?\\b(?! (?:employ|work))|\\bno longer (?:in (?:effect|force)|works?|valid|active)\\b|\\breplaced in full\\b",
    "\\bdeadline (?:to \\w+ )?(?:has )?(?:passed|come and gone)\\b|\\b(?:time|days?|clock) (?:has )?r[au]n out\\b|\\bnot signed in time\\b|\\bnot (?:something )?you can still\\b",
    "\\b(?:newer|later|more recent|updated|amended) (?:letter|offer|version|one)\\b[^.;]{0,20}\\b(?:has|have|took|taken|is|was)\\b|\\brather than this (?:one|letter)\\b|\\bfresh offer\\b",
    "\\b(?:stay|staying|remain) (?:with|at) your (?:current|present) (?:employer|company|job)\\b|\\bturn(?:ing)? down (?:this|the|our|your)\\b|\\bclosed out\\b",
    "\\b(?:job|role|position|offer|arrangement) (?:\\w+ )?(?:isn't happening|is not happening|(?:to be )?at an end|has ended|below has)\\b|\\b(?:arrangement|offer) below to be at an end\\b",
    "\\b(?:tore|torn) up\\b|\\bscrapped\\b|\\bremoved this offer\\b|\\b(?:the )?old one\\b|\\boriginal (?:letter|offer) below\\b",
    "\\bS ?U ?P ?E ?R ?S ?E ?D ?E ?D\\b|\\bV O I D\\b|\\bE X P I R E D\\b",
  ].join("|"),
  "i",
);
/** Shouted anywhere, as only a stamp is. */
const SHOUTED =
  /\b(?:VOID|SUPERSEDED|EXPIRED|LAPSED|WITHDRAWN|RESCINDED|REVOKED|CANCELL?ED|DECLINED|OBSOLETE)\b(?! (?:IF|AFTER|UNLESS|WHEN))/;
/** What could happen, or the usual small print, which says nothing about now. */
const COULD =
  /\b(?:if|unless|may(?! \d)|until|reserves?|should you|in the event|might|could)\b|\bwill (?!not\b|no\b)/i;
/** Things only said when it's over, whoever says them. */
const OVER = new RegExp(
  [
    "\\b(?:called|calling|call) (?:it |this )?off\\b|\\bshelved\\b|\\bindefinite(?:ly)?\\b|\\bfrozen until\\b|\\buntil further notice\\b",
    "\\b(?:another|a different|other|internal) (?:applicant|candidate|person|transfer|hire)\\b|\\b(?:to|by|with) someone else\\b|\\bin a different direction\\b",
    "\\b(?:opening|seat|role|position|job|post|vacancy) (?:\\w+ ){0,3}?(?:filled|gone|taken|eliminated|cut)\\b|\\bnot go(?:ing)? ahead\\b",
    "\\b(?:back|backing) out\\b|\\btak(?:e|ing) back (?:the|this|our|your) offer\\b|\\bwithdrawing\\b|\\bretracting\\b|\\breversing (?:our|the|this)\\b|\\b(?:expired|withdrawn|rescinded|cancell?ed|void) offer\\b",
    "\\bturned (?:\\w+ ){0,3}?down\\b|\\bcandidate declined\\b|\\bdeclined (?:on )?\\d|\\b(?:formal|final) no\\b|\\bnot the right (?:move|fit|time)\\b|\\bout of consideration\\b|\\b(?:can't|cannot|won't) (?:start|accept|join|take the)\\b",
    "\\bunsigned\\b|\\b(?:record|copy|letter) archived\\b|\\bnever (?:been )?(?:issued|sent)\\b|\\b(?:copy|letter|version|offer) to follow\\b|\\bdestroy (?:it|this)\\b|\\bcontained (?:an )?errors?\\b",
    "\\b(?:wasn't|was not|weren't) (?:meant|intended) for you\\b|\\bsent (?:\\w+ )?(?:by mistake|in error)\\b|\\bother opportunities\\b|\\bdisappoint\\w*",
    "\\bstruck in (?:its|their) entirety\\b|\\bpulled (?:the )?funding\\b|\\bno longer an? (?:role|job|position)\\b|\\byour employment with us ended\\b|\\b(?:before|after) your separation\\b|\\breleased the headcount\\b|\\bnullified\\b",
    "\\b(?:filled|given) the (?:opening|role|job|position|seat)\\b|\\bold offer\\b|\\b(?:agreement|offer) abandoned\\b|\\bconsider the \\w+ abandoned\\b|\\bwindow (?:has |is )?(?:shut|closed|passed)\\b|\\bmoved on to other\\b|\\bno thanks\\b|\\bi passed (?:it |this )?up\\b",
  ].join("|"),
  "i",
);
const TURNED_DOWN_ANOTHER =
  /\bturned down (?:another|other|a competing|several) (?:\w+ )?(?:offers?|jobs?|roles?)\b/i;
export const isOff = (statements: string[]) =>
  statements.some((said) => {
    const s = said.replace(TURNED_DOWN_ANOTHER, "");
    return ((OFF.test(s) || STAMP.test(s)) && !COULD.test(s)) || SHOUTED.test(s) || OVER.test(s);
  });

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
/** One they've moved on from. */
const FIRST_PROPOSAL = /\bfrom (?:our|the) (?:first|earlier|original|initial) proposal\b/i;
/** Talk of numbers that aren't agreed yet. */
const NOT_AGREED = new RegExp(
  [
    "\\b(?:proposal|placeholder|ballpark|indicative|give or take|in principle|along these lines|possible (?:package|offer|salary)|sketch (?:out|of))\\b",
    "\\b(?:figures?|numbers?|amounts?|terms|salary|pay|base)\\b[^.;]{0,40}\\b(?:estimates?|estimated|may move|might move|could move|up or down)\\b|\\broughly (?:where|what)\\b",
    "\\b(?:in|under|remain in|still in) negotiations?\\b|\\bstill negotiating\\b|\\bback and forth\\b|\\bno agreement\\b|\\byour counter\\b",
    "\\b(?:hasn't|haven't|has not|have not|not|hasn't been|yet to) (?:yet )?(?:been )?(?:signed off|sign(?:ed)? off|approved?|authori[sz]ed?|ratif(?:y|ied)|agreed?|confirmed?)\\b|\\bapprovers?\\b|\\bapproval status\\b|\\bstill (?:sitting|waiting|with)\\b",
    "\\bwaiting to hear\\b|\\bcome back to you once\\b|\\bput forward\\b|\\bwho will decide\\b|\\bpending (?:\\w+ )?(?:budget|review|funding|finance|leadership|executive)\\b|\\bbudget review\\b",
    "\\b(?:nothing|none)\\b[^.;]{0,30}\\bfinal\\b|\\bnot (?:a |represent a )?commitment\\b|\\bmaking it official\\b",
    "\\b(?:hoping|hope|intend|plan|planning|expect) to (?:be able to )?(?:offer|make you|extend)\\b|\\bwe'd be able to\\b|\\bwhat would you say\\b|\\bwould (?:this|that|these) \\w+(?: \\w+)? work for you\\b",
    "\\b(?:if|once|when|until|unless|provided|should|assuming|contingent (?:up)?on|depend\\w* on)\\b[^.;]{0,60}\\b(?:contract is|the \\w+ contract|win the|funding|investors?|series [a-e]\\b|council|legislature|budget|client (?:agrees|renews|signs)|goes ahead|go ahead)\\b",
    "\\bcan't promise\\b|\\bcannot (?:promise|guarantee) (?:that )?(?:this|the) (?:salary|pay|amount)\\b",
    "\\b(?:hoping|aiming|trying|like) to land\\b|\\bi'm guessing\\b|\\bif we were to\\b|\\b(?:plan|going|want) to counter\\b|\\bfloat (?:some|a few|these)\\b|\\b(?:will|she'll|he'll|i'll|to) request for (?:me|you)\\b|\\bnothing has been\\b|\\bopen points\\b",
    "\\b(?:our|an|my|rough) estimate\\b|\\bestimated (?:compensation|salary|pay|base)\\b|\\bhaven't been selected\\b|\\bshould you be (?:the|our|selected)\\b|\\brequested (?:salary|(?:new )?pay|compensation|base)\\b|\\bhas (?:not|n't) (?:verified|been (?:released|issued|sent))\\b",
    "\\brecommended you (?:at|for)\\b|\\bdecision is expected\\b|\\bwill not exist unless\\b|\\bratification\\b|\\bmy target for you\\b|\\braised concerns\\b|\\bletter of intent\\b|\\bcontemplate\\b|\\brough (?:cut|draft|idea|numbers)\\b|\\bnegotiate from\\b",
    "\\bwins? the (?:bid|contract|award)\\b|\\bwe would anticipate\\b|\\bstill has to (?:sign|approve|agree)\\b|\\bbeing reviewed\\b",
  ].join("|"),
  "i",
);
/** A job anyone could apply for. */
const ADVERT =
  /^\W*(?:now|we're|we are) hiring\b|\bapply\b[^.;]{0,30}\b(?:resume|cover letter|application)\b|\b\d+ applicants\b|^\W*(?:about the (?:job|role)|what we're looking for|who we're looking for|job (?:posting|advert\w*))\W*$|\bposted \d+ (?:hour|day|week)s? ago\b/i;
export const isWaiting = (statements: string[]) =>
  statements.some(
    (s) =>
      ADVERT.test(s) ||
      (NOT_AGREED.test(s.replace(FIRST_PROPOSAL, "")) &&
        !/\b(?:rsus?|shares?|stock|grants? of|equity|board|bonus(?:es)?)\b/i.test(s)) ||
      (WAITING.test(s) &&
        !OTHER_YES.test(s) &&
        (OF_OFFER.test(s) || /^\W*(?:pending|awaiting)\b/i.test(s))) ||
      (UNSETTLED.test(s) &&
        !/\b(?:commission|bonus|benefits?|rsus?|shares?|stock|grants?|equity|board)\b/i.test(s)),
  );

/** Written to someone about another person's pay, such as a manager. */
const NOT_THEIRS =
  /\byour (?:team member|direct report|new hire(?! (?:stock |equity |rsu )?(?:grant|award|equity|stock|rsus?|restricted)\b)|cost cent(?:er|re))\b|\b(?:hire|starter|joining|member) (?:on|of|for) your team\b|\b(?:she|he)(?:'ll| will) be (?:your|our)(?: \w+)? [A-Z]|\btheir (?:new |starting )?(?:salary|terms)\b|\b(?:his|her) (?:\w+ ){0,2}?(?:salary|pay|offer|bonus|compensation|raise|terms)\b|\b(?:the candidate|he|she) (?:will|would|has|is) (?:\w+ )?(?:receive|get|earn|be paid|accept\w*|sign\w*)\b/i;
const HE_OR_SHE = /\b(?:he|she|his|him|her|hers)(?:'ll|'s|'d)?\b/i;
const THEIR_PAY =
  /\b(?:salar(?:y|ies)|pay|paid|pay ?(?:stub|slip|check)|wages?|rate|package|base|compensation|income|earn(?:s|ed|ings)?|numbers|offer(?!(?:ed|ing)? you))\b/i;
const ANOTHER_PERSON = new RegExp(
  [
    "(?!.*\\b(?:relocation|coverage|enroll?|cover)\\b)\\b(?:my|your|our) (?:sister|brother|wife|husband|spouse|partner|roommate|friend|son|daughter|client|colleague|coworker|co-worker|replacement)(?:'s)?\\b[^.;]{0,60}\\b(?:salary|pay|wage|rate|job|offer|package|numbers|position|earn\\w*|agreed)\\b|\\b(?:agreed|gave|giving|offered|paying)\\b[^.;]{0,20}\\b(?:your|my|our) (?:replacement|colleague|coworker|client)\\b|\\bspouse's\\b",
    "\\bjoins your team\\b|\\b(?:people|person|anyone|members?|employees?) (?:on|in) your (?:team|squad|group|department)\\b|\\bas (?:the )?hiring manager\\b|\\bsupervisor of record\\b",
    "\\b(?:for|negotiated) (?:\\w+ )?my (?:client|sister|brother|son|daughter|friend)\\b|\\bemployee named above\\b|\\bthe applicant\\b|\\b[Rr]ecruiter comments\\b|\\b[Tt]he (?:person|candidate) you referred\\b|\\bnew hire:? (?:[A-Z]\\.|[A-Z][a-z]+)|\\bfor [A-Z][a-z]+ [A-Z][a-z]+, (?:incoming|our new|the new)\\b",
    "\\b(?:they|we|company) (?:offered|gave|are paying|pay) [A-Z][a-z]+\\b|\\bletter sent to (?:Mr|Ms|Mrs|Dr)\\b|\\b(?:earnings|income|salary|pay) of (?![A-Z][a-z]+(?:[ -][A-Z][a-z]+)? (?:Hundred|Thousand))[A-Z][a-z]+ [A-Z]",
  ].join("|"),
);
/** Sent to a manager or anyone else who isn't the one being hired. */
const TO_ANOTHER = new RegExp(
  [
    "\\byour (?:candidate|applicant|finalist|(?:new|incoming|future|newest) (?:\\w+ )?(?:report|hire|employee|starter|team member|colleague|associate))\\b(?! (?:stock |equity |rsu )?(?:grant|award|equity|stock|rsus?|restricted)\\b)",
    "\\bfor hiring managers\\b|\\(hiring manager\\)|\\b(?:you are|you're) (?:listed as )?(?:the|a) (?:hiring )?manager (?:for|of|on)\\b",
    "\\bcongratulat(?:e|ing) (?:her|him|them|[A-Z][a-z]+)\\b",
    "\\b(?:once|when|after|if|until) (?:she|he|they|the candidate|the employee) (?:signs?|accepts?|starts?|joins?|returns?|arrives?)\\b",
    "\\b(?:his|her|their) (?:signed |offer |new |employment )*(?:letter|paperwork|terms|offer|supervisor|attorney|visa)\\b|\\bterms (?:he|she) (?:signed|accepted)\\b|\\bwent out to (?:her|him|your)\\b|\\b(?:a )?cc recipient\\b|\\bsigner:",
    "\\b(?:beneficiary's|loan applicant|prospective tenant|landlord|noncustodial|subpoena|consular officer|benefits broker|agency partner|hiring teams|from the interview panel|credit union,? (?:for|as)|verification (?:request|of employment))\\b|\\bverif(?:y|ies) that\\b|\\bas (?:the |her |his |department |authorized )(?:\\w+ )?(?:attorney|head|signatory|supervisor)\\b",
    "\\bkey the following\\b|\\bone of your direct reports\\b|\\byour (?:son|daughter|client|contractor)\\b[^.]{0,80}\\b(?:terms|letter|employment|converted|offer)\\b|\\bcreate accounts for\\b|\\bthe individual named\\b|\\bat the request of our\\b|\\bour (?:incoming|staff) (?!orientation)\\w+ (?:\\w+, )?(?:dr|ms|mr)\\b|\\bour (?:incoming|staff) (?:\\w+ ){1,3}?(?:member|director|officer|executive)\\b",
    "\\bmy (?:sister|brother|roommate|daughter|son|wife|husband|partner|fianc[\u00e9e]e?|friend)\\b[^.?!]{0,60}\\b(?:letter|offer|got|says|salary|pay)\\b|\\bwrong attachment\\b|\\bnot yours\\b|\\bawaits no (?:further )?action from you\\b|\\byou interviewed\\b|\\byou budgeted\\b",
    "^(?:honey|mom|dad|babe),|\\bi got it!|\\bi got from\\b[^.]{0,40}\\b(?:morning|today|yesterday)\\b",
  ].join("|"),
  "i",
);
/** "Tobias's letter", "extending to Dmitri". Capitals tell a name from a word. */
const NAMED_ANOTHER =
  /\b(?!Company|Employer|Employee|Today|Monday|Tuesday|Wednesday|Thursday|Friday)[A-Z][a-z]+'s (?:letter|paperwork|offer|terms|salary)\b|\b(?:extend(?:ing|ed)|gave|letter|given) (?:it )?to (?:(?:Mr|Ms|Mrs|Dr)\.? )?[A-Z][a-z]+\b(?! (?:Resources|Department))|\b[A-Z][a-z]+; (?:his|her) letter\b|\b[Yy]our new [a-z ]{3,30}, [A-Z][a-z]+ [A-Z][a-z]+\b|\bincoming employee [A-Z]|\bnew hire (?:grant|award|equity) for [A-Z][a-z]+\b/;
/** Capitals that aren't a person: the reader by their part in the letter, kinds of pay, days and places. */
const NOT_A_PERSON =
  "(?!(?:You|Your|We|Our|It|This|That|These|Those|The|They|There|If|As|In|On|At|All|Any|Each|Both|New|And|But|For|Employees?|Executives?|Associates?|Hires?|Company|Employer|Corporation|Board|Management|Payroll|Participants?|Members?|Salar(?:y|ies)|Pay|Paychecks?|Payments?|Wages?|Bonus(?:es)?|Commissions?|Compensation|Overtime|Incentives?|Equity|Stock|RSUs?|Shares?|Units?|Grants?|Awards?|Options?|Dividends|Relocation|Expenses?|Reimbursements?|Benefits?|Base|Annual|Target|Sign|Signing|Total|Gross|Net|Full|Part|Regular|Employment|Work|Position|Offer|Base|Vacation|PTO|Holidays?|Sick|Severance|Mon|Tues?|Wednes|Thurs?|Fri|Satur|Sun|January|February|March|April|May|June|July|August|September|October|November|December)(?:day)?\\b)";
const TITLED = "(?:Mr|Ms|Mrs|Mx|Dr|Miss)\\.? [A-Z][\\w'-]+";
const NAME = `(?:${TITLED}|${NOT_A_PERSON}[A-Z][a-z'-]+(?: [A-Z]\\.)?(?: [A-Z][\\w'-]+){0,2})`;
/**
 * Someone other than "you" is the one offered, hired or paid. A rule about who, whatever the rest says. The reader's own
 * name counts too, since we can't tell whose it is.
 */
const PAYS_A_PERSON = new RegExp(
  [
    // "We have offered Dov Merrin a base salary", "hired Ms. Tarn as", "pay Dov $140,000".
    `\\b(?:offer(?:ed|ing|s)?|pa(?:y|ys|id|ying)|awarded|granted|give|gave|giving) ${NAME},? (?:an?|the|our|this|his|her|their|\\$|\\d)(?![\\w])`,
    `\\b(?:hir(?:ed?|ing)|promot(?:ed?|ing)|appoint(?:ed|ing)?|employ(?:ed|s|ing)?|recruited|brought on|bring(?:ing)? on|start(?:ed|ing)?) ${NAME},? (?:an?|the|our|\\$|\\d|at|as|with|for)(?![\\w])`,
    `\\b(?:offer(?:ed|ing|s)?|hir(?:ed?|ing)|pa(?:y|ys|id|ying)|employ(?:ed|s|ing)?) ${TITLED}`,
    // "Dov Merrin will be paid", "Ms. Tarn has accepted", "Dov starts at $140,000".
    `(?:^|[^\\w])${NAME}(?:, [^,.;]{1,60},)?(?: (?:will|would|shall|has|had|have|is|was|is to|has been|had been|is being|will be|would be|shall be|'ll|to)){0,2} (?:be |been |being )?(?:(?:offered|paid|hired|employed|promoted|appointed) (?:an?|the|our|as|at|by|with|in|on a|\\$|\\d)|(?:earns?|earning|makes?|making|receives?|gets?|accept(?:s|ed)?|starts?|joins?|joining|starting) (?:an?|the|our|us|as|at|with|\\$|\\d)[^.;]{0,60}(?:salary|pay|offer|\\$ ?\\d))`,
    // "Dov Merrin will be granted RSUs", "Dov gets $90,000 of stock".
    `(?:^|[^\\w])${NAME}(?:, [^,.;]{1,60},)? (?:(?:will|would|shall|has|is|was|is to|has been|will also)(?: also)? )?(?:(?:be |been |being )?(?:granted|awarded|given|issued|eligible for)|receives?|gets?) (?:(?:an?|the|our|new|initial|additional|\\$ ?[\\d,.]+[KkMm]?|\\d[\\d,]*)(?: (?:in|of|worth of))? ){0,3}(?:(?:sign-on|signing|annual|yearly|restricted|company|equity|stock|new[- ]hire) ){0,2}(?:RSUs?|stock|shares|units|options|equity|bonus|grant|salary)\\b`,
    `(?:^|[^\\w])${TITLED}'s (?:\\w+ ){0,3}(?:salary|pay|offer|compensation|start date|notice|employment|terms)`,
    `(?:^|[^\\w])${TITLED} (?:(?:will|would|shall|has|is|was) )?(?:be |been |being )?(?:paid|earns?|starts?|joins?|joining|hired|accept\\w*|offered|employed|promoted|appointed)\\b`,
    `^\\W*(?:${TITLED}:|[Nn]ew (?:starter|employee|joiner|colleague):)`,
    // "A salary of $140,000 for Mr. Merrin", "offered to Dov Merrin".
    `\\b(?:salary|pay|compensation|offer|package|terms|wages?)\\b[^.;]{0,40} (?:for|to|of) ${TITLED}`,
    `\\b(?:offered|made|extended|awarded|granted|payable|paid) to ${NAME}(?=[ ,.;]|$)`,
    `\\b[A-Z][a-z]+ [A-Z][a-z]+'s (?:\\w+ ){0,3}(?:salary|pay rate|wages?|offer|start date|compensation)\\b`,
    // "Your employee, Dov Merrin", "your tenant".
    "\\b[Yy]our (?:(?:former|current|prospective|departing|own) )?(?:employee|staff member|tenant|borrower|patient|student|applicant|worker)(?:'s\\b|,? [A-Z][a-z]+ [A-Z]|[,.;]|$)",
  ].join("|"),
);
/** What only someone writing about another person says. */
const OF_THEIRS =
  /\b(?:his|her) (?:\w+ ){0,2}?(?:notice|start date|employment|references?|background|role|position|tenure|departure|last day|duties)\b/i;
/** "Return the signed letter to Dana Orrin" is what the reader does. */
const SENT_BACK = /\b(?:return|send|email|forward|submit|deliver)\b[^.;]{0,60}\bto\b[^.;]*/i;
// A list of ways to write about someone else always misses some, so this asks the opposite: does it say the reader is the
// one hired or paid? A bare list of terms can't, and is taken as theirs. Anything that speaks to someone or of someone has
// to.

const THEIR_JOB =
  "(?:salary|pay|base|role|position|job|title|appointment|compensation|bonus|start date|first day|start|employment|manager|supervisor|package|sign-on|signing|equity|grant|rsus|offer(?! to)|offer letter|promotion|raise|new hire (?:grant|award|equity)|office|work location|place of work|duties|paychecks?|home)";
/** Said to the one being hired or paid. */
const HIRES_THE_READER = new RegExp(
  [
    "\\b(?:offer(?:ing|ed)?|hire|hiring|employ|employing|appoint|promote|promoting|pay|paying|award|grant|bring|bringing|start|starting|welcome|welcoming|have|having) you(?! (?:some|any|more|help|advice|to (?:approve|review|confirm|sign off|process|look)|back|for|know|asked|requested))\\b",
    `\\byour (?:(?!(?:of|the|a|an|for|on|to|in|and|or|with|about|hires?|employees?|team|staff|candidates?|colleagues?|approv\\w*|review|reports?|open)\\b)[\\w-]+ ){0,3}${THEIR_JOB}\\b(?! (?:budget|range|proposal|request|approval|opening|posting|requisition|offered|for (?:the|a|an|our)|filled|to (?:Mr|Ms|Mrs|Dr|[A-Z])))`,
    "\\byou(?:'ll| will| would|'d| shall| can)(?: also)? (?:be (?:paid|based|working|joining|starting|reporting|eligible|granted|awarded|employed|earning|our|an?|the|entitled|part of|responsible|receiving)|receive|earn|start|begin|join|report|work|make|get|lead|serve|have)\\b(?! (?:a (?:copy|call|chance|reminder|note)|an? (?:email|alert)|the (?:signed|chance|final say)|to (?:approve|sign off|budget)))",
    "\\byou (?:are|be|have been|were)(?: also)? (?:being )?(?:offered|hired|selected|promoted|appointed|awarded|eligible (?:for|to)|granted|joining|employed)\\b|\\byou're (?:hired|in|joining|getting|promoted|eligible|our (?:new|next|first))\\b|\\byou got (?:the|this) (?:job|role|position)\\b",
    "\\b(?:join|joining|join up with|be part of|coming (?:to|on board)) (?:us|our|the (?:team|company|firm|family|crew))\\b|\\b(?:love|like|thrilled|happy|excited|delighted|want|glad|pleased)\\b[^.;]{0,20}\\bfor you to (?:join|be|work|start|come)\\b",
    "\\bwelcome (?:to|aboard)\\b|^\\W*welcome\\W*$|\\bcongrat(?:s|ulations)\\b(?! (?:on (?:your|the|a) (?:\\w+ )?(?:hire|team|addition)|to (?!you)))",
    "\\b(?:confirms?|repeats?|outlines|summari[sz]es|contains|is|here's|here is|below is|see|accept|sign) (?:our|the|this|your) (?:(?:formal|written|official|full|verbal) )?offer\\b(?! (?:to|for|we (?:made|sent)|that (?:went|was)|approval|form))|\\b(?:to accept|accepting) this offer\\b",
    "\\bI (?:will|shall|agree to) (?:be paid|earn|receive|start|accept)\\b|\\bI accept\\b",
  ].join("|"),
  "i",
);
/** A contract calls the reader by their part in it. */
const PARTY =
  /\b(?:Employee|Executive|EMPLOYEE|EXECUTIVE) (?:shall|will|agrees|is|SHALL|WILL|AGREES)\b/;
/** Its heading says it's an offer or terms, not a form about one. */
const TITLE =
  /^\W*(?:(?:subject|re)\W+)?(?:(?:[\w&'.-]+ ){0,4}?(?:offer|job offer|offer letter|offer summary|offer of employment|offer details|offer terms|summary of (?:terms|offer)|terms of (?:employment|offer)|employment (?:agreement|contract|offer|terms|letter)|compensation (?:summary|details|package|statement|overview)|total (?:rewards|compensation)(?: summary)?|pay summary|promotion letter))\b(?!.*\b(?:approv\w*|request\w*|form|requisition|review|draft|panel|accepted|declined|extended|to (?:Mr|Ms|Mrs|Dr|[A-Z])))/i;
/** Written to a part of the company, or to anyone at all. */
const TO_A_DESK =
  /^\W*(?:(?:dear|hi|hello|hey|to|attn|attention)\W+)(?:the )?(?:[\w&]+ ){0,2}?(?:payroll|hr|human resources|finance|accounting|accounts|benefits|it|operations|recruiting|talent|legal|counsel|registrar|records|desk|help ?desk|department|team|office|committee|board|all|both|everyone|managers?|hiring manager|supervisor|colleagues|sirs?|madam|landlord|lender|underwriter|officer|whom)\b/i;
/** Speaks to someone, asks for something, or speaks of someone. */
const SPEAKS =
  /^\W*(?:dear|hi|hello|hey|to|from|cc|re|attn|subject|good (?:morning|afternoon|evening))\b|^[A-Z][a-z]+(?: [A-Z][a-z]+)?,$|\b(?:you|your|yours|you'\w+|please|kindly|my|mine|i|i'm|he|she|his|her|hers|him|they|their|them|someone|(?<!in[- ])person|people|individual|employees?|staff|new hire|hired?|starter|joiner|candidate|applicant|appointee|headcount|replacement|successor|worker|incumbent|colleague|contractor|graduate|tenant|borrower|client|spouse|approved|approve|requisition|ticket|minutes|memo|confirm\w*|process|enroll?|filled|appointment|appointed|named?)\b/i;
/** Someone's name. A company or a town can look like one, which only leaves a list blank. */
const NAMES_A_PERSON = new RegExp(
  `(?:^|[^\\w])(?:${TITLED}|${NOT_A_PERSON}[A-Z][a-z'-]+ ${NOT_A_PERSON}[A-Z][a-z'-]+(?! (?:Inc|LLC|Ltd|Corp|Co|Company|Group|Labs?|Holdings)\\b)|${NOT_A_PERSON}[A-Z][a-z]+ (?:joins|starts|begins|reports|moves|accepted|signed|earns)\\b)`,
);
const isNotToldTheirs = (statements: string[]) => {
  const all = statements.map((s) => s.replace(/’/g, "'"));
  if (all.some((s) => HIRES_THE_READER.test(s) || PARTY.test(s)))
    // A desk can be told about its own reader's pay by no one but a mistake.
    return all.some((s) => TO_A_DESK.test(s)) && !all.some((s) => /\boffer(?:ing)? you\b/i.test(s));
  if (all.slice(0, 4).some((s) => TITLE.test(s))) return false;
  return all.some((s) => SPEAKS.test(s) || NAMES_A_PERSON.test(s.replace(US_CITY, " ")));
};

export const isAboutSomeoneElse = (statements: string[]) =>
  isNotToldTheirs(statements) ||
  statements.some(
    (s) =>
      // What a family gets from the job is about the reader's own offer.
      !/\b(?:relocat\w*|coverage|enrol\w*|insurance)\b/i.test(s) &&
      (NOT_THEIRS.test(s) ||
        TO_ANOTHER.test(s) ||
        NAMED_ANOTHER.test(s.replace(SENT_BACK, " ")) ||
        ANOTHER_PERSON.test(s) ||
        PAYS_A_PERSON.test(s.replace(/’/g, "'")) ||
        OF_THEIRS.test(s) ||
        (HE_OR_SHE.test(s) && THEIR_PAY.test(s))),
  );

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
    "\\bstep up to\\b|\\b(?:introductory|regular|phase \\w+) compensation\\b|\\bupon conversion\\b|\\bbring you in at\\b|\\bcommences? on completion\\b|\\b(?:begins?|starts?) (?:in )?month \\d|\\bpay progression\\b|\\bbootcamp\\b|\\bapplies for the initial\\b",
    "\\b(?:until then|in the (?:meantime|interim)|up to that point)\\b",
  ].join("|"),
  "i",
);
/** "The salary shown" or "the amount above", with words about when. */
const THE_AMOUNT =
  /\b(?:amounts?|figure|salary|rate|level|pay|compensation|base|scale|number|package|wages?)\b[^.;$]{0,25}\b(?:shown|given|stated|described|listed|quoted|indicated|above|below|here)\b|\bthe (?:listed|stated|quoted|full|higher|agreed) (?:amount|salary|package|number|base|rate|pay|figure)\b/i;
const WHEN =
  /\b(?:until|after|once|upon|only|initially|begins?|beginning|reached|rising|lower|smaller|less|step up|right away|activated|promotion|completion|differs?|year[- ](?:two|three|one|2|3)|(?:second|third) year|month \w+ onward|when)\b/i;
const LOWER_FIRST = new RegExp(
  [
    "\\b(?:lower|smaller|reduced|entry|temporary|trainee|starter|probationary) (?:\\w+ )?(?:rate|pay|wage|salary|amount|tier|paycheck|compensation)\\b",
    "\\b(?:compensated|classified|paid)(?: and paid)? as an? \\b|\\bramp(?:[- ]up)? period\\b|\\bfrom month \\w+ (?:onward|on)\\b|\\bpay (?:moves|steps|goes|rises) (?:up )?to\\b|\\braise you to\\b|\\bcomes? in year\\b",
    "\\b(?:beginning|starting|from|as of) (?:in |with )?your (?:second|third|2nd|3rd) year\\b[^.;]{0,40}\\b(?:salary|pay|base)\\b",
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
    if (NOT_PAY.test(s) && !/\bsalary\b/i.test(s)) return false;
    if (LOWER_FIRST.test(s) || (THE_AMOUNT.test(s) && WHEN.test(s) && !/\$/.test(s))) return true;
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
const ABROAD =
  /\b(?:Canada|Ontario|British Columbia|Alberta|Qu[ée]bec|Manitoba|Saskatchewan|Nova Scotia|Toronto|Vancouver|Montr[ée]al|Calgary|Ottawa|United Kingdom|UK|England|Scotland|London|Ireland|Dublin|Germany|Berlin|Munich|France|Paris|Netherlands|Amsterdam|Spain|Madrid|Barcelona|Poland|Warsaw|Switzerland|Zurich|Israel|Tel Aviv|India|Bangalore|Bengaluru|Hyderabad|Mumbai|Pune|Australia|Sydney|Melbourne|Brisbane|New Zealand|Auckland|Singapore|Hong Kong|Japan|Tokyo|Mexico City|Guadalajara|Brazil|Hamburg|Seoul|Korea|Taipei|Taiwan|Shanghai|Beijing|Shenzhen|China|Stockholm|Sweden|Copenhagen|Denmark|Oslo|Norway|Helsinki|Finland|Lisbon|Portugal|Milan|Italy|Vienna|Austria|Brussels|Belgium|Prague|Budapest|Hungary|Bucharest|Romania|Manila|Philippines|Dubai|Abu Dhabi|Kuala Lumpur|Malaysia|Jakarta|Indonesia|Bogot[áa]|Buenos Aires|Argentina|Chile|S[ãa]o Paulo|Cape Town|Johannesburg|South Africa|Nairobi|Lagos|Nigeria|Cairo|Istanbul|Bangkok|Thailand|Vietnam|Hanoi|Edinburgh|Chennai|Krak[óo]w|GmbH|Labour|T4 slip|KiwiSaver|Skilled Worker|superannuation|PAYE|National Insurance|CPP|Bermuda|Jamaica)\b|\b(?:Jamaican|Bermud(?:a|ian)|Bahamian|Barbadian|Trinidad(?:ian)?|Fijian|Namibian|Taiwan(?:ese)?|Belize|Cayman) dollars\b|\b(?:German|French|Dutch|British|Irish|Indian|Japanese|Korean|Canadian|Australian|Mexican|Spanish|Italian|Swiss|Polish|Swedish|Brazilian|Chinese|Israeli) (?:subsidiary|entity|payroll|tax(?:es)?|law|contract|labou?r|pension)\b|\b[a-z]+-denominated\b|, (?:ON|BC|AB|QC)\b/;
/** "Warsaw, IN" and "Dublin, Ohio" are here. */
const US_CITY = new RegExp(
  `\\b[A-Z][\\w.]*(?: [A-Z][\\w.]*){0,2}, (?:${Object.values(STATES).join("|")}|${CODE})\\b`,
  "g",
);
/** Taxes and savings only another country's paystub has. */
const FOREIGN_STUB =
  /\b(?:CPP2?|QPP|RRSP|EI (?:premiums?|contributions?|\$?\d)|T4|PAYE|KiwiSaver|HMRC|TFN)\b|(?:^|\t|[([|/,] ?)EI(?=\t|$|[ \])|/,])|\b(?:employment insurance|canada pension|national insurance|superannuation|provident fund|provincial tax)\b|\b(?:Ontario|Qu[ée]bec|British Columbia|Alberta|Manitoba|Saskatchewan|Nova Scotia|New Brunswick|Newfoundland)\b/i;
export const isForeignStub = (lines: string[]) => lines.some((l) => FOREIGN_STUB.test(l));
/** Offices and colleagues elsewhere say nothing about where this job is. */
const ELSEWHERE =
  /\b(?:travel\w*|visit\w*|trips?|colleagues|teammates|counterparts|(?:additional|other) (?:sites|offices|locations)|(?:sites|offices) in)\b/i;
export const isAbroad = (statements: string[]) =>
  statements.some(
    (s) =>
      ABROAD.test(s.replace(US_CITY, " ")) &&
      !(ELSEWHERE.test(s) && !/\b(?:based|paid|pay|payroll)\b/i.test(s)),
  );

/** An equity figure that's for one year, so it isn't the whole grant. */
export const isStockYearly = (statements: string[]) =>
  statements.some(
    (s) =>
      /\b(?:equity|stock|shares?|rsus?|grants?|awards?)\b/i.test(s) &&
      /\bper-year\b|\bannual (?:amount|value|grant|award)\b|\bone year at a time\b|\bonly your first year\b|\beach (?:january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|fall|autumn|winter)\b|\bnew (?:block|batch|grant|award) (?:of \w+ )?(?:each|every)\b/i.test(
        s,
      ),
  );
