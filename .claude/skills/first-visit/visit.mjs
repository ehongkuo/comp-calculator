// What an AI visitor uses to look at a page and act on it. It shows a screenshot and the controls on screen, and
// nothing else. Each call opens a fresh browser and repeats the visit so far, so nothing runs between calls.
//   go open | tap N | type N TEXT | choose N TEXT | slide N VALUE | scroll down|up | leave
// Thoughts, and the final answers when leaving, come in on standard input.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { act, listControls, newPage, readLog } from "./steps.mjs";

const MOST_ACTIONS = 14;
const [folder, action, ...rest] = process.argv.slice(2);
const { url, screen } = JSON.parse(readFileSync(process.env.VISIT_KEY, "utf8"));
const logFile = join(folder, "log.jsonl");
const log = existsSync(logFile) ? readLog(folder) : [];
const stop = (message) => {
  console.error(message);
  process.exit(1);
};

const [target, ...words] = rest;
const text = words.join(" ");
const think = action === "open" ? "" : readFileSync(0, "utf8").trim();

if (existsSync(join(folder, "leaving.md"))) stop("This visit is over.");
if (action === "leave") {
  if (!think) stop("Write your final answers on standard input.");
  writeFileSync(join(folder, "leaving.md"), `${think}\n`);
  console.log("Visit over.");
  process.exit(0);
}
if (!["open", "tap", "type", "choose", "slide", "scroll"].includes(action)) stop("Unknown action.");
if ((action === "open") !== (log.length === 0)) stop("Start with `open`, once.");
if (action !== "open" && !think) stop("Write what you're thinking on standard input.");
if (log.length > MOST_ACTIONS) stop("You have run out of time. Use `leave`.");

const browser = await chromium.launch();
const page = await newPage(browser, screen);

const step = { action, target, text, think };
try {
  for (const past of log) await act(page, { url, screen }, past);
  await act(page, { url, screen }, step);
} catch (error) {
  await browser.close();
  stop(`That didn't work. ${error.message.split("\n")[0]}`);
}

const shot = `screen-${String(log.length).padStart(2, "0")}.png`;
await page.screenshot({ path: join(folder, shot) });
const controls = await page.evaluate(listControls);
const more = await page.evaluate(() => ({
  below: document.documentElement.scrollHeight - innerHeight - scrollY > 8,
  above: scrollY > 8,
}));
await browser.close();
appendFileSync(logFile, `${JSON.stringify({ ...step, shot })}\n`);

console.log(`Screenshot: ${join(folder, shot)}\n\nControls on screen:`);
controls.forEach((c, i) => {
  console.log(`${i + 1}. ${c.kind}: ${c.words}${c.state ? ` [${c.state}]` : ""}`);
});
console.log(`\nThe page continues ${[more.above && "above", more.below && "below"].filter(Boolean).join(" and ") || "nowhere else"}.`);
console.log(`Actions left: ${MOST_ACTIONS - log.length}`);
