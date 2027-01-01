import type { PartId } from "../flow/flow";
import { dollars, MONTHS, stateName } from "../flow/words";
import {
  type Answers,
  asksCity,
  asksHomeRate,
  asksRate,
  asksWorkCity,
  cliffIn,
  type Form,
  type StockEvery,
  USUAL_YEARS,
} from "./answers";
import { hasNextMatch } from "./matchAndPlan";
import { showNumber } from "./typed";

/** Each group's name in the list of answers. */
export const NAMES: Record<Form, string> = {
  salary: "Salary",
  state: "State",
  home: "Home state",
  bonus: "Bonus",
  stock: "Stock",
  stockDates: "Stock arrives",
  signOn: "Sign-on cash",
  k401: "401(k)",
  match: "401(k) match",
  stockPlan: "Stock purchase plan",
  hsa: "HSA",
  prices: "Share price",
  sales: "New shares",
  spending: "Monthly spending",
  filing: "Taxes filed",
  age: "Age",
  shortfall: "From savings",
};

/** The questions behind each part of the flow. Null when nothing there can be changed. */
export const BEHIND: Record<PartId, Form | null> = {
  salary: "salary",
  bonus: "bonus",
  oneTimeCash: "signOn",
  earlierJob: null,
  otherIncome: null,
  purchasePlan: "stockPlan",
  match: "match",
  fromSavings: "shortfall",
  setAside: "stockPlan",
  vesting: "stock",
  cashPay: null,
  taxes: "filing",
  spending: "spending",
  cash: "spending",
  deductions: null,
  k401: "k401",
  matchSaved: "match",
  afterTax401k: "k401",
  hsa: "hsa",
  federal: "filing",
  state: "state",
  city: "state",
  payroll: null,
  waiting: "stockPlan",
  planShares: "stockPlan",
  stock: "sales",
};

/** The part to point out while a group is open. */
export const PART_OF: Record<Form, PartId | null> = {
  salary: "salary",
  state: "state",
  home: "state",
  bonus: "bonus",
  stock: "vesting",
  stockDates: "vesting",
  signOn: "oneTimeCash",
  k401: "k401",
  match: "match",
  stockPlan: "purchasePlan",
  hsa: "hsa",
  prices: "vesting",
  sales: "stock",
  spending: "spending",
  filing: "federal",
  age: null,
  shortfall: "fromSavings",
};

const OFTEN: Record<StockEvery, string> = {
  1: "Every month",
  3: "Every 3 months",
  6: "Every 6 months",
  12: "Once a year",
};

const limitText = (a: Answers, limit: number | null) =>
  a.matchUnit === "percent" ? `${showNumber(limit, 3)}%` : dollars(limit ?? 0);
/** " over 3 years". Blank for a schedule longer than we ask about. */
export const overYears = (years: Answers["grantYears"]) =>
  years ? ` over ${years} ${years === "1" ? "year" : "years"}` : "";
/** "8%", or "Max" for the most allowed. */
export const share401k = (k401: Answers["k401"]) =>
  k401 === "max" ? "Max" : `${showNumber(k401 ?? 0, 3)}%`;

export function answerText(form: Form, a: Answers): string {
  switch (form) {
    case "salary":
      return dollars(a.salary ?? 0);
    case "state":
      if (asksWorkCity(a) && a.city)
        return a.city === "yes" ? "New York City" : "New York, outside the city";
      // A rate typed before we had the state's rules isn't used any more.
      return (
        stateName(a.state ?? "") +
        (a.rate != null && asksRate(a) ? `, ${showNumber(a.rate, 3)}%` : "")
      );
    case "home":
      if (asksCity(a.home) && a.home !== a.state && a.homeCity === "yes") return "New York City";
      return (
        stateName(a.home ?? "") +
        (a.homeRate != null && asksHomeRate(a) ? `, ${showNumber(a.homeRate, 3)}%` : "")
      );
    case "bonus":
      return `${a.bonusUnit === "percent" ? `${showNumber(a.bonus, 3)}%` : dollars(a.bonus ?? 0)}${a.bonusMonth ? ` in ${MONTHS[Number(a.bonusMonth) - 1]}` : ""}`;
    case "stock": {
      const amount =
        a.stockUnit === "shares" ? `${showNumber(a.stock)} shares` : dollars(a.stock ?? 0);
      return a.grantYears === USUAL_YEARS ? amount : `${amount}${overYears(a.grantYears)}`;
    }
    case "stockDates": {
      const often = a.stockEvery && OFTEN[a.stockEvery];
      const cliff = cliffIn(a);
      if (a.stockEvery === "12" || !cliff) return often ?? "";
      const waits = { 0: "no cliff", 6: "6-month cliff", 12: "1-year cliff" }[cliff];
      return often ? `${often}, ${waits}` : `${waits[0]?.toUpperCase()}${waits.slice(1)}`;
    }
    case "signOn":
      return dollars(a.signOn ?? 0);
    case "k401": {
      const extra = a.afterTax === "max" ? "max after-tax" : a.afterTax && dollars(a.afterTax);
      return `${share401k(a.k401)}${extra ? ` + ${extra}` : ""}`;
    }
    case "match":
      return `${showNumber(a.match, 3)}% up to ${limitText(a, a.matchLimit)}${hasNextMatch(a) ? `, then ${showNumber(a.nextMatch, 3)}% of the next ${limitText(a, a.nextMatchLimit)}` : ""}`;
    case "stockPlan":
      return `${showNumber(a.plan, 3)}%`;
    case "hsa":
      return a.hsa === "max" ? "Max" : dollars(a.hsa ?? 0);
    case "prices":
      return `$${showNumber(a.price)}`;
    case "sales":
      return { sellForTax: "Some sold for tax", sellAll: "All sold", keepAll: "All kept" }[
        a.sales ?? "sellForTax"
      ];
    case "spending":
      return dollars(a.spending ?? 0);
    case "filing":
      return a.filing === "marriedJointly" ? "Married, together" : "Single";
    case "age":
      return showNumber(a.age);
    case "shortfall":
      return "";
  }
}
