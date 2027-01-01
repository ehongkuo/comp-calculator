import { readdirSync, readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// The built site at the root of its address, as it's served to the public, used the way someone sent the link would. The
// pay is made up.

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const footer = (page: Page) => page.locator(".home-foot");
const picture = (page: Page, name: string) =>
  page.screenshot({
    path: `screenshots/published-${name}-${page.viewportSize()?.width}px.png`,
    fullPage: true,
  });

test("enter pay, read both notes and find the feedback link", async ({
  page,
  context,
  baseURL,
}) => {
  const site = `${baseURL}/`;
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

  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => [...document.fonts].map((f) => f.status))).toEqual([
    "loaded",
    "loaded",
  ]);
  // The questions and the month view come once the page is idle, before anything is entered. Each file comes once.
  await page.waitForLoadState("networkidle");
  await expect
    .poll(() =>
      requests
        .flatMap((r) => {
          const [, name, type] = /\/(editors|explain|monthView)-[^/]*\.(\w+)$/.exec(r) ?? [];
          return name ? [`${name}.${type}`] : [];
        })
        .sort(),
    )
    .toEqual(["editors.js", "explain.js", "monthView.css", "monthView.js"]);
  const loaded = requests.length;

  await page.getByLabel("Yearly salary").fill("150000");
  await page.getByLabel("State you work in").selectOption("CA");
  const result = page.getByRole("heading", { name: /of your next \$1,000$/ });
  await expect(result).toBeVisible();

  const privacy = page.getByText("never sent to us or anyone else");
  const advice = page.getByText("They aren’t financial, tax or legal advice");
  await button(page, "Privacy").click();
  await expect(privacy).toBeInViewport({ ratio: 1 });
  await expect(privacy).toContainText("Cloudflare hosts it");
  await picture(page, "privacy");
  await button(page, "Estimates, not advice").press("Enter");
  await expect(advice).toBeInViewport({ ratio: 1 });
  await expect(privacy).toHaveCount(0);
  await picture(page, "not-advice");
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await button(page, "Estimates, not advice").click();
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

test("the end of the page fits, and is easy to tap and tab through", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("it stays in this browser")).toBeInViewport({ ratio: 1 });

  // Before there's anything saved, after, and with each note open.
  for (const open of [null, "saved", "Privacy", "Estimates, not advice"]) {
    if (open === "saved") {
      await page.getByLabel("Yearly salary").fill("150000");
      await page.getByLabel("State you work in").selectOption("CA");
      await expect(button(page, "Clear my data")).toBeVisible();
    } else if (open) await button(page, open).click();
    const found = await footer(page).evaluate((foot) => {
      const all = (selector: string) =>
        [...foot.querySelectorAll<HTMLElement>(selector)].filter((e) => e.getClientRects().length);
      const controls = all("a, button");
      const words = all("p").filter((p) => p.textContent);
      // The focus outline is 2px wide and starts 2px out.
      const touching = controls.flatMap((c) => {
        const ring = c.getBoundingClientRect();
        return words
          .map((w) => w.getBoundingClientRect())
          .filter((w) => ring.bottom + 4 > w.top && ring.top - 4 < w.bottom)
          .map(() => c.textContent);
      });
      return {
        touching,
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        small: controls
          .map((c) => c.getBoundingClientRect())
          .filter(({ width, height }) => width < 43.9 || height < 43.9).length,
        smallText: all("*").filter((e) => Number.parseFloat(getComputedStyle(e).fontSize) < 14)
          .length,
      };
    });
    expect(found, open ?? "nothing saved").toEqual({
      touching: [],
      sideways: 0,
      small: 0,
      smallText: 0,
    });
  }
});

test("the links aren't stuck behind the open questions", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Yearly salary").fill("150000");
  await page.getByLabel("State you work in").selectOption("CA");
  await button(page, "Add stock").click();
  await expect(page.locator(".editor")).toBeVisible();
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  // Fails if anything covers it.
  await page.getByRole("link", { name: "Send feedback" }).click({ trial: true });
});

test("the feedback form exists and warns people off sharing their pay", () => {
  const form = readFileSync(".github/ISSUE_TEMPLATE/feedback.yml", "utf8");
  expect(form).toContain("Please don't include your real pay");
  expect(form).toContain("What did you try?");
  expect(form).toContain("What confused you?");
});

test("the share price lookup isn't in the built site", () => {
  const files = readdirSync("dist", { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile())
    .map((file) => `${file.parentPath}/${file.name}`);
  expect(files.length).toBeGreaterThan(5);
  const found = files.filter((file) =>
    /twelve.?data|\/local\//i.test(readFileSync(file, "latin1")),
  );
  expect(found).toEqual([]);
});
