import assert from "node:assert/strict";
import test from "node:test";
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
