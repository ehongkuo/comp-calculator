import { movesIn } from "../flow/moves";
import { dateText, isEarlier, stateName } from "../flow/words";
import type { IsoDate, Job, PayRecord, Place, Value } from "../model/pay";
import { type Answers, asksCity, needsRate } from "./answers";
import { yearBefore } from "./earlierJob";
import { errorIn, type NumberRules, showNumber } from "./questions";

// When the job starts, moves to another state, and pay from an earlier job. All optional. Like answers.ts, this turns
// the saved record into answers and back, and says what's wrong with a date.
//
// The first of the job's places is where it starts, with no date of its own. A place dated before the job is where the
// earlier job was. Any other is a move.

export type DatesForm = { kind: "start" } | { kind: "move"; move: Place | null } | EarlierForm;
type EarlierForm = { kind: "earlier" };

/** What's in the fields, as typed. A date is blank until it's a whole one. */
export type Draft = {
  start: string;
  state: string;
  rate: string;
  city: Answers["city"];
  date: string;
  amount: string;
};
export type DraftId = keyof Draft;

const FIRST_DATE = "1990-01-01";
const LAST_DATE = "2040-12-31";
export const DATE_RANGE = { min: FIRST_DATE, max: LAST_DATE };
/** The first tax year whose rules we have. */
const FIRST_RULES = 2026;

const typed = <T>(value: T): Value<T> => ({ value, source: "typed" });
/** The same answer again keeps where it came from. */
const keep = <T>(value: T, old: Value<T> | null | undefined) =>
  old && old.value === value && old.source !== "assumed" ? old : typed(value);
const isSame = (a: Place, b: Place | null) => JSON.stringify(a) === JSON.stringify(b);
const yearOf = (date: IsoDate) => Number(date.slice(0, 4));

export type Dates = {
  start: IsoDate | null;
  /** In order. One to where they already are, after another answer changed, is kept but isn't in here. */
  moves: Place[];
  earlier: { amount: number; taxYear: number; place: Place | null } | null;
};
export function readDates({ person, jobs: [job] }: PayRecord): Dates {
  const others = job?.places.slice(1) ?? [];
  const pay = person.earnedElsewhere?.value;
  return {
    start: job?.start?.value ?? null,
    moves: job ? movesIn(job).map((m) => m.place) : [],
    earlier: pay ? { ...pay, place: others.find((p) => job && isEarlier(job, p)) ?? null } : null,
  };
}

export function draftOf(record: PayRecord, form: DatesForm): Draft {
  const { start, earlier } = readDates(record);
  const home = record.jobs[0]?.places[0];
  const place = form.kind === "move" ? form.move : (earlier?.place ?? null);
  const lives = place?.livesInNewYorkCity;
  return {
    start: start ?? "",
    state: place?.state.value ?? (form.kind === "earlier" ? (home?.state.value ?? "") : ""),
    rate: showNumber(place?.taxRatePercent?.value ?? null, 3),
    city: !lives || lives.source === "assumed" ? null : lives.value ? "yes" : "no",
    date: (form.kind === "move" && place?.start?.value) || "",
    amount: form.kind === "earlier" ? showNumber(earlier?.amount ?? null) : "",
  };
}

/** The earlier job was in the state this one starts in, and has no answers of its own about it. */
const isAtHome = (record: PayRecord, form: DatesForm, state: string) =>
  form.kind === "earlier" &&
  state === record.jobs[0]?.places[0]?.state.value &&
  state !== readDates(record).earlier?.place?.state.value;

/** What a group asks, in order. Four at most. */
export function asks(record: PayRecord, form: DatesForm, { state }: Draft): DraftId[] {
  if (form.kind === "start") return ["start"];
  const about: DraftId[] =
    !state || isAtHome(record, form, state)
      ? []
      : needsRate(state)
        ? ["rate"]
        : asksCity(state)
          ? ["city"]
          : [];
  return form.kind === "move"
    ? ["start", "state", ...about, "date"]
    : ["start", "amount", "state", ...about];
}

export const EARLIER_PAY: NumberRules = {
  kind: "number",
  label: "What that job paid",
  before: "$",
  most: 1e7,
  example: "60,000 or 60k",
  required: "Enter an amount, like 60,000 or 60k.",
  notZero: "Enter more than 0.",
};

