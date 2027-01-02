import { readFileSync } from "node:fs";
import { expect, type Locator, test } from "@playwright/test";
import worker from "../../src/lookup/device";
import { begin } from "./begin";

// Run real pairing and HTML delivery against the deployed build layout. Mock only the bindings and quotes.
const origin = "https://comp-calculator.sidequestapps.workers.dev";
async function calculator(paired: boolean | "pending") {
  const env = {
    ASSETS: { fetch: async () => new Response(readFileSync("dist-device/index.html", "utf8")) },
    TWELVE_DATA_KEY: "mock-credential",
    LOOKUP_LIMIT: { limit: async () => ({ success: true }) },
  };
  const approval = await worker.fetch(new Request(origin + "/?pair"), env);
  const cookie = approval.headers.get("Set-Cookie")?.split(";")[0] ?? "";
  const code = (await approval.text()).match(/[a-f0-9]{64}/)?.[0] ?? "";
  expect(code).toHaveLength(64);
  const page = await worker.fetch(
    new Request(origin, { headers: { cookie: paired ? cookie : "" } }),
    {
      ...env,
      LOOKUP_DEVICE_SHA256: paired === "pending" ? "" : code,
    },
  );
  expect(page.status).toBe(200);
  return page.text();
}

for (const paired of [false, true, "pending"] as const) {
  test(`device build with pairing ${paired} keeps manual entry available`, async ({ page }) => {
    const calls: unknown[] = [];
    const html = await calculator(paired);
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
    const capture = async (step: string, target: Locator) => {
      await expect(target).toBeVisible();
      await target.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `screenshots/device-lookup/${test.info().project.name}-${step}.png`,
        animations: "disabled",
      });
    };
    const setup = page.getByRole("link", { name: "Check stock lookup setup" });
    if (paired === true) {
      await expect(setup).toHaveCount(0);
      await capture("1-paired", lookup);
      await lookup.click();
      await page.getByLabel("Company name or ticker").fill("Example");
      await page.getByRole("button", { name: "Search", exact: true }).click();
      const match = page.getByRole("button", { name: /^Example Corp/ });
      await capture("2-matches", match);
      await match.click();
      await expect(price).toHaveValue("80");
      const update = page.getByRole("button", { name: /Update price/ });
      await capture("3-filled", update);
      await update.click();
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
      if (paired === "pending") {
        await capture("4-setup", price);
        // Older base Workers omit the setup marker. The Worker unit test requires it on this PR.
        if (html.includes('<meta name="lookup-setup">'))
          await expect(setup).toHaveAttribute("href", "/?pair");
        else await expect(setup).toHaveCount(0);
      } else {
        await expect(setup).toHaveCount(0);
        await capture("0-unpaired", price);
      }
      expect(calls).toEqual([]);
    }
    await price.fill("55");
    await page.keyboard.press("Tab");
    await expect(price).toHaveValue("55");
  });
}
