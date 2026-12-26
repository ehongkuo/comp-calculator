import { type Answers, OWNER, read, write } from "../homepage/answers";
import type { PayRecord } from "../model/pay";

type Saved = Parameters<typeof write>[1];

/**
 * The record with the values someone confirmed, marked as read from a document. Everything else stays as it was.
 * `price` is what they typed, since shares are worth nothing here without one.
 */
export function confirm(record: PayRecord, confirmed: Partial<Answers>, price?: number): PayRecord {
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
  if (price == null) return marked;
  const jobs = marked.jobs.map((job, i) =>
    i > 0 || !job.sharePrice
      ? job
      : { ...job, sharePrice: { ...job.sharePrice, source: "typed" as const } },
  );
  return { ...marked, jobs };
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
