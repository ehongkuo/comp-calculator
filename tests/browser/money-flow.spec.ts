import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { TAX_YEAR } from "../../src/math/fromPay";
import { openCell } from "./cells";

/** The unbuilt app with the sample's numbers as someone's own job. The sample itself has no controls. */
const FULL_JOB = "http://127.0.0.1:4318/tests/browser/money-flow.html#full-job";

const picture = (page: Page, name: string) =>
  page.screenshot({
    path: `screenshots/flow-${name}-${page.viewportSize()?.width}px.png`,
    fullPage: true,
  });
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 600;
const total = (page: Page, name: string) => page.locator(".flow-totals > div", { hasText: name });
const flow = (page: Page) => page.getByRole("group", { name: "Where the money goes" });
const part = (page: Page, name: string) => flow(page).getByRole("button", { name });
/** How long a part's bar is on phones, or how tall it is in the diagram. */
const size = (page: Page, name: string) =>
  isPhone(page)
    ? part(page, name)
        .locator("i")
        .evaluate((e) => e.getBoundingClientRect().width)
    : page.evaluate((label) => {
        const all = [...document.querySelectorAll<HTMLElement>(".flow-diagram button")];
        const button = all.find((b) => b.textContent?.startsWith(label));
        // Its button also covers the 44px label above it.
        return Number.parseFloat(button?.style.height ?? "") - 44;
      }, name);
const dollars = (text: string | null) => Number((text ?? "").replace(/[^\d]/g, ""));

/** Nothing cut off, no sideways scroll, big enough targets and nothing axe can find. */
async function expectSound(page: Page) {
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sideways, "pixels of sideways scroll").toBe(0);
  const small = await page.locator(".money-flow :is(button, input, summary)").evaluateAll((all) =>
    all.flatMap((e) => {
      const { width, height } = e.getBoundingClientRect();
      return width >= 43.9 && height >= 43.9 ? [] : [`${e.textContent} ${width}x${height}`];
    }),
  );
  expect(small, "targets under 44px").toEqual([]);
  const cutOff = await flow(page)
    .locator("button")
    .evaluateAll((all) =>
      all.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent),
    );
  expect(cutOff, "labels that don't fit").toEqual([]);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

/** What the diagram or bars show, and what the table shows. */
async function readAmounts(page: Page) {
  await openCell(page, "taxes");
  const parts = await flow(page)
    .locator("button")
    .evaluateAll((all) =>
      all.map((e) => {
        // The name and the amount, without "estimate" between them.
        const copy = e.cloneNode(true) as HTMLElement;
        copy.querySelector("em")?.remove();
        return copy.textContent ?? "";
      }),
    );
  const drawn = Object.fromEntries(
    parts.map((p) => {
      const [, name = "", value = ""] = p.match(/^(.*?)((?:Under )?\$[\d,]+)/) ?? [];
      return [name.trim(), value];
    }),
  );
  const rows = await page
    // The rates have tables of their own, which rates.spec.ts covers.
    .locator(".money-flow details", { hasText: "See these numbers as a table" })
    .locator("tr")
    .evaluateAll((all) => all.map((r) => [...r.children].map((c) => c.textContent ?? "")));
  return { drawn, rows };
}

