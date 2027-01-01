import { homeElsewhere, lacksRate } from "../math/fromPay";
import type { Job, Person } from "../model/pay";
import {
  type Amounts,
  type Flow,
  INS,
  income,
  isShown,
  type Next,
  type NoStateTax,
  type Period,
  ROUNDING,
  shown,
  takeHome,
  type Year,
} from "./flow";
import { dollars, movedBy, per, pool, stateName, whenPaid } from "./words";

// The headline over the flow: what they'd keep of more pay, or what the last thing they added did.

/** What they can add that gets its own headline. */
export type Added = "stock" | "bonus" | "signOn" | "k401" | "match" | "stockPlan" | "hsa" | "state";
/** The last thing they added, and the same pay without it. */
export type Last = { added: Added; person: Person; job: Job };

export type Story = {
  title: string;
  text: string;
  /** What changed the take-home cash. It goes beside that amount. */
  note: string | null;
};
export type Told = {
  person: Person;
  job: Job;
  year: Year;
  now: Amounts;
  period: Period;
  /** The amounts before the share price moved, and how far it moved, in percent. */
  price: { change: number; was: Amounts } | null;
  /** The amounts at the grant price, and both prices, once they've typed two that differ. */
  typed: { today: string; atGrant: string; was: Amounts } | null;
  last: { added: Added; was: Amounts } | null;
  /** What they keep of $1,000 more. */
  next: Next | null;
  missing: NoStateTax | null;
};

const WITHOUT: Record<Added, string> = {
  stock: "without stock",
  bonus: "without a bonus",
  signOn: "without sign-on cash",
  k401: "without a 401(k)",
  match: "without a match",
  stockPlan: "without a stock plan",
  hsa: "without an HSA",
  state: "before state tax",
};
/** So many kinds of pay come in that the picture needs the room. */
const isFull = (flow: Flow) => shown(flow, INS).length > 4;
const keptOf = (flow: Flow) => income(flow) - flow.parts.taxes;

export function tell(told: Told): Story {
  const { now, period, price, typed, last, missing } = told;
  const typedSaid = !price && typed ? tellTyped(now, typed, period) : null;
  const was = price?.was ?? last?.was;
  // A match within the yearly limit never touches cash. Rounding can still move the amount shown by a step.
  const isApart = last?.added === "match" && !price && !isShown(told.year.cutByMatch);
  const cash = was && !isApart ? takeHome(now) - takeHome(was) : 0;
  const than = last && WITHOUT[last.added];
  const story =
    (price && tellPrice(now, price, period)) ??
    typedSaid ??
    (last && tellAdded(told, last, cash)) ??
    null;
  const { title, text } = story ?? tellPay(told);
  // One comparison at a time: a moved price has its own in the title. Nor is the same amount said twice.
  const isSaid =
    story?.saysCash && `${title} ${text}`.match(/\$[\d,]*\d/g)?.includes(dollars(Math.abs(cash)));
  const note =
    cash && than && !price && !typedSaid && !isSaid
      ? `${less(cash)} ${per(period)} than ${than}`
      : null;
  if (!missing) return { title, text, note };
  return { title: `Before state tax, ${title[0]?.toLowerCase()}${title.slice(1)}`, text, note };
}

const less = (by: number) => `${dollars(Math.abs(by))} ${by < 0 ? "less" : "more"}`;
type Said = Pick<Story, "title" | "text"> & {
  /** What they added did this to take-home cash, and saying it again beside that amount isn't worth the room. */
  saysCash?: boolean;
};

function tellPay({ job, year, next, missing }: Told): Said {
  const overall = `You keep ${Math.round((keptOf(year.flow) / Math.max(1, income(year.flow))) * 100)}% of your ${pool(year.flow)} overall.`;
  const [place] = job.places;
  const home = homeElsewhere(place);
  const rateFor = home && lacksRate(home) ? home : place;
  const text = {
    state: "Choose your state to add its tax.",
    rate: `Enter ${stateName(rateFor?.state.value ?? "")}’s rate to add its tax.`,
    none: (next && nextTaxes(next)) ?? RAISE,
  }[missing ?? "none"];
  return next == null
    ? { title: overall.slice(0, -1), text }
    : {
        title: `You’d keep ${dollars(next.kept)} of your next $1,000`,
        // The totals below have the percent that goes to tax.
        text: isFull(year.flow) ? text : `${overall} ${text}`,
      };
}

