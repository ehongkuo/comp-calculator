import { expect, type Page, test } from "@playwright/test";
import { choose, openCell } from "./cells";

// Answers are never lost, misread or hidden. Every number is made up.

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 600;
const part = (page: Page, id: string) => page.locator(`[data-part="${id}"]`);
const total = (page: Page, name: string) => page.locator(".flow-totals > div", { hasText: name });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** Shows what else could be added. It says "Add something else" when there's no pay left above it. */
const more = (page: Page) => page.locator("[data-more]");
/** Finishes the open group of questions, as in "Done with stock". */
const doneButton = (page: Page) =>
  page.locator(".editor").getByRole("button", { name: /^(Done with |Close$)/ });
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const editor = (page: Page) => page.locator(".editor");
const STOCK = "Stock grant, total over 4 years";
const BONUS = "Yearly bonus";

type Saved = {
  person: { choices: Record<string, { value: unknown }>; monthlySpending: unknown };
  jobs: { sharePrice: unknown; pay: { kind: string; [detail: string]: unknown }[] }[];
};
const saved = (page: Page): Promise<Saved> =>
  page.evaluate(() => JSON.parse(localStorage.getItem("comp-calculator") ?? "null"));
const piece = async (page: Page, kind: string) =>
  (await saved(page)).jobs[0]?.pay.find((p) => p.kind === kind);

const start = async (page: Page, salary = "150000", state = "CA") => {
  await page.goto("/");
  await field(page, "Yearly salary").fill(salary);
  await field(page, "State you work in").selectOption(state);
};
/** The button that adds a kind of pay: one of those on screen, or one behind "More". */
const offer = async (page: Page, name: string) => {
  const label = new RegExp(`^Add ${name.replace(/[()]/g, "\\$&")}$`, "i");
  const wanted = page.locator(".next").getByRole("button", { name: label });
  if (!(await wanted.count())) await more(page).click();
  return wanted;
};
const open = async (page: Page, name: string) => (await offer(page, name)).click();
const add = async (page: Page, name: string, label: string, amount: string) => {
  await open(page, name);
  await field(page, label).fill(amount);
  await doneButton(page).click();
};
const fullJob = async (page: Page) => {
  await start(page);
  await add(page, "Bonus", BONUS, "10");
  await add(page, "Stock", STOCK, "200000");
  await add(page, "Sign-on cash", "Sign-on or relocation cash", "30000");
  await add(page, "401(k)", "Share of salary you put in", "8");
  await add(page, "HSA", "What you put in, per year", "3000");
};

test.describe("a grant switched to shares", () => {
  test.beforeEach(async ({ page }) => {
    await start(page);
    await add(page, "Stock", STOCK, "200000");
    await choose(page, "vesting");
    await page.getByRole("radio", { name: "Shares" }).check();
  });
  const total = { total: { value: { unit: "dollars", amount: 200000 }, source: "typed" } };

  test("is kept when the next answer is how it arrives", async ({ page }) => {
    await page.getByRole("radio", { name: "More later" }).click();
    expect(await piece(page, "stockGrant")).toMatchObject(total);
    await page.keyboard.press("Escape");
    await expect(part(page, "vesting")).toBeVisible();
  });
  test("is kept when the next answer is a share price", async ({ page }) => {
    await field(page, "Share price today").fill("50");
    expect(await piece(page, "stockGrant")).toMatchObject(total);
  });
  test("is kept when shares are typed and then erased", async ({ page }) => {
    await field(page, "Share price today").fill("50");
    await field(page, STOCK).fill("4000");
    await expect(part(page, "vesting")).toContainText("$4,170");
    await field(page, STOCK).fill("");
    await page.getByRole("radio", { name: "More up front" }).click();
    expect(await piece(page, "stockGrant")).toMatchObject(total);
    await doneButton(page).click();
    await expect(page.getByText("Enter an amount, or choose “Remove stock”.")).toBeVisible();
  });
});

test("a share price of $0 is refused", async ({ page }) => {
  await start(page);
  await add(page, "Stock", STOCK, "200000");
  const more = page.getByRole("button", { name: /^Show \d more guesses$/ });
  if (await more.isVisible()) await more.click();
  await page.locator('[data-topic="prices"]').click();
  await field(page, "Share price today").fill("0");
  await doneButton(page).click();
  await expect(page.getByText("Enter a share price above $0.")).toBeVisible();
  expect((await saved(page)).jobs[0]?.sharePrice).toBeNull();
  await field(page, "Share price today").fill("50");
  await field(page, "Share price when it was granted").fill("0");
  await doneButton(page).click();
  await expect(page.getByText("Enter a share price above $0, or leave it blank.")).toBeVisible();
  expect(await piece(page, "stockGrant")).toMatchObject({ grantPrice: null });
  await expect(part(page, "vesting")).toContainText("$4,170");
});

test("clearing forgets typed tax rates and unfinished text", async ({ page }) => {
  await start(page, "150000", "OR");
  const state = field(page, "State you work in");
  const rate = field(page, "Your state income tax rate");
  await rate.fill("9");
  await state.selectOption("NJ");
  await state.selectOption("TX");
  const clear = async () => {
    await button(page, "Clear my data").click();
    await button(page, "Yes, clear it").click();
  };
  await clear();
  await field(page, "Yearly salary").fill("150000");
  await state.selectOption("OR");
  await expect(rate).toHaveValue("");
  await field(page, "Yearly salary").fill("180x000");
  await clear();
  await expect(field(page, "Yearly salary")).toHaveValue("");
  await expect(page.getByText("Enter a number, like")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test.describe("behind the open questions", () => {
  for (const height of [667, 740, 812])
    test(`every bar stays in view when it's tapped, ${height}px tall`, async ({ page }) => {
      test.skip(!isPhone(page), "Questions sit beside the flow on wide screens");
      await page.setViewportSize({ width: 375, height });
      await fullJob(page);
      await openCell(page, "taxes");
      const ids = await page
        // The taxes as a whole have nothing to change. Each one does.
        .locator('[data-part]:not([data-part="taxes"])')
        .evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.part ?? ""));
      expect(ids).toHaveLength(11);
      for (const id of ids) {
        await choose(page, id);
        await expect(editor(page)).toContainText("a month");
        await expect(async () => {
          const [bar, panel] = [
            await part(page, id).boundingBox(),
            await editor(page).boundingBox(),
          ];
          expect(bar?.y, id).toBeGreaterThanOrEqual(0);
          expect((bar?.y ?? 0) + (bar?.height ?? 0), id).toBeLessThanOrEqual(panel?.y ?? 0);
        }).toPass({ timeout: 2000 });
        await doneButton(page).click();
      }
    });

  test("Tab never lands on something hidden", async ({ page }) => {
    if (!isPhone(page)) await page.setViewportSize({ width: 640, height: 400 });
    await fullJob(page);
    await choose(page, "salary");
    let outside = 0;
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press("Tab");
      const at = await page.evaluate(() => {
        const e = document.activeElement;
        const panel = document.querySelector(".editor");
        if (!e || e === document.body || !panel || panel.contains(e)) return null;
        const { top, bottom } = e.getBoundingClientRect();
        return { name: e.textContent, top, hidden: bottom - panel.getBoundingClientRect().top };
      });
      if (!at) continue;
      outside++;
      expect(at.hidden, `${at.name} is behind the questions`).toBeLessThanOrEqual(0.5);
      expect(at.top, `${at.name} is above the screen`).toBeGreaterThanOrEqual(-0.5);
    }
    expect(outside).toBeGreaterThan(20);
  });
});

test("two tabs can answer the same questions without undoing each other", async ({
  page,
  context,
}) => {
  await start(page);
  await add(page, "401(k)", "Share of salary you put in", "8");
  const other = await context.newPage();
  await other.goto("/");
  for (const tab of [page, other]) await choose(tab, "k401");
  await field(page, "Extra after-tax 401(k), per year").fill("6000");
  await other.getByRole("radio", { name: "Roth, taxed now" }).click();
  const { choices } = (await saved(page)).person;
  expect(choices.afterTax401kYearly?.value).toBe(6000);
  expect(choices.type401k?.value).toBe("roth");
  await expect(field(other, "Extra after-tax 401(k), per year")).toHaveValue("6,000");
  await expect(page.getByRole("radio", { name: "Roth, taxed now" })).toBeChecked();
});

test.describe("more going out than comes in", () => {
  test("asks about everything behind it, including shares kept", async ({ page }) => {
    await start(page, "60000", "TX");
    await add(page, "Stock", STOCK, "2000000");
    await page.locator('[data-topic="sales"]').click();
    await page.getByRole("radio", { name: "None are sold" }).click();
    await doneButton(page).click();
    await expect(part(page, "cash")).toHaveCount(0);
    await choose(page, "fromSavings");
    await field(page, "Monthly spending").fill("3000");
    await expect(part(page, "spending")).toContainText("$3,000");
    await page.getByRole("radio", { name: "All are sold" }).click();
    await expect(part(page, "fromSavings")).toHaveCount(0);
    const { person } = await saved(page);
    expect(person.monthlySpending).toEqual({ value: 3000, source: "typed" });
    expect(person.choices.whenSharesVest?.value).toBe("sellAll");
  });
});

