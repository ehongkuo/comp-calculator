import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// "Start over" and its undo, on the built site. Every number is made up.

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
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
  await button(page, "Done").click();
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

test("half a new number doesn't end the undo, and a whole one does", async ({ page }) => {
  await enter(page);
  await button(page, "Start over").click();
  await salary(page).pressSequentially("12");
  await button(page, "Undo").click();
  await expect(answers(page).first()).toContainText("$150,000");
  await expect(sample(page)).toHaveCount(0);

  await button(page, "Start over").click();
  await salary(page).fill("90000");
  await expect(button(page, "Undo")).toHaveCount(0);
  await expect(page.locator("#money-flow-title")).toContainText("you’d keep");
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
