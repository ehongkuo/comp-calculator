import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { choose, openCell } from "./cells";

// The home page, used the way a person would. Every number is made up.

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 600;
const flow = (page: Page) => page.getByRole("group", { name: "Where the money goes" });
const part = (page: Page, name: string) => flow(page).getByRole("button", { name });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** Shows what else could be added. It says "Add something else" when there's no pay left above it. */
const more = (page: Page) => page.locator("[data-more]");
/** Finishes the open group of questions, as in "Done with stock". */
const doneButton = (page: Page) =>
  page.locator(".editor").getByRole("button", { name: /^(Done with |Close$)/ });
const editor = (page: Page) => page.locator(".editor");
const sample = (page: Page) => page.getByRole("heading", { name: /^Sample: a \$180,000 job/ });
const title = (page: Page) =>
  page.getByRole("heading", { name: /you’d keep \$\d+ of your next \$1,000$/i });
const total = (page: Page, name: string) => page.locator(".flow-totals > div", { hasText: name });
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("comp-calculator") ?? "null"));
const picture = (page: Page, name: string, fullPage = false) =>
  page.screenshot({
    path: `screenshots/home-${name}-${page.viewportSize()?.width}px.png`,
    fullPage,
  });

const start = async (page: Page, salary = "150000", state = "CA") => {
  await page.goto("/");
  await page.getByLabel("Yearly salary").fill(salary);
  await page.getByLabel("State you work in").selectOption(state);
};
/** The button that adds a kind of pay: one of those on screen, or one behind "More". */
const offer = async (page: Page, name: string) => {
  const label = new RegExp(`^Add ${name.replace(/[()]/g, "\\$&")}$`, "i");
  const wanted = page.locator(".next").getByRole("button", { name: label });
  if (!(await wanted.count())) await more(page).click();
  return wanted;
};
const open = async (page: Page, name: string) => (await offer(page, name)).click();
const add = async (page: Page, piece: string, label: string, amount: string) => {
  await open(page, piece);
  await page.getByLabel(label, { exact: true }).fill(amount);
  await doneButton(page).click();
};
const STOCK = "Stock grant, total over 4 years";

/** Nothing cut off, big enough targets, four questions at most, sums that add up and nothing axe can find. */
async function expectSound(page: Page) {
  const found = await page.evaluate(() => {
    const seen = (e: Element) => e.checkVisibility() && e.getClientRects().length > 0;
    const all = (selector: string) => [...document.querySelectorAll(selector)].filter(seen);
    const box = (e: Element) => (e.closest("label:has(> input)") ?? e).getBoundingClientRect();
    const text = (e: Element) => Number.parseFloat(getComputedStyle(e).fontSize);
    return {
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      small: all("button, input, select, summary")
        .filter((e) => box(e).width < 43.9 || box(e).height < 43.9)
        .map((e) => `${e.outerHTML.slice(0, 80)} ${box(e).width}x${box(e).height}`),
      cutOff: all("button, h1, h2, h3, p, label, legend")
        .filter((e) => !e.closest(".visually-hidden"))
        .filter((e) => {
          const { left, right } = e.getBoundingClientRect();
          return left < -0.5 || right > innerWidth + 0.5 || e.scrollWidth > e.clientWidth + 1;
        })
        .map((e) => e.textContent),
      smallText: all("main *")
        .filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()))
        .filter((e) => text(e) < 14)
        .map((e) => e.textContent),
      smallInputs: all("input[type=text], select").filter((e) => text(e) < 16).length,
      questions: all(".field").length,
    };
  });
  const { questions, ...problems } = found;
  expect(problems).toEqual({ sideways: 0, small: [], cutOff: [], smallText: [], smallInputs: 0 });
  expect(questions).toBeLessThanOrEqual(4);

  if (await flow(page).count()) {
    const amounts = await flow(page)
      // In cells, the taxes are one cell, and each tax is a line inside it.
      .locator("[data-part]:not(li *)")
      .evaluateAll((parts) =>
        parts.map((e): [string, number] => [
          (e as HTMLElement).dataset.part ?? "",
          Number(
            e
              .querySelector("small")
              ?.textContent?.match(/\$([\d,]+)/)?.[1]
              ?.replace(/,/g, ""),
          ),
        ]),
      );
    const value = Object.fromEntries(amounts);
    const sum = (ids: string[]) => ids.reduce((n, id) => n + (value[id] ?? 0), 0);
    expect(
      sum("salary bonus oneTimeCash fromSavings purchasePlan match vesting".split(" ")),
      "in and out",
    ).toBe(
      sum([
        ..."spending cash k401 matchSaved afterTax401k hsa planShares stock".split(" "),
        ...(value.federal == null ? ["taxes"] : ["federal", "state", "payroll"]),
      ]),
    );
  }
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

