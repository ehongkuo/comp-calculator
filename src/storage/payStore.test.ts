import { expect, test } from "vitest";
import type { Job, PayRecord } from "../model/pay";
import { emptyRecord, SAMPLE_JOB_ID } from "../model/start";
import { isPayRecord } from "./check";
import { createPayStore, KEY } from "./payStore";
import { UPGRADES, VERSION } from "./upgrades";

const typed = <T>(value: T) => ({ value, source: "typed" as const });
const fromDocument = <T>(value: T) => ({ value, source: "document" as const });
const assumed = <T>(value: T) => ({ value, source: "assumed" as const });

/** Made-up numbers, with every kind of pay and every source. */
const job: Job = {
  id: "job-1",
  type: typed("offer"),
  start: typed("2026-09-01"),
  places: [
    { state: typed("CA"), taxRatePercent: null, home: null, livesInNewYorkCity: null, start: null },
    {
      state: typed("OR"),
      taxRatePercent: typed(8),
      home: null,
      livesInNewYorkCity: null,
      start: typed("2027-07-01"),
    },
  ],
  sharePrice: typed(50),
  pay: [
    { kind: "salary", id: "a", yearly: fromDocument(180000), start: null },
    {
      kind: "bonus",
      id: "b",
      amount: typed({ unit: "percent", amount: 10 }),
      paidInMonth: assumed(3),
    },
    {
      kind: "oneTimeCash",
      id: "c",
      total: typed(20000),
      payments: assumed([{ monthsAfterStart: 0, percent: 100 }]),
    },
    {
      kind: "stockGrant",
      everyMonths: null,
      cliffMonths: null,
      id: "d",
      total: typed({ unit: "dollars", amount: 200000 }),
      grantPrice: null,
      start: null,
      vesting: assumed(
        [12, 24, 36, 48].map((monthsAfterStart) => ({ monthsAfterStart, percent: 25 })),
      ),
    },
    {
      kind: "employerSavings",
      id: "e",
      match401k: {
        ratePercent: typed(50),
        limit: typed({ unit: "percent", amount: 6 }),
        next: null,
      },
      hsaYearly: typed(500),
    },
    {
      kind: "stockPurchasePlan",
      id: "f",
      discountPercent: typed(15),
      looksBack: assumed(true),
      purchaseMonths: assumed([5, 11]),
    },
    { kind: "deduction", id: "g", yearly: typed(2400), beforeTax: assumed(true) },
  ],
};
const record: PayRecord = {
  person: {
    ...emptyRecord().person,
    age: typed(30),
    earnedElsewhere: typed({ taxYear: 2026, amount: 60000 }),
    monthlySpending: typed(4000),
  },
  jobs: [job],
};
/** Records before version 5 had one step in a match. */
const oneStep = (jobs: Job[]) =>
  jobs.map((j) => ({
    ...j,
    pay: j.pay.map((p) => {
      if (p.kind !== "employerSavings" || !p.match401k) return p;
      const { next: _, ...match401k } = p.match401k;
      return { ...p, match401k };
    }),
  }));
const saved = (version: unknown = VERSION, shape: object = record) =>
  JSON.stringify({ version, ...shape });

/** A stand-in for the browser's storage. `fail` makes every read and write throw. */
function browser(text?: string) {
  const data = new Map<string, string>(text === undefined ? [] : [[KEY, text]]);
  const fake = {
    fail: null as Error | null,
    failWrites: null as Error | null,
    text: () => data.get(KEY),
    write: (next: string) => data.set(KEY, next),
    open: () =>
      createPayStore({
        storage: () => {
          if (fake.fail) throw fake.fail;
          return {
            getItem: (key: string) => data.get(key) ?? null,
            setItem: (key: string, value: string) => {
              if (fake.failWrites) throw fake.failWrites;
              data.set(key, value);
            },
            removeItem: (key: string) => data.delete(key),
          } as unknown as Storage;
        },
      }),
  };
  return fake;
}

