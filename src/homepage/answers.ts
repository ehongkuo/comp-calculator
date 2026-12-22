import { fromPay } from "../math/fromPay";
import type {
  Choices,
  DollarsOrShares,
  Job,
  PayRecord,
  PercentOrDollars,
  Person,
  Piece,
  Step,
  Value,
} from "../model/pay";
import { emptyRecord } from "../model/start";

// Turns the saved record into answers to the questions on the home page, and answers back into the record.
// `null` means not answered, or "Not sure". The record then holds our default, marked as assumed.

export type Vesting = "even" | "later" | "front";
export type Paid = "first" | "split";

export type Answers = {
  salary: number | null;
  state: string | null;
  rate: number | null;
  bonus: number | null;
  bonusUnit: PercentOrDollars["unit"];
  stock: number | null;
  stockUnit: DollarsOrShares["unit"];
  vesting: Vesting | null;
  price: number | null;
  grantPrice: number | null;
  sales: Choices["whenSharesVest"]["value"] | null;
  signOn: number | null;
  paid: Paid | null;
  k401: number | null;
  k401Type: Choices["type401k"]["value"] | null;
  afterTax: number | null;
  hsa: number | null;
  hsaCovers: Choices["hsaCoverage"]["value"] | null;
  spending: number | null;
  filing: Person["filing"]["value"] | null;
  age: number | null;
};

/** The groups of questions someone can open. */
export type Form =
  | "salary"
  | "state"
  | "bonus"
  | "stock"
  | "signOn"
  | "k401"
  | "hsa"
  | "prices"
  | "sales"
  | "spending"
  | "filing"
  | "age";

/** What "What else do you get?" offers, in order. Add new kinds of pay here. */
export const PIECES = ["bonus", "stock", "signOn", "k401", "hsa"] as const satisfies Form[];

const typed = <T>(value: T): Value<T> => ({ value, source: "typed" });
const assumed = <T>(value: T): Value<T> => ({ value, source: "assumed" });
const answer = <T>(given: T | null, otherwise: Value<T>) =>
  given == null ? otherwise : typed(given);
/** What they told us. Null when it's only our default. */
const given = <T>(value: Value<T> | null | undefined) =>
  value && value.source !== "assumed" ? value.value : null;

/** The percent that arrives in each year of a grant. */
export const VESTING: Record<Vesting, number[]> = {
  even: [25, 25, 25, 25],
  later: [5, 15, 40, 40],
  front: [40, 30, 20, 10],
};
/** Every 3 months. Unless more comes up front, the first stock waits until the end of year 1. */
export const vestingSteps = (pattern: Vesting): Step[] =>
  VESTING[pattern].flatMap((percent, year) =>
    year === 0 && pattern !== "front"
      ? [{ monthsAfterStart: 12, percent }]
      : [3, 6, 9, 12].map((m) => ({ monthsAfterStart: 12 * year + m, percent: percent / 4 })),
  );
export const paidSteps = (paid: Paid): Step[] =>
  paid === "split"
    ? [
        { monthsAfterStart: 0, percent: 50 },
        { monthsAfterStart: 12, percent: 50 },
      ]
    : [{ monthsAfterStart: 0, percent: 100 }];

/** Which of our patterns a schedule is. Null for a guess, or a schedule of their own. */
function patternOf<T extends string>(
  schedule: Value<Step[]> | undefined,
  patterns: readonly T[],
  steps: (pattern: T) => Step[],
): T | null {
  const list = given(schedule);
  return (list && patterns.find((p) => JSON.stringify(steps(p)) === JSON.stringify(list))) ?? null;
}
/** Leaves a schedule alone unless its answer changed, so one we have no name for isn't lost. */
function schedule<T extends string>(
  old: Value<Step[]> | undefined,
  chosen: T | null,
  patterns: readonly [T, ...T[]],
  steps: (pattern: T) => Step[],
): Value<Step[]> {
  if (old && chosen === patternOf(old, patterns, steps)) return old;
  return chosen ? typed(steps(chosen)) : assumed(steps(patterns[0]));
}
const VESTINGS = ["even", "later", "front"] as const;
const PAID = ["first", "split"] as const;

