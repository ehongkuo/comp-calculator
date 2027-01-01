import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { calculatePay, cashFlow } from "../../src/math/compensation";
import { fromPay, fromPayTaxYear } from "../../src/math/fromPay";
import { monthsInto } from "../../src/math/places";
import type { PayRecord } from "../../src/model/pay";
import { choose, openCell } from "./cells";

// Start dates, moves and pay from an earlier job, entered the way a person would. Every number is made up.

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 600;
const part = (page: Page, id: string) => page.locator(`[data-part="${id}"]`);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** Shows what else could be added. It says "Add something else" when there's no pay left above it. */
const more = (page: Page) => page.locator("[data-more]");
/** Finishes the open group of questions, as in "Done with stock". */
const doneButton = (page: Page) =>
  page.locator(".editor").getByRole("button", { name: /^(Done with |Close$)/ });
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const editor = (page: Page) => page.locator(".editor");
const START = "Date this job starts";
const MOVE = "A move to another state";
const EARLIER = "Pay from an earlier job";

const saved = (page: Page): Promise<PayRecord> =>
  page.evaluate(() => JSON.parse(localStorage.getItem("comp-calculator") ?? "null"));
const picture = (page: Page, name: string, fullPage = false) =>
  page.screenshot({
    path: `screenshots/dates-${name}-${page.viewportSize()?.width}px.png`,
    fullPage,
  });

/** Dates and moves wait with everything else nobody has to add. */
const offer = async (page: Page, name: string) => {
  if (!(await button(page, name).count())) await more(page).click();
  await button(page, name).click();
};
const enterJob = async (page: Page, state = "CA", rate?: string) => {
  await page.goto("/");
  await field(page, "Yearly salary").fill("180000");
  await field(page, "State you work in").selectOption(state);
  if (rate) await field(page, "Your state income tax rate").fill(rate);
  await button(page, "Add stock").click();
  await field(page, "Stock grant, total over 4 years").fill("200000");
  await doneButton(page).click();
};
const enterMove = async (page: Page, state: string, start: string, date: string, rate?: string) => {
  await offer(page, MOVE);
  await field(page, START).fill(start);
  await field(page, "State you move to").selectOption(state);
  if (rate) await field(page, "Your state income tax rate").fill(rate);
  await field(page, "Date you move").fill(date);
  await doneButton(page).click();
  await expect(editor(page)).toHaveCount(0);
};

const amounts = async (page: Page): Promise<Record<string, number>> => {
  await openCell(page, "taxes");
  return Object.fromEntries(
    await page.locator("[data-part]").evaluateAll((parts) =>
      parts.map((e) => [
        (e as HTMLElement).dataset.part,
        Number(
          e
            .querySelector("small")
            ?.textContent?.match(/\$([\d,]+)/)?.[1]
            ?.replace(/,/g, ""),
        ),
      ]),
    ),
  );
};
const IN = [
  "salary",
  "bonus",
  "oneTimeCash",
  "earlierJob",
  "otherIncome",
  "fromSavings",
  "purchasePlan",
  "match",
  "vesting",
];
const OUT =
  "spending cash deductions k401 matchSaved afterTax401k hsa federal state city payroll waiting planShares stock".split(
    " ",
  );
