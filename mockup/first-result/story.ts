import {
  type Amounts,
  amounts,
  type Flow,
  flowYears,
  income,
  isShown,
  type PartId,
  type Year,
} from "../../src/flow/flow";
import { dollars, stateName } from "../../src/flow/words";
import {
  type Answers,
  needsRate,
  read,
  remove,
  VESTING,
  type Vesting,
  vestingSteps,
  write,
} from "../../src/homepage/answers";
import type { PayRecord } from "../../src/model/pay";

// What the page says after each answer, and what it asks next. Every number comes from the app's own math.

/** PLACEHOLDER: one made-up rate for every state whose rules we don't have. The real app needs sourced figures. */
export const PLACEHOLDER_RATE = 5;

export type Topic = "stock" | "bonus" | "k401" | "signOn" | "hsa";
export type Next = Topic | "price";
/** What was just answered. "basics" is the first result. */
export type Changed = Topic | "basics" | "filing" | "vesting" | "rate";

export const yearsOf = (record: PayRecord, change = 0): Year[] => {
  const [job] = record.jobs;
  const result = job && flowYears(record.person, job, change / 100);
  return result?.ok ? result.years : [];
};
/** The state, with our placeholder rate marked as assumed until they give their own. */
export function withState(
  record: PayRecord,
  state: string,
  city: Answers["city"],
  rate: number | null,
) {
  const next = write(record, "state", { ...read(record), state, city, rate });
  if (rate != null || !needsRate(state)) return next;
  return {
    ...next,
    jobs: next.jobs.map((job) => ({
      ...job,
      places: job.places.map((p) => ({
        ...p,
        taxRatePercent: { value: PLACEHOLDER_RATE, source: "assumed" as const },
      })),
    })),
  };
}
export const placeName = (a: Answers) =>
  a.state === "NY"
    ? a.city === "no"
      ? "New York, outside the city"
      : "New York City"
    : stateName(a.state ?? "");

/** Everything they end up with: cash, savings and stock. */
export const kept = (flow: Flow) => income(flow) - flow.parts.taxes;
export const round = (n: number, to: number) => Math.round(n / to) * to;
const less = (by: number) => `${dollars(Math.abs(by))} ${by < 0 ? "less" : "more"}`;

/** What they'd keep of another $1,000 of salary. */
export function nextThousand(record: PayRecord, year: number): number {
  const a = read(record);
  const now = yearsOf(record)[year];
  const then = yearsOf(write(record, "salary", { ...a, salary: (a.salary ?? 0) + 1000 }))[year];
  return now && then ? round(kept(then.flow) - kept(now.flow), 10) : 0;
}

/** Compares with not having it at all, so the reasons hold when an amount is edited later. */
export const without = (
  record: PayRecord,
  { changed, before }: { changed: Changed; before: PayRecord },
) =>
  changed === "stock" || changed === "vesting"
    ? remove(record, "stock")
    : changed === "bonus" || changed === "signOn" || changed === "k401" || changed === "hsa"
      ? remove(record, changed)
      : before;

export type Story = { title: string; text: string };
export type Told = {
  changed: Changed;
  before: PayRecord;
  record: PayRecord;
  /** 0 is the first year. */
  at: number;
  /** How far they moved the share price, in percent. */
  change: number;
};

