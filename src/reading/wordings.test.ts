import { expect, test } from "vitest";
import { linesOf } from "./lines";
import { readPay } from "./read";
import SENTENCES from "./sentences.json";

// Invented wordings, one idea each. The document-wide checks are in standing.ts.
const foundIn = (text: string) =>
  Object.fromEntries(
    readPay(linesOf(text)).found.map(({ id, value, asks }) => [
      asks ? "stock to ask about" : id,
      value,
    ]),
  );

const BLANK: Record<string, string[]> = {
  "someone else's pay, whoever is named": [
    "Please set up Priya Sandoval in payroll by Friday.\nBase salary: $140,000 per year.",
    "Priya joins the lab on June 7, 2027.\nBase salary: $140,000 per year.",
    "I am writing on behalf of Priya Sandoval.\nBase salary: $140,000 per year.",
    "We intend to employ Priya Sandoval.\nBase salary: $140,000 per year.",
    "New starter: Priya Sandoval\nBase salary: $140,000 per year.",
    "Mx. Sandoval: terms\nBase salary: $140,000 per year.",
    "We are writing about your employee, Dov Merrin. We have offered Mr. Merrin a base salary of $140,000 per year. Please confirm his notice period.",
    "We have offered Dov Merrin a base salary of $140,000 per year.",
    "We have offered Ms. Tarn a base salary of $140,000 per year.",
    "Dov Merrin will be paid a base salary of $140,000 per year.",
    "Dov will be paid a base salary of $140,000 per year.",
    "Dov Merrin, our new analyst, will earn a base salary of $140,000 per year.",
    "Mr. Merrin's base salary will be $140,000 per year.",
    "Dov Merrin's base salary will be $140,000 per year.",
    "We're hiring Dov Merrin as an analyst. The base salary will be $140,000 per year.",
    "A base salary of $140,000 per year has been offered to Dov Merrin.",
    "Dov starts with us at a base salary of $140,000 per year.",
    "This is about your tenant.\nThe base salary is $140,000 per year.",
    "The base salary is $140,000 per year.\nPlease confirm her notice period.",
  ],
  "words like ordinary layouts, that mean something else": [
    "Pay periods per year: 26\nPay date 05/21/2027\nAnnual salary: $80,000.00\nEarnings   Current   YTD\nRegular   3,076.92   30,769.20\nCPP   170.00   1,700.00\nNet pay   2,300.00   23,000.00",
    "Pay periods per year: 26\nPay date 05/21/2027\nAnnual salary: $80,000.00\nEarnings   Current   YTD\nRegular   3,076.92   30,769.20\nEI   50.00   500.00\nNet pay   2,300.00   23,000.00",
    "Pay periods per year: 26\nPay date 05/21/2027\nAnnual salary: $80,000.00\nEarnings   Current   YTD\nRegular   3,076.92   30,769.20\nOntario tax   200.00   2,000.00\nNet pay   2,300.00   23,000.00",
    "Pay periods per year: 26\nPay date 05/21/2027\nAnnual salary: $80,000.00\nEarnings   Current   YTD\nRegular   3,076.92   30,769.20\nRRSP   100.00   1,000.00\nNet pay   2,300.00   23,000.00",
    "Pay periods per year: 26\nPay date 05/21/2027\nAnnual salary: $80,000.00\nEarnings   Current   YTD\nRegular   3,076.92   30,769.20\nYour T4 will be mailed in February.\nNet pay   2,300.00   23,000.00",
    "NOW HIRING: Site Analyst\nBase salary: $80,000 per year\nLocation: Dayton, Ohio",
    "Base salary: $80,000 per year\nApply online with a resume.",
    "Pay schedule: twice a month\nPaid June 15, 2027\nWhat you earned\nCommission ........ $4,125.00   (YTD $45,375.00)\nNet pay ........ $2,883.52   (YTD $31,718.72)",
    "Pay schedule: twice a month\nPay date 06/15/2027\nSalary ........ $4,125.00   (YTD $4,125.00)\nNet pay ........ $2,883.52   (YTD $2,883.52)",
    "You will work at our client's office in Reno, Nevada.",
    "You will work at our customer site in Reno, Nevada.",
    "You will interview at our laboratory in Rochester, New York.",
    "We offer you a role supporting the team at our plant in Rochester, New York.",
    "We offer you the job, and the wider group sits at our plant in Rochester, New York.",
    "We confirm you will replace Pat, who served as Port Trainee in Mobile, Alabama.",
    "Where: Austin, TX or Boise, ID",
    "Office: Hartford, Connecticut or remote",
    "Base pay: 156k to 170k",
    "Base pay: 156k CAD",
    "Budget for team: 156k",
    "Because your current salary is high, you will receive a sign-on bonus of $7,500 if you stay a year.",
    "In addition to what they pay, you will receive a bonus of 10% of their profits.",
    "You will earn up to one hundred twenty thousand dollars ($120,000) each year.",
    "You'd asked for a salary of $158,500.",
    "Target bonus (12.5%) $16,000 or $20,000",
    "Sign-on bonus (one time) $12,000 or more",
    "Equity - $60K in RSUs, vests over 3 yrs",
    "Your bonus target under the old plan will be 14%.",
    "Weekly payroll\nPaid every two weeks\nPay date 05/22/2026\nDescription  HRS  Amount  YTD Amount\nRegular  40.00  1,450.00  30,450.00\nNet pay  1,130.53  23,741.13",
  ],
  "words like ones we read, that mean something else": [
    "You will receive a sign-on bonus of $20,000 one time in stock.",
    "Your monthly salary of $25,000 will be paid on the 1st.",
    "The job pays $67,500 a year in total compensation.",
    "You will earn $90,000 a year once certified.",
    "Employees will earn $90,000 per year.",
    "Your target is 10% of sales.",
    "Your target is 10% of base salary in stock.",
    "Your manager took the role in Boise, Idaho.",
    "You will join us as an Analyst; interviews are at our Boise, Idaho office.",
    "Pay period 08/01/2027 - 08/31/2027\nPay date 08/31/2027\nYou have not worked a full month\nNet pay 2,000.00\nSalary 4,000.00",
    "Pay period 08/02/2027 - 08/15/2027\nPay date 08/20/2027\nEarnings  Current  YTD\nSalary 72 hrs 3,600.00 68,000.00",
  ],
  "someone else’s pay": [
    "Here are the details of the new hire on your team.\nSalary: $79,500",
    "She'll be your new Billing Supervisor, and her terms are:\nSalary: $79,500",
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
    "I've marked the offer as declined.\n> Your base salary will be $120,000 per year.",
    "I'm going to pass on this one.\nYour base salary will be $120,000 per year.",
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
    const found = foundIn(text);
    // The person is asked how long it takes, and the amount is still right.
    if (what === "stock that doesn’t take four years" && "stock to ask about" in found)
      expect(found).toEqual({ "stock to ask about": "$200,000" });
    else if (text.includes("vests over 3 yrs"))
      expect(found).toEqual({ "stock to ask about": "$60,000" });
    else expect(found).toEqual({});
  });

