// Sets up visits and blind judging, and adds up the scores. SKILL.md says how to use it.
//   node runs.mjs new FOLDER NAME URL      five visits to one version
//   node runs.mjs judge FOLDER NAME NAME   a blind comparison of two sets of visits
//   node runs.mjs result FOLDER            scores by version, once judged
import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const PEOPLE = JSON.parse(readFileSync(join(here, "personas.json"), "utf8"));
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
const total = (visits) =>
  (100 * PEOPLE.flatMap((p) => ASPECTS.map((a) => visits[p.id][a])).reduce((n, s) => n + s, 0)) /
  (4 * ASPECTS.length * PEOPLE.length);
const aspect = (visits, a) => PEOPLE.reduce((n, p) => n + visits[p.id][a], 0);

if (action === "new") {
  const [name, url] = rest;
  if (!url) stop("Use: new FOLDER NAME URL");
  const set = join(keys, `set-${name}.json`);
  if (existsSync(set)) stop(`${name} already has visits here. Pick another name.`);
  mkdirSync(keys, { recursive: true });
  const visits = {};
  for (const person of PEOPLE) {
    const id = newFolder();
    const key = join(keys, `${id}.json`);
    write(key, { url, screen: person.screen });
    const go = join(root, id, "go");
    writeGo(go, `VISIT_KEY='${key}' exec node '${join(here, "visit.mjs")}' '${join(root, id)}'`);
    write(join(root, id, "brief.md"), fill("visitor.md", { ...person, go }));
    visits[person.id] = id;
    console.log(`${person.id}: ${join(root, id, "brief.md")}`);
  }
  write(set, visits);
} else if (action === "judge") {
  const sets = rest.map((name) => [name, readJson(keys, `set-${name}.json`)]);
  if (sets.length !== 2) stop("Use: judge FOLDER NAME NAME");
  if (randomBytes(1)[0] % 2) sets.reverse();
  for (const [name, visits] of sets)
    for (const [who, id] of Object.entries(visits))
      if (!existsSync(join(root, id, "leaving.md"))) stop(`${name}: ${who} hasn't finished.`);
  const id = newFolder();
  sets.forEach(([, visits], i) => {
    for (const person of PEOPLE) {
      const from = join(root, visits[person.id]);
      const to = join(root, id, "XY"[i], person.id);
      mkdirSync(to, { recursive: true });
      for (const file of readdirSync(from)) if (file.endsWith(".png")) cpSync(join(from, file), join(to, file));
      const steps = read(from, "log.jsonl").trim().split("\n").map((line) => JSON.parse(line));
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
  for (const file of readdirSync(keys).filter((f) => f.startsWith("scores-"))) {
    const id = file.slice("scores-".length, -".json".length);
    const names = readJson(keys, `judge-${id}.json`);
    const given = readJson(keys, file);
    const called = (side) => names[side] ?? "same";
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
    const mean = (of) => (all.reduce((n, v) => n + of(v), 0) / all.length).toFixed(1);
    const by = ASPECTS.map((a) => `${a} ${mean((v) => aspect(v, a))}`).join(", ");
    console.log(`  ${name}: ${mean(total)} (${by}) from ${all.map((v) => total(v).toFixed(0)).join(", ")}`);
  }
} else stop("Use: new, judge or result. See the top of this file.");
