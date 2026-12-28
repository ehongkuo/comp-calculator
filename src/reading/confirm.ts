import { type Answers, OWNER, read, write } from "../homepage/answers";
import { draftOf, errorsIn, writeDates } from "../homepage/dates";
import type { IsoDate, PayRecord } from "../model/pay";

type Saved = Parameters<typeof write>[1];

/**
 * The record with the values someone confirmed, marked as read from a document. Everything else stays as it was.
 * The rest is what they had to type: shares are worth nothing here without a price, a stock purchase plan buys nothing
 * without the share of salary they put in, and `hasYears` says they gave the grant's years.
 */
export function confirm(
  record: PayRecord,
  confirmed: Partial<Answers>,
  {
    price,
    plan,
    start,
    hasYears = false,
  }: { price?: number; plan?: number; start?: IsoDate; hasYears?: boolean } = {},
): PayRecord {
  const before = read(record);
  const changes: Partial<Answers> = {
    ...confirmed,
    ...(price != null && { price }),
    ...(plan != null && { plan }),
  };
  // A tax rate and a city belong to their state.
  if (changes.state && changes.state !== before.state)
    Object.assign(changes, { rate: null, city: null });
  const owners = new Set(Object.keys(changes).map((id) => OWNER[id as keyof Answers]));
  let after = record;
  for (const owner of owners) after = write(after, owner as Saved, { ...read(after), ...changes });
  // `write` puts a 0 beside an after-tax amount when there's no share of salary yet. Nobody confirmed that.
  if (changes.k401 == null && before.k401 == null) {
    const { person } = after;
    const { percent401k } = record.person.choices;
    after = { ...after, person: { ...person, choices: { ...person.choices, percent401k } } };
  }
  if (start && !startError(after, start))
    after = writeDates(after, { kind: "start" }, { start, place: null, amount: null });
  let marked = fromDocument(record, after) as PayRecord;
  if (plan != null) {
    const { person } = marked;
    const stockPurchasePercent = { value: plan, source: "typed" as const };
    const choices = { ...person.choices, stockPurchasePercent };
    marked = { ...marked, person: { ...person, choices } };
  }
  if (price == null && !hasYears) return marked;
  const jobs = marked.jobs.map((job, i) =>
    i > 0
      ? job
      : {
          ...job,
          ...(price != null &&
            job.sharePrice && { sharePrice: { ...job.sharePrice, source: "typed" as const } }),
          ...(hasYears && { pay: job.pay.map(withTypedYears) }),
        },
  );
  return { ...marked, jobs };
}

/** How long a grant takes came from them, not the document. A split we assumed stays our guess. */
const withTypedYears = (pay: PayRecord["jobs"][number]["pay"][number]) =>
  "vesting" in pay && pay.vesting?.source === "document"
    ? { ...pay, vesting: { ...pay.vesting, source: "typed" as const } }
    : pay;

/** Why a start date can't be used with the moves and earlier pay they have now. */
export function startError(record: PayRecord, start: IsoDate): string | null {
  const form = { kind: "start" } as const;
  return errorsIn(record, form, { ...draftOf(record, form), start }, null).start ?? null;
}

/** `write` saves an answer as typed. Each one that's new came from the document instead. */
function fromDocument(before: unknown, after: unknown): unknown {
  if (before === after || typeof after !== "object" || after === null) return after;
  const old = (typeof before === "object" ? before : null) as Record<string, unknown> | null;
  if (Array.isArray(after)) return after.map((item, i) => fromDocument(old?.[i], item));
  if ("source" in after && "value" in after)
    return after.source === "typed" ? { ...after, source: "document" } : after;
  return Object.fromEntries(
    Object.entries(after).map(([key, v]) => [key, fromDocument(old?.[key], v)]),
  );
}
