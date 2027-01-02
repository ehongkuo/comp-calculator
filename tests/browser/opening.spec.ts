import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { begin, salaryQuestion, stateQuestion } from "./begin";

// The two opening questions, on the built site. Every number is made up.

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const option = (page: Page, name: string) => page.getByRole("option", { name, exact: true });
const answers = (page: Page) => page.locator(".answers li");
const title = (page: Page) => page.locator("#money-flow-title");
/** What's filled in behind what they typed. */
const filledIn = (page: Page) => page.locator(".opening-rest b");
const saved = (page: Page) => page.evaluate(() => localStorage.getItem("comp-calculator"));
const goToState = async (page: Page, salary = "150000") => {
  await page.goto("/");
  await salaryQuestion(page).fill(salary);
  await page.keyboard.press("Enter");
  await expect(stateQuestion(page)).toBeFocused();
};
const expectSound = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  const { sideways, small } = await page.evaluate(() => ({
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    small: [...document.querySelectorAll(".home :is(button, input, [role=option])")]
      .filter((e) => e.checkVisibility())
      .map((e) => ({ text: e.textContent, box: e.getBoundingClientRect() }))
      .filter(({ box }) => box.width < 43.9 || box.height < 43.9)
      .map(({ text }) => text),
  }));
  expect(sideways, "pixels of sideways scroll").toBe(0);
  expect(small, "targets under 44px").toEqual([]);
};

for (const [typed, shows, rest, answer] of [
  ["180", "180", ",000", "$180,000"],
  ["95", "95", ",000", "$95,000"],
  ["180k", "180,000", "", "$180,000"],
  ["92.5k", "92,500", "", "$92,500"],
  ["$180,000", "180,000", "", "$180,000"],
  ["1250000", "1,250,000", "", "$1,250,000"],
  ["185500.50", "185,500.50", "", "$185,501"],
] as const)
  test(`typing ${typed} gives ${answer}`, async ({ page }) => {
    await page.goto("/");
    await salaryQuestion(page).pressSequentially(typed);
    await expect(salaryQuestion(page)).toHaveValue(shows);
    await expect(filledIn(page)).toHaveText(rest);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: /Change your salary$/ })).toContainText(answer);
  });

test("commas don't move the cursor while a salary is corrected", async ({ page }) => {
  await page.goto("/");
  await salaryQuestion(page).pressSequentially("150000");
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("8");
  await expect(salaryQuestion(page)).toHaveValue("180,000");
  const cursor = () => salaryQuestion(page).evaluate((e) => (e as HTMLInputElement).selectionStart);
  // Across the comma, which stays.
  await page.keyboard.press("End");
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Backspace");
  await expect(salaryQuestion(page)).toHaveValue("180,000");
  expect(await cursor()).toBe(3);
  await page.keyboard.press("Delete");
  expect(await cursor()).toBe(4);
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect(salaryQuestion(page)).toHaveValue("18,000");
  expect(await cursor()).toBe(2);
});

test("a salary it can't use says how to fix it, and waits until they go on", async ({ page }) => {
  await page.goto("/");
  const say = page.locator(".opening [role=status]");
  for (const [typed, error] of [
    ["", "Enter a yearly salary above $0."],
    ["0", "Enter a yearly salary above $0."],
    ["lots", "Enter a number, like 150,000 or 150k."],
    ["180.000,50", "Enter a number, like 150,000 or 150k."],
    ["12", "Enter the whole year, like 150,000 or 150k."],
    ["95.5", "Enter the whole year, like 150,000 or 150k."],
    ["180.", "Enter the whole year, like 150,000 or 150k."],
  ] as const) {
    await salaryQuestion(page).fill(typed);
    await expect(say, "not while typing").toHaveText(
      "You can add stock and bonus after. What you type stays in this browser.",
    );
    await button(page, "Continue").click();
    await expect(say).toContainText(error);
    await expect(salaryQuestion(page)).toBeFocused();
    await expect(salaryQuestion(page)).toHaveAttribute("aria-invalid", "true");
    await expect(salaryQuestion(page)).toHaveAccessibleDescription(new RegExp(error.slice(0, 20)));
    await expectSound(page);
  }
  expect(await saved(page)).toBeNull();
});

