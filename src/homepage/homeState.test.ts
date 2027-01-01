import { expect, test } from "vitest";
import { flowYears } from "../flow/flow";
import { movesIn } from "../flow/moves";
import { notes } from "../flow/notes";
import { guesses } from "../flow/words";
import type { PayRecord } from "../model/pay";
import { emptyRecord } from "../model/start";
import { isPayRecord } from "../storage/check";
import { type Answers, chooseHome, chooseState, type Form, read, restore, write } from "./answers";
import { basicsIn } from "./basics";
import { errorsIn } from "./dates";
import { questionsIn } from "./questions";
import { answerText } from "./words";

// Living in one state and working in another: what's asked, saved and said. Every number here is made up.

type Owner = Parameters<typeof write>[1];
const change = (record: PayRecord, form: Owner, changes: Partial<Answers>) =>
  write(record, form, { ...read(record), ...changes });
const build = (...steps: [Owner, Partial<Answers>][]) =>
  steps.reduce((record, [form, changes]) => change(record, form, changes), emptyRecord());
const working = (state: string, ...steps: [Owner, Partial<Answers>][]) =>
  build(["salary", { salary: 180000 }], ["state", { state }], ...steps);
const asked = (form: Form, record: PayRecord, changes: Partial<Answers> = {}) => {
  const a = { ...read(record), ...changes };
  return questionsIn(form, a, read(record)).map((q) => q.id);
};
const see = (record: PayRecord) => {
  const [job] = record.jobs;
  const result = job && flowYears(record.person, job);
  const year = result?.ok && result.years[0];
  if (!job || !year) throw new Error("Needs an answer");
  return {
    year,
    guesses: guesses(record.person, job, year),
    texts: guesses(record.person, job, year).map((g) => g.text),
    notes: notes(job, year).join(" "),
  };
};

test("the first questions don't mention it, whatever the state", () => {
  for (const state of ["CA", "NY", "NJ", "TX", "DC"]) {
    const ids = basicsIn(read(working(state))).map((q) => q.id);
    for (const id of ["home", "homeRate", "homeCity", "worksAtHome"]) expect(ids).not.toContain(id);
  }
});

test("that they live where they work is a guess they can change, until they say", () => {
  const unsaid = see(working("CA")).guesses.find((g) => g.asks?.topic === "home");
  expect(unsaid).toEqual({
    text: "you live in the state you work in",
    marks: ["state", "taxes"],
    asks: { topic: "home", name: "Home state", value: "California" },
  });
  for (const home of ["CA", "NY"])
    expect(see(working("CA", ["home", { home }])).texts).not.toContain(unsaid?.text);
});

test("asks only what the two states need", () => {
  const record = working("NY");
  expect(asked("home", record)).toEqual(["home"]);
  expect(asked("home", record, { home: "NY" })).toEqual(["home"]);
  expect(asked("home", record, { home: "CA" })).toEqual(["home", "worksAtHome"]);
  expect(asked("home", record, { home: "NJ" })).toEqual(["home", "homeRate", "worksAtHome"]);
  expect(asked("home", working("CA"), { home: "NY" })).toEqual(["home", "homeCity"]);
  // Living outside New York answers whether it's in the city.
  expect(asked("state", record)).toContain("city");
  expect(asked("state", change(record, "home", { home: "CA" }))).toEqual(["state"]);
  // Only Pennsylvania taxes them, so New Jersey's rate doesn't matter.
  const agreed = { home: "PA", homeRate: 3 };
  const near = working("NJ", ["state", { state: "NJ", rate: 5 }], ["home", agreed]);
  expect(asked("state", near)).toEqual(["state"]);
  expect(asked("state", working("NJ"))).toEqual(["state", "rate"]);
});

test("every answer about it reads back, and a rate is needed first", () => {
  const given = { home: "NJ", homeRate: 5, homeCity: null, worksAtHome: "yes" } as const;
  const record = working("NY", ["home", given]);
  expect(isPayRecord(record)).toBe(true);
  expect(read(record)).toMatchObject(given);
  expect(answerText("home", read(record))).toBe("New Jersey, 5%");
  // Without one, what was there before stays.
  expect(read(working("NY", ["home", { home: "NJ" }])).home).toBeNull();
  const city = working("CA", ["home", { home: "NY", homeCity: "yes" }]);
  expect(read(city).homeCity).toBe("yes");
  expect(answerText("home", read(city))).toBe("New York City");
});

