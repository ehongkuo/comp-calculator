import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// "Start over" and its undo, on the built site. Every number is made up.

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** Shows what else could be added. It says "Add something else" when there's no pay left above it. */
const more = (page: Page) => page.locator("[data-more]");
/** Finishes the open group of questions, as in "Done with stock". */
const doneButton = (page: Page) =>
  page.locator(".editor").getByRole("button", { name: /^(Done with |Close$)/ });
const part = (page: Page, id: string) => page.locator(`[data-part="${id}"]`);
const answers = (page: Page) => page.locator(".answers li");
const sample = (page: Page) => page.getByRole("heading", { name: /^Sample: / });
const salary = (page: Page) => page.getByLabel("Yearly salary");
const cleared = (page: Page) => page.getByText("Your numbers are cleared.");
const saved = (page: Page) => page.evaluate(() => localStorage.getItem("comp-calculator"));
const picture = (page: Page, name: string, fullPage = false) =>
  page.screenshot({
    path: `screenshots/start-over-${name}-${page.viewportSize()?.width}px.png`,
    fullPage,
  });
const expectAccessible = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
};

/** A salary, a state and stock, with a share price they tried. */
const enter = async (page: Page) => {
  await page.goto("/");
  await salary(page).fill("150000");
  await page.getByLabel("State you work in").selectOption("CA");
  await button(page, "Add stock").click();
  await page.getByLabel("Stock grant, total over 4 years", { exact: true }).fill("200000");
  await doneButton(page).click();
  await page.getByRole("slider").fill("-30");
};

test("one press returns to the first screen, and undo brings everything back", async ({ page }) => {
  await page.goto("/");
  await expect(sample(page)).toBeVisible();
  await expect(button(page, "Start over")).toHaveCount(0);
  await enter(page);
  const before = {
    saved: await saved(page),
    title: await page.locator("#money-flow-title").textContent(),
    answers: await answers(page).allTextContents(),
    stock: await part(page, "vesting").textContent(),
  };
  // In reach without scrolling to the end of the page.
  await page.evaluate(() => scrollTo(0, 0));
  await expect(button(page, "Start over")).toBeInViewport({ ratio: 1 });
  await expectAccessible(page);
  await picture(page, "1-entered", true);

  await button(page, "Start over").click();
  await expect(sample(page)).toBeVisible();
  await expect(salary(page)).toHaveValue("");
  await expect(page.getByLabel("State you work in")).toHaveValue("");
  await expect(cleared(page)).toBeFocused();
  await expect(cleared(page)).toBeInViewport({ ratio: 1 });
  await expect(button(page, "Undo")).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect(await saved(page)).toBeNull();
  await picture(page, "2-cleared");
  await expectAccessible(page);

  // By keyboard, from where focus went.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(answers(page)).toHaveText(before.answers);
  await expect(page.locator("#money-flow-title")).toHaveText(before.title ?? "");
  await expect(part(page, "vesting")).toHaveText(before.stock ?? "");
  await expect(page.getByRole("slider")).toHaveValue("-30");
  await expect(button(page, "Start over")).toBeFocused();
  await expect(cleared(page)).toHaveCount(0);
  expect(await saved(page)).toBe(before.saved);
  await picture(page, "3-undone", true);
  await page.reload();
  await expect(answers(page)).toHaveText(before.answers);
});

test("undo brings back both steps of a 401(k) match", async ({ page }) => {
  const box = (name: string) => page.getByLabel(name, { exact: true });
  await page.goto("/");
  await salary(page).fill("100000");
  await page.getByLabel("State you work in").selectOption("TX");
  await more(page).click();
  await button(page, "Add 401(k)").click();
  await box("Share of salary you put in").fill("5");
  await doneButton(page).click();
  await more(page).click();
  await page
    .locator(".next")
    .getByRole("button", { name: "Add 401(k) match", exact: true })
    .click();
  await box("How much your employer adds").fill("100");
  await box("Up to how much of your salary").fill("3");
  await button(page, "Add a second step").click();
  await box("How much it adds after that").fill("50");
  await box("On how much more of your salary").fill("2");
  // Both limits, in a unit that isn't the usual one.
  await box("Up to how much of your salary").fill("$3,000");
  await doneButton(page).click();
  await button(page, "Yearly").click();
  await expect(part(page, "match")).toContainText("$4,000");
  const before = await saved(page);

  await button(page, "Start over").click();
  await expect(sample(page)).toBeVisible();
  await button(page, "Undo").click();
  expect(await saved(page)).toBe(before);
  await expect(part(page, "match")).toContainText("$4,000");
  await part(page, "match").click();
  await expect(box("Up to how much of what you put in")).toHaveValue("3,000");
  await expect(box("On how much more of what you put in")).toHaveValue("2,000");
});