test.describe("a bonus", () => {
  const amount = async (page: Page) => (await piece(page, "bonus"))?.amount as { value: unknown };
  test("is worth the same after switching units and back", async ({ page }) => {
    await start(page, "187000");
    await open(page, "Bonus");
    await page.getByRole("radio", { name: "Dollars" }).check();
    await field(page, BONUS).fill("15000");
    await page.getByRole("radio", { name: "Percent of salary" }).check();
    await field(page, BONUS).focus();
    await field(page, BONUS).blur();
    await page.getByRole("radio", { name: "Dollars" }).check();
    await expect(field(page, BONUS)).toHaveValue("15,000");
  });
  test("follows a typed symbol", async ({ page }) => {
    await start(page);
    await open(page, "Bonus");
    await field(page, BONUS).pressSequentially("$4000");
    await expect(page.getByRole("radio", { name: "Dollars" })).toBeChecked();
    expect((await amount(page)).value).toEqual({ unit: "dollars", amount: 4000 });
    await field(page, BONUS).fill("");
    await field(page, BONUS).pressSequentially("15%");
    await expect(page.getByRole("radio", { name: "Percent of salary" })).toBeChecked();
    await doneButton(page).click();
    expect((await amount(page)).value).toEqual({ unit: "percent", amount: 15 });
  });
  test("too large for a percent points to dollars, and leaves nothing half typed", async ({
    page,
  }) => {
    await start(page);
    await open(page, "Bonus");
    await field(page, BONUS).pressSequentially("15000");
    await doneButton(page).click();
    await expect(page.getByText("Enter 500% or less, or switch to $ for dollars.")).toBeVisible();
    expect(await piece(page, "bonus")).toBeUndefined();
  });
});

test("the first click after a mistake counts", async ({ page }) => {
  await start(page);
  await open(page, "Bonus");
  await field(page, BONUS).fill("abc");
  // A person's click: the button is wherever it was when they pressed.
  const box = await button(page, "Cancel").or(doneButton(page)).last().boundingBox();
  await page.mouse.move((box?.x ?? 0) + 8, (box?.y ?? 0) + 8);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
  await expect(editor(page)).toHaveCount(0);

  // The add buttons below are checked the same way.
  await open(page, "Stock");
  await field(page, STOCK).fill("abc");
  const chip = editor(page).getByRole("button", { name: "HSA" });
  await chip.scrollIntoViewIfNeeded();
  const at = await chip.boundingBox();
  await page.mouse.move((at?.x ?? 0) + 8, (at?.y ?? 0) + 8);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
  await expect(field(page, STOCK)).toBeFocused();
  await expect(page.getByText("Enter a number, like 200,000 or 200k.")).toBeVisible();
});

test("a number that could be read two ways is questioned", async ({ page }) => {
  await start(page);
  await choose(page, "salary");
  await field(page, "Yearly salary").fill("180.000,50");
  await doneButton(page).click();
  await expect(page.getByText("Enter a number, like 150,000 or 150k.")).toBeVisible();
  expect(await piece(page, "salary")).toMatchObject({ yearly: { value: 150000 } });
});

test("a salary can be erased and typed again without losing the field", async ({ page }) => {
  await start(page);
  const salary = field(page, "Yearly salary");
  await salary.click();
  await salary.fill("");
  await expect(salary).toBeFocused();
  await salary.pressSequentially("90000");
  await expect(salary).toHaveValue("90000");
  await expect(part(page, "salary")).toContainText("$7,500");
});

test("Escape keeps a small salary", async ({ page }) => {
  await start(page);
  await choose(page, "salary");
  await field(page, "Yearly salary").fill("9000");
  await page.keyboard.press("Escape");
  await expect(editor(page)).toHaveCount(0);
  await expect(part(page, "salary")).toContainText("$750");
});

