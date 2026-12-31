import { rmSync, writeFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// The share price lookup, which only the app run locally has. fakePrices.mjs stands in for Twelve Data, and every
// company and number is made up.

const LOCAL = "http://127.0.0.1:4318/";
const FAKE = "http://127.0.0.1:4319/asked";
const SEARCH = "Or find it by company name or ticker";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const today = (page: Page) => page.getByLabel("Share price today", { exact: true });
const picture = (page: Page, name: string) =>
  page.screenshot({ path: `screenshots/share-price-${name}-${page.viewportSize()?.width}px.png` });
const jobIn = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("comp-calculator") ?? "{}").jobs?.[0]);
const lookups = (page: Page) => {
  const sent: string[] = [];
  page.on("request", (r) => {
    const { pathname, search } = new URL(r.url());
    if (pathname.startsWith("/local/")) sent.push(pathname + search);
  });
  return sent;
};
const checkAccess = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
};

/** A salary and a grant of 1,000 shares at $40. */
const enter = async (page: Page) => {
  await page.goto(LOCAL);
  await page.getByLabel("Yearly salary").fill("180000");
  await page.getByLabel("State you work in").selectOption("CA");
  await button(page, "Add stock").click();
  await page.getByRole("radio", { name: "Shares", exact: true }).check({ force: true });
  await page.getByLabel("Stock grant, total over 4 years", { exact: true }).fill("1000");
};

test("choosing a company fills in its latest price and date, and the flow follows", async ({
  page,
}) => {
  const sent = lookups(page);
  const answers: Promise<string>[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/local/")) answers.push(r.text());
  });
  await enter(page);
  await today(page).fill("40");
  const vesting = page.locator('[data-part="vesting"]');
  await expect(vesting).toContainText("$830");

  await page.getByLabel(SEARCH).pressSequentially("example", { delay: 50 });
  const found = page.getByRole("list", { name: "Companies found" }).getByRole("button");
  await expect(found).toHaveText([
    "Example Robotics, Inc. EXMPL",
    "Example Foods Corporation EXFDS",
  ]);
  // One search for all that typing.
  expect(sent).toEqual(["/local/companies?search=example"]);
  await found.first().scrollIntoViewIfNeeded();
  await picture(page, "search");
  await checkAccess(page);

  await found.first().press("Enter");
  await expect(today(page)).toHaveValue("62.5");
  await expect(page.getByText("Updated. EXMPL price from Dec 30, 2026.")).toBeVisible();
  await expect(page.getByText("Example Robotics, Inc. (EXMPL)")).toBeFocused();
  // 250 shares a year at $62.50, by month.
  await expect(vesting).toContainText("$1,300");
  await picture(page, "filled");
  await checkAccess(page);
  expect(await jobIn(page)).toMatchObject({
    sharePrice: { value: 62.5, source: "typed" },
    company: { symbol: "EXMPL", latest: { price: 62.5, on: "2026-12-30" } },
  });

  // It can still be typed over, and then the date isn't its date.
  await today(page).fill("70");
  await expect(page.getByText("Price from Dec 30, 2026")).toHaveCount(0);
  await expect(today(page)).toHaveValue("70");
  expect((await jobIn(page)).sharePrice.value).toBe(70);

  // The page never gets the key, and nothing about pay goes out.
  expect((await Promise.all(answers)).join()).not.toContain("made-up-key");
  expect(sent.slice(1)).toEqual(["/local/price?symbol=EXMPL&market=XNGS"]);
  for (const asked of await (await page.request.get(FAKE)).json())
    expect(asked).toMatch(
      /^\/(symbol_search\?symbol=[a-z+]+&outputsize=120&show_plan=true|quote\?symbol=EX(MPL|FDS)&mic_code=XNGS)$/,
    );
});

test("coming back sends nothing until Update price is pressed", async ({ page }) => {
  const sent = lookups(page);
  await enter(page);
  await today(page).fill("40");
  await button(page, "Done").click();
  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("comp-calculator") ?? "{}");
    saved.jobs[0].company = {
      name: "Example Robotics, Inc.",
      symbol: "EXMPL",
      market: "XNGS",
      latest: { price: 40, on: "2026-12-01" },
    };
    localStorage.setItem("comp-calculator", JSON.stringify(saved));
  });
  await page.reload();
  const update = button(page, "Update price of Example Robotics, Inc.");
  await expect(page.getByText("Price from Dec 1, 2026")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(sent).toEqual([]);

  await update.click();
  await expect(page.getByText("Price from Dec 30, 2026")).toBeVisible();
  await expect(page.locator(".flow-price output")).toContainText("$62.50");
  await expect(update).toBeFocused();
  expect(sent).toEqual(["/local/price?symbol=EXMPL&market=XNGS"]);
  await update.scrollIntoViewIfNeeded();
  await picture(page, "return");
  await checkAccess(page);
});

test("when the lookup finds nothing or fails, the price can still be typed", async ({ page }) => {
  await enter(page);
  const search = page.getByLabel(SEARCH);
  await search.fill("nobody");
  await expect(page.getByText("No US company found.")).toBeVisible();
  await search.fill("too many");
  await expect(page.getByText("That’s all the free lookups for now.")).toBeVisible();
  await search.fill("foods");
  await page.getByRole("button", { name: "Example Foods Corporation" }).click();
  await expect(page.getByText("There’s no price for that company.")).toBeVisible();
  await page.route("**/local/**", (route) => route.abort());
  await search.fill("robotics");
  await expect(page.getByText("The lookup didn’t work.")).toBeVisible();
  await today(page).fill("40");
  await button(page, "Done").click();
  expect((await jobIn(page)).sharePrice.value).toBe(40);
  expect((await jobIn(page)).company).toBeNull();
});

test("a price typed while the lookup is on its way stays", async ({ page }) => {
  await enter(page);
  await page.getByLabel(SEARCH).fill("robotics");
  await page.getByRole("button", { name: "Example Robotics, Inc." }).click();
  await today(page).fill("55");
  await page.waitForTimeout(800);
  await expect(today(page)).toHaveValue("55");
  expect((await jobIn(page)).sharePrice.value).toBe(55);
});

test("the settings file with the key can't be opened from the page", async ({ page }) => {
  // One like it, which git ignores too, so the real one isn't touched.
  const file = `.env.made-up-${test.info().project.name}`;
  writeFileSync(file, "TWELVE_DATA_KEY=another-made-up-key");
  try {
    for (const path of [file, `${file}?raw`, `${file}?import&raw`, `@fs${process.cwd()}/${file}`]) {
      const response = await page.request.get(LOCAL + path);
      expect(response.status(), path).toBe(403);
      expect(await response.text()).not.toContain("another-made-up-key");
    }
  } finally {
    rmSync(file);
  }
  // Other sites and other tools get nothing either.
  expect((await page.request.get(`${LOCAL}local/companies?search=example`)).status()).toBe(403);
});
