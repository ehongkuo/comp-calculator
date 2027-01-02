import assert from "node:assert/strict";
import test from "node:test";
import { select } from "./pr-screenshots.mjs";

test("lookup gets both pairing states and the full search flow", () => {
  assert.deepEqual(select(["tests/browser/device-lookup.spec.ts", "src/styles/lookup.css"]),
    ["1-paired", "2-matches", "3-filled", "0-unpaired"]);
});

test("mixed changes prioritize breadth and keep the gallery small", () => {
  assert.deepEqual(select(["src/lookup/device.ts", "src/flow/MonthColumns.tsx", "src/reading/read.ts"]),
    ["1-paired", "reading-2-offer", "months", "home-4-full-job"]);
});

test("skip nonvisual changes and provide a fallback for new screens", () => {
  assert.deepEqual(select(["README.md", "src/lookup/README.md", "src/flow/months.test.ts"]), []);
  assert.deepEqual(select(["src/NewScreen.tsx"]), ["home-1-arriving", "home-4-full-job"]);
});
