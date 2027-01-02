import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { begin } from "./begin";

// What loads after the first screen, on the built site: when, and what happens when it can't. Every number is made up.

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** Shows what else could be added. It says "Add something else" when there's no pay left above it. */
const more = (page: Page) => page.locator("[data-more]");
/** Finishes the open group of questions, as in "Done with stock". */
const doneButton = (page: Page) =>
  page.locator(".editor").getByRole("button", { name: /^(Done with |Close$)/ });
const part = (page: Page, id: string) => page.locator(`[data-part="${id}"]`);
const failed = (page: Page) => page.getByRole("heading", { name: "That didn’t load" });
const LATER = /\/(editors|explain|monthView)-[^/]*\.js$/;

const answer = async (page: Page) => {
  await begin(page);
};

const enter = async (page: Page) => {
  await page.goto("/");
  await answer(page);
};

test("the questions load before anyone presses one, and then work offline", async ({
  page,
  context,
}) => {
  const loaded: string[] = [];
  page.on("requestfinished", (r) => LATER.test(r.url()) && loaded.push(r.url()));
  await page.goto("/");
  await expect.poll(() => loaded.length).toBe(3);
  await page.waitForLoadState("networkidle");
  await context.setOffline(true);
  await answer(page);

  await part(page, "salary").click();
  await expect(page.locator("#editor-title")).toHaveText("Salary");
  await expect(page.locator(".editor")).toContainText("Paid in cash through the year.");
  await page.getByLabel("Yearly salary").fill("160000");
  await doneButton(page).click();
  await expect(part(page, "salary")).toBeFocused();

  await more(page).click();
  await button(page, "Start date").click();
  await expect(page.getByLabel("Date this job starts")).toBeFocused();
});

test("questions that can't load say so, and trying again opens them", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  let tries = 0;
  await page.route(LATER, (route) => {
    tries++;
    return route.abort();
  });
  await enter(page);
  // Loading early failed, but nobody asked for anything yet.
  await expect.poll(() => tries).toBeGreaterThan(0);
  await expect(failed(page)).toHaveCount(0);

  await part(page, "salary").click();
  await expect(failed(page)).toBeInViewport({ ratio: 1 });
  await expect(failed(page)).toBeFocused();
  await expect(page.getByText("Check your connection and try again.")).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.screenshot({
    path: `screenshots/loading-failed-${page.viewportSize()?.width}px.png`,
  });
  await button(page, "Cancel").click();
  await expect(part(page, "salary")).toBeFocused();

  // Failing again, slowly, keeps focus on the message all the way through.
  await part(page, "salary").click();
  await expect(failed(page)).toBeFocused();
  await page.unroute(LATER);
  let fail = () => {};
  const held = new Promise<void>((go) => {
    fail = go;
  });
  await page.route(LATER, async (route) => {
    await held;
    await route.abort();
  });
  await button(page, "Try again").press("Enter");
  await expect(page.getByRole("heading", { name: "One moment…" })).toBeFocused();
  fail();
  await expect(failed(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(button(page, "Try again")).toBeFocused();
  await button(page, "Cancel").click();
  await expect(part(page, "salary")).toBeFocused();

  // Their numbers are still there, and the same press works once the connection does.
  await expect(part(page, "salary")).toContainText("$12,500");
  await part(page, "salary").click();
  await expect(failed(page)).toBeVisible();
  await page.unroute(LATER);
  await button(page, "Try again").click();
  await expect(page.locator("#editor-title")).toHaveText("Salary");
  await expect(page.getByLabel("Yearly salary")).toHaveValue("150,000");
  await page.keyboard.press("Escape");
  await expect(part(page, "salary")).toBeFocused();
  expect(problems).toEqual([]);
});

test("a new kind of pay is ready to type in, however slowly it loads", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((go) => {
    release = go;
  });
  await page.route(LATER, async (route) => {
    await held;
    await route.continue();
  });
  await enter(page);
  await button(page, "Add stock").click();
  await expect(page.getByRole("heading", { name: "One moment…" })).toBeFocused();
  release();
  await expect(page.getByLabel("Stock grant, total over 4 years", { exact: true })).toBeFocused();
});