test("from arriving to a full job in 10 interactions, counting every tap", async ({ page }) => {
  let count = 0;
  const did = async (action: Promise<unknown>) => {
    count++;
    await action;
  };
  await page.goto("/");
  await expect(sample(page)).toBeVisible();
  // The sample's picture is on the first screen, not below it.
  const top = (await part(page, "Take-home cash").boundingBox())?.y ?? Number.NaN;
  expect(top).toBeLessThan((page.viewportSize()?.height ?? 0) - 100);
  await picture(page, "1-arriving");
  await expectSound(page);

  // The sample goes all at once, and none of it is kept.
  await did(page.getByLabel("Yearly salary").fill("150000"));
  await expect(title(page)).toContainText("Before state tax, you’d keep");
  await expect(total(page, "Taxes")).toContainText("no state tax yet");
  await openCell(page, "taxes");
  await expect(part(page, "State income tax")).toHaveCount(0);
  await expectSound(page);
  await did(page.getByLabel("State you work in").selectOption("CA"));
  await expect(title(page)).toHaveText(/^You’d keep/);
  await expect(total(page, "Taxes")).not.toContainText("no state tax yet");
  await expect(part(page, "State income tax")).toBeVisible();
  await expect(sample(page)).toHaveCount(0);
  await expect(part(page, "Salary")).toContainText("$12,500");
  for (const gone of ["Bonus", "Stock vesting", "401(k)"])
    await expect(part(page, gone)).toHaveCount(0);
  const { jobs, person } = await saved(page);
  expect(jobs).toHaveLength(1);
  expect(jobs[0].id).not.toBe("sample");
  expect(jobs[0].pay.map((p: { kind: string }) => p.kind)).toEqual(["salary"]);
  expect(person.choices.percent401k).toEqual({ value: 0, source: "assumed" });
  await picture(page, "2-two-answers");
  await expectSound(page);

  await did(button(page, "Add stock").click());
  await expect(page.getByLabel(STOCK, { exact: true })).toBeFocused();
  await did(page.getByLabel(STOCK, { exact: true }).fill("240k"));
  await did(page.getByRole("radio", { name: "More later" }).click());
  await picture(page, "3-adding-stock");
  await expectSound(page);
  await did(editor(page).getByRole("button", { name: "Bonus" }).click());
  await did(page.getByLabel("Yearly bonus", { exact: true }).fill("12"));
  await expect(part(page, "Bonus")).toContainText("$1,500");
  await expectSound(page);
  await did(editor(page).getByRole("button", { name: "401(k)" }).click());
  await did(page.getByLabel("Share of salary you put in").fill("8"));
  await picture(page, "3-adding-401k");
  await expectSound(page);
  await did(doneButton(page).click());
  expect(count).toBeLessThanOrEqual(10);

  await expect(editor(page)).toHaveCount(0);
  await expect(part(page, "401(k)")).toContainText("$1,000");
  await expect(part(page, "Stock vesting")).toContainText("$1,000");
  await page.evaluate(() => scrollTo(0, 0));
  await picture(page, "4-full-job", true);
  await expectSound(page);

  await page.reload();
  await expect(part(page, "Stock vesting")).toContainText("$1,000");
  await expect(sample(page)).toHaveCount(0);
  await expect(page.locator(".answers")).toContainText("$240,000");
  await expect(page.locator(".answers")).toContainText("12%");
});

test("after finishing a section, the next kinds of pay are there without another tap", async ({
  page,
}) => {
  await start(page);
  const next = page.getByRole("region", { name: "What to look at next" });
  await expect(next.getByRole("button")).toHaveText(["Add stock", "Add something else"]);
  await button(page, "Add stock").click();
  await page.getByLabel(STOCK, { exact: true }).fill("200000");
  await button(page, "Done with stock").click();
  await expect(next.getByRole("button")).toHaveText(["Try 30% lower", "Bonus", "401(k)", "More"]);
  await expectSound(page);

  // Backing out goes back to the button, and "More" adds the rest after it.
  await button(page, "Add bonus").click();
  await button(page, "Cancel").click();
  await expect(button(page, "Add bonus")).toBeFocused();
  await button(page, "More to add").click();
  await expect(button(page, "Add sign-on cash")).toBeFocused();
  await expect(next.getByRole("button")).toHaveText([
    "Try 30% lower",
    "Bonus",
    "401(k)",
    "Sign-on",
    "HSA",
    "Stock purchase plan",
    "Start date",
    "A move to another state",
    "Pay from an earlier job",
  ]);
  await picture(page, "more-to-add");
  await expectSound(page);
  await add(page, "Bonus", "Yearly bonus", "10");
  await expect(next.getByRole("button")).toHaveText(["Try 30% lower", "401(k)", "Sign-on", "More"]);
});

