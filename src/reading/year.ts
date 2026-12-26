/**
 * Whether the words suggest a year of pay isn't 12 months or the usual number of paychecks, such as a 13th month, or
 * pay over a school year. Multiplying one payment up to a year would then be wrong.
 */
export const hasOddYear = (text: string) =>
  /(?<![\d.,$])\b(?:(?:1[013-9]|[2-9])(?:th)?|nine|ten|eleven|thirteen(?:th)?|fourteen(?:th)?|fifteen(?:th)?)[- ](?!percent\b)(?:\w+ ){0,2}?(?:months?|salar(?:y|ies)|pay(?:ments?|checks?|days?)?|instal?lments?|times|periods?)\b|\b(?:school|academic) year\b|\b(?:every|each) (?:4|four) weeks\b|\bfour-weekly\b/i.test(
    text,
  );
