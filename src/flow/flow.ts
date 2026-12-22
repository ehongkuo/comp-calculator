import { calculatePay, cashFlow, type PayYear } from "../math/compensation";
import { type Assumption, fromPay, type Problem } from "../math/fromPay";
import type { PayInput } from "../math/types";
import { addMonths } from "../math/util";
import type { Job, Person } from "../model/pay";

// Turns a year of the job into parts and the money that moves between them. Values are dollars per year.
// Every screen reads this, so the diagram, the bars and the table can't disagree.

export type Kind = "cash" | "stock" | "savings" | "taxes";
type Side = "in" | "middle" | "out";

/** Every part a flow can have, in the order it's always shown. */
export const PARTS = {
  salary: { label: "Salary", kind: "cash", side: "in" },
  bonus: { label: "Bonus", kind: "cash", side: "in" },
  oneTimeCash: { label: "Sign-on cash", kind: "cash", side: "in" },
  otherIncome: { label: "Other income", kind: "cash", side: "in" },
  purchasePlan: { label: "Stock discount", kind: "cash", side: "in" },
  fromSavings: { label: "From savings", kind: "cash", side: "in" },
  vesting: { label: "Stock vesting", kind: "stock", side: "in" },
  cashPay: { label: "Cash pay", kind: "cash", side: "middle" },
  taxes: { label: "Taxes", kind: "taxes", side: "middle" },
  spending: { label: "Spending", kind: "cash", side: "out" },
  cash: { label: "Take-home cash", kind: "cash", side: "out" },
  deductions: { label: "Paycheck deductions", kind: "cash", side: "out" },
  k401: { label: "401(k)", kind: "savings", side: "out" },
  afterTax401k: { label: "After-tax 401(k)", kind: "savings", side: "out" },
  hsa: { label: "HSA", kind: "savings", side: "out" },
  federal: { label: "Federal income tax", kind: "taxes", side: "out" },
  state: { label: "State income tax", kind: "taxes", side: "out" },
  payroll: { label: "Payroll taxes", kind: "taxes", side: "out" },
  waiting: { label: "Set aside to buy stock", kind: "stock", side: "out" },
  stock: { label: "Stock you keep", kind: "stock", side: "out" },
} as const satisfies Record<string, { label: string; kind: Kind; side: Side }>;

export type PartId = keyof typeof PARTS;
export const PART_IDS = Object.keys(PARTS) as PartId[];
const onSide = (side: Side) => PART_IDS.filter((id) => PARTS[id].side === side);
export const INS = onSide("in");
export const OUTS = onSide("out");
export const TAXES = OUTS.filter((id) => PARTS[id].kind === "taxes");

export type Link = { from: PartId; to: PartId; value: number };
export type Flow = { parts: Record<PartId, number>; links: Link[] };

/** Too small to draw: under a dollar a year. */
export const isShown = (value: number) => value > 0.5;
export const shown = (flow: Flow, ids: PartId[]) => ids.filter((id) => isShown(flow.parts[id]));
const sum = (values: number[]) => values.reduce((n, v) => n + v, 0);
/** What came in this year, leaving out money taken from savings. */
export const income = (flow: Flow) =>
  sum(INS.filter((id) => id !== "fromSavings").map((id) => flow.parts[id]));

export type Year = { flow: Flow; assumptions: Assumption[] };
export type Years = { ok: true; years: Year[] } | { ok: false; problems: Problem[] };

/** Every year of the job worth showing. `priceChange` is a "what if": -0.2 means shares are worth 20% less. */
export function flowYears(person: Person, job: Job, priceChange = 0): Years {
  const years: Year[] = [];
  for (let year = 1; year <= yearCount(job); year++) {
    const translated = fromPay(person, job, year);
    if (!translated.ok) return translated;
    const pay = calculatePay(atPrice(translated.input, 1 + priceChange));
    const flow = toFlow(pay, translated.cash, translated.yearlySpending ?? 0);
    years.push({ flow, assumptions: translated.assumptions });
  }
  return { ok: true, years };
}