type Errors = Partial<Record<DraftId, string>>;
/** How to fix each field, for the ones that need it. `broken` are dates that are half typed or don't exist. */
export function errorsIn(
  record: PayRecord,
  form: DatesForm,
  draft: Draft,
  rate: NumberRules | null,
  broken: ReadonlySet<DraftId> = new Set(),
): Errors {
  const { start, state, date } = draft;
  const { moves, earlier } = readDates(record);
  const others = moves.filter((p) => form.kind !== "move" || !isSame(p, form.move));
  const errors: Errors = {};
  const isRange = (d: IsoDate) => d >= FIRST_DATE && d <= LAST_DATE;
  const RANGE = `Enter a year from ${yearOf(FIRST_DATE)} to ${yearOf(LAST_DATE)}.`;
  const BROKEN = "Enter a full date that exists, like 09/01/2026.";

  const startError = () => {
    if (broken.has("start")) return BROKEN;
    if (!start) {
      if (form.kind !== "start") return "Enter the date this job starts.";
      const needsIt = moves.length ? "Your move counts" : earlier ? "Your earlier pay counts" : "";
      if (needsIt) return `Enter a date. ${needsIt} from it.`;
      return readDates(record).start ? "Enter a date, or choose “Remove start date”." : null;
    }
    if (!isRange(start)) return RANGE;
    const next = others.find((p) => p.start && p.start.value <= start)?.start;
    if (next) return `Enter a date before your move on ${dateText(next.value)}.`;
    if (form.kind !== "earlier") return null;
    if (yearOf(start) < FIRST_RULES)
      return `Enter a date in ${FIRST_RULES} or later. We don’t have tax rules for the years before.`;
    return start.endsWith("-01-01")
      ? "Enter a date after January 1. Nothing comes before that in the same year."
      : null;
  };
  const dateError = () => {
    if (broken.has("date")) return BROKEN;
    if (!date) return "Enter the date you move.";
    if (!isRange(date)) return RANGE;
    if (start && !startError() && date <= start)
      return `Enter a date after this job starts on ${dateText(start)}.`;
    return others.some((p) => p.start?.value === date)
      ? "Enter another date. You already have a move that day."
      : null;
  };
  const stateError = () => {
    if (!state) return "Choose a state.";
    if (form.kind !== "move" || asksCity(state)) return null;
    // Where they'd be leaving. Moving in or out of New York City is still a move.
    const from =
      others.findLast((p) => date && p.start && p.start.value < date) ?? record.jobs[0]?.places[0];
    return from?.state.value === state
      ? `Choose another state. You’re already in ${stateName(state)} then.`
      : null;
  };
  const checks: Record<DraftId, () => string | null> = {
    start: startError,
    state: stateError,
    rate: () => (rate ? errorIn(rate, draft.rate) : null),
    city: () => null,
    date: dateError,
    amount: () => errorIn(EARLIER_PAY, draft.amount),
  };
  for (const id of asks(record, form, draft)) {
    const error = checks[id]();
    if (error) errors[id] = error;
  }
  return errors;
}

/** What's being saved, once every field is right. */
export type Entry = {
  start: IsoDate | null;
  /** The move, or where the earlier job was. */
  place: Place | null;
  amount: number | null;
};
export function entryOf(
  record: PayRecord,
  form: DatesForm,
  draft: Draft,
  numbers: { rate: number | null; amount: number | null },
): Entry {
  const { state, city } = draft;
  const old = form.kind === "move" ? form.move : (readDates(record).earlier?.place ?? null);
  const hasPlace = form.kind !== "start" && !isAtHome(record, form, state);
  // Before the job by any amount puts them there on January 1.
  const from = form.kind === "earlier" ? yearBefore(draft.start) : draft.date;
  return {
    start: draft.start || null,
    place: hasPlace
      ? {
          state: keep(state, old?.state),
          taxRatePercent:
            needsRate(state) && numbers.rate != null
              ? keep(numbers.rate, old?.taxRatePercent)
              : null,
          livesInNewYorkCity:
            asksCity(state) && city ? keep(city === "yes", old?.livesInNewYorkCity) : null,
          start: keep(from, old?.start),
        }
      : null,
    amount: form.kind === "earlier" ? numbers.amount : null,
  };
}

