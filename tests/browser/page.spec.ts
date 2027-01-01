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

test("a result in light and dark has no accessibility problems, and its amounts fit however long", async ({
  page,
}) => {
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

  await page.getByLabel("Yearly salary").fill("9000000");
  await page.getByRole("button", { name: "Yearly", exact: true }).click();
  const amounts = page.locator(".flow-totals b");
  await expect(amounts.last()).toHaveText("$9,000,000");
  const { width = 0 } = page.viewportSize() ?? {};
  // 1040 is the narrowest window with the questions beside the flow.
  for (const size of width < 1040 ? [320, width] : [1040, width]) {
    await page.setViewportSize({ width: size, height: 800 });
    const over = await amounts.evaluateAll((all) =>
      all
        .filter((e) => {
          const cell = e.closest("div")?.getBoundingClientRect().right ?? 0;
          return e.getBoundingClientRect().right > cell + 0.5;
        })
        .map((e) => e.textContent),
    );
    expect(over, `amounts wider than their place at ${size}px`).toEqual([]);
  }
});
