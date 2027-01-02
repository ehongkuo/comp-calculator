import { readFileSync } from "node:fs";
import { expect, type Locator, test } from "@playwright/test";
import worker from "../../src/lookup/device";
import { begin } from "./begin";

// Use the production Worker with no cookie and fictional data.
test("public stock lookup keeps manual entry available", async ({ page }) => {
  const origin = "https://comp-calculator.sidequestapps.workers.dev";
  const env = {
    ASSETS: { fetch: async () => new Response(readFileSync("dist-device/index.html", "utf8")) },
    TWELVE_DATA_KEY: "mock-credential",
    LOOKUP_LIMIT: { limit: async () => ({ success: true }) },
  };
  const response = await worker.fetch(new Request(origin), env);
  expect(response.status).toBe(200);
  const html = await response.text();
  const calls: unknown[] = [];
  let quote = 80;
  await page.route("**/*", (route) => {
    const request = route.request();
    const { pathname, search } = new URL(request.url());
    if (pathname === "/")
      return route.fulfill({
        contentType: "text/html",
        body: html,
      });
    if (/^\/assets\/[\w.-]+$/.test(pathname))
      return route.fulfill({ path: `dist-device${pathname}` });
    if (!pathname.startsWith("/local/")) return route.abort();
    calls.push([request.method(), pathname + search, request.postDataJSON()]);
    const company = { symbol: "EXMP", name: "Example Corp", mic: "XNAS", exchange: "NASDAQ" };
    if (pathname === "/local/companies") return route.fulfill({ json: { companies: [company] } });
    return route.fulfill({ json: { price: quote, date: "2026-12-31" } });
  });
  await page.goto("/");
  await begin(page);
  await page.getByRole("button", { name: "Add stock" }).click();
  await page.getByRole("radio", { name: "Shares", exact: true }).check({ force: true });
  await page.getByLabel("Stock grant, total over 4 years", { exact: true }).fill("1000");
  const price = page.getByLabel("Share price today", { exact: true });
  await price.fill("50");
  await page.keyboard.press("Tab");
  const lookup = page.getByRole("button", { name: "Look up the price" });
  expect(calls).toEqual([]);
  const capture = async (step: string, target: Locator) => {
    await expect(target).toBeVisible();
    await target.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `screenshots/device-lookup/${test.info().project.name}-${step}.png`,
      animations: "disabled",
    });
  };
  try {
    await expect(lookup).toBeVisible();
  } finally {
    // Preserve a before image even when the old build hides lookup.
    await capture("1-picker", price);
  }
  await lookup.click();
  await page.getByLabel("Company name or ticker").fill("Example");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const match = page.getByRole("button", { name: /^Example Corp/ });
  await capture("2-matches", match);
  await match.click();
  await expect(price).toHaveValue("80");
  const update = page.getByRole("button", { name: /Update price/ });
  await capture("3-filled", update);
  // Wait for the refreshed field to render before replacing its value by hand.
  quote = 82;
  await update.click();
  await expect(price).toHaveValue("82");
  await expect
    .poll(() => calls)
    .toEqual([
      ["POST", "/local/companies", { search: "Example" }],
      ["POST", "/local/price", { symbol: "EXMP", mic: "XNAS" }],
      ["POST", "/local/price", { symbol: "EXMP", mic: "XNAS" }],
    ]);
  await price.fill("55");
  await page.keyboard.press("Tab");
  await expect(price).toHaveValue("55");
});
