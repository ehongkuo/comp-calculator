/** The version we save now. Raise it with every change to the shapes in src/model/pay.ts. */
export const VERSION = 2;

/** Turns a saved record from one version into the next. */
export type Upgrade = (older: Record<string, unknown>) => Record<string, unknown>;

/** `UPGRADES[1]` turns version 1 into version 2, and so on. Never edit or remove one that has been published. */
export const UPGRADES: Record<number, Upgrade> = {
  // Places gained the New York City answer. No one has given it yet.
  1: (older) => ({
    ...older,
    jobs: each(older.jobs, (job) => ({
      ...job,
      places: each(job.places, (place) => ({ livesInNewYorkCity: null, ...place })),
    })),
  }),
};

/** Changes each item of a list. Anything that isn't one stays as it is, for the check to find. */
function each(
  list: unknown,
  change: (item: Record<string, unknown>) => Record<string, unknown>,
): unknown {
  if (!Array.isArray(list)) return list;
  return list.map((item: unknown) =>
    typeof item === "object" && item !== null ? change(item as Record<string, unknown>) : item,
  );
}

export function upgrade(
  saved: Record<string, unknown>,
  from: number,
  to = VERSION,
  upgrades = UPGRADES,
): Record<string, unknown> {
  let record = saved;
  for (let version = from; version < to; version++) {
    const next = upgrades[version];
    if (!next) throw new Error(`No upgrade from version ${version}`);
    record = next(record);
  }
  return record;
}