test("starts empty, and saves nothing until something is entered", () => {
  const b = browser();
  expect(b.open().get()).toEqual({ record: emptyRecord(), hasData: false, problem: null });
  expect(b.text()).toBeUndefined();
});

test("a reload brings back every detail and where it came from", () => {
  const b = browser();
  b.open().update(() => record);
  expect(b.open().get()).toEqual({ record, hasData: true, problem: null });
});

test("saves inputs and a version number, and nothing else", () => {
  const b = browser();
  b.open().update(() => record);
  expect(Object.keys(JSON.parse(b.text() ?? "")).sort()).toEqual(["jobs", "person", "version"]);
});

test("clearing removes it from the browser and the screen", () => {
  const b = browser(saved());
  const store = b.open();
  store.clear();
  expect(b.text()).toBeUndefined();
  expect(store.get()).toEqual({ record: emptyRecord(), hasData: false, problem: null });
});

const always = () => true;

test("undoing a clear puts back what was saved and what was on screen", () => {
  const b = browser(saved());
  const store = b.open();
  const before = store.get();
  store.clear(always);
  expect(b.text()).toBeUndefined();
  store.get().undo?.();
  expect(store.get()).toEqual(before);
  expect(b.text()).toBe(saved());
});

test("undoing a clear puts back data we couldn't read, and what was entered over it", () => {
  const b = browser("{");
  const store = b.open();
  store.update(() => record);
  store.clear(always);
  expect(b.text()).toBeUndefined();
  store.get().undo?.();
  expect(store.get()).toEqual({ record, hasData: true, problem: "damaged" });
  expect(b.text()).toBe("{");
});

test("a clear can't be undone unless that was asked for", () => {
  const store = browser(saved()).open();
  store.clear();
  expect(store.get().undo).toBeUndefined();
});

test("undo goes once there's something it shouldn't replace, here or in another tab", () => {
  const isYoung = (r: PayRecord) => (r.person.age?.value ?? 0) < 50;
  const turn = (age: number) => (r: PayRecord) => ({
    ...r,
    person: { ...r.person, age: typed(age) },
  });
  const b = browser(saved());
  const store = b.open();
  store.clear(isYoung);
  store.update(turn(31));
  const { undo } = store.get();
  expect(undo).toBeDefined();
  store.update(turn(60));
  expect(store.get().undo).toBeUndefined();
  undo?.();
  expect(store.get().record.person.age).toEqual(typed(60));

  store.clear(isYoung);
  const late = store.get().undo;
  b.open().update(turn(31));
  const since = b.text();
  late?.();
  expect(b.text()).toBe(since);
  expect(store.get().undo).toBeUndefined();
  expect(store.get().record.person.age).toEqual(typed(31));
});

test("undo replaces the little that was entered since, saved or not", () => {
  const b = browser(saved());
  const store = b.open();
  store.clear(always);
  store.update((r) => ({ ...r, person: { ...r.person, age: typed(31) } }));
  store.get().undo?.();
  expect(store.get()).toEqual({ record, hasData: true, problem: null });
  expect(b.text()).toBe(saved());

  // Nothing was saved before this clear, so nothing is after its undo.
  const other = browser();
  other.failWrites = new Error("Access denied");
  const unsaved = other.open();
  unsaved.update(() => record);
  unsaved.clear(always);
  other.failWrites = null;
  unsaved.update((r) => ({ ...r, person: { ...r.person, age: typed(31) } }));
  unsaved.get().undo?.();
  expect(unsaved.get().record).toEqual(record);
  expect(other.text()).toBeUndefined();
});

test.each([
  ["unavailable", new Error("Access denied")],
  ["full", new DOMException("Too big", "QuotaExceededError")],
])("undoing a clear shows everything again when saving it fails: %s", (problem, error) => {
  const b = browser(saved());
  const store = b.open();
  store.clear(always);
  b.failWrites = error;
  store.get().undo?.();
  expect(store.get()).toEqual({ record, hasData: true, problem });
});