const withJob = (record: PayRecord, change: (job: Job) => Job): PayRecord => ({
  ...record,
  jobs: record.jobs.map((job, i) => (i ? job : change(job))),
});

/** Changes the start date. Where the earlier job was moves with it, so it never turns into a move. */
function withStart(record: PayRecord, start: IsoDate | null): PayRecord {
  if (start === (record.jobs[0]?.start?.value ?? null)) return record;
  const { moves } = readDates(record);
  return withJob(record, (job) => ({
    ...job,
    start: start ? typed(start) : null,
    places: job.places.flatMap((p, i) => {
      if (start && isEarlier(job, p)) return [{ ...p, start: typed(yearBefore(start)) }];
      // A move no one can see mustn't need a date that's gone, or turn into where an earlier job was.
      const isHidden = i > 0 && !isEarlier(job, p) && !moves.includes(p);
      return isHidden && (!start || (p.start?.value ?? "") <= start) ? [] : [p];
    }),
  }));
}
/** Puts one place where another was, adds it, or takes one away. */
const withPlace = (record: PayRecord, old: Place | null, next: Place | null) =>
  withJob(record, (job) => {
    const at = job.places.findIndex((p, i) => i > 0 && isSame(p, old));
    const places = job.places.filter((_, i) => i !== at);
    if (next) places.splice(at < 0 ? places.length : at, 0, next);
    return { ...job, places };
  });

/** Saves one group, and touches nothing else. Nulls take away what they'd hold. */
export function writeDates(record: PayRecord, form: DatesForm, next: Entry): PayRecord {
  if (!record.jobs.length) return record;
  const dated = withStart(record, next.start);
  if (form.kind === "start") return dated;
  if (form.kind === "move") {
    const { moves } = readDates(dated);
    const date = next.place?.start?.value;
    // One no one can see, on the same day, gives way.
    const free = withJob(dated, (job) => ({
      ...job,
      places: job.places.filter((p, i) => !i || p.start?.value !== date || moves.includes(p)),
    }));
    return withPlace(free, form.move, next.place);
  }
  const { earlier } = readDates(dated);
  const pay = next.amount && next.start && { taxYear: yearOf(next.start), amount: next.amount };
  const was = record.person.earnedElsewhere;
  return withPlace(
    {
      ...dated,
      person: {
        ...dated.person,
        earnedElsewhere: !pay
          ? null
          : JSON.stringify(was?.value) === JSON.stringify(pay)
            ? was
            : typed(pay),
      },
    },
    earlier?.place ?? null,
    next.place,
  );
}

/** Whether they're adding this, not changing it. */
export function isNew(record: PayRecord, form: DatesForm): boolean {
  return form.kind === "move" ? !form.move : !readDates(record)[form.kind];
}

/** Nothing else counts from a start date once the moves and the earlier pay are gone. */
export function canRemoveDates(record: PayRecord, form: DatesForm): boolean {
  const { start, moves, earlier } = readDates(record);
  if (form.kind === "start") return start != null && !moves.length && !earlier;
  return form.kind === "move" ? form.move != null : earlier != null;
}
export function removeDates(record: PayRecord, form: DatesForm): PayRecord {
  if (form.kind === "start") return withStart(record, null);
  if (form.kind === "move") return withPlace(record, form.move, null);
  const place = readDates(record).earlier?.place ?? null;
  const { person } = record;
  const without = { ...record, person: { ...person, earnedElsewhere: null } };
  return place ? withPlace(without, place, null) : without;
}

/** What a guess about New York City opens: the earlier job, or the first move that hasn't said. */
export function formFor(topic: "start" | "move" | "earlier", record: PayRecord): DatesForm {
  if (topic === "start") return { kind: "start" };
  if (topic === "earlier") return { kind: "earlier" };
  const isUnsure = (p: Place) =>
    asksCity(p.state.value) && (!p.livesInNewYorkCity || p.livesInNewYorkCity.source === "assumed");
  return { kind: "move", move: readDates(record).moves.find(isUnsure) ?? null };
}
