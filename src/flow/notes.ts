import { TAX_YEAR, type TwoStates, taxesPay } from "../math/fromPay";
import { surtaxStart } from "../math/massachusetts";
import { paidFamilyLeave } from "../math/newYork";
import type { IsoDate, Job } from "../model/pay";
import { income, isShown, type PartId, type Year } from "./flow";
import {
  bonusMonth,
  changesState,
  dateMatters,
  dateText,
  dollars,
  earnedPay,
  isBonusLeftOut,
  isIn,
  joined,
  possessive,
  RULES_CHECKED,
  saidBonusMonth,
  stateName,
  stockTiming,
  typedRates,
} from "./words";

// What "How we worked this out" says. It loads when that's opened, so the first load stays small.

/** The day a bonus counts as paid, and whether they move later that same month. */
function paidOn(date: IsoDate, job: Job): string {
  const isBeforeMove = job.places.some(
    ({ start }) => start && start.value > date && start.value.slice(0, 7) === date.slice(0, 7),
  );
  return `We count your bonus as paid on ${dateText(date)}${isBeforeMove ? ", before you move later that month" : ""}.`;
}

/** How a state they live in and another they work in share the tax. */
function twoStateNotes({ work, home, taxesAlone, credit, worksAtHome }: TwoStates): string[] {
  const [there, here] = [stateName(work), stateName(home)];
  if (taxesAlone)
    return [
      work === "DC"
        ? `DC can’t tax people who live somewhere else. ${taxesPay(home) ? `Only ${here} taxes this pay` : `${here} doesn’t tax pay`}.`
        : `Only ${here} taxes this pay, by an agreement with ${there}. It has conditions, such as not also having a home in ${there}.`,
    ];
  const from = work === "NY" ? "a New York office, even on days worked at home" : "work done there";
  const taxes = taxesPay(work)
    ? `${there} taxes pay for ${from}.`
    : `${there} doesn’t tax pay, so it adds nothing.`;
  const office = worksAtHome
    ? [
        "New York doesn’t tax days worked at home if the home counts as the employer’s own office. Few do, so we assume it doesn’t.",
      ]
    : [];
  if (!taxesPay(home)) return [`${taxes} ${here} doesn’t tax pay.`, ...office];
  const all = [`${taxes} ${here} taxes everything its residents earn, wherever they work.`];
  if (!taxesPay(work)) return all;
  const [giver, other] = credit === "work" ? [there, here] : [here, there];
  return [
    ...all,
    credit === "none"
      ? `${here} gives no credit for New York’s tax on work done at home, so both count in full.`
      : `${giver} takes ${possessive(other)} tax off its own, up to its own tax on the same pay.`,
    ...office,
    credit === "none"
      ? "We assume the employer takes out tax for only one of the two, whichever takes more. The rest is due at tax time."
      : `We assume the employer also takes out tax for ${here} when it’s more than ${possessive(there)}. If it doesn’t, the rest is due at tax time.`,
  ];
}