test("never saves the sample as the person's own", () => {
  const b = browser(saved());
  const sample = { ...job, id: SAMPLE_JOB_ID };
  expect(() => b.open().update((r) => ({ ...r, jobs: [...r.jobs, sample] }))).toThrow(/sample/);
  expect(b.text()).toBe(saved());
});

test("refuses a change that wouldn't load again", () => {
  const b = browser(saved());
  const store = b.open();
  const broken = { ...record, jobs: [{ ...job, sharePrice: typed(Number.NaN) }] };
  expect(() => store.update(() => broken)).toThrow(/data model/);
  expect(store.get().record).toEqual(record);
  expect(b.text()).toBe(saved());
});

test.each([
  ["not JSON", "{"],
  ["not a record", "null"],
  ["no version", JSON.stringify(record)],
  ["a version that never existed", saved(0)],
  ["a missing part", saved(VERSION, { jobs: [] })],
  ["a wrong value", saved(VERSION, { ...record, jobs: [{ ...job, sharePrice: typed("50") }] })],
])("leaves damaged data alone until it's cleared: %s", (_, text) => {
  const b = browser(text);
  const store = b.open();
  expect(store.get()).toEqual({ record: emptyRecord(), hasData: true, problem: "damaged" });

  store.update(() => record);
  expect(store.get()).toEqual({ record, hasData: true, problem: "damaged" });
  expect(b.text()).toBe(text);

  store.clear();
  store.update(() => record);
  expect(b.open().get()).toEqual({ record, hasData: true, problem: null });
});

test("leaves data from a newer version alone", () => {
  const newer = JSON.stringify({ version: VERSION + 1, somethingNew: true });
  const b = browser(newer);
  const store = b.open();
  store.update(() => record);
  expect(store.get().problem).toBe("newer");
  expect(b.text()).toBe(newer);
});

test("still works when the browser doesn't allow storage", () => {
  const b = browser();
  b.fail = new Error("Access denied");
  const store = b.open();
  expect(store.get().problem).toBe("unavailable");
  store.update(() => record);
  expect(store.get()).toEqual({ record, hasData: true, problem: "unavailable" });

  b.fail = null;
  store.update((r) => ({ ...r }));
  expect(b.open().get()).toEqual({ record, hasData: true, problem: null });
});

test("doesn't claim data is cleared when the browser refused", () => {
  const b = browser(saved());
  const store = b.open();
  b.fail = new Error("Access denied");
  store.clear();
  expect(store.get()).toMatchObject({ hasData: true, problem: "unavailable" });
});

test("when space runs out, keeps the last save and the change on screen", () => {
  const b = browser(saved());
  const store = b.open();
  b.failWrites = new DOMException("Too big", "QuotaExceededError");
  store.update((r) => ({ ...r, jobs: [] }));
  expect(store.get()).toMatchObject({ record: { jobs: [] }, problem: "full" });
  expect(b.text()).toBe(saved());
});

test("two open tabs don't undo each other's changes", () => {
  const b = browser(saved());
  const [one, two] = [b.open(), b.open()];
  one.update((r) => ({ ...r, person: { ...r.person, age: typed(31) } }));
  two.update((r) => ({ ...r, person: { ...r.person, monthlySpending: typed(5000) } }));
  expect(b.open().get().record.person).toMatchObject({
    age: typed(31),
    monthlySpending: typed(5000),
  });
  one.clear();
  two.refresh();
  expect(two.get().hasData).toBe(false);
});

test("an older version upgrades step by step without losing anything", () => {
  // Pretend later versions: 2 renames a detail, and 3 adds one.
  type Later = PayRecord & { notes: string };
  const b = browser(saved(1, { ...record, extra: "kept" }));
  const open = () =>
    createPayStore({
      storage: () =>
        ({
          getItem: () => b.text() ?? null,
          setItem: (_: string, text: string) => b.write(text),
        }) as unknown as Storage,
      version: 3,
      upgrades: {
        1: ({ jobs, ...rest }) => ({ ...rest, work: jobs }),
        2: ({ work, ...rest }) => ({ ...rest, jobs: work, notes: "" }),
      },
      isValid: (x): x is Later => isPayRecord(x) && "notes" in x,
    });
  const upgraded = { ...record, extra: "kept", notes: "" };
  const store = open();
  expect(store.get()).toEqual({ record: upgraded, hasData: true, problem: null });
  // Loading alone leaves the older copy in place. The next change saves the new version.
  expect(JSON.parse(b.text() ?? "").version).toBe(1);
  store.update((r) => ({ ...r }));
  expect(JSON.parse(b.text() ?? "")).toEqual({ version: 3, ...upgraded });
  expect(open().get().record).toEqual(upgraded);
});