/** The headline answers what they just asked, and one sentence says why. */
export function tell({ changed, before, record, at, change }: Told): Story {
  const base = yearsOf(record)[at] as Year;
  const now = amounts(base.flow, "year");
  const a = read(record);
  if (change) return tellPrice(record, at, change, base, now);

  const old = yearsOf(before)[at] ?? yearsOf(before).at(-1);
  const was = old ? amounts(old.flow, "year") : now;
  // Past what cash can cover, the tax comes out of savings.
  const cash = now.cash - was.cash - (now.fromSavings - was.fromSavings);
  const taxes = now.taxes - was.taxes;
  // Sign-on cash is only in some years. The others show the whole picture.
  const topic: Changed = changed === "signOn" && !now.oneTimeCash ? "basics" : changed;
  switch (topic) {
    case "basics": {
      const isSalaryOnly = base.flow.parts.cashPay === base.flow.parts.salary;
      const home = isSalaryOnly
        ? `${dollars(amounts(base.flow, "month").cash)} a month`
        : `${dollars(now.cash)} a year`;
      const average = Math.round((kept(base.flow) / income(base.flow)) * 100);
      return {
        title: `You take home about ${home}, but keep ${dollars(nextThousand(record, at))} of your next $1,000`,
        text: `You keep ${average}% of your pay overall. A raise, bonus or stock is taxed on top of it, at your highest rates.`,
      };
    }
    case "stock":
    case "vesting": {
      const best = yearsOf(record).map((y) => amounts(y.flow, "year").vesting);
      const most = Math.max(...best);
      const when = isEven(a.vesting) ? "each year" : `in year ${at + 1}`;
      const moved =
        Math.abs(cash) < 100
          ? ""
          : `ake-home cash ${cash < 0 ? "drops" : "rises"} ${dollars(Math.abs(cash))}`;
      const stays = `${dollars(now.stock)} stays as stock`;
      const text =
        changed === "vesting" && !isEven(a.vesting)
          ? `${stays}${moved && ` and t${moved}`}. Year ${best.indexOf(most) + 1} brings the most, ${dollars(most)}.`
          : !moved
            ? `${stays}. The rest is sold to pay tax on the day it arrives.`
            : `${stays}. T${moved}, because employers hold back ${cash < 0 ? "less tax from it than you’ll owe at tax time" : "more tax from it than you’ll owe"}.`;
      // What stays as stock, plus or minus what it does to cash.
      return {
        title: `You keep ${dollars(now.vesting - taxes)} of the ${dollars(now.vesting)} in stock that arrives ${when}`,
        text,
      };
    }
    case "bonus":
      return {
        title: `You keep ${dollars(now.bonus - taxes)} of your ${dollars(now.bonus)} bonus`,
        text: `It’s taxed on top of everything else, so ${Math.round((taxes / now.bonus) * 100)}% goes to tax.`,
      };
    case "signOn":
      return {
        title: `You keep ${dollars(now.oneTimeCash - taxes)} of your ${dollars(now.oneTimeCash)} sign-on cash`,
        text: "It’s paid once, so year 2 doesn’t have it.",
      };
    case "k401":
    case "hsa": {
      const saved = now[topic] - was[topic];
      return {
        title: `Saving ${dollars(saved)} costs you ${dollars(saved + taxes)} this year`,
        text: `The other ${dollars(-taxes)} would have gone to tax.`,
      };
    }
    case "filing":
      return {
        title:
          Math.abs(cash) < 100
            ? "Filing as single, nothing changes"
            : `Filing together, you take home ${less(cash)} a year`,
        text:
          Math.abs(cash) < 100
            ? "That’s what these numbers already used."
            : "This counts no income from your spouse.",
      };
    case "rate":
      return {
        title: `At ${a.rate}%, ${stateName(a.state ?? "")} takes ${dollars(now.state)} a year`,
        text: `${Math.abs(cash) < 100 ? "Your take-home cash stays the same" : `Your take-home cash is ${less(cash)} than with our guess`}. It’s one flat rate, not the state’s real brackets.`,
      };
    default:
      return { title: "", text: "" };
  }
}
const isEven = (v: Vesting | null) => (v ?? "even") === "even";