test.describe("a grant that doesn't last four years", () => {
  const years = (page: Page) => field(page, "Years the grant covers");
  const year = (page: Page, n: number) => page.getByRole("button", { name: `Year ${n}` });
  const percent = (page: Page, n: number) => page.getByRole("textbox", { name: `Year ${n}` });
  const go = async (page: Page, n: number) => {
    if (isPhone(page)) await page.getByRole("button", { name: "Next year" }).click();
    else await year(page, n).click();
  };

  test("shows its own amount in each year, and none after it ends", async ({ page }) => {
    await start(page);
    await open(page, "Stock");
    await field(page, STOCK).fill("120000");
    await years(page).fill("3");
    await expect(field(page, "Stock grant, total over 3 years")).toHaveValue("120,000");
    await page.getByRole("radio", { name: "Another split" }).click();
    await percent(page, 1).fill("50");
    await percent(page, 2).fill("30");
    await expect(page.getByText("20% left to place")).toBeVisible();
    await doneButton(page).click();
    await expect(percent(page, 3)).toBeFocused();
    await percent(page, 3).fill("20");
    await doneButton(page).click();
    await expect(part(page, "vesting")).toContainText("$5,000");
    await go(page, 2);
    await expect(part(page, "vesting")).toContainText("$3,000");
    await go(page, 3);
    await expect(part(page, "vesting")).toContainText("$2,000");
    await go(page, 4);
    await expect(part(page, "vesting")).toHaveCount(0);
    await page.reload();
    await choose(page, "vesting");
    await expect(percent(page, 2)).toHaveValue("30");
  });

  test("says when it ends, in every year and until it lasts four", async ({ page }) => {
    const ends = page.getByText("Your stock grant ends after year 3.");
    await start(page);
    await open(page, "Stock");
    await field(page, STOCK).fill("120000");
    await expect(part(page, "vesting")).toBeVisible();
    await expect(page.getByText("Your stock grant ends")).toHaveCount(0);
    await years(page).fill("3");
    await doneButton(page).click();
    for (const n of [1, 2, 3, 4]) {
      if (n > 1) await go(page, n);
      await expect(ends).toBeVisible();
    }
    // It's beside the switch that moves between years.
    const [line, switches] = await Promise.all(
      [ends, page.locator(".money-flow-controls")].map((e) => e.boundingBox()),
    );
    const gap = (line?.y ?? 0) - (switches?.y ?? 0) - (switches?.height ?? 0);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(24);
  });

  test("going back to a length brings back how it arrived", async ({ page }) => {
    await start(page);
    await open(page, "Stock");
    await field(page, STOCK).fill("120000");
    await page.getByRole("radio", { name: "More later" }).click();
    await years(page).fill("3");
    await years(page).fill("4");
    await expect(page.getByRole("radio", { name: "More later" })).toBeChecked();
    await years(page).fill("3");
    await page.getByRole("radio", { name: "Another split" }).click();
    await percent(page, 1).fill("50");
    await percent(page, 2).fill("30");
    // Even one that isn't finished.
    await years(page).fill("4");
    await expect(percent(page, 4)).toHaveCount(0);
    await years(page).fill("3");
    await expect(percent(page, 2)).toHaveValue("30");
    await expect(percent(page, 3)).toHaveValue("");
    await percent(page, 3).fill("20");
    await doneButton(page).click();
    await page.reload();
    await choose(page, "vesting");
    await years(page).fill("4");
    await expect(percent(page, 4)).toHaveValue("");
    await years(page).fill("3");
    for (const [i, value] of ["50", "30", "20"].entries())
      await expect(percent(page, i + 1)).toHaveValue(value);
    // Another way for it to arrive, and back.
    await page.getByRole("radio", { name: "Same amount each year" }).click();
    await expect(percent(page, 1)).toHaveCount(0);
    await page.getByRole("radio", { name: "Another split" }).click();
    for (const [i, value] of ["50", "30", "20"].entries())
      await expect(percent(page, i + 1)).toHaveValue(value);
    await doneButton(page).click();
    await expect(part(page, "vesting")).toContainText("$5,000");
  });

  test("the years are typed inside the label, by keyboard or with a click", async ({ page }) => {
    await start(page);
    await open(page, "Stock");
    // The amount is still where typing starts, and the years are one step back.
    await expect(field(page, STOCK)).toBeFocused();
    await page.keyboard.type("120000");
    await expect(years(page)).toHaveValue("4");
    await expect(page.getByText("Stock grant, total over", { exact: true })).toBeVisible();
    await page.keyboard.press("Shift+Tab");
    await expect(years(page)).toBeFocused();
    await page.keyboard.type("2");
    await expect(part(page, "vesting")).toContainText("$5,000");
    await expect(field(page, "Stock grant, total over 2 years")).toHaveValue("120,000");
    // A click selects the digit, so the next one replaces it.
    await field(page, "Stock grant, total over 2 years").click();
    await years(page).click();
    await page.keyboard.type("1");
    await expect(years(page)).toHaveValue("1");
    await expect(page.locator(".field-line")).toHaveText("Stock grant, total overyear");
    const box = await page.locator(".field-line .field-box").boundingBox();
    expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
  });

  test("a new number of years replaces the one that's there", async ({ page }) => {
    await start(page);
    await open(page, "Stock");
    await field(page, STOCK).fill("120000");
    await years(page).click();
    await years(page).click();
    await page.keyboard.type("3");
    await expect(years(page)).toHaveValue("3");
    await years(page).dblclick();
    await page.keyboard.type("5");
    await expect(years(page)).toHaveValue("5");
    // Coming back after leaving with the number selected.
    await years(page).click();
    await page.keyboard.press("Tab");
    await years(page).click();
    await page.keyboard.type("2");
    await expect(years(page)).toHaveValue("2");
    // Done is blocked, from the box itself or from the button.
    await years(page).fill("7");
    await page.keyboard.press("Enter");
    await expect(page.getByText("Enter 1 to 6 years.")).toBeVisible();
    await page.keyboard.type("3");
    await expect(years(page)).toHaveValue("3");
    await years(page).fill("7");
    await button(page, "Done with stock").click();
    await expect(years(page)).toBeFocused();
    await page.keyboard.type("4");
    await expect(years(page)).toHaveValue("4");
  });

  test("years that can't be used change nothing, and say how to fix them", async ({ page }) => {
    await start(page);
    await open(page, "Stock");
    await field(page, STOCK).fill("120000");
    await years(page).fill("3");
    await page.getByRole("radio", { name: "Another split" }).click();
    for (const [i, value] of ["50", "30", "20"].entries()) await percent(page, i + 1).fill(value);
    const before = await piece(page, "stockGrant");
    const error = page.getByText("Enter 1 to 6 years.");
    for (const typed of ["", "0", "7", "12", "2.5", "three"]) {
      await years(page).fill(typed);
      await expect(error).toHaveCount(0);
      expect(await piece(page, "stockGrant")).toEqual(before);
      await expect(percent(page, 2)).toHaveValue("30");
      await page.keyboard.press("Tab");
      await expect(error).toBeVisible();
      await expect(years(page)).toHaveValue(typed);
      await expect(years(page)).toHaveAccessibleDescription("Enter 1 to 6 years.");
    }
    // One digit at a time, where the first would do by itself.
    await years(page).click();
    await page.keyboard.type("12");
    expect(await piece(page, "stockGrant")).toEqual(before);
    await expect(percent(page, 2)).toHaveValue("30");
    await doneButton(page).click();
    await expect(years(page)).toBeFocused();
    await years(page).fill("3");
    await expect(error).toHaveCount(0);
    await expect(percent(page, 2)).toHaveValue("30");
    await doneButton(page).click();
    await expect(editor(page)).toHaveCount(0);
    expect(await piece(page, "stockGrant")).toEqual(before);
  });

  test("a mistake after a new number of years keeps the new one", async ({ page }) => {
    await start(page);
    await add(page, "Stock", STOCK, "120000");
    await choose(page, "vesting");
    const total = (n: number) => field(page, `Stock grant, total over ${n} years`);
    for (const [good, bad] of [
      [3, "7"],
      [5, "0"],
    ] as const) {
      await years(page).click();
      await page.keyboard.type(`${good}`);
      await expect(total(good)).toBeVisible();
      await page.keyboard.press("Backspace");
      await page.keyboard.type(bad);
      await expect(years(page)).toHaveValue(bad);
      await expect(total(good)).toBeVisible();
    }
    // Typed over, with nothing erased first.
    await years(page).click();
    await page.keyboard.type("3");
    await expect(total(3)).toBeVisible();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("7");
    await expect(total(3)).toBeVisible();
    // Its first digit was only on the way to 12.
    await years(page).click();
    await page.keyboard.type("12");
    await expect(total(3)).toBeVisible();
  });

  /** How many years the saved grant covers. */
  const covers = async (page: Page) => {
    const grant = (await piece(page, "stockGrant")) as
      | { vesting: { value: { monthsAfterStart: number }[] } }
      | undefined;
    return grant && Math.max(...grant.vesting.value.map((s) => s.monthsAfterStart)) / 12;
  };
  const makeLong = async (page: Page) => {
    await page.evaluate(() => {
      const record = JSON.parse(localStorage.getItem("comp-calculator") ?? "null");
      const grant = record.jobs[0].pay.find((p: { kind: string }) => p.kind === "stockGrant");
      grant.vesting = {
        value: Array.from({ length: 8 }, (_, i) => ({
          monthsAfterStart: 12 * (i + 1),
          percent: 12.5,
        })),
        source: "typed",
      };
      localStorage.setItem("comp-calculator", JSON.stringify(record));
    });
    await page.reload();
  };

  test("a digit left by erasing a mistake counts, until it's erased too", async ({ page }) => {
    await start(page);
    await add(page, "Stock", STOCK, "120000");
    const before = await piece(page, "stockGrant");
    await choose(page, "vesting");
    const word = page.locator(".field-line > span");
    for (const next of ["", "7", "15"]) {
      await years(page).click();
      await page.keyboard.type("12");
      expect(await piece(page, "stockGrant")).toEqual(before);
      await page.keyboard.press("Backspace");
      await expect(years(page)).toHaveValue("1");
      await expect(word).toHaveText("year");
      expect(await covers(page)).toBe(1);
      await page.keyboard.press("ControlOrMeta+a");
      if (next) await page.keyboard.type(next);
      else await page.keyboard.press("Backspace");
      expect(await piece(page, "stockGrant")).toEqual(before);
      await years(page).fill("4");
    }
    await years(page).click();
    await page.keyboard.type("12");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Escape");
    await expect(editor(page)).toHaveCount(0);
    expect(await piece(page, "stockGrant")).toEqual(before);
    await choose(page, "vesting");
    await years(page).fill("three");
    await expect(word).toHaveText("years");
  });

  // A real press takes a moment, and nothing may move under it.
  for (const [had, typed, keys, left] of [
    [4, "12", ["Backspace"], 1],
    [4, "34", ["Backspace"], 3],
    [5, "34", ["ArrowLeft", "Backspace"], 4],
    [8, "1", [], 1],
  ] as const)
    for (const name of ["Done with stock", "Remove stock"])
      test(`a slow press on ${name} works with ${had} years saved and ${typed} typed`, async ({
        page,
      }) => {
        await start(page);
        await add(page, "Stock", STOCK, "120000");
        if (had === 8) await makeLong(page);
        await choose(page, "vesting");
        if (had === 5) await years(page).fill("5");
        await years(page).click();
        await page.keyboard.type(typed);
        for (const key of keys) await page.keyboard.press(key);
        await expect(years(page)).toHaveValue(`${left}`);
        const target = button(page, name);
        await target.scrollIntoViewIfNeeded();
        const at = await target.boundingBox();
        await page.mouse.move((at?.x ?? 0) + 8, (at?.y ?? 0) + 8);
        await page.mouse.down();
        await page.waitForTimeout(80);
        expect((await target.boundingBox())?.y).toBe(at?.y);
        await page.mouse.up();
        await expect(editor(page)).toHaveCount(0);
        expect(await covers(page)).toBe(name === "Done with stock" ? left : undefined);
      });

  test("a saved schedule longer than six years stays until they type another", async ({ page }) => {
    await start(page);
    await add(page, "Stock", STOCK, "120000");
    await makeLong(page);
    const before = await piece(page, "stockGrant");
    await choose(page, "vesting");
    await expect(years(page)).toHaveValue("");
    await expect(field(page, "Stock grant, total over more than 6 years")).toBeVisible();
    await years(page).focus();
    await page.keyboard.press("Tab");
    await doneButton(page).click();
    await expect(editor(page)).toHaveCount(0);
    expect(await piece(page, "stockGrant")).toEqual(before);
    await choose(page, "vesting");
    await years(page).click();
    await page.keyboard.type("1");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Tab");
    expect(await piece(page, "stockGrant")).toEqual(before);
    await years(page).click();
    await page.keyboard.type("12");
    await page.keyboard.press("Tab");
    await expect(page.getByText("Enter 1 to 6 years.")).toBeVisible();
    expect(await piece(page, "stockGrant")).toEqual(before);
    await years(page).fill("2");
    await page.keyboard.press("Tab");
    await expect(part(page, "vesting")).toContainText("$5,000");
  });

  test("asks nothing about the years of a one-year grant", async ({ page }) => {
    await start(page);
    await open(page, "Stock");
    await field(page, STOCK).fill("60000");
    await years(page).fill("1");
    await expect(page.getByRole("group", { name: "How it arrives" })).toHaveCount(0);
    await doneButton(page).click();
    await expect(part(page, "vesting")).toContainText("$5,000");
    await go(page, 2);
    await expect(part(page, "vesting")).toHaveCount(0);
  });
});

test("Done asks for the amount when only a schedule was chosen", async ({ page }) => {
  await start(page);
  await open(page, "Stock");
  await page.getByRole("radio", { name: "More later" }).click();
  await doneButton(page).click();
  await expect(page.getByText("Enter an amount, like 200,000 or 200k.")).toBeVisible();
  await expect(field(page, STOCK)).toBeFocused();
  await field(page, STOCK).fill("200k");
  await doneButton(page).click();
  // 5% of it in year 1.
  await expect(part(page, "vesting")).toContainText("$830");
});

async function expectClearLabels(page: Page) {
  for (const width of [1040, 1100, 1180, 1280, 1500]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(async () => {
      const crossed = await page.evaluate(() => {
        const paths = [...document.querySelectorAll<SVGPathElement>(".flow-diagram path")];
        const svg = document.querySelector(".flow-diagram svg")?.getBoundingClientRect();
        return [...document.querySelectorAll(".flow-diagram button")].flatMap((label) => {
          // The letters themselves, without the space above and below them.
          const lines = [...label.querySelectorAll(":scope > span, em, small")].map((e) => {
            const all = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
            const text: DOMRect[] = [];
            while (all.nextNode()) {
              // "a month" is only read aloud, so there's nothing to cross.
              if (all.currentNode.parentElement?.closest(".visually-hidden")) continue;
              const range = document.createRange();
              range.selectNodeContents(all.currentNode);
              text.push(...[...range.getClientRects()].filter((r) => r.height > 5));
            }
            return {
              left: Math.min(...text.map((r) => r.left)),
              right: Math.max(...text.map((r) => r.right)),
              top: Math.min(...text.map((r) => r.top)) + 4,
              bottom: Math.max(...text.map((r) => r.bottom)) - 4,
            };
          });
          const isCrossed = lines.some(({ left, right, top, bottom }) => {
            for (let x = left; x <= right; x += 3)
              for (const y of [top, bottom])
                if (
                  paths.some((p) =>
                    p.isPointInFill(new DOMPoint(x - (svg?.x ?? 0), y - (svg?.y ?? 0))),
                  )
                )
                  return true;
            return false;
          });
          return isCrossed ? [label.textContent] : [];
        });
      });
      expect(crossed, `${width}px wide`).toEqual([]);
    }).toPass({ timeout: 1500 });
  }
}

test("no ribbon crosses a label", async ({ page }) => {
  test.skip(isPhone(page), "Phones have bars");
  await start(page);
  await expectClearLabels(page);
  await add(page, "Bonus", BONUS, "10");
  await expectClearLabels(page);
  await page.evaluate(() => localStorage.clear());
  await start(page);
  await add(page, "Sign-on cash", "Sign-on or relocation cash", "30000");
  await expect(part(page, "oneTimeCash").locator("em")).toBeVisible();
  await expectClearLabels(page);
  await page.evaluate(() => localStorage.clear());
  await fullJob(page);
  await expectClearLabels(page);
});

