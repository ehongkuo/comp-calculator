import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("loads cleanly, asks no other site for anything, and fits the screen", async ({
  page,
  baseURL,
}, testInfo) => {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") problems.push(m.text());
  });
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("request", (r) => {
    if (/^(https?|wss?):/.test(r.url()) && !r.url().startsWith(`${baseURL}/`))
      problems.push(`Request to another site: ${r.url()}`);
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  // Saved before the checks below, so there is a picture to look at when one fails.
  await page.screenshot({
    path: `screenshots/${testInfo.project.name}-${page.viewportSize()?.width}px.png`,
    fullPage: true,
  });

  expect(problems).toEqual([]);
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sideways, "pixels of sideways scroll").toBe(0);
});

test("uses our own font, with equal-width digits", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const result = await page.evaluate(async () => {
    await document.fonts.ready;
    const width = (text: string) => {
      const span = document.createElement("span");
      span.textContent = text;
      document.body.append(span);
      const { width } = span.getBoundingClientRect();
      span.remove();
      return width;
    };
    return {
      loaded: [...document.fonts].map((f) => `${f.family.replaceAll('"', "")}: ${f.status}`),
      ones: width("1111111111"),
      eights: width("8888888888"),
    };
  });
  expect(result.loaded).toEqual(["Hanken Grotesk: loaded"]);
  expect(result.ones).toBeCloseTo(result.eights, 1);
});

test("has no accessibility problems axe can find", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.help} (${v.nodes[0]?.html})`)).toEqual([]);
});
