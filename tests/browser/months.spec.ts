import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { begin } from "./begin";

// The year month by month, on the built site. Every number is made up.

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 600;
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** Shows what else could be added. It says "Add something else" when there's no pay left above it. */
const more = (page: Page) => page.locator("[data-more]");
/** Finishes the open group of questions, as in "Done with stock". */
const doneButton = (page: Page) =>
  page.locator(".editor").getByRole("button", { name: /^(Done with |Close$)/ });
const title = (page: Page) => page.locator("#money-flow-title");
const dollars = (text = "") => Number(text.replace(/[^\d]/g, "")) * (text.includes("−") ? -1 : 1);

const enter = async (page: Page, salary = "180000") => {
  await page.goto("/");
  await begin(page, salary, "CA");
};
const add = async (page: Page, id: string, label: string, value: string) => {
  const offered = page.locator(`[data-add="${id}"]`).first();
  if (!(await offered.isVisible())) await more(page).click();
  await offered.click();
  await page.getByLabel(label).first().fill(value);
  await doneButton(page).click();
};
const withStockAndBonus = async (page: Page) => {
  await enter(page);
  await add(page, "stock", "Stock grant, total over 4 years", "200000");
  await add(page, "bonus", "Yearly bonus", "10");
};
const pick = async (page: Page, name: string) => {
  if (!isPhone(page))
    return page.getByRole("button", { name: new RegExp(`^${name.slice(0, 3)}:`) }).click();
  const at = page.getByRole("group", { name: "Month", exact: true });
  while (!(await at.textContent())?.includes(name)) await button(page, "Next month").click();
};
async function expectSound(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
  const small = await page.locator(".money-flow :is(button, input, summary)").evaluateAll((all) =>
    all.flatMap((e) => {
      const { width, height } = e.getBoundingClientRect();
      return width >= 43.9 && height >= 43.9 ? [] : [`${e.textContent} ${width}x${height}`];
    }),
  );
  expect(small, "targets under 44px").toEqual([]);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

test("says what a normal month brings, which bring more, and adds up to the year", async ({
  page,
}) => {
  await withStockAndBonus(page);
  await button(page, "Each month").click();
  await expect(title(page)).toHaveText(/^A normal month brings \$[\d,]+ in cash$/);
  await expect(page.locator(".flow-story p")).toHaveText(
    /^March brings \$[\d,]+ more.*Stock arrives in December\.$/,
  );
  await page.getByText("See these numbers as a table").click();
  const rows = await page
    .locator(".month-table tbody tr")
    .evaluateAll((all) => all.map((r) => [...r.children].map((c) => c.textContent ?? "")));
  expect(rows).toHaveLength(14);
  const [cash, stock] = [1, 2].map((i) => rows.map((r) => (r[i] ? dollars(r[i]) : 0)));
  const sum = (values: number[] = []) => values.slice(0, 13).reduce((n, v) => n + v, 0);
  expect(sum(cash)).toBe(cash?.at(-1));
  expect(sum(stock)).toBe(stock?.at(-1));
  expect(stock?.at(-1)).toBe(50000);

  // The normal month's amount is the one in the flow.
  const totals = page.locator(".flow-totals");
  await expect(totals).toContainText("in January");
  const said = (await title(page).textContent())?.match(/\$[\d,]+/)?.[0] ?? "none";
  await expect(totals).toContainText(said);
  await pick(page, "December");
  await expect(totals).toContainText("in December");
  await expect(page.locator('[data-part="vesting"]')).toContainText("$50,000");
  await expect(page.locator('[data-part="bonus"]')).toHaveCount(0);
  await expectSound(page);
  await page.screenshot({
    path: `screenshots/months-${page.viewportSize()?.width}px.png`,
    fullPage: true,
  });
});

test("the month chart explains the January guess and lets you replace it", async ({ page }) => {
  await withStockAndBonus(page);
  await button(page, "Each month").click();
  const chart = page.getByRole("region", { name: "Each month" });
  await expect(chart.getByText("We assume the job starts in January.")).toBeVisible();
  await chart.getByRole("button", { name: "Set start date" }).click();
  await page.getByLabel("Date this job starts", { exact: true }).fill("2026-09-01");
  await doneButton(page).click();
  await expect(chart).toBeVisible();
  await expect(chart).not.toContainText("We assume the job starts in January.");
  await expect(page.getByText("Sep 1, 2026 to Aug 31, 2027.")).toBeVisible();
});

test("the month of the bonus and when stock arrives are guesses until they answer", async ({
  page,
}) => {
  await withStockAndBonus(page);
  const topic = (id: string) => page.locator(`[data-topic="${id}"]`);
  await expect(topic("bonus")).toHaveCount(0);
  await button(page, "Each month").click();
  await expect(topic("start")).toBeVisible();
  await topic("bonus").click();
  await page.getByRole("radio", { name: "Jun" }).check();
  await doneButton(page).click();
  await expect(topic("bonus")).toHaveCount(0);
  await expect(page.locator(".flow-story p")).toContainText("June brings");
  await topic("stockDates").click();
  await page.getByRole("radio", { name: "Every 6 months" }).check();
  await expect(topic("stockDates")).toHaveCount(1);
  await page.getByRole("radio", { name: "None" }).check();
  await expectSound(page);
  await doneButton(page).click();
  await expect(topic("stockDates")).toHaveCount(0);
  await expect(page.locator(".flow-story p")).toContainText("Stock arrives in June and December.");
  // Both can be changed again, and are still there after a reload.
  await page.reload();
  await expect(page.locator(".answers")).toContainText("10% in June");
  await page.locator('[data-edit="stockDates"]').click();
  await expect(page.getByRole("radio", { name: "Every 6 months" })).toBeChecked();
});

test("the stock questions set the cliff, and the 12 months follow", async ({ page }) => {
  await enter(page);
  await page.locator('[data-add="stock"]').first().click();
  await page.getByLabel("Stock grant, total over 4 years", { exact: true }).fill("200000");
  const often = page.getByRole("group", { name: "How often it arrives (vests)" });
  const wait = page.getByRole("group", { name: "Wait before the first stock (cliff)" });
  await expect(wait).toContainText("We’ll assume 1 year.");
  await often.getByRole("radio", { name: "Every 3 months" }).check();
  await wait.getByRole("radio", { name: "6 months" }).check();
  await expectSound(page);
  await page.locator(".editor .field-hint").last().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `screenshots/cliff-${page.viewportSize()?.width}px.png` });
  await doneButton(page).click();
  await button(page, "Each month").click();
  const story = page.locator(".flow-story p");
  await expect(story).toContainText("Stock arrives in June, September, and December.");
  await pick(page, "June");
  await expect(page.locator('[data-part="vesting"]').first()).toContainText("$25,000");
  // Once a year has no cliff to ask about, and the answer is still there after.
  await page.locator('[data-edit="stock"]').click();
  await often.getByRole("radio", { name: "Once a year" }).check();
  await expect(wait).toHaveCount(0);
  await often.getByRole("radio", { name: "Every 6 months" }).check();
  await expect(wait.getByRole("radio", { name: "None" })).toBeChecked();
  await often.getByRole("radio", { name: "Every month" }).check();
  await expect(wait.getByRole("radio", { name: "6 months" })).toBeChecked();
});