test.describe("the sample", () => {
  test("is labeled, and never saved", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /^Sample: a \$180,000 job/ })).toBeVisible();
    await expect(
      page.getByText("Made-up numbers for an average month of year 1, at $50 a share."),
    ).toBeVisible();
    await part(page, "Salary").click();
    await expect(page.getByRole("button", { name: "Yearly" })).toHaveCount(0);
    await expect(page.getByRole("slider")).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
  });

  test("shows the same amounts in the picture and the table, and they add up", async ({ page }) => {
    await page.goto(FULL_JOB);
    await page.getByText("See these numbers as a table").click();
    await page.getByText("How we worked this out").click();
    await expect(page.getByText(`Tax rules are for ${TAX_YEAR}, last checked`)).toBeVisible();
    await picture(page, "details");
    for (const period of ["Average month", "Yearly"]) {
      await page.getByRole("button", { name: period }).click();
      const { drawn, rows } = await readAmounts(page);
      let running = 0;
      const totals: number[] = [];
      for (const [name = "", value = ""] of rows) {
        if (name.startsWith("Total")) {
          expect(running, name).toBe(dollars(value));
          totals.push(running);
          running = 0;
        } else {
          expect(drawn[name], name).toBe(value);
          running += dollars(value);
        }
      }
      expect(totals).toHaveLength(2);
      expect(totals[0]).toBe(totals[1]);
    }
  });

  test("marks California's tax as a guess and says why", async ({ page }) => {
    await page.goto("/");
    await expect(total(page, "Taxes")).toContainText("estimate");
    await openCell(page, "taxes");
    await expect(part(page, "State income tax")).not.toContainText("estimate");
    await part(page, "State income tax").click();
    await expect(
      page.getByText(`California hasn’t published its ${TAX_YEAR} tax brackets.`).first(),
    ).toBeVisible();
  });

  test("opens a cell on phones, by touch and by keyboard", async ({ page }) => {
    test.skip(!isPhone(page), "Wider screens show everything at once");
    await page.goto("/");
    const cells = flow(page).locator("[aria-expanded]");
    expect(await cells.count()).toBeGreaterThan(3);
    await expect(flow(page).locator('[aria-expanded="true"]'), "closed at first").toHaveCount(0);
    await expect(part(page, "Federal income tax")).toHaveCount(0);

    // What's inside adds up to the cell's amount.
    const value = (text: string | null) => dollars(text) * (text?.includes("−") ? -1 : 1);
    for (const cell of await cells.all()) {
      await cell.click();
      await expect(cell).toHaveAttribute("aria-expanded", "true");
      const inside = page.locator(`[id="${await cell.getAttribute("aria-controls")}"]`);
      await expect(inside).toBeVisible();
      const lines = await inside.locator("li small").allTextContents();
      expect(lines.length).toBeGreaterThan(0);
      const sum = lines.reduce((n, text) => n + value(text), 0);
      const face = await cell.locator("small").textContent();
      expect(sum, face ?? "").toBe(dollars(face));
    }
    await expect(page.getByText("What’s left after some shares are sold").first()).toBeVisible();
    await picture(page, "cells-open");
    await expectSound(page);

    const taxes = flow(page).locator('[data-part="taxes"]');
    await taxes.focus();
    await page.keyboard.press("Space");
    await expect(taxes).toHaveAttribute("aria-expanded", "false");
    await expect(part(page, "Federal income tax")).toHaveCount(0);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    const federal = part(page, "Federal income tax");
    await expect(federal).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(federal).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(`Based on ${TAX_YEAR} tax brackets.`).first()).toBeVisible();
  });

  test("traces a part, by mouse and by keyboard", async ({ page }) => {
    test.skip(isPhone(page), "Phones have cells instead");
    await page.goto("/");
    await part(page, "Stock you keep").click();
    await expect(part(page, "Stock you keep")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("What’s left after some shares are sold").first()).toBeVisible();
    await expect(part(page, "Salary")).toHaveAttribute("data-off", "true");
    await expect(part(page, "Stock vesting")).not.toHaveAttribute("data-off", "true");
    await picture(page, "traced");
    await expectSound(page);
    await page.keyboard.press("Escape");
    await expect(part(page, "Salary")).not.toHaveAttribute("data-off", "true");

    await part(page, "Federal income tax").focus();
    await page.keyboard.press("Enter");
    await expect(part(page, "Federal income tax")).toBeFocused();
    await expect(page.getByText(`Based on ${TAX_YEAR} tax brackets.`).first()).toBeVisible();
    await page.keyboard.press("Space");
    await expect(part(page, "Federal income tax")).toHaveAttribute("aria-pressed", "false");
  });

  test("a lower share price shrinks stock and its taxes, and nothing else moves", async ({
    page,
  }) => {
    await page.goto(FULL_JOB);
    const before = [await size(page, "Salary"), await size(page, "Stock vesting")] as const;
    const slider = page.getByRole("slider", { name: "Share price" });
    await slider.focus();
    for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowLeft");
    await expect(slider).toHaveAttribute("aria-valuetext", "$30, 40% lower");
    await expect(
      page.getByRole("heading", { name: /^With shares 40% lower, you keep \$/ }),
    ).toBeVisible();
    expect(await size(page, "Salary")).toBeCloseTo(before[0], 1);
    expect(await size(page, "Stock vesting")).toBeLessThan(before[1] * 0.8);
    await picture(page, "price-down");
    await expectSound(page);
  });

  test("the scale holds still as the price falls from above today's", async ({ page }) => {
    await page.goto(FULL_JOB);
    const slider = page.getByRole("slider", { name: "Share price" });
    await slider.focus();
    await page.keyboard.press("End");
    await expect(slider).toHaveAttribute("aria-valuetext", "$100, 100% higher");
    await picture(page, "price-up");
    const [salary, stock] = [await size(page, "Salary"), await size(page, "Stock vesting")];
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press("ArrowLeft");
      expect(await size(page, "Salary"), `${i + 1} steps down`).toBeCloseTo(salary, 1);
    }
    await expect(slider).toHaveAttribute("aria-valuetext", "$37.50, 25% lower");
    expect(await size(page, "Stock vesting")).toBeLessThan(stock * 0.5);
  });

  test("the slider keeps focus when the screen turns", async ({ page }) => {
    await page.goto(FULL_JOB);
    const slider = page.getByRole("slider", { name: "Share price" });
    await slider.focus();
    for (const [width, picture] of [
      [1000, ".flow-diagram"],
      [500, ".flow-cells"],
      [1000, ".flow-diagram"],
    ] as const) {
      await page.setViewportSize({ width, height: 800 });
      await expect(page.locator(picture)).toBeVisible();
      await expect(slider).toBeFocused();
    }
  });

  test("Tab reaches things in the order they appear", async ({ page }) => {
    await page.goto(FULL_JOB);
    await expect(flow(page)).toBeVisible();
    const tops = await page.locator(".money-flow").evaluate((all) =>
      [".money-flow-controls", ".flow-price", ".money-flow-picture", ".money-flow-detail"]
        .flatMap((c) => all.querySelector(c) ?? [])
        .sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1))
        .map((e) => e.getBoundingClientRect().top),
    );
    expect(tops).toHaveLength(4);
    expect(tops).toEqual(tops.toSorted((a, b) => a - b));
  });

  test("moves between years by keyboard", async ({ page }) => {
    await page.goto(FULL_JOB);
    const before = await part(page, "Stock vesting").textContent();
    const next = page.getByRole("button", { name: isPhone(page) ? "Next year" : "Year 4" });
    await next.focus();
    for (let i = 0; i < (isPhone(page) ? 5 : 1); i++) await page.keyboard.press("Enter");
    await expect(next).toBeFocused();
    await expect(part(page, "Stock vesting")).not.toHaveText(before ?? "");
    await picture(page, "year-4");
  });

  test("the switches share one row where there's room", async ({ page }) => {
    await page.goto(FULL_JOB);
    const top = async (name: string) =>
      (await page.getByRole("group", { name }).boundingBox())?.y ?? -1;
    const [years, period] = [await top("Year on the job"), await top("Show amounts")];
    // Three choices need a row of their own on a phone.
    if (isPhone(page)) expect(period).toBeGreaterThan(years);
    else expect(period).toBe(years);
  });
});