test("a state is found by its code, or the start of a word in its name", async ({ page }) => {
  await goToState(page);
  for (const [typed, state] of [
    ["ca", "California"],
    ["wash", "Washington"],
    ["york", "New York"],
    ["dc", "District of Columbia"],
    ["new j", "New Jersey"],
    ["California ", "California"],
    ["NYC", "New York"],
    ["new york city", "New York"],
    ["D.C.", "District of Columbia"],
    ["Washington, DC", "District of Columbia"],
  ] as const) {
    await stateQuestion(page).fill(typed);
    await expect(page.getByRole("option").first()).toHaveText(state);
    await expect(option(page, state)).toHaveAttribute("aria-selected", "true");
  }
  await stateQuestion(page).fill("TX");
  await page.keyboard.press("Enter");
  await expect(answers(page).nth(1)).toContainText("Texas");
  await expect(title(page)).toBeFocused();
});

test("the arrow keys choose between states that fit", async ({ page }) => {
  await goToState(page);
  await stateQuestion(page).pressSequentially("new");
  await expect(stateQuestion(page)).toHaveAttribute("aria-expanded", "true");
  const second = (await page.getByRole("option").nth(1).textContent()) ?? "";
  await page.keyboard.press("ArrowDown");
  await expect(option(page, second)).toHaveAttribute("aria-selected", "true");
  const active = await stateQuestion(page).getAttribute("aria-activedescendant");
  await expect(option(page, second)).toHaveAttribute("id", active ?? "");
  await page.keyboard.press("Enter");
  await expect(page.locator(".money-flow")).toBeVisible();
  expect(await page.locator(".answers, .basics").first().innerHTML()).toContain(second);
});

test("the arrow keys reach the states shown before anything is typed", async ({ page }) => {
  await goToState(page);
  await expect(page.getByRole("option", { selected: true })).toHaveCount(0);
  await page.keyboard.press("ArrowDown");
  await expect(option(page, "California")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowUp");
  await expect(option(page, "Massachusetts")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(answers(page).nth(1)).toContainText("Massachusetts");
});

test("keyboards that build up a word, as on Android, don't repeat it", async ({ page }) => {
  await page.goto("/");
  await expect(salaryQuestion(page)).toBeFocused();
  const keyboard = await page.context().newCDPSession(page);
  const compose = async (word: string) => {
    for (let i = 1; i <= word.length; i++)
      await keyboard.send("Input.imeSetComposition", {
        text: word.slice(0, i),
        selectionStart: i,
        selectionEnd: i,
      });
    await keyboard.send("Input.insertText", { text: word });
  };
  await compose("150000");
  await expect(salaryQuestion(page)).toHaveValue("150,000");
  await page.keyboard.press("Enter");
  await expect(stateQuestion(page)).toBeFocused();
  await compose("new yo");
  await expect(stateQuestion(page)).toHaveValue("new yo");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("State you work in")).toHaveValue("NY");
});

test("the line shows the focus, with and without an answer", async ({ page }) => {
  await page.goto("/");
  await expect(salaryQuestion(page)).toBeFocused();
  const look = () =>
    page.locator(".opening-line").evaluate((line) => {
      for (const motion of document.getAnimations()) motion.finish();
      const after = getComputedStyle(line, "::after");
      return `${getComputedStyle(line).borderBottomColor} ${after.transform}`;
    });
  for (const typed of ["", "150,000"]) {
    await salaryQuestion(page).fill(typed);
    const focused = await look();
    await salaryQuestion(page).blur();
    expect(await look(), typed).not.toBe(focused);
  }
});

test("an error shows above a phone's keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 400 });
  await goToState(page);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Type a state, or pick one below.")).toBeInViewport({ ratio: 1 });
});

test("half an answer saved before only leads to the other question", async ({ page }) => {
  await page.goto("/");
  await begin(page);
  const both = JSON.parse((await saved(page)) ?? "");
  for (const missing of ["pay", "places"] as const) {
    const half = structuredClone(both);
    half.jobs[0][missing] = [];
    await page.evaluate(
      (text) => localStorage.setItem("comp-calculator", text),
      JSON.stringify(half),
    );
    await page.reload();
    await expect(missing === "pay" ? salaryQuestion(page) : stateQuestion(page)).toBeFocused();
    await page.keyboard.type(missing === "pay" ? "150" : "ca");
    await page.keyboard.press("Enter");
    await expect(answers(page)).toHaveText([/Salary.*150,000/, /State.*California/]);
  }
});