/** Shares are worth this much more or less all year. The number of shares stays the same. */
function atPrice(input: PayInput, times: number): PayInput {
  const { espp } = input;
  return {
    ...input,
    grants: input.grants.map((g) => ({ ...g, vestPrice: (g.vestPrice ?? g.grantPrice) * times })),
    espp: {
      ...espp,
      offerPrice: espp.offerPrice * times,
      purchasePrice: espp.purchasePrice * times,
      salePrice: espp.salePrice * times,
    },
  };
}

/** The last year of the job in which something changes. */
export function yearCount(job: Job): number {
  // Without a start date nothing else has one either, so any date gives the same years.
  const start = job.start?.value ?? "2026-01-01";
  /** Anniversaries before a date. Stock that vests on an anniversary belongs to the year just finished. */
  const yearsBefore = (date: string) => {
    let n = 0;
    while (n < 60 && addMonths(start, 12 * (n + 1)) < date) n++;
    return n;
  };
  const ends = job.pay.flatMap((piece) => {
    if (piece.kind === "stockGrant") {
      const from = piece.start?.value ?? start;
      return piece.vesting.value.map((s) => yearsBefore(addMonths(from, s.monthsAfterStart)) + 1);
    }
    // One more year, to show it without the one-time cash.
    if (piece.kind === "oneTimeCash")
      return piece.payments.value.map((s) => Math.floor(s.monthsAfterStart / 12) + 2);
    return [];
  });
  // A raise or a move partway through a year only counts in full the year after.
  const changes = [...job.pay.filter((p) => p.kind === "salary"), ...job.places]
    .flatMap((x) => (x.start && x.start.value > start ? [x.start.value] : []))
    .map((date) => yearsBefore(date) + 2);
  return Math.max(1, ...ends, ...changes);
}

export function toFlow(
  pay: PayYear,
  cash: { bonus: number; oneTimeCash: number },
  spending: number,
): Flow {
  const { taxes, contributions, espp } = pay;
  const { afterTaxCash } = cashFlow(pay);
  const bonusShare = cash.oneTimeCash > 0 ? cash.bonus / (cash.bonus + cash.oneTimeCash) : 1;
  const left = afterTaxCash - spending;

  // Shares sold to pay their own tax, and shares sold for cash.
  const sold = pay.rsuCash + pay.rsuSellToCover;
  const withheld = pay.rsuCash > 0 ? sum(pay.months.map((m) => m.rsuWithholding)) : 0;
  const stockTax = Math.min(pay.rsuSellToCover + Math.min(withheld, pay.rsuCash), taxes.total);
  const stockKept = pay.rsuGross - sold;
  // Purchase plan money that hasn't bought anything by the end of the year.
  const waiting = Math.max(0, pay.stockAssets - stockKept);

  const parts: Flow["parts"] = {
    salary: pay.salary,
    bonus: pay.bonus * bonusShare,
    oneTimeCash: pay.bonus * (1 - bonusShare),
    otherIncome: pay.income.spouse + pay.otherIncome,
    // What the shares sold for beyond what was paid for them. The payments themselves come straight back.
    purchasePlan: espp.proceeds + espp.refunds + waiting - espp.contributions,
    fromSavings: Math.max(0, -left),
    vesting: pay.rsuGross,
    cashPay: 0,
    taxes: taxes.total,
    spending,
    cash: Math.max(0, left),
    deductions: pay.benefits,
    k401: contributions.traditional + contributions.roth,
    afterTax401k: contributions.mega,
    hsa: contributions.hsa,
    federal: taxes.federal,
    state: taxes.state,
    payroll: taxes.fica + taxes.sdi,
    waiting,
    stock: stockKept,
  };

  // Shares sold beyond their tax become cash. That goes to what's left over, then spending, and only
  // joins the cash pay when taxes and savings need it.
  let fromStock = sold - stockTax;
  const take = (most: number) => {
    const taken = Math.min(fromStock, most);
    fromStock -= taken;
    return taken;
  };
  const stockToCash = take(parts.cash);
  const stockToSpending = take(parts.spending);
  const stockToPay = fromStock;
  const cashIns = INS.filter((id) => id !== "vesting");
  parts.cashPay = sum(cashIns.map((id) => parts[id])) + stockToPay;

  // In the order they leave each part, top to bottom, so ribbons cross as little as possible.
  const links: Link[] = [
    ...cashIns.map((id): Link => ({ from: id, to: "cashPay", value: parts[id] })),
    { from: "vesting", to: "cashPay", value: stockToPay },
    { from: "cashPay", to: "spending", value: parts.spending - stockToSpending },
    { from: "cashPay", to: "cash", value: parts.cash - stockToCash },
    { from: "cashPay", to: "deductions", value: parts.deductions },
    { from: "cashPay", to: "k401", value: parts.k401 },
    { from: "cashPay", to: "afterTax401k", value: parts.afterTax401k },
    { from: "cashPay", to: "hsa", value: parts.hsa },
    { from: "cashPay", to: "taxes", value: parts.taxes - stockTax },
    { from: "cashPay", to: "waiting", value: parts.waiting },
    { from: "vesting", to: "spending", value: stockToSpending },
    { from: "vesting", to: "cash", value: stockToCash },
    { from: "vesting", to: "taxes", value: stockTax },
    ...TAXES.map((id): Link => ({ from: "taxes", to: id, value: parts[id] })),
    { from: "vesting", to: "stock", value: parts.stock },
  ];
  return { parts, links };
}

