import { expect, test } from "vitest";
import { linesOf } from "./lines";
import { readPay } from "./read";

// Invented wordings, one idea each. The document-wide checks are in standing.ts.
const foundIn = (text: string) =>
  Object.fromEntries(readPay(linesOf(text)).found.map(({ id, value }) => [id, value]));

const BLANK: Record<string, string[]> = {
  "someone else’s pay": [
    "Please share the news with your team member.\nNew base salary: $120,000 per year",
    "Her new salary is below.\nNew base salary: $120,000 per year",
  ],
  "a letter that isn’t real": [
    "Please don't treat this email as an offer.\nYour base salary will be $120,000 per year.",
    "The candidate and all amounts have been invented for this exercise.\nYour base salary will be $120,000 per year.",
    "Sample letter\nDear Sam,\nYour base salary will be $120,000 per year.",
    "SAMPLE OFFER LETTER\nYour base salary will be $120,000 per year.",
    "Offer letter template\nYour base salary will be $120,000 per year.",
    "Example offer letter\nYour base salary will be $120,000 per year.",
    "Specimen\nYour base salary will be $120,000 per year.",
    "For illustration purposes only\nYour base salary will be $120,000 per year.",
    "Job Offer Letter (Sample)\nYour base salary will be $120,000 per year.",
    "This is a mock offer.\nYour base salary will be $120,000 per year.",
    "Not a real offer\nYour base salary will be $120,000 per year.",
    "This is not an offer of employment.\nYour base salary will be $120,000 per year.",
    "!Sample Pay Stub\nPay Period 08/02/2027 - 08/15/2027\nPay Date 08/20/2027\nEarnings  Hours  Current  YTD\nRegular  80.00  4,000.00  68,000.00",
  ],
  "an offer that is off, or not settled": [
    "Until they give the green light I can't send a letter.\nYour base salary will be $120,000 per year.",
    "Here is what I have asked for on your behalf:\nBase salary: $120,000",
    "Your base salary will be $120,000 per year.\nUnfortunately, we are unable to move forward with this offer.",
    "Your base salary will be $120,000 per year.\nWe have decided not to proceed with your hire.",
    "Your base salary will be $120,000 per year.\nThis position has been filled.",
    "Your base salary will be $120,000 per year.\nThe role has been eliminated.",
    "Your base salary will be $120,000 per year.\nWe regret that the offer below is off the table.",
    "Your base salary will be $120,000 per year.\nThis offer lapsed on May 3, 2027.",
    "Your base salary will be $120,000 per year.\nWe must withdraw this offer.",
    "Your base salary will be $120,000 per year.\nWe are retracting our offer.",
    "Your base salary will be $120,000 per year.\nPlease ignore this letter.",
    "Your base salary will be $120,000 per year.\nThe offer has been pulled.",
    "Your base salary will be $120,000 per year.\nThis offer is on hold.",
    "Your base salary will be $120,000 per year.\nWe received your decision to decline.",
    "Your base salary will be $120,000 per year.\nDue to a hiring freeze we cannot honor this offer.",
    "Your base salary will be $120,000 per year.\nThis offer is null and void.",
    "Your base salary will be $120,000 per year.\nThis offer is not yet approved.",
    "Your base salary will be $120,000 per year.\nPending approval by finance.",
    "Your base salary will be $120,000 per year.\nThis is a verbal offer only and figures may change.",
    "Your base salary will be $120,000 per year.\nWe have offered the role to another candidate.",
    "Your base salary will be $120,000 per year.\nYou have turned down this offer.",
    "Your base salary will be $120,000 per year.\nYour offer is contingent upon funding approval from finance.",
    "Your base salary will be $120,000 per year.\nWe regret to tell you the team is being dissolved.",
    "Your base salary will be $120,000 per year.\nPlease treat our earlier offer as cancelled.",
    "Your base salary will be $120,000 per year.\nWe're no longer hiring for this role.",
    "Your base salary will be $120,000 per year.\nThe start date has been pushed back indefinitely.",
    "Your base salary will be $120,000 per year.\nThe attached letter supersedes this one.",
  ],
  "pay that starts later": [
    "Your base salary will be $120,000 per year, effective January 1, 2029.",
    "Your base salary will be $120,000 per year after your first six months.",
    "Your base salary will be $120,000 per year starting in your second year.",
    "Your base salary will be $120,000 per year.\nThis rate applies once you finish probation.",
    "Your base salary will be $120,000 per year.\nUntil then you will be paid a training wage.",
    "Your base salary will be $120,000 per year.\nFor the first 90 days you will be paid $90,000.",
    "Beginning in month seven, your base salary will be $120,000 per year.",
    "Your base salary will be $120,000 per year.\nThis salary takes effect after your probationary period.",
    "Your base salary will be $120,000 per year.\nYour first three months are paid at 80% of that.",
    "Your base salary will be $120,000 per year.\nWhile on probation you will earn $4,000 a month.",
    "Your base salary will be $120,000 per year.\nThe above only kicks in from your seventh month.",
    "Your base salary will be $120,000 per year.\nWe'll start you on $91,000 and move you up at six months.",
  ],
  "money or a job outside the US": [
    "Your base salary will be $120,000 per year.\nAll amounts are in Canadian dollars.",
    "Your base salary will be $120,000 per year.\nAll figures are stated in CAD.",
    "Your base salary will be $120,000 per year.\nYou will be paid in local currency.",
    "Your base salary will be $120,000 per year.\nSalary is paid in pounds sterling.",
    "Your base salary will be $120,000 per year.\nAmounts shown in euros.",
    "Your base salary will be $120,000 per year.\nCurrency: AUD",
    "Your base salary will be $120,000 per year.\nYou will work in Toronto, Ontario.",
    "Your base salary will be $120,000 per year.\nAll dollar amounts are Canadian.",
    "Your base salary will be $120,000 per year.\nPayable in Mexican pesos.",
    "Your base salary will be $120,000 per year.\nYou will be enrolled in the RRSP and Canada Pension Plan.",
    "Your base salary will be $120,000 per year.\nYou'll be on our payroll in Vancouver.",
    "Your base salary will be $120,000 per year.\nEquivalent to about USD 88,000 at current rates.",
    "This letter describes our bonus programme for London staff.\nYour base salary will be $120,000 per year.",
    "Your base salary will be $120,000 per year.\nThis letter describes pay for our London staff.",
  ],
  "stock that doesn’t take four years": [
    "You will be granted RSUs worth $200,000.\nThe grant is earned over 36 months.",
    "You will be granted RSUs worth $200,000.\nShares are released in three equal annual installments.",
    "You will be granted RSUs worth $200,000.\nYour shares become yours over five years.",
    "You will be granted RSUs worth $200,000.\nHalf arrives after one year and half after two.",
    "You will be granted RSUs worth $200,000.\nThey vest 20% a year.",
    "You will be granted RSUs worth $200,000.\nThey vest in full on the second anniversary.",
    "You will be granted RSUs worth $200,000.\nAll units vest immediately.",
    "You will be granted RSUs worth $200,000.\nThe grant is delivered quarterly for 12 quarters.",
    "You will be granted RSUs worth $200,000.\nOwnership passes to you over a three-year schedule.",
    "You will be granted RSUs worth $200,000.\nThe shares are fully yours after 24 months.",
    "You will be granted RSUs worth $200,000.\n1/3 of the units are released each year.",
    "You will be granted RSUs worth $200,000.\nThe units convert into shares over 60 months.",
    "You will be granted RSUs worth $200,000.\nYou'll own all of them by your third anniversary.",
    "You will be granted RSUs worth $200,000.\nA fifth of them land each year.",
    "You will be granted RSUs worth $200,000.\nSchedule: 50/50 at 12 and 24 months.",
    "You will be granted RSUs worth $200,000 per year.",
    "You will be granted RSUs worth $200,000 over a two-year period.",
  ],
  "pay that isn’t only salary": [
    "You will earn $150,000 per year in RSUs.",
    "You will earn $150,000 per year including commission.",
    "Your on-target pay is $150,000 per year.",
    "You'll earn $150,000 a year between salary and stock.",
    "Your starting pay will be $150,000 all-in.",
  ],
};
for (const [what, texts] of Object.entries(BLANK))
  test.each(texts)(`${what} is left blank: %s`, (text) => {
    expect(foundIn(text)).toEqual({});
  });

