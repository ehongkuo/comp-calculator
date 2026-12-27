import { type Assumption, type EarnedPay, type Problem, TAX_YEAR } from "../math/fromPay";
import { surtaxStart } from "../math/massachusetts";
import { paidFamilyLeave } from "../math/newYork";
import { limits } from "../math/taxEngine";
import { utcDate } from "../math/util";
import type { IsoDate, Job, Person, Place, Step, Value } from "../model/pay";
import { STATES } from "../model/states";
import {
  type Amounts,
  type Flow,
  income,
  isShown,
  PARTS,
  type PartId,
  type Period,
  ROUNDING,
  TAXES,
  type Year,
} from "./flow";

// Everything the money flow says. Plain words, at most two sentences at a time.

/** When someone last compared src/math with the official sources in its README. */
const RULES_CHECKED = "December 21, 2026";

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const dollars = (value: number) =>
  `${value < 0 ? "−" : ""}$${number.format(Math.abs(value))}`;
/** A share price, which can have cents: $50 or $47.50. */
const priceOf = (value: number) =>
  `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(".00", "")}`;
const priceRange = (prices: number[], change = 0) => {
  const [low = "", high] = [prices[0], prices.at(-1)].map((p) =>
    priceOf((p ?? 0) * (1 + change / 100)),
  );
  return low === high ? low : `${low} to ${high}`;
};
export const per = (period: Period) =>
  ({ month: "a month", year: "a year", oneMonth: "that month" })[period];
export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
/** A rounded amount. One too small to round up to anything still says it's there. */
export const amount = (value: number, period: Period) =>
  value === 0 ? `Under $${ROUNDING[period].unit}` : dollars(value);
/** With spending entered, what's left is no longer all of the take-home cash. */
export function label(id: PartId, flow: Flow) {
  if (id === "cash" && isShown(flow.parts.spending)) return "Cash left over";
  // Beside shares bought through a stock plan, "stock you keep" could mean either.
  if (id === "stock" && isShown(flow.parts.planShares)) return "Vested stock kept";
  return PARTS[id].label;
}
export const percent = (value: number, flow: Flow) =>
  `${Math.round((value / Math.max(1, income(flow))) * 100)}%`;

/** "Sep 1, 2026". */
export const dateText = (date: IsoDate) =>
  utcDate(date).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
/** A part's percent of the pay. Null for money from savings, and what it helps cover, since that isn't pay. */
export function share(id: PartId, flow: Flow): string | null {
  const usesSavings =
    id === "fromSavings" ||
    (isShown(flow.parts.fromSavings) && (id === "cashPay" || id === "spending"));
  if (usesSavings) return null;
  const text = percent(flow.parts[id], flow);
  return text === "0%" ? "<1%" : text;
}

export const stateName = (code: string) => STATES[code] ?? code;
const isIn =
  (...states: string[]) =>
  (place: Place) =>
    states.includes(place.state.value);
/** States whose real brackets we use. */
const hasBrackets = isIn("CA", "NY", "MA");
/** Moving in or out of New York City isn't a move between states. */
const changesState = ({ places }: Year) => places.length > 1 && !places.every(isIn("NY"));
const earnedPay: Record<EarnedPay, string> = {
  stock: "stock",
  stockDiscount: "stock discounts",
  bonus: "bonuses",
  oneTimeCash: "sign-on cash",
};
/** The places taxed at a rate the person typed. */
const typedRates = (year: Year) =>
  year.places.flatMap((p) =>
    p.taxRatePercent ? [{ name: stateName(p.state.value), ...p.taxRatePercent }] : [],
  );
const joined = (items: string[]) => new Intl.ListFormat("en-US").format([...new Set(items)]);
const possessive = (name: string) => `${name}’${name.endsWith("s") ? "" : "s"}`;
/** "2027 taxes for a full year", or only "2026 taxes" for a real year, which can start partway through. */
export const rulesText = ({ taxYear, isCalendar }: Year) =>
  `${taxYear} taxes${isCalendar ? "" : " for a full year"}`;
