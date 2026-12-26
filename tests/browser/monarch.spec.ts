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
  "answer-first": `(() => {
    const amount = (part) => document.querySelector('[data-part="' + part + '"] small').textContent.match(/\\$[\\d,]+/)[0];
    const total = [...document.querySelectorAll(".money-flow table tr")].at(-1).textContent.match(/\\$[\\d,]+/)[0];
    document.querySelector(".money-flow-controls").append(...[total, amount("taxes"), amount("cash")].map((t) => Object.assign(document.createElement("b"), { textContent: t })));
  })()`,
  "numbers-lead": css(
    ".flow-diagram small { font-size: 20px !important; font-weight: 600 !important }",
  ),
  context: `for (const e of document.querySelectorAll(".flow-diagram small")) e.append(" (5%)")`,
  "one-click-deeper": ignoreClicks('[data-part="federal"]'),
  "change-period": ignoreClicks(".flow-period button"),
  "change-chart": `(() => {
    const show = () => document.querySelector(".flow-diagram").replaceWith(Object.assign(document.createElement("div"), { className: "flow-bars", textContent: "Bars" }));
    document.querySelector(".flow-period").append(Object.assign(document.createElement("button"), { textContent: "Bars", onclick: show }));
  })()`,
  "stay-oriented": css(
    "h1, .flow-period { position: fixed !important; top: 0; background: white }",
  ),
  "color-means-something": css(
    '.flow-diagram rect[data-kind="stock"] { fill: var(--color-taxes) !important }',
  ),
  "few-words": css(".home-foot, .home-intro, .add-pay { display: none }"),
  "few-controls": `document.querySelector("header").append(...Array.from({ length: 9 }, () => Object.assign(document.createElement("button"), { textContent: "x" })))`,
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