function tellPrice(record: PayRecord, at: number, change: number, base: Year, now: Amounts): Story {
  const then = amounts((yearsOf(record, change)[at] as Year).flow, "year");
  const stock = then.vesting - now.vesting;
  const taxes = then.taxes - now.taxes;
  const [price] = base.prices;
  const moved = price
    ? `At ${money(price * (1 + change / 100))} a share`
    : `With shares ${Math.abs(change)}% ${change < 0 ? "lower" : "higher"}`;
  return {
    title: `${moved}, you keep ${less(stock - taxes)} a year`,
    text: `${dollars(Math.abs(stock))} ${change < 0 ? "less" : "more"} stock arrives, and ${dollars(Math.abs(taxes))} ${change < 0 ? "less" : "more"} goes to tax. Your salary doesn’t change.`,
  };
}
export const money = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(".00", "")}`;

/** The rest say what happened to cash in the headline. */
const NOTED: Changed[] = ["stock", "vesting", "filing", "rate"];
/** Notes beside an amount that moved and might surprise someone. The headline covers the rest. */
export function moves(told: Told, shown: Amounts): Partial<Record<PartId, string>> {
  const { before, record, changed, at, change } = told;
  const was = yearsOf(change ? record : before)[at];
  if (!was || (!change && !NOTED.includes(changed))) return {};
  const old = amounts(was.flow, "year");
  const ids: PartId[] = change ? ["stock"] : ["cash"];
  return Object.fromEntries(
    ids.flatMap((id) =>
      old[id] && Math.abs(shown[id] - old[id]) >= 100 ? [[id, less(shown[id] - old[id])]] : [],
    ),
  );
}

/** The one question to suggest, from what they've answered. */
export function nextQuestion(a: Answers, tried: Set<Next>): Next | null {
  const order: [Next, boolean][] = [
    ["stock", !a.stock],
    ["price", !!a.stock],
    ["bonus", !a.bonus],
    ["k401", a.k401 == null],
    ["signOn", !a.signOn],
    ["hsa", a.hsa == null],
  ];
  return order.find(([id, fits]) => fits && !tried.has(id))?.[0] ?? null;
}
export const ASKS: Record<Next, { question: string; text: string; button: string; name: string }> =
  {
    stock: {
      question: "What happens to my stock when it arrives?",
      text: "It’s taxed as pay that day, like your next $1,000.",
      button: "Add stock",
      name: "Stock",
    },
    price: {
      question: "What if the share price drops?",
      text: "See what it costs you after tax.",
      button: "Drop it 30%",
      name: "Share price",
    },
    bonus: {
      question: "How much of a bonus would I keep?",
      text: "It’s taxed on top of your salary.",
      button: "Add a bonus",
      name: "Bonus",
    },
    k401: {
      question: "What would a 401(k) cost me?",
      text: "Less than you put in, because it lowers your tax.",
      button: "Add a 401(k)",
      name: "401(k)",
    },
    signOn: {
      question: "How much of a sign-on would I keep?",
      text: "It’s taxed all at once, in the year it’s paid.",
      button: "Add sign-on cash",
      name: "Sign-on cash",
    },
    hsa: {
      question: "What would an HSA cost me?",
      text: "A health savings account lowers your tax too.",
      button: "Add an HSA",
      name: "HSA",
    },
  };

export type Guess = {
  id: "rate" | "filing" | "vesting";
  text: string;
  effect: string;
  /** The most it could change what they keep this year. */
  worth: number;
};
/** What we guessed, with our own missing tax rules first, then by how much money each is worth. */
export function rankedGuesses(record: PayRecord, at: number): Guess[] {
  const now = yearsOf(record)[at];
  const [job] = record.jobs;
  if (!now || !job) return [];
  const a = read(record);
  const list: Guess[] = [];
  /** How much more they'd keep. */
  const by = (other: PayRecord) => {
    const then = yearsOf(other)[at];
    return then ? round(kept(then.flow) - kept(now.flow), 100) : 0;
  };
  const place = job.places[0];
  const name = stateName(a.state ?? "");
  if (place?.taxRatePercent?.source === "assumed")
    list.push({
      id: "rate",
      text: `We don’t have ${name}’s tax rules yet, so we guessed ${place.taxRatePercent.value}% of your pay.`,
      effect: `That’s ${dollars(amounts(now.flow, "year").state)} a year. Each 1% you change moves it by ${dollars(round(income(now.flow) / 100, 10))}.`,
      worth: Infinity,
    });
  if (record.person.filing.source === "assumed") {
    const more = by(write(record, "filing", { ...a, filing: "marriedJointly" }));
    list.push({
      id: "filing",
      text: "We guessed you file taxes as single.",
      effect: `Married and filing together on one income, you’d keep about ${less(more)} a year.`,
      worth: Math.abs(more),
    });
  }
  const grant = job.pay.find((p) => p.kind === "stockGrant");
  if (grant?.vesting.source === "assumed") {
    const options = (["later", "front"] as const).map((v) => ({
      v,
      more: by(write(record, "stock", { ...a, vesting: v })),
    }));
    const most = options.toSorted((x, y) => Math.abs(y.more) - Math.abs(x.more))[0];
    if (most)
      list.push({
        id: "vesting",
        text: "We guessed your stock arrives evenly over 4 years.",
        effect: `If more comes ${most.v === "later" ? "later" : "up front"}, you’d keep about ${less(most.more)} in year ${at + 1}.`,
        worth: Math.abs(most.more),
      });
  }
  return list.filter((g) => g.worth >= 100).sort((x, y) => y.worth - x.worth);
}
export const VESTING_CHOICES = [
  { value: "even", name: "Evenly", heights: VESTING.even },
  { value: "later", name: "More later", heights: VESTING.later },
  { value: "front", name: "More up front", heights: VESTING.front },
] as const;
export const confirmVesting = (record: PayRecord, v: Vesting): PayRecord => ({
  ...record,
  jobs: record.jobs.map((job) => ({
    ...job,
    pay: job.pay.map((p) =>
      p.kind === "stockGrant"
        ? { ...p, vesting: { value: vestingSteps(v), source: "typed" as const } }
        : p,
    ),
  })),
});
export const hasStock = (years: Year[]) => years.some((y) => isShown(y.flow.parts.vesting));