/** What each state takes from paychecks. */
const payrollTaxes: Record<string, string> = {
  CA: "disability insurance",
  NY: "family leave and disability insurance",
  MA: "family and medical leave",
};

export function sampleTitle(job: Job) {
  const salary = job.pay.find((p) => p.kind === "salary")?.yearly.value ?? 0;
  return `Sample: a ${dollars(salary)} job in ${stateName(job.places[0]?.state.value ?? "")}`;
}

export function problemText(problem: Problem, job: Job): string {
  if (problem.kind === "unsupportedState")
    return `We don’t have ${stateName(problem.state)}’s tax rules yet. Enter its tax rate to see your numbers.`;
  if (problem.kind === "not100Percent") {
    const isStock = job.pay.some((p) => p.id === problem.pieceId && p.kind === "stockGrant");
    return `The ${isStock ? "stock" : "sign-on cash"} schedule doesn’t add up to 100%. Change its amounts until it does.`;
  }
  if (problem.kind === "taxYear")
    return problem.why === "beforeJob"
      ? "This job starts after that year. Choose a later year."
      : "We don’t have tax rules for a year that early. Choose a later year.";
  return {
    salary: "Enter a yearly salary above $0. We can’t show a job without one yet.",
    state: "Choose the state you work in, so we can work out taxes.",
    sharePrice: "Enter a share price, so we can turn shares into dollars.",
    jobStart: "Enter the date the job starts. Other dates in this pay count from it.",
  }[problem.what];
}

const isUnsure = (value: Value<unknown> | null) => !value || value.source === "assumed";

/** What someone can change when they tap a guess. */
export type Topic =
  | "state"
  | "start"
  | "move"
  | "earlier"
  | "filing"
  | "bonus"
  | "stock"
  | "stockDates"
  | "prices"
  | "sales"
  | "signOn"
  | "k401"
  | "stockPlan"
  | "hsa"
  | "age";
/** One thing we assumed: how to say it after "We assumed", and the amounts it makes a guess. */
export type Guess = {
  text: string;
  marks: PartId[];
  /** How the home page lists it. Tapping it opens the question that changes it, or without one, how it's worked out. */
  asks?: { topic: Topic | null; name: string; value: string };
};

/** Where they lived before this job, for pay from an earlier one. */
export const isEarlier = (job: Job, place: Place) =>
  !!place.start && !!job.start && place.start.value < job.start.value;
/** The questions that ask about one of the job's places. */
function topicOf(job: Job, place: Place | undefined): Topic {
  if (!place || place.start?.value === job.places[0]?.start?.value) return "state";
  return isEarlier(job, place) ? "earlier" : "move";
}

