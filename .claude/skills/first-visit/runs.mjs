// Sets up visits and blind judging, and adds up the scores. SKILL.md says how to use it.
//   node runs.mjs also FOLDER FILE         one more visitor for this run, from a file like personas.json's entries
//   node runs.mjs new FOLDER NAME URL      a visit per person. For "main", reuses saved ones that still look the same
//                                          (add --fresh for all new visits)
//   node runs.mjs reach FOLDER URL         who would see any difference between main and the change at URL
//   node runs.mjs judge FOLDER NAME NAME   a blind comparison of two sets of visits
//   node runs.mjs result FOLDER            scores by version, and whether it can merge
import { randomBytes } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { firstDifference, readLog } from "./steps.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const ASPECTS = ["understands", "value", "answered", "explores"];
const [action, folder = "", ...rest] = process.argv.slice(2);
const root = resolve(folder);
const read = (...path) => readFileSync(join(...path), "utf8");
const readJson = (...path) => JSON.parse(read(...path));
const write = (path, value) =>
  writeFileSync(path, typeof value === "string" ? value : `${JSON.stringify(value, null, 2)}\n`);
const stop = (message) => {
  console.error(message);
  process.exit(1);
};
const fill = (file, words) =>
  read(here, file).replace(/\{(\w+)\}/g, (all, word) => words[word] ?? all);
/** Folder names say nothing about the version, since visitors and judges see them. */
const newFolder = () => {
  const id = randomBytes(3).toString("hex");
  mkdirSync(join(root, id), { recursive: true });
  return id;
};
/** The command they run. It hides where the page is and where these files are. */
const writeGo = (path, line) => writeFileSync(path, `#!/bin/sh\n${line} "$@"\n`, { mode: 0o755 });
/** Beside the visits, not among them. It says which version is which, so no brief points to it. */
const keys = `${root}-keys`;
const alsoFile = join(keys, "also.json");
const PEOPLE = [
  ...readJson(here, "personas.json"),
  ...(existsSync(alsoFile) ? [readJson(alsoFile)] : []),
];
const setFile = (name) => join(keys, `set-${name}.json`);
const isDone = (visit) => existsSync(join(visit, "leaving.md"));

/** The last visits to each version, kept on this computer. All of their pay is made up. */
const saved = process.env.FIRST_VISIT_SAVED ?? join(homedir(), ".cache/comp-calculator/first-visit");
/** A saved visit only counts for the same person, told the same things. */
const toldAs = (person) => fill("visitor.md", person);
function save(name) {
  const visits = readJson(setFile(name));
  if (!Object.values(visits).every((id) => isDone(join(root, id)))) return;
  const next = join(saved, `${name}-${randomBytes(3).toString("hex")}`);
  for (const person of PEOPLE) {
    const to = join(next, person.id);
    cpSync(join(root, visits[person.id]), to, {
      recursive: true,
      filter: (from) => !/\/(go|brief\.md)$/.test(from),
    });
    write(join(to, "told.txt"), `${toldAs(person)}\n${JSON.stringify(person.screen)}`);
  }
  rmSync(join(saved, name), { recursive: true, force: true });
  renameSync(next, join(saved, name));
}
/** A saved visit to either version whose every screen is still exactly the same at this address. */
async function findSaved(browser, person, url) {
  for (const name of ["change", "main"]) {
    const visit = join(saved, name, person.id);
    if (!existsSync(join(visit, "told.txt"))) continue;
    if (read(visit, "told.txt") !== `${toldAs(person)}\n${JSON.stringify(person.screen)}`) continue;
    if ((await firstDifference(browser, visit, { url, screen: person.screen })) === null) return visit;
  }
  return null;
}
const withBrowser = async (work) => {
  const browser = await chromium.launch();
  try {
    return await work(browser);
  } finally {
    await browser.close();
  }
};

const total = (visits) =>
  (100 * PEOPLE.flatMap((p) => ASPECTS.map((a) => visits[p.id][a])).reduce((n, s) => n + s, 0)) /
  (4 * ASPECTS.length * PEOPLE.length);
/** Out of 20, however many people there are. */
const aspect = (visits, a) =>
  (5 * PEOPLE.reduce((n, p) => n + visits[p.id][a], 0)) / PEOPLE.length;