test("a complete version 4 record gains when stock arrives, with nothing said about it yet", () => {
  const jobs = record.jobs.map((j) => ({
    ...j,
    pay: j.pay.map((p) => {
      if (p.kind !== "stockGrant") return p;
      const { everyMonths: _, cliffMonths: __, ...older } = p;
      return older;
    }),
  }));
  const older = saved(4, { ...record, jobs, extra: "kept" });
  expect(older).not.toContain("everyMonths");
  const b = browser(older);
  expect(b.open().get()).toEqual({
    record: { ...record, extra: "kept" },
    hasData: true,
    problem: null,
  });
  expect(b.text()).toBe(older);
});

test("version 6 said only whether the first year waits, and its schedules stay as they were", () => {
  const grant = job.pay.find((p) => p.kind === "stockGrant");
  if (!grant) throw new Error("There's a grant");
  const { cliffMonths: _, ...older } = grant;
  const open = (firstYearWaits: unknown) =>
    browser(saved(6, { ...record, jobs: [{ ...job, pay: [{ ...older, firstYearWaits }] }] }))
      .open()
      .get();
  for (const [waits, cliffMonths] of [
    [typed(true), typed(12)],
    [typed(false), typed(0)],
    [null, null],
  ]) {
    const { record: now, problem } = open(waits);
    expect(problem).toBeNull();
    // Only the one detail changes, with none of the old one left.
    expect(now.jobs[0]?.pay).toEqual([{ ...older, cliffMonths }]);
  }
  for (const damaged of ["yes", typed("yes"), {}, undefined])
    expect(open(damaged).problem).toBe("damaged");
});

test("a complete version 7 record gains room for a home in another state and keeps everything else", () => {
  const places = job.places.map(({ home: _, ...place }) => place);
  const older = saved(7, { ...record, jobs: [{ ...job, places }], extra: "kept" });
  expect(older).not.toContain("home");
  const b = browser(older);
  expect(b.open().get()).toEqual({
    record: { ...record, extra: "kept" },
    hasData: true,
    problem: null,
  });
  // Opening it changes nothing that's saved.
  expect(b.text()).toBe(older);
});

test("a home in another state is saved with everything said about it, and a damaged one isn't guessed at", () => {
  const home = {
    state: typed("NJ"),
    taxRatePercent: typed(5),
    livesInNewYorkCity: null,
    worksAtHome: typed(true),
  };
  const open = (own: unknown) => {
    const places = job.places.map((place, i) => (i ? place : { ...place, home: own }));
    return browser(saved(VERSION, { ...record, jobs: [{ ...job, places }] }))
      .open()
      .get();
  };
  expect(open(home)).toMatchObject({ problem: null });
  expect(open(home).record.jobs[0]?.places[0]?.home).toEqual(home);
  for (const damaged of ["NJ", {}, { ...home, state: null }, { ...home, worksAtHome: "yes" }])
    expect(open(damaged).problem).toBe("damaged");
});

/** Records before version 3 didn't say what happens to stock plan shares. */
const beforeVersion3 = () => {
  const { whenPlanBuys: _, ...choices } = record.person.choices;
  return { ...record.person, choices };
};

test("a complete version 4 record gains room for a second step in the match and keeps everything else", () => {
  const { choices } = record.person;
  const person = { ...record.person, choices: { ...choices, percent401k: typed("max") } };
  const older = saved(4, { ...record, person, jobs: oneStep(record.jobs), extra: "kept" });
  expect(older).not.toContain("next");
  const b = browser(older);
  expect(b.open().get()).toEqual({
    record: { ...record, person, extra: "kept" },
    hasData: true,
    problem: null,
  });
  expect(b.text()).toBe(older);
});

