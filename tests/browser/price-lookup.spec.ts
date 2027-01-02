import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type Route, test } from "@playwright/test";
import { type Answer, COMPANIES, PRICE } from "../../src/lookup/server";

// Looking up a share price, in the unbuilt app with a made-up key. These tests answer every lookup themselves, so nothing
// reaches Twelve Data. Every company and number is made up.

test.use({ baseURL: "http://127.0.0.1:4320" });

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const price = (page: Page) => page.getByLabel("Share price today", { exact: true });
const lookup = (page: Page) => page.locator("[data-lookup]");
const company = (page: Page) => page.getByLabel("Company name or ticker");
const status = (page: Page) => lookup(page).getByRole("status");
const EXAMPLE = { symbol: "EXMP", name: "Example Corp", exchange: "NASDAQ", mic: "XNAS" };
const OTHER = { symbol: "EXOT", name: "Example Other Holdings", exchange: "NYSE", mic: "XNYS" };

type Reply = Answer | ((route: Route) => Promise<void>);
/** Answers lookups, and notes each address asked for. */
const service = async (page: Page, replies: { companies?: Reply; price?: Reply } = {}) => {
  const asked: string[] = [];
  const found = {
    companies: { companies: [EXAMPLE, OTHER] },
    price: { price: 80, date: "2026-12-31" },
  };
  const now: { companies: Reply; price: Reply } = { ...found, ...replies };
  await page.route("**/local/**", (route) => {
    const { pathname, search } = new URL(route.request().url());
    asked.push(pathname + search);
    const reply = pathname === COMPANIES ? now.companies : now.price;
    return typeof reply === "function" ? reply(route) : route.fulfill({ json: reply });
  });
  return { asked, now };
};

/** A salary, a state and 1,000 shares at $50, with the questions about the price open. */
const withShares = async (page: Page) => {
  await page.goto("/");
  await page.getByLabel("Yearly salary").fill("150000");
  await page.getByLabel("State you work in").selectOption("CA");
  await button(page, "Add stock").click();
  await page.getByRole("radio", { name: "Shares", exact: true }).check({ force: true });
  await page.getByLabel("Stock grant, total over 4 years", { exact: true }).fill("1000");
  await price(page).fill("50");
  await page.keyboard.press("Tab");
};
const find = async (page: Page, search = "example") => {
  await button(page, "Look up the price").click();
  await expect(company(page)).toBeFocused();
  await page.keyboard.type(search);
  await page.keyboard.press("Enter");
};
const pick = (page: Page) => lookup(page).getByRole("button", { name: /^Example Corp/ });
const savedPrice = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage["comp-calculator"]).jobs[0].sharePrice?.value);
const stockShown = (page: Page) => page.locator('[data-part="vesting"]').first();

test("picking a company fills in its price and day, and the flow follows", async ({ page }) => {
  const { asked } = await service(page);
  await withShares(page);
  const before = await stockShown(page).textContent();
  await find(page);
  await expect(status(page)).toHaveText("2 matches. Pick one.");
  await expect(pick(page)).toBeInViewport({ ratio: 1 });
  // Fails if anything covers the last one.
  const last = lookup(page).getByRole("listitem").last().getByRole("button");
  const box = await last.boundingBox();
  const actions = await page.locator(".editor-actions").boundingBox();
  expect((box?.y ?? 1e9) + (box?.height ?? 0)).toBeLessThanOrEqual(actions?.y ?? 0);
  const shot = `-${page.viewportSize()?.width}px.png`;
  await page.screenshot({ path: `screenshots/lookup-matches${shot}` });
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);

  await pick(page).press("Enter");
  await expect(price(page)).toHaveValue("80");
  await expect(lookup(page)).toContainText(
    "Example Corp closed at $80.00 on December 31, 2026, from Twelve Data.",
  );
  await expect(button(page, "Update price for Example Corp")).toBeFocused();
  await expect(stockShown(page)).not.toHaveText(before ?? "");
  expect(await savedPrice(page)).toBe(80);
  await page.screenshot({ path: `screenshots/lookup-filled${shot}` });
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sideways).toBe(0);
  // Only the search and the company they picked were sent, and nothing until they asked.
  expect(asked).toEqual([`${COMPANIES}?search=example`, `${PRICE}?symbol=EXMP&mic=XNAS`]);

  // A price they type is theirs, so the day goes.
  await price(page).fill("62.5");
  await expect(lookup(page)).not.toContainText("closed at");
  expect(await savedPrice(page)).toBe(62.5);
});

test("the company is remembered, and nothing is sent until they update", async ({ page }) => {
  const { asked, now } = await service(page);
  await withShares(page);
  await find(page, "EXMP");
  await pick(page).click();
  await expect(price(page)).toHaveValue("80");
  await page.reload();
  asked.length = 0;
  now.price = { price: 90.5, date: "2027-01-04" };
  await page.locator("[data-type-price]").or(stockShown(page)).first().click();
  const update = button(page, "Update price for Example Corp");
  await expect(update).toBeVisible();
  await expect(lookup(page)).toContainText("December 31, 2026");
  expect(asked).toEqual([]);
  await update.click();
  await expect(price(page)).toHaveValue("90.5");
  await expect(lookup(page)).toContainText("$90.50 on January 4, 2027");
  expect(asked).toEqual([`${PRICE}?symbol=EXMP&mic=XNAS`]);

  const keys = () => page.evaluate(() => Object.keys(localStorage).sort());
  expect(await keys()).toEqual(["comp-calculator", "comp-calculator-company"]);
  await page.keyboard.press("Escape");
  await button(page, "Clear my data").click();
  await button(page, "Yes, clear it").click();
  await expect.poll(keys).toEqual([]);
});