const newJob = (): Job => ({
  id: "job-1",
  type: assumed("offer"),
  start: null,
  places: [],
  sharePrice: null,
  pay: [],
});
const find = <K extends Piece["kind"]>(job: Job | undefined, kind: K) =>
  job?.pay.find((p): p is Extract<Piece, { kind: K }> => p.kind === kind);

export function read({ person, jobs: [job] }: PayRecord): Answers {
  const { choices } = person;
  const bonus = find(job, "bonus")?.amount.value;
  const grant = find(job, "stockGrant");
  const signOn = find(job, "oneTimeCash");
  return {
    salary: find(job, "salary")?.yearly.value ?? null,
    state: job?.places[0]?.state.value ?? null,
    rate: job?.places[0]?.taxRatePercent?.value ?? null,
    bonus: bonus?.amount ?? null,
    bonusUnit: bonus?.unit ?? "percent",
    stock: grant?.total.value.amount ?? null,
    stockUnit: grant?.total.value.unit ?? "dollars",
    vesting: patternOf(grant?.vesting, VESTINGS, vestingSteps),
    price: job?.sharePrice?.value ?? null,
    grantPrice: grant?.grantPrice?.value ?? null,
    sales: given(choices.whenSharesVest),
    signOn: signOn?.total.value ?? null,
    paid: patternOf(signOn?.payments, PAID, paidSteps),
    k401: given(choices.percent401k),
    k401Type: given(choices.type401k),
    afterTax: choices.afterTax401kYearly.value || null,
    hsa: choices.hsaYearly.value || null,
    hsaCovers: given(choices.hsaCoverage),
    spending: person.monthlySpending?.value ?? null,
    filing: given(person.filing),
    age: person.age?.value ?? null,
  };
}

/** The record with one group's answers changed. Answers from other groups are never touched. */
export function write(record: PayRecord, form: Form, a: Answers): PayRecord {
  const defaults = emptyRecord().person;
  const job = record.jobs[0] ?? newJob();
  const withJob = (changes: Partial<Job>): PayRecord => ({
    ...record,
    jobs: [{ ...job, ...changes }, ...record.jobs.slice(1)],
  });
  const withPerson = (changes: Partial<Person>): PayRecord => ({
    ...record,
    person: { ...record.person, ...changes },
  });
  const withChoices = (changes: Partial<Choices>) =>
    withPerson({ choices: { ...record.person.choices, ...changes } });
  /** Changes the first piece of its kind, adds one, or takes it away. */
  const withPiece = (kind: Piece["kind"], piece: Piece | null, changes: Partial<Job> = {}) => {
    const at = job.pay.findIndex((p) => p.kind === kind);
    const pay = job.pay.filter((_, i) => i !== at);
    if (piece) pay.splice(at < 0 ? pay.length : at, 0, piece);
    return withJob({ pay, ...changes });
  };

  switch (form) {
    case "salary": {
      const old = find(job, "salary") ?? { kind: "salary", id: "salary", start: null };
      return withPiece("salary", a.salary ? { ...old, yearly: typed(a.salary) } : null);
    }
    case "state": {
      if (!a.state) return record;
      const place = {
        state: typed(a.state),
        taxRatePercent: a.rate == null ? null : typed(a.rate),
        start: job.places[0]?.start ?? null,
      };
      return withJob({ places: [place, ...job.places.slice(1)] });
    }
    case "bonus": {
      const old = find(job, "bonus") ?? { kind: "bonus", id: "bonus", paidInMonth: null };
      const amount = typed({ unit: a.bonusUnit, amount: a.bonus ?? 0 });
      return withPiece("bonus", a.bonus ? { ...old, amount } : null);
    }
    case "stock":
    case "prices": {
      if (!a.stock) return withPiece("stockGrant", null, { sharePrice: null });
      // Shares can't be counted until there's a price, so what was there before stays.
      if (a.stockUnit === "shares" && a.price == null) return record;
      const old = find(job, "stockGrant");
      return withPiece(
        "stockGrant",
        {
          ...(old ?? { kind: "stockGrant", id: "stock", start: null }),
          total: typed({ unit: a.stockUnit, amount: a.stock }),
          grantPrice: a.grantPrice == null ? null : typed(a.grantPrice),
          vesting: schedule(old?.vesting, a.vesting, VESTINGS, vestingSteps),
        },
        { sharePrice: a.price == null ? null : typed(a.price) },
      );
    }
    case "signOn": {
      const old = find(job, "oneTimeCash");
      return withPiece(
        "oneTimeCash",
        a.signOn
          ? {
              ...(old ?? { kind: "oneTimeCash", id: "sign-on" }),
              total: typed(a.signOn),
              payments: schedule(old?.payments, a.paid, PAID, paidSteps),
            }
          : null,
      );
    }
    case "k401":
      return withChoices({
        percent401k: a.k401 == null && a.afterTax ? typed(0) : answer(a.k401, assumed(0)),
        type401k: answer(a.k401Type, defaults.choices.type401k),
        afterTax401kYearly: answer(a.afterTax, assumed(0)),
      });
    case "hsa":
      return withChoices({
        hsaYearly: answer(a.hsa, assumed(0)),
        hsaCoverage: answer(a.hsaCovers, defaults.choices.hsaCoverage),
      });
    case "sales":
      return withChoices({ whenSharesVest: answer(a.sales, defaults.choices.whenSharesVest) });
    case "spending":
      return withPerson({ monthlySpending: a.spending ? typed(a.spending) : null });
    case "filing":
      return withPerson({ filing: answer(a.filing, defaults.filing) });
    case "age":
      return withPerson({ age: a.age == null ? null : typed(a.age) });
  }
}