test("sign-on cash says when it's paid, and marks it until that's answered", async ({ page }) => {
  await start(page);
  await open(page, "Sign-on cash");
  await expect(page.getByText("We’ll assume all of it when you start.")).toBeVisible();
  await field(page, "Sign-on or relocation cash").fill("24000");
  await doneButton(page).click();
  await expect(part(page, "oneTimeCash")).toContainText("$2,000");
  await expect(part(page, "oneTimeCash")).toContainText("estimate");
  await page.locator('[data-topic="signOn"]').click();
  await page.getByRole("radio", { name: "Half when you start, half a year later" }).click();
  await expect(part(page, "oneTimeCash")).toContainText("$1,000");
  await expect(part(page, "oneTimeCash")).not.toContainText("estimate");
  await expect(editor(page)).toContainText("Paid in 2 years, not every year.");
  await doneButton(page).click();
  await expect(page.locator('[data-topic="signOn"]')).toHaveCount(0);
});

test("a move saved before the page asked about them is explained, and another first state keeps it", async ({
  page,
}) => {
  await start(page);
  await add(page, "Stock", STOCK, "200000");
  await page.evaluate(() => {
    const record = JSON.parse(localStorage.getItem("comp-calculator") ?? "");
    const typed = (value: unknown) => ({ value, source: "typed" });
    record.jobs[0].start = typed("2026-01-01");
    record.jobs[0].places.push({
      state: typed("WA"),
      taxRatePercent: null,
      home: null,
      livesInNewYorkCity: null,
      start: typed("2026-07-01"),
    });
    localStorage.setItem("comp-calculator", JSON.stringify(record));
  });
  await page.reload();
  await page.getByText("How we worked this out").click();
  await expect(page.getByText(/^We also assumed .*built up evenly/)).toBeVisible();
  await choose(page, "state");
  await expect(editor(page)).toContainText("after a move");
  await field(page, "State you work in").selectOption("TX");
  await expect(part(page, "state")).toHaveCount(0);
  await expect(
    editor(page).getByRole("button", { name: "Move Washington, Jul 1, 2026" }),
  ).toBeVisible();
  const [job] = (await saved(page)).jobs as unknown as { places: { state: unknown }[] }[];
  expect(job?.places.map((p) => p.state)).toEqual([
    { value: "TX", source: "typed" },
    { value: "WA", source: "typed" },
  ]);
});

test("New York City is asked about in New York only, and not sure is a marked guess", async ({
  page,
}) => {
  const city = page.getByRole("group", { name: "Do you live in New York City?" });
  const pick = (name: string) => city.getByRole("radio", { name, exact: true }).click();
  await start(page, "150000", "NY");
  await expect(city.getByRole("radio", { name: "Not sure" })).toBeChecked();
  await expect(total(page, "Taxes")).toContainText("estimate");
  await expect(page.locator('[data-topic="state"]')).toBeVisible();
  await expect(page.locator(".basics .field")).toHaveCount(3);
  await page.screenshot({
    path: `screenshots/home-new-york-${page.viewportSize()?.width}px.png`,
    fullPage: true,
  });
  await pick("Yes");
  await expect(page.locator('[data-topic="state"]')).toHaveCount(0);
  await openCell(page, "taxes");
  await expect(part(page, "city")).toBeVisible();
  await pick("No");
  await expect(part(page, "city")).toHaveCount(0);
  // Another state doesn't ask, and coming back brings the answer back.
  await field(page, "State you work in").selectOption("MA");
  await expect(city).toHaveCount(0);
  await expect(part(page, "state")).toBeVisible();
  await field(page, "State you work in").selectOption("NY");
  await expect(city.getByRole("radio", { name: "No", exact: true })).toBeChecked();
  await page.reload();
  await openCell(page, "taxes");
  await expect(part(page, "city")).toHaveCount(0);
  await expect(part(page, "state")).toBeVisible();
});

test("tapping the guess about New York City asks the question", async ({ page }) => {
  await start(page, "150000", "NY");
  await page.locator('[data-topic="state"]').click();
  await expect(editor(page).getByText("Do you live in New York City?")).toBeVisible();
  // On phones, its cell is closed until they open it.
  await expect(part(page, isPhone(page) ? "taxes" : "state")).toBeInViewport();
  await page.screenshot({
    path: `screenshots/home-new-york-asked-${page.viewportSize()?.width}px.png`,
  });
  await page.getByRole("radio", { name: "No", exact: true }).click();
  await doneButton(page).click();
  await openCell(page, "taxes");
  await expect(part(page, "city")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /^State New York, outside the city$/ }),
  ).toBeVisible();
});

test("answers saved before New York had rules still load, and use them", async ({ page }) => {
  await start(page, "150000", "NY");
  await add(page, "Stock", STOCK, "200000");
  await page.evaluate(() => {
    const record = JSON.parse(localStorage.getItem("comp-calculator") ?? "");
    record.version = 1;
    const [place] = record.jobs[0].places;
    // The page used to ask for a rate, and had no question about the city.
    place.taxRatePercent = { value: 6, source: "typed" };
    delete place.livesInNewYorkCity;
    localStorage.setItem("comp-calculator", JSON.stringify(record));
  });
  await page.reload();
  await expect(part(page, "vesting")).toBeVisible();
  await openCell(page, "taxes");
  await expect(part(page, "city")).toBeVisible();
  await expect(page.locator('[data-topic="state"]')).toBeVisible();
  await expect(page.getByRole("button", { name: /^State New York$/ })).toBeVisible();
  await expect(page.getByText("a flat 6% state tax")).toHaveCount(0);
});

test("turning or resizing the screen keeps the question about clearing", async ({ page }) => {
  await start(page);
  await button(page, "Clear my data").click();
  for (const width of [1280, 900, 1280, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.getByText("Clear everything you entered?")).toBeFocused();
  }
  await button(page, "Yes, clear it").click();
  await expect(page.getByText("Your data is cleared.")).toBeFocused();
  // Turning the screen again shows it without needing another tap.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByText("Your data is cleared.")).toBeVisible();
});