test("with shares, how often and the cliff take turns, so four questions show at once", async ({
  page,
}) => {
  await enter(page);
  await page.locator('[data-add="stock"]').first().click();
  await page.getByRole("radio", { name: "Shares", exact: true }).check();
  await page.getByLabel("Stock grant, total over 4 years", { exact: true }).fill("4000");
  await page.getByLabel("Share price today").fill("50");
  const often = page.getByRole("group", { name: "How often it arrives (vests)" });
  const wait = page.getByRole("group", { name: "Wait before the first stock (cliff)" });
  await often.getByRole("radio", { name: "Every month" }).check();
  await expect(wait).toHaveCount(0);
  await button(page, "Change the first wait (cliff)").press("Enter");
  await expect(often).toHaveCount(0);
  await expect(wait.getByRole("radio", { name: "Not sure" })).toBeFocused();
  await wait.getByRole("radio", { name: "6 months" }).check();
  await expectSound(page);
  await page.screenshot({ path: `screenshots/cliff-shares-${page.viewportSize()?.width}px.png` });
  await button(page, "Change how often it arrives").press("Enter");
  await expect(often.getByRole("radio", { name: "Every month" })).toBeFocused();
  await expect(wait).toHaveCount(0);
  await doneButton(page).click();
  await button(page, "Each month").click();
  await expect(page.locator(".flow-story p")).toContainText("Stock arrives in 7 months.");
});