/** The answers that go away with "Remove". */
const REMOVED: Partial<Record<Form, Partial<Answers>>> = {
  bonus: { bonus: null },
  stock: { stock: null },
  signOn: { signOn: null },
  k401: { k401: null, k401Type: null, afterTax: null },
  hsa: { hsa: null, hsaCovers: null },
  spending: { spending: null },
};
export const canRemove = (form: Form) => form in REMOVED;
export const remove = (record: PayRecord, form: Form) =>
  write(record, form, { ...read(record), ...REMOVED[form] });

/** Whether they've told us about this. */
export function has(form: Form, a: Answers): boolean {
  if (form === "k401") return a.k401 != null || a.afterTax != null;
  if (form === "stock") return !!a.stock;
  if (form === "prices") return !!a.stock && a.stockUnit === "dollars" && a.price != null;
  if (form === "sales") return !!a.stock && a.sales != null;
  return !!a[form];
}

/** The bonus in the other unit, keeping what it's worth. */
export function bonusIn(unit: Answers["bonusUnit"], a: Answers): Partial<Answers> {
  if (unit === a.bonusUnit || a.bonus == null || !a.salary) return { bonusUnit: unit };
  const bonus =
    unit === "dollars"
      ? Math.round((a.salary * a.bonus) / 100)
      : Math.round((a.bonus / a.salary) * 10000) / 100;
  return { bonusUnit: unit, bonus };
}
/** The grant in the other unit, keeping what it was worth at grant. Blank when there's no price to work it out. */
export function stockIn(unit: Answers["stockUnit"], a: Answers): Partial<Answers> {
  if (unit === a.stockUnit) return {};
  const price = a.grantPrice ?? a.price;
  const stock =
    a.stock && price ? Math.round(unit === "dollars" ? a.stock * price : a.stock / price) : null;
  return { stockUnit: unit, stock };
}

/** Tax rates typed for each state, so going back to a state brings its rate back. */
export type Rates = Record<string, number | null>;
/** A tax rate belongs to its state, so choosing another state doesn't carry it over. */
export function chooseState(a: Answers, state: string, rates: Rates): [Answers, Rates] {
  const known = a.state ? { ...rates, [a.state]: a.rate } : rates;
  return [{ ...a, state, rate: known[state] ?? null }, known];
}

/** Whether we need the person's own tax rate for this state, because we don't have its rules. */
export function needsRate(state: string | null): boolean {
  if (!state) return false;
  const places = [{ state: typed(state), taxRatePercent: null, start: null }];
  const result = fromPay(emptyRecord().person, { ...newJob(), places });
  return !result.ok && result.problems.some((p) => p.kind === "unsupportedState");
}