// The usual small print doesn't get in the way.
test.each([
  "Your base salary will be $120,000 per year.\nThis offer is contingent on a background check.",
  "Your base salary will be $120,000 per year.\nThis offer will expire on May 3, 2027.",
  "Your base salary will be $120,000 per year.\nThis offer expires at 5pm on Friday. If you decline, let us know.",
  "Your base salary will be $120,000 per year.\nThis letter is not a contract of employment for any specific period.",
  "Your base salary will be $120,000 per year.\nThis letter supersedes all prior discussions and agreements.",
  "Your base salary will be $120,000 per year.\nIf you have questions, please don't hesitate to ask, for example about benefits.",
  "Your base salary will be $120,000 per year.\nThis offer remains open until May 3 and may be withdrawn if not signed.",
  "Your base salary will be $120,000 per year.\nDuring your first week you will complete training.",
  "Your base salary will be $120,000 per year.\nThe first 90 days are an introductory period.",
  "Your base salary will be $120,000 per year.\nBenefits begin on the first of the month after 30 days.",
  "Your base salary will be $120,000 per year.\nEmployment with us is at will and either party may end it at any time.",
  "Your base salary will be $120,000 per year.\nYour start date is June 7, 2027.\nWe look forward to working with you.",
  "We are pleased to offer you the position of Sample Analyst.\nYour base salary will be $120,000 per year.",
  "Your base salary will be $120,000 per year.\nYou'll work with teams in London and Toronto.\nYour work location is Austin, Texas.",
  "Your base salary will be $120,000 per year.\nWe are unable to sponsor visas for this role.",
  "Your base salary will be $120,000 per year.\nA laptop will be delivered in the first week.\nTo accept or decline, reply by Friday.",
  "You will be granted RSUs worth $200,000.\nThe grant vests over four years and shares are delivered quarterly.",
  "You will be granted RSUs worth $200,000.\nThis grant is subject to approval by our Board of Directors.",
  "Your base salary will be $120,000 per year.\nYour salary will be reviewed annually.",
  "Your salary takes effect on your start date. Your base salary will be $120,000 per year.",
  "Your base salary will be $120,000 per year.\nThis offer is contingent on proof of your work authorization.",
  "Your base salary will be $120,000 per year.\nThis offer is subject to satisfactory references and approval of your visa.",
  "Your base salary will be $120,000 per year.\nThis policy applies after 90 days.",
  "Your base salary will be $120,000 per year.\nHealth coverage takes effect after your first month.",
  "Your base salary will be $120,000 per year.\nExpenses need manager approval.",
  "Your base salary will be $120,000 per year.\nIn this role you will lead training for new staff.",
  "Your base salary will be $120,000 per year.\nWe do not extend offers lightly and are excited to have you.",
  "Your base salary will be $120,000 per year.\nThis letter, when signed, replaces any earlier letter.",
])("still read: %s", (text) => {
  expect(Object.keys(foundIn(text))).toContain(/RSU/.test(text) ? "stock" : "salary");
});

