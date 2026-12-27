import { type Answers, OWNER, read, write } from "../homepage/answers";
import type { PayRecord } from "../model/pay";

type Saved = Parameters<typeof write>[1];

/**
 * The record with the values someone confirmed, marked as read from a document. Everything else stays as it was.
 * `typed` is what they said themselves: a share price, since shares are worth nothing here without one, and a grant's years.
 */
export function confirm(
  record: PayRecord,
  confirmed: Partial<Answers>,
  { price, hasYears = false }: { price?: number; hasYears?: boolean } = {},
): PayRecord {
  const before = read(record);
  const changes: Partial<Answers> = { ...confirmed, ...(price != null && { price }) };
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
  const marked = fromDocument(record, after) as PayRecord;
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
