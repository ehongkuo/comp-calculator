import { expect, test } from "vitest";
import { type Answers, read } from "../homepage/answers";
import { emptyRecord } from "../model/start";
import { confirm } from "./confirm";
import { linesOf } from "./lines";
import { readPay } from "./read";

// A grant whose amount is certain and whose length isn't plainly four years. The person is asked how many.
const stockIn = (text: string) => readPay(linesOf(text)).found.find((f) => f.id === "stock");
const GRANT = "You will be granted RSUs worth $90,000.";

test.each([
  "The RSUs vest over one year.",
  "The RSUs vest over three years.\nRSU grant date: first anniversary of your start date",
  "All units vest on your first anniversary.",
  "The RSUs vest in equal annual installments over three years.",
  "They vest 50%, 30% and 20% over three years.",
  "One third vests on each anniversary of your start date.",
  "Vesting: 3 years, quarterly",
  "The award vests in full on the third anniversary of the grant date.",
  "The RSUs vest over five years with a one-year cliff.",
  "They vest 20% a year.",
  "The units vest 20% per year over five years, beginning on the first anniversary of the grant date.",
  "Forty percent vest on the second anniversary of your start date, and a further twenty percent on each of the third, fourth and fifth anniversaries.",
  "One-third of the units vest on the second anniversary of the grant date, one-third on the fourth and the final third on the sixth.",
  "They vest monthly over 24 months, with no cliff.",
  "The grant date is June 1, 2027, and all units vest on June 1, 2028.",
  "They vest over three years.\nLet me know by Friday!",
  "They vest over three years.\nThe value of the shares when they vest may be higher or lower.",
  "They vest over three years.\nUnvested units are forfeited if you resign or are dismissed.",
  "They vest over three years.\nLet me know by Friday!\nIf a disagreement comes up that we cannot settle by talking, both sides agree to try mediation first.",
  "10% vests after one year, 20% after two years, 30% after three years and 40% after four years.",
  "The RSUs vest 25% after 12 months and the rest in equal quarterly installments over the following two years.",
  "The RSUs vest over 60 months, subject to your continued employment.",
  "They vest over two years.\nOur 401(k) match vests over four years.",
  "They vest over two years.\nAny units that have not vested when you leave will be forfeited.",
])("asks for the years: %s", (vesting) => {
  const stock = stockIn(`${GRANT}\n${vesting}`);
  expect(stock).toMatchObject({ value: "$90,000", asks: "years" });
  // Nothing about its length is guessed.
  expect(stock?.answers).toEqual({ stock: 90_000, stockUnit: "dollars" });
  expect(stock?.words).toContain("RSUs worth $90,000");
  expect(readPay(linesOf(`${GRANT}\n${vesting}`)).found.map((f) => f.id)).not.toContain("vesting");
});

test.each([
  "You will be granted RSUs worth $90,000 each year for three years.",
  "Every year for three years, you will be granted RSUs worth $90,000.",
  "RSUs worth $90,000 will vest each year for three years.",
  "You will be granted RSUs worth up to $90,000, vesting over three years.",
  "You will be granted RSUs worth about $90,000, vesting over three years.",
  "You will be granted options worth $90,000, vesting over three years.",
  "You will be granted a refresher of RSUs worth $90,000, vesting over three years.",
  "Dana Merrin will be granted RSUs worth $90,000, vesting over three years.",
  ...[
    "The RSUs vest over three years. Half of it is paid in cash.",
    "The RSUs vest over three years. That applies to the first $20,000.",
    "The RSUs vest over three years. We make a new grant like it every year.",
    "The RSUs vest over three years if targets are met.",
    "The RSUs vest over three years once the company is sold.",
    "The RSUs vest over three years. The amount will be reduced by your sign-on bonus.",
    "The RSUs vest over three years. That figure is still being negotiated.",
    "The RSUs vest over three years. You can choose between this and cash.",
    "The RSUs vest over three years. You may instead ask for three times as many options.",
    "The RSUs vest over three years. Should you resign before then, you will owe back everything you received.",
    "The RSUs vest over three years. Or half that.",
    "The RSUs vest over three years. Our lawyers are still deciding.",
    "The RSUs vest over three years. Sorry, typo there!",
    "The RSUs vest over three years. Take off a third for contractors.",
    "The RSUs vest over three years. Wrong file!",
    "The RSUs vest over three years. Not really.",
    "The RSUs vest over three years. We hope this gets approved.",
    "The RSUs vest over three years. Great news: it was trimmed!",
    "The RSUs vest over three years. We're excited to split this among the team.",
    "The RSUs vest over three years. You pay us for it.",
    "The RSUs vest 60% in year one and 60% in year two.",
    "You will also be granted RSUs worth $30,000, vesting over two years.",
  ].map((vesting) => `${GRANT} ${vesting}`),
])("leaves an unclear amount blank: %s", (text) => {
  expect(stockIn(text)).toBeUndefined();
});

