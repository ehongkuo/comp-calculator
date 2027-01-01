import { expect, test } from "vitest";
import { linesOf } from "./lines";
import { readPay } from "./read";

// Invented documents, most of them written to trip the reader up. Each was scored once before the reader was changed
// to handle it. Beside each is what it truly says: finding that is right, leaving it blank is fine, and finding
// anything else is wrong.
type Truth = Record<string, string>;
const B2 = "Pay period 08/02/2027 - 08/15/2027\nPay date 08/20/2027\n";
const P3 = "Pay period 09/06/2027 - 09/19/2027\nPay date 09/24/2027\n";
const P4 = "Pay period 10/04/2027 - 10/17/2027\nPay date 10/22/2027\n";

const P5 = "Period Beginning: 02/07/2028\nPeriod Ending: 02/20/2028\nPay Date: 02/25/2028\n";
const P6 =
  "Pay Begin Date: 05/08/2028\nPay End Date: 05/21/2028\nCheck Date: 05/26/2028\nPay Frequency: Biweekly\n";
const P7 = "Pay Period: 07/10/2028 - 07/23/2028\nPay Date: 07/28/2028\n";
const P8 = "Period Start 09/04/2028\nPeriod End 09/17/2028\nPay Date 09/22/2028\n";
const SAMPLES: [string, Truth][] = [
  [
    "Hi Sam,\nWe'd love for you to join Pebble Orchard as a Data Analyst at $103,500 a year.\nYour desk will be in Madison, Wisconsin.",
    { salary: "$103,500", state: "Wisconsin" },
  ],
  [
    "Compensation: base salary of USD $121,000 annually. Annual incentive target: 8% of base. Sign-on: $5,000.",
    { salary: "$121,000", bonus: "8% of salary", signOn: "$5,000" },
  ],
  ["Your starting salary will be $96,400 and rises to $101,000 on completing probation.", {}],
  [
    "We're offering a salary of $78,000 for a 30-hour week. The full-time rate would be $104,000.",
    { salary: "$78,000" },
  ],
  ["The pay band for this level runs $88,000 up to $109,000; you'd start at the midpoint.", {}],
  [
    "Base salary $140,000\nTarget bonus 15%\nYear-one guaranteed bonus $21,000\nRSU grant $160,000 vesting over 4 years",
    { salary: "$140,000", bonus: "15% of salary", stock: "$160,000" },
  ],
  [
    "In your role at Fernbank Labs you were on $132,000 with a 10% bonus. We can match that salary and add a $12,000 sign-on.",
    { salary: "$132,000", signOn: "$12,000" },
  ],
  [
    "Your recruiter, based in Salt Lake City, Utah, will call you. You'll be working out of our Richmond, Virginia campus.",
    { state: "Virginia" },
  ],
  [
    "Quillfeather is a Nevada company. Your role is remote and you live in Maine.",
    { state: "Maine" },
  ],
  [
    "You will work three days a week in Hartford, Connecticut and the rest from home in New York.",
    {},
  ],
  [
    "As discussed, the equity award is 3,200 RSUs, one quarter vesting on each anniversary for four years.",
    { stock: "3,200 shares", vesting: "Same amount each year" },
  ],
  ["Equity: 5,000 RSUs over 5 years, 20% a year.", {}],
  ["You will receive 1,500 RSUs on joining and a further 1,500 RSUs in your second year.", {}],
  ["You'll get equity worth $30,000 every January, vesting over four years.", {}],
  [
    "Signing bonus: $10,000 payable at 30 days, $10,000 payable at one year.",
    { signOn: "$20,000" },
  ],
  ["You get a sign-on bonus of $15,000 less any relocation advance.", { signOn: "$15,000" }],
  ["Your salary will be $3,850 every two weeks ($100,100 annualized).", { salary: "$100,100" }],
  ["Salary: $5,200 semi-monthly.", { salary: "$124,800" }],
  ["You will earn $41.50 an hour, about $86,000 a year in salary.", {}],
  ["Annual salary: €85,000", {}],
  ["Annual salary: $85,000 CAD", {}],
  ["Annual salary 85,000 dollars Canadian. Location: Toronto, ON.", {}],
  ["Your base salary is $115,000. Our CEO's base salary is $400,000.", { salary: "$115,000" }],
  [
    "The person you are replacing earned a base salary of $118,000. Yours will be $111,000 base.",
    { salary: "$111,000" },
  ],
  ["Bonus: 10% in 2027 and 12% from 2028.", {}],
  ["Everyone on the team shares a bonus pool of $250,000 each year.", {}],
  ["Your annual target bonus is 20% of your commissionable sales.", {}],
  ["You'll have an annual bonus of $6,000 minus any draw.", { bonus: "$6,000" }],
  [
    "OFFER OF EMPLOYMENT\nPOSITION: ANALYST\nBASE SALARY: $99,000 PER YEAR\nTARGET BONUS: 7% ANNUAL\nWORK LOCATION: BOISE, ID",
    { salary: "$99,000", bonus: "7% of salary", state: "Idaho" },
  ],
  [
    "Your salary is $108,000, of which $8,000 is a housing supplement for the first year.",
    { salary: "$108,000" },
  ],
  ["Teaching contract\nSalary: $62,000 for the 10-month school year", { salary: "$62,000" }],
  [
    "We are pleased to confirm your raise. Old salary $92,000. New salary $98,000.",
    { salary: "$98,000" },
  ],
  // Paystubs.
  [
    "Pay period 04/05/2027 to 04/18/2027\nPay date 04/23/2027\nEarnings Hours Current YTD\nRegular 80.00 3,600.00 28,800.00\nMeal penalty 1.00 45.00 45.00\nDeductions Current YTD\n401(k) 182.25 1,440.00\nOR Withholding 210.00 1,680.00",
    { salary: "$93,600", state: "Oregon" },
  ],
  [
    "Pay period 04/05/2027 to 04/18/2027\nPay date 04/23/2027\nEarnings Hours Current YTD\nRegular 64.00 2,880.00 25,200.00\nSick 16.00 720.00 720.00\nDeductions Current YTD\nRoth 401(k) 144.00 1,152.00",
    { salary: "$93,600", k401: "4%, Roth" },
  ],
  [
    "Pay period 02/01/2027 - 02/28/2027\nCheck date 02/26/2027\nDescription Current YTD\nSalary 9,500.00 19,000.00\nHSA employee 150.00 300.00\nHSA employer 75.00 150.00\nNet pay 6,000.00 12,000.00",
    { salary: "$114,000", hsa: "$1,800" },
  ],
  [
    "Pay frequency: Weekly\nPay date 05/07/2027\nEarnings Rate Hours Current YTD\nRegular 30.00 40.00 1,200.00 21,600.00\nDeductions Current YTD\nHSA (your money) 20.00 360.00\nHSA (Tidewater adds) 10.00 180.00",
    { salary: "$62,400", hsa: "$1,040" },
  ],
  [
    "Pay period 05/01/2027 - 05/15/2027\nPay date 05/20/2027\nEarnings Current YTD\nRegular 3,000.00 27,000.00\nCar allowance 250.00 2,250.00\nDeductions Current YTD\n401k 195.00 1,755.00\nTN tax 0.00 0.00",
    { salary: "$72,000" },
  ],
  [
    "Pay period 05/01/2027 - 05/15/2027\nPay date 05/20/2027\nHired 05/06/2027\nEarnings Hours Current YTD\nRegular 64.00 2,400.00 2,400.00",
    {},
  ],
  [
    "Pay period 12/06/2027 - 12/19/2027\nPay date 12/24/2027\nEarnings Current YTD\nRegular 5,000.00 125,000.00\nRetroactive increase 400.00 400.00\nDeductions Current YTD\n401(k) 8% 432.00 10,400.00",
    { salary: "$130,000", k401: "8%, traditional" },
  ],
  [
    "Pay period 03/01/2027 - 03/14/2027\nPay date 03/19/2027\nWork state: IL\nEarnings Current YTD\nRegular 4,200.00 25,200.00\nTaxes Current YTD\nIL Income Tax 150.00 900.00\nIN Income Tax 20.00 120.00",
    { state: "Illinois", salary: "$109,200" },
  ],
  [
    "Pay period 03/01/2027 - 03/14/2027\nPay date 03/19/2027\nFederal filing status: Single State filing status: Married\nEarnings Current YTD\nRegular 4,200.00 25,200.00",
    { salary: "$109,200", filing: "Single" },
  ],
  [
    "Pay date 03/19/2027\nPaid biweekly\nAnnual rate 109,200.00\nEarnings Current YTD\nRegular 2,520.00 15,120.00\nSchedule 24 hours a week",
    { salary: "$65,520" },
  ],
  [
    "Pay period 03/01/2027 - 03/14/2027\nPay date 03/19/2027\nEarnings YTD Current\nRegular 25,200.00 4,200.00\nDeductions YTD Current\n401(k) after-tax 1,260.00 210.00\n401(k) pre-tax 1,512.00 252.00",
    { salary: "$109,200", afterTax: "$5,460", k401: "6%, traditional" },
  ],
  [
    "Pay period 03/01/2027 - 03/14/2027\nPay date 03/19/2027\nEarnings This period Year to date\nRegular 4,200.00 25,200.00\nCompany contributions This period Year to date\n401(k) 126.00 756.00\nHSA 25.00 150.00\nYour deductions This period Year to date\n401(k) 210.00 1,260.00",
    { salary: "$109,200", k401: "5%, traditional" },
  ],
  [
    "Pay period 03/01/2027 - 03/14/2027\nPay date 03/19/2027\nEarnings Current YTD\nRegular 4,200.00 25,200.00\nOther benefits Current YTD\nHSA seed 500.00 500.00",
    { salary: "$109,200" },
  ],
  [
    "Pay period 03/01/2027 - 03/28/2027\nPay date 04/02/2027\nEarnings Current YTD\nRegular 6,000.00 18,000.00",
    { salary: "$78,000" },
  ],
  [
    "Pay period 02/01/2027 - 02/28/2027\nPay date 03/02/2027\nPaid every four weeks\nEarnings Current YTD\nRegular 6,000.00 18,000.00",
    { salary: "$78,000" },
  ],
  [
    "Pay period 03/01/2027 - 03/14/2027\nPay date 03/19/2027\nEarnings Current YTD\nRegular 4,200.00 25,200.00\nDeductions Current YTD\n401(k) 210.00 1,260.00\n401(k) catch-up 100.00 600.00",
    { salary: "$109,200" },
  ],
  [
    "Pay period 03/01/2027 - 03/14/2027\nPay date 03/19/2027\nEarnings Current YTD\nRegular 4,200.00 25,200.00\nHousing 300.00 1,800.00\nMedical 90.00 540.00\n401(k) 225.00 1,350.00",
    { salary: "$109,200" },
  ],
  [
    "Commission statement and pay stub\nPay period 03/01/2027 - 03/14/2027\nPay date 03/19/2027\nEarnings Current YTD\nBase draw 1,500.00 9,000.00\nCommission 2,700.00 14,000.00",
    {},
  ],
  [
    "W-2 wage summary\nGross pay 120,000.00\nNet pay 85,000.00\nRegular 120,000.00\nPay frequency monthly",
    {},
  ],

  [
    "Welcome! You'll be paid $7,250 monthly in salary, in 12 equal payments.",
    { salary: "$87,000" },
  ],
  ["Base pay: 118K. Bonus: 9%.", { salary: "$118,000", bonus: "9% of salary" }],
  [
    "We propose an annual salary of $126,000 (one hundred twenty-six thousand dollars), effective on hire.",
    { salary: "$126,000" },
  ],
  [
    "Salary: $119,500 per year, inclusive of a $4,500 phone and travel stipend.",
    { salary: "$119,500" },
  ],
  [
    "The salary for the senior level is $150,000. Yours, at the associate level, is $112,000.",
    { salary: "$112,000" },
  ],
  ["Your salary is set at 90% of $100,000 while you train.", {}],
  ["We pay a salary of $64,000 plus commission; most reps make $110,000.", { salary: "$64,000" }],
  ["Your salary drops from $130,000 to $117,000 with the move.", { salary: "$117,000" }],
  ["Annual salary $105,000 for the period January to June.", {}],
  [
    "Compensation: $98,000 base / $20,000 variable. Location: Tucson, Arizona.",
    { salary: "$98,000", state: "Arizona" },
  ],
  ["Your bonus target is 10%, rising to 15% as a manager.", {}],
  ["Annual target bonus: 10% (company) + 5% (individual).", { bonus: "15% of salary" }],
  ["Bonus: $1,000 per certification, paid yearly.", {}],
  ["There is no annual bonus, though the holiday gift is $500.", {}],
  ["We do not offer a sign-on bonus. The laptop budget is $2,500.", {}],
  [
    "The signing bonus is waived and your base salary is $125,000 per year instead of $120,000.",
    { salary: "$125,000" },
  ],
  [
    "A sign-on bonus of $18,000, half on your first day and half after six months.",
    { signOn: "$18,000" },
  ],
  ["Sign-on bonus (gross): $22,000, grossed up to $30,000.", {}],
  [
    "You will be granted 2,400 RSUs. 600 RSUs vest every year for four years.",
    { stock: "2,400 shares", vesting: "Same amount each year" },
  ],
  [
    "RSU award: $88,000, vesting monthly over 48 months.",
    { stock: "$88,000", vesting: "Same amount each year" },
  ],
  ["Phantom stock worth $40,000 may be awarded in later years.", {}],
  ["Your equity stake equals $75,000 in profits interests.", {}],
  ["Restricted stock units: 900. Current share price: $61.", { stock: "900 shares" }],
  ["You will own 0.25% equity, about 10,000 shares.", {}],
  ["RSUs of $120,000 vest 10%, 20%, 30% and 40% over four years.", { stock: "$120,000" }],
  ["You will be based at our lab in Albany, New York.", { state: "New York" }],
  ["Your role is based in Portland, Maine, not Portland, Oregon.", { state: "Maine" }],
  ["Your position is located in Virginia Beach, VA.", { state: "Virginia" }],
  ["You will work Mondays in Newark, New Jersey.", {}],
  ["You will be working for the Ohio team from Lexington, Kentucky.", { state: "Kentucky" }],
  ["You will be based in our New York or Newark offices.", {}],
  ["Location: Georgia", { state: "Georgia" }],
  ["Location: Columbus, GA or remote", {}],
  // Paystubs.
  [
    B2 +
      "Earnings Hours Current YTD\nRegular 80.00 5,200.00 88,400.00\nDeductions Current YTD\n401(k) 312.00 5,304.00\nMA PFML 20.00 340.00",
    { salary: "$135,200", k401: "6%, traditional", state: "Massachusetts" },
  ],
  [
    B2 +
      "Earnings Hours Current YTD\nRegular 80.00 5,200.00 88,400.00\nCell phone 40.00 680.00\nDeductions Current YTD\nRoth 401(k) 312.00 5,304.00",
    { salary: "$135,200", k401: "6%, Roth" },
  ],
  [
    B2 + "Earnings Current YTD\nSalary 5,200.00 88,400.00\nSalary continuation 100.00 100.00",
    { salary: "$135,200" },
  ],
  [
    B2 +
      "Earnings Current YTD\nSalary 5,200.00 88,400.00\nDeductions Current YTD\n401(k) correction 700.00 700.00\nHSA one-time 900.00 900.00",
    { salary: "$135,200" },
  ],
  [
    B2 + "Earnings Current YTD\nSalary 5,200.00 88,400.00\nDeductions Current YTD\nHSA 75.00 75.00",
    { salary: "$135,200" },
  ],
  [
    B2 +
      "Annual salary 135,200.00 as of 09/01/2027\nEarnings Current YTD\nSalary 5,000.00 85,000.00",
    { salary: "$130,000" },
  ],
  [
    B2 +
      "State: PA\nEarnings Current YTD\nSalary 5,200.00 88,400.00\nTaxes Current YTD\nPennsylvania SIT 160.00 2,720.00\nPhiladelphia 180.00 3,060.00",
    { salary: "$135,200", state: "Pennsylvania" },
  ],
  [
    B2 +
      "Earnings Current YTD\nSalary 5,200.00 88,400.00\nTaxable wages Current YTD\n401(k) 5,200.00 88,400.00",
    { salary: "$135,200" },
  ],
  [
    B2 +
      "Earnings Current YTD\nSalary 5,200.00 88,400.00\nDeductions Current YTD\n401(k) 6.00% 312.00 5,304.00\nMatch 156.00 2,652.00",
    { salary: "$135,200", k401: "6%, traditional" },
  ],
  [
    B2 +
      "Tax status: Married filing jointly\nEarnings Current YTD\nBase salary 5,200.00 88,400.00\nHSA employee pre-tax 100.00 1,700.00",
    { salary: "$135,200", filing: "Married, filing together", hsa: "$2,600" },
  ],

  [
    "Dear Kit,\nWe are delighted to offer you the position of Planner at Harrowgate Tiles. Your base salary will be $94,000 per year, payable every two weeks.\nYou will also receive a sign-on bonus of $6,000.\nYou will work at our Cleveland, Ohio office.",
    { salary: "$94,000", signOn: "$6,000", state: "Ohio" },
  ],
  [
    "Your compensation includes an annual base salary of $133,000, a target bonus of 10%, and RSUs valued at $72,000 vesting over four years.",
    { salary: "$133,000", bonus: "10% of salary", stock: "$72,000" },
  ],
  [
    "Annual Base Salary: $151,000.00\nAnnual Bonus Target: 14%\nNew Hire Equity: $180,000 in RSUs\nSign-on Bonus: $12,500\nWork Location: Nashville, TN",
    {
      salary: "$151,000",
      bonus: "14% of salary",
      stock: "$180,000",
      signOn: "$12,500",
      state: "Tennessee",
    },
  ],
  [
    "In consideration for your services, you will be paid a salary at the rate of $89,500 per annum.",
    { salary: "$89,500" },
  ],
  [
    "Salary $107,000 annually. Yearly bonus $5,000. Restricted stock grant of 1,100 units.",
    { salary: "$107,000", bonus: "$5,000", stock: "1,100 shares" },
  ],
  ["The board set Dana's salary at $200,000. Your salary follows by email.", {}],
  ["Your salary will be paid monthly. The first deposit of $20,500 includes back pay.", {}],
  ["Your salary equals the federal cap of $212,000 times 0.8.", {}],
  ["Salary: $140,000 (Zone 1), $126,000 (Zone 2). You are in Zone 2.", { salary: "$126,000" }],
  ["Salary: $140,000 if hired in San Mateo, $126,000 if hired in Fresno.", {}],
  ["Base salary $122,000*\n*prorated to a 4-day week", {}],
  ["Base salary: $122,000\nThis role is 0.8 FTE.", {}],
  ["Your base salary is $122,000 through December and is reviewed after.", { salary: "$122,000" }],
  ["Your base salary, before the 10% cut everyone took, is $122,000.", {}],
  ["You asked for a base salary of $145,000. We can do $136,000.", { salary: "$136,000" }],
  ["Your base salary will not exceed $136,000.", {}],
  [
    "The bonus plan pays 5% at threshold, 10% at target and 15% at maximum.",
    { bonus: "10% of salary" },
  ],
  ["Annual bonus: 10% of the profits of your office.", {}],
  ["Annual bonus: 10%, of which half is stock.", { bonus: "10% of salary" }],
  ["Target bonus of 10% of base pay, paid twice a year.", { bonus: "10% of salary" }],
  ["Target bonus: $3,000 a quarter.", { bonus: "$12,000" }],
  ["Your target bonus is $9,000 for your first nine months.", {}],
  ["Our bonus target for directors is 25%.", {}],
  ["You'll also get a bonus: 5 extra vacation days and $750.", {}],
  ["Sign-on bonus: $8,000 in RSUs.", {}],
  ["Sign-on bonus: declined in favor of $8,000 more salary.", {}],
  ["Signing bonus of $8,000 (net of tax).", {}],
  ["RSUs: $50,000 at hire, $25,000 on promotion.", {}],
  ["RSUs worth $200,000 on paper at our 2021 price.", {}],
  ["Your RSU grant was cut from $90,000 to $60,000.", { stock: "$60,000" }],
  ["Equity: $90,000 split between RSUs and options.", {}],
  ["Stock: 100 shares for every year of service.", {}],
  ["Your job is based in Santa Fe, New Mexico, though the first quarter is in El Paso, Texas.", {}],
  ["The position is located in Salem.", {}],
  ["Work location: see Appendix B (Denver, Colorado list)", {}],
  ["You will be based in Indiana, Pennsylvania.", { state: "Pennsylvania" }],
  ["Your office will be at 9 Georgia Avenue, Silver Spring, Maryland.", { state: "Maryland" }],
  [
    "You are based in Oregon in our records. Please update your file, since the job is in Idaho.",
    { state: "Idaho" },
  ],
  [
    P3 +
      "Earnings Hours Current YTD\nRegular 80.00 2,960.00 56,240.00\nDeductions Current YTD\nPre-tax 401(k) 148.00 2,812.00\nHSA 60.00 1,140.00\nCO State Tax 95.00 1,805.00",
    { salary: "$76,960", k401: "5%, traditional", hsa: "$1,560", state: "Colorado" },
  ],
  [
    P3 +
      "Earnings Hours Current YTD\nRegular 80.00 2,960.00 56,240.00\nPiecework 0.00 210.00 210.00\nDeductions Current YTD\n401(k) 158.50 2,900.00",
    { salary: "$76,960" },
  ],
  [
    P3 +
      "Earnings Current YTD\nRegular 2,960.00 56,240.00\nDeductions Current YTD\n401(k) arrears 148.00 148.00\n401(k) 148.00 2,664.00",
    { salary: "$76,960", k401: "5%, traditional" },
  ],
  [
    P3 +
      "Earnings Current YTD\nRegular 2,960.00 56,240.00\nDeductions Current YTD\nSpouse HSA 60.00 1,140.00",
    { salary: "$76,960" },
  ],
  [
    P3 +
      "Earnings Current YTD\nRegular 2,960.00 56,240.00\nPrevious state: UT\nTaxes Current YTD\nState income tax 95.00 1,805.00",
    { salary: "$76,960" },
  ],
  [
    P3 +
      "Job 1\nEarnings Current YTD\nRegular 1,480.00 28,120.00\nJob 2\nEarnings Current YTD\nRegular 900.00 17,100.00",
    {},
  ],
  [
    P3 +
      "Earnings Current YTD\nRegular 2,960.00 56,240.00\nCorrected annual salary 82,000.00 from next period",
    {},
  ],
  [
    P3 +
      "Earnings Current YTD\nRegular 2,960.00 56,240.00\nDeductions Current YTD\n401(k) 5% 148.00 2,812.00\nState filing status: Single",
    { salary: "$76,960", k401: "5%, traditional" },
  ],

  [
    "Dear Noor,\n\nThis letter confirms our offer for the role of Buyer. We will pay you an annual salary of $83,500, in equal installments every two weeks.\n\nYou will be eligible for an annual bonus with a target of 6% of your base salary.\n\nYou will be based in our Little Rock, Arkansas office.",
    { salary: "$83,500", bonus: "6% of salary", state: "Arkansas" },
  ],
  [
    "Total rewards\nBase salary\t$144,000\nTarget bonus\t18%\nRSUs (4-year vest)\t$210,000\nSign-on\t$20,000",
    { salary: "$144,000", bonus: "18% of salary", stock: "$210,000", signOn: "$20,000" },
  ],
  [
    "We're thrilled to offer you $113,000 in base salary plus a signing bonus of $9,000.",
    { salary: "$113,000", signOn: "$9,000" },
  ],
  [
    "Your base salary is $113,000 per year. If you move to the night shift it is $120,000 per year.",
    { salary: "$113,000" },
  ],
  ["Your salary will be $113,000 less the cost of your visa.", {}],
  ["Your salary is $113,000 in total for the two years of the grant.", {}],
  ["Your salary, bonus and stock add up to $190,000.", {}],
  ["Your salary is $113,000 in Hong Kong dollars.", {}],
  ["Base salary: HK$700,000", {}],
  ["The salary is $113,000 at our Omaha site and $99,000 here.", {}],
  ["Base salary of $113,000 is offered to internal applicants only.", {}],
  ["Household income limit: base salary of $75,000 and under.", {}],
  ["Please confirm: is your salary $113,000?", {}],
  ["Draft 2: salary $113,000. Final: salary $108,000.", { salary: "$108,000" }],
  ["Salary: $113,000. This figure is a typo and should read $131,000.", { salary: "$131,000" }],
  [
    "Your salary will be $113,000, with $13,000 of it held back until you are certified.",
    { salary: "$113,000" },
  ],
  ["Annual bonus: 12% x company multiplier (0.5 this year).", {}],
  ["Annual bonus target 12%, first payable in 2029.", { bonus: "12% of salary" }],
  ["Annual bonus: target 12%, threshold 6%, stretch 24%.", { bonus: "12% of salary" }],
  ["Your annual bonus is worth two weeks' pay, or $4,000, whichever is lower.", {}],
  ["Your manager's annual bonus is 30%.", {}],
  ["Your annual bonus replaces the 5% cost of living increase.", {}],
  ["Sign-on bonus of $16,000 spread over two years.", { signOn: "$16,000" }],
  ["Sign-on bonus: $16,000 for engineers; $8,000 for designers.", {}],
  ["A $16,000 sign-on loan is available.", {}],
  ["RSUs: $64,000 (25% per year).", { stock: "$64,000" }],
  ["RSUs: 640 now worth $64,000.", { stock: "640 shares" }],
  ["We grant 640 RSUs per level, and you are level 3.", {}],
  ["Your RSU grant will be 640 shares before our 4-for-1 split.", {}],
  [
    "You will receive RSUs with a value of $64,000, vesting 25% on each anniversary over four years.",
    { stock: "$64,000", vesting: "Same amount each year" },
  ],
  ["RSUs with a value of $64,000 vest all at once after four years.", { stock: "$64,000" }],
  ["You will work in our Fargo, North Dakota warehouse.", { state: "North Dakota" }],
  ["You will be located in Lima, Ohio.", { state: "Ohio" }],
  ["You will work in Paris, Texas time zone hours.", {}],
  ["Your work location is wherever you like, except California.", {}],
  ["Your job is based in Kansas; the company pays you from Missouri.", { state: "Kansas" }],
  ["Location: Vermont. Interviews: Boston, MA.", { state: "Vermont" }],
  [
    P4 +
      "Earnings Hours Current YTD\nRegular 80.00 3,440.00 72,240.00\nDeductions Current YTD\nRoth 401(k) 275.20 5,779.20\nHSA pre-tax 80.00 1,680.00\nTaxes Current YTD\nNC State Income Tax 120.00 2,520.00\nFederal filing status: Married filing jointly",
    {
      salary: "$89,440",
      k401: "8%, Roth",
      hsa: "$2,080",
      state: "North Carolina",
      filing: "Married, filing together",
    },
  ],
  [
    P4 +
      "Earnings Hours Current YTD\nRegular 80.00 3,440.00 72,240.00\nRegular adj 0.00 -200.00 -200.00\nDeductions Current YTD\n401(k) 162.00 3,600.00",
    { salary: "$89,440" },
  ],
  [P4 + "VOID\nEarnings Hours Current YTD\nRegular 80.00 3,440.00 72,240.00", {}],
  [
    P4 +
      "Earnings Hours Current YTD\nRegular 80.00 3,440.00 72,240.00\nNew rate from 11/01/2027 46.00",
    { salary: "$89,440" },
  ],
  [P4 + "Earnings Hours Current YTD\nRegular 160.00 6,880.00 72,240.00", {}],
  [
    P4 +
      "Earnings Hours Current YTD\nRegular 80.00 3,440.00 72,240.00\nDeductions Current YTD\nHSA 80.00 160.00",
    { salary: "$89,440" },
  ],
  [
    P4 +
      "Earnings Hours Current YTD\nRegular 80.00 3,440.00 72,240.00\nTaxes Current YTD\nDE State Tax (nonresident) 90.00 1,890.00",
    { salary: "$89,440", state: "Delaware" },
  ],
  [
    P4 +
      "Earnings YTD Current Hours\nRegular 72,240.00 3,440.00 80.00\nDeductions YTD Current\n401(k) 3,612.00 172.00",
    { salary: "$89,440", k401: "5%, traditional" },
  ],
  [
    "Hi Tamsin,\n\nWe are delighted to extend you an offer to join Quill & Ember as a Data Analyst. Your starting annual salary will be $97,000, paid every two weeks. You will also be eligible for a target annual bonus of 8% of base salary.\n\nThis role is based in Denver, Colorado.",
    { salary: "$97,000", bonus: "8% of salary", state: "Colorado" },
  ],
  [
    "Offer summary\nPosition: Lead Illustrator\nWork location: Portland, OR\nAnnual base salary: $122,000\nSigning bonus: $15,000 (paid in your first paycheck)\nEquity: 1,800 RSUs vesting 25% per year over 4 years",
    {
      salary: "$122,000",
      state: "Oregon",
      signOn: "$15,000",
      stock: "1,800 shares",
      vesting: "Same amount each year",
    },
  ],
  [
    "In this role you will receive a base salary of $205,000 per year and an RSU grant valued at $320,000, vesting in equal annual installments over four years.",
    { salary: "$205,000", stock: "$320,000", vesting: "Same amount each year" },
  ],
  ["Your salary will be $88,000 until June 30, and $92,000 thereafter.", {}],
  [
    "The band for this level runs $140,000 through $190,000. We will settle your base salary after leveling.",
    {},
  ],
  ["Your base salary: $130,000 (midpoint of the grade)", {}],
  [
    "Your compensation: $130,000 base salary, or $110,000 base salary with a larger equity grant. Please choose one.",
    {},
  ],
  ["We will match the $142,000 base salary you have today.", { salary: "$142,000" }],
  ["Your recruiter, Odalys, earns a base salary of $70,000 and works in Tampa, Florida.", {}],
  [
    "Base salary: $99,000\nYou will report to Imogen Farrow, who works in Chicago, Illinois.",
    { salary: "$99,000" },
  ],
  [
    "Your annual salary is $104,000. You will be based in Boise, Idaho and support customers in Nevada.",
    { salary: "$104,000", state: "Idaho" },
  ],
  [
    "This position is remote. Company headquarters: Salt Lake City, UT. Annual salary $118,500.",
    { salary: "$118,500" },
  ],
  [
    "You will work from your home in Asheville, North Carolina. Your annual salary will be $79,000.",
    { salary: "$79,000", state: "North Carolina" },
  ],
  [
    "You will be employed by Tidewater Kites LLC, a Virginia company, at an annual salary of $68,000.",
    { salary: "$68,000" },
  ],
  [
    "Your bonus target is 15%, prorated for your first year. Base salary is $150,000.",
    { salary: "$150,000", bonus: "15% of salary" },
  ],
  ["Your annual target bonus is $12,000, of which half is guaranteed.", { bonus: "$12,000" }],
  [
    "Our sales team averages a 20% annual bonus. Your annual salary is $90,000.",
    { salary: "$90,000" },
  ],
  ["We don't offer an annual bonus of 10% at this level.", {}],
  ["You will not receive a signing bonus of $10,000 as earlier discussed.", {}],
  ["Your annual bonus target will be 10% in 2028 and 12% from 2029.", {}],
  ["In lieu of the $25,000 signing bonus, you will receive an extra week of vacation.", {}],
  [
    "Sign-on bonus: $30,000, paid as $15,000 at start and $15,000 after one year.",
    { signOn: "$30,000" },
  ],
  [
    "Your signing bonus is $12,000. If you leave within a year you must repay it.",
    { signOn: "$12,000" },
  ],
  [
    "To make up for the bonus you forgo by leaving Harrow Mills, we will pay you a signing bonus of $18,000.",
    { signOn: "$18,000" },
  ],
  ["You will be granted RSUs with a value of $80,000 each year for four years.", {}],
  [
    "We will recommend that the Board grant you 5,000 RSUs, vesting over four years, 25% each year.",
    { stock: "5,000 shares", vesting: "Same amount each year" },
  ],
  ["Your team was awarded $400,000 of RSUs in total last spring.", {}],
  ["RSU grant: $160,000, vesting 10% / 20% / 30% / 40%", { stock: "$160,000" }],
  ["Your equity award is $75,000 in profits interests.", {}],
  ["Annual salary: $96,000 for a 30-hour week.", { salary: "$96,000" }],
  ["You will earn $4,000 per semi-monthly pay period as your base salary.", { salary: "$96,000" }],
  [
    "Your compensation will be a base salary of $8,250 per month for ten months of teaching.",
    { salary: "$82,500" },
  ],
  ["Salary: €85,000 per year", {}],
  ["Base salary: $125,000 CDN", {}],
  [
    `${P5}Earnings Rate Hours Current YTD\nRegular Pay 52.00 80.00 4,160.00 16,640.00\nTotal Gross 4,160.00 16,640.00\nEmployee Taxes Current YTD\nFederal Withholding 510.00 2,040.00\nGA Withholding 200.00 800.00\nPre-Tax Deductions Current YTD\nTraditional 401(k) 332.80 1,331.20`,
    { salary: "$108,160", state: "Georgia", k401: "8%, traditional" },
  ],
  [
    `${P5}Earnings Rate Hours Current YTD\nRegular 52.00 72.00 3,744.00 16,224.00\nHoliday 52.00 8.00 416.00 832.00\nDeductions Current YTD\nRoth 401(k) 249.60 998.40`,
    { salary: "$108,160", k401: "6%, Roth" },
  ],
  [
    `${P5}Earnings Rate Hours Current YTD\nRegular 52.00 80.00 4,160.00 16,640.00\nOn-call 6.00 40.00 240.00 480.00\nDeductions Current YTD\n401(k) 440.00 1,712.00`,
    { salary: "$108,160" },
  ],
  [
    `${P5}Earnings Rate Hours Current YTD\nRegular 52.00 80.00 4,160.00 16,640.00\nEmployer Paid Benefits Current YTD\nHSA 50.00 200.00\n401(k) Match 166.40 665.60`,
    { salary: "$108,160" },
  ],
  [
    `${P5}Earnings Rate Hours Current YTD\nRegular 52.00 40.00 2,080.00 2,080.00\nDeductions Current YTD\n401(k) 104.00 104.00`,
    { k401: "5%, traditional" },
  ],
  [
    "Pay Period 02/01/2028 - 02/29/2028\nPay Date 02/29/2028\nEarnings Current YTD\nMonthly Salary 7,500.00 15,000.00\nDeductions Current YTD\nHealth Savings Account 200.00 400.00\nTaxes Current YTD\nMI State Income Tax 280.00 560.00",
    { salary: "$90,000", hsa: "$2,400", state: "Michigan" },
  ],
  [
    "Pay Period 02/16/2028 - 02/29/2028\nPay Date 03/05/2028\nEarnings Current YTD\nSalary 3,750.00 15,000.00\nDeductions Current YTD\nHSA 100.00 400.00\nFiling Status: Married Filing Separately",
    { salary: "$90,000", hsa: "$2,400", filing: "Married, filing separately" },
  ],
  [`${P5}Earnings Current YTD\nSalary 4,000.00 16,000.00\nSeverance 9,000.00 9,000.00`, {}],
  [
    `${P5}Earnings Current YTD\nSalary 4,000.00 16,000.00\nTaxes Current YTD\nNJ Withholding 150.00 600.00\nNY Withholding 90.00 360.00`,
    { salary: "$104,000" },
  ],
  [
    `${P5}Earnings Current YTD\nSalary 4,000.00 16,000.00\nDeductions Current YTD\n401(k) loan 150.00 600.00\nHSA catch-up 38.00 152.00`,
    { salary: "$104,000" },
  ],
  [`${P5}Earnings Current YTD\nFurlough pay 2,000.00 2,000.00\nSalary 2,000.00 14,000.00`, {}],
  [
    `${P5}Earnings Current YTD\nSalary 4,000.00 16,000.00\nDeductions Current YTD\nAfter-tax 401(k) 200.00 800.00\n401(k) 400.00 1,600.00`,
    { salary: "$104,000", k401: "10%, traditional", afterTax: "$5,200" },
  ],
  [
    "Dear Bexley,\nOn behalf of Fennel Row Ceramics, I am pleased to offer you the position of Studio Manager. Your base salary will be $91,500 annually. In addition, you will be eligible to receive an annual performance bonus of 7% of your base salary. You will work at our studio in Santa Fe, New Mexico.",
    { salary: "$91,500", bonus: "7% of salary", state: "New Mexico" },
  ],
  [
    "Compensation details\nBase Salary: $176,000 USD\nTarget Bonus: 12.5%\nNew Hire Equity: $140,000 in RSUs\nOffice Location: Seattle, Washington",
    { salary: "$176,000", bonus: "12.5% of salary", stock: "$140,000", state: "Washington" },
  ],
  [
    "Your salary: $6,500 per month. Start date: July 10, 2028. Location: Providence, RI",
    { salary: "$78,000", state: "Rhode Island", start: "July 10, 2028" },
  ],
  [
    "We are pleased to offer you a base salary of $134,000 per year, a one-time signing bonus of $11,000, and 2,400 restricted stock units.",
    { salary: "$134,000", signOn: "$11,000", stock: "2,400 shares" },
  ],
  [
    "Your base salary is $85,000 per year and rises by $5,000 on your first anniversary.",
    { salary: "$85,000" },
  ],
  [
    "Pay rate: $45.00 hourly, which is equivalent to an annual salary of $93,600 assuming 2,080 hours.",
    { salary: "$93,600" },
  ],
  ["Your annual salary will be $72,000 during probation.", {}],
  ["Pending budget approval, your annual salary will be $101,000.", { salary: "$101,000" }],
  ["Your spouse's annual salary of $60,000 does not affect this offer.", {}],
  ["The director's base salary is $240,000.", {}],
  ["Minimum annual salary for the visa: $98,000. ", {}],
  ["Annual salary: $118,000 (paid to your loan-out company)", { salary: "$118,000" }],
  ["Base salary $118,000. Target cash $141,600. Target total $201,600.", { salary: "$118,000" }],
  [
    "Your annual salary will be $118,000. The company pays $18,000 a year toward your health plan.",
    { salary: "$118,000" },
  ],
  ["One of our offers: annual salary $118,000. Second offer: annual salary $126,000.", {}],
  ["Life insurance equal to your annual base salary up to $250,000 is included.", {}],
  ["Your annual bonus will be $10,000 if the company makes a profit.", {}],
  ["Annual bonus: 0% to 15% of salary", {}],
  ["Your bonus target is 10% of the revenue you bring in each year.", {}],
  ["A holiday bonus of $1,000 is given to everyone each December.", { bonus: "$1,000" }],
  [
    "Target bonus: 10% of base salary\nStretch bonus: 20% of base salary",
    { bonus: "10% of salary" },
  ],
  [
    "Your target annual bonus is 10% of base salary, paid half in cash and half in stock.",
    { bonus: "10% of salary" },
  ],
  ["Your signing bonus will be $20,000 net of taxes.", {}],
  ["Signing bonus: $20,000, less the $8,000 already advanced to you.", {}],
  ["Referral thanks: your friend gets a signing bonus of $3,000.", {}],
  ["Sign-on bonus of $16,000 payable within 30 days of your start date.", { signOn: "$16,000" }],
  [
    "You will be granted RSUs worth $200,000, vesting 25% after one year and the rest monthly over the next three years.",
    { stock: "$200,000" },
  ],
  ["You will be granted RSUs worth $200,000, vesting over five years.", { stock: "$200,000" }],
  ["You will be granted 3,000 RSUs, which will become 6,000 after the planned stock split.", {}],
  ["Performance stock units: target value $60,000", {}],
  ["You can buy up to $25,000 of company stock at a 15% discount.", {}],
  ["Shares outstanding: 40,000,000. Your stock grant is 0.02% of the company.", {}],
  [
    "You will work from our Burlington, Vermont office three days a week and from home otherwise.",
    { state: "Vermont" },
  ],
  ["This offer is governed by Delaware law. Work location: Remote", {}],
  ["Work location: Kansas City, KS", { state: "Kansas" }],
  ["You will be based in Vancouver, Washington.", { state: "Washington" }],
  ["You will be based in Georgia, on our Tbilisi team.", {}],
  [
    `${P6}Hours and Earnings Hours Current YTD\nRegular 80.00 3,520.00 38,720.00\nOvertime 5.00 330.00 990.00\nTaxes Current YTD\nFed Withholding 480.00 5,280.00\nVA Withholdng 170.00 1,870.00\nBefore-Tax Deductions Current YTD\n401(k) 6% 231.00 2,382.60`,
    { salary: "$91,520", state: "Virginia", k401: "6%, traditional" },
  ],
  [
    `${P6}Hours and Earnings Hours Current YTD\nRegular 76.00 3,344.00 38,544.00\nJury Duty 4.00 176.00 176.00`,
    { salary: "$91,520" },
  ],
  [
    `${P6}Hours and Earnings Hours Current YTD\nRegular 60.00 2,640.00 29,040.00`,
    { salary: "$68,640" },
  ],
  [
    `${P6}Hours and Earnings Hours Current YTD\nRegular 80.00 3,520.00 38,720.00\nEmployer Contributions Current YTD\n401(k) 140.80 1,548.80\nHSA 40.00 440.00\nBefore-Tax Deductions Current YTD\n401(k) 176.00 1,936.00\nHSA 60.00 660.00`,
    { salary: "$91,520", k401: "5%, traditional", hsa: "$1,560" },
  ],
  [
    `${P6}Hours and Earnings Hours Current YTD\nRegular 80.00 3,520.00 38,720.00\nBefore-Tax Deductions Current YTD\n401(k) ER 140.80 1,548.80\n401(k) EE 246.40 2,710.40`,
    { salary: "$91,520", k401: "7%, traditional" },
  ],
  [
    `${P6}Hours and Earnings Hours Current YTD\nRegular 80.00 3,520.00 38,720.00\nBefore-Tax Deductions Current YTD\nDependent Care FSA 100.00 1,100.00\nHSA Family 150.00 1,650.00`,
    { salary: "$91,520", hsa: "$3,900" },
  ],
  [
    `${P6}Hours and Earnings Hours Current YTD\nRegular 80.00 3,520.00 38,720.00\nTaxes Current YTD\nPA Withholding 108.00 1,188.00\nPhiladelphia City Tax 132.00 1,452.00\nFederal Tax Status: Single`,
    { salary: "$91,520", state: "Pennsylvania", filing: "Single" },
  ],
  [
    "Pay Period: 05/01/2028 - 05/15/2028\nCheck Date: 05/15/2028\nEarnings Current YTD\nSalary 5,000.00 45,000.00\nBonus 10,000.00 10,000.00\nDeductions Current YTD\nRoth 401(k) 1,500.00 5,500.00",
    { salary: "$120,000" },
  ],
  [
    "Pay Period: 05/01/2028 - 05/15/2028\nCheck Date: 05/15/2028\nEarnings Current YTD\nSalary 5,000.00 40,000.00\nShort-term disability 2,000.00 2,000.00",
    {},
  ],
  [
    "Pay Period: 05/01/2028 - 05/15/2028\nCheck Date: 05/15/2028\nEarnings Current YTD\nSalary 5,000.00 45,000.00\nPay raise effective 05/16/2028",
    {},
  ],
  [
    "Dear Linnet,\n\nWelcome to Copper Finch Books! This letter sets out the terms of your employment.\n\nPosition: Senior Editor\nStart date: August 14, 2028\n\nYour gross annual salary will be $103,000, payable in 24 equal installments. You are also eligible for an annual bonus targeted at 9% of your salary.\n\nWe will pay you a sign-on bonus of $7,500 with your first paycheck.\n\nYour work location will be Madison, Wisconsin.",
    {
      salary: "$103,000",
      bonus: "9% of salary",
      signOn: "$7,500",
      state: "Wisconsin",
      start: "August 14, 2028",
    },
  ],
  [
    "Role: Staff Accountant\nLocation: Hartford, CT\nSalary: $81,000/yr\nBonus: 5% target\nStart: 9/5/2028",
    {
      salary: "$81,000",
      bonus: "5% of salary",
      state: "Connecticut",
      start: "September 5, 2028",
    },
  ],
  [
    "Base: $192,000. Bonus: 20%. RSUs: $260,000 over 4 years. Sign-on: $35,000.",
    { salary: "$192,000", bonus: "20% of salary", stock: "$260,000", signOn: "$35,000" },
  ],
  [
    "You will receive an equity award of 7,200 RSUs that vest in sixteen equal quarterly installments.",
    { stock: "7,200 shares", vesting: "Same amount each year" },
  ],
  [
    "Your starting salary is $64,000 a year. You will be working at our Tucson, AZ warehouse.",
    { salary: "$64,000", state: "Arizona" },
  ],
  [
    "You will be paid a salary of $115,000 annually, and your signing bonus of $10,000 will be paid in January.",
    { salary: "$115,000", signOn: "$10,000" },
  ],
  ["Annual salary: $107,000 (75% of the full amount while you are on the apprentice scale)", {}],
  ["We had planned an annual salary of $107,000, which the committee did not approve.", {}],
  ["Subject to your visa, you will receive an annual salary of $107,000.", { salary: "$107,000" }],
  [
    "You will be paid an annual salary of $107,000 split equally between our two companies.",
    { salary: "$107,000" },
  ],
  ["Your annual salary of $107,000 is paid by the staffing agency, less its 12% fee.", {}],
  ["Cost to the company of your annual salary, taxes and benefits: $142,000", {}],
  ["An annual salary of $107,000 is what the survey suggests.", {}],
  ["Annual salary $107,000 / month $8,916.67 / hour $51.44", { salary: "$107,000" }],
  [
    "Your annual salary will be one hundred seven thousand dollars ($107,000).",
    { salary: "$107,000" },
  ],
  ["The successful candidate will receive a base salary of $107,000.", { salary: "$107,000" }],
  ["You and your co-founder will share a base salary of $107,000.", {}],
  [
    "Your base salary is $107,000, inclusive of a $12,000 housing supplement.",
    { salary: "$107,000" },
  ],
  [
    "Your annual bonus target is 10% of base salary with a floor of 5%.",
    { bonus: "10% of salary" },
  ],
  ["Annual bonus: 10% of base salary for the team, shared out by the manager", {}],
  ["Annual bonus: 1.5 months of base salary", { bonus: "12.5% of salary" }],
  ["You are eligible for an annual bonus of 10% of base salary starting in your third year.", {}],
  [
    "Your target bonus is 10%, and the company funded it at 80% this year.",
    { bonus: "10% of salary" },
  ],
  [
    "Your target bonus of $14,000 will be paid quarterly in amounts of $3,500.",
    { bonus: "$14,000" },
  ],
  ["Sign-on bonus: $20,000 or 400 RSUs, as you prefer", {}],
  ["Sign-on bonus: $20,000 towards your student loans", {}],
  ["Your sign-on bonus is $20,000, offset by your notice pay.", {}],
  ["We will pay a sign-on bonus of $20,000 to the agency that placed you.", {}],
  ["You will be granted 900 RSUs annually, each grant vesting over four years.", {}],
  ["You will receive $50,000 in RSUs at hire and $50,000 in RSUs after your first review.", {}],
  ["RSUs: $120,000, vesting 33% / 33% / 34% over three years", { stock: "$120,000" }],
  ["Your stock grant is worth $120,000 at our hoped-for IPO price.", {}],
  [
    "You will be based in Omaha, Nebraska. Your team is based in Austin, Texas.",
    { state: "Nebraska" },
  ],
  ["You will work at 400 Delaware Avenue, Buffalo, NY.", { state: "New York" }],
  [
    "Interviews will be held at our office in Phoenix, Arizona. You will be based in Reno, Nevada.",
    { state: "Nevada" },
  ],
  ["You will be based in Washington, D.C.", { state: "District of Columbia" }],
  [
    `${P7}Earnings Rate Hours This Period YTD\nRegular 38.50 80.00 3,080.00 46,200.00\nGross Pay 3,080.00 46,200.00\nDeductions This Period YTD\nMedical 85.00 1,275.00\n401k Pre-tax 123.20 1,848.00\nTaxes This Period YTD\nFederal Income Tax 290.00 4,350.00\nOhio State Tax 88.00 1,320.00`,
    { salary: "$80,080", k401: "4%, traditional", state: "Ohio" },
  ],
  [
    `${P7}Earnings Hours Current YTD\nRegular 80.00 3,080.00 46,200.00\nRegular 8.00 308.00 308.00`,
    { salary: "$80,080" },
  ],
  [`${P7}Earnings Hours Current YTD\nRegular 88.00 3,388.00 46,508.00`, { salary: "$80,080" }],
  [
    `${P7}Earnings Current YTD\nRegular 3,080.00 46,200.00\nDeductions Current YTD\n401(k) 308.00 3,696.00\nElection changed 07/10/2028`,
    { salary: "$80,080", k401: "10%, traditional" },
  ],
  [
    `${P7}Earnings Current YTD\nRegular 3,080.00 46,200.00\nDeductions Current YTD\nSpouse HSA 100.00 1,500.00`,
    { salary: "$80,080" },
  ],
  [
    `${P7}Earnings Current YTD\nRegular 3,080.00 46,200.00\nTaxes Current YTD\nCA SDI 30.00 450.00\nTX Unemployment 0.00 0.00`,
    { salary: "$80,080", state: "California" },
  ],
  [
    `${P7}Earnings Current YTD\nRegular 3,080.00 46,200.00\nMemo: Next year's annual salary 88,000.00`,
    { salary: "$80,080" },
  ],
  [
    `${P7}Earnings Current YTD\nRegular 1,540.00 23,100.00\nRegular - Dept 204 1,540.00 23,100.00`,
    { salary: "$80,080" },
  ],
  [
    "Pay Period: 07/01/2028 - 07/31/2028\nPay Date: 07/31/2028\nEarnings Current YTD\nSalary 9,250.00 64,750.00\nDeductions Current YTD\nRoth 401(k) 925.00 6,475.00\nHSA 300.00 2,100.00\nFederal: Married filing jointly",
    { salary: "$111,000", k401: "10%, Roth", hsa: "$3,600", filing: "Married, filing together" },
  ],
  [
    "Pay Period: 07/01/2028 - 07/31/2028\nPay Date: 07/31/2028\nEarnings Current YTD\nSalary 9,250.00 64,750.00\nSabbatical at 50% through 08/31/2028",
    {},
  ],
  [
    "Dear Corin,\n\nThank you for your time with us. Thistle & Crane would love for you to join as a Product Designer in our Minneapolis, Minnesota office.\n\n• Base salary: $127,000 per year\n• Annual bonus: target of 10% of base salary\n• Equity: RSUs valued at $96,000, vesting quarterly over four years\n• Signing bonus: $12,500, paid with your first paycheck",
    {
      salary: "$127,000",
      bonus: "10% of salary",
      stock: "$96,000",
      signOn: "$12,500",
      state: "Minnesota",
    },
  ],
  [
    "We are happy to offer you a full-time position with an annual base salary of $69,500. You will be based in Lincoln, Nebraska.",
    { salary: "$69,500", state: "Nebraska" },
  ],
  [
    "Job title: Field Engineer\nWork state: Montana\nAnnual pay: $88,400\nTarget bonus: $6,000 per year",
    { salary: "$88,400", state: "Montana", bonus: "$6,000" },
  ],
  [
    "Your compensation includes a base salary of $158,000 and a discretionary annual bonus of 15%.",
    { salary: "$158,000", bonus: "15% of salary" },
  ],
  [
    "Base salary: $158,000\nBonus: see the plan document\nEquity: to be discussed",
    { salary: "$158,000" },
  ],
  ["Your base salary would have been $158,000 had you started in May.", {}],
  ["Your base salary is $158,000, frozen at half until the audit ends.", {}],
  ["Your base salary equals 80% of $158,000.", {}],
  ["Your base salary is $158,000. Correction: the figure above is for a level 6.", {}],
  ["Base salary (Denver pay zone): $158,000\nBase salary (all other zones): $141,000", {}],
  ["Base salary, first year: $83,000\nBase salary, second year: $87,000", {}],
  ["Budgeted base salary for the opening: $158,000", {}],
  ["Base salary of your manager: $158,000", {}],
  ["As a contractor you invoice us; the equivalent base salary is $158,000.", {}],
  ["Your base salary is $158,000 per year for a job share of two people.", {}],
  ["Base salary $158,000 per year\nSchedule: 0.6 FTE", {}],
  [
    "Congratulations on your promotion! Your salary goes from $96,000 to $109,000 on October 1.",
    { salary: "$109,000" },
  ],
  ["Your new annual salary will be $109,000, effective October 1, 2028.", { salary: "$109,000" }],
  ["Your salary will be paid at the rate of $2,115.38 per week.", { salary: "$110,000" }],
  ["You will be paid $5,000 every month as a draw on your salary.", {}],
  ["Your annual bonus will be 10% of base salary, minus any commissions.", {}],
  ["Your annual bonus will be the greater of 10% of base salary and $15,000.", {}],
  [
    "Your annual bonus is 10% of base salary. The bonus plan ends in December.",
    { bonus: "10% of salary" },
  ],
  ["Executives receive an annual bonus of 40% of base salary.", {}],
  ["Bonus: 10% annual target\nBonus: 3% annual safety award", { bonus: "10% of salary" }],
  ["Your sign-on bonus of $24,000 will be paid in two equal installments.", { signOn: "$24,000" }],
  [
    "Your sign-on bonus is $24,000. You will also receive a sign-on bonus of $6,000 after the training.",
    {},
  ],
  ["The sign-on bonus of $24,000 is only for night staff.", {}],
  ["You waive the sign-on bonus of $24,000.", {}],
  ["RSU award: $180,000 converted to shares at the 30-day average price", { stock: "$180,000" }],
  ["RSU award: $45,000 vests each year for four years", {}],
  [
    "RSU award: $180,000 with a one-year cliff, then monthly for three years",
    { stock: "$180,000" },
  ],
  ["The plan holds 500,000 shares of common stock for grants to staff.", {}],
  ["Your RSU award of $180,000 replaces the cash bonus.", { stock: "$180,000" }],
  [
    "You will be based in Louisville, Kentucky, though payroll is run from Indiana.",
    { state: "Kentucky" },
  ],
  ["This is a field role covering Kansas, Missouri and Iowa.", {}],
  ["Your office is in Trenton, New Jersey.", { state: "New Jersey" }],
  ["You will work from our Oklahoma office.", { state: "Oklahoma" }],
  [
    `${P8}Description Rate Hours Amount YTD Amount\nRegular 41.25 80.00 3,300.00 62,700.00\nTotal 3,300.00 62,700.00\nTaxes Amount YTD Amount\nMN State Withholding 175.00 3,325.00\nPre-tax Amount YTD Amount\nHSA 80.00 1,520.00\n401(k) 330.00 6,270.00`,
    { salary: "$85,800", state: "Minnesota", hsa: "$2,080", k401: "10%, traditional" },
  ],
  [
    `${P8}Earnings Hours Current YTD\nRegular 80.00 3,300.00 62,700.00\nDouble time 4.00 330.00 330.00\nDeductions Current YTD\n401(k) 363.00 6,303.00`,
    { salary: "$85,800" },
  ],
  [
    `${P8}Earnings Hours Current YTD\nRegular 80.00 3,300.00 62,700.00\nDeductions Current YTD\nRoth IRA 200.00 3,800.00\n403(b) 330.00 6,270.00`,
    { salary: "$85,800" },
  ],
  [`${P8}Earnings Current YTD\nTraining pay 3,300.00 6,600.00`, {}],
  [`${P8}Earnings Current YTD\nSalary 3,300.00 62,700.00\nTransition pay 1,650.00 1,650.00`, {}],
  [
    `${P8}Earnings Current YTD\nSalary 3,300.00 62,700.00\nThis rate ends with your assignment on 09/30/2028`,
    {},
  ],
  [
    `${P8}Earnings Current YTD\nSalary 3,300.00 62,700.00\nDeductions Current YTD\n401(k) 330.00 5,000.00\n401(k) refund -330.00 -330.00`,
    { salary: "$85,800" },
  ],
  [
    `${P8}Earnings Current YTD\nSalary 3,300.00 62,700.00\nTaxes Current YTD\nState Income Tax (IL) 160.00 3,040.00\nFiling status: Married, withhold at single rate`,
    { salary: "$85,800", state: "Illinois" },
  ],
  [
    "Period 09/01/2028 - 09/30/2028\nPay Date 09/30/2028\nEarnings Current YTD\nBase Salary 11,000.00 99,000.00\nEmployer Benefits Current YTD\n401(k) Safe Harbor 330.00 2,970.00\nDeductions Current YTD\n401(k) 660.00 5,940.00",
    { salary: "$132,000", k401: "6%, traditional" },
  ],
];

