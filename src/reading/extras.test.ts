import { expect, test } from "vitest";
import { read } from "../homepage/answers";
import { writeDates } from "../homepage/dates";
import { readDates } from "../homepage/readDates";
import { emptyRecord } from "../model/start";
import { isPayRecord } from "../storage/check";
import { confirm, startError } from "./confirm";
import { linesOf } from "./lines";
import { readPay } from "./read";

const PAY = "Your base salary will be $120,000 per year.";
const readIn = (words: string) => readPay(linesOf(`${PAY}\n${words}`));
/** Only what's offered as plainly stated. */
const clearIn = (words: string) => readIn(words).found.filter((f) => !f.check);
const get = (id: string, words: string) => clearIn(words).find((f) => f.id === id)?.value;

test.each([
  "Your start date is June 7, 2027.",
  "Your start date will be Monday, June 7, 2027.",
  "Start date: 06/07/2027\nPlease sign by 04/28/2027.",
  "Start date: Monday, 06/07/2027",
  "Start Date\n2027-06-07",
  "Anticipated start date: 7 June 2027",
  "Your first day will be June 7th, 2027.",
  "You will start on Monday, June 7, 2027.",
  "You'll join us on June 7, 2027.",
  "Your employment with Fernbank Labs will begin on June 7, 2027.",
  "Your start date is June 7, 2027.\nThe RSUs vest from your start date.",
  "Your start date is June 7, 2027.\nThis offer is contingent on a background check before your start date.",
])("start date: %s", (words) => {
  expect(get("start", words)).toBe("June 7, 2027");
});

test("a slash date is read the way round another date in the letter shows", () => {
  expect(get("start", "Start date: 06/07/2027\nOffer issued: 28/04/2027")).toBe("July 6, 2027");
  expect(
    get("start", "Start date: 06/07/2027\nOffer issued: 28/04/2027\nReply by 04/29/2027"),
  ).toBeUndefined();
});

test.each([
  "Your start date is June 7.",
  "Start date: 06/07/2027",
  "Start date: 06/07/2027\nPlease sign by 04/05/2027.",
  "Your start date is Tuesday, June 7, 2027.",
  "Your start date is February 30, 2027.",
  "Your start date will be June 7, 2027 or June 14, 2027.",
  "Your start date is on or about June 7, 2027.",
  "Your start date is tentatively June 7, 2027.",
  "Your start date is June 7, 2027, subject to your visa.",
  "Your start date is June 7, 2027.\nYour start date may move if the lab opens late.",
  "Start date: June 7, 2027\nStart date: June 21, 2027",
  "Start date: June 7, 2027, or another day that suits you",
  "Please sign by June 7, 2027.",
  "Your benefits begin on June 7, 2027.",
  "Orientation is on June 7, 2027.",
  "We would like you to start no later than June 7, 2027.",
  "Congratulations on being promoted.\nYour start date is June 7, 2027.",
])("no start date: %s", (words) => {
  expect(get("start", words)).toBeUndefined();
});

test.each([
  ["We match 50% of your 401(k) contributions up to 6% of your salary.", "50% up to 6% of salary"],
  ["401(k) match: 50% of the first 6% of pay", "50% up to 6% of salary"],
  [
    "The company matches 100% of the first 4% you contribute to the 401(k).",
    "100% up to 4% of salary",
  ],
  [
    "We offer a 401(k) with a dollar-for-dollar match up to 5% of salary.",
    "100% up to 5% of salary",
  ],
  [
    "We match 50 cents for every dollar you contribute to the 401(k), up to 6% of pay.",
    "50% up to 6% of salary",
  ],
  [
    "We match 100% of the first 3% and 50% of the next 2% of salary you put in the 401(k).",
    "100% up to 3% of salary, then 50% of the next 2%",
  ],
  [
    "We have a 401(k) plan.\nThe company matches 50% of your contributions up to 6% of salary.",
    "50% up to 6% of salary",
  ],
  [
    "We match 50% of your 401(k) contributions up to 6% of salary.\nThe match vests over three years.",
    "50% up to 6% of salary",
  ],
])("401(k) match: %s", (words, value) => {
  expect(get("match", words)).toBe(value);
});