const mean = (all, of) => all.reduce((n, v) => n + of(v), 0) / all.length;
/** SKILL.md, "What counts as a drop". */
function verdict({ main, change }, judges, seen) {
  if (judges.length < 2) return "RESULT: none yet. It takes two judges.";
  const by = mean(change, total) - mean(main, total);
  const worst = Math.min(...ASPECTS.map((a) => mean(change, (v) => aspect(v, a)) - mean(main, (v) => aspect(v, a))));
  const forMain = judges.filter((j) => j.overall === "main").length;
  const gap = `${by.toFixed(1)} overall, ${worst.toFixed(1)} on its worst score, ${forMain} of ${judges.length} judges prefer main`;
  const isDrop = forMain === judges.length || by < -4 || worst < -2;
  const isUnclear = forMain > 0 || by <= -2;
  const lines = [
    `RESULT: ${isDrop ? "A DROP. Don't merge" : isUnclear ? "UNCLEAR. Repeat once with new visitors" : "NO DROP"} (${gap}).`,
  ];
  for (const { id } of PEOPLE.filter((p) => judges.every((j) => j.better[p.id] === "main")))
    lines.push(
      seen[id] === null
        ? `Every judge says ${id} did worse, but the change looks the same along their visit to main, so that's chance.`
        : `WORSE FOR ${id}, say all the judges. Fix it or ask the owner before merging, whatever the average says.`,
    );
  return lines.join("\n");
}