test.each([
  ["You'd get a salary of $158,500 if you passed the exam.", "salary", "$158,500"],
  ["Sign-on bonus: $9,000 in exchange for your bonus", "signOn", "$9,000"],
  [
    "You will be granted RSUs worth $80,000, vesting over four years for each year of service.",
    "stock",
    "$80,000",
  ],
])("offered to check, never as clear: %s", (text, id, value) => {
  const { found } = readPay(linesOf(text));
  expect(found.map((f) => [f.id, f.value, !!f.check])).toEqual([[id, value, true]]);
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
  "Your base salary will be $140,000 per year.\nYour manager will be Dana Orrin.",
  "Your base salary will be $140,000 per year.\nPlease return the signed letter to Dana Orrin.",
  "Your base salary will be $140,000 per year.\nWe offer Fidelity as our 401(k) provider.",
  "Your base salary will be $140,000 per year.\nYour employee handbook has more.",
  "Your base salary will be $140,000 per year.\nWe hired Dana Orrin's old team last year.",
  "Employee will be paid a base salary of $140,000 per year.",
  "Base Salary will be paid at $140,000 per year.\nYour base salary will be $140,000 per year.",
  "Your base salary will be $140,000 per year.\nMs. Sandoval is your HR contact.",
  "Your base salary will be $140,000 per year.\nPriya Sandoval, our CEO, is excited to meet you.",
  "Your base salary will be $140,000 per year.\nPriya will call you on Monday.",
  "Offer for Priya Sandoval\nBase salary: $140,000 per year.",
])("still read: %s", (text) => {
  expect(Object.keys(foundIn(text))).toContain(
    !/RSU/.test(text) ? "salary" : /four years/.test(text) ? "stock" : "stock to ask about",
  );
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
  [
    "The job pays $67,500 a year, salaried, with paychecks every other Friday.",
    { salary: "$67,500" },
  ],
  [
    "base = $91K annually\ntarget bonus = 8% of base, paid each March\nsign-on = $5K, first paycheck",
    { salary: "$91,000", bonus: "8% of salary", signOn: "$5,000" },
  ],
  ["Base salary   $121,300.00   per year   Pay cycle   Semi-monthly", { salary: "$121,300" }],
  ["Status: full time (1.0 FTE)\nAnnual salary: $108,000.00", { salary: "$108,000" }],
  [
    "Your annual base salary   $118,000\nYour annual bonus target (12% of salary)   $14,160",
    { salary: "$118,000", bonus: "12% of salary" },
  ],
  ["In addition, your target bonus is $11,000 per calendar year.", { bonus: "$11,000" }],
  ["Your duties will be performed at our Hartford, Connecticut office.", { state: "Connecticut" }],
  ["You will be based at our headquarters in Princeton, New Jersey.", { state: "New Jersey" }],
  [
    "Period: 09/14/2026 - 09/27/2026\nPay Date: 10/02/2026\n| Description | Detail | This Period | Year to Date |\n| Base Salary | 80 hrs | $3,250.00 | $65,000.00 |\n| Net Pay | | $2,247.33 | $44,946.60 |",
    { salary: "$84,500" },
  ],
  [
    "Pay Frequency: Semi-Monthly\nPeriod: 03/01/2026 - 03/15/2026\nPay Date: 03/13/2026\nEARNINGS   Rate/Hours   CURRENT   YTD\nRegular Salary   86.67 hrs   4,100.00   20,500.00\nNet pay   2,809.00   14,045.00",
    { salary: "$98,400" },
  ],
  [
    "You will be paid $3,500.00 biweekly, which is equivalent to $91,000 on an annualized basis.",
    { salary: "$91,000" },
  ],
  [
    "Base salary ............ $178,000 per year\nBonus target ........... 15% of base",
    { salary: "$178,000", bonus: "15% of salary" },
  ],
  [
    "You will be eligible to participate in the Larkwood Incentive Plan with a target award of 10% of your base salary.",
    { bonus: "10% of salary" },
  ],
  [
    "You will work from our Denver, Colorado headquarters, and we would like you to join us on Monday, October 12, 2026.",
    { state: "Colorado", start: "October 12, 2026" },
  ],
  [
    "For each calendar year the Employee shall be eligible for a discretionary bonus with a target of seven percent (7%) of Base Salary.",
    { bonus: "7% of salary" },
  ],
  [
    "Pay cycle: Semi-monthly\nPeriod: 08/16/2026 - 08/31/2026\nBase salary: 124,800.00 per year\nEARNINGS   CURRENT   YTD\nRegular Pay   5,200.00   83,200.00\nNet Pay   3,377.68   54,042.88",
    { salary: "$124,800" },
  ],
  ["You will work at our laboratory in Rochester, New York.", { state: "New York" }],
  ["You will work on our main campus in Des Moines, Iowa.", { state: "Iowa" }],
  ["You will join our Denver, Colorado newsroom on May 3, 2027.", { state: "Colorado" }],
  ["We are pleased to appoint you as Port Trainee in Mobile, Alabama.", { state: "Alabama" }],
  [
    "We offer you the Engineer position at our fabrication site in Albany, New York.",
    { state: "New York" },
  ],
  ["- Where: our Boulder, Colorado office, three days a week in person", { state: "Colorado" }],
  ["Where: Austin, TX, with two work-from-home days a week", { state: "Texas" }],
  [
    "Office: 3rd floor, Hartford, Connecticut (hybrid, Tuesdays to Thursdays on site)",
    { state: "Connecticut" },
  ],
  ["location = Chicago, IL (hybrid, Tues-Thurs in the Loop office)", { state: "Illinois" }],
  ["You'll be fully remote, working from your home in Portland, Oregon.", { state: "Oregon" }],
  ["Base pay: 156k\nSign on: 20k", { salary: "$156,000", signOn: "$20,000" }],
  [
    "Base Salary : USD 122,500 p.a.\nSign-On Award : USD 18,000 cash, paid once within 45 days of joining",
    { salary: "$122,500", signOn: "$18,000" },
  ],
  [
    "Sign-on bonus (one time) ........ $12,000\nTarget bonus (12.5%) ....... $16,000",
    { signOn: "$12,000", bonus: "12.5% of salary" },
  ],
  [
    "Because this role has been hard to fill, you will also receive a sign-on bonus of $7,500, less taxes.",
    { signOn: "$7,500" },
  ],
  [
    "You will earn one hundred twenty thousand dollars ($120,000) each year, paid biweekly in arrears.",
    { salary: "$120,000" },
  ],
  [
    "You will be paid $3,480.00 every two weeks, which is equal to an annual salary of $90,480.00.",
    { salary: "$90,480" },
  ],
  ["You'd join us as Senior Manager on a salary of $158,500.", { salary: "$158,500" }],
  ["Your bonus target under the corporate plan will be 14%.", { bonus: "14% of salary" }],
  ["Joining award   $20,000, once only, with your first paycheck", { signOn: "$20,000" }],
  ["Equity - $60K in RSUs, vests over 4 yrs", { stock: "$60,000" }],
  [
    "Dear Lee,\nThis letter confirms our offer.\nAnnual salary:   $83,000\nPay frequency:   Biweekly (26 pay dates)\nVacation accrues each pay period.\nBonus opportunity:   $6,500 per year at target",
    { salary: "$83,000", bonus: "$6,500" },
  ],
  [
    "Weekly payroll\nPay date 05/22/2026\nDescription  HRS  Amount  YTD Amount\nRegular  40.00  1,450.00  30,450.00\nNet pay  1,130.53  23,741.13",
    { salary: "$75,400" },
  ],
  [
    "Pay schedule: Semi-monthly\nPeriod: 08/16/2026 - 08/31/2026\nEarnings  Current  YTD\nSalary  5,200.00  83,200.00\nHSA Employee  100.00  1,600.00\nNet pay  3,900.00  62,400.00\nHSA election: $2,400.00 for the year",
    { salary: "$124,800", hsa: "$2,400" },
  ],
  [
    "Pay schedule: Semi-monthly\nPeriod: 08/16/2026 - 08/31/2026\nEarnings  Current  YTD\nSalary  5,200.00  83,200.00\nHSA Employee  100.00  1,600.00\nNet pay  3,900.00  62,400.00\nHSA election: $3,000.00 for the year",
    { salary: "$124,800" },
  ],
  [
    "Pay schedule: twice a month\nPay date 06/15/2027\nWhat you earned\nSalary ........ $4,125.00   (YTD $45,375.00)\nGross pay ........ $4,125.00   (YTD $45,375.00)\nWhat was taken out\n401(k) employee, 5% ........ $206.25   (YTD $2,268.75)\nGeorgia state tax ........ $194.82   (YTD $2,143.02)\nNet pay ........ $2,883.52   (YTD $31,718.72)",
    { salary: "$99,000", state: "Georgia", k401: "5%, traditional" },
  ],
  [
    "WEEKLY PAYROLL\nPeriod 03/15/2027 - 03/21/2027\nHours and Earnings   Current   YTD\nSalary 40.00   1,450.00   18,850.00\nNet Pay   1,122.00   14,586.00",
    { salary: "$75,400" },
  ],
  [
    "Pay cycle: Monthly\nPay date 04/30/2027\nDescription | This Period | Year to Date\nBase salary (1.0 FTE) | 7,400.00 | 29,600.00\nNet pay | 5,325.78 | 21,303.12",
    { salary: "$88,800" },
  ],
  ["Where you'll work: Des Moines, Iowa", { state: "Iowa" }],
  ["You'd be working out of our Columbus, Ohio office Monday to Friday.", { state: "Ohio" }],
  ["You will receive $3,500.00 semi-monthly, or $84,000 per year.", { salary: "$84,000" }],
  ["The company will pay you $91,250 per year in 26 equal installments.", { salary: "$91,250" }],
  ["Sign-on: $7,500 (first paycheck)", { signOn: "$7,500" }],
  [
    "Pay periods per year: 26\nPay date 05/21/2027\nAnnual salary: $80,000.00\nEarnings   Current   YTD\nRegular   3,076.92   30,769.20\nMedicare   44.62   446.20\nNet pay   2,300.00   23,000.00",
    { salary: "$80,000" },
  ],
  ["Base salary: $101,400\nWork site: Warsaw, IN", { salary: "$101,400", state: "Indiana" }],
  ["Base - 107k\nSign on - 10k", { salary: "$107,000", signOn: "$10,000" }],
])("read: %s", (text, truth) => {
  expect(foundIn(text)).toEqual(truth);
});