const RAISE = "A raise is taxed on top of what you already make.";
/**
 * The taxes on the next $1,000. It doesn't say they're at the top rates: a deduction or credit that shrinks as pay rises
 * can take more than any rate, and state tax that lowers federal tax can take less. Null when it can't be said simply.
 */
function nextTaxes({ kept, federal, state, city, payroll }: Next): string | null {
  const taxes = Object.entries({ federal, state, city, payroll }).filter(([, tax]) => tax);
  // State tax can lower federal tax, which is too much to explain here.
  if (!taxes.length || taxes.some(([, tax]) => tax < 0)) return null;
  const parts = taxes.map(([name, tax]) => `${dollars(tax)} ${name}`);
  return `The other ${dollars(1000 - kept)} goes to tax: ${parts.join(", ")}.`;
}

function tellPrice(now: Amounts, price: { change: number; was: Amounts }, period: Period): Said {
  const moved = movedBy(price.change);
  const { kept, parts } = keptMore(now, price.was, period);
  // A real year can end before any stock arrives.
  if (!now.vesting && !price.was.vesting)
    return {
      title: `With shares ${moved}, you keep the same`,
      text: "No stock arrives this year.",
    };
  return {
    title: `With shares ${moved}, you keep ${less(kept)} ${per(period)}`,
    text: `That’s ${parts || "too little to show"}.`,
  };
}

/** What moving from the grant price to today's did. Null in a year with no stock, or when it's too little to show. */
export function tellTyped(
  now: Amounts,
  typed: NonNullable<Told["typed"]>,
  period: Period,
): Said | null {
  const { kept, parts } = keptMore(now, typed.was, period);
  if (!now.vesting || !kept) return null;
  return {
    title: `At ${typed.today} a share, you keep ${less(kept)} ${per(period)} than at ${typed.atGrant}`,
    text: `After tax, that’s ${parts}.`,
  };
}

/** The two amounts add up to `kept`, so neither "Stock you keep" nor take-home seems to disagree with it. */
function keptMore(now: Amounts, was: Amounts, period: Period) {
  const [stock, cash] = [now.stock - was.stock, takeHome(now) - takeHome(was)];
  /** The tax on stock that cash pays: all of it, less what the shares that were sold brought in. */
  const fromCash = now.taxes - was.taxes - (now.vesting - was.vesting - stock);
  // Cash moving the other way from stock looks like a mistake on its own. Shares sold for tax often don't cover all of it.
  // A single step can be only rounding, which tax didn't cause.
  const isTax = stock * cash < 0 && stock * fromCash > 0 && Math.abs(cash) > ROUNDING[period].unit;
  const inCash = `${less(cash)} in cash`;
  const parts = isTax
    ? `${less(stock)} in stock, but ${stock < 0 ? "lower" : "higher"} tax leaves ${inCash}`
    : [stock && `${less(stock)} in stock`, cash && inCash].filter(Boolean).join(" and ");
  return { kept: stock + cash, parts };
}