if (action === "also") {
  const [file] = rest;
  const person = file ? readJson(file) : {};
  const { id, who, question, screen } = person;
  if (!id || !who || !question || !screen?.width || !screen?.height)
    stop("Use: also FOLDER FILE, holding one person with id, screen, who and question");
  if (PEOPLE.some((p) => p.id === id)) stop(`There's already someone called ${id}.`);
  if (existsSync(keys) && readdirSync(keys).some((f) => f.startsWith("set-")))
    stop("Add them before setting up any visits.");
  mkdirSync(keys, { recursive: true });
  write(alsoFile, person);
  console.log(`${id} joins this run.`);
} else if (action === "new") {
  const [name, url, fresh] = rest;
  if (!url || (fresh && fresh !== "--fresh")) stop("Use: new FOLDER NAME URL [--fresh]");
  if (existsSync(setFile(name))) stop(`${name} already has visits here. Pick another name.`);
  mkdirSync(keys, { recursive: true });
  // Only main reuses visits. A change always gets new people.
  const reused =
    name === "main" && !fresh
      ? await withBrowser((b) => Promise.all(PEOPLE.map((p) => findSaved(b, p, url))))
      : [];
  const visits = {};
  for (const [i, person] of PEOPLE.entries()) {
    const id = newFolder();
    visits[person.id] = id;
    if (reused[i]) {
      cpSync(reused[i], join(root, id), { recursive: true });
      console.log(`${person.id}: reused, so start no agent`);
      continue;
    }
    const key = join(keys, `${id}.json`);
    write(key, { url, screen: person.screen });
    const go = join(root, id, "go");
    writeGo(go, `VISIT_KEY='${key}' exec node '${join(here, "visit.mjs")}' '${join(root, id)}'`);
    write(join(root, id, "brief.md"), fill("visitor.md", { ...person, go }));
    console.log(`${person.id}: ${join(root, id, "brief.md")}`);
  }
  write(setFile(name), visits);
} else if (action === "reach") {
  const [url] = rest;
  if (!url || !existsSync(setFile("main"))) stop("Use: reach FOLDER URL, after main's visits");
  const visits = readJson(setFile("main"));
  for (const [who, id] of Object.entries(visits))
    if (!isDone(join(root, id))) stop(`main: ${who} hasn't finished.`);
  save("main");
  const steps = await withBrowser((browser) =>
    Promise.all(
      PEOPLE.map((p) => firstDifference(browser, join(root, visits[p.id]), { url, screen: p.screen })),
    ),
  );
  write(join(keys, "reach.json"), Object.fromEntries(PEOPLE.map((p, i) => [p.id, steps[i]])));
  for (const [i, p] of PEOPLE.entries())
    console.log(`${p.id}: ${steps[i] === null ? "sees no difference" : `sees one at step ${steps[i]}`}`);
  console.log(
    steps.every((s) => s === null)
      ? "\nNobody reaches this change, so a run can't judge it. Skip it, or add someone who would."
      : "\nSomeone reaches this change. Go on with the run.",
  );
} else if (action === "judge") {
  const sets = rest.map((name) => [name, readJson(setFile(name))]);
  if (sets.length !== 2) stop("Use: judge FOLDER NAME NAME");
  if (randomBytes(1)[0] % 2) sets.reverse();
  for (const [name, visits] of sets)
    for (const [who, id] of Object.entries(visits))
      if (!isDone(join(root, id))) stop(`${name}: ${who} hasn't finished.`);
  const id = newFolder();
  sets.forEach(([, visits], i) => {
    for (const person of PEOPLE) {
      const from = join(root, visits[person.id]);
      const to = join(root, id, "XY"[i], person.id);
      mkdirSync(to, { recursive: true });
      for (const file of readdirSync(from)) if (file.endsWith(".png")) cpSync(join(from, file), join(to, file));
      const steps = readLog(from);
      const lines = steps.map((s, n) => {
        const did = [s.action, s.words && `"${s.words}"`, s.action === "scroll" ? s.target : s.text];
        const thought = s.think ? `Thinking: ${s.think}\n\n` : "";
        return `## Step ${n}\n\n${thought}Did: ${did.filter(Boolean).join(" ")}\n\nThen saw: ${s.shot}\n`;
      });
      const { width } = person.screen;
      write(
        join(to, "visit.md"),
        `# ${person.id}, ${width}px wide screen\n\n${person.who}\n\nOn their mind: ${person.question}\n\n${lines.join("\n")}\n## Leaving\n\n${read(from, "leaving.md")}`,
      );
    }
  });
  write(join(keys, `judge-${id}.json`), { X: sets[0][0], Y: sets[1][0] });
  const go = join(root, id, "go");
  writeGo(go, `exec node '${join(here, "runs.mjs")}' score '${root}' ${id}`);
  write(join(root, id, "brief.md"), fill("judge.md", { folder: join(root, id), go }));
  console.log(join(root, id, "brief.md"));
} else if (action === "score") {
  const [id] = rest;
  const given = JSON.parse(readFileSync(0, "utf8"));
  const wrong = [];
  for (const side of ["X", "Y"]) {
    if (given.problems?.[side]?.length !== 3) wrong.push(`three problems for ${side}`);
    for (const { id: who } of PEOPLE) {
      const s = given[side]?.[who];
      for (const a of ASPECTS)
        if (!Number.isInteger(s?.[a]) || s[a] < 0 || s[a] > 4) wrong.push(`${side} ${who} ${a}, 0 to 4`);
      if (!s?.evidence) wrong.push(`${side} ${who} evidence`);
    }
  }
  const answers = [...PEOPLE.map((p) => given.better?.[p.id]), given.overall];
  if (answers.some((a) => !["X", "Y", "same"].includes(a))) wrong.push("better for each person, and overall");
  if (!given.why) wrong.push("why");
  if (wrong.length) stop(`Missing or wrong: ${wrong.join("; ")}`);
  write(join(keys, `scores-${id}.json`), given);
  console.log("Handed in.");
} else if (action === "result") {
  const scores = {};
  const judges = [];
  for (const file of readdirSync(keys).filter((f) => f.startsWith("scores-"))) {
    const id = file.slice("scores-".length, -".json".length);
    const names = readJson(keys, `judge-${id}.json`);
    const given = readJson(keys, file);
    const called = (side) => names[side] ?? "same";
    judges.push({
      overall: called(given.overall),
      better: Object.fromEntries(PEOPLE.map((p) => [p.id, called(given.better[p.id])])),
    });
    console.log(`\n${names.X} (X) against ${names.Y} (Y), judge ${id}: better overall is ${called(given.overall)}`);
    console.log(`  By person: ${PEOPLE.map((p) => `${p.id} ${called(given.better[p.id])}`).join(", ")}`);
    console.log(`  ${given.why}`);
    for (const side of ["X", "Y"]) {
      const by = ASPECTS.map((a) => `${a} ${aspect(given[side], a)}`).join(", ");
      console.log(`  ${names[side]}: ${total(given[side]).toFixed(0)} of 100 (${by}, each of 20)`);
      for (const p of given.problems[side]) console.log(`    - ${p}`);
      (scores[names[side]] ??= []).push(given[side]);
    }
  }
  console.log("\nEach set of visits, averaged over its judges:");
  for (const [name, all] of Object.entries(scores)) {
    const by = ASPECTS.map((a) => `${a} ${mean(all, (v) => aspect(v, a)).toFixed(1)}`).join(", ");
    console.log(`  ${name}: ${mean(all, total).toFixed(1)} (${by}) from ${all.map((v) => total(v).toFixed(0)).join(", ")}`);
  }
  for (const name of Object.keys(scores)) if (["main", "change"].includes(name)) save(name);
  if (scores.main && scores.change && Object.keys(scores).length === 2) {
    const reachFile = join(keys, "reach.json");
    const seen = existsSync(reachFile) ? readJson(reachFile) : {};
    console.log(`\n${verdict(scores, judges, seen)}`);
  }
} else stop("Use: also, new, reach, judge or result. See the top of this file.");
