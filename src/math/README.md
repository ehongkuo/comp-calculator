# Tax and pay math

Plain TypeScript with no React. It came from an earlier project of the owner's, and gives the same results except for
the [corrections](#corrections-to-the-earlier-version) below.

```ts
const translated = fromPay(person, job, 1); // year 1 of the job
if (translated.ok) {
  const pay = calculatePay(translated.input); // every paycheck, vest, contribution and tax
  const flow = cashFlow(pay); // where the cash goes, and which pay caused which tax
}
```

`fromPay` returns problems instead of numbers when something needed is missing, including a tax rate for a state
whose rules we don't have. Otherwise it
lists what it assumed, so screens can label it.

`fromPay` uses **2027** tax rules (`TAX_YEAR`). California hasn't published its 2027 tables, so for California it also
lists the income tax as an estimate, and the withholding rate when there's a bonus, one-time cash or stock.

| File                                        | Does                                                                   |
| ------------------------------------------- | ---------------------------------------------------------------------- |
| `fromPay.ts`                                | Turns the [data model](../../docs/data-model.md) into the math's input |
| `compensation.ts`                           | One year of pay, start to finish                                       |
| `taxEngine.ts`                              | Yearly taxes, limits and brackets                                      |
| `payrollCalendar.ts`                        | Paychecks and the tax withheld from each                               |
| `equity.ts`, `equitySchedule.ts`, `espp.ts` | Stock grants and stock purchase plans                                  |
| `taxSources.ts`                             | Splits the tax bill across salary, bonus and stock                     |
| `paystub.ts`                                | What confirmed paystubs say about later paychecks. Doesn't read files  |

Each test sits beside its file, as `name.test.ts`.

## Rules and sources

Federal rules cover tax years **2026** and **2027**. California's cover **2026**, plus its 2027 disability insurance
rate. Each has a hand-worked example in the tests. A federal rule with one source works the same in both years.

| Rule                                                                                | Source                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Federal brackets, standard deduction, gains rates, AMT amounts, health FSA, transit | 2026: [Rev. Proc. 2025-32](https://www.irs.gov/irb/2025-45_IRB). 2027: [Rev. Proc. 2026-35](https://www.irs.gov/irb/2026-48_irb)                                                             |
| AMT on long-term gains                                                              | [26 USC 55(b)(3)](https://www.law.cornell.edu/uscode/text/26/55)                                                                                                                             |
| State and local tax deduction limit                                                 | 2026: [Publication 505](https://www.irs.gov/publications/p505). 2027: 1% more, by [26 USC 164(b)(7)](https://www.law.cornell.edu/uscode/text/26/164)                                         |
| Itemized deduction limit in the top bracket                                         | [26 USC 68](https://www.law.cornell.edu/uscode/text/26/68)                                                                                                                                   |
| 401(k), after-tax 401(k), catch-up and IRA limits, Roth IRA income range            | 2026: [Notice 2025-67](https://www.irs.gov/pub/irs-drop/n-25-67.pdf). 2027: [Notice 2026-66](https://www.irs.gov/irb/2026-48_irb)                                                            |
| Roth IRA phase-out rounding                                                         | [Publication 590-A](https://www.irs.gov/publications/p590a)                                                                                                                                  |
| Taxable part of a Roth conversion                                                   | [Form 8606 instructions](https://www.irs.gov/instructions/i8606)                                                                                                                             |
| HSA limits                                                                          | 2026: [Rev. Proc. 2025-19](https://www.irs.gov/pub/irs-drop/rp-25-19.pdf). 2027: [Rev. Proc. 2026-24](https://www.irs.gov/irb/2026-25_irb)                                                   |
| Dependent care                                                                      | [26 USC 129](https://www.law.cornell.edu/uscode/text/26/129), [FTB conformity summary](https://www.ftb.ca.gov/about-ftb/data-reports-plans/Summary-of-Federal-Income-Tax-Changes/index.html) |
| Social Security wage limit                                                          | [SSA](https://www.ssa.gov/oact/cola/cbb.html). 2027: [Federal Register notice](https://www.federalregister.gov/documents/full_text/text/2026/10/26/2026-21796.txt)                           |
| Medicare, extra Medicare                                                            | [Topic 751](https://www.irs.gov/taxtopics/tc751), [Topic 560](https://www.irs.gov/taxtopics/tc560)                                                                                           |
| Net investment income tax                                                           | [Topic 559](https://www.irs.gov/taxtopics/tc559)                                                                                                                                             |
| Withholding on paychecks                                                            | [Publication 15-T](https://www.irs.gov/publications/p15t)                                                                                                                                    |
| Withholding on bonuses and stock                                                    | [Publication 15](https://www.irs.gov/publications/p15), [EDD DE 44](https://edd.ca.gov/siteassets/files/pdf_pub_ctr/de44.pdf)                                                                |
| Stock purchase plan sales and the $25,000 limit                                     | [Publication 525](https://www.irs.gov/publications/p525), [26 USC 423](https://www.law.cornell.edu/uscode/text/26/423)                                                                       |
| Capital loss limit                                                                  | [Topic 409](https://www.irs.gov/taxtopics/tc409)                                                                                                                                             |
| California brackets, standard deduction, exemption credit                           | [FTB Tax News, October 2026](https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html)                                                                                                |
| California exemption credit phase-out                                               | [2025 Form 540 booklet](https://www.ftb.ca.gov/forms/2025/2025-540-booklet.html), line 32                                                                                                    |
| California withholding on paychecks, 2027                                           | [EDD schedule, Method B](https://edd.ca.gov/siteassets/files/pdf_pub_ctr/27methb.pdf)                                                                                                        |
| California disability insurance                                                     | 2026 and 2027: [EDD rates](https://edd.ca.gov/en/payroll_taxes/rates_and_withholding/)                                                                                                       |
| HSA money counts as wages in California                                             | [EDD DE 231TP](https://edd.ca.gov/siteassets/files/pdf_pub_ctr/de231tp.pdf)                                                                                                                  |

**One estimate:** California hasn't published where its 2026 exemption credit starts shrinking. We use 2025's amounts
raised by 3.4%, the inflation rate it used for its other 2026 amounts. Replace it once the 2026 Form 540 booklet is out.

**Estimates** grow the latest published amounts by a fixed rate:

- **Federal, after 2027:** grows from 2027.
- **California, after 2026:** the yearly tax grows from 2026, because its 2027 tables aren't published. Paycheck
  withholding for 2027 is the published schedule, which uses 2026's amounts and withholds 10% more than the brackets.
  It grows after 2027. The rate withheld from bonuses and stock stays at 2026's 10.23%, not confirmed for 2027.
  Disability insurance stays at 2027's 1.4%.

## Corrections to the earlier version

| Rule                                                  | Before                                                                                            | Now                                             |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| California 2026 tables                                | 2025 tables raised 3%                                                                             | Published 2026 tables                           |
| California exemption credit phase-out                 | Too fast for single filers and too slow for joint filers. Used California income                  | $6 per person for each $2,500 of federal income |
| AMT on long-term gains                                | Gains lost some of their 15% room                                                                 | Room is based on regular taxable income         |
| Flat state rate typed by the person                   | Subtracted California's standard deduction, and withheld California's rate from bonuses and stock | Uses only the typed rate                        |
| California disability insurance on employer HSA money | In the yearly bill, not in paychecks                                                              | In both                                         |
| Roth IRA phase-out                                    | No minimum                                                                                        | $200 minimum until it reaches zero              |

## Not covered

Head of household and married filing separately, California's AMT, tax on interest and dividends beyond regular rates,
children's credits, states other than California and those with no tax on pay (a typed rate applies to all taxable pay,
with no deduction or brackets), and small employee payroll taxes in Alaska
and Washington.