/** Null when it isn't in this year, such as sign-on cash in year 2. */
function tellAdded(
  told: Told,
  { added, was }: { added: Added; was: Amounts },
  cash: number,
): Said | null {
  const { person, job, year, now, period } = told;
  const taxes = now.taxes - was.taxes;
  const full = isFull(year.flow);
  const often = per(period);
  const keep = (value: number, name: string) =>
    `You keep ${dollars(value - taxes)} of ${dollars(value)} ${often} in ${name}`;
  const share = (value: number) => `${Math.round((taxes / Math.max(1, value)) * 100)}%`;
  switch (added) {
    case "stock": {
      if (!now.vesting) return null;
      const sale = person.choices.whenSharesVest.value;
      const pay = `${dollars(now.vesting)} ${often} in stock`;
      // The same amount as "Stock you keep" in the flow. Cash is the rest, and it's in take-home.
      if (!now.stock)
        return {
          title: `You keep ${dollars(now.vesting - taxes)} of ${pay}`,
          text: "It’s sold as it arrives, so what you keep is cash.",
          saysCash: full,
        };
      if (sale === "keepAll")
        return {
          title: `You keep all ${pay}`,
          text: "No shares are sold, so the tax on them comes out of your cash.",
        };
      return {
        title: `You keep ${dollars(now.stock)} of ${pay}`,
        text:
          cash === 0
            ? "The rest is sold for tax."
            : cash < 0
              ? // How much lower take-home is, not a bill: the year can still end in a refund.
                `Some shares are sold for tax. Cash pays the other ${dollars(-cash)} ${often}.`
              : "The rest is sold for tax, and some comes back as cash.",
        saysCash: cash < 0,
      };
    }
    case "bonus":
      if (!now.bonus) return null;
      return {
        title: keep(now.bonus, "bonus"),
        text: `The other ${share(now.bonus)} goes to tax.`,
        saysCash: full,
      };
    case "signOn":
      if (!now.oneTimeCash) return null;
      return {
        title: keep(now.oneTimeCash, "sign-on cash"),
        text: `${share(now.oneTimeCash)} goes to tax. ${whenPaid(job)}`,
        saysCash: full,
      };
    case "k401":
    case "hsa": {
      const saved =
        added === "hsa"
          ? now.hsa - was.hsa
          : now.k401 + now.afterTax401k - was.k401 - was.afterTax401k;
      if (saved <= 0 || cash >= 0) return null;
      return {
        title: `Saving ${dollars(saved)} ${often} lowers take-home by ${dollars(-cash)}`,
        text:
          taxes < 0
            ? `The other ${dollars(-taxes)} would have gone to tax.`
            : "This money is taxed before it’s saved, so all of it comes out of take-home.",
        saysCash: full,
      };
    }
    case "match":
      if (!now.match) return null;
      return {
        title: `Your employer adds ${dollars(now.match)} ${often} to your 401(k)`,
        text:
          cash > 0
            ? "It uses up part of the after-tax limit, so more of your pay stays as cash."
            : "Take-home stays the same.",
      };
    case "stockPlan":
      if (now.planShares && cash < 0)
        return {
          title: `Buying ${dollars(now.planShares)} ${often} of stock lowers take-home by ${dollars(-cash)}`,
          text: "The discount covers the rest. Tax waits until you sell.",
          saysCash: full,
        };
      if (now.planShares || !now.purchasePlan) return null;
      return {
        title: keep(now.purchasePlan, "stock discount"),
        text: "Sold right away, so it’s cash.",
        saysCash: full,
      };
    case "state": {
      if (told.missing) return null;
      const names = [...new Set(year.places.map((p) => stateName(p.state.value)))];
      const add = `${new Intl.ListFormat("en-US").format(names)} ${names.length > 1 ? "add" : "adds"}`;
      const added = [
        [now.state - was.state, "income tax"],
        [now.city - was.city, "New York City tax"],
        [now.payroll - was.payroll, "payroll tax"],
      ] as const;
      const parts = added
        .filter(([value]) => value > 0)
        .map(([value, kind], i) => `${dollars(value)}${i ? "" : ` ${often}`} in ${kind}`);
      // The title is about the next $1,000, so explain that. What the state took is beside take-home.
      const pay = tellPay(told);
      const next = told.next && nextTaxes(told.next);
      if (next)
        return {
          title: pay.title,
          text: parts.length ? pay.text : `${add} no income tax. ${next}`,
        };
      const federal = was.federal - now.federal;
      return {
        title: pay.title,
        text: !parts.length
          ? `${add} no income tax.`
          : `${add} ${new Intl.ListFormat("en-US").format(parts)}.${federal > 0 ? ` It lowers federal tax by ${dollars(federal)}.` : ""}`,
      };
    }
  }
}
