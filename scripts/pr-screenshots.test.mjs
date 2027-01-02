import assert from "node:assert/strict";
import test from "node:test";
import { scenarios } from "./before-screenshots.mjs";
import { compare, select } from "./pr-screenshots.mjs";

test("lookup shows the public search flow", () => {
  assert.deepEqual(select(["tests/browser/device-lookup.spec.ts", "src/styles/lookup.css"]),
    ["1-picker", "2-matches", "3-filled"]);
});

test("mixed changes prioritize breadth and keep the gallery small", () => {
  assert.deepEqual(select(["src/lookup/device.ts", "src/flow/MonthColumns.tsx", "src/reading/read.ts"]),
    ["1-picker", "reading-2-offer", "months", "home-4-full-job"]);
});

test("skip nonvisual changes and provide a fallback for new screens", () => {
  assert.deepEqual(select(["README.md", "src/lookup/README.md", "src/flow/months.test.ts"]), []);
  assert.deepEqual(select(["src/NewScreen.tsx"]), ["home-1-arriving", "home-4-full-job"]);
});

test("only request the relevant base scenarios once", () => {
  assert.deepEqual(scenarios(select(["src/lookup/device.ts"])), ["public stock lookup"]);
  assert.deepEqual(scenarios(select(["README.md"])), []);
  assert.equal(scenarios(select(["src/NewScreen.tsx"])).length, 1);
});

test("missing base images are distinct from identical and changed screenshots", () => {
  const after = Buffer.from([1, 2]);
  assert.equal(compare(null, after), "missing");
  assert.equal(compare(Buffer.from(after), after), "same");
  assert.equal(compare(Buffer.from([1, 3]), after), "changed");
});
