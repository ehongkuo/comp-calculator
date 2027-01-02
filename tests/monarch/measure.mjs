// Counts what principles.mjs asks about, on our app for one of the stories in stories.mjs, in the window Monarch was measured in.

export const WINDOW = { width: 1512, height: 805 };

/** Everything that can be read from one screen, without touching it. */
const readScreen = () => {
  const inView = (e) => {
    const { width, height, top, bottom, left, right } = e.getBoundingClientRect();
    return (
      width > 1 && height > 1 && bottom > 0 && top < innerHeight && right > 0 && left < innerWidth
    );
  };
  const isSeen = (e) =>
    e.checkVisibility() && !e.closest("script, style, select, .visually-hidden") && inView(e);
  const flow = document.querySelector(".flow-diagram");
  const flowTop = flow.getBoundingClientRect().top;
  const seen = [];
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const e = texts.currentNode.parentElement;
    if (texts.currentNode.textContent.trim() && isSeen(e))
      seen.push({ e, text: texts.currentNode.textContent.trim() });
  }

  const dollars = (text) => text.match(/\$[\d,]+/)?.[0];
  const parts = [...flow.querySelectorAll("[data-part]")].map((e) => {
    const [name, amount] = [e.querySelector("span"), e.querySelector("small")];
    return {
      id: e.dataset.part,
      text: e.textContent,
      amount: dollars(amount.textContent),
      styles: [getComputedStyle(name), getComputedStyle(amount)],
    };
  });
  const amountOf = (id) => parts.find((p) => p.id === id)?.amount;
  // The table's last row is the total, even while it's closed.
  const total = dollars([...document.querySelectorAll(".money-flow table tr")].at(-1).textContent);
  // Someone's own answers in the side column aren't results.
  const above = seen
    .filter(({ e }) => e.closest(".money-flow") && e.getBoundingClientRect().bottom <= flowTop)
    .map(({ text }) => text);
  const totals = [total, amountOf("taxes"), amountOf("cash")];
  const leads = ({ styles: [name, amount] }) =>
    Number.parseFloat(amount.fontSize) > Number.parseFloat(name.fontSize) &&
    Number(amount.fontWeight) >= Number(name.fontWeight);
  return {
    totalsFirst: {
      got: totals.filter((t) => above.some((text) => dollars(text) === t)).length,
      of: totals.length,
    },
    amountsLead: { got: parts.filter(leads).length, of: parts.length },
    percents: { got: parts.filter((p) => /\d%/.test(p.text)).length, of: parts.length },
    words: seen.reduce((n, { text }) => n + text.split(/\s+/).length, 0),
    controls: [...document.querySelectorAll("button, a[href], input, select, summary")].filter(
      isSeen,
    ).length,
  };
};

const readColors = () =>
  [...document.querySelectorAll(".flow-diagram rect")].map((e) => [
    e.dataset.kind,
    getComputedStyle(e).fill,
  ]);

/**
 * `page` is a Playwright page, and `story` is who's using the app. `change` runs in the page once the result is there, to
 * try a mark on a different page. It leaves the app wherever it ended, so don't reuse the page.
 */
export async function measure(page, story, url = "/", change = undefined) {
  await page.setViewportSize(WINDOW);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(url);
  const add = async (piece, ...fields) => {
    // It's either on screen, as "Add stock", or behind "More".
    const label = new RegExp(`^Add ${piece.replace(/[()]/g, "\\$&")}$`, "i");
    const wanted = page.getByRole("button", { name: label });
    if (!(await wanted.count())) await page.locator("[data-more]").click();
    await wanted.click();
    for (let i = 0; i < fields.length; i += 2)
      await page
        .getByLabel(fields[i])
        .first()
        .fill(fields[i + 1]);
    await page.getByRole("button", { name: /^Done with / }).click();
  };
  await page.getByLabel("What’s your yearly base salary?").fill(story.salary);
  await page.keyboard.press("Enter");
  await page.getByLabel("What state do you work in?").fill(story.state);
  await page.keyboard.press("Enter");
  if (story.rate) await page.getByLabel("Your state income tax rate").fill(story.rate);
  for (const [piece, ...fields] of story.adds) await add(piece, ...fields);
  await page.evaluate(() => document.fonts.ready);
  if (change) await page.evaluate(change);

  const screen = await page.evaluate(readScreen);

  const byKind = new Map();
  const byColor = new Map();
  const years = page.getByRole("group", { name: "Year on the job" }).getByRole("button");
  // Without stock or sign-on cash there's one year, and nothing to choose.
  for (let year = 0; year < Math.max(1, await years.count()); year++) {
    if (await years.count()) await years.nth(year).click();
    for (const [kind, color] of await page.evaluate(readColors)) {
      byKind.set(kind, new Set(byKind.get(kind)).add(color));
      byColor.set(color, new Set(byColor.get(color)).add(kind));
    }
  }
  if (await years.count()) await years.first().click();
  const isMixed = [...byKind.values(), ...byColor.values()].some((set) => set.size > 1);
  const colors = { kinds: byKind.size, colors: byColor.size, isMixed };

  const title = page.getByRole("heading", { level: 1 });
  const period = page.getByRole("group", { name: "Show amounts" });
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const staying = await Promise.all(
    [title, period].map((part) =>
      part.evaluate((e) => {
        const { top, bottom } = e.getBoundingClientRect();
        return top >= 0 && bottom <= innerHeight;
      }),
    ),
  );
  const staysOnScreen = { got: staying.filter(Boolean).length, of: staying.length };
  await page.evaluate(() => scrollTo(0, 0));

  const parts = page.locator(".flow-diagram [data-part]");
  const partsOpen = { got: 0, of: await parts.count() };
  for (let i = 0; i < partsOpen.of; i++) {
    const part = parts.nth(i);
    const name = await part.locator("span").first().innerText();
    await part.click();
    // Its name as a heading, with a sentence about it.
    const about = page
      .locator("section", { has: page.getByRole("heading", { name, exact: true }) })
      .locator("p")
      .first();
    if ((await about.count()) && /[a-z].*\./.test(await about.innerText())) partsOpen.got += 1;
    await page.keyboard.press("Escape");
  }

  const taxes = page.locator('.flow-diagram [data-part="taxes"] small');
  const monthly = await taxes.innerText();
  const yearly = period.getByRole("button", { name: "Yearly" });
  if (await yearly.count()) await yearly.click();
  const periodClicks = (await taxes.innerText()) === monthly ? null : 1;

  // Last, since it takes the flow away. It looks for a button, or a menu with a choice in it, that says "bars".
  let chartClicks = null;
  const isBars = () => page.locator(".flow-bars").isVisible();
  const chooser = page.getByRole("button", { name: /\b(bars|chart)\b/i });
  if (await chooser.count()) {
    await chooser.first().click();
    if (await isBars()) chartClicks = 1;
    else {
      const option = page
        .getByRole("menuitem", { name: /\bbars\b/i })
        .or(page.getByRole("option", { name: /\bbars\b/i }));
      if (await option.count()) {
        await option.first().click();
        if (await isBars()) chartClicks = 2;
      }
    }
  }

  return { ...screen, colors, staysOnScreen, partsOpen, periodClicks, chartClicks };
}