/** Opens the questions with their files held back. Returns what lets them load. */
const openLate = async (page: Page, open: () => Promise<void>) => {
  let release = () => {};
  const held = new Promise<void>((go) => {
    release = go;
  });
  await page.route(LATER, async (route) => {
    await held;
    await route.continue();
  });
  await enter(page);
  await open();
  await expect(page.getByRole("heading", { name: "One moment…" })).toBeFocused();
  return release;
};
const STOCK = "Stock grant, total over 4 years";

test("an amount typed while its question loads is all there, and Done takes it", async ({
  page,
}) => {
  const release = await openLate(page, () => button(page, "Add stock").press("Enter"));
  await page.keyboard.type("29");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("5");
  release();
  const field = page.getByLabel(STOCK, { exact: true });
  await expect(field).toBeFocused();
  await page.keyboard.type("0k");
  await expect(field).toHaveValue("250k");
  await doneButton(page).press("Enter");
  await expect(page.locator(".editor")).toHaveCount(0);
  await part(page, "vesting").click();
  await expect(field).toHaveValue("250,000");
});

test("typing for one question never ends up in another", async ({ page }) => {
  const release = await openLate(page, () => button(page, "Add stock").press("Enter"));
  await page.keyboard.type("250000");
  await button(page, "Cancel").press("Enter");
  await button(page, "Add stock").press("Enter");
  release();
  const field = page.getByLabel(STOCK, { exact: true });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
});