test("a state chosen first waits for the salary", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("State you work in").selectOption("TX");
  await expect(sample(page)).toBeVisible();
  const salary = page.getByLabel("Yearly salary");
  await salary.pressSequentially("840");
  await expect(sample(page), "a half-typed salary").toBeVisible();
  await salary.fill("");
  await salary.pressSequentially("84000");
  await expect(title(page)).toBeVisible();
  await expect(salary).toBeFocused();
  await expect(salary).toHaveValue("84000");
  await salary.blur();
  await expect(salary).toHaveValue("84,000");
});

test.describe("changing answers", () => {
  test.beforeEach(async ({ page }) => {
    await start(page);
    await add(page, "Bonus", "Yearly bonus", "12");
    await add(page, "Stock", STOCK, "240000");
  });

  test("tapping a part opens its questions, and other answers stay", async ({ page }) => {
    const stock = await part(page, "Stock vesting").textContent();
    await part(page, "Bonus").click();
    await expect(part(page, "Bonus")).toHaveAttribute("aria-pressed", "true");
    await expect(editor(page)).toContainText("$1,500 a month");
    if (isPhone(page)) {
      // The bar they tapped stays in view above the questions.
      // The page scrolls to it a frame after the questions open.
      await expect(async () => {
        const bar = await part(page, "Bonus").boundingBox();
        const panel = await editor(page).boundingBox();
        expect(bar?.y).toBeGreaterThanOrEqual(0);
        expect((bar?.y ?? 0) + (bar?.height ?? 0)).toBeLessThanOrEqual(panel?.y ?? 0);
      }).toPass({ timeout: 1000 });
    }
    await picture(page, "5-editing");
    await expectSound(page);
    await page.getByRole("radio", { name: "Dollars" }).check();
    await expect(page.getByLabel("Yearly bonus", { exact: true })).toHaveValue("18,000");
    await page.getByLabel("Yearly bonus", { exact: true }).fill("24000");
    await expect(part(page, "Bonus")).toContainText("$2,000");
    await expect(editor(page)).toContainText("$2,000 a month");
    await doneButton(page).click();
    await expect(part(page, "Bonus")).toBeFocused();
    expect(await part(page, "Stock vesting").textContent()).toBe(stock);
  });

  test("every part opens something, and Escape goes back to it", async ({ page }) => {
    const ids = await flow(page)
      .locator("[data-part]")
      .evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.part));
    expect(ids.length).toBeGreaterThan(isPhone(page) ? 5 : 7);
    for (const id of ids) {
      let target = flow(page).locator(`[data-part="${id}"]`);
      await target.focus();
      // On phones, a place money goes opens first. What's inside can be changed.
      if ((await target.getAttribute("aria-expanded")) === "false") {
        await page.keyboard.press("Enter");
        await expect(target).toHaveAttribute("aria-expanded", "true");
        await expect(target).toBeFocused();
        target = flow(page).locator(
          `section:has([data-part="${id}"]) :is(li button, [data-change])`,
        );
        target = target.first();
        await page.keyboard.press("Tab");
        await expect(target).toBeFocused();
      }
      await page.keyboard.press("Enter");
      await expect(editor(page).getByRole("heading").first()).not.toBeEmpty();
      await expect(editor(page)).toContainText("a month");
      expect(await editor(page).evaluate((e) => e.contains(document.activeElement))).toBe(true);
      await page.keyboard.press("Escape");
      await expect(editor(page)).toHaveCount(0);
      await expect(target).toBeFocused();
    }
  });

  test("a piece can be removed, and offered again", async ({ page }) => {
    await part(page, "Bonus").click();
    await button(page, "Remove bonus").click();
    await expect(part(page, "Bonus")).toHaveCount(0);
    await expect(await offer(page, "Bonus")).toBeVisible();
    await expect(part(page, "Stock vesting")).toBeVisible();
  });

  test("a guess is listed, and leaves the list once it's answered", async ({ page }) => {
    const guesses = page.getByRole("region", { name: "We assumed" });
    const filing = guesses.locator('[data-topic="filing"]');
    // One mark on the total covers every tax in it.
    await expect(total(page, "Taxes")).toContainText("estimate");
    await openCell(page, "taxes");
    await expect(part(page, "Federal income tax")).not.toContainText("estimate");
    await filing.click();
    await page.getByRole("radio", { name: "Married, filing together" }).click();
    await expect(filing).toHaveCount(0);
    await doneButton(page).click();
    await expect(page.locator(".answers")).toContainText("Married, together");
    // The tax rules can't be changed, so they open the explanation.
    await guesses.getByRole("button", { name: /2027/ }).click();
    await expect(page.getByText(/^Tax rules are for 2027, last checked/)).toBeVisible();
    await expect(page.getByText("How we worked this out")).toBeFocused();
    await expectSound(page);
  });

  test("shares need a price before they count", async ({ page }) => {
    const before = await part(page, "Stock vesting").textContent();
    await part(page, "Stock vesting").click();
    await page.getByRole("radio", { name: "Shares" }).check();
    await page.getByLabel(STOCK, { exact: true }).fill("4000");
    await expectSound(page);
    expect(await part(page, "Stock vesting").textContent()).toBe(before);
    await doneButton(page).click();
    await expect(page.getByLabel("Share price today")).toBeFocused();
    await expect(page.getByText("Enter a share price, like 50.")).toBeVisible();
    await page.getByLabel("Share price today").fill("90");
    await doneButton(page).click();
    // 4,000 shares at $90 is $360,000, a quarter of it in year 1.
    await expect(part(page, "Stock vesting")).toContainText("$7,500");
    await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "$90");
  });

  test("a new share price changes what a grant is worth", async ({ page }) => {
    const more = page.getByRole("button", { name: /^Show \d more/ });
    if (await more.count()) await more.click();
    await page.locator('[data-topic="prices"]').click();
    await page.getByLabel("Share price today").fill("75");
    await page.getByLabel("Share price when it was granted").fill("50");
    await doneButton(page).click();
    // $60,000 a year at grant, worth half as much again.
    await expect(part(page, "Stock vesting")).toContainText("$7,500");
  });

  test("clearing brings the sample back, and nothing stays saved", async ({ page }) => {
    await button(page, "Clear my data").click();
    await expect(page.getByText("Clear everything you entered?")).toBeFocused();
    await picture(page, "clearing", true);
    await expectSound(page);
    await button(page, "Yes, clear it").click();
    await expect(sample(page)).toBeVisible();
    await expect(page.getByText("Your data is cleared.")).toBeFocused();
    await expect(page.getByLabel("Yearly salary")).toHaveValue("");
    await expect(page.getByLabel("State you work in")).toHaveValue("");
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    await page.reload();
    await expect(sample(page)).toBeVisible();
  });
});

