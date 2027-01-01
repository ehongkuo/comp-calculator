/** The version we save now. Raise it with every change to the shapes in src/model/pay.ts. */
export const VERSION = 8;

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
  // Choices gained what happens to shares bought through a stock purchase plan. Until now they were always sold.
  2: (older) => ({
    ...older,
    person: inside(older.person, (person) => ({
      ...person,
      choices: inside(person.choices, (choices) => ({
        whenPlanBuys: { value: "sellAll", source: "assumed" },
        ...choices,
      })),
    })),
  }),
  // Savings can be "max" as well as an amount. Amounts mean what they did.
  3: (older) => older,
  // An employer match gained a second step. No one has given one yet.
  4: (older) => ({
    ...older,
    jobs: each(older.jobs, (job) => ({
      ...job,
      pay: each(job.pay, (piece) =>
        piece.kind === "employerSavings"
          ? { ...piece, match401k: inside(piece.match401k, (match) => ({ next: null, ...match })) }
          : piece,
      ),
    })),
  }),
  // Grants gained how often stock arrives, and whether the first year's waits. No one has said yet.
  5: (older) => ({
    ...older,
    jobs: each(older.jobs, (job) => ({
      ...job,
      pay: each(job.pay, (piece) =>
        piece.kind === "stockGrant" ? { everyMonths: null, firstYearWaits: null, ...piece } : piece,
      ),
    })),
  }),
  // Whether a grant's first year waits became how long it waits. Waiting meant until the year ended, so 12 months.
  6: (older) => ({
    ...older,
    jobs: each(older.jobs, (job) => ({
      ...job,
      pay: each(job.pay, (piece) => {
        if (piece.kind !== "stockGrant") return piece;
        const { firstYearWaits, ...grant } = piece;
        const cliffMonths = inside(firstYearWaits, (waits) => ({
          ...waits,
          value: waits.value === true ? 12 : waits.value === false ? 0 : waits.value,
        }));
        return { ...grant, cliffMonths };
      }),
    })),
  }),
  // Places gained the state they live in. No one has said yet.
  7: (older) => ({
    ...older,
    jobs: each(older.jobs, (job) => ({
      ...job,
      places: each(job.places, (place) => ({ home: null, ...place })),
    })),
  }),
};

type Details = Record<string, unknown>;
/** Changes one part of the record. Anything that isn't one stays as it is, for the check to find. */
const inside = (part: unknown, change: (part: Details) => Details): unknown =>
  typeof part === "object" && part !== null && !Array.isArray(part)
    ? change(part as Details)
    : part;

/** Changes each item of a list. Anything that isn't one stays as it is, for the check to find. */
function each(
  list: unknown,
  change: (item: Record<string, unknown>) => Record<string, unknown>,
): unknown {
  if (!Array.isArray(list)) return list;
  return list.map((item: unknown) => inside(item, change));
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