/** With `period`, also the guesses that only change what a single month brings. */
export function guesses(person: Person, job: Job, year: Year, period: Period = "year"): Guess[] {
  const { choices } = person;
  const { parts } = year.flow;
  const has = (id: PartId) => isShown(parts[id]);
  const incomeTaxes: PartId[] = year.places.some(hasBrackets)
    ? ["federal", "state", "city"]
    : ["federal"];
  const list: Guess[] = [];
  const guess = (text: string, ...marks: PartId[]) => list.push({ text, marks });
  /** A guess they can change. */
  const ask = (
    topic: Topic | null,
    name: string,
    value: string,
    text: string,
    ...marks: PartId[]
  ) => list.push({ text, marks, asks: { topic, name, value } });
  const years = (steps: Step[]) => Math.max(1, ...steps.map((s) => s.monthsAfterStart / 12));
  const over = (n: number) => (n > 1 ? `over ${Math.ceil(n)} years` : "within a year");

  if (person.filing.source === "assumed")
    ask(
      "filing",
      "Filing status",
      person.filing.value === "single" ? "Single" : "Together",
      person.filing.value === "single" ? "you file as single" : "you file together",
      ...incomeTaxes,
    );
  for (const p of job.pay) {
    if (p.kind === "stockGrant" && p.vesting.source === "assumed")
      ask(
        "stock",
        "Stock arrives",
        `Evenly ${over(years(p.vesting.value))}`,
        `stock arrives ${over(years(p.vesting.value))}`,
        "vesting",
        "stock",
        ...TAXES,
      );
    if (p.kind === "oneTimeCash" && p.payments.source === "assumed") {
      const isAtStart = p.payments.value.every((s) => s.monthsAfterStart === 0);
      const when = over(years(p.payments.value));
      ask(
        "signOn",
        "Sign-on cash paid",
        isAtStart ? "When you start" : `${when[0]?.toUpperCase()}${when.slice(1)}`,
        `sign-on cash is paid ${isAtStart ? "when you start" : when}`,
        "oneTimeCash",
        ...TAXES,
      );
    }
  }
  if (has("vesting") && choices.whenSharesVest.source === "assumed")
    ask(
      "sales",
      "New shares",
      { sellForTax: "Some sold for tax", sellAll: "All sold", keepAll: "All kept" }[
        choices.whenSharesVest.value
      ],
      {
        sellForTax: "some shares are sold to cover tax",
        sellAll: "all shares are sold as they arrive",
        keepAll: "no shares are sold",
      }[choices.whenSharesVest.value],
      "stock",
    );
  if (choices.percent401k.source === "assumed" && !has("k401"))
    ask("k401", "401(k)", "None", "no 401(k)");
  if (choices.type401k.source === "assumed" && has("k401"))
    ask(
      "k401",
      "401(k) type",
      choices.type401k.value === "roth" ? "Roth" : "Traditional",
      `a ${choices.type401k.value} 401(k)`,
      ...incomeTaxes,
    );
  if (choices.hsaCoverage.source === "assumed" && has("hsa"))
    ask(
      "hsa",
      "HSA covers",
      choices.hsaCoverage.value === "self" ? "Just you" : "Your family",
      `an HSA for ${choices.hsaCoverage.value === "self" ? "one person" : "a family"}`,
      "hsa",
    );

  // Shares sold right away turn the discount into taxed cash. Shares kept are neither until they're sold.
  const soldPlan: PartId[] = has("planShares") ? [] : ["cash", "federal", "state", "city"];
  const fromPlan: PartId[] = ["purchasePlan", "planShares", ...soldPlan];
  for (const p of job.pay)
    if (
      p.kind === "stockPurchasePlan" &&
      p.discountPercent.source === "assumed" &&
      has("purchasePlan")
    )
      ask(
        "stockPlan",
        "Stock plan discount",
        `${p.discountPercent.value}%`,
        `a ${p.discountPercent.value}% stock plan discount`,
        ...fromPlan,
      );

  const rates = typedRates(year);
  /** Other income is split between states, by when they moved. */
  const moves = changesState(year) && has("otherIncome") && has("state");
  const fromMath: Record<Assumption, () => void> = {
    // Age only changes how much someone is allowed to save.
    age30: () => {
      const { percent401k, afterTax401kYearly, hsaYearly } = choices;
      const isMax = [percent401k, afterTax401kYearly, hsaYearly].some((c) => c.value === "max");
      if (isMax || year.limited.some((id) => id !== "matchSaved"))
        ask("age", "Your age", "30", "you’re 30");
      else if (has("k401") || has("afterTax401k") || has("hsa")) guess("you’re 30");
    },
    vestsAtGrantPrice: () =>
      ask(
        "prices",
        "Share price",
        priceText(year.prices, 0),
        year.prices.length
          ? `shares are worth their ${priceRange(year.prices)} grant price${year.prices.length > 1 ? "s" : ""}`
          : "shares are worth their grant price",
        "vesting",
        "stock",
        ...TAXES,
      ),
    otherIncomeIsSpousePay: () =>
      moves
        ? guess("your other income is from a spouse who moves too", "state", "payroll")
        : guess("your other income is a spouse’s pay", "payroll"),
    purchasedSharesSoldRightAway: () =>
      choices.whenPlanBuys.source === "assumed" &&
      ask(
        "stockPlan",
        "Stock plan shares",
        "Sold right away",
        "stock plan shares are sold right away",
        ...soldPlan,
      ),
    planPriceHolds: () =>
      guess("the share price is the same when a stock plan period starts and ends", ...fromPlan),
    onePurchaseAYear: () => guess("one stock plan purchase a year", "purchasePlan"),
    splitBetweenStates: () =>
      moves &&
      person.filing.value === "single" &&
      guess("your other income moves with you", "state"),
    // How much is withheld from stock decides how many shares are sold.
    earnedBeforeMove: () =>
      guess(
        "pay earned in two states built up evenly",
        "state",
        ...(year.earnedBefore.some((e) => e.pay.includes("stock")) &&
        choices.whenSharesVest.value === "sellForTax"
          ? (["stock"] as const)
          : []),
      ),
    // A credit makes up for it, so there's nothing to guess. A note says so.
    taxedByTwoStates: () => {},
    livesInNewYorkCity: () => {
      const text = "you live in New York City";
      const unsure = year.places.find((p) => isIn("NY")(p) && isUnsure(p.livesInNewYorkCity));
      ask(topicOf(job, unsure), "Home", "New York City", text, ...year.cityChanges);
    },
    leftStateStopsTaxing: () =>
      guess("a state with a flat rate taxes nothing after a move away", "state"),
    statePayrollTaxLeftOut: () => guess("no state payroll tax", "payroll"),
    typedStateRate: () =>
      guess(
        rates.length > 1
          ? `flat state taxes of ${joined(rates.map((r) => `${r.value}%`))}`
          : `a flat ${rates[0]?.value}% state tax`,
        ...(rates.some((r) => r.source === "assumed") ? (["state"] as const) : []),
      ),
    californiaTaxEstimated: () =>
      guess(`California’s ${year.taxYear} tax brackets rise with inflation`, "state"),
    massachusettsTaxEstimated: () =>
      guess(`Massachusetts’ draft ${TAX_YEAR} tax figures don’t change`, "state"),
    newYorkTaxEstimated: () => guess("New York’s tax brackets stay the same", "state", "city"),
    // Only decides how many shares are sold for tax. The tax due, and so what a bonus leaves, is the same.
    californiaWithholdingRateEstimated: () =>
      has("vesting") &&
      choices.whenSharesVest.value === "sellForTax" &&
      guess(`California withholds tax from stock at its ${TAX_YEAR} rate`, "stock"),
    // The same. The tax due follows 2026's own brackets.
    newYorkWithholdingFrom2027: () =>
      guess(
        "New York withholds tax in 2026 at its 2027 rates",
        ...(has("vesting") && choices.whenSharesVest.value === "sellForTax"
          ? (["stock"] as const)
          : []),
      ),
    onlyFirstMatchCounted: () => guess("one employer 401(k) match"),
    payElsewhereLeftOut: () => guess("no pay from your earlier job", "federal", "payroll"),
    // They choose its state when it isn't the one this job is in.
    payElsewhereSameState: () =>
      !job.places.some((p) => isEarlier(job, p)) &&
      guess("your earlier job was in the same state", "state", "payroll"),
    noSavingsElsewhere: () => guess("nothing was saved at your earlier job"),
    bonusForMonthsWorked: () => guess("a first bonus covers only the months worked", "bonus"),
    federalTaxEstimated: () => guess("federal tax brackets rise with inflation", "federal"),
  };
  for (const a of year.assumptions) fromMath[a]();
  const isOneMonth = period === "oneMonth";
  // The day it's paid decides which month it's in, and after a move, who taxes it.
  if ((year.datesMatter || isOneMonth) && has("bonus") && !saidBonusMonth(job)) {
    const when = `start of ${bonusMonth(job)}`;
    const marks: PartId[] = isOneMonth ? ["bonus", "cash"] : [];
    ask(
      "bonus",
      "Bonus paid",
      `S${when.slice(1)}`,
      `your bonus is paid at the ${when}`,
      ...marks,
      ...TAXES,
    );
  }
  if (year.datesMatter && year.stockArrives) {
    const [name, value, text] = stockTiming(year.stockArrives);
    ask("stockDates", name, value, text, "vesting", "stock", ...TAXES);
  } else if (isOneMonth && year.stockArrives && has("vesting")) {
    const [name, value, text] = stockTiming(year.stockArrives);
    ask("stockDates", name, value, text, "vesting", "stock", "cash", ...TAXES);
  }
  if (isOneMonth) {
    if (!job.start) ask("start", "Job starts", "January", "the job starts in January");
    guess("your employer withholds tax as if this is your only income", "cash", ...TAXES);
  }
  guess(rulesText(year));
  // Living in the city is a whole tax of its own, so it's never behind "Show more".
  // Dates that a move makes matter can be worth thousands, so they come next.
  const rank = ({ asks }: Guess) =>
    !asks || !asks.topic
      ? 2
      : ["state", "move", "earlier"].includes(asks.topic)
        ? 0
        : ["bonus", "stockDates", "start"].includes(asks.topic)
          ? 1
          : 2;
  list.sort((a, b) => rank(a) - rank(b));
  // The total is as much of a guess as the taxes in it.
  for (const g of list) if (g.marks.some((id) => TAXES.includes(id))) g.marks.push("taxes");
  return list;
}

