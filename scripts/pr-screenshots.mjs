import { execFileSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";

// Match a PR's files to existing Playwright scenes. Only these synthetic examples go on the preview.
const scenes = [
  [/src\/lookup\/device\.ts$|^wrangler(?:\.device)?\.jsonc$/, "4-setup"],
  [/lookup|homepage\/Fields\.|storage\/company\./i, "1-paired", "2-matches", "3-filled", "0-unpaired"],
  [/reading|makePdf/i, "reading-2-offer", "reading-review"],
  [/month|cliff/i, "months", "cliff-shares"],
  [/rates?|src\/math\//i, "rates-open", "home-4-full-job"],
  [/dates?|moves?|years/i, "dates-move", "dates-calendar-year"],
  [/saved-?data|storage\//i, "saved-data-saved", "saved-data-asking"],
  [/start-?over/i, "start-over-2-cleared", "start-over-3-undone"],
  [/home-?state/i, "home-state-asking", "home-state-done"],
  [/stock|grant|editor|questions|answers|addpay/i, "home-3-adding-stock", "home-5-editing"],
  [/flow|cells|diagram|bars|totals/i, "home-4-full-job", "flow-details"],
  [/opening|page\.spec|index\.html|global\.css|tokens\.css/i, "home-1-arriving", "home-2-two-answers"],
];

export function select(files) {
  const ui = files.filter(file => /^(src\/|tests\/browser\/|index\.html$|wrangler(?:\.device)?\.jsonc$)/.test(file)
    && !/\.md$|\.test\.tsx?$/.test(file));
  const matches = scenes.filter(([pattern]) => ui.some(file => pattern.test(file)));
  if (!matches.length) return ui.length ? ["home-1-arriving", "home-4-full-job"] : [];
  // Give each affected area a turn before adding more states from the same area.
  const result = new Set();
  for (let i = 1; i <= 4; i++) {
    for (const group of matches) if (group[i]) result.add(group[i]);
  }
  return [...result].slice(0, 4);
}

export function selectedScenes() {
  // The pull_request checkout is a merge commit. Its first parent is the base.
  const files = execFileSync("git", ["diff", "--name-only", "-z", "HEAD^1", "HEAD"], { encoding: "utf8" });
  return select(files.split("\0"));
}

export function screenshotPath(scene, device, width) {
  return /^\d-/.test(scene) ? `device-lookup/${device}-${scene}.png` : `${scene}-${width}px.png`;
}

export function compare(before, after) {
  if (!before) return "missing";
  return before.equals(after) ? "same" : "changed";
}

if (import.meta.main) {
  const selected = selectedScenes();
  const names = [];
  mkdirSync("pr-screenshots", { recursive: true });
  for (const scene of selected) {
    for (const [device, width] of [["phone", 375], ["desktop", 1280]]) {
      const source = screenshotPath(scene, device, width);
      if (!existsSync("screenshots/" + source)) {
        console.warn(`::warning::Missing screenshot for ${scene} on ${device}`);
        continue;
      }
      const name = `${scene}-${device}.png`;
      copyFileSync("screenshots/" + source, "pr-screenshots/" + name);
      const base = "before-screenshots/" + source;
      const status = compare(existsSync(base) ? readFileSync(base) : null, readFileSync("screenshots/" + source));
      if (status === "changed") copyFileSync(base, "pr-screenshots/before-" + name);
      names.push(name + ":" + status);
    }
  }
  appendFileSync(process.env.GITHUB_OUTPUT, `images=${names.join(",")}\nselected=${selected.length}\n`);
}