/** Every year on screen has the state taxes the math gives for what was saved, and every dollar in goes out. */
async function expectYearsMatch(page: Page, count: number, calendar?: number) {
  const record = await saved(page);
  const [job] = record.jobs;
  if (!job) throw new Error("Nothing was saved");
  await button(page, "Yearly").click();
  const all = [...(calendar ? [0] : []), ...Array.from({ length: count }, (_, i) => i + 1)];
  const states: number[] = [];
  if (isPhone(page))
    while ((await button(page, "Previous year").getAttribute("aria-disabled")) !== "true")
      await button(page, "Previous year").click();
  for (const year of all) {
    const name = year ? `Year ${year}` : `All of ${calendar}`;
    if (!isPhone(page)) await button(page, name).click();
    else if (year !== all[0]) await button(page, "Next year").click();
    if (isPhone(page))
      await expect(page.locator(".flow-stepper")).toContainText(
        year ? `${name} of ${count}` : name,
      );
    const translated =
      year || !calendar
        ? fromPay(record.person, job, year)
        : fromPayTaxYear(record.person, job, calendar);
    if (!translated.ok) throw new Error(JSON.stringify(translated.problems));
    const pay = calculatePay(translated.input);
    const { taxes } = pay;
    await expectTotalsMatch(page, pay);
    // A raise's tax depends on which side of a move it's paid.
    const { places = [], startDate } = translated.input;
    const from = !year && startDate ? monthsInto(startDate, translated.input.taxYear) : 0;
    const isMoving = places.some((p) => p.from > from && p.from < 12);
    await expect(page.locator("#money-flow-title"), name).toHaveText(
      isMoving ? /^You keep \d+% of your pay overall$/ : /^You’d keep \$\d+ of your next \$1,000$/,
    );
    const shown = await amounts(page);
    const sum = (ids: string[]) => ids.reduce((n, id) => n + (shown[id] ?? 0), 0);
    expect(sum(IN), `${name} in and out`).toBe(sum(OUT));
    expect(shown.taxes, `${name} taxes`).toBe(sum(["federal", "state", "city", "payroll"]));
    // Amounts are rounded to $100 a year.
    expect(Math.abs((shown.state ?? 0) - (taxes.state - taxes.city)), `${name} state`).toBeLessThan(
      100,
    );
    expect(Math.abs((shown.city ?? 0) - taxes.city), `${name} city`).toBeLessThan(100);
    states.push(shown.state ?? 0);
  }
  return states;
}

/** Total pay, taxes and take-home are the math's own, with percents of the same total. */
async function expectTotalsMatch(page: Page, pay: ReturnType<typeof calculatePay>) {
  // A stock plan here takes 15% off, so what's put in buys that much over 85%.
  const discount = pay.espp.contributions * (0.15 / 0.85);
  const total =
    pay.salary +
    pay.bonus +
    pay.rsuGross +
    pay.earnedElsewhere +
    pay.contributions.employer +
    discount;
  const { afterTaxCash } = cashFlow(pay);
  const texts = await page.locator(".flow-totals dd").allInnerTexts();
  const read = (i: number) => Number(texts[i]?.match(/\$([\d,]+)/)?.[1]?.replace(/,/g, ""));
  const shares = texts.slice(0, 2).map((text) => Number(text.match(/(\d+)%/)?.[1]));
  // Rounded to $100 a year, and a part can be a step off so the whole adds up.
  for (const [i, exact] of [afterTaxCash, pay.taxes.total, total].entries())
    expect(Math.abs(read(i) - exact), `${texts[i]} should be ${exact}`).toBeLessThan(200);
  expect(shares).toEqual([afterTaxCash, pay.taxes.total].map((v) => Math.round((v / total) * 100)));
}