test("their home stays when the state they work in changes, with what they said about it", () => {
  const rated = build(
    ["salary", { salary: 180000 }],
    ["state", { state: "NJ", rate: 5 }],
    ["home", { home: "NJ" }],
    ["state", { state: "NY", rate: null }],
  );
  expect(read(rated)).toMatchObject({ state: "NY", rate: null, home: "NJ", homeRate: 5 });
  const city = working(
    "NY",
    ["state", { city: "yes" }],
    ["home", { home: "NY" }],
    ["state", { state: "CA", city: null }],
  );
  expect(read(city)).toMatchObject({ state: "CA", home: "NY", homeCity: "yes" });
});

test("a rate belongs to its state, and comes back with it", () => {
  const first = { ...read(working("NY")), home: "NJ", homeRate: 5 };
  const [other, known] = chooseHome(first, "CT", {});
  expect(other).toEqual({ home: "CT", homeRate: null, homeCity: null });
  const [back] = chooseHome({ ...first, ...other }, "NJ", known);
  expect(back).toEqual({ home: "NJ", homeRate: 5, homeCity: null });
});

test("says how the two states share the tax", () => {
  const office = see(working("NY", ["home", { home: "CA" }]));
  expect(office.texts).toContain("the work is done at the New York office");
  expect(office.notes).toContain(
    "New York taxes pay for a New York office, even on days worked at home. California taxes everything its residents earn, wherever they work.",
  );
  expect(office.notes).toContain("California takes New York’s tax off its own");
  const remote = see(working("NY", ["home", { home: "CA", worksAtHome: "yes" }]));
  expect(remote.notes).toContain(
    "California gives no credit for New York’s tax on work done at home",
  );
  expect(remote.texts).not.toContain("the work is done at the New York office");

  const west = see(working("CA", ["home", { home: "AZ", homeRate: 2.5 }]));
  expect(west.texts).toContain("all the work is done in California");
  expect(west.notes).toContain("California takes Arizona’s tax off its own");

  const agreed = see(working("NJ", ["home", { home: "PA", homeRate: 3 }]));
  expect(agreed.notes).toContain(
    "Only Pennsylvania taxes this pay, by an agreement with New Jersey.",
  );
  expect(see(working("DC", ["home", { home: "CA" }])).notes).toContain(
    "DC can’t tax people who live somewhere else.",
  );
  const none = see(working("TX", ["home", { home: "CA" }]));
  expect(none.notes).toContain("Texas doesn’t tax pay, so it adds nothing. California taxes");
});

test("a home in another state isn't called a move", () => {
  const { notes: said, texts } = see(working("NY", ["home", { home: "MA" }]));
  expect(`${said} ${texts.join()}`).not.toMatch(/\bmove|moving|someone lives there/);
});

test("working where they live for a while loses nothing they said about it", () => {
  const rated = working("NY", ["home", { home: "NJ", homeRate: 5 }]);
  const there = change(rated, "state", { state: "NJ", rate: null });
  expect(read(there)).toMatchObject({ state: "NJ", rate: 5, home: "NJ" });
  expect(read(change(there, "state", { state: "NY", rate: null }))).toMatchObject({ homeRate: 5 });
  // The page shows the same as what's saved.
  expect(chooseState(read(rated), "NJ", {})[0]).toEqual({ state: "NJ", rate: 5, city: null });

  const outside = working("CA", ["home", { home: "NY", homeCity: "no" }]);
  const inside = change(outside, "state", { state: "NY", city: null });
  expect(read(inside)).toMatchObject({ state: "NY", city: "no" });
  expect(read(change(inside, "state", { state: "CA", city: null })).homeCity).toBe("no");
});