test.each([
  "We offer a 401(k) match.",
  "We offer a 4% 401(k) match.",
  "We match your 401(k) up to 4%.",
  "After one year, we match 50% of your 401(k) contributions up to 6% of salary.",
  "We match 50% of your 401(k) contributions up to 6% of salary.\nYou can join the 401(k) after 90 days.",
  "We may match 50% of your 401(k) contributions up to 6% of salary.",
  "We match 50% of your 401(k) contributions up to 6% of salary, at our discretion.",
  "We match 50% of your 401(k) contributions up to 6% of salary.\nThe match is reviewed every year.",
  "We match 50% of your 401(k) contributions up to 6% of salary.\nWe match 100% of your 401(k) contributions up to 4% of salary.",
  "We match 50% of your 401(k) contributions up to $5,000.",
  "We match 50% of your 403(b) contributions up to 6% of salary.",
  "We match 50% of your gifts to charity up to 1% of salary.",
  "We contribute 3% of salary to your 401(k).",
])("no 401(k) match: %s", (words) => {
  expect(get("match", words)).toBeUndefined();
});

test.each([
  ["You can join our Employee Stock Purchase Plan and buy shares at a 15% discount.", "15%"],
  ["ESPP: 10% discount", "10%"],
  ["Our ESPP lets you buy company stock at 85% of the market price.", "15%"],
  ["You may contribute up to 10% of your pay to the ESPP and buy stock at a 15% discount.", "15%"],
  ["We have an employee stock purchase plan.\nIt lets you buy shares at a discount of 15%.", "15%"],
])("stock purchase plan: %s", (words, off) => {
  expect(get("stockPlan", words)).toBe(`${off} off the share price`);
});

test.each([
  "You can join our employee stock purchase plan.",
  "You can buy shares through the ESPP at a discount.",
  "You can buy shares through the ESPP at up to a 15% discount.",
  "After six months you can join the ESPP and buy shares at a 15% discount.",
  "We hope to launch an ESPP with a 15% discount.",
  "The ESPP has a 15% discount.\nThe plan is closed until next year.",
  "The ESPP has a 25% discount.",
  "The ESPP has a 10% discount, or a 15% discount for directors.",
  "You get a 15% discount in our stores.",
])("no stock purchase plan: %s", (words) => {
  expect(get("stockPlan", words)).toBeUndefined();
});

// The number's own sentence is plain, and another part of the letter changes it.
const MATCH = "We match 50% of your 401(k) contributions up to 6% of salary.";
const ESPP = "ESPP: 15% discount";
const START = "Your start date is June 7, 2027.";

test.each([
  "Company retirement contributions start after twelve months of service.",
  "Matching payments have been on hold since last summer.",
  "The company's contributions to the plan begin in your second year.",
  "Your first 90 days are a probationary period.",
  "There is a six-month waiting period for some benefits.",
  "The match has been paused.",
  "Employer contributions resume in January.",
  "We stopped matching in the spring and hope to restart.",
])("a match changed elsewhere: %s", (other) => {
  expect(get("match", `${MATCH}\nYou will have 15 days of vacation.\n${other}`)).toBeUndefined();
  expect(get("match", `${other}\nYou will have 15 days of vacation.\n${MATCH}`)).toBeUndefined();
});

test.each([
  "The stock plan enrolls people only in November.",
  "You can join the purchase plan after a year.",
  "Your first 90 days are a probationary period.",
  "The stock plan is on hold this year.",
  "The next window to buy shares opens in January 2028.",
  "Employees may start buying stock once they have worked here for six months.",
])("a purchase plan changed elsewhere: %s", (other) => {
  expect(get("stockPlan", `${ESPP}\nYou will have 15 days of vacation.\n${other}`)).toBeUndefined();
});

test.each([
  "We'll push the start back; send me a day that works.",
  "*Assumes your work visa is approved by then.",
  "If the decision comes later, we will need to agree on another date.",
  "We can move that date if your notice runs long.",
  "Tell me if a different day suits you.",
  "The date depends on when the lab opens.",
])("a start date changed elsewhere: %s", (other) => {
  expect(get("start", `${START}\nYou will have 15 days of vacation.\n${other}`)).toBeUndefined();
});

test("a match and a plan under a heading that makes them wait", () => {
  const words = `When you complete your training, you will also have:\n- 401(k) match: 50% of the first 6% of pay\n- ${ESPP}`;
  expect(get("match", words)).toBeUndefined();
  expect(get("stockPlan", words)).toBeUndefined();
  expect(get("start", "Start date: June 7, 2027*")).toBeUndefined();
});

test.each([
  "Your health coverage starts on your first day.",
  "The match is yours from your first day.",
  "Your RSUs vest over four years, starting one year after your start date.",
  "Please sign and return this letter by May 3, 2027.",
  "You must show proof of work authorization on your first day.",
  "This offer is contingent on a background check.",
])("left alone by: %s", (other) => {
  const words = `${START}\n${MATCH}\n${ESPP}\n${other}`;
  expect(get("start", words)).toBe("June 7, 2027");
  expect(get("match", words)).toBe("50% up to 6% of salary");
  expect(get("stockPlan", words)).toBe("15% off the share price");
});

