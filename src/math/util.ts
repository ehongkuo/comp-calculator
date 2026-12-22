export type DeepPartial<T> = T extends (infer U)[]
  ? U[]
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> | undefined }
    : T;

/** Reads anything as a number that's zero or more. */
export const positive = (v: unknown): number => Math.max(0, Number(v) || 0);

export const clamp = (v: unknown, low: number, high: number): number =>
  Math.min(high, Math.max(low, Number(v) || 0));

// Dates are "yyyy-mm-dd" strings handled at noon UTC, so clock changes and time zones can't shift them.
export const utcDate = (s: string): Date => new Date(`${s}T12:00:00Z`);
export const isoDate = (d: Date): string => d.toISOString().slice(0, 10);
export const yearOf = (s: string): number => Number(s.slice(0, 4));
export const monthOf = (s: string): number => Number(s.slice(5, 7));

/** Moves by whole months, stopping at the last day of a shorter month (Jan 31 + 1 is Feb 28 or 29). */
export function addMonths(s: string, n: number): string {
  const d = utcDate(s);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return isoDate(d);
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Lays `changes` over `base`, going into nested objects. Lists are replaced whole. */
export function merge<T extends object>(base: T, changes: DeepPartial<T> | undefined): T {
  const out: Record<string, unknown> = Object.fromEntries(Object.entries(base));
  for (const [key, value] of Object.entries(changes ?? {})) {
    if (["__proto__", "constructor", "prototype"].includes(key)) continue;
    const under = out[key];
    out[key] = isObject(value) ? merge(isObject(under) ? under : {}, value) : value;
  }
  return out as T;
}