test("undo brings back how they were looking at it", async ({ page }) => {
  await enter(page);
  const isPhone = (page.viewportSize()?.width ?? 0) < 600;
  const year = button(page, isPhone ? "Next year" : "Year 3");
  for (let i = 0; i < (isPhone ? 2 : 1); i++) await year.click();
  await button(page, "Yearly").click();
  if (!isPhone) await button(page, "Show bars").click();
  const how = page.locator("details", { hasText: "How we worked this out" });
  await how.locator("summary").click();
  await page.locator("summary", { hasText: "Tax rates and official sources" }).click();
  await page.getByRole("button", { name: /more guesses$/ }).click();
  // Questions stay open on phones, with the button still in reach.
  if (isPhone) await part(page, "salary").click();
  const look = async () => ({
    controls: await page.locator(".money-flow-controls").innerHTML(),
    title: await page.locator("#money-flow-title").textContent(),
    cash: await part(page, "cash").textContent(),
    guesses: await page.locator(".guesses li").count(),
    open: await page.locator("details[open] summary").allTextContents(),
    editing: await page.locator("#editor-title").allTextContents(),
  });
  const before = await look();
  expect(before.open).toEqual(["Tax rates and official sources", "How we worked this out"]);
  expect(before.editing).toHaveLength(isPhone ? 1 : 0);

  await button(page, "Start over").click();
  await expect(sample(page)).toBeVisible();
  await expect(page.locator("details[open]")).toHaveCount(0);
  await button(page, "Undo").click();
  await expect.poll(look).toEqual(before);
  await expect(page.getByRole("region", { name: "Payroll taxes" })).toBeVisible();
  await expect(page.getByRole("slider")).toHaveValue("-30");
  await picture(page, "4-view-undone");

  // The month they picked comes back too.
  await button(page, "Each month").click();
  if (isPhone) await button(page, "Next month").click();
  else await page.getByRole("button", { name: /^Feb:/ }).click();
  const month = await look();
  expect(month.controls).not.toBe(before.controls);
  await button(page, "Start over").click();
  await expect(sample(page)).toBeVisible();
  await expect(page.getByRole("region", { name: "Each month" })).toHaveCount(0);
  await button(page, "Undo").click();
  await expect.poll(look).toEqual(month);
  await expect(page.locator(".flow-totals")).toContainText("in February");

  // A new start doesn't take the old view with it.
  await button(page, "Start over").click();
  await salary(page).fill("150000");
  await page.getByLabel("State you work in").selectOption("CA");
  await expect(page.locator("details[open]")).toHaveCount(0);
  expect((await look()).controls).not.toBe(month.controls);
  await expect(page.getByRole("region", { name: "Each month" })).toHaveCount(0);
});

/** Everything back as `enter` left it. */
const expectUndone = async (page: Page) => {
  await expect(answers(page).first()).toContainText("$150,000");
  await expect(sample(page)).toHaveCount(0);
  await expect(cleared(page)).toHaveCount(0);
};

test("half a number doesn't end the undo, by keyboard or by tap, and a whole one does", async ({
  page,
}) => {
  await enter(page);
  const before = await saved(page);
  await button(page, "Start over").click();
  await salary(page).pressSequentially("12");
  await button(page, "Undo").click();
  await expectUndone(page);

  await button(page, "Start over").click();
  await salary(page).pressSequentially("12");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("State you work in")).toBeFocused();
  await expect(cleared(page)).toBeVisible();
  await picture(page, "5-half-typed");
  await page.keyboard.press("Tab");
  await expect(button(page, "Undo")).toBeFocused();
  await page.keyboard.press("Enter");
  await expectUndone(page);
  expect(await saved(page)).toBe(before);

  await button(page, "Start over").click();
  await salary(page).fill("90000");
  await expect(button(page, "Undo")).toHaveCount(0);
  await expect(cleared(page)).toHaveCount(0);
  await expect(page.locator("#money-flow-title")).toContainText("you’d keep");
});