test("the question about clearing stays when the screen turns with other questions open", async ({
  page,
}) => {
  await start(page);
  await add(page, "Bonus", BONUS, "10");
  await choose(page, "bonus");
  await button(page, "Clear my data").click();
  for (const width of [900, 1280, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.getByText("Clear everything you entered?")).toBeVisible();
  }
  await button(page, "Yes, clear it").click();
  await expect(page.getByText("Your data is cleared.")).toBeVisible();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("the New York City guess stays in view once there's stock", async ({ page }) => {
  await start(page, "150000", "NY");
  await add(page, "Stock", STOCK, "200000");
  await add(page, "Sign-on cash", "Sign-on or relocation cash", "24000");
  // It's never one of the guesses behind "Show more".
  await expect(page.getByRole("button", { name: /^Show \d more/ })).toBeVisible();
  await expect(page.locator('[data-topic="state"]')).toBeVisible();
});

test("the three totals follow the year, the time period and the share price", async ({ page }) => {
  await start(page);
  await add(page, "Stock", STOCK, "200000");
  await add(page, "Sign-on cash", "Sign-on or relocation cash", "24000");
  const read = async () => {
    const all = await page.locator(".flow-totals b").allTextContents();
    return all.map((t) => Number(t.replace(/\D/g, "")));
  };
  // $12,500 of salary, $4,170 of stock and $2,000 of sign-on cash.
  const month = await read();
  expect(month[2]).toBe(18670);
  await button(page, "Yearly").click();
  await expect(total(page, "Total pay")).toContainText("$224,000 a year");
  await button(page, "Average month").click();
  await page.getByRole("button", { name: isPhone(page) ? "Next year" : "Year 2" }).click();
  await expect(total(page, "Total pay")).toContainText("$16,670");
  await page.getByRole("button", { name: isPhone(page) ? "Previous year" : "Year 1" }).click();
  await button(page, "Try 30% lower").click();
  // 30% less stock is $1,250 less.
  await expect(total(page, "Total pay")).toContainText("$17,420");
  const dropped = await read();
  expect(dropped[1]).toBeLessThan(month[1] ?? 0);
});

test("a share price they tried stays when other answers change", async ({ page }) => {
  await start(page);
  await add(page, "Stock", STOCK, "200000");
  await button(page, "Try 30% lower").click();
  const slider = page.getByRole("slider", { name: "Share price" });
  await expect(slider).toHaveAttribute("aria-valuetext", "30% lower");
  await choose(page, "state");
  await field(page, "State you work in").selectOption("NY");
  await doneButton(page).click();
  await add(page, "Bonus", BONUS, "10");
  await choose(page, "salary");
  await field(page, "Yearly salary").fill("160000");
  await doneButton(page).click();
  await expect(slider).toHaveAttribute("aria-valuetext", "30% lower");
  // $4,166.67 of stock a month, 30% lower, is $2,916.67. It's rounded down, since salary and bonus are rounded first.
  await expect(part(page, "vesting")).toContainText("$2,910");
});

test("the headline and the flow agree on the stock they keep", async ({ page }) => {
  await start(page, "120000", "NY");
  await add(page, "Stock", STOCK, "80000");
  const kept = await part(page, "stock").locator("small").textContent();
  const amount = kept?.match(/\$[\d,]+/)?.[0] ?? "nothing";
  await expect(page.locator("#money-flow-title")).toContainText(`You keep ${amount} of $1,670`);
});

test("a typed share price replaces one they tried, with the slider or the button", async ({
  page,
}) => {
  await start(page);
  await add(page, "Stock", STOCK, "192000");
  const slider = page.getByRole("slider", { name: "Share price" });
  const edit = page.getByRole("button", { name: /Edit share price$/ });
  await button(page, "Try 30% lower").click();
  await expect(part(page, "vesting")).toContainText("$2,800");
  // Looking without typing keeps it.
  await edit.click();
  await doneButton(page).click();
  await expect(part(page, "vesting")).toContainText("$2,800");
  await edit.click();
  await field(page, "Share price today").fill("45");
  await field(page, "Share price when it was granted").fill("80");
  await doneButton(page).click();
  await expect(slider).toHaveAttribute("aria-valuetext", "$45");
  await expect(part(page, "vesting")).toContainText("$2,250");
  await slider.focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuetext", "$40.50, 10% lower");
  await edit.click();
  await field(page, "Share price today").fill("60");
  await doneButton(page).click();
  await expect(slider).toHaveAttribute("aria-valuetext", "$60");
  await expect(part(page, "vesting")).toContainText("$3,000");
});

test("a new grant starts at its own price", async ({ page }) => {
  await start(page);
  await add(page, "Stock", STOCK, "200000");
  await button(page, "Try 30% lower").click();
  await choose(page, "vesting");
  await button(page, "Remove stock").click();
  await expect(part(page, "vesting")).toHaveCount(0);
  await add(page, "Stock", STOCK, "200000");
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "At grant");
  await expect(part(page, "vesting")).toContainText("$4,170");
});

test("every group of questions keeps Done on screen beside the flow", async ({ page }) => {
  test.skip(isPhone(page), "Phones have them over the bottom of the screen");
  test.slow();
  await fullJob(page);
  await open(page, "401(k) match");
  await field(page, "How much your employer adds").fill("50");
  await field(page, "Up to how much of your salary").fill("6");
  await doneButton(page).click();
  await add(page, "Stock purchase plan", "Share of salary you put in", "10");
  // Only the salary and state are listed until then.
  await page.getByRole("button", { name: /^Show \d+ more$/ }).click();
  const done = doneButton(page);
  const ways = await page
    .locator(".answers [data-edit], [data-part], [data-topic], [data-type-price]")
    .evaluateAll((all) =>
      (all as HTMLElement[]).flatMap(({ dataset }) =>
        dataset.edit
          ? `.answers [data-edit="${dataset.edit}"]`
          : dataset.part
            ? `[data-part="${dataset.part}"]`
            : dataset.topic
              ? `[data-topic="${dataset.topic}"]`
              : "[data-type-price]",
      ),
    );
  expect(ways.length).toBeGreaterThan(20);
  const opened = new Set<string>();
  for (const [width, height] of [
    [1280, 720],
    [1440, 740],
    [1280, 440],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const way of ways) {
      const where = `${way} at ${width} by ${height}`;
      await page.locator(way).click();
      if (!(await done.count())) {
        // Some parts only explain themselves.
        await page.keyboard.press("Escape");
        continue;
      }
      opened.add((await editor(page).getByRole("heading").first().textContent()) ?? "");
      await expect(done, where).toBeInViewport({ ratio: 1 });
      await done.focus();
      await expect(done, where).toBeInViewport({ ratio: 1 });
      await done.click();
    }
  }
  expect(opened.size).toBeGreaterThan(8);
});

test("a very full result lists only the salary and state, with the rest one tap away", async ({
  page,
}) => {
  const rows = page.locator(".answers li");
  const all = button(page, "Show 5 more");
  await start(page);
  await add(page, "Bonus", BONUS, "10");
  await add(page, "Stock", STOCK, "200000");
  await add(page, "401(k)", "Share of salary you put in", "8");
  await open(page, "401(k) match");
  await field(page, "How much your employer adds").fill("50");
  await field(page, "Up to how much of your salary").fill("6");
  await doneButton(page).click();
  await expect(rows).toHaveCount(6);
  await add(page, "Stock purchase plan", "Share of salary you put in", "10");
  if (isPhone(page)) {
    // They're at the end of the page, where there's room.
    await expect(rows).toHaveCount(7);
    await expect(all).toHaveCount(0);
    return;
  }
  await expect(rows).toHaveText([/^Salary/, /^State/, "Show 5 more"]);
  // The row for what they added is behind it, so that's where the focus goes.
  await expect(all).toBeFocused();
  // Everything it leaves out opens from the flow too.
  for (const [id, label, amount] of [
    ["bonus", BONUS, "10"],
    ["vesting", STOCK, "200,000"],
    ["k401", "Share of salary you put in", "8"],
    ["match", "How much your employer adds", "50"],
    ["purchasePlan", "Share of salary you put in", "10"],
  ] as const) {
    await choose(page, id);
    await expect(editor(page).getByLabel(label, { exact: true })).toHaveValue(amount);
    await doneButton(page).click();
  }
  await all.click();
  await expect(rows).toHaveCount(7);
  await expect(rows.nth(2).getByRole("button")).toBeFocused();
  await expect(rows.last()).toContainText("Stock purchase plan");
  await button(page, "Start over").click();
  await button(page, "Undo").click();
  await expect(rows).toHaveCount(7);
});

test("two share prices say what the drop cost after tax, then offer the way back", async ({
  page,
}) => {
  const title = page.locator("#money-flow-title");
  await start(page);
  await add(page, "Stock", STOCK, "200000");
  await page.locator("[data-type-price]").click();
  await field(page, "Share price today").fill("45");
  await field(page, "Share price when it was granted").fill("80");
  await doneButton(page).click();
  await expect(title).toHaveText(/^At \$45 a share, you keep \$[\d,]+ less a month than at \$80$/);
  await expect(page.getByText(/^After tax, that’s \$[\d,]+ less in stock/)).toBeVisible();
  await button(page, "Yearly").click();
  await expect(title).toHaveText(/ less a year than at \$80$/);
  await expect(page.locator(".next")).toContainText("What if shares climb back?");
  await button(page, "Try $80 a share").click();
  await expect(title).toHaveText(/^With shares 78% higher, you keep \$[\d,]+ more a year$/);
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "$80, 78% higher");
  // $50,000 of stock a year, as granted.
  await expect(part(page, "vesting")).toContainText("$50,000");
});

test.describe("two typed share prices", () => {
  const title = (page: Page) => page.locator("#money-flow-title");
  const price = async (page: Page, today: string, grant: string, stock = "200000") => {
    await start(page);
    await add(page, "Stock", STOCK, stock);
    await page.locator("[data-type-price]").click();
    await field(page, "Share price today").fill(today);
    await field(page, "Share price when it was granted").fill(grant);
    await doneButton(page).click();
  };

  test("bring the headline into view", async ({ page }) => {
    await price(page, "45", "80");
    await expect(title(page)).toHaveText(/^At \$45 a share/);
    await expect(title(page)).toBeInViewport({ ratio: 1 });
  });
  test("leave the scale alone when the price falls after going back", async ({ page }) => {
    await price(page, "40", "80", "1200000");
    await button(page, "Try $80 a share").click();
    if (!isPhone(page)) await button(page, "Show bars").click();
    const width = async () => (await part(page, "salary").locator("i").boundingBox())?.width;
    const before = await width();
    expect(before).toBeGreaterThan(0);
    await page.getByRole("slider").fill("0");
    await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "$40");
    expect(await width()).toBeCloseTo(before ?? 0, 0);
  });
  const salaryBar = async (page: Page) => {
    if (!isPhone(page) && (await button(page, "Show bars").count()))
      await button(page, "Show bars").click();
    return async () => (await part(page, "salary").locator("i").boundingBox())?.width ?? 0;
  };
  test("start the scale over when one is corrected", async ({ page }) => {
    // Enough stock to outgrow the salary at $80 a share.
    await price(page, "4", "80", "2400000");
    const width = await salaryBar(page);
    const before = await width();
    await button(page, "Try $80 a share").click();
    // Trying it makes room, and going back down keeps it.
    await expect.poll(width).toBeLessThan(before / 2);
    const tried = await width();
    await page.getByRole("slider").fill("0");
    await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "$4");
    await expect.poll(width).toBeCloseTo(tried, 0);
    // An answer about something else keeps it too.
    await choose(page, "salary");
    await field(page, "Yearly salary").fill("151000");
    await doneButton(page).click();
    await expect.poll(width).toBeLessThan(before / 2);
    await page.locator("[data-type-price]").click();
    await field(page, "Share price today").fill("45");
    await doneButton(page).click();
    const corrected = await width();
    await page.reload();
    await salaryBar(page);
    await expect.poll(width).toBeCloseTo(corrected, 0);
    expect(corrected).toBeGreaterThan(tried);
  });
  test("start the scale over for a new grant", async ({ page }) => {
    await price(page, "20", "80");
    await button(page, "Try $80 a share").click();
    const width = await salaryBar(page);
    await choose(page, "vesting");
    await button(page, "Remove stock").click();
    await add(page, "Stock", STOCK, "200000");
    const again = await width();
    await page.reload();
    await salaryBar(page);
    await expect.poll(width).toBeCloseTo(again, 0);
  });
  test("bring the headline into view on Escape", async ({ page }) => {
    await start(page);
    await add(page, "Stock", STOCK, "200000");
    await page.locator("[data-type-price]").click();
    await field(page, "Share price today").fill("45");
    await field(page, "Share price when it was granted").fill("80");
    await page.keyboard.press("Escape");
    await expect(title(page)).toHaveText(/^At \$45 a share/);
    await expect(title(page)).toBeInViewport({ ratio: 1 });
  });
  test("stay the headline when a state's tax is added", async ({ page }) => {
    const cost = /^At \$45 a share, you keep \$([\d,]+) less a month than at \$80$/;
    await page.goto("/");
    await field(page, "Yearly salary").fill("150000");
    await add(page, "Stock", STOCK, "200000");
    await page.locator("[data-type-price]").click();
    await field(page, "Share price today").fill("45");
    await field(page, "Share price when it was granted").fill("80");
    await doneButton(page).click();
    await expect(title(page)).toHaveText(
      /^Before state tax, at \$45 a share, you keep \$1,280 less/,
    );
    await field(page, "State you work in").selectOption("CA");
    await expect(title(page)).toHaveText(cost);
    const inCalifornia = await title(page).textContent();
    // Another state, whose rate they have to type.
    await choose(page, "state");
    await field(page, "State you work in").selectOption("NJ");
    await field(page, "Your state income tax rate").fill("6");
    await doneButton(page).click();
    await expect(title(page)).toHaveText(cost);
    expect(await title(page).textContent()).not.toBe(inCalifornia);
    // A state whose city has its own tax.
    await choose(page, "state");
    await field(page, "State you work in").selectOption("NY");
    const city = page.getByRole("group", { name: "Do you live in New York City?" });
    await city.getByRole("radio", { name: "Yes", exact: true }).click();
    await doneButton(page).click();
    await expect(part(page, "city")).toBeVisible();
    await expect(title(page)).toHaveText(cost);
    // Another kind of answer moves on.
    await add(page, "Bonus", "Yearly bonus", "10");
    await expect(title(page)).not.toHaveText(/a share/);
  });
  test("give way to the state when they're trying another price", async ({ page }) => {
    await price(page, "45", "80");
    await page.getByRole("slider").fill("20");
    await choose(page, "state");
    await field(page, "State you work in").selectOption("TX");
    await doneButton(page).click();
    await expect(title(page)).not.toHaveText(/than at \$80/);
  });
  test("start the scale over along with everything else", async ({ page }) => {
    await price(page, "4", "80", "2400000");
    const width = await salaryBar(page);
    await button(page, "Try $80 a share").click();
    const tried = await width();
    await button(page, "Start over").click();
    await button(page, "Undo").click();
    await expect.poll(width).toBeCloseTo(tried, 0);
    await button(page, "Start over").click();
    await field(page, "Yearly salary").fill("150000");
    await field(page, "State you work in").selectOption("CA");
    await add(page, "Stock", STOCK, "200000");
    await salaryBar(page);
    const again = await width();
    await page.reload();
    await salaryBar(page);
    await expect.poll(width).toBeCloseTo(again, 0);
    expect(again).toBeGreaterThan(tried);
  });
  test("almost the same say nothing, and never 0%", async ({ page }) => {
    await price(page, "80", "80.01");
    await expect(page.getByText("What if shares drop?")).toBeVisible();
    await expect(page.getByText("What if shares climb back?")).toHaveCount(0);
    await page.locator("[data-type-price]").click();
    await field(page, "Share price when it was granted").fill("80.30");
    await doneButton(page).click();
    await button(page, "Try $80.30 a share").click();
    await expect(title(page)).toHaveText(/^With shares under 1% higher, you keep \$10 more/);
  });
  test("aren't asked about while another price is being tried", async ({ page }) => {
    await price(page, "45", "80");
    const back = page.getByText("What if shares climb back?");
    await expect(back).toBeVisible();
    await page.getByRole("slider").fill("100");
    await expect(back).toHaveCount(0);
    await page.getByRole("slider").fill("0");
    await expect(back).toBeVisible();
  });
});