test("half a date typed early isn't put in the field", async ({ page }) => {
  const release = await openLate(page, async () => {
    await more(page).click();
    await button(page, "Start date").press("Enter");
  });
  await page.keyboard.type("0615");
  release();
  const field = page.getByLabel("Date this job starts");
  await expect(field).toHaveValue("");
  await expect(page.locator("#editor-title")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(field).toBeFocused();
});

// Anything but plain typing might mean another field. Then nothing goes in, rather than part of it or two answers in one.
for (const [name, press] of [
  ["Tab", (page: Page) => page.keyboard.press("Tab")],
  ["a click on the page", (page: Page) => page.locator("h1").click()],
  ["selecting it all", (page: Page) => page.keyboard.press("ControlOrMeta+a")],
  ["an arrow", (page: Page) => page.keyboard.press("ArrowLeft")],
  ["Delete", (page: Page) => page.keyboard.press("Delete")],
  ["Enter", (page: Page) => page.keyboard.press("Enter")],
  ["a space", (page: Page) => page.keyboard.press("Space")],
] as const)
  test(`after ${name}, nothing typed early is used, before or after it loads`, async ({ page }) => {
    const release = await openLate(page, () => button(page, "Add stock").press("Enter"));
    await page.keyboard.type("40");
    await press(page);
    await page.keyboard.type("5");
    release();
    const field = page.getByLabel(STOCK, { exact: true });
    await expect(field).toBeVisible();
    await expect(page.locator("#editor-title")).toBeFocused();
    await page.keyboard.type("5");
    await expect(field).toHaveValue("");
    // The heading comes just before the box for the years in the field's label, and then the field.
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Years the grant covers")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(field).toBeFocused();
    await page.keyboard.type("55k");
    await expect(field).toHaveValue("55k");
  });

test("Shift is part of plain typing", async ({ page }) => {
  const release = await openLate(page, () => button(page, "Add stock").press("Enter"));
  await page.keyboard.press("Shift+$");
  await page.keyboard.type("90");
  release();
  await expect(page.getByLabel(STOCK, { exact: true })).toHaveValue("$90");
});

/** With stock saved, starts over with only the questions held back. The guesses about dates are listed by month. */
const withStock = async (page: Page) => {
  await enter(page);
  await button(page, "Add stock").click();
  await page.getByLabel(STOCK, { exact: true }).fill("200000");
  await doneButton(page).click();
  await expect(page.locator(".editor")).toHaveCount(0);
  return async (open: () => Promise<void>, ...typing: string[]) => {
    let release = () => {};
    const held = new Promise<void>((go) => {
      release = go;
    });
    await page.unrouteAll();
    await page.route(/\/editors-[^/]*\.js$/, async (route) => {
      await held;
      await route.continue();
    });
    await page.reload();
    await open();
    await expect(page.getByRole("heading", { name: "One moment…" })).toBeFocused();
    const [first = "", ...rest] = typing;
    await page.keyboard.type(first);
    if (rest.length) await page.keyboard.press("Tab");
    release();
    await expect(page.getByRole("heading", { name: "One moment…" })).toHaveCount(0);
    for (const next of rest) await page.keyboard.type(next);
  };
};

test("two share prices typed early never join into one", async ({ page }) => {
  const early = await withStock(page);
  const saved = () => page.evaluate(() => JSON.stringify({ ...localStorage }));
  const before = await saved();
  await early(() => page.locator("[data-type-price]").press("Enter"), "180", "120");
  const today = page.getByLabel("Share price today", { exact: true });
  const granted = page.getByLabel("Share price when it was granted", { exact: true });
  await expect(today).toHaveValue("");
  await expect(granted).toHaveValue("");
  expect(await saved()).toBe(before);
  await page.keyboard.press("Tab");
  await page.keyboard.type("180");
  await page.keyboard.press("Tab");
  await page.keyboard.type("120");
  await expect(today).toHaveValue("180");
  await expect(granted).toHaveValue("120");
});

test("typing early for a bonus, a start date or when stock arrives does no harm", async ({
  page,
}) => {
  const early = await withStock(page);
  const guess = (topic: string) => async () => {
    await button(page, "Each month").click();
    const asked = page.locator(`[data-topic="${topic}"]`);
    const more = page.getByRole("button", { name: /^Show \d+ more guesses$/ });
    await expect(asked.or(more).first()).toBeVisible();
    if (!(await asked.count())) await more.click();
    await asked.press("Enter");
  };
  const title = page.locator("#editor-title");
  const unsure = page.locator(".editor").getByRole("radio", { name: "Not sure", checked: true });

  // Only choices, so there's nowhere to type, and none is made for them.
  await early(guess("stockDates"), "3");
  await expect(title).toHaveText("When stock arrives");
  await expect(title).toBeFocused();
  await expect(unsure).toHaveCount(2);
  await early(guess("stockDates"), "3", "6");
  await expect(title).toBeFocused();
  await expect(unsure).toHaveCount(2);

  await early(guess("start"), "06");
  await expect(title).toBeFocused();
  await expect(page.getByLabel("Date this job starts")).toHaveValue("");

  // The amount goes in the amount, not in the month below it.
  const bonus = page.getByLabel("Yearly bonus", { exact: true });
  const addBonus = async () => {
    if (!(await button(page, "Add bonus").count())) await more(page).click();
    await button(page, "Add bonus").press("Enter");
  };
  await early(addBonus, "1", "2");
  await expect(bonus).toHaveValue("");
  await expect(unsure).toHaveCount(1);
  await early(addBonus, "12");
  await expect(bonus).toHaveValue("12");
  await expect(unsure).toHaveCount(1);
});

test("questions that arrive late don't take focus from what they've moved on to", async ({
  page,
}) => {
  const release = await openLate(page, () => button(page, "Add stock").press("Enter"));
  const elsewhere = page.locator("summary", { hasText: "See these numbers as a table" });
  await elsewhere.focus();
  release();
  await expect(page.getByLabel(STOCK, { exact: true })).toBeVisible();
  await expect(elsewhere).toBeFocused();
});

test("a cell on phones explains what's in it once it's tapped", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) > 600, "Wider screens have no cells");
  const said = page.locator(".money-flow").getByText("Paid in cash through the year.").first();
  await page.route(LATER, (route) => route.abort());
  await enter(page);
  await part(page, "salary").click();
  const sorry = page.locator(".money-flow").getByText("That didn’t load.").first();
  await expect(sorry).toBeVisible();
  await page.unroute(LATER);
  await part(page, "salary").click();
  await part(page, "salary").click();
  await expect(said).toBeVisible();
  await expect(sorry).toHaveCount(0);
});

test("a cell says so while an explanation is on its way", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) > 600, "Wider screens have no cells");
  let release = () => {};
  const held = new Promise<void>((go) => {
    release = go;
  });
  await page.route(LATER, async (route) => {
    await held;
    await route.continue();
  });
  await enter(page);
  await part(page, "salary").click();
  const flow = page.locator(".money-flow");
  await expect(flow.getByText("One moment…").first()).toBeVisible();
  release();
  await expect(flow.getByText("Paid in cash through the year.").first()).toBeVisible();
  await expect(flow.getByText("One moment…")).toHaveCount(0);
});
