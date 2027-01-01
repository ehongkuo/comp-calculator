// How two states share the tax on someone who lives in one and works in the other. Sources are in README.md.
//
// Usually the state they work in taxes that work, the state they live in taxes everything, and the home state gives a
// credit for the other's tax.

/** Agreements between two states to tax pay only where the person lives, whichever of the two they work in. */
const AGREEMENTS: Record<string, string> = {
  DC: "MD VA",
  IL: "IA KY MI WI",
  IN: "KY MI OH PA WI",
  KY: "MI OH VA WV WI",
  MD: "PA VA WV",
  MI: "MN OH WI",
  MN: "ND",
  MT: "ND",
  NJ: "PA",
  OH: "PA WV",
  PA: "VA WV",
  VA: "WV",
};
const agree = (a: string, b: string) => !!AGREEMENTS[a]?.split(" ").includes(b);

/** Whether only the state they live in taxes their pay. DC can't tax anyone who lives somewhere else. */
export const isTaxedOnlyAtHome = (work: string, home: string) =>
  work === "DC" || agree(work, home) || agree(home, work);

/** Between California and these, the state they work in gives the credit, whichever of the two they live in. */
const CREDIT_WHERE_THEY_WORK = ["AZ", "OR", "VA"];
/** These give a credit for New York's tax on work done at home for a New York office. */
const CREDIT_FOR_NEW_YORK_OFFICE = ["CT", "MA", "NJ"];

/** Which of the two gives a credit for the other's tax. */
export function creditFrom(
  work: string,
  home: string,
  worksAtHome: boolean,
): "home" | "work" | "none" {
  if (work === "CA" && CREDIT_WHERE_THEY_WORK.includes(home)) return "work";
  if (home === "CA" && CREDIT_WHERE_THEY_WORK.includes(work)) return "work";
  // Most states only credit tax on work done somewhere else. California says so, and we found nothing on the others.
  if (worksAtHome && !CREDIT_FOR_NEW_YORK_OFFICE.includes(home)) return "none";
  return "home";
}