test("motion between years always ends on the right numbers", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(FULL_JOB);
  const still = await readAmounts(page);
  const go = (name: string) => page.getByRole("button", { name }).click();
  await go(isPhone(page) ? "Next year" : "Year 2");
  await go(isPhone(page) ? "Previous year" : "Year 1");
  await expect(async () => expect(await readAmounts(page)).toEqual(still)).toPass();
});

test("still fits with text twice the size", async ({ page }) => {
  // Before the page loads, as a browser's own text size setting is.
  await page.route("/", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace("<html", '<html style="font-size: 200%"');
    await route.fulfill({ response, body });
  });
  await page.goto("/");
  await expect(flow(page)).toBeVisible();
  expect(await flow(page).evaluate((e) => getComputedStyle(e).fontSize)).toBe("32px");
  await picture(page, "large-text");
  await expectSound(page);
});

test("at 200% zoom", async ({ page }) => {
  test.skip(isPhone(page), "Zooming a 1280px window gives 640px");
  await page.setViewportSize({ width: 640, height: 400 });
  await page.goto("/");
  await picture(page, "zoomed");
  await expectSound(page);
});

test.describe("hard cases", () => {
  // The unbuilt app, which can show jobs no one can type in yet.
  test.use({ baseURL: "http://127.0.0.1:4318" });
  const open = (page: Page, name: string) => page.goto(`/tests/browser/money-flow.html#${name}`);

  for (const name of [
    "no-stock-or-bonus",
    "huge-grant",
    "more-out-than-in",
    "everything",
    "moves-states",
    "new-york-city",
    "massachusetts",
    "two-states-tax-it",
    "all-shares-sold",
    "grant-price-only",
  ])
    test(name, async ({ page }) => {
      await open(page, name);
      // In the year of a move, what's kept of a raise depends on which side of it the raise falls.
      const isMoving = ["moves-states", "two-states-tax-it"].includes(name);
      await expect(page.getByRole("heading", { level: 2 })).toHaveText(
        isMoving ? /^You keep \d+% of your pay overall$/ : /of your next \$1,000$/,
      );
      await expect(flow(page)).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await picture(page, name);
      await expectSound(page);
    });

  test("guesses are marked beside their amounts and listed", async ({ page }) => {
    await open(page, "huge-grant");
    await expect(total(page, "Taxes")).toContainText("estimate");
    await openCell(page, "taxes");
    await expect(part(page, "Federal income tax")).not.toContainText("estimate");
    await expect(part(page, "Stock vesting")).toContainText("estimate");
    await expect(part(page, "Salary")).not.toContainText("estimate");
    await expect(
      page.getByText(/^We assumed you file as single, stock arrives over 4/),
    ).toBeVisible();
  });

  test("New York City's tax is its own amount, and living there is a guess", async ({ page }) => {
    await open(page, "new-york-city");
    await openCell(page, "taxes");
    await expect(part(page, "New York City tax")).toBeVisible();
    await expect(total(page, "Taxes")).toContainText("estimate");
    await expect(page.getByText(/you live in New York City/)).toBeVisible();
    await expect(page.getByText(/tax rules yet/)).toHaveCount(0);
  });

  test("shows the grant's price, and the limit that cut a 401(k)", async ({ page }) => {
    await open(page, "grant-price-only");
    await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "$80");
    await expect(page.getByText("shares are worth their $80 grant price")).toBeVisible();
    await expect(
      page.getByText(/^401\(k\) stops at \$[\d,]+ a year, the most allowed\.$/),
    ).toBeVisible();
  });

  test("says what's missing instead of showing numbers", async ({ page }) => {
    await open(page, "no-salary");
    await expect(page.getByText("Enter a yearly salary above $0.")).toBeVisible();
    await expect(flow(page)).toHaveCount(0);
    await picture(page, "no-salary");
    await open(page, "unsupported-state");
    await page.reload();
    await expect(page.getByText("We don’t have New Jersey’s tax rules yet.")).toBeVisible();
    await picture(page, "unsupported-state");
    await expectSound(page);
  });
});
