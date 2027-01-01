// Sentences that talk about the letter, the job, people or places. A "both" or "this" in one isn't a grant or a benefit.

/** "This is a full-time position, paid twice a month" and "If your start date changes, please let us know." */
const ABOUT_THE_JOB =
  /^\W*(?:this is (?:not )?an? (?:[\w-]+,? ){0,4}(?:position|role|job|(?:guarantee|contract|promise) of (?:continued )?employment)\b|if your? [^,]*, please\b)/i;
/** What makes one of those say something of the grant too. */
const ALSO_OF_GRANT =
  /\b(?:subject to|contingent|discretion\w*|depend\w*|approv\w*|cancel\w*|withdr\w*|reduc\w*|both|either|neither|it|they|them|these|those|above|everything|nothing|amounts?|terms)\b|\bthis (?!is (?:not )?an? |role|position|job)/i;
/**
 * Words that point at the letter, the job, the people or the places, not the grant: "Both parties must approve changes to
 * this agreement", "You will work in both offices" and "Both health and dental plans require enrollment."
 */
const POINTS_ELSEWHERE = new RegExp(
  [
    "\\b(?:this|the|your|our) (?:\\w+ )?(?:agreement|letter|offer|contract|employment(?: (?:relationship|agreement))?|relationship)\\b",
    "\\b(?:both|either|neither)(?: of)? (?:the )?(?:party|parties|sides?)\\b",
    "\\bboth (?:(?!across|in|at|of|for|to|from|by|with|are|is|may|will|can|must)[\\w-]+,? ){0,6}?(?:offices|locations|sites|cities|states|countries)\\b",
    "\\b(?:both|either|neither) (?:(?:health|medical|dental|vision|life|disability|insurance|retirement|and|or|nor),? )+(?:plans?|coverage|insurance|benefits?)\\b",
  ].join("|"),
  "gi",
);
const POINTS_ANYWHERE =
  /\b(?:it|its|this|that|these|those|they|them|both|either|neither|above|below|everything|anything|nothing|none|all|any|amounts?|figures?|numbers?|values?)\b/i;
/** Whether what a sentence points at is all something else. "Either party may cancel this" still points at the grant. */
const isOfTheLetter = (said: string) => {
  const rest = said.replace(/\bat any time\b/gi, " ").replace(POINTS_ELSEWHERE, " ");
  return rest !== said && !POINTS_ANYWHERE.test(rest);
};

/** Whether a sentence only talks about one of those, so it changes nothing said before it. */
export const isAside = (said: string) =>
  isOfTheLetter(said) || (ABOUT_THE_JOB.test(said) && !ALSO_OF_GRANT.test(said));
