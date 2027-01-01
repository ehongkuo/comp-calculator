import { expect, type Locator, type Page, test } from "@playwright/test";
import { begin, salaryQuestion, stateQuestion } from "./begin";

// Hard limits on a first visit, from landing to a first result of their own. /first-visit covers what can't be counted.
// Where a limit has no source beside it, it's what the app did when this was written, with a little room for wording.
// Lower a limit when the app gets better. Raising one makes first visits slower, so the owner decides.

/** On each opening question. They hold one question, a line under it, a way on, a way back and the way to fill it in. */
const WORDS = 35;
const CONTROLS = 4;
/** Beside the first result. */
const controlsAfter = (page: Page) => ((page.viewportSize()?.width ?? 0) < 600 ? 10 : 13);

/** DESIGN.md rules 25 and 26. */
const RESULT_MS = 100;
const LOAD_MS = 2500;

const result = (page: Page) => page.getByRole("heading", { name: /of your next \$1,000$/ });
const takeHome = (page: Page) =>
  page.getByRole("group", { name: "Where the money goes" }).getByRole("button", {
    name: "Take-home cash",
  });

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

test("the opening says what the page does, asks one question at a time and stays short", async ({
  page,
}) => {
  const began = Date.now();
  await page.goto("/");
  await expect(salaryQuestion(page)).toBeVisible();
  expect(Date.now() - began, "milliseconds to the first question").toBeLessThan(LOAD_MS);
  await page.evaluate(() => document.fonts.ready);
  const check = async (question: Locator) => {
    await expectSeen(page.getByRole("heading", { level: 1 }), question);
    await expect(page.locator("input")).toHaveCount(1);
    await expect(page.locator(".money-flow")).toHaveCount(0);
    const { words, controls } = await onScreen(page);
    expect(words, "words on screen").toBeLessThanOrEqual(WORDS);
    expect(controls, "controls on screen").toBeLessThanOrEqual(CONTROLS);
  };
  await check(salaryQuestion(page));
  await salaryQuestion(page).fill("150000");
  await page.keyboard.press("Enter");
  await expect(stateQuestion(page)).toBeVisible();
  // It arrives with a short fade.
  await page.waitForTimeout(400);
  await check(stateQuestion(page));
});

test("two answers show the full result, at once and without scrolling", async ({ page }) => {
  await page.goto("/");
  await salaryQuestion(page).fill("150000");
  await page.keyboard.press("Enter");
  await stateQuestion(page).fill("CA");
  await expect(result(page)).toHaveCount(0);
  // Timed inside the page, from going on to the result being there.
  const time = await page.locator(".opening form").evaluate(async (form) => {
    const isShown = () =>
      document.querySelector("#money-flow-title")?.textContent?.startsWith("You’d keep");
    const began = performance.now();
    (form as HTMLFormElement).requestSubmit();
    while (!isShown() && performance.now() - began < 5000) await new Promise(requestAnimationFrame);
    return performance.now() - began;
  });
  expect(time, "milliseconds to the result").toBeLessThan(RESULT_MS);
  expect(await page.evaluate(() => scrollY), "pixels scrolled").toBe(0);
  await expectSeen(result(page), page.locator(".flow-totals"), takeHome(page));
  const { controls } = await onScreen(page);
  expect(controls, "controls beside the result").toBeLessThanOrEqual(controlsAfter(page));
});

// Every place shows a result from the salary and state. A goal the app still misses: these places need a tax rate before
// state tax is in it. The goal is 0. Lower this as places are added, and never raise it.
const PLACES_WITHOUT_STATE_TAX = 39;

test("every place shows a result, and no more than today need a tax rate for state tax", async ({
  page,
}) => {
  await page.goto("/");
  // New York's one more question keeps the first two open beside the picture.
  await begin(page, "150000", "NY");
  const state = page.getByLabel("State you work in");
  const codes = await state
    .locator("option:not([disabled])")
    .evaluateAll((options) => options.map((o) => (o as HTMLOptionElement).value));
  expect(codes).toHaveLength(51);
  const missing: string[] = [];
  for (const code of codes) {
    await state.selectOption(code);
    await expect(result(page), code).toHaveCount(1);
    if ((await result(page).textContent())?.startsWith("Before state tax")) missing.push(code);
  }
  test.info().annotations.push({
    type: "misses the goal",
    description: `${missing.length} of ${codes.length} places leave state tax out until there's a rate: ${missing.join(" ")}`,
  });
  expect(missing.length, missing.join(" ")).toBeLessThanOrEqual(PLACES_WITHOUT_STATE_TAX);
});
