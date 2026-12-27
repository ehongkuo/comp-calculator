import { movesIn } from "../flow/moves";
import { isEarlier } from "../flow/words";
import type { IsoDate, PayRecord, Place } from "../model/pay";
import { asksCity } from "./answers";

// What's been said about dates and moves, and which question changes it. dates.ts has the questions themselves, which
// only load when someone opens one.

export type DatesForm = { kind: "start" } | { kind: "move"; move: Place | null } | EarlierForm;
type EarlierForm = { kind: "earlier" };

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

/** Whether they're adding this, not changing it. */
export function isNew(record: PayRecord, form: DatesForm): boolean {
  return form.kind === "move" ? !form.move : !readDates(record)[form.kind];
}

/** What a guess about New York City opens: the earlier job, or the first move that hasn't said. */
export function formFor(topic: "start" | "move" | "earlier", record: PayRecord): DatesForm {
  if (topic === "start") return { kind: "start" };
  if (topic === "earlier") return { kind: "earlier" };
  const isUnsure = (p: Place) =>
    asksCity(p.state.value) && (!p.livesInNewYorkCity || p.livesInNewYorkCity.source === "assumed");
  return { kind: "move", move: readDates(record).moves.find(isUnsure) ?? null };
}