/** Partway between two flows, for motion. Both have the same links in the same order, so it still balances. */
export function between(a: Flow, b: Flow, t: number): Flow {
  const mix = (x: number, y: number) => x + (y - x) * t;
  return {
    parts: Object.fromEntries(
      PART_IDS.map((id) => [id, mix(a.parts[id], b.parts[id])]),
    ) as Flow["parts"],
    links: b.links.map((l, i) => ({ ...l, value: mix(a.links[i]?.value ?? 0, l.value) })),
  };
}

/** The part, and everything before and after it. */
export function trace(flow: Flow, id: PartId): Set<PartId> {
  const found = new Set([id]);
  const walk = (at: PartId, near: "from" | "to", far: "from" | "to") => {
    for (const link of flow.links)
      if (link[near] === at && isShown(link.value) && !found.has(link[far])) {
        found.add(link[far]);
        walk(link[far], near, far);
      }
  };
  walk(id, "to", "from");
  walk(id, "from", "to");
  return found;
}

export type Period = "month" | "year";
export type Amounts = Record<PartId, number> & { total: number };

/** The rounded amounts to show. What comes in, and where it goes, each add up to the same total exactly. */
export function amounts(flow: Flow, period: Period): Amounts {
  const [months, unit] = period === "month" ? [12, 10] : [1, 100];
  const units = (id: PartId) => (isShown(flow.parts[id]) ? flow.parts[id] / months / unit : 0);
  const total = Math.round(sum(INS.map(units)));
  const out = Object.fromEntries(PART_IDS.map((id) => [id, 0])) as Amounts;
  out.total = total * unit;
  // Round every part down, then give what's missing to the parts that lost the most.
  for (const side of [INS, OUTS]) {
    const byLoss = side.toSorted((a, b) => (units(b) % 1) - (units(a) % 1));
    let missing = total - sum(side.map((id) => Math.floor(units(id))));
    for (const id of byLoss) out[id] = (Math.floor(units(id)) + (missing-- > 0 ? 1 : 0)) * unit;
  }
  out.taxes = sum(TAXES.map((id) => out[id]));
  const soldForPay = flow.links.find((l) => l.from === "vesting" && l.to === "cashPay")?.value ?? 0;
  out.cashPay =
    sum(INS.filter((id) => id !== "vesting").map((id) => out[id])) +
    Math.round(soldForPay / months / unit) * unit;
  return out;
}