// Written before the rule they test. Each stands away from the value it changes.
const LETTER = (other: string) =>
  `Dear Hester,\n${START}\n${MATCH}\n${ESPP}\nYou will have 15 days of vacation.\n${other}\nSincerely,\nDana Orrin`;
const leftBy = (other: string) =>
  clearIn(LETTER(other))
    .map((f) => f.id)
    .filter((id) => ["start", "match", "stockPlan"].includes(id));

test.each([
  ["Your start date depends on your background check and may move.", ["match", "stockPlan"]],
  ["If your move takes longer than planned, your start will shift.", ["match", "stockPlan"]],
  ["Your first day hinges on the results of your fingerprint check.", ["match", "stockPlan"]],
  ["You could begin sooner should you wish.", ["match", "stockPlan"]],
  ["You may be placed in the July training group.", ["match", "stockPlan"]],
  ["The match described above ends on December 31, 2027.", []],
  ["Buyers do not receive the match.", ["start", "stockPlan"]],
  ["The match is being phased out.", ["start", "stockPlan"]],
  ["The purchase plan is awaiting shareholder approval.", ["start", "match"]],
  ["Our ESPP is for employees in California.", ["start", "match"]],
  ["The stock purchase plan has run out of shares.", ["start", "match"]],
  ["Both programs are under review and may not be offered next year.", ["start"]],
  ["Neither plan is open to rehired staff in their first year.", []],
  ["This is a fixed-term position.", ["start"]],
  ["The company may drop any of its plans.", ["start"]],
  ["This offer, including the start date, is subject to a drug screen.", []],
  ["Some of the terms above are out of date.", []],
  ["Everything above is subject to budget approval.", []],
])("%s leaves %j", (other, ids) => {
  expect(leftBy(other).sort()).toEqual([...ids].sort());
});

test.each([
  "Your health insurance starts on your first day.",
  "Please sign and return this letter to our front desk by May 3, 2027.",
  "You can enroll in the 401(k) through our HR portal.",
  "The match vests at 25% a year over four years.",
  "Bring your passport on your first day.",
  "This offer is contingent on a satisfactory background check and a clean driving record.",
  "We look forward to seeing you on June 7.",
  "More details about our benefits are in the enclosed guide.",
  "If you have any questions about these terms, call Dana.",
])("changes nothing: %s", (other) => {
  expect(leftBy(other)).toEqual(["start", "match", "stockPlan"]);
});

test("a match in another country isn't a 401(k)", () => {
  expect(
    get("match", "Group RRSP: the company matches 50% of the first 6% of pay."),
  ).toBeUndefined();
  expect(get("match", `${MATCH}\nAll amounts are in Canadian dollars.`)).toBeUndefined();
});

test("each is saved as from the document, and what they typed as typed", () => {
  const { found } = readIn(
    "Your start date is June 7, 2027.\nWe match 100% of the first 3% and 50% of the next 2% of salary you put in the 401(k).\nESPP: 10% discount",
  );
  const start = found.find((f) => f.start)?.start;
  const answers = Object.assign({}, ...found.map((f) => f.answers));
  const after = confirm(emptyRecord(), answers, { plan: 8, ...(start && { start }) });
  expect(isPayRecord(after)).toBe(true);
  expect(read(after)).toMatchObject({
    match: 100,
    matchLimit: 3,
    isNextMatchOpen: true,
    nextMatch: 50,
    nextMatchLimit: 2,
    plan: 8,
    planDiscount: 10,
  });
  expect(after.jobs[0]?.start).toEqual({ value: "2027-06-07", source: "document" });
  expect(after.person.choices.stockPurchasePercent).toEqual({ value: 8, source: "typed" });
  const plan = after.jobs[0]?.pay.find((p) => p.kind === "stockPurchasePlan");
  expect(plan).toMatchObject({ discountPercent: { value: 10, source: "document" } });
});

test("a start date after a move they've added isn't used", () => {
  const start = writeDates(
    confirm(emptyRecord(), { salary: 120_000, state: "TX" }),
    { kind: "move", move: null },
    {
      start: "2026-03-02",
      amount: null,
      place: {
        state: { value: "NJ", source: "typed" },
        taxRatePercent: null,
        home: null,
        livesInNewYorkCity: null,
        start: { value: "2026-09-01", source: "typed" },
      },
    },
  );
  expect(startError(start, "2027-06-07")).toMatch(/before your move/);
  expect(readDates(confirm(start, {}, { start: "2027-06-07" })).start).toBe("2026-03-02");
  expect(readDates(confirm(start, {}, { start: "2026-04-06" })).start).toBe("2026-04-06");
});