test("erasing the rate of a first home leaves it unsaid again", () => {
  const record = working("NY", ["home", { home: "NJ", homeRate: 5 }]);
  expect(restore(record, "home", { home: null, homeRate: null })).toEqual(working("NY"));
});

test("an earlier job keeps no home that can't be seen or changed", () => {
  const start = { value: "2027-07-01", source: "typed" } as const;
  const record = working("NY", ["home", { home: "NJ", homeRate: 5 }]);
  const earlier: PayRecord = {
    person: {
      ...record.person,
      earnedElsewhere: { value: { taxYear: 2027, amount: 60000 }, source: "typed" },
    },
    jobs: record.jobs.map((j) => ({ ...j, start })),
  };
  const moved = change(change(earlier, "state", { state: "CA" }), "home", { home: "CA" });
  expect(moved.jobs[0]?.places.map((p) => [p.state.value, p.home?.state.value])).toEqual([
    ["CA", "CA"],
    ["NY", undefined],
  ]);
  // They said they live in New Jersey, so the city's tax doesn't come with it.
  expect(moved.jobs[0]?.places[1]?.livesInNewYorkCity?.value).toBe(false);
  expect(see(moved).year.flow.parts.city).toBe(0);
  const { texts } = see(moved);
  expect(texts).toContain("you lived in the state of your earlier job");
  expect(texts.join()).not.toMatch(/New York office|state you move to/);
});

test("moving into the state they work in is a move", () => {
  const record = working("CA", ["home", { home: "AZ", homeRate: 2.5 }]);
  const draft = { start: "2027-01-01", date: "2027-07-01", state: "CA", rate: "", city: null };
  const form = { kind: "move", move: null } as const;
  expect(errorsIn(record, form, { ...draft, amount: "" }, null).state).toBeUndefined();
  const [job] = record.jobs;
  const [place] = job?.places ?? [];
  if (!job || !place) throw new Error("There's a job");
  const into = { ...place, home: null, start: { value: "2027-07-01", source: "typed" } as const };
  const moving = { ...job, start: { value: "2027-01-01", source: "typed" } as const };
  expect(movesIn({ ...moving, places: [place, into] })).toHaveLength(1);
  // Without a home somewhere else, it isn't.
  expect(movesIn({ ...moving, places: [{ ...place, home: null }, into] })).toHaveLength(0);
});

test("says what's due when neither state gives a credit, and what decides if New York taxes work at home", () => {
  const remote = (home: string) => see(working("NY", ["home", { home, worksAtHome: "yes" }])).notes;
  expect(remote("CA")).toContain("whichever takes more. The rest is due at tax time.");
  expect(remote("TX")).toContain("if the home counts as the employer’s own office");
  const capital = see(working("DC", ["home", { home: "TX" }])).notes;
  expect(capital).toContain("Texas doesn’t tax pay.");
  expect(capital).not.toContain("Only Texas");
});

test("an earlier job and a later move each have their own guess, and a state's rate is explained once", () => {
  const on = (value: string) => ({ value, source: "typed" }) as const;
  const at = (state: string, start: string | null) => ({
    state: on(state),
    taxRatePercent: state === "GA" ? ({ value: 5, source: "typed" } as const) : null,
    livesInNewYorkCity: null,
    home: null,
    start: start ? on(start) : null,
  });
  const record = working("MA", ["home", { home: "GA", homeRate: 5 }]);
  const both = see({
    person: {
      ...record.person,
      earnedElsewhere: { value: { taxYear: 2027, amount: 60000 }, source: "typed" },
    },
    jobs: record.jobs.map((j) => ({
      ...j,
      start: on("2027-07-01"),
      places: [...j.places, at("CA", "2026-07-01"), at("GA", "2027-10-01")],
    })),
  });
  expect(both.texts).toEqual(
    expect.arrayContaining([
      "you lived in the state of your earlier job",
      "you live in the state you move to",
    ]),
  );
  expect(both.notes.match(/Georgia’s tax is one flat rate/g)).toHaveLength(1);
});

test("New York lists both guesses, since either can be wrong", () => {
  expect(see(working("NY")).texts).toEqual(
    expect.arrayContaining(["you live in New York City", "you live in the state you work in"]),
  );
});