test("a state it doesn't know says how to fix it", async ({ page }) => {
  await goToState(page);
  const say = page.locator(".opening [role=status]");
  await button(page, "See where it goes").click();
  await expect(say).toHaveText("Type a state, or pick one below.");
  await stateQuestion(page).fill("Ontario");
  await expect(say).toContainText("Working from home?");
  await page.keyboard.press("Enter");
  await expect(say).toHaveText("No state matches that. Try its name or two letters, like TX.");
  await expect(stateQuestion(page)).toBeFocused();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expectSound(page);
});

test("going back keeps both answers", async ({ page }) => {
  await goToState(page);
  await stateQuestion(page).pressSequentially("Mass");
  await button(page, "$150,000 a year. Change your salary").click();
  await expect(salaryQuestion(page)).toBeFocused();
  await expect(salaryQuestion(page)).toHaveValue("150,000");
  await salaryQuestion(page).fill("160k");
  await page.keyboard.press("Enter");
  await expect(stateQuestion(page)).toHaveValue("Mass");
  await page.keyboard.press("Enter");
  await expect(answers(page)).toHaveText([/Salary.*160,000/, /State.*Massachusetts/]);
});

test("a refresh comes back to the question they were on, or to their picture", async ({ page }) => {
  await goToState(page);
  await page.reload();
  await expect(stateQuestion(page)).toBeFocused();
  await expect(button(page, "$150,000 a year. Change your salary")).toBeVisible();
  await option(page, "Texas").click();
  await expect(title(page)).toBeVisible();
  await page.reload();
  await expect(title(page)).toBeVisible();
  await expect(page.locator(".opening")).toHaveCount(0);
});

test("a state with one more question asks it beside the picture", async ({ page }) => {
  await page.goto("/");
  await begin(page, "150000", "Oregon");
  await expect(title(page)).toContainText("Before state tax");
  await expect(page.getByLabel("Your state income tax rate")).toBeVisible();
  await expect(page.locator(".basics .field")).toHaveCount(3);
});

test("by touch, it goes on with the arrow and a tapped state", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL: baseURL ?? "",
    hasTouch: true,
    isMobile: true,
    viewport: { width: 375, height: 667 },
  });
  const page = await context.newPage();
  await page.goto("/");
  await expect(salaryQuestion(page)).toHaveAttribute("inputmode", "decimal");
  await salaryQuestion(page).fill("150");
  await button(page, "Continue").tap();
  await option(page, "Washington").tap();
  await expect(answers(page).first()).toContainText("$150,000");
  await expect(answers(page).nth(1)).toContainText("Washington");
  await context.close();
});

test("long answers, small screens and large text all fit, in light and dark", async ({ page }) => {
  await page.goto("/");
  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [640, 400],
    [1280, 720],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const text of ["100%", "200%"]) {
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
      }, text);
      await salaryQuestion(page).fill("9999999");
      await expectFits(page, 10);
      await page.keyboard.press("Enter");
      await stateQuestion(page).fill("District of Col");
      await expectFits(page, 20);
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        await expectSound(page);
      }
      if (text === "100%")
        await page.screenshot({ path: `screenshots/opening-long-${width}px.png` });
      await page.getByRole("button", { name: /Change your salary$/ }).click();
    }
  }
});

/** The type shrinks until the whole answer is on its line. */
const expectFits = async (page: Page, length: number) => {
  await page.waitForTimeout(200);
  const { room, text } = await page.locator(".opening-answer").evaluate((line) => {
    const range = document.createRange();
    range.selectNodeContents(line.querySelector(".opening-rest") as Element);
    return {
      room: line.getBoundingClientRect().right,
      text: range.getBoundingClientRect().right,
    };
  });
  expect(text, `${length} letters`).toBeLessThanOrEqual(room + 0.5);
};

test("nothing moves with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await goToState(page);
  await stateQuestion(page).pressSequentially("ca");
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});