test.each<[string, Record<string, string>]>([
  ["You will be paid $120,000 per year.", { salary: "$120,000" }],
  ["You will earn $120,000 annually.", { salary: "$120,000" }],
  ["We will pay you $120,000 per year.", { salary: "$120,000" }],
  ["Your annual pay will be $120,000.", { salary: "$120,000" }],
  ["Starting pay: $120,000/year", { salary: "$120,000" }],
  ["Your base wage will be $120,000 per year.", { salary: "$120,000" }],
  ["Salary | $120,000 | per year", { salary: "$120,000" }],
  [
    "Your annualized base salary will be $120,000, paid on our semi-monthly payroll.",
    { salary: "$120,000" },
  ],
  ["The annual base salary for this position is $120,000.", { salary: "$120,000" }],
  ["Salary of one hundred twenty thousand dollars ($120,000) per year.", { salary: "$120,000" }],
  [
    "Your base salary will be $120,000 per year, paid in accordance with the Company's normal payroll practices.",
    { salary: "$120,000" },
  ],
  [
    "Your base salary will be $120,000.\nThis letter supersedes all prior discussions and agreements.",
    { salary: "$120,000" },
  ],
  [
    "You will have a target bonus opportunity of 15% of your annual base salary.",
    { bonus: "15% of salary" },
  ],
  [
    "You are eligible for our annual bonus program, targeted at 15% of base salary.",
    { bonus: "15% of salary" },
  ],
  [
    "We will also pay you a $20,000 signing bonus within 30 days of your start date.",
    { signOn: "$20,000" },
  ],
  [
    "We'll recommend to the Board that you be granted RSUs with a value of $200,000, vesting over four years.",
    { stock: "$200,000" },
  ],
  ["Equity\t$200,000 RSU grant, 4-year vest", { stock: "$200,000" }],
  ["You will report to our Denver, CO office.", { state: "Colorado" }],
  ["You will be employed in our Austin, Texas office.", { state: "Texas" }],
  ["Your assigned work location is 200 Oak St, Austin, TX 78701.", { state: "Texas" }],
  [
    "Pay Period Start: 08/01/2027\nPay Period End: 08/15/2027\nPay Date: 08/15/2027\nEarnings  Current Amount  YTD Amount\nSalaried Earnings  5,000.00  75,000.00",
    { salary: "$120,000" },
  ],
  [
    "Payroll Period 08/02/2027 - 08/15/2027\nPayment Date 08/20/2027\nGross Earnings  Hours  Current  YTD\nStraight Time  80.00  4,000.00  68,000.00",
    { salary: "$104,000" },
  ],
  [
    "Pay Period 08/02/2027 - 08/15/2027\nPay Date 08/20/2027\nEarnings | Hours | Current | YTD\nSalary | 80.00 | 4,000.00 | 68,000.00\nTaxes | Current | YTD\nColorado State Income Tax | 150.00 | 2,550.00",
    { salary: "$104,000", state: "Colorado" },
  ],
  [
    "Annual base salary   $121,000.00   Vacation   15 days\nHiring bonus   $2,500   Holidays   11 days",
    { salary: "$121,000", signOn: "$2,500" },
  ],
  ["Reports to:   G. Marsh   Work site:   Dayton, OH", { state: "Ohio" }],
  ["Work location | Boulder, Colorado (hybrid, 3 days on site)", { state: "Colorado" }],
  ["Office   San Jose, California", { state: "California" }],
  ["We'd like to offer you the Analyst role in Boise, Idaho.", { state: "Idaho" }],
  [
    "We are happy to offer you a position at our St. Paul, Minnesota office.",
    { state: "Minnesota" },
  ],
  ["You will join the bonus plan. Your target is 10% of base salary.", { bonus: "10% of salary" }],
  ["Your pay: $86,000 annually", { salary: "$86,000" }],
  [
    "Your base salary will be $94,500 per year, paid every other Friday, less applicable withholdings.",
    { salary: "$94,500" },
  ],
  [
    "You'll get RSUs worth $80,000, which vest over four years with a one-year cliff and quarterly after that.",
    { stock: "$80,000" },
  ],
  [
    "Pay date 09/30/2026\nPay frequency Monthly\nWork location: Houston, Texas\n   This month   Year to date\nMonthly salary, full period   7,250.00   65,250.00\nNet pay   5,317.00   47,861.00",
    { salary: "$87,000", state: "Texas" },
  ],
  [
    "Pay period 08/02/2027 - 08/15/2027\nPay date 08/20/2027\nEarnings  Hours  Current  YTD\nRegular ......  80.00  4,000.00  68,000.00\nDeductions  Current  YTD\n401(k), employee deferral (5%)  200.00  3,400.00",
    { salary: "$104,000", k401: "5%, traditional" },
  ],
])("read: %s", (text, truth) => {
  expect(foundIn(text)).toEqual(truth);
});
