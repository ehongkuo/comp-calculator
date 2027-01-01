import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { openCell } from "./cells";

// The rates and official pages behind a result, on the built site. Every number is made up.

const rates = (page: Page) =>
  page.locator("details", { hasText: "Tax rates and official sources" });
const tax = (page: Page, name: string) => rates(page).getByRole("region", { name });
const dollars = (text: string) => Number(text.replace("−", "-").replace(/[^\d-]/g, ""));

const open = async (page: Page, state: string) => {
  await page.goto("/");
  await page.getByLabel("Yearly salary").fill("150000");
  await page.getByLabel("State you work in").selectOption(state);
  await rates(page).locator("summary").click();
  // They load now, not with the page.
  await expect(tax(page, "Payroll taxes")).toBeVisible();
};

test("one tap from a result shows the rates of each tax, and links to the official pages", async ({
  page,
}) => {
  await open(page, "NY");
  await page.getByRole("button", { name: "Yearly", exact: true }).click();
  await openCell(page, "taxes");
  for (const [name, part] of [
    ["Federal income tax", "federal"],
    ["New York income tax", "state"],
    ["New York City tax", "city"],
    ["Payroll taxes", "payroll"],
  ] as const) {
    const amounts = (await tax(page, name).locator("td").allTextContents()).map(dollars);
    const total = amounts.pop() ?? Number.NaN;
    expect(
      amounts.reduce((n, v) => n + v, 0),
      name,
    ).toBe(total);
    // The flow rounds to $100.
    const inFlow = await page.locator(`[data-part="${part}"] small`).first().textContent();
    expect(Math.abs(dollars(inFlow?.match(/\$[\d,]+/)?.[0] ?? "") - total), name).toBeLessThan(101);
    const links = tax(page, name).getByRole("link");
    expect(await links.count(), name).toBeGreaterThan(0);
    for (const link of await links.all()) {
      await expect(link).toHaveAttribute("href", /^https:\/\//);
      await expect(link).toHaveAttribute("rel", "noreferrer");
      expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(43.9);
    }
  }
  await rates(page).screenshot({
    path: `screenshots/rates-open-${page.viewportSize()?.width}px.png`,
  });
  const sideways = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  expect(await sideways()).toBe(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.setViewportSize({ width: 320, height: 640 });
  // The picture is redrawn for its new width a frame after the window changes.
  await expect.poll(sideways).toBe(0);
});

test("the headline says which taxes take the rest of the next $1,000", async ({ page }) => {
  await open(page, "CA");
  const kept = dollars(
    (await page.locator("#money-flow-title").textContent())?.match(/\$\d+/)?.[0] ?? "",
  );
  const text = await page.locator(".flow-story p").textContent();
  const [other = 0, ...taxes] = [...(text ?? "").matchAll(/\$(\d+)/g)].map((m) => Number(m[1]));
  expect(kept + other).toBe(1000);
  expect(taxes.reduce((n, v) => n + v, 0)).toBe(other);
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `screenshots/rates-headline-${page.viewportSize()?.width}px.png` });
});

test("they load only when opened, and losing the connection says so", async ({ page, context }) => {
  const scripts: string[] = [];
  page.on("request", (r) => scripts.push(r.url()));
  await page.goto("/");
  await page.getByLabel("Yearly salary").fill("150000");
  await page.waitForLoadState("networkidle");
  expect(scripts.filter((url) => url.includes("/Rates-"))).toEqual([]);
  await context.setOffline(true);
  const summary = rates(page).locator("summary");
  await summary.click();
  await expect(rates(page).getByText("That didn’t load.")).toBeVisible();
  await context.setOffline(false);
  await summary.click();
  await summary.click();
  await expect(tax(page, "Payroll taxes")).toBeVisible();
  await expect(rates(page).getByText("That didn’t load.")).toHaveCount(0);
});

test("a slow load says so, and doesn't push away what they've moved on to", async ({ page }) => {
  let arrive = () => {};
  const arrived = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  await page.route("**/Rates-*.js", async (route) => {
    await arrived;
    await route.continue();
  });
  await page.goto("/");
  await page.getByLabel("Yearly salary").fill("150000");
  await page.getByLabel("State you work in").selectOption("CA");
  await rates(page).locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(rates(page).getByRole("status")).toHaveText("Loading the rates…");
  await rates(page).screenshot({
    path: `screenshots/rates-loading-${page.viewportSize()?.width}px.png`,
  });
  await page.keyboard.press("Tab");
  const next = page.locator("summary", { hasText: "See these numbers as a table" });
  await expect(next).toBeFocused();
  const before = (await next.boundingBox())?.y ?? Number.NaN;
  arrive();
  await expect(tax(page, "Payroll taxes")).toBeAttached();
  await expect(rates(page).getByRole("status")).toHaveText("");
  await expect(next).toBeFocused();
  await expect(next).toBeInViewport({ ratio: 1 });
  // Long enough for the browser's own scroll adjustments, which mustn't add to ours.
  await page.waitForTimeout(300);
  expect(Math.abs(((await next.boundingBox())?.y ?? Number.NaN) - before)).toBeLessThan(2);
});