/** Where "estimate" goes. A mark on a total covers its parts, so a part has its own only when its total has none. */
export function estimates(list: Guess[]): Set<PartId> {
  const marks = new Set(list.flatMap((g) => g.marks));
  if (marks.has("taxes")) for (const id of TAXES) marks.delete(id);
  if (marks.has("vesting")) marks.delete("stock");
  if (marks.has("purchasePlan")) marks.delete("planShares");
  return marks;
}

/** The guesses no one can change by tapping, in one sentence for "How we worked this out". */
export function otherGuesses(list: Guess[]): string {
  const texts = list.filter((g) => !g.asks).map((g) => g.text);
  return `We also assumed ${new Intl.ListFormat("en-US").format(texts)}.`;
}

/** Says so when someone asked to save more than the rules allow. */
export function limitText(year: Year): string | null {
  const { limited, flow, planRefund, cutByMatch, most, taxYear } = year;
  const stops = limited.map((id) => `${label(id, flow)} stops at ${dollars(flow.parts[id])}`);
  const texts = [
    ...(stops.length
      ? [`${new Intl.ListFormat("en-US").format(stops)} a year, the most allowed.`]
      : []),
    ...(most?.has401k
      ? [
          `We used the full ${taxYear} 401(k) limits, up to what this job pays, as if nothing was saved at your earlier job.`,
        ]
      : []),
    ...(most?.hsaMonths != null && most.hsaMonths < 12
      ? [`The HSA limit goes by the month, so it’s for ${most.hsaMonths} of 12 months.`]
      : []),
    ...(isShown(cutByMatch)
      ? [
          `The employer match uses up part of the after-tax limit, so ${dollars(cutByMatch)} meant for those savings stays as cash.`,
        ]
      : []),
    ...(isShown(planRefund)
      ? [
          `A stock plan can sell you up to ${dollars(limits(TAX_YEAR).espp)} of shares a year, so ${dollars(planRefund)} comes back as cash.`,
        ]
      : []),
  ];
  return texts.join(" ") || null;
}

