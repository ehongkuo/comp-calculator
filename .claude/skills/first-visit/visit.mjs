// What an AI visitor uses to look at a page and act on it. It shows a screenshot and the controls on screen, and
// nothing else. Each call opens a fresh browser and repeats the visit so far, so nothing runs between calls.
//   go open | tap N | type N TEXT | choose N TEXT | slide N VALUE | scroll down|up | leave
// Thoughts, and the final answers when leaving, come in on standard input.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const MOST_ACTIONS = 14;
const [folder, action, ...rest] = process.argv.slice(2);
const { url, screen } = JSON.parse(readFileSync(process.env.VISIT_KEY, "utf8"));
const logFile = join(folder, "log.jsonl");
const log = existsSync(logFile)
  ? readFileSync(logFile, "utf8").trim().split("\n").map((line) => JSON.parse(line))
  : [];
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

/** The controls a person could see and reach right now, named by the words on screen. */
const listControls = () => {
  const clean = (s) => (s ?? "").replace(/\s+/g, " ").trim();
  const found = [];
  const all = "button, input, select, textarea, summary, a[href], [role=button], [role=tab], [role=switch]";
  for (const e of document.querySelectorAll(all)) {
    const label = e.labels?.[0];
    const small = e.getBoundingClientRect();
    const isHidden = Number(getComputedStyle(e).opacity) === 0 || small.width < 8;
    const { left, right, top, bottom } = isHidden && label ? label.getBoundingClientRect() : small;
    const x = (Math.max(left, 0) + Math.min(right, innerWidth)) / 2;
    const y = (Math.max(top, 0) + Math.min(bottom, innerHeight)) / 2;
    if (right - left < 4 || bottom < 6 || top > innerHeight - 6 || !e.checkVisibility()) continue;
    const front = document.elementFromPoint(x, y);
    if (!front || !(e.contains(front) || front.contains(e) || label?.contains(front))) continue;
    const kind = e.matches("select") ? "list" : e.matches("input, textarea") ? (e.type ?? "text") : "button";
    const isField = e.matches("input, select, textarea");
    const words = isField
      ? clean(label?.innerText) || clean(e.closest("fieldset")?.querySelector("legend")?.innerText) || e.placeholder
      : clean(e.innerText || e.textContent);
    const value = e.matches("select") ? clean(e.selectedOptions[0]?.text) : e.value;
    const state = ["radio", "checkbox"].includes(e.type) ? (e.checked ? "chosen" : "not chosen") : value;
    found.push({
      x,
      y,
      kind: kind === "range" ? `slider ${e.min} to ${e.max}` : kind,
      words: (words || "(no words)").slice(0, 90),
      state: isField ? state : e.disabled ? "greyed out" : "",
      options: e.matches("select") ? [...e.options].map((o) => clean(o.text)) : undefined,
    });
  }
  return found;
};

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: screen,
  hasTouch: screen.width < 600,
  reducedMotion: "reduce",
  acceptDownloads: false,
});
const page = await context.newPage();
const settle = () => page.waitForTimeout(350);

async function act(step) {
  if (step.action === "open") {
    await page.goto(url, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    return page.waitForTimeout(800);
  }
  if (step.action === "scroll") {
    const by = Math.round(screen.height * 0.75) * (step.target === "up" ? -1 : 1);
    await page.mouse.move(screen.width / 2, screen.height / 3);
    await page.mouse.wheel(0, by);
    return settle();
  }
  const control = (await page.evaluate(listControls))[Number(step.target) - 1];
  if (!control) throw new Error(`There is no control ${step.target} on screen.`);
  if (step.words && step.words !== control.words) throw new Error("The page didn't repeat the same way.");
  step.words = control.words;
  const element = await page.evaluateHandle(({ x, y }) => {
    const front = document.elementFromPoint(x, y);
    return front?.closest("select, input, textarea") ?? front?.closest("label")?.control ?? front;
  }, control);
  if (step.action === "choose" && control.kind !== "list") throw new Error("That isn't a list. Use tap.");
  if (step.action === "choose") {
    const option = control.options.find((o) => o.toLowerCase() === step.text.toLowerCase());
    if (!option) throw new Error(`The list has: ${control.options.join(", ")}`);
    await element.selectOption({ label: option });
  } else if (step.action === "slide") {
    if (!control.kind.startsWith("slider")) throw new Error("That isn't a slider.");
    await element.fill(step.text);
  } else if (step.action === "tap") {
    if (control.kind === "list") throw new Error(`Use choose. The list has: ${control.options.join(", ")}`);
    if (control.kind === "file") throw new Error("You have no file to hand.");
    await page.mouse.click(control.x, control.y);
  } else {
    // One key at a time into whatever is there, the way a person would replace it.
    await page.mouse.click(control.x, control.y, { clickCount: 3 });
    await page.keyboard.type(step.text);
  }
  await settle();
}

const step = { action, target, text, think };
try {
  for (const past of log) await act(past);
  await act(step);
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
