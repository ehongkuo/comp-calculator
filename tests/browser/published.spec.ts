import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { type PreviewServer, preview } from "vite";

// The built site in the folder GitHub Pages serves it from, used the way someone sent the link would. The pay is made up.

const FOLDER = "/comp-calculator/";
let server: PreviewServer;
let site: string;

test.beforeAll(async () => {
  // Any free port, so it can't clash with another run.
  server = await preview({
    base: FOLDER,
    logLevel: "error",
    preview: { host: "127.0.0.1", port: 4320, strictPort: false },
  });
  site = server.resolvedUrls?.local[0] ?? "";
  expect(new URL(site).pathname).toBe(FOLDER);
});
test.afterAll(() => server.close());

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const footer = (page: Page) => page.getByRole("contentinfo").last();
const picture = (page: Page, name: string) =>
  page.screenshot({
    path: `screenshots/published-${name}-${page.viewportSize()?.width}px.png`,
    fullPage: true,
  });

test("works in its folder: enter pay, read both notes and find the feedback link", async ({
  page,
  context,
}) => {
  const problems: string[] = [];
  const requests: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") problems.push(m.text());
  });
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("request", (r) => {
    requests.push(`${r.method()} ${r.url()}`);
    if (!r.url().startsWith(site) && !r.url().startsWith("data:"))
      problems.push(`Request outside the site: ${r.method()} ${r.url()}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`);
  });

  await page.goto(site);
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => [...document.fonts].map((f) => f.status))).toEqual(["loaded"]);
  const loaded = requests.length;

  await page.getByLabel("Yearly salary").fill("150000");
  await page.getByLabel("State you work in").selectOption("CA");
  const result = page.getByRole("heading", { name: /of your pay goes to taxes$/ });
  await expect(result).toBeVisible();

  const privacy = page.getByText("saved only in this browser and never sent to us");
  const advice = page.getByText("They aren’t financial, tax or legal advice");
  await button(page, "Privacy").click();
  await expect(privacy).toBeInViewport({ ratio: 1 });
  await picture(page, "privacy");
  await button(page, "Not advice").press("Enter");
  await expect(advice).toBeInViewport({ ratio: 1 });
  await expect(privacy).toHaveCount(0);
  await picture(page, "not-advice");
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await button(page, "Not advice").click();
  await expect(advice).toHaveCount(0);

  // Nothing they entered is in the link, and they're warned before they open it.
  const feedback = page.getByRole("link", { name: "Send feedback" });
  await expect(feedback).toHaveAttribute(
    "href",
    "https://github.com/ehongkuo/comp-calculator/issues/new?template=feedback.yml",
  );
  await expect(feedback).toHaveAttribute("rel", "noreferrer");
  await expect(feedback).toHaveAccessibleDescription(/leave out your real pay/);

  // What the privacy note says: one saved record, no cookies, and nothing sent.
  expect(await page.evaluate(() => [Object.keys(localStorage), sessionStorage.length])).toEqual([
    ["comp-calculator"],
    0,
  ]);
  expect(await context.cookies()).toEqual([]);
  expect(requests.slice(loaded), "requests after loading").toEqual([]);
  expect(page.url()).toBe(site);

  await page.reload();
  await expect(result).toBeVisible();
  expect(problems).toEqual([]);
});

test("the notes fit, are easy to tap and stay out of the way of the questions", async ({
  page,
}) => {
  await page.goto(site);
  await button(page, "Privacy").click();
  const found = await footer(page).evaluate((e) => ({
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    small: [...e.querySelectorAll("a, button")].filter((c) => {
      const { width, height } = c.getBoundingClientRect();
      return width < 43.9 || height < 43.9;
    }).length,
    smallText: [...e.querySelectorAll("*")].filter(
      (c) => Number.parseFloat(getComputedStyle(c).fontSize) < 14,
    ).length,
  }));
  expect(found).toEqual({ sideways: 0, small: 0, smallText: 0 });

  await page.getByLabel("Yearly salary").fill("150000");
  await page.getByLabel("State you work in").selectOption("CA");
  await button(page, "Bonus").click();
  // On phones the questions sit over the end of the page.
  const isPhone = (page.viewportSize()?.width ?? 0) < 600;
  await expect(page.getByRole("link", { name: "Send feedback" })).toBeVisible({
    visible: !isPhone,
  });
});

test("the feedback form exists and warns people off sharing their pay", () => {
  const form = readFileSync(".github/ISSUE_TEMPLATE/feedback.yml", "utf8");
  expect(form).toContain("Please don't include your real pay");
  expect(form).toContain("What did you try?");
  expect(form).toContain("What confused you?");
});