test("typing still works when a lookup doesn't", async ({ page }) => {
  const { now } = await service(page, { companies: { companies: [] } });
  await withShares(page);
  await find(page);
  await expect(status(page)).toHaveText(/^No company found\./);
  for (const [trouble, says] of [
    ["limit", /all the lookups for now/],
    ["key", /didn’t accept the key/],
    ["down", /didn’t work/],
  ] as const) {
    now.companies = { trouble };
    await button(page, "Search").click();
    await expect(status(page)).toHaveText(says);
  }
  now.companies = (route) => route.fulfill({ status: 404, body: "null" });
  await button(page, "Search").click();
  await expect(status(page)).toHaveText(/didn’t work/);
  now.companies = (route) => route.abort();
  await button(page, "Search").click();
  await expect(status(page)).toHaveText(/didn’t work/);
  now.companies = { companies: [EXAMPLE] };
  now.price = { trouble: "none" };
  await button(page, "Search").click();
  await pick(page).click();
  await expect(status(page)).toHaveText(/^There’s no price for that company\./);
  await button(page, "Type the price instead").click();
  await expect(price(page)).toBeFocused();
  await expect(price(page)).toHaveValue("50");
  await price(page).fill("55");
  expect(await savedPrice(page)).toBe(55);
});

test("a lookup on its way never undoes what they do meanwhile", async ({ page }) => {
  let release = () => {};
  const slow = async (route: Route) => {
    await new Promise<void>((go) => {
      release = go;
    });
    await route.fulfill({ json: { price: 80, date: "2026-12-31" } }).catch(() => {});
  };
  const { asked } = await service(page, { price: slow });
  await withShares(page);
  await find(page);
  await pick(page).click();
  // Another answer changed while waiting stays, along with the new price.
  const grant = page.getByLabel("Stock grant, total over 4 years", { exact: true });
  await expect.poll(() => asked.length).toBe(2);
  await grant.fill("2000");
  release();
  await expect(price(page)).toHaveValue("80");
  await expect(grant).toBeFocused();
  const total = () =>
    page.evaluate(
      () =>
        JSON.parse(localStorage["comp-calculator"]).jobs[0].pay.find(
          (p: { kind: string }) => p.kind === "stockGrant",
        ).total.value.amount,
    );
  expect(await total()).toBe(2000);

  // Anything typed in the price wins, even when it's blank or can't be read.
  for (const typed of ["61", "", "61,5,"]) {
    const before = asked.length;
    await button(page, "Update price for Example Corp").click();
    await expect.poll(() => asked.length).toBe(before + 1);
    await price(page).fill(typed);
    release();
    await expect(status(page)).toHaveText("You changed the price, so we left it alone.");
    await expect(price(page)).toHaveValue(typed);
    await expect(price(page)).toBeFocused();
  }

  // Only being in the field doesn't count, and they stay in it.
  await price(page).fill("70");
  await button(page, "Update price for Example Corp").click();
  await expect.poll(() => asked.length).toBe(6);
  await price(page).focus();
  release();
  await expect(price(page)).toHaveValue("80");
  await expect(price(page)).toBeFocused();
  await expect(status(page)).toHaveText("That’s the latest price.");

  // Closing the questions calls it off.
  await price(page).fill("70");
  await button(page, "Update price for Example Corp").click();
  await expect.poll(() => asked.length).toBe(7);
  await page.keyboard.press("Escape");
  await expect(page.locator(".editor")).toHaveCount(0);
  release();
  // Long enough for a reply that wasn't called off to be saved.
  await page.waitForTimeout(300);
  expect(await savedPrice(page)).toBe(70);
});

test("the search takes the price's place, and Done brings back a price that's missing", async ({
  page,
}) => {
  await service(page);
  await withShares(page);
  await price(page).fill("");
  await button(page, "Look up the price").click();
  await expect(price(page)).toBeHidden();
  await page.keyboard.type("example");
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText("2 matches. Pick one.");
  await button(page, "Done with stock").click();
  await expect(status(page)).toHaveText("");
  await expect(price(page)).toBeFocused();
  await expect(page.getByText("Enter a share price, like 50.")).toBeVisible();
});

test("clearing their data forgets the company, even once the key is gone", async ({ page }) => {
  await page.goto("http://127.0.0.1:4318/");
  await page.getByLabel("Yearly salary").fill("150000");
  await page.evaluate(() => localStorage.setItem("comp-calculator-company", "{}"));
  await button(page, "Clear my data").click();
  await button(page, "Yes, clear it").click();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage))).toEqual([]);
});

test("the dev server answers its own page and no other site", async ({ request }) => {
  // No exchange, so it answers without asking Twelve Data.
  const ask = (from: string) =>
    request.get(`${PRICE}?symbol=EXMP`, { headers: { "Sec-Fetch-Site": from } });
  expect((await request.get(`${PRICE}?symbol=EXMP`)).status()).toBe(404);
  const own = await ask("same-origin");
  expect([own.status(), await own.json()]).toEqual([200, { trouble: "none" }]);
  for (const from of ["cross-site", "same-site"]) expect((await ask(from)).status()).toBe(404);
});

test("a price filled in replaces one that can't be read", async ({ page }) => {
  await service(page);
  await withShares(page);
  await price(page).fill("about 50");
  await find(page);
  await pick(page).click();
  await expect(price(page)).toHaveValue("80");
  await expect(page.locator(".editor [aria-invalid=true]")).toHaveCount(0);
  expect(await savedPrice(page)).toBe(80);
});

test("the privacy note says what a lookup sends", async ({ page }) => {
  await page.goto("/");
  await button(page, "Privacy").click();
  await expect(
    page.getByText("except a company you look up, which goes to Twelve Data"),
  ).toBeVisible();
});