test("a view that can't load says so, and one that loads slowly never replaces a later choice", async ({
  page,
}) => {
  const VIEW = /\/monthView-[^/]*\.js$/;
  await page.route(VIEW, (route) => route.abort());
  await withStockAndBonus(page);
  await button(page, "Each month").click();
  await expect(page.getByText("That didn’t load.")).toBeVisible();
  await expect(button(page, "Average month")).toHaveAttribute("aria-pressed", "true");
  await page.unroute(VIEW);
  let release = () => {};
  const held = new Promise<void>((go) => {
    release = go;
  });
  await page.route(VIEW, async (route) => {
    await held;
    await route.continue();
  });
  await button(page, "Each month").click();
  await button(page, "Yearly").click();
  const loaded = page.waitForResponse(VIEW);
  release();
  await (await loaded).finished();
  await page.waitForTimeout(200);
  await expect(button(page, "Yearly")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Each month").click();
  await expect(title(page)).toHaveText(/^A normal month/);
});

const tallestIn = (page: Page) => (kind: string) =>
  page
    .locator(`.flow-months div [data-kind="${kind}"]`)
    .evaluateAll((all) => Math.max(...all.map((e) => e.getBoundingClientRect().height)));

test("typing a lower share price shrinks stock and holds cash still, like the slider", async ({
  page,
}) => {
  await withStockAndBonus(page);
  await button(page, "Each month").click();
  const tallest = tallestIn(page);
  const type = async (today: string, granted: string) => {
    await page.getByRole("button", { name: /Edit share price$/ }).click();
    await page.getByLabel("Share price today").fill(today);
    await page.getByLabel("Share price when it was granted").fill(granted);
    await doneButton(page).click();
  };
  await type("50", "50");
  const [cash, stock] = [await tallest("cash"), await tallest("stock")];
  await type("20", "50");
  // $20 is 60% less than $50.
  await expect.poll(() => tallest("stock")).toBeLessThan(stock * 0.42);
  expect(await tallest("stock")).toBeGreaterThan(stock * 0.38);
  expect(Math.abs((await tallest("cash")) - cash)).toBeLessThan(2);
});

test("as the share price falls, stock shrinks and cash holds still", async ({ page }) => {
  await withStockAndBonus(page);
  await button(page, "Each month").click();
  const tallest = tallestIn(page);
  const [cash, stock] = [await tallest("cash"), await tallest("stock")];
  const slider = page.getByRole("slider");
  for (let i = 0; i < 40; i++) await slider.press("ArrowLeft");
  await expect.poll(() => tallest("stock")).toBeLessThan(stock * 0.7);
  expect(Math.abs((await tallest("cash")) - cash)).toBeLessThan(2);
});

test("isn't offered when every month is the same", async ({ page }) => {
  await enter(page, "120000");
  await expect(button(page, "Average month")).toBeVisible();
  await expect(button(page, "Each month")).toHaveCount(0);
});