test("a version 4 record without a match, or with a damaged one", () => {
  const withMatch = (match401k: unknown) =>
    saved(4, { ...record, jobs: [{ ...job, pay: [{ ...job.pay[4], match401k }] }] });
  expect(browser(withMatch(null)).open().get().problem).toBeNull();
  for (const match401k of ["50%", [], {}, { ratePercent: typed(50) }])
    expect(browser(withMatch(match401k)).open().get().problem).toBe("damaged");
});

test("a complete version 3 record keeps everything, and its savings can then be the most allowed", () => {
  const b = browser(saved(3, { ...record, jobs: oneStep(record.jobs), extra: "kept" }));
  const store = b.open();
  expect(store.get()).toEqual({
    record: { ...record, extra: "kept" },
    hasData: true,
    problem: null,
  });
  const most = typed("max" as const);
  store.update((r) => ({
    ...r,
    person: { ...r.person, choices: { ...r.person.choices, percent401k: most, hsaYearly: most } },
  }));
  expect(JSON.parse(b.text() ?? "").version).toBe(VERSION);
  expect(b.open().get().record.person.choices).toMatchObject({
    percent401k: most,
    hsaYearly: most,
  });
});

test("a complete version 2 record gains what happens to stock plan shares and keeps everything else", () => {
  const jobs = oneStep(record.jobs);
  const older = saved(2, { ...record, person: beforeVersion3(), jobs, extra: "kept" });
  expect(older).not.toContain("whenPlanBuys");
  const b = browser(older);
  const store = b.open();
  // They were always counted as sold, so nothing on screen changes.
  expect(store.get()).toEqual({
    record: { ...record, extra: "kept" },
    hasData: true,
    problem: null,
  });
  expect(store.get().record.person.choices.whenPlanBuys).toEqual(assumed("sellAll"));
  expect(b.text()).toBe(older);
});

test("a damaged version 2 record is left alone", () => {
  for (const person of [null, "someone", [], { ...record.person, choices: null }]) {
    const older = saved(2, { ...record, person });
    const b = browser(older);
    expect(b.open().get().problem).toBe("damaged");
    expect(b.text()).toBe(older);
  }
});

test("a complete version 1 record gains the New York City question and keeps everything else", () => {
  // Version 1 is the same record without the answer in each place.
  const jobs = oneStep(record.jobs).map((j) => ({
    ...j,
    places: j.places.map(({ livesInNewYorkCity: _, ...place }) => place),
  }));
  const older = saved(1, { ...record, person: beforeVersion3(), jobs, extra: "kept" });
  expect(older).not.toContain("NewYork");
  const b = browser(older);
  const store = b.open();
  expect(store.get()).toEqual({
    record: { ...record, extra: "kept" },
    hasData: true,
    problem: null,
  });
  expect(b.text()).toBe(older);
  store.update((r) => ({ ...r }));
  expect(JSON.parse(b.text() ?? "")).toEqual({ version: VERSION, ...record, extra: "kept" });
});

test("a damaged version 1 record is left alone", () => {
  for (const jobs of [null, [null], [{ ...job, places: "CA" }]]) {
    const older = saved(1, { ...record, jobs });
    const b = browser(older);
    expect(b.open().get().problem).toBe("damaged");
    expect(b.text()).toBe(older);
  }
});

test("an upgrade that fails leaves the older data alone", () => {
  const b = browser(saved(1));
  const store = createPayStore({
    storage: () => ({ getItem: () => b.text() ?? null }) as unknown as Storage,
    version: 2,
    upgrades: {},
  });
  expect(store.get().problem).toBe("damaged");
  expect(b.text()).toBe(saved(1));
});

test("every older version has an upgrade", () => {
  expect(Object.keys(UPGRADES).map(Number)).toEqual(
    Array.from({ length: VERSION - 1 }, (_, i) => i + 1),
  );
});