const stateEstimates: Assumption[] = [
  "californiaTaxEstimated",
  "massachusettsTaxEstimated",
  "newYorkTaxEstimated",
];

/** Why more than one state taxes the year. */
function whyStates({ isCalendar, taxYear, places }: Year): string {
  const moves = places.filter((p) => p.start?.value.startsWith(`${taxYear}-`)).length;
  // Someone who only moves has one more place than moves.
  if (!isCalendar || places.length <= moves + 1) return "after a move";
  return moves ? "for two jobs and a move" : "for your earlier job and this one";
}

/** When the math counts the bonus. March, until they can say. */
function bonusMonth(job: Job): string {
  const month = job.pay.flatMap((p) => (p.kind === "bonus" && p.paidInMonth) || [])[0]?.value ?? 3;
  return MONTHS[month - 1] ?? "";
}
const saidBonusMonth = (job: Job) =>
  job.pay.some((p) => p.kind === "bonus" && !isUnsure(p.paidInMonth));

/** When this year's stock is counted: its name and value as a row, and how to say it after "We assumed". */
function stockTiming(when: NonNullable<Year["stockArrives"]>): [string, string, string] {
  if (when === "yearEnd")
    return [
      "This year’s stock",
      "All at year’s end",
      "all of this year’s stock arrives at the end of the year",
    ];
  if (when === "along")
    return [
      "First year’s stock",
      "Arrives along the way",
      "the first year’s stock doesn’t wait until the year ends",
    ];
  if (when === "every3Months")
    return ["This year’s stock", "Every 3 months", "this year’s stock arrives every 3 months"];
  return ["First stock", dateText(when), `the first stock arrives on ${dateText(when)}`];
}