export function notes(job: Job, year: Year): string[] {
  const has = (id: PartId) => isShown(year.flow.parts[id]);
  const list = [
    `Tax rules are for ${Math.min(year.taxYear, TAX_YEAR)}, last checked ${RULES_CHECKED}.${year.taxYear > TAX_YEAR ? ` We raised them for inflation to ${year.taxYear}.` : ""}`,
    year.isCalendar
      ? `This is January to December ${year.taxYear}: your earlier job’s pay, then this job from its start date.`
      : "Each year is a year on the job, taxed like a full calendar year. A real first year usually covers part of one.",
    "An average month is the year divided by 12. Real months differ, since stock and bonuses arrive on set dates.",
  ];
  if (year.assumptions.includes("californiaTaxEstimated"))
    list.push(
      `California hasn’t published its ${year.taxYear} tax brackets. We raised its latest ones for inflation.`,
    );
  if (year.assumptions.includes("massachusettsTaxEstimated"))
    list.push(
      `Massachusetts’ ${TAX_YEAR} tax figures are still a draft. The final ones could change the tax a little.`,
    );
  const { salary, bonus, oneTimeCash } = year.flow.parts;
  const leave = paidFamilyLeave(year.taxYear);
  // Past this much cash pay the contribution stops growing, so stock can't change it.
  if (
    year.payrollStates.includes("NY") &&
    has("vesting") &&
    salary + bonus + oneTimeCash < leave.most / leave.rate
  )
    list.push(
      "We assume New York’s family leave contribution comes out of stock too. The state doesn’t say, and it’s at most a few hundred dollars a year.",
    );
  if (
    year.places.some(isIn("MA")) &&
    changesState(year) &&
    income(year.flow) > surtaxStart(year.taxYear)
  )
    list.push(
      `Massachusetts adds 4% past ${dollars(surtaxStart(year.taxYear))} of income taxed there. We assume that amount isn’t lowered for part of a year.`,
    );
  for (const { name } of typedRates(year))
    list.push(`${name}’s tax is one flat rate, with no brackets or deductions.`);
  if (year.places.some(isIn("NJ")) && has("hsa"))
    list.push("New Jersey taxes money going into an HSA, so its tax counts it.");
  if (year.places.some(isIn("PA")) && year.behind.pay.contributions.traditional > 0.5)
    list.push("Pennsylvania taxes money going into a traditional 401(k), so its tax counts it.");
  if (changesState(year) && has("state"))
    list.push(
      "Each state taxes what’s paid while someone lives there, even if it was earned before they moved in.",
    );
  list.push(...year.twoStates.flatMap(twoStateNotes));
  const OTHER_SIDE = "on the other side of a move, its state and city tax changes";
  const EARLIER_STATE =
    "If the real date is different, the part that a state someone left still taxes changes too.";
  if (year.datesMatter && has("bonus"))
    list.push(
      saidBonusMonth(job) && year.bonusPaid
        ? paidOn(year.bonusPaid, job)
        : `We count the bonus as paid at the start of ${bonusMonth(job)}. If the real date is ${OTHER_SIDE}.`,
    );
  else if (dateMatters(year, "bonus") && has("bonus") && !saidBonusMonth(job))
    list.push(`We count the bonus as paid at the start of ${bonusMonth(job)}. ${EARLIER_STATE}`);
  if (isBonusLeftOut(job, year))
    list.push(
      `We assume your bonus is paid at the start of ${bonusMonth(job)}, so none is counted in ${year.taxYear}.`,
    );
  if (year.datesMatter && year.stockArrives) {
    const [, , text] = stockTiming(year.stockArrives);
    list.push(
      has("vesting")
        ? `We assume ${text}. If some really arrives ${OTHER_SIDE}, which can be thousands of dollars.`
        : `We assume ${text}, so none is counted in ${year.taxYear}.`,
    );
  }
  if (!year.datesMatter && dateMatters(year, "stock") && year.stockArrives) {
    const [, , text] = stockTiming(year.stockArrives);
    list.push(`We assume ${text}. ${EARLIER_STATE}`);
  }
  const next = typedRates(year).map((r) => r.name);
  for (const { state, pay } of year.earnedBefore)
    list.push(
      `${stateName(state)} also taxes its part of ${joined(pay.map((kind) => earnedPay[kind]))} paid after someone leaves, by the months worked there.${next.length ? ` ${joined(next)} may tax that part too, which isn’t included.` : ""}`,
    );
  if (year.assumptions.includes("taxedByTwoStates"))
    list.push(
      "Two states tax that part. We count the credit the state they live in gives for the other’s tax.",
    );
  if (year.earnedBefore.some((e) => e.state === "CA" && e.pay.includes("oneTimeCash")))
    list.push(
      "California may not tax cash for moving away. We count it like sign-on cash, so that tax may be too high.",
    );
  if (year.assumptions.includes("leftStateStopsTaxing"))
    list.push(
      "A state someone left may still tax some of their stock or bonuses. That isn’t included.",
    );
  if (year.assumptions.includes("statePayrollTaxLeftOut"))
    list.push(
      `${joined(year.places.filter((p) => ["AK", "WA"].includes(p.state.value)).map((p) => stateName(p.state.value)))} takes a small payroll contribution that isn’t included.`,
    );
  if (has("vesting"))
    list.push(
      "The share price stays the same all year unless you move the slider.",
      "If selling shares doesn’t cover all the tax on them, the rest comes out of cash.",
    );
  if (year.assumptions.includes("age30"))
    list.push("Savings limits are the ones for a 30-year-old, since no age was entered.");
  if (has("match"))
    list.push(
      "The match is money for retirement, taxed when it’s taken out. Some employers take part of it back if someone leaves in the first few years.",
    );
  if (has("purchasePlan") || has("planShares"))
    list.push(
      has("planShares")
        ? "Shares kept from a stock plan aren’t taxed until they’re sold, so that tax isn’t counted here."
        : "The discount on stock plan shares sold right away owes income tax, but not Social Security or Medicare.",
      "We assume a standard stock plan, which tax law calls a Section 423 plan. Others tax the discount like pay.",
    );
  const savings = job.pay.filter((p) => p.kind === "employerSavings");
  const missing = joined([...(savings.some((p) => p.match401k) ? [] : ["401(k)"]), "HSA"]);
  list.push(
    savings.some((p) => p.hsaYearly)
      ? "Money an employer puts straight into an HSA is left out here, but any tax on it is counted."
      : `Money an employer puts straight into ${missing === "HSA" ? "an HSA" : "a 401(k) or HSA"} isn’t included.`,
  );
  return list;
}
