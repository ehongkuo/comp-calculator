// Sentences that talk about the letter, the job, people or places. A "both" or "this" in one isn't a grant or a benefit.

/** What can follow "this is a full-time position": how it's paid, where it is or who it reports to. */
const OF_A_JOB =
  "(?:,? ?(?:exempt|non-exempt|salaried|paid|twice|once|every|two|three|four|five|a|an|the|our|your|month|week|weeks|year|weekly|biweekly|bi-weekly|monthly|semi-monthly|based|located|in|at|on|with|and|reporting|reports|to|days|office|home|remote|hybrid|on-site|eligible|for|benefits|under|law|[A-Z][\\w.'-]*)(?![\\w'-]))*";
/** "This is a full-time position, paid twice a month" and "If your start date changes, please let us know." */
const ABOUT_THE_JOB = new RegExp(
  [
    `^\\W*[Tt]his is (?:not )?an? (?:[\\w-]+,? ){0,4}(?:position|role|job|(?:guarantee|contract|promise) of (?:continued )?employment)\\b${OF_A_JOB}\\W*$`,
    // "This role is not eligible for overtime."
    "^\\W*[Tt]his (?:position|role|job) is (?:not )?(?:eligible for overtime|exempt|non-exempt|salaried|full-time|hybrid|remote|on-site)\\b(?:,? (?:exempt|non-exempt|salaried|full-time|from|overtime|pay|and|under|federal|law))*\\W*$",
    "^\\W*[Ii]f your? [^,]*, please (?:let|tell|email|contact|call|ask|notify|update|write|reach|get in touch|sign|return|reply|respond|bring|read|review|send)\\b(?!.*\\b(?:package|pay|salary|may|might|could)\\b)",
  ].join("|"),
);
/** "It's a great team to join." */
const PRAISE =
  /^\W*(?:it|this)(?:'s| is) (?:an? )?(?:[a-z-]+ ){0,3}(?:team|place|company|culture|office|city)(?: to (?:be|work|join))?\W*$/i;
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
  const timeless = said.replace(/\bat any time\b/gi, " ");
  const rest = timeless.replace(POINTS_ELSEWHERE, " ");
  return rest !== timeless && !POINTS_ANYWHERE.test(rest);
};

/** Whether a sentence only talks about one of those, so it changes nothing said before it. */
export const isAside = (said: string) =>
  isOfTheLetter(said) ||
  PRAISE.test(said) ||
  (ABOUT_THE_JOB.test(said) && !ALSO_OF_GRANT.test(said));