/** Only the states that take something from this year's paychecks. One they left can still tax stock, but not pay. */
function payrollText({ payrollStates }: Year): string {
  const [state, ...others] = [...new Set(payrollStates)];
  if (!state) return "Social Security and Medicare.";
  const own = others.length
    ? `payroll taxes in ${joined([state, ...others].map(stateName))}`
    : `${possessive(stateName(state))} ${payrollTaxes[state]}`;
  return `Social Security, Medicare, and ${own}.`;
}

/** How often sign-on cash is paid. It can be split between years. */
export function whenPaid(job: Job): string {
  const steps = job.pay.flatMap((p) => (p.kind === "oneTimeCash" ? p.payments.value : []));
  const years = new Set(steps.map((s) => Math.floor(s.monthsAfterStart / 12))).size;
  if (steps.length < 2) return "Paid once, not every year.";
  return years > 1 ? `Paid in ${years} years, not every year.` : "Paid in parts, in one year only.";
}

/** What a part is, and how much of the pay it is. Two sentences: the amount, then one more. */
export function explain(
  id: PartId,
  { job, year, shown, period, person, whose }: Explained,
): string {
  const { flow, places, taxYear } = year;
  const { parts, links } = flow;
  const stockSoldForTax = links.find((l) => l.from === "vesting" && l.to === "taxes")?.value ?? 0;
  const { months, unit } = ROUNDING[period];
  const fromStock = Math.min(shown.taxes, Math.round(stockSoldForTax / months / unit) * unit);
  const isEstimate = stateEstimates.some((a) => year.assumptions.includes(a));
  const taxing = joined(
    places.filter((p) => hasBrackets(p) || p.taxRatePercent).map((p) => stateName(p.state.value)),
  );
  const why: Record<PartId, string> = {
    salary: "Paid in cash through the year.",
    bonus: "Paid in cash.",
    oneTimeCash: whenPaid(job),
    earlierJob: `What an earlier job paid in ${taxYear}, before taxes.`,
    otherIncome: "Income from outside this job, which changes how much tax is due.",
    purchasePlan: "What stock plan shares are worth beyond the discounted price paid for them.",
    match: "Added by the employer for money put into the 401(k).",
    matchSaved: "It goes straight into the 401(k), so it can’t be spent now.",
    fromSavings: `More goes out than comes in this ${period === "oneMonth" ? "month" : "year"}, so the rest has to come from somewhere else.`,
    setAside: "Taken from earlier paychecks for the stock bought that month.",
    vesting: "Shares are taxed as pay on the day they arrive.",
    cashPay: "All the cash, before taxes and savings.",
    taxes:
      fromStock > 0
        ? `${amount(shown.taxes - fromStock, period)} comes out of cash and ${dollars(fromStock)} from selling shares.`
        : "Taken out of cash pay.",
    spending: "The amount entered for spending.",
    cash: isShown(parts.spending)
      ? "What’s left after spending."
      : "What reaches the bank account.",
    deductions: "Taken out of paychecks, such as health insurance.",
    k401:
      person.choices.type401k.value === "roth"
        ? "Taxed now, not when it’s taken out."
        : "Lowers income tax now, and is taxed when it’s taken out.",
    afterTax401k: "Saved from money that’s already taxed.",
    hsa: "A health savings account, which isn’t counted for federal income tax.",
    federal: year.assumptions.includes("federalTaxEstimated")
      ? `An estimate, because ${taxYear} tax brackets aren’t published.`
      : `Based on ${taxYear} tax brackets.`,
    state: changesState(year)
      ? !isEstimate && !taxing.includes(" and ")
        ? `${possessive(taxing)} tax on its part of the year.`
        : `${isEstimate ? "An estimate of" : "Each state’s"} tax for ${taxing}, ${whyStates(year)}.`
      : !places.some(hasBrackets)
        ? `A flat rate, not ${possessive(taxing)} real brackets.`
        : year.assumptions.includes("massachusettsTaxEstimated")
          ? "An estimate, because Massachusetts’ figures for the year are still a draft."
          : isEstimate
            ? `An estimate, because ${taxing} hasn’t published its ${taxYear} tax brackets.`
            : `Based on ${possessive(taxing)} ${taxYear} tax ${places.some(isIn("MA")) ? "rates" : "brackets"}.`,
    city: "On top of New York’s tax, for people who live in the city.",
    payroll: payrollText(year),
    waiting: `Taken from paychecks for a stock purchase that happens ${period === "oneMonth" ? "later" : "next year"}.`,
    planShares: "Their full value on the day they’re bought, with tax due once they’re sold.",
    stock: isShown(parts.vesting - parts.stock)
      ? "What’s left after some shares are sold, worth more or less as the share price moves."
      : "Its value moves with the share price.",
  };
  // Settling up happens once, when they file, so a month's tax is only what's withheld in it.
  if (period === "oneMonth")
    for (const tax of ["federal", "state", "city"] as const)
      why[tax] = "What the employer takes out, which can be more or less than the tax due.";
  const part = share(id, flow);
  const ofPay = part ? `, ${part} of ${whose} ${pool(flow)}` : "";
  return `${amount(shown[id], period)} ${per(period)}${ofPay}. ${why[id]}`;
}
export type Explained = {
  job: Job;
  year: Year;
  shown: Amounts;
  period: Period;
  person: Person;
  whose: "your" | "this";
};
/** Other income isn't pay from this job, so the total needs another name. */
export const pool = (flow: Flow) => (isShown(flow.parts.otherIncome) ? "income" : "pay");

/** `prices` are the ones before the change. Grants can each have their own. */
export function priceText(prices: number[], change: number) {
  const moved = change ? `${Math.abs(change)}% ${change < 0 ? "lower" : "higher"}` : "";
  if (!prices.length) return moved || "At grant";
  const now = priceRange(prices, change);
  return moved ? `${now}, ${moved}` : now;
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
  if (changesState(year) && has("state"))
    list.push(
      "Each state taxes what’s paid while someone lives there, even if it was earned before they moved in.",
    );
  const OTHER_SIDE = "on the other side of a move, its state and city tax changes";
  if (year.datesMatter && has("bonus"))
    list.push(
      saidBonusMonth(job)
        ? `We count your bonus as paid on the first day of ${bonusMonth(job)}, so a move later that month comes after it.`
        : `We count the bonus as paid at the start of ${bonusMonth(job)}. If the real date is ${OTHER_SIDE}.`,
    );
  if (year.datesMatter && year.stockArrives) {
    const [, , text] = stockTiming(year.stockArrives);
    list.push(
      has("vesting")
        ? `We assume ${text}. If some really arrives ${OTHER_SIDE}, which can be thousands of dollars.`
        : `We assume ${text}, so none is counted in ${year.taxYear}.`,
    );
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