test("a share price can be typed from beside the slider", async ({ page }) => {
  await start(page);
  await add(page, "Stock", STOCK, "192000");
  await page.getByRole("button", { name: /Edit share price$/ }).click();
  await field(page, "Share price today").fill("45");
  await field(page, "Share price when it was granted").fill("80");
  await doneButton(page).click();
  await expect(page.getByRole("button", { name: /Edit share price$/ })).toBeFocused();
  // $4,000 a month at $80 is $2,250 at $45.
  await expect(part(page, "vesting")).toContainText("$2,250");
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "$45");
});

test("bars show the same numbers as the flow, and everything still works in them", async ({
  page,
}) => {
  test.skip(isPhone(page), "Phones always have bars");
  await fullJob(page);
  await open(page, "401(k) match");
  await field(page, "How much your employer adds").fill("50");
  await field(page, "Up to how much of your salary").fill("6");
  await doneButton(page).click();
  await add(page, "Stock purchase plan", "Share of salary you put in", "10");
  const read = () =>
    page.locator("[data-part]").evaluateAll((all) =>
      Object.fromEntries(
        all
          // The diagram's middle step has no bar of its own.
          .filter((e) => (e as HTMLElement).dataset.part !== "cashPay")
          .map((e) => [
            (e as HTMLElement).dataset.part,
            e.querySelector("small")?.textContent?.match(/\$[\d,]+|<?\d+%/g),
          ]),
      ),
    );
  const inFlow = await read();
  await button(page, "Show bars").click();
  await expect(page.locator(".flow-bars")).toBeVisible();
  await expect(page.locator(".flow-diagram")).toHaveCount(0);
  expect(await read()).toEqual(inFlow);
  await button(page, "Yearly").click();
  await expect(part(page, "salary")).toContainText("$150,000");
  await button(page, "Year 2").click();
  await expect(part(page, "oneTimeCash")).toHaveCount(0);
  await page.getByRole("slider").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(part(page, "vesting")).toContainText("$47,500");
  await choose(page, "bonus");
  await expect(part(page, "bonus")).toHaveAttribute("aria-pressed", "true");
  await expect(editor(page)).toContainText("a year");
  await doneButton(page).click();
  await button(page, "Show flow").click();
  await expect(page.locator(".flow-diagram")).toBeVisible();
  // The year, period and price are the ones chosen in the bars.
  await expect(part(page, "vesting")).toContainText("$47,500");
});

