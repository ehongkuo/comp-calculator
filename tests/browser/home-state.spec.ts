import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { choose } from "./cells";

// Living in one state and working in another, the way a person would say so. Every number is made up.

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
const editor = (page: Page) => page.locator(".editor");
const done = (page: Page) => editor(page).getByRole("button", { name: /^Done with / });
const guesses = (page: Page) => page.getByRole("region", { name: "We assumed" });
/** On phones a guess is a name and a value, and on wide screens a few words. */
const HOME = /^(Home state|you live in the state you work in)/;
const how = (page: Page) => page.locator("details", { hasText: "How we worked this out" });
const saved = (page: Page) =>
  page.evaluate(
    () => JSON.parse(localStorage.getItem("comp-calculator") ?? "null")?.jobs[0]?.places[0],
  );
const picture = (page: Page, name: string, fullPage = false) =>
  page.screenshot({
    path: `screenshots/home-state-${name}-${page.viewportSize()?.width}px.png`,
    fullPage,
  });
const start = async (page: Page, state: string) => {
  await page.goto("/");
  await page.getByLabel("Yearly salary").fill("180000");
  await page.getByLabel("State you work in").selectOption(state);
};
const expectAccessible = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

test("one tap on the guess, then naming the state, counts both states' tax", async ({ page }) => {
  await start(page, "CA");
  // The first questions don't ask, and the numbers say what was assumed.
  await expect(page.getByLabel("State you live in")).toHaveCount(0);
  await guesses(page).getByRole("button", { name: HOME }).click();
  await expect(page.locator("#editor-title")).toBeFocused();
  await page.getByLabel("State you live in").selectOption("AZ");
  // Arizona's rules aren't ours, so it needs a rate before it counts.
  expect((await saved(page)).home).toBeNull();
  await page.getByLabel("Arizona’s income tax rate").fill("2.5");
  await picture(page, "asking");
  await expectAccessible(page);
  await done(page).click();
  expect((await saved(page)).home).toMatchObject({
    state: { value: "AZ", source: "typed" },
    taxRatePercent: { value: 2.5, source: "typed" },
  });
  await expect(page.locator('.answers [data-edit="home"]')).toHaveText("Home state Arizona, 2.5%");
  await expect(guesses(page).getByRole("button", { name: HOME })).toHaveCount(0);
  await how(page).locator("summary").click();
  await expect(how(page)).toContainText("California takes Arizona’s tax off its own");
  await choose(page, "state");
  await expect(
    page.getByText(/for California, where the work is, and Arizona, where home is/).first(),
  ).toBeVisible();
  await expectAccessible(page);
  // A reload keeps it.
  await page.reload();
  await expect(page.locator('.answers [data-edit="home"]')).toHaveText("Home state Arizona, 2.5%");
});

test("a New York office asks where the work is done, and says what home adds", async ({ page }) => {
  await start(page, "NY");
  await choose(page, "state");
  await button(page, "A home in another state").click();
  await page.getByLabel("State you live in").selectOption("CA");
  await expect(page.getByRole("radio", { name: "Not sure" })).toBeChecked();
  const taxes = page.locator(".flow-totals > div", { hasText: "Taxes" });
  const office = await taxes.textContent();
  await page.getByRole("radio", { name: "At home" }).check();
  await expect(taxes).not.toHaveText(office ?? "");
  await picture(page, "office");
  await expectAccessible(page);
  await done(page).click();
  await how(page).locator("summary").click();
  await expect(how(page)).toContainText("California gives no credit for New York’s tax");
  await picture(page, "done", true);
  // They live in California, so New York City has nothing to ask about.
  await choose(page, "state");
  await expect(page.getByText("Do you live in New York City?")).toHaveCount(0);
  await expect(button(page, "A home in another state")).toHaveCount(0);
});

test("erasing a first rate takes the home back out, and a trip through their home state keeps its rate", async ({
  page,
}) => {
  await start(page, "NY");
  await choose(page, "state");
  await button(page, "A home in another state").click();
  await page.getByLabel("State you live in").selectOption("NJ");
  const rate = page.getByLabel("New Jersey’s income tax rate");
  await rate.fill("5");
  await rate.fill("");
  await expect.poll(async () => (await saved(page)).home).toBeNull();
  await rate.fill("5");
  await done(page).click();
  const change = async (state: string) => {
    await choose(page, "state");
    await page.getByLabel("State you work in").selectOption(state);
  };
  await change("NJ");
  await expect(page.getByLabel("Your state income tax rate")).toHaveValue("5");
  await done(page).click();
  await change("NY");
  await done(page).click();
  await expect(page.locator('.answers [data-edit="home"]')).toHaveText("Home state New Jersey, 5%");
});

test("with an agreement, only the home state counts, and the other's rate isn't asked", async ({
  page,
}) => {
  await start(page, "NJ");
  await page.getByLabel("Your state income tax rate").fill("5");
  await guesses(page).getByRole("button", { name: HOME }).click();
  await page.getByLabel("State you live in").selectOption("PA");
  await page.getByLabel("Pennsylvania’s income tax rate").fill("3");
  await done(page).click();
  await how(page).locator("summary").click();
  await expect(how(page)).toContainText("by an agreement with New Jersey");
  await choose(page, "state");
  await expect(page.getByLabel("Your state income tax rate")).toHaveCount(0);
});
