import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// Uses the unbuilt app, where the page's own storage code can be called directly. home.spec.ts covers typing, refreshing
// and clearing on the built site.
test.use({ baseURL: "http://127.0.0.1:4318" });

const STORE = "/src/storage/usePay.ts";
const KEY = "comp-calculator";

/** Saves a made-up salary and state through the app's own code. */
const enterPay = (page: Page) =>
  page.evaluate(async (path) => {
    const { payStore } = (await import(path)) as typeof import("../../src/storage/usePay");
    payStore.update((record) => ({
      ...record,
      jobs: [
        {
          id: "job-1",
          type: { value: "offer", source: "assumed" },
          start: null,
          places: [
            {
              state: { value: "CA", source: "typed" },
              taxRatePercent: null,
              home: null,
              livesInNewYorkCity: null,
              start: null,
            },
          ],
          sharePrice: null,
          pay: [
            {
              kind: "salary",
              id: "salary-1",
              yearly: { value: 180000, source: "document" },
              start: null,
            },
          ],
        },
      ],
    }));
  }, STORE);

const readPay = (page: Page) =>
  page.evaluate(async (path) => {
    const { payStore } = (await import(path)) as typeof import("../../src/storage/usePay");
    return payStore.get();
  }, STORE);

const clearButton = (page: Page) => page.getByRole("button", { name: "Clear my data" });

const picture = (page: Page, name: string) =>
  page.screenshot({ path: `screenshots/saved-data-${name}-${page.viewportSize()?.width}px.png` });

test("a refresh keeps the data, and clearing removes it", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(clearButton(page)).toHaveCount(0);

  await enterPay(page);
  await expect(clearButton(page)).toBeVisible();
  const before = await readPay(page);

  await page.reload();
  await expect(clearButton(page)).toBeVisible();
  expect(await readPay(page)).toEqual(before);
  expect(before.record.jobs[0]?.pay[0]).toMatchObject({
    yearly: { value: 180000, source: "document" },
  });
  await picture(page, "saved");

  // By keyboard, changing their mind once.
  await clearButton(page).press("Enter");
  await expect(page.getByText("Clear everything you entered?")).toBeFocused();
  await picture(page, "asking");
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.getByRole("button", { name: "Keep it" }).press("Enter");
  await expect(clearButton(page)).toBeFocused();
  expect(await readPay(page)).toEqual(before);

  await clearButton(page).press("Enter");
  await page.getByRole("button", { name: "Yes, clear it" }).press("Enter");
  await expect(page.getByText("Your data is cleared.")).toBeFocused();
  await picture(page, "cleared");
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  await page.reload();
  expect((await readPay(page)).hasData).toBe(false);
});

test("a change in one tab shows in another", async ({ page, context }) => {
  const other = await context.newPage();
  await page.goto("/");
  await other.goto("/");
  await enterPay(page);
  await expect(clearButton(other)).toBeVisible();
  await page.evaluate(() => localStorage.clear());
  await expect(clearButton(other)).toHaveCount(0);
});

test("says so when saved data can't be read, and leaves it alone", async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, "{damaged"), KEY);
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("left it as it was");
  await enterPay(page);
  await picture(page, "damaged");
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe("{damaged");
});

test("still opens when the browser blocks storage", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Blocked", "SecurityError");
      },
    }),
  );
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("isn’t letting us save");
  await enterPay(page);
  expect((await readPay(page)).record.jobs).toHaveLength(1);
});
