import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { begin } from "./begin";

// Serve the actual device build with either HTML response and stand in for both Worker calls.
for (const paired of [false, true]) {
  test(`device build with pairing ${paired} keeps manual entry available`, async ({ page }) => {
    const calls: unknown[] = [];
    const html = readFileSync("dist-device/index.html", "utf8");
    await page.route("**/*", (route) => {
      const request = route.request();
      const { pathname, search } = new URL(request.url());
      if (pathname === "/")
        return route.fulfill({
          contentType: "text/html",
          body: paired ? html.replace("<head>", '<head><meta name="paired">') : html,
        });
      if (/^\/assets\/[\w.-]+$/.test(pathname))
        return route.fulfill({ path: `dist-device${pathname}` });
      if (!pathname.startsWith("/local/")) return route.abort();
      calls.push([request.method(), pathname + search, request.postDataJSON()]);
      const company = { symbol: "EXMP", name: "Example Corp", mic: "XNAS", exchange: "NASDAQ" };
      if (pathname === "/local/companies") return route.fulfill({ json: { companies: [company] } });
      return route.fulfill({ json: { price: 80, date: "2026-12-31" } });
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
    if (paired) {
      await lookup.click();
      await page.getByLabel("Company name or ticker").fill("Example");
      await page.getByRole("button", { name: "Search", exact: true }).click();
      await page.getByRole("button", { name: /^Example Corp/ }).click();
      await expect(price).toHaveValue("80");
      await page.getByRole("button", { name: /Update price/ }).click();
      await expect
        .poll(() => calls)
        .toEqual([
          ["POST", "/local/companies", { search: "Example" }],
          ["POST", "/local/price", { symbol: "EXMP", mic: "XNAS" }],
          ["POST", "/local/price", { symbol: "EXMP", mic: "XNAS" }],
        ]);
    } else {
      await expect(lookup).toHaveCount(0);
      await expect(price).toHaveValue("50");
    }
    await price.fill("55");
    await page.keyboard.press("Tab");
    await expect(price).toHaveValue("55");
  });
}