test("choosing only a state doesn't end the undo", async ({ page }) => {
  await enter(page);
  const before = await saved(page);
  await button(page, "Start over").click();
  await page.getByLabel("State you work in").selectOption("TX");
  await button(page, "Undo").click();
  await expectUndone(page);
  await expect(answers(page).nth(1)).toContainText("California");
  expect(await saved(page)).toBe(before);
});

/** Adds a filing status and nothing else, which is saved without a job. */
const pasteFiling = async (page: Page) => {
  await button(page, "Fill in from a paystub or offer letter").click();
  const dialog = page.getByRole("dialog");
  // Read only from what looks like a paystub.
  await dialog
    .getByLabel("Or paste its text")
    .fill("Pay period 03/01/2027 - 03/14/2027\nPay date 03/19/2027\nFederal filing status: Single");
  await button(page, "Read this text").click();
  await dialog.getByRole("checkbox", { name: "How you file taxes" }).check();
  await dialog.getByRole("button", { name: /^Add 1 value$/ }).click();
  await expect(dialog).toHaveCount(0);
};

test("undo goes when something is saved without a job", async ({ page }) => {
  await enter(page);
  await button(page, "Start over").click();
  await pasteFiling(page);
  await expect(button(page, "Undo")).toHaveCount(0);
  await expect(cleared(page)).toHaveCount(0);
});

test("undo goes once it's used, with nothing but a filing status", async ({ page }) => {
  await page.goto("/");
  await pasteFiling(page);
  const before = await saved(page);
  await button(page, "Start over").click();
  expect(await saved(page)).toBeNull();
  await button(page, "Undo").click();
  await expect(cleared(page)).toHaveCount(0);
  await expect(button(page, "Start over")).toBeVisible();
  expect(await saved(page)).toBe(before);
});

test("it fits on a narrow phone, and works with questions open", async ({ page }) => {
  await enter(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await part(page, "salary").click();
  await expect(page.locator(".editor")).toBeVisible();
  await button(page, "Start over").click();
  await expect(page.locator(".editor")).toHaveCount(0);
  await expect(cleared(page)).toBeFocused();
  await button(page, "Undo").click();
  // The questions come back too, with focus in them.
  await expect(page.locator("#editor-title")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(answers(page).first()).toContainText("$150,000");
  await page.evaluate(() => scrollTo(0, 0));
  await expectAccessible(page);
  await picture(page, "narrow");
});

test("it waits until they go past the first two answers", async ({ page }) => {
  await page.goto("/");
  await salary(page).fill("150000");
  await page.getByLabel("State you work in").selectOption("CA");
  await expect(button(page, "Start over")).toHaveCount(0);
  await page.reload();
  await expect(button(page, "Start over")).toBeVisible();
});

test("a salary alone can be started over on the next visit", async ({ page }) => {
  await page.goto("/");
  await salary(page).fill("150000");
  await expect(button(page, "Start over")).toHaveCount(0);
  await page.reload();
  await button(page, "Start over").click();
  await expect(sample(page)).toBeVisible();
  await button(page, "Undo").click();
  await expect(salary(page)).toHaveValue("150,000");
  await expect(button(page, "Start over")).toBeVisible();
});

test("a refresh after starting over leaves nothing behind", async ({ page }) => {
  await enter(page);
  await button(page, "Start over").click();
  await page.reload();
  await expect(sample(page)).toBeVisible();
  await expect(button(page, "Undo")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("undo never replaces what another tab has entered since", async ({ page, context }) => {
  await enter(page);
  await button(page, "Start over").click();
  await expect(button(page, "Undo")).toBeVisible();
  const other = await context.newPage();
  await other.goto("/");
  await salary(other).fill("90000");
  await expect(button(page, "Undo")).toHaveCount(0);
  await expect(salary(page)).toHaveValue("90,000");
});
