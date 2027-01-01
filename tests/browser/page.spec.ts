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

test("uses our own fonts, with equal-width digits", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const result = await page.evaluate(async () => {
    await document.fonts.ready;
    const width = (text: string, family: string) => {
      const span = document.createElement("span");
      span.textContent = text;
      span.style.fontFamily = family;
      document.body.append(span);
      const { width } = span.getBoundingClientRect();
      span.remove();
      return width;
    };
    return {
      loaded: [...document.fonts].map((f) => `${f.family.replaceAll('"', "")}: ${f.status}`),
      widths: ["Libre Franklin", "Newsreader"].map((family) =>
        ["1111111111", "8888888888", "1717171717"].map((digits) => width(digits, family)),
      ),
    };
  });
  expect(result.loaded).toEqual(["Libre Franklin: loaded", "Newsreader: loaded"]);
  for (const [ones = 0, ...others] of result.widths)
    for (const other of others) expect(other).toBeCloseTo(ones, 1);
});

test("has no accessibility problems axe can find", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.help} (${v.nodes[0]?.html})`)).toEqual([]);
});

test("a result in light and dark has no accessibility problems", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Yearly salary").fill("180000");
  await page.getByLabel("State you work in").selectOption("CA");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.map((v) => `${v.id}: ${v.help} (${v.nodes[0]?.html})`),
      colorScheme,
    ).toEqual([]);
  }
});

test("at every size, the amounts at the top fit and the flow holds still as the share price moves", async ({
  page,
}) => {
  const { width = 0 } = page.viewportSize() ?? {};
  // Edges of each layout, from the smallest phones to the widest page.
  const sizes = width < 600 ? [320, 375, 430, 600, 620] : [621, 640, 800, 1040, 1100, 1280, 1440];
  await page.goto("/");
  await page.getByLabel("Yearly salary").fill("180000");
  await page.getByLabel("State you work in").selectOption("CA");
  await page.getByRole("button", { name: "Add stock" }).click();
  await page.getByLabel("Stock grant, total over 4 years", { exact: true }).fill("200000");
  await page.getByRole("button", { name: "Done with stock" }).click();
  const price = page.getByLabel("Share price", { exact: true });
  const totals = page.locator(".flow-totals dd");
  /** The first line of each total, which is its amount and percent, against the room it has. */
  const tooWide = () =>
    totals.evaluateAll((all) =>
      all
        .filter((dd) => {
          const [amount, percent] = [dd.querySelector("b"), dd.querySelector("span")];
          const right = (percent ?? amount)?.getBoundingClientRect().right ?? 0;
          return right > dd.getBoundingClientRect().right + 0.5;
        })
        .map((dd) => dd.textContent),
    );
  const look = async (period: string) => {
    await page.getByRole("button", { name: period, exact: true }).click();
    for (const size of sizes) {
      await page.setViewportSize({ width: size, height: 800 });
      const at = `${period} at ${size}px`;
      const places = new Set<number>();
      // Take-home cash goes from $9,990 to $10,000 a month between the second and third.
      for (const change of ["-50", "-40", "-35", "0", "50"]) {
        await price.fill(change);
        places.add(
          await price.evaluate((e) => Math.round(e.getBoundingClientRect().top + scrollY)),
        );
        expect(await tooWide(), at).toEqual([]);
      }
      const moved = Math.max(...places) - Math.min(...places);
      expect(moved, `pixels the slider moved, ${at}`).toBeLessThanOrEqual(4);
      const sideways = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(sideways, `sideways scroll, ${at}`).toBe(0);
    }
  };
  await look("Average month");
  await look("Yearly");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByLabel("Yearly salary").fill("9000000");
  await page.getByLabel("State you work in").selectOption("CA");
  await page.getByRole("button", { name: "Yearly", exact: true }).click();
  await expect(totals.last()).toContainText("$9,000,000");
  for (const size of sizes) {
    await page.setViewportSize({ width: size, height: 800 });
    expect(await tooWide(), `$9,000,000 at ${size}px`).toEqual([]);
  }
});
