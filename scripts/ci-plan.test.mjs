import assert from "node:assert/strict";
import test from "node:test";
import { counts, measure } from "./ci-timings.mjs";
import { plan } from "./ci-plan.mjs";

test("only root agent instructions take the short path", () => {
  for (const files of [["CLAUDE.md"], ["AGENTS.md"], ["AGENTS.md", "CLAUDE.md"]]) {
    assert.deepEqual(plan(files), { instructions: true, pictures: false });
  }
  for (const files of [[], ["docs/CLAUDE.md"], ["new-file"], [".github/workflows/checks.yml"], ["AGENTS.md", "package.json"]]) {
    assert.equal(plan(files).instructions, false);
  }
});

test("mixed UI changes run all checks and select pictures", () => {
  assert.deepEqual(plan(["src/homepage/Home.tsx", "CLAUDE.md"]), { instructions: false, pictures: true });
});

test("parallel jobs overlap in elapsed time but each uses runner time", () => {
  const job = (name, start, end) => ({
    name, conclusion: "success", started_at: new Date(start * 1000).toISOString(),
    completed_at: new Date(end * 1000).toISOString(),
  });
  const skipped = { name: "Unit tests", conclusion: "skipped" };
  const gate = job("App checks", 20, 21);
  const shards = [1, 2, 3, 4].map(i => job(`Browser ${i}/4`, 0, 20));
  const full = [job("Unit tests", 0, 10), gate, ...shards];
  assert.deepEqual(measure(full), { instructions: false, shards, elapsed: 21, runner: 91 });
  assert.throws(() => measure(full.slice(0, -1)));
  assert.deepEqual(measure([skipped, gate]), { instructions: true, shards: [], elapsed: 1, runner: 1 });
});

test("an unavailable browser report never counts as zero skips", () => {
  const line = "Browser counts: 10 expected, 2 skipped, 1 retries";
  assert.equal(counts([line, line]), "20 / 4 / 2");
  assert.equal(counts([line, ""]), "unavailable");
});
