import { expect, type Locator, type Page, test } from "@playwright/test";

// Hard limits on a first visit, from landing to a first result of their own. /first-visit covers what can't be counted.
// Where a limit has no source beside it, it's what the app did when this was written, with a little room for wording.
// Lower a limit when the app gets better. Raising one makes first visits slower, so the owner decides.

type Limits = { words: number; controls: number; controlsAfter: number };
const PHONE: Limits = { words: 85, controls: 8, controlsAfter: 13 };
const DESKTOP: Limits = { words: 105, controls: 13, controlsAfter: 17 };
const limits = (page: Page) => ((page.viewportSize()?.width ?? 0) < 600 ? PHONE : DESKTOP);

/** GOALS.md: "a few answers show where the money goes". The app does it in two, so that's the limit. */
const MOST_ANSWERS = 2;
/** DESIGN.md rules 25 and 26. */
const RESULT_MS = 100;
const LOAD_MS = 2500;

const sample = (page: Page) => page.getByRole("heading", { name: /^Sample: / });
const result = (page: Page) => page.getByRole("heading", { name: /of your pay goes to taxes$/ });
const takeHome = (page: Page) =>
  page.getByRole("group", { name: "Where the money goes" }).getByRole("button", {
    name: "Take-home cash",
  });
const state = (page: Page) => page.getByLabel("State you work in");

/** On screen without scrolling, solid enough to see, and with nothing on top of it. */
async function expectSeen(...parts: Locator[]) {
  for (const part of parts) {
    await expect(part).toBeInViewport({ ratio: 1 });
    const seen = await part.evaluate((e) => {
      let opacity = 1;
      for (let at: Element | null = e; at; at = at.parentElement)
        opacity *= Number(getComputedStyle(at).opacity);
      const { left, top, width, height } = e.getBoundingClientRect();
      const front = document.elementFromPoint(left + width / 2, top + height / 2);
      const isInFront = !!front && (e.contains(front) || front.contains(e));
      return { isShown: e.checkVisibility({ visibilityProperty: true }), opacity, isInFront };
    });
    expect(seen, `${part} can be seen`).toEqual({ isShown: true, opacity: 1, isInFront: true });
  }
}

/** Words and controls on screen without scrolling. A list counts as one control, and its options aren't words. */
const onScreen = (page: Page) =>
  page.evaluate(() => {
    const isSeen = (e: Element) => {
      const { top, bottom, width } = e.getBoundingClientRect();
      const isHidden = !e.checkVisibility() || e.closest(".visually-hidden, select, script, style");
      return !isHidden && width > 1 && top < innerHeight && bottom > 0;
    };
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let words = 0;
    while (texts.nextNode()) {
      const { parentElement, textContent } = texts.currentNode;
      if (parentElement && isSeen(parentElement)) words += textContent?.match(/\S+/g)?.length ?? 0;
    }
    const controls = [...document.querySelectorAll("button, input, select, summary, a[href]")];
    return {
      words,
      controls: controls.filter((e) => isSeen(e.matches("select") ? (e.parentElement ?? e) : e))
        .length,
    };
  });

test("the first screen says what it does, shows a sample and stays short", async ({ page }) => {
  const began = Date.now();
  await page.goto("/");
  await expect(sample(page)).toBeVisible();
  expect(Date.now() - began, "milliseconds to the sample").toBeLessThan(LOAD_MS);
  await page.evaluate(() => document.fonts.ready);

  await expectSeen(page.getByRole("heading", { level: 1 }), sample(page), takeHome(page));
  await expectSeen(page.getByLabel("Yearly salary"), state(page));

  const { words, controls } = await onScreen(page);
  expect(words, "words on the first screen").toBeLessThanOrEqual(limits(page).words);
  expect(controls, "controls on the first screen").toBeLessThanOrEqual(limits(page).controls);
});

test("two answers show a first result, at once and without scrolling", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".field"), "questions before the result").toHaveCount(MOST_ANSWERS);
  await page.getByLabel("Yearly salary").fill("150000");
  await state(page).focus();
  // Timed inside the page, from the last answer to the result being there.
  const took = await state(page).evaluate(async (list: HTMLSelectElement) => {
    const isShown = () => /of your pay goes to taxes/.test(document.body.textContent ?? "");
    if (isShown()) throw new Error("The result was there before the last answer.");
    const began = performance.now();
    list.value = "CA";
    list.dispatchEvent(new Event("change", { bubbles: true }));
    while (!isShown() && performance.now() - began < 5000) await new Promise(requestAnimationFrame);
    return performance.now() - began;
  });
  expect(took, "milliseconds to the result").toBeLessThan(RESULT_MS);

  expect(await page.evaluate(() => scrollY), "pixels scrolled").toBe(0);
  await expectSeen(result(page), takeHome(page));
  const { controls } = await onScreen(page);
  expect(controls, "controls beside the result").toBeLessThanOrEqual(limits(page).controlsAfter);
});

// A goal the app misses today: the first result should take two answers wherever someone works. These places ask for a
// tax rate first, and show nothing without it. The goal is 0. Lower this as places are added, and never raise it.
const PLACES_WITHOUT_A_RESULT = 39;

test("no more places than today need a tax rate before the first result", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Yearly salary").fill("150000");
  const codes = await state(page)
    .locator("option:not([disabled])")
    .evaluateAll((options) => options.map((o) => (o as HTMLOptionElement).value));
  expect(codes).toHaveLength(51);
  const missing: string[] = [];
  for (const code of codes) {
    await state(page).selectOption(code);
    if (!(await result(page).count())) missing.push(code);
  }
  test.info().annotations.push({
    type: "misses the goal",
    description: `${missing.length} of ${codes.length} places show no result from two answers: ${missing.join(" ")}`,
  });
  expect(missing.length, missing.join(" ")).toBeLessThanOrEqual(PLACES_WITHOUT_A_RESULT);
});