// Pasted paystubs, with cells left empty. Written by someone who hadn't seen the reader.
test.each<[string, string | undefined]>([
  [
    "Wrenfield Analytics Inc.\n220 Beacon Ct, Raleigh, NC\n\nEARNINGS STATEMENT\n\nEmployee:       Odette Kimball\nEmployee ID:    31044\nPay Period:     04/06/2026 - 04/19/2026\nPay Date:       04/24/2026\nPay Frequency:  Biweekly\n\nEarnings                      Rate    Hours      Current           YTD\n----------------------------------------------------------------------\nRegular Salary                        80.00     3,500.00     31,500.00\nGross Pay                                       3,500.00     31,500.00\n\nDeductions                                       Current           YTD\n----------------------------------------------------------------------\nFederal Income Tax                                384.24      3,458.16\nSocial Security                                   211.54      1,903.86\nMedicare                                           49.47        445.23\nNC State Tax                                      136.09      1,224.81\nMedical Pre-Tax                                    88.00        792.00\n401(k)                                            210.00      1,890.00\nTotal Deductions                                1,079.34      9,714.06\n\nNET PAY                                         2,420.66     21,785.94",
    "$91,000",
  ],
  [
    "Northlight Architects                             Check Date: 06/15/2026\n5 Atrium Sq, Madison, WI                          Period Beg: 06/01/2026\nJulian Escarra  (#212)                            Period End: 06/15/2026\nPay Frequency: Semi-Monthly\n\nEARNINGS             HRS/UNITS     RATE     AMOUNT         YTD   TAXES & DEDUCTIONS      AMOUNT         YTD\nRegular Salary           86.67            3,250.00   35,750.00   Federal Income Tax      332.56    3,658.16\n                                                                 Social Security         197.52    2,172.72\n                                                                 Medicare                 46.19      508.09\n                                                                 WI State Tax            160.23    1,762.53\n                                                                 Medical Pre-Tax          64.25      706.75\n                                                                 401(k)                  162.50    1,787.50\n\nTOTAL GROSS                               3,250.00   35,750.00   TOTAL                   963.25   10,595.75\nNET PAY                                   2,286.75   25,154.25",
    "$78,000",
  ],
  [
    "Pay summary\nFig & Thistle Media\n\nSanjay Lindqvist   |   ID 0457   |   Paid 07/31/2026\nFor work 07/01/2026 through 07/31/2026\nPay schedule: Monthly\n\n                                      This period   Year to date\n  Gross pay                             $5,500.00     $38,500.00\n  Taxes and deductions                  $1,683.89     $11,787.23\n  Take-home pay                         $3,816.11     $26,712.77\n\nWhat you earned\n  Regular Salary                        $5,500.00     $38,500.00\n\nWhat came out\n  Federal Income Tax                      $462.42      $3,236.94\n  Social Security                         $332.20      $2,325.40\n  Medicare                                 $77.69        $543.83\n  OR State Tax                            $449.58      $3,147.06\n  Medical Pre-Tax                         $142.00        $994.00\n  401(k)                                  $220.00      $1,540.00",
    "$66,000",
  ],
  [
    "Prairie Rail Supply - 402 Depot St, Omaha, NE\nPAYEE Cornelius Yates   EMP# PR-77\nPERIOD 06/15/2026-06/21/2026   PAY DATE 06/26/2026\nPAY FREQUENCY Weekly\n+------------------------+----------+---------+------------+-------------+\n| PAY ITEM               |    HOURS |    RATE |    CURRENT |       Y-T-D |\n+------------------------+----------+---------+------------+-------------+\n| Regular Salary         |    40.00 |         |   1,100.00 |   28,600.00 |\n| GROSS                  |          |         |   1,100.00 |   28,600.00 |\n+------------------------+----------+---------+------------+-------------+\n| Federal Income Tax     |          |         |      83.54 |    2,172.04 |\n| Social Security        |          |         |      66.79 |    1,736.54 |\n| Medicare               |          |         |      15.62 |      406.12 |\n| NE State Tax           |          |         |      52.21 |    1,357.46 |\n| Medical Pre-Tax        |          |         |      22.75 |      591.50 |\n| 401(k)                 |          |         |      33.00 |      858.00 |\n+------------------------+----------+---------+------------+-------------+\n| NET                    |          |         |     826.09 |   21,478.34 |\n+------------------------+----------+---------+------------+-------------+",
    "$57,200",
  ],
  [
    "Earnings Statement\n                                        Period Beginning:  10/16/2026\nOxbow Civic Engineering                 Period Ending:     10/31/2026\n250 Levee St, Memphis, TN               Pay Date:          10/30/2026\n\nThaddeus Moreau\nFile #733018\nPay Frequency: Semi-Monthly\n\nEarnings                rate    hours   this period   year to date\nRegular                         86.67      4,062.50      81,250.00\nGross Pay                                 $4,062.50     $81,250.00\n\nDeductions   Statutory and Other\n  Federal Income Tax                        -485.63       9,712.60\n  Social Security                           -246.72       4,934.40\n  Medicare                                   -57.70       1,154.00\n  Medical Pre-Tax                            -83.10       1,662.00\n  401(k)                                    -243.75       4,875.00\nNet Pay                                   $2,945.60     $58,912.00",
    "$97,500",
  ],
  [
    "Brackenridge Foundry Co.\n410 Slag Rd, Toledo, OH\n\nEARNINGS STATEMENT\n\nEmployee:       Emmett Varga\nEmployee ID:    20817\nPay Period:     06/14/2026 - 06/27/2026\nPay Date:       07/03/2026\nPay Type:       Hourly\n\nEarnings                      Rate    Hours      Current           YTD\n----------------------------------------------------------------------\nRegular                      24.50    80.00     1,960.00     25,559.63\nOvertime 1.5x                36.75    11.50       422.63      3,555.56\nGross Pay                                       2,382.63     29,115.19\n\nDeductions                                       Current           YTD\n----------------------------------------------------------------------\nFederal Income Tax                                202.08      2,462.63\nSocial Security                                   145.12      1,768.69\nMedicare                                           33.94        413.64\nOH State Tax                                       56.13        684.06\nMedical Pre-Tax                                    42.00        588.00\n401(k)                                             95.31      1,164.61\nTotal Deductions                                  574.58      7,081.63\n\nNET PAY                                         1,808.05     22,033.56",
    undefined,
  ],
  [
    "Saltgrass Senior Living                           Check Date: 05/15/2026\n88 Dune Ave, Mobile, AL                           Period Beg: 04/27/2026\nYolanda Prewitt  (#5531)                          Period End: 05/10/2026\n\nEARNINGS             HRS/UNITS     RATE     AMOUNT         YTD   TAXES & DEDUCTIONS      AMOUNT         YTD\nRegular Day              48.00    19.75     948.00   10,121.88   Federal Income Tax      102.10    1,084.30\nEvening Shift            16.00    21.25     340.00    3,145.00   Social Security          90.43      960.38\nNight Shift               8.00    22.75     182.00    2,326.19   Medicare                 21.15      224.61\nWeekend Diff             16.00     1.50      24.00      252.00   AL State Tax             58.34      619.60\n                                                                 Medical Pre-Tax          35.50      355.00\n\nTOTAL GROSS                               1,494.00   15,845.07   TOTAL                   307.52    3,243.89\nNET PAY                                   1,186.48   12,601.18",
    undefined,
  ],
  [
    "==============================================================================\n                            PINECREST HARDWARE LLC\n                                   PAY STUB\n==============================================================================\nName: Tobias Renquist                     Emp No: 0094\nPeriod: 05/25/2026 to 05/31/2026          Paid: 06/05/2026\nPay Frequency: Weekly\n------------------------------------------------------------------------------\nDescription              Rate    Cur Hrs     Cur Amt     YTD Hrs       YTD Amt\nRegular                 18.40      40.00      736.00      731.75     13,464.20\nTotal Gross                                   736.00                 13,464.20\n------------------------------------------------------------------------------\nFederal Income Tax                             44.16                    807.85\nSocial Security                                45.63                    834.78\nMedicare                                       10.67                    195.23\nME State Tax                                   42.69                    780.92\n------------------------------------------------------------------------------\nTotal Withheld                                143.15                  2,618.78\nNet Pay                                       592.85                 10,845.42\n==============================================================================",
    undefined,
  ],
  [
    "Pay summary\nCopperline Coffee Roasters\n\nAnneliese Dufour   |   ID C-118   |   Paid 08/21/2026\nFor work 08/02/2026 through 08/15/2026\n\n                                      This period   Year to date\n  Gross pay                               $873.44     $16,404.38\n  Taxes and deductions                    $145.42      $2,731.33\n  Take-home pay                           $728.02     $13,673.05\n\nWhat you earned\n  Hourly (53.75 x 16.25)                  $873.44     $16,404.38\n\nWhat came out\n  Federal Income Tax                       $43.67        $820.22\n  Social Security                          $54.15      $1,017.07\n  Medicare                                 $12.66        $237.86\n  ID State Tax                             $34.94        $656.18",
    undefined,
  ],
])("a pasted paystub %#", (text, salary) => {
  expect(foundIn(text).salary).toBe(salary);
});

// Each sentence is put in a letter with clear pay. All but the ordinary ones make that pay unusable. They were written
// by someone who hadn't seen the reader.
test.each(Object.entries(SENTENCES))("one sentence can settle it: %s", (kind, sentences) => {
  const isStock = kind.startsWith("stock");
  const pay = isStock
    ? "You will be granted RSUs worth $200,000."
    : "Your base salary will be $120,000 per year.";
  const id = isStock ? "stock" : "salary";
  for (const sentence of sentences)
    expect(id in foundIn(`${pay}\n${sentence}`), sentence).toBe(kind.startsWith("ordinary"));
});
