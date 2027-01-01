// How a visit works the page, shared by visit.mjs and runs.mjs so a repeated visit does exactly what the first one did.
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The controls a person could see and reach right now, named by the words on screen. */
export const listControls = () => {
  const clean = (s) => (s ?? "").replace(/\s+/g, " ").trim();
  const found = [];
  const all = "button, input, select, textarea, summary, a[href], [role=button], [role=tab], [role=switch], [role=option]";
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
      : clean(e.innerText || e.textContent) || (e.querySelector("svg") ? "(a picture with no words)" : "");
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

/** A page the way every visitor gets it, with nothing saved from before. */
export async function newPage(browser, screen) {
  const context = await browser.newContext({
    viewport: screen,
    hasTouch: screen.width < 600,
    reducedMotion: "reduce",
    acceptDownloads: false,
  });
  return context.newPage();
}

/** Does one step of a visit, and stops if the page no longer offers what the step used. */
export async function act(page, { url, screen }, step) {
  const settle = () => page.waitForTimeout(350);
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

export const readLog = (folder) =>
  readFileSync(join(folder, "log.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));

/**
 * The same build drawn twice can differ in a few scattered pixels: at most 32 of them, by up to 10 of 255, over about
 * 80 repeated visits. So a difference is one clear pixel, or a faint change over an area, such as a new background tint.
 */
const LIMITS = { clear: 32, faint: 2, faintPixels: 100 };

/** Whether any pixel looks different. `blank` is an empty page to compare them in. */
async function looksDifferent(blank, before, after) {
  if (before.equals(after)) return false;
  return blank.evaluate(
    async ([images, { clear, faint, faintPixels }]) => {
      const pixels = async (image) => {
        const { width, height } = image;
        const context = new OffscreenCanvas(width, height).getContext("2d");
        context.drawImage(image, 0, 0);
        return { width, height, data: context.getImageData(0, 0, width, height).data };
      };
      const load = async (base64) => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        return pixels(image);
      };
      const [a, b] = await Promise.all(images.map(load));
      if (a.width !== b.width || a.height !== b.height) return true;
      let faintly = 0;
      for (let i = 0; i < a.data.length; i += 4) {
        const by = Math.max(...[0, 1, 2].map((c) => Math.abs(a.data[i + c] - b.data[i + c])));
        if (by > clear) return true;
        if (by > faint) faintly += 1;
      }
      return faintly > faintPixels;
    },
    [[before.toString("base64"), after.toString("base64")], LIMITS],
  );
}

/**
 * Repeats a finished visit on another version. Gives the first step whose screen looks different, or null when that
 * person would have seen no difference at all.
 */
export async function firstDifference(browser, folder, { url, screen }) {
  const page = await newPage(browser, screen);
  const blank = await newPage(browser, screen);
  try {
    for (const [n, step] of readLog(folder).entries()) {
      try {
        await act(page, { url, screen }, { ...step });
      } catch (error) {
        // The page isn't there at all, so this says nothing about the visit.
        if (n === 0) throw error;
        return n;
      }
      const before = readFileSync(join(folder, step.shot));
      if (await looksDifferent(blank, before, await page.screenshot())) return n;
    }
    return null;
  } finally {
    await page.context().close();
    await blank.context().close();
  }
}