async function expectSound(page: Page) {
  const found = await page.evaluate(() => {
    const seen = (e: Element) => e.checkVisibility() && e.getClientRects().length > 0;
    const all = (selector: string) => [...document.querySelectorAll(selector)].filter(seen);
    const box = (e: Element) => (e.closest("label:has(> input)") ?? e).getBoundingClientRect();
    return {
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      small: all("button, input, select, summary")
        .filter((e) => box(e).width < 43.9 || box(e).height < 43.9)
        .map((e) => e.outerHTML.slice(0, 80)),
      cutOff: all("button, h1, h2, h3, p, label, legend")
        .filter((e) => !e.closest(".visually-hidden") && e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.textContent),
      questions: all(".field").length > 4,
    };
  });
  expect(found).toEqual({ sideways: 0, small: [], cutOff: [], questions: false });
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

test("nothing about dates is on the first screen, and no one has to answer", async ({ page }) => {
  await page.goto("/");
  await expect(button(page, MOVE)).toHaveCount(0);
  await enterJob(page);
  await expect(button(page, MOVE)).toHaveCount(0);
  await expect(button(page, EARLIER)).toHaveCount(0);
  await expect(page.locator(".year-dates")).toHaveCount(0);
  await more(page).click();
  for (const name of ["Start date", MOVE, EARLIER]) await expect(button(page, name)).toBeVisible();
  await expectSound(page);
  expect((await saved(page)).jobs[0]?.start).toBeNull();
});

test.describe("a move halfway through year 1 shows each year's own state taxes", () => {
  const cases: [from: string, to: string, fromRate?: string | undefined, toRate?: string][] = [
    ["CA", "WA"],
    ["WA", "CA"],
    ["CA", "NY"],
    ["NY", "MA"],
    ["MA", "TX"],
    ["TX", "NY"],
    ["CA", "NJ", undefined, "6"],
    ["OR", "MA", "9"],
    ["NJ", "OR", "6", "9"],
  ];
  for (const [from, to, fromRate, toRate] of cases)
    test(`${from} to ${to}`, async ({ page }) => {
      await enterJob(page, from, fromRate);
      await enterMove(page, to, "2026-01-01", "2026-07-01", toRate);
      const states = await expectYearsMatch(page, 4);
      if (from === "NJ") {
        // By hand: 6% of 90,000, then 9% of 90,000 and the 50,000 of stock. After that, 9% of 230,000.
        expect(states).toEqual([18000, 20700, 20700, 20700]);
      }
      // By hand in stateMoves.test.ts: half of a full California year on 230,000, 16,891.13.
      if (from === "CA" && to === "WA") expect(states[0]).toBe(8400);
      await expect(page.locator(".answers")).toContainText("Jul 1, 2026");
      await page.reload();
      await expect(page.locator(".answers")).toContainText("Jul 1, 2026");
      expect(await expectYearsMatch(page, 4)).toEqual(states);
    });
});

test("payroll taxes stop naming a state the year after leaving it", async ({ page }) => {
  await enterJob(page, "NY");
  await enterMove(page, "TX", "2026-01-01", "2026-07-01");
  await choose(page, "payroll");
  await expect(editor(page)).toContainText("New York’s family leave and disability insurance.");
  await doneButton(page).click();
  await button(page, isPhone(page) ? "Next year" : "Year 2").click();
  // New York still taxes the stock earned there.
  await expect(part(page, "state")).toBeVisible();
  await choose(page, "payroll");
  await expect(editor(page)).toContainText("Social Security and Medicare.");
  await expect(editor(page)).not.toContainText("New York");
});

test("pay from an earlier job has its own view of that calendar year", async ({ page }) => {
  await enterJob(page);
  await enterMove(page, "NY", "2026-09-01", "2027-03-15");
  const yearOne = await amounts(page);
  await offer(page, EARLIER);
  await expect(field(page, START)).toHaveValue("2026-09-01");
  await field(page, "What it paid in 2026").fill("90k");
  // It's shown as soon as it's saved.
  await expect(part(page, "earlierJob")).toContainText("$7,500");
  await field(page, "State you worked in").focus();
  await field(page, "State you worked in").selectOption("WA");
  await expect(field(page, "What it paid in 2026")).toHaveValue("90,000");
  await picture(page, "earlier-job");
  await expectSound(page);
  await doneButton(page).click();
  await expect(
    page.getByText("January to December 2026: your earlier job, then this one"),
  ).toBeVisible();
  // Four months of the salary.
  await expect(part(page, "salary")).toContainText("$5,000");
  await page.evaluate(() => scrollTo(0, 0));
  await picture(page, "calendar-year", true);
  await expectSound(page);
  await expectYearsMatch(page, 4, 2026);

  // The years of the job are as they were, and it opens on the first of them.
  await page.reload();
  expect(await amounts(page)).toEqual(yearOne);
  await button(page, isPhone(page) ? "Previous year" : "All of 2026").click();
  await choose(page, "earlierJob");
  await expect(editor(page)).toContainText("$7,500 a month");
  await button(page, "Remove pay").click();
  await expect(page.getByText("All of 2026")).toHaveCount(0);
  expect(await amounts(page)).toEqual(yearOne);
  expect((await saved(page)).person.earnedElsewhere).toBeNull();
});

test("a wrong date is explained beside it, and changes nothing", async ({ page }) => {
  await enterJob(page);
  const before = await amounts(page);
  await offer(page, MOVE);
  await expect(field(page, START)).toBeFocused();
  // Nothing is wrong until they've finished.
  await expect(page.locator(".field-error")).toHaveCount(0);
  await doneButton(page).click();
  await expect(page.getByText("Enter the date this job starts.")).toBeVisible();
  await expect(page.getByText("Choose a state.")).toBeVisible();
  await expect(field(page, START)).toBeFocused();

  // February 30, one key at a time.
  await field(page, START).pressSequentially("02302026");
  await field(page, "State you move to").focus();
  await expect(page.getByText("Enter a full date that exists, like 09/01/2026.")).toBeVisible();
  await field(page, START).fill("2026-09-01");
  await expect(page.getByText("Enter a full date that exists")).toHaveCount(0);

  await field(page, "State you move to").selectOption("CA");
  await field(page, "Date you move").fill("2026-08-01");
  await doneButton(page).click();
  await expect(
    page.getByText("Choose another state. You’re already in California then."),
  ).toBeVisible();
  await field(page, "State you move to").selectOption("WA");
  await doneButton(page).click();
  const error = page.getByText("Enter a date after this job starts on Sep 1, 2026.");
  await expect(error).toBeInViewport();
  await expect(field(page, "Date you move")).toHaveAttribute("aria-invalid", "true");
  // On phones, the row of buttons doesn't cover it.
  const [message, done] = [await error.boundingBox(), await doneButton(page).boundingBox()];
  expect((message?.y ?? 0) + (message?.height ?? 0)).toBeLessThanOrEqual(done?.y ?? 0);
  await picture(page, "mistake");
  await expectSound(page);
  expect(await amounts(page)).toEqual(before);
  expect((await saved(page)).jobs[0]?.start).toBeNull();
  await button(page, "Cancel").click();
  await expect(more(page)).toBeFocused();
});

test("a saved move goes back to how it was when a change to it can't be used", async ({ page }) => {
  await enterJob(page);
  await enterMove(page, "WA", "2026-09-01", "2027-03-15");
  const before = await saved(page);
  await page.getByRole("button", { name: "Move Washington, Mar 15, 2027" }).click();
  await field(page, "Date you move").fill("2027-06-01");
  expect((await saved(page)).jobs[0]?.places[1]?.start?.value).toBe("2027-06-01");
  await field(page, "Date you move").fill("2026-06-01");
  expect(await saved(page)).toEqual(before);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Move Washington, Mar 15, 2027" }).click();
  await button(page, "Remove move").click();
  await expect(page.getByRole("button", { name: /^Move Washington/ })).toHaveCount(0);
  expect((await saved(page)).jobs[0]?.places).toHaveLength(1);
});

test("a move can be added from the state's own questions, and a second one after it", async ({
  page,
}) => {
  await enterJob(page);
  await choose(page, "state");
  await editor(page).getByRole("button", { name: MOVE }).click();
  await field(page, START).fill("2026-09-01");
  await field(page, "State you move to").selectOption("NY");
  await expect(editor(page).getByText("Will you live in New York City?")).toBeVisible();
  await field(page, "Date you move").fill("2027-03-15");
  await picture(page, "move");
  await expectSound(page);
  await doneButton(page).click();
  await expect(part(page, "state")).toBeFocused();
  await page.evaluate(() => scrollTo(0, 0));
  await picture(page, "moved", true);
  await expectSound(page);

  await choose(page, "state");
  await expectSound(page);
  await editor(page).getByRole("button", { name: "Another move" }).click();
  await field(page, "State you move to").selectOption("TX");
  await field(page, "Date you move").fill("2028-10-01");
  await doneButton(page).click();
  await expectYearsMatch(page, 4);

  // Living in the city is a guess until they say, and the guess opens the right move.
  await button(page, isPhone(page) ? "Previous year" : "Year 1").click();
  if (isPhone(page)) for (const _ of [1, 2]) await button(page, "Previous year").click();
  const more = page.getByRole("button", { name: /^Show \d+ more/ });
  if (await more.count()) await more.click();
  await page.locator('[data-topic="move"]').click();
  await page.getByRole("radio", { name: "No", exact: true }).click();
  await doneButton(page).click();
  await expect(part(page, "city")).toHaveCount(0);
});

test("pay saved before these questions still opens", async ({ page }) => {
  await enterJob(page);
  const before = await amounts(page);
  for (const version of [1, 2]) {
    await page.evaluate((from) => {
      const record = JSON.parse(localStorage.getItem("comp-calculator") ?? "");
      record.version = from;
      const [place] = record.jobs[0].places;
      if (from === 1) delete place.livesInNewYorkCity;
      else place.livesInNewYorkCity = null;
      localStorage.setItem("comp-calculator", JSON.stringify(record));
    }, version);
    await page.reload();
    expect(await amounts(page)).toEqual(before);
    await more(page).click();
    await expect(button(page, "Start date")).toBeVisible();
  }
});

test("a start date alone says what each year covers", async ({ page }) => {
  await enterJob(page);
  await offer(page, "Start date");
  await field(page, START).fill("2026-09-01");
  await doneButton(page).click();
  await expect(page.getByText("Sep 1, 2026 to Aug 31, 2027.")).toBeVisible();
  await button(page, isPhone(page) ? "Next year" : "Year 2").click();
  await expect(page.getByText("Sep 1, 2027 to Aug 31, 2028.")).toBeVisible();
  await page.getByRole("button", { name: "Start date Sep 1, 2026" }).click();
  await button(page, "Remove start date").click();
  await expect(page.getByText("Sep 1, 2027")).toHaveCount(0);
});

test("earlier pay follows a start date into another year only when they say so", async ({
  page,
}) => {
  await enterJob(page);
  await offer(page, EARLIER);
  await field(page, START).fill("2026-09-01");
  await field(page, "What it paid in 2026").fill("90000");
  await doneButton(page).click();
  await expect(part(page, "earlierJob")).toBeVisible();
  await page.getByRole("button", { name: "Start date Sep 1, 2026" }).click();
  await field(page, START).fill("2027-02-01");
  await expect(page.getByText(/^Your earlier pay was in 2026, so it isn’t shown/)).toBeVisible();
  await doneButton(page).click();
  await expect(part(page, "earlierJob")).toHaveCount(0);
  await page.getByRole("button", { name: "Earlier job $90,000 in 2026" }).click();
  await doneButton(page).click();
  await expect(page.getByText(/^January to December 2027/)).toBeVisible();
  await expectYearsMatch(page, 4, 2027);
});

test("a new first state leaves the earlier job's taxes alone, and never repeats a move", async ({
  page,
}) => {
  await enterJob(page);
  await enterMove(page, "NY", "2026-09-01", "2027-03-15");
  await offer(page, EARLIER);
  await field(page, "What it paid in 2026").fill("90000");
  await doneButton(page).click();
  await page.getByRole("button", { name: "State California" }).click();
  await field(page, "State you work in").selectOption("NY");
  await doneButton(page).click();
  await openCell(page, "taxes");
  await expect(part(page, "state")).toBeVisible();
  await expectYearsMatch(page, 4, 2026);
  const places = (await saved(page)).jobs[0]?.places.map((p) => p.state.value);
  expect(places).toEqual(["NY", "NY", "CA"]);
  // They're already in New York by then, so it isn't a move.
  await page.reload();
  await expect(page.getByText("Sep 1, 2026 to Aug 31, 2027.", { exact: true })).toBeVisible();
  await expect(page.getByText(/You move to/)).toHaveCount(0);
  await expect(page.locator(".answers")).toContainText("Start date");
  await expect(page.locator(".answers")).not.toContainText("Move");
});

test("a match and a stock plan add up in every year around a move and an earlier job", async ({
  page,
}) => {
  await enterJob(page);
  await offer(page, "Add 401(k)");
  await field(page, "Share of salary you put in").fill("10");
  await doneButton(page).click();
  await offer(page, "Add stock purchase plan");
  await field(page, "Share of salary you put in").fill("10");
  await doneButton(page).click();
  await offer(page, "Add 401(k) match");
  await field(page, "How much your employer adds").fill("50");
  await field(page, "Up to how much of your salary").fill("6");
  await doneButton(page).click();
  await enterMove(page, "NY", "2026-09-01", "2027-03-15");
  await offer(page, EARLIER);
  await field(page, "What it paid in 2026").fill("90000");
  await doneButton(page).click();
  await expectYearsMatch(page, 4, 2026);
  await expect(part(page, "planShares")).toHaveCount(0);
  await choose(page, "purchasePlan");
  await page.getByRole("radio", { name: "Kept" }).check();
  await doneButton(page).click();
  await expect(part(page, "planShares")).toBeVisible();
  // The headline is about the last change until the page is opened again.
  await page.reload();
  await expectYearsMatch(page, 4, 2026);
  await expectSound(page);
  await picture(page, "match-and-plan", true);
});

test("the dates we assume for a bonus and stock show beside the result only after a move", async ({
  page,
}) => {
  await enterJob(page, "TX");
  await offer(page, "Add bonus");
  await field(page, "Yearly bonus").fill("10");
  await doneButton(page).click();
  const assumed = page.getByRole("region", { name: "We assumed" });
  const said = isPhone(page)
    ? ["Bonus paid Start of March", "This year’s stock All at year’s end"]
    : [
        "your bonus is paid at the start of March",
        "all of this year’s stock arrives at the end of the year",
      ];
  for (const name of said) await expect(assumed.getByRole("button", { name })).toHaveCount(0);
  await enterMove(page, "NY", "2026-09-15", "2027-03-10");
  // Without opening the rest of the list.
  for (const name of said) await expect(assumed.getByRole("button", { name })).toBeVisible();
  await expectSound(page);
  await picture(page, "assumed-dates", true);
  // Each opens its question, and leaves the list once it's answered.
  await assumed.getByRole("button", { name: said[0] ?? "" }).click();
  await page.getByRole("radio", { name: "Sep" }).check();
  await doneButton(page).click();
  await assumed.getByRole("button", { name: said[1] ?? "" }).click();
  await page.getByRole("radio", { name: "Every 3 months" }).check();
  await page.getByRole("radio", { name: "No, it arrives along the way" }).check();
  await doneButton(page).click();
  for (const name of said) await expect(assumed.getByRole("button", { name })).toHaveCount(0);
  // Beside the flow, this many answers wait behind a button.
  if (!isPhone(page)) await page.getByRole("button", { name: /^Show \d+ more$/ }).click();
  await expect(page.locator(".answers")).toContainText("10% in September");
  await expect(page.locator(".answers")).toContainText("Every 3 months, from the start");
  // The headline is about the stock they just changed, until they come back.
  await page.reload();
  await expectYearsMatch(page, 4);
});

test("questions about dates that can't load say so, and trying again opens them", async ({
  page,
}) => {
  // They load once the page is idle, so they have to fail from the start.
  const QUESTIONS = /\/editors-[^/]*\.js$/;
  await page.route(QUESTIONS, (route) => route.abort());
  await page.goto("/");
  await field(page, "Yearly salary").fill("180000");
  await field(page, "State you work in").selectOption("CA");
  await offer(page, "Start date");
  await expect(page.getByRole("heading", { name: "That didn’t load" })).toBeInViewport();
  await expect(field(page, "Date this job starts")).toHaveCount(0);
  await page.unroute(QUESTIONS);
  await button(page, "Try again").click();
  await expect(field(page, "Date this job starts")).toBeVisible();
});

test.describe("on desktop, with a move, a start partway through a year and an earlier job", () => {
  test.beforeEach(async ({ page }) => {
    test.skip(isPhone(page), "Phones always have bars, and nothing stays put");
    await enterJob(page);
    await enterMove(page, "NY", "2026-09-15", "2027-03-10");
    await offer(page, EARLIER);
    await field(page, "What it paid in 2026").fill("90000");
    await doneButton(page).click();
  });
  const YEARS = ["All of 2026", "Year 1", "Year 2", "Year 3", "Year 4"];
  const HEADER = ".home > header";

  test("bars and the flow show the same numbers in every year", async ({ page }) => {
    const read = () =>
      page.locator("[data-part]").evaluateAll((all) =>
        all
          .map((e) => [
            (e as HTMLElement).dataset.part ?? "",
            e.querySelector("small")?.textContent?.match(/\$[\d,]+|<?\d+%/g) ?? [],
          ])
          // The diagram's middle step has no bar of its own.
          .filter(([id]) => id !== "cashPay")
          .sort(([a], [b]) => String(a).localeCompare(String(b))),
      );
    for (const year of YEARS) {
      await button(page, year).click();
      const inFlow = await read();
      expect(inFlow.length, year).toBeGreaterThan(5);
      await button(page, "Show bars").click();
      await expect(page.locator(".flow-bars")).toBeVisible();
      expect(await read(), year).toEqual(inFlow);
      await button(page, "Show flow").click();
      await expect(page.locator(".flow-diagram")).toBeVisible();
    }
    await button(page, "Show bars").click();
    await expectYearsMatch(page, 4, 2026);
    await expectSound(page);
  });

  test("a price they tried stays after a move, and its headline adds up in every year", async ({
    page,
  }) => {
    const totals = async () => {
      const shown = await amounts(page);
      return { stock: shown.stock ?? 0, cash: shown.cash ?? 0 };
    };
    const before = [];
    for (const year of YEARS) {
      await button(page, year).click();
      before.push(await totals());
    }
    await button(page, "Try 30% lower").click();
    const title = page.locator("#money-flow-title");
    const text = page.locator(".flow-story p");
    const money = (value: number) => `$${Math.abs(value).toLocaleString("en-US")}`;
    for (const [i, year] of YEARS.entries()) {
      await button(page, year).click();
      if (!i) {
        // The first stock comes in 2027.
        await expect(title).toHaveText("With shares 30% lower, you keep the same");
        await expect(text).toHaveText("No stock arrives this year.");
        expect(await totals()).toEqual(before[i]);
        continue;
      }
      await expect(title).toHaveText(/^With shares 30% lower, you keep \$[\d,]+ less a month$/);
      const now = await totals();
      const [stock, cash] = [
        now.stock - (before[i]?.stock ?? 0),
        now.cash - (before[i]?.cash ?? 0),
      ];
      await expect(title).toContainText(`${money(stock + cash)} less`);
      const part = (by: number, name: string) =>
        by ? [`${money(by)} ${by < 0 ? "less" : "more"} in ${name}`] : [];
      await expect(text).toHaveText(
        `That’s ${[...part(stock, "stock"), ...part(cash, "cash")].join(" and ")}.`,
      );
    }
    // Another answer about dates leaves the price alone, and takes the headline back.
    await page.getByRole("button", { name: "Move New York, Mar 10, 2027" }).click();
    await field(page, "Date you move").fill("2027-04-10");
    await doneButton(page).click();
    await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "30% lower");
    await expect(title).not.toContainText("30%");
  });

  test("the year row fits beside the title, and never covers what Tab reaches", async ({
    page,
  }) => {
    test.slow();
    for (const width of [1040, 1100, 1280, 1512]) {
      // Short enough that both charts scroll well past the row.
      await page.setViewportSize({ width, height: 600 });
      // The page measures its new width, then draws the row for it.
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      for (const isScrolled of [false, true]) {
        for (const chart of ["Show bars", "Show flow"]) {
          await page.evaluate((all) => scrollTo(0, all ? 600 : 0), isScrolled);
          const at = `${width}, ${isScrolled ? "scrolled" : "at the top"}, ${chart}`;
          const boxes = await page.evaluate(() => {
            const box = (e: Element | null | undefined) => {
              const { left, right, top, bottom } = e?.getBoundingClientRect() ?? new DOMRect();
              return { left, right, top, bottom };
            };
            const title = document.createRange();
            title.selectNodeContents(document.querySelector("h1") as HTMLElement);
            const { right, bottom } = title.getBoundingClientRect();
            const row = document.querySelector(".money-flow-controls");
            return {
              title: { right, bottom },
              bar: box(document.querySelector(".home > header")),
              row: box(row),
              all: [...(row?.children ?? [])].map(box),
              buttons: [...(row?.querySelectorAll("button") ?? [])].map(box),
            };
          });
          // One row, with nothing cut off or overlapping.
          expect(new Set(boxes.buttons.map((b) => Math.round(b.top / 4))).size, at).toBe(1);
          for (const [i, b] of boxes.all.entries()) {
            expect(b.left, at).toBeGreaterThanOrEqual(boxes.all[i - 1]?.right ?? boxes.row.left);
            expect(b.right, at).toBeLessThanOrEqual(boxes.row.right + 0.5);
          }
          if (isScrolled) {
            expect(boxes.title.right, at).toBeLessThan(boxes.row.left);
            expect(boxes.row.top, at).toBeGreaterThanOrEqual(boxes.bar.top);
            expect(boxes.row.bottom, at).toBeLessThanOrEqual(boxes.bar.bottom);
          }
          await button(page, chart).click();
        }
      }
      if (width === 1280) {
        await page.evaluate(() => scrollTo(0, 600));
        await picture(page, "scrolled");
      }
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      for (const key of ["Shift+Tab", "Tab"])
        for (let i = 0; i < 45; i++) {
          await page.keyboard.press(key);
          const covered = await page.evaluate((header) => {
            const e = document.activeElement;
            const bar = document.querySelector(header);
            if (!e || e === document.body || !bar || e.closest(".money-flow-controls")) return null;
            const { top, bottom } = (e.closest("label") ?? e).getBoundingClientRect();
            const under = bar.getBoundingClientRect().bottom;
            return top < under - 0.5 || bottom > innerHeight + 0.5 ? e.textContent || e.id : null;
          }, HEADER);
          expect(covered, `${key} at ${width}`).toBeNull();
        }
    }
  });

  test("questions about dates keep Done on screen", async ({ page }) => {
    for (const [width, height] of [
      [1280, 720],
      [1280, 440],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const name of [/^Start date/, /^Move New York/, /^Earlier job/]) {
        await page.locator(".answers").getByRole("button", { name }).click();
        const done = doneButton(page);
        await expect(done).toBeInViewport({ ratio: 1 });
        await done.focus();
        await expect(done).toBeInViewport({ ratio: 1 });
        await done.click();
      }
    }
  });
});