test("the title and time period stay on screen, and never cover what Tab reaches", async ({
  page,
}) => {
  test.skip(isPhone(page), "Only where there's room");
  test.slow();
  await fullJob(page);
  await choose(page, "vesting");
  // The last two are 200% zoom and a short window, where nothing stays put.
  for (const [width, height, stays] of [
    [1280, 800, true],
    [1040, 560, true],
    [640, 400, false],
    [1280, 440, false],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    for (const pinned of [page.getByRole("heading", { level: 1 }), button(page, "Average month")])
      if (stays) await expect(pinned).toBeInViewport({ ratio: 1 });
      else await expect(pinned).not.toBeInViewport();
    if (!stays && width < 1040) continue;
    for (const key of ["Shift+Tab", "Tab"])
      for (let i = 0; i < 45; i++) {
        await page.keyboard.press(key);
        const covered = await page.evaluate(() => {
          const e = document.activeElement;
          const bar = document.querySelector(".home > header");
          if (!e || e === document.body || !bar || e.closest(".money-flow-controls")) return null;
          if (getComputedStyle(bar).position !== "sticky") return null;
          const { top, bottom } = (e.closest("label") ?? e).getBoundingClientRect();
          const under = bar.getBoundingClientRect().bottom;
          return top < under - 0.5 || bottom > innerHeight + 0.5 ? e.textContent || e.id : null;
        });
        expect(covered, `${key} at ${width} by ${height}`).toBeNull();
      }
  }
});

test.describe("cells on phones", () => {
  test.beforeEach(({ page }) => test.skip(!isPhone(page), "Only phones have cells"));

  test("focus stays at the cell when what opened the questions is gone", async ({ page }) => {
    await start(page);
    // Spending has a cell of its own once it's added, so the button that added it goes.
    await choose(page, "cash");
    await field(page, "Monthly spending").fill("3000");
    await doneButton(page).click();
    await expect(page.locator('[data-change="cash"]')).toHaveCount(0);
    await expect(part(page, "cash")).toBeFocused();
    // They can close the cell while its questions are open.
    await choose(page, "state");
    await part(page, "taxes").click();
    await page.keyboard.press("Escape");
    await expect(editor(page)).toHaveCount(0);
    await expect(part(page, "taxes")).toBeFocused();
  });

  test("each kind of saving says what it is, and money from savings has no percent", async ({
    page,
  }) => {
    await start(page);
    await open(page, "401(k)");
    await field(page, "Extra after-tax 401(k), per year").fill("6000");
    await doneButton(page).click();
    const cell = page.locator('section[data-parts~="k401"]');
    await openCell(page, "k401");
    await expect(cell).toContainText("Saved from money that’s already taxed.");
    await expect(cell).not.toContainText("Lowers income tax");
    await choose(page, "k401");
    await field(page, "Share of salary you put in").fill("8");
    await doneButton(page).click();
    for (const why of ["Saved from money that’s already taxed.", "Lowers income tax now"])
      await expect(cell).toContainText(why);
    await choose(page, "cash");
    await field(page, "Monthly spending").fill("15000");
    await doneButton(page).click();
    await expect(part(page, "fromSavings")).toContainText("$");
    for (const id of ["fromSavings", "spending"])
      await expect(part(page, id)).not.toContainText("%");
  });
});

test("money from savings isn't pay", async ({ page }) => {
  await start(page, "150000", "TX");
  await choose(page, "cash");
  await field(page, "Monthly spending").fill("12000");
  await doneButton(page).click();
  await expect(part(page, "fromSavings")).toBeVisible();
  await expect(total(page, "Total pay")).toContainText("$12,500");
  await page.evaluate(() => localStorage.clear());
  await start(page, "24000", "TX");
  await add(page, "Stock", STOCK, "2000000");
  await expect(part(page, "fromSavings")).toBeVisible();
  // $2,000 of salary and $41,670 of stock.
  await expect(total(page, "Total pay")).toContainText("$43,670");
});

test("an amount too small to show is worded the same in the totals and the flow", async ({
  page,
}) => {
  await start(page, "100", "TX");
  await field(page, "Yearly salary").blur();
  await expect(part(page, "taxes")).toContainText("Under $10");
  await expect(total(page, "Taxes")).toContainText("Under $10");
});

test("less take-home says why, beside the amount", async ({ page }) => {
  await start(page);
  await add(page, "401(k)", "Share of salary you put in", "10");
  await expect(total(page, "Take-home")).toContainText(
    /\$\d+ less a month than without a 401\(k\)/,
  );
  await expect(
    page.getByRole("heading", { level: 2, name: /^Saving \$1,250 a month/ }),
  ).toBeVisible();
});

test("an erased 401(k) percent asks for a number, even with an after-tax amount", async ({
  page,
}) => {
  await start(page);
  await add(page, "401(k)", "Share of salary you put in", "8");
  await choose(page, "k401");
  await field(page, "Extra after-tax 401(k), per year").fill("5000");
  await doneButton(page).click();
  await choose(page, "k401");
  await field(page, "Share of salary you put in").fill("");
  await doneButton(page).click();
  await expect(page.getByText("Enter a number, or 0 if you put in nothing.")).toBeVisible();
  await expect(field(page, "Share of salary you put in")).toBeFocused();
  await field(page, "Share of salary you put in").fill("0");
  await doneButton(page).click();
  await expect(editor(page)).toHaveCount(0);
  const { choices } = (await saved(page)).person;
  expect([choices.percent401k?.value, choices.afterTax401kYearly?.value]).toEqual([0, 5000]);
});

test("a first salary being corrected never brings the sample back", async ({ page }) => {
  await page.goto("/");
  await field(page, "State you work in").selectOption("CA");
  const salary = field(page, "Yearly salary");
  const sample = page.getByRole("heading", { name: /^Sample:/ });
  await salary.pressSequentially("140000");
  await expect(sample).toHaveCount(0);
  await salary.press("x");
  await expect(sample).toHaveCount(0);
  expect(await piece(page, "salary")).toMatchObject({ yearly: { value: 140000 } });
  // Deleting some of it isn't a smaller salary. The last whole one stays the answer.
  for (let i = 0; i < 4; i++) await salary.press("Backspace");
  await expect(salary).toHaveValue("140");
  await expect(sample).toHaveCount(0);
  expect(await piece(page, "salary")).toMatchObject({ yearly: { value: 140000 } });
  await page.reload();
  await expect(sample).toHaveCount(0);
  await expect(part(page, "salary")).toContainText("$11,670");
});

test("closing without an amount keeps none of the other choices", async ({ page }) => {
  await start(page);
  await open(page, "401(k)");
  await page.getByRole("radio", { name: "Roth, taxed now" }).click();
  await expect(page.getByRole("radio", { name: "Roth, taxed now" })).toBeChecked();
  await button(page, "Cancel").click();
  await open(page, "HSA");
  await page.getByRole("radio", { name: "Me and family" }).click();
  await page.keyboard.press("Escape");
  await expect(editor(page)).toHaveCount(0);
  const { choices } = (await saved(page)).person;
  expect(choices.type401k).toEqual({ value: "traditional", source: "assumed" });
  expect(choices.hsaCoverage).toEqual({ value: "self", source: "assumed" });
  // Chosen first, it's saved along with the amount.
  await open(page, "401(k)");
  await page.getByRole("radio", { name: "Roth, taxed now" }).click();
  await field(page, "Share of salary you put in").fill("8");
  await doneButton(page).click();
  expect((await saved(page)).person.choices.type401k?.value).toBe("roth");
});

test("a bonus removed in another tab stays removed", async ({ page, context }) => {
  await start(page);
  await add(page, "Bonus", BONUS, "10");
  await choose(page, "bonus");
  await field(page, BONUS).fill("12");
  const other = await context.newPage();
  await other.goto("/");
  await choose(other, "bonus");
  await button(other, "Remove bonus").click();
  await expect(part(page, "bonus")).toHaveCount(0);
  await field(page, BONUS).press("End");
  await field(page, BONUS).press("x");
  await expect(field(page, BONUS)).toHaveValue("12x");
  expect(await piece(page, "bonus")).toBeUndefined();
});

test("a grant switched to shares and back shows its saved amount", async ({ page }) => {
  await start(page);
  await add(page, "Stock", STOCK, "200000");
  await choose(page, "vesting");
  await page.getByRole("radio", { name: "Shares" }).check();
  await expect(field(page, STOCK)).toHaveValue("");
  await page.getByRole("radio", { name: "Dollars" }).check();
  await expect(field(page, STOCK)).toHaveValue("200,000");
  await doneButton(page).click();
  await expect(editor(page)).toHaveCount(0);
});

test("tapping a bar that barely shows above the questions opens it", async ({ page }) => {
  test.skip(!isPhone(page), "Questions sit beside the flow on wide screens");
  await fullJob(page);
  await openCell(page, "taxes");
  await choose(page, "cash");
  await expect(editor(page)).toContainText("a month");
  const target = part(page, "federal");
  await expect(async () => {
    const [bar, panel] = [await target.boundingBox(), await editor(page).boundingBox()];
    const by = (bar?.y ?? 0) + 12 - (panel?.y ?? 0);
    await page.evaluate((top) => scrollBy({ top, behavior: "instant" }), by);
    expect(Math.abs(by)).toBeLessThan(1);
  }).toPass({ timeout: 3000 });
  const bar = await target.boundingBox();
  await page.mouse.move(200, (bar?.y ?? 0) + 6);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
  await expect(editor(page).getByRole("heading").first()).toHaveText("Federal income tax");
});

test("from savings asks about an after-tax 401(k) and an HSA", async ({ page }) => {
  await start(page, "30000", "TX");
  await open(page, "401(k)");
  await field(page, "Extra after-tax 401(k), per year").fill("29000");
  await doneButton(page).click();
  await add(page, "HSA", "What you put in, per year", "4000");
  await choose(page, "fromSavings");
  await expect(field(page, "Monthly spending")).toBeVisible();
  await field(page, "What you put in an HSA, per year").fill("3000");
  // Emptying a field doesn't take its question away.
  const afterTax = field(page, "Extra after-tax 401(k), per year");
  await afterTax.fill("");
  await expect(afterTax).toBeFocused();
  await expect(part(page, "fromSavings")).toHaveCount(0);
  await doneButton(page).click();
  await expect(editor(page)).toHaveCount(0);
});

test.describe("a 401(k) match", () => {
  const ADDS = "How much your employer adds";
  const LIMIT = "Up to how much of your salary";
  /** On phones, it's a line in the 401(k)'s cell. */
  const expectMatchSaved = async (page: Page, amount: string) => {
    await openCell(page, "matchSaved");
    const line = page.locator(".flow-cells li", { hasText: "Employer match" });
    await expect(isPhone(page) ? line : part(page, "matchSaved")).toContainText(amount);
  };
  test("is offered after a 401(k), and never changes take-home cash", async ({ page }) => {
    await start(page);
    await more(page).click();
    await expect(button(page, "Add 401(k) match")).toHaveCount(0);
    await add(page, "401(k)", "Share of salary you put in", "10");
    // The dollars stay put. The percent beside them falls, since the match is part of the pay it's out of.
    const dollars = async () => (await part(page, "cash").innerText()).match(/\$[\d,]+/)?.[0];
    const cash = await dollars();
    expect(cash).toBeTruthy();
    await open(page, "401(k) match");
    await field(page, ADDS).fill("50");
    await doneButton(page).click();
    await expect(page.getByText("Enter a limit, like 6.")).toBeVisible();
    expect(await piece(page, "employerSavings")).toBeUndefined();
    await field(page, LIMIT).fill("6");
    await expect(page.getByText("At most $4,500 a year from your employer.")).toBeVisible();
    await doneButton(page).click();
    await expect(part(page, "match")).toContainText("$380");
    await expectMatchSaved(page, "$380");
    expect(await dollars()).toBe(cash);
    await expect(total(page, "Take-home")).toContainText(cash ?? "");
    // $12,500 of salary and $375 of match, counted once.
    await expect(total(page, "Total pay")).toContainText("$12,880");
  });
  test("can have a second step", async ({ page }) => {
    await start(page, "100000", "TX");
    await add(page, "401(k)", "Share of salary you put in", "5");
    await open(page, "401(k) match");
    await field(page, ADDS).fill("100");
    await field(page, LIMIT).fill("3");
    await button(page, "Add a second step").click();
    const [next, more] = ["How much it adds after that", "On how much more of your salary"];
    await expect(field(page, next)).toBeFocused();
    await expect(editor(page).getByRole("textbox")).toHaveCount(4);
    await doneButton(page).click();
    await expect(page.getByText(/^Enter an amount, or choose “Remove second step”/)).toBeVisible();
    await field(page, next).fill("50");
    await field(page, more).fill("2");
    await expect(
      page.getByText("At most $4,000 a year from your employer, with both steps."),
    ).toBeVisible();
    await doneButton(page).click();
    await button(page, "Yearly").click();
    await expect(part(page, "match")).toContainText("$4,000");
    await expectMatchSaved(page, "$4,000");
    await page.reload();
    await choose(page, "match");
    await expect(field(page, more)).toHaveValue("2");
    await button(page, "Remove second step").click();
    await expect(field(page, next)).toHaveCount(0);
    await expect(button(page, "Add a second step")).toBeFocused();
    await doneButton(page).click();
    // The page opens by the month again after a reload.
    await button(page, "Yearly").click();
    await expect(part(page, "match")).toContainText("$3,000");
  });
  test.describe("with two steps", () => {
    const NEXT = "How much it adds after that";
    const both = (page: Page) =>
      page.getByText("At most $4,000 a year from your employer, with both steps.");
    /** The two limits, first and second, whatever their unit is now. */
    const limit = (page: Page, step: 0 | 1) =>
      editor(page)
        .getByRole("textbox")
        .nth(step ? 3 : 1);
    type Limit = { unit: string; amount: number };
    const limits = async (page: Page) => {
      const { match401k } = (await piece(page, "employerSavings")) as unknown as {
        match401k: { limit: { value: Limit }; next: { limit: { value: Limit } } | null };
      };
      return [match401k.limit.value, match401k.next?.limit.value];
    };
    /** What each limit is worth on $100,000. */
    const worth = async (page: Page) =>
      (await limits(page)).map(
        (l) => l && Math.round(l.amount * (l.unit === "percent" ? 1000 : 1)),
      );
    const inPercent = [3, 2].map((amount) => ({ unit: "percent", amount }));
    const inDollars = [3000, 2000].map((amount) => ({ unit: "dollars", amount }));

    test.beforeEach(async ({ page }) => {
      await start(page, "100000", "TX");
      await add(page, "401(k)", "Share of salary you put in", "5");
      await open(page, "401(k) match");
      await field(page, ADDS).fill("100");
      await field(page, LIMIT).fill("3");
      await button(page, "Add a second step").click();
      await field(page, NEXT).fill("50");
      await limit(page, 1).fill("2");
      await doneButton(page).click();
      await choose(page, "match");
    });

    test("a typed $ or % changes both limits", async ({ page }) => {
      await limit(page, 0).selectText();
      await page.keyboard.type("$3,000");
      await expect(field(page, "On how much more of what you put in")).toHaveValue("2,000");
      await expect(both(page)).toBeVisible();
      expect(await limits(page)).toEqual(inDollars);
      await limit(page, 0).selectText();
      await page.keyboard.type("3%");
      await expect(field(page, "On how much more of your salary")).toHaveValue("2");
      await expect(both(page)).toBeVisible();
      expect(await limits(page)).toEqual(inPercent);
    });
    test("erased limits go back to what they were worth", async ({ page }) => {
      await limit(page, 0).fill("$3,000");
      await limit(page, 0).fill("");
      expect(await limits(page)).toEqual(inPercent);
      await limit(page, 1).fill("");
      await limit(page, 0).fill("3,000");
      expect(await limits(page)).toEqual(inDollars);
      // Leaving without fixing the blank one.
      await page.reload();
      await button(page, "Yearly").click();
      await expect(part(page, "match")).toContainText("$4,000");
      await choose(page, "match");
      await expect(both(page)).toBeVisible();
      // Another answer keeps them too.
      await limit(page, 0).fill("4%");
      await limit(page, 0).fill("");
      await field(page, ADDS).fill("75");
      expect(await worth(page)).toEqual([3000, 2000]);
    });
    test("no limit is saved in a unit it wasn't entered in, in any order", async ({ page }) => {
      test.slow();
      const isPercent = () => page.getByRole("radio", { name: "Percent of salary" }).isChecked();
      const other = { true: "Dollars", false: "Percent of salary" };
      /** Each returns what it makes a limit worth. Erasing keeps something it was worth before. */
      const type = async (step: 0 | 1, percent: string, dollars: string) => {
        const text = (await isPercent()) ? percent : dollars;
        await limit(page, step).fill(text);
        return text === percent ? Number(percent) * 1000 : Number(dollars);
      };
      const actions: [step: 0 | 1 | null, () => Promise<number | null>][] = [
        [
          0,
          () =>
            limit(page, 0)
              .fill("$4,000")
              .then(() => 4000),
        ],
        [
          0,
          () =>
            limit(page, 0)
              .fill("5%")
              .then(() => 5000),
        ],
        [0, () => type(0, "6", "6000")],
        [
          0,
          () =>
            limit(page, 0)
              .fill("")
              .then(() => null),
        ],
        [1, () => type(1, "1", "1000")],
        [
          1,
          () =>
            limit(page, 1)
              .fill("")
              .then(() => null),
        ],
        [
          null,
          async () => {
            const name = other[`${await isPercent()}`];
            await page.getByRole("radio", { name }).check({ force: true });
            return null;
          },
        ],
      ];
      const seen = [new Set([3000]), new Set([2000])] as const;
      const done: number[] = [];
      for (const a of actions.keys())
        for (const b of actions.keys())
          for (const c of actions.keys())
            for (const i of [a, b, c]) {
              const [step, act] = actions[i] ?? [null, async () => null];
              const made = await act();
              done.push(i);
              if (step != null && made != null) seen[step].add(made);
              const now = await worth(page);
              const where = `after ${done.slice(-6).join(", ")}`;
              if (step != null && made != null) expect(now[step], where).toBe(made);
              for (const s of [0, 1] as const) expect([...seen[s]], where).toContain(now[s]);
            }
    });
    test("a second limit that isn't saved yet keeps its worth too", async ({ page }) => {
      await button(page, "Remove second step").click();
      await button(page, "Add a second step").click();
      await limit(page, 1).fill("2");
      await limit(page, 0).fill("$4,000");
      await limit(page, 0).fill("");
      expect(await limits(page)).toEqual([inPercent[0], undefined]);
      await field(page, NEXT).fill("50");
      expect(await worth(page)).toEqual([3000, 2000]);
      await limit(page, 0).fill("4%");
      expect(await worth(page)).toEqual([4000, 2000]);
    });
    test("a limit changed in another tab keeps its own unit", async ({ page, context }) => {
      const tab = await context.newPage();
      await tab.goto("/");
      await choose(tab, "match");
      await limit(page, 0).fill("$4,000");
      await expect(limit(tab, 1)).toHaveValue("2,000");
      await limit(tab, 1).fill("1,000");
      await expect(limit(page, 1)).toHaveValue("1,000");
      await limit(page, 0).fill("");
      expect(await worth(page)).toEqual([4000, 1000]);
      await limit(tab, 0).fill("5%");
      await limit(page, 1).fill("1,500");
      const [first, second] = await worth(page);
      expect(first).toBe(5000);
      expect([1500, 1000]).toContain(second);
    });
  });
  test("is worth the same with its limit in dollars, and can be removed", async ({ page }) => {
    await start(page);
    await add(page, "401(k)", "Share of salary you put in", "10");
    await open(page, "401(k) match");
    await field(page, ADDS).fill("50");
    await field(page, LIMIT).fill("6");
    await page.getByRole("radio", { name: "Dollars" }).check();
    await expect(field(page, "Up to how much of what you put in")).toHaveValue("9,000");
    await expect(part(page, "match")).toContainText("$380");
    await doneButton(page).click();
    await part(page, isPhone(page) ? "match" : "matchSaved").click();
    await button(page, "Remove 401(k) match").click();
    await expect(part(page, "match")).toHaveCount(0);
    expect(await piece(page, "employerSavings")).toBeUndefined();
  });
});

test.describe("a stock purchase plan", () => {
  test("shows the discount, then the shares when they're kept", async ({ page }) => {
    await start(page);
    await add(page, "Stock purchase plan", "Share of salary you put in", "10");
    await expect(part(page, "purchasePlan")).toContainText("$220");
    await expect(part(page, "planShares")).toHaveCount(0);
    await choose(page, "purchasePlan");
    await page.getByRole("radio", { name: "Kept" }).check();
    await expect(part(page, "planShares")).toContainText("$1,470");
    await field(page, "Discount on the share price").fill("20");
    await doneButton(page).click();
    await expect(page.getByText(/^Enter 15% or less/)).toBeVisible();
    await field(page, "Discount on the share price").fill("10");
    await doneButton(page).click();
    await expect(part(page, "planShares")).toContainText("$1,390");
    await page.reload();
    await expect(part(page, "planShares")).toContainText("$1,390");
  });
});

test("a match and a stock plan add nothing to the screen until they're added or suggested", async ({
  page,
}) => {
  await start(page);
  await add(page, "Bonus", BONUS, "10");
  await add(page, "Stock", STOCK, "200000");
  await add(page, "401(k)", "Share of salary you put in", "10");
  const ours = page.locator("main").getByText(/match|purchase plan|discount/i);
  await expect(ours.filter({ visible: true })).toHaveCount(0);
  await more(page).click();
  for (const name of ["Add 401(k) match", "Add stock purchase plan"])
    await expect(button(page, name)).toBeVisible();
});

test("pay saved before there were stock plan shares to keep still opens", async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    const record = JSON.parse(localStorage.getItem("comp-calculator") ?? "null");
    delete record.person.choices.whenPlanBuys;
    localStorage.setItem("comp-calculator", JSON.stringify({ ...record, version: 2 }));
  });
  await page.reload();
  await expect(part(page, "salary")).toContainText("$12,500");
  await add(page, "Stock purchase plan", "Share of salary you put in", "10");
  expect((await saved(page)).person.choices.whenPlanBuys?.value).toBe("sellAll");
});

test("Max fills in the most allowed, and follows the age until an amount is typed", async ({
  page,
}) => {
  await start(page, "180000", "TX");
  await open(page, "401(k)");
  const share = field(page, "Share of salary you put in");
  await button(page, "Max 401(k)").click();
  await expect(share).toHaveValue("14.167");
  await expect(share).toHaveAccessibleDescription(/\$25,500 a year, the 2027 IRS limit/);
  await button(page, "Max after-tax 401(k)").click();
  await expect(field(page, "Extra after-tax 401(k), per year")).toHaveValue("49,500");
  await doneButton(page).click();
  // The age is a guess, and it decides the limit, so it can be changed.
  await page.getByRole("button", { name: /^(Your age|you’re 30)/ }).click();
  await page.getByRole("textbox", { name: "Your age" }).fill("52");
  await doneButton(page).click();
  await choose(page, "k401");
  await expect(share).toHaveValue("18.889");
  await share.fill("10");
  await expect(share).not.toHaveAccessibleDescription(/IRS limit/);
  await doneButton(page).click();
  expect((await saved(page)).person.choices).toMatchObject({
    percent401k: { value: 10 },
    afterTax401kYearly: { value: "max" },
  });
});
