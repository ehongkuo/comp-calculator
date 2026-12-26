import type { Value } from "../model/pay";

// Moves one answer in and out of the saved record, keeping where it came from.

export const typed = <T>(value: T): Value<T> => ({ value, source: "typed" });
export const assumed = <T>(value: T): Value<T> => ({ value, source: "assumed" });
/** Their answer. One that hasn't changed keeps where it came from. */
export const answer = <T>(
  given: T | null,
  old: Value<T> | null | undefined,
  otherwise: Value<T>,
) => {
  if (given == null) return otherwise;
  const isSame =
    old && old.source !== "assumed" && JSON.stringify(old.value) === JSON.stringify(given);
  return isSame ? old : typed(given);
};
/** What they told us. Null when it's only our default. */
export const given = <T>(value: Value<T> | null | undefined) =>
  value && value.source !== "assumed" ? value.value : null;