test("the whole path works by keyboard", async ({ page }) => {
  await page.goto("/");
  const tabTo = async (name: string) => {
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const [text, ring] = await page.evaluate(() => {
        const e = document.activeElement as HTMLElement;
        const labels = "labels" in e ? ((e as HTMLInputElement).labels ?? []) : [];
        const boxes = [e, e.parentElement, e.nextElementSibling].filter((b) => b != null);
        return [
          e.getAttribute("aria-label") ?? labels[0]?.textContent ?? e.textContent,
          boxes.some((b) => getComputedStyle(b).outlineStyle === "solid"),
        ] as const;
      });
      expect(ring, `focus shows on ${text}`).toBe(true);
      if (text === name) return;
    }
    throw new Error(`Tab never reached ${name}`);
  };
  // The page draws itself just after it loads, and Tab has nowhere to go until then.
  await expect(page.getByLabel("Yearly salary")).toBeVisible();
  await tabTo("Yearly salary");
  await page.keyboard.type("150k");
  await tabTo("State you work in");
  await page.keyboard.type("Cali");
  await expect(title(page)).toBeVisible();
  await tabTo("Add stock");
  await page.keyboard.press("Enter");
  // The questions load once the page is idle, which can come after this on a slow computer.
  await expect(page.getByLabel(STOCK, { exact: true })).toBeFocused();
  await page.keyboard.type("200k");
  // The years are inside the amount's label, just before it.
  const years = page.getByLabel("Years the grant covers");
  await page.keyboard.press("Shift+Tab");
  await expect(years).toBeFocused();
  await page.keyboard.type("3");
  await expect(page.getByLabel("Stock grant, total over 3 years", { exact: true })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("4");
  await expect(years).toHaveValue("4");
  await tabTo("Dollars");
  await page.keyboard.press("Tab");
  // Past "Another split", whose own questions come and go without taking the focus.
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("radio", { name: "More up front" })).toBeChecked();
  await tabTo("Done with stock");
  await page.keyboard.press("Enter");
  await expect(editor(page)).toHaveCount(0);
  await expect(part(page, "Stock vesting")).toBeVisible();
  await expect(page.locator('.answers [data-edit="stock"]')).toContainText("$200,000");
  // Focus lands somewhere useful, since the button that opened this is gone.
  await expect(page.locator('.answers [data-edit="stock"]')).toBeFocused();
  // Enter in a field is the same as Done.
  await page.keyboard.press("Enter");
  await expect(editor(page)).toBeVisible();
  await page.getByLabel(STOCK, { exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(editor(page)).toHaveCount(0);
});

test("mistakes are explained beside the field, once typing is finished", async ({ page }) => {
  await start(page);
  await open(page, "Bonus");
  const bonus = page.getByLabel("Yearly bonus", { exact: true });
  await bonus.fill("abc");
  await expect(bonus).toHaveAttribute("aria-invalid", "false");
  await doneButton(page).click();
  await expect(bonus).toBeFocused();
  await expect(bonus).toHaveAttribute("aria-invalid", "true");
  await expect(bonus).toHaveAccessibleDescription("Enter a number, like 10.");
  await picture(page, "mistake");
  await expectSound(page);
  await bonus.fill("900");
  await bonus.blur();
  await expect(page.getByText("Enter 500% or less, or switch to $ for dollars.")).toBeVisible();
  await bonus.fill("10");
  await doneButton(page).click();
  await expect(part(page, "Bonus")).toContainText("$1,250");
});

test.describe("hard cases", () => {
  test("no bonus and no stock, in a state with no income tax", async ({ page }) => {
    await start(page, "120000", "TX");
    await expect(title(page)).toBeVisible();
    await openCell(page, "taxes");
    await expect(part(page, "State income tax")).toHaveCount(0);
    await expect(page.getByRole("slider")).toHaveCount(0);
    await picture(page, "hard-no-bonus-no-stock", true);
    await expectSound(page);
  });

  test("a $2,000,000 grant", async ({ page }) => {
    await start(page, "180000");
    await add(page, "Stock", STOCK, "2m");
    await expect(part(page, "Stock vesting")).toContainText("$41,670");
    await picture(page, "hard-2m-grant", true);
    await expectSound(page);
  });

  test("no salary", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("State you work in").selectOption("CA");
    await page.getByLabel("Yearly salary").fill("0");
    await page.getByLabel("Yearly salary").blur();
    await expect(page.getByText("Enter a yearly salary above $0.")).toBeVisible();
    await expect(sample(page)).toBeVisible();
    await picture(page, "hard-no-salary");
    await expectSound(page);
  });

  test("a state without rules asks for a rate, and leaves its tax out until then", async ({
    page,
  }) => {
    await start(page, "150000", "OR");
    await expect(title(page)).toContainText("Before state tax, you’d keep");
    await expect(page.getByText("Enter Oregon’s rate to add its tax.")).toBeVisible();
    await expect(total(page, "Taxes")).toContainText("no state tax yet");
    await expect(sample(page)).toHaveCount(0);
    await openCell(page, "taxes");
    await expect(part(page, "State income tax")).toHaveCount(0);
    await picture(page, "hard-state-needs-rate");
    await expectSound(page);
    const rate = page.getByLabel("Your state income tax rate");
    await rate.fill("6");
    // 6% of $12,500 a month.
    await expect(part(page, "State income tax")).toContainText("$750");
    await expect(total(page, "Taxes")).not.toContainText("no state tax yet");
    await picture(page, "hard-state-with-rate", true);
    await expectSound(page);
    // Another state doesn't take the rate over, and coming back brings it back.
    const state = page.getByLabel("State you work in");
    await state.selectOption("NJ");
    await expect(rate).toHaveValue("");
    await expect(part(page, "State income tax")).toHaveCount(0);
    await state.selectOption("OR");
    await expect(rate).toHaveValue("6");
    await page.reload();
    await openCell(page, "taxes");
    await expect(part(page, "State income tax")).toContainText("$750");
  });

  test("changing to a state without rules won't close without a rate", async ({ page }) => {
    await start(page);
    await choose(page, "state");
    await page.getByLabel("State you work in").selectOption("OR");
    await doneButton(page).click();
    await expect(page.getByLabel("Your state income tax rate")).toBeFocused();
    await expectSound(page);
    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Your state income tax rate")).toBeVisible();
    await expectSound(page);
  });

  test("everything at once, with a short list of guesses", async ({ page }) => {
    await start(page);
    await add(page, "Bonus", "Yearly bonus", "10");
    await add(page, "Stock", STOCK, "200000");
    await add(page, "Sign-on cash", "Sign-on or relocation cash", "30000");
    await add(page, "401(k)", "Share of salary you put in", "30");
    await open(page, "401(k) match");
    await page.getByLabel("How much your employer adds").fill("50");
    await page.getByLabel("Up to how much of your salary", { exact: true }).fill("6");
    await expectSound(page);
    await doneButton(page).click();
    await open(page, "Stock purchase plan");
    await page.getByLabel("Share of salary you put in").fill("10");
    await page.getByRole("radio", { name: "Kept" }).check();
    await expectSound(page);
    await doneButton(page).click();
    await add(page, "HSA", "What you put in, per year", "4000");
    await choose(page, "cash");
    await page.getByLabel("Monthly spending").fill("5000");
    await doneButton(page).click();
    // No pay is left to add, only dates and moves.
    const next = page.getByRole("region", { name: "What to look at next" });
    await expect(next.getByRole("button")).toHaveText(["Try 30% lower", "Add something else"]);
    await more(page).click();
    await expect(next.getByRole("button")).toHaveText([
      "Try 30% lower",
      "Start date",
      "A move to another state",
      "Pay from an earlier job",
    ]);
    await expect(page.getByText(/^401\(k\) stops at \$/)).toBeVisible();
    const guesses = page.getByRole("region", { name: "We assumed" }).getByRole("listitem");
    await picture(page, "hard-everything", true);
    await expectSound(page);
    await expect(guesses).toHaveCount(5);
    await page.getByRole("button", { name: /^Show \d more guesses$/ }).click();
    await expect(guesses.nth(3).getByRole("button")).toBeFocused();
    await expect(guesses).toHaveCount(10);
    await expectSound(page);
  });

  test("savings larger than the paycheck", async ({ page }) => {
    await start(page, "20000", "TX");
    await add(page, "401(k)", "Share of salary you put in", "100");
    await expect(part(page, "From savings")).toBeVisible();
    await picture(page, "hard-more-out-than-in", true);
    await expectSound(page);
  });

  test("twice the text size, and 200% zoom", async ({ page }) => {
    await start(page);
    await add(page, "Stock", STOCK, "200000");
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    await part(page, "Stock vesting").click();
    await picture(page, "large-text");
    await expectSound(page);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "";
    });
    if (isPhone(page)) return;
    await page.setViewportSize({ width: 640, height: 400 });
    await picture(page, "zoomed");
    await expectSound(page);
  });
});

