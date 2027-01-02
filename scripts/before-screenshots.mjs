import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { selectedScenes } from "./pr-screenshots.mjs";

// Restrict the base run to the tests that take the selected pictures, using the
// same PR scenarios even when the base has no screenshot instructions yet.
const cases = [
  [/^\d-/, "device build with pairing"],
  [/^home-[1234]-/, "from arriving to a full job"],
  [/^home-5-/, "tapping a part opens its questions"],
  [/^reading-2-/, "reads an offer letter"],
  [/^reading-review$/, "lets people select or leave out"],
  [/^months$/, "says what a normal month brings"],
  [/^cliff-shares$/, "with shares, how often"],
  [/^rates-open$/, "one tap from a result shows the rates"],
  [/^dates-move$/, "a move can be added"],
  [/^dates-calendar-year$/, "pay from an earlier job"],
  [/^saved-data-/, "a refresh keeps the data"],
  [/^start-over-/, "one press returns to the first screen"],
  [/^home-state-asking$/, "one tap on the guess"],
  [/^home-state-done$/, "a New York office asks"],
  [/^flow-details$/, "shows the same amounts in the picture"],
];

export function scenarios(scenes) {
  return cases.filter(([pattern]) => scenes.some(scene => pattern.test(scene))).map(([, title]) => title);
}

if (import.meta.main) {
  const scenes = selectedScenes();
  const titles = scenarios(scenes);
  if (titles.length) {
    const cwd = mkdtempSync(join(tmpdir(), "calculator-base-"));
    const run = (command, ...args) => execFileSync(command, args, { cwd, stdio: "inherit" });
    const archive = join(cwd, "base.tar");
    execFileSync("git", ["archive", "--output", archive, "HEAD^1"]);
    run("tar", "-xf", archive);
    cpSync("tests/browser", join(cwd, "tests/browser"), { recursive: true });
    cpSync("playwright.config.ts", join(cwd, "playwright.config.ts"));
    run("npm", "ci", "--prefer-offline");
    const { scripts } = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
    run("npm", "run", scripts["build:static"] ? "build:static" : "build");
    if (scenes.some(scene => /^\d-/.test(scene))) run("npm", "run", "build:device");
    try {
      run("node_modules/.bin/playwright", "test", "--grep", titles.join("|"), "--retries=0");
    } finally {
      // A new interaction can be unavailable on the base. Keep any scenes that did render.
      const shots = join(cwd, "screenshots");
      if (existsSync(shots)) cpSync(shots, "before-screenshots", { recursive: true });
    }
  }
}
