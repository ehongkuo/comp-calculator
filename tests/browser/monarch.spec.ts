import { test as base, expect, type Page } from "@playwright/test";
// @ts-expect-error: Plain JavaScript, so `npm run check:monarch` can run it without a build.
import { measure } from "../monarch/measure.mjs";
// @ts-expect-error: The same.
import { isMissedToday, MARKS as LIST } from "../monarch/principles.mjs";
// @ts-expect-error: The same.
import { STORIES } from "../monarch/stories.mjs";

// Checks the check: every mark in tests/monarch/principles.mjs can be met and missed. `npm run check:monarch` holds the
// app to them.

type Found = Awaited<ReturnType<typeof measure>>;
/** The story with every kind of money in it. */
const FULL_PAY = STORIES.find((s: { id: string }) => s.id === "full-pay");
const MARKS: { id: string; isMet: (found: Found) => boolean }[] = LIST;

// Measured in one window, so once is enough.
const test = base.extend<{ once: undefined }>({
  once: [
    async ({ page: _ }, use, info) => {
      base.skip(info.project.name !== "desktop", "Monarch was only measured on desktop");
      await use(undefined);
    },
    { auto: true },
  ],
});

const missed = async (page: Page, change?: string) => {
  const found = await measure(page, FULL_PAY, "/", change);
  return MARKS.filter((m) => !m.isMet(found)).map((m) => m.id);
};

// Each change is a small one that should flip its mark, and no other, so no mark is stuck on one answer.
const css = (rules: string) =>
  `document.head.append(Object.assign(document.createElement("style"), { textContent: ${JSON.stringify(rules)} }))`;
const ignoreClicks = (on: string) =>
  `document.addEventListener("click", (e) => e.target.closest(${JSON.stringify(on)}) && e.stopPropagation(), true)`;
const FLIPS: Record<string, string> = {
  // Their space stays, so nothing else moves onto the screen.
  "answer-first": `{ const e = document.querySelector(".flow-totals"); e.style.height = e.offsetHeight + "px"; } ${css(".flow-totals > * { display: none }")}`,
  "numbers-lead": css(".flow-diagram small { font-size: 14px !important }"),
  context: `for (const e of document.querySelectorAll(".flow-diagram i")) e.remove()`,
  "one-click-deeper": ignoreClicks('[data-part="federal"]'),
  "change-period": ignoreClicks(".flow-period button"),
  "change-chart": ignoreClicks(".flow-chart"),
  "stay-oriented": css(".home > header { position: static !important }"),
  "color-means-something": css(
    '.flow-diagram rect[data-kind="stock"] { fill: var(--color-taxes) !important }',
  ),
  "few-words": `document.body.append(Object.assign(document.createElement("div"), { textContent: "word ".repeat(20), style: "position: fixed; top: 0" }))`,
  "few-controls": `document.querySelector("header").append(...Array.from({ length: 9 }, () => Object.assign(document.createElement("button"), { ariaLabel: "x", style: "width: 44px; height: 44px" })))`,
};

test("every mark has a change that flips it", () => {
  expect(Object.keys(FLIPS)).toEqual(MARKS.map((m) => m.id));
});

for (const [id, change] of Object.entries(FLIPS))
  test(`a change to "${id}" is noticed`, async ({ page }) => {
    const now = await missed(page, change);
    const flipped = MARKS.map((m) => m.id).filter(
      (m) => now.includes(m) !== isMissedToday(m, FULL_PAY.id),
    );
    expect(flipped).toEqual([id]);
  });

test("the longest list of answers still leaves the first screen calm", async ({ page }) => {
  const [bonus, stock, k401, match] = STORIES.find(
    (s: { id: string }) => s.id === "every-kind",
  ).adds;
  const found = await measure(page, { ...FULL_PAY, adds: [bonus, stock, k401, match] });
  expect(MARKS.filter((m) => !m.isMet(found)).map((m) => m.id)).toEqual([]);
});
