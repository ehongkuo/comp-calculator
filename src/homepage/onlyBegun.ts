import type { PayRecord } from "../model/pay";
import { emptyRecord } from "../model/start";
import { newJob } from "./answers";
import { LIKELY_SALARY } from "./typed";

/**
 * Whether there's nothing here yet but a state, or a salary too small to be whole. Leaving the salary field saves half a
 * number, so "Undo" stays until there's more than this.
 */
export function hasOnlyBegun({ person, jobs }: PayRecord): boolean {
  const [job = newJob(), ...others] = jobs;
  const { pay, places, ...rest } = job;
  const { pay: _, places: __, ...untouched } = newJob();
  return (
    !others.length &&
    isSame(person, emptyRecord().person) &&
    isSame(rest, untouched) &&
    places.length <= 1 &&
    places.every((place) => !place.taxRatePercent && !place.start && !place.home) &&
    pay.length <= 1 &&
    pay.every((p) => p.kind === "salary" && !p.start && p.yearly.value < LIKELY_SALARY)
  );
}

/** Both start from the same code, so their details are in the same order. */
const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