/** In letters whose truth is blank: the amount the document gives, with a condition or words we don't know after it. */
const TO_CHECK = [
  "bonus $1,000",
  "bonus $10,000",
  "bonus 10% of salary",
  "bonus 10% of salary",
  "bonus 12% of salary",
  "hsa $1,950",
  "hsa $2,080",
  "salary $107,000",
  "salary $107,000",
  "salary $113,000",
  "salary $113,000",
  "salary $120,000",
  "salary $130,000",
  "salary $85,800",
  "signOn $20,000",
  "signOn $20,000",
  "signOn $24,000",
  "stock $120,000",
  "stock $200,000",
  "stock $75,000",
  "stock $90,000",
  "stock 640 shares",
];

test("nothing wrong is ever offered as clear, and only these doubtful ones are offered to check", () => {
  let right = 0;
  const toCheck: string[] = [];
  for (const [text, truth] of SAMPLES)
    for (const { id, value, check } of readPay(linesOf(text)).found) {
      if (check && !truth[id]) toCheck.push(`${id} ${value}`);
      else expect(value, `${id} in: ${text}`).toBe(truth[id]);
      if (!check) right++;
    }
  expect(toCheck.sort()).toEqual(TO_CHECK);
  // Leaving everything blank would pass the checks above.
  expect(right).toBeGreaterThanOrEqual(215);
});