test("the picture keeps up with typing", async ({ page }) => {
  await start(page);
  await add(page, "Bonus", "Yearly bonus", "10");
  await add(page, "Stock", STOCK, "200000");
  await part(page, "Salary").click();
  const slowest = await page.getByLabel("Yearly salary").evaluate(async (input) => {
    const field = input as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    const shown = () => document.querySelector('[data-part="salary"] small')?.textContent;
    const times: number[] = [];
    for (let salary = 150000; salary < 260000; salary += 10000) {
      const [before, from] = [shown(), performance.now()];
      set?.call(field, String(salary + 1200));
      field.dispatchEvent(new Event("input", { bubbles: true }));
      while (shown() === before) await new Promise(requestAnimationFrame);
      times.push(performance.now() - from);
    }
    return Math.max(...times);
  });
  expect(slowest).toBeLessThan(100);
});

test("motion ends on the right numbers, and never mixes in the sample", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page.getByLabel("State you work in").selectOption("CA");
  await page.evaluate(() => {
    const seen = new Set<string>();
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const salary = document.querySelector('[data-part="salary"] small')?.textContent;
      if (salary) seen.add(salary);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await page.getByLabel("Yearly salary").fill("150000");
  await expect(title(page)).toBeVisible();
  await page.waitForTimeout(400);
  const seen = await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen]);
  expect(seen).toHaveLength(1);
  expect(seen[0]).toContain("$12,500 a month");
  await add(page, "Bonus", "Yearly bonus", "12");
  await expect(part(page, "Bonus")).toContainText("$1,500");
});