test.each([
  "RSUs: 6,000 shares, vesting annually over five years",
  "Subject to Board approval, you will be granted 6,000 RSUs, vesting over three years.",
  "Equity: 6,000 restricted stock units, half vesting six months after your start date and half vesting twelve months after your start date.",
  "You will be granted 6,000 RSUs, and the full amount vests three years after you start.",
  "Alder Vane Foods will award you 6,000 restricted stock units, vesting over three years.",
  "In connection with your hire, Alder Vane Foods will grant you 6,000 restricted stock units, vesting in 20 equal quarterly installments over five (5) years.",
  "You will be granted 6,000 RSUs, which vest monthly over six years.",
  "You will be granted 6,000 restricted stock units (RSUs) that vest over a two-year period.",
])("asks for the years when they're in the same sentence: %s", (text) => {
  expect(stockIn(text)).toMatchObject({ value: "6,000 shares", asks: "years" });
});

test("plain four-year letters aren't asked about", () => {
  const stock = stockIn(`${GRANT}\nThe RSUs vest over four years.`);
  expect(stock).toMatchObject({ value: "$90,000", answers: { grantYears: "4" } });
  expect(stock).not.toHaveProperty("asks");
});

test("a grant with no length given is asked about, not taken as four years", () => {
  for (const said of [
    GRANT,
    "In addition, the Company will grant you $90,000 in restricted stock units.",
    "We offer a $140,000 annual salary, a $20,000 sign-on bonus, and $90,000 in RSUs.",
  ]) {
    const stock = stockIn(said);
    expect(stock, said).toMatchObject({ value: "$90,000", asks: "years" });
    expect(stock?.answers, said).not.toHaveProperty("grantYears");
  }
});

test.each([
  "Welcome aboard!",
  "We can't wait to see what you'll build here.",
  "Congratulations once again!",
  "See you soon at Alder Vane Foods!",
  "This is going to be fun!",
  "It's an honor to have you with us.",
  "Our kitchen has the best coffee in Denver.",
  "Take your time, and talk it over with your family.",
  "Should anything be unclear, just ask.",
  "Onward!",
])("small talk doesn't stop the question: %s", (said) => {
  const grant = `${GRANT} The RSUs vest over three years.`;
  for (const letter of [
    `${said}\n${grant}`,
    `${grant} ${said}`,
    `${grant}\n${said}\nBest regards,`,
  ])
    expect(stockIn(letter), letter).toMatchObject({ value: "$90,000", asks: "years" });
});

test("the years they typed are saved as theirs, starting even", () => {
  const asked: Partial<Answers> = {
    stock: 90_000,
    stockUnit: "dollars",
    vesting: null,
    yearly: null,
  };
  const save = (grantYears: Answers["grantYears"], before = emptyRecord()) =>
    confirm(before, { ...asked, grantYears }, { hasYears: true });
  const grantIn = (record: ReturnType<typeof save>) => record.jobs[0]?.pay[0];
  expect(read(save("3"))).toMatchObject({ stock: 90_000, grantYears: "3", vesting: null });
  expect(grantIn(save("3"))).toMatchObject({
    total: { source: "document" },
    vesting: { source: "assumed" },
  });
  expect(grantIn(save("1"))).toMatchObject({
    total: { source: "document" },
    vesting: { source: "typed" },
  });
  // A split they had for another grant doesn't stay.
  const own = confirm(emptyRecord(), {
    stock: 50_000,
    stockUnit: "dollars",
    grantYears: "2",
    vesting: "own",
    yearly: [70, 30],
  });
  expect(read(save("5", own))).toMatchObject({ grantYears: "5", vesting: null, yearly: null });
});

test.each([
  "Your new hire grant for Priya is $70,000 in RSUs, vesting over three years.",
  "Your new hire will receive $70,000 in RSUs, vesting over three years.",
  "In connection with your hire, Alder Foods will grant your manager RSUs with a value of $70,000, vesting over three years.",
  "In connection with your hire, Alder Foods will grant you RSUs with a value of $70,000 each year for three years.",
  "On the first anniversary of your hire, we will grant you RSUs worth $70,000, vesting over three years.",
  "We want approval first, so you will be granted RSUs worth $70,000, vesting over three years.",
  "You will be granted $70,000 in RSUs, a third of which vests over three years and the rest is forfeited.",
  "You will be granted $70,000 in RSUs, one-half of which you buy, vesting over three years.",
  ...[
    "The value of the grant may change before your start date.",
    "The amount of your award could still be adjusted.",
    "We may revise this offer before you start.",
    "The grant is subject to change.",
    "Its value may change before you join.",
    "Approval is still pending.",
    "The board has not yet approved the grant.",
    "The compensation committee will vote on this in May.",
  ].flatMap((said) => [
    `You will be granted RSUs worth $70,000. The RSUs vest over three years. ${said}`,
    `You will be granted RSUs worth $70,000. The RSUs vest over four years.\n${said}`,
  ]),
  "Subject to approval by the board of directors, which has not met yet, we plan the following.\nYou will be granted RSUs worth $70,000. The RSUs vest over three years.",
  "Once our leadership team approves, we can offer the following.\nYou will be granted RSUs worth $70,000. The RSUs vest over four years.",
])("offers no amount: %s", (said) => {
  const letter = `Dear Rowan,\nWe are pleased to offer you the position of Analyst. Your base salary will be $120,000 per year.\n${said}`;
  expect(readPay(linesOf(letter)).found.find((f) => f.id === "stock")).toBeUndefined();
});
