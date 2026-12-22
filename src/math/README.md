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

All are for tax year **2026**. Each has a hand-worked example in the tests.

| Rule                                                                                | Source                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Federal brackets, standard deduction, gains rates, AMT amounts, health FSA, transit | [Rev. Proc. 2025-32](https://www.irs.gov/irb/2025-45_IRB)                                                                                                                                    |
| AMT on long-term gains                                                              | [26 USC 55(b)(3)](https://www.law.cornell.edu/uscode/text/26/55)                                                                                                                             |
| State and local tax deduction limit                                                 | [Publication 505](https://www.irs.gov/publications/p505)                                                                                                                                     |
| Itemized deduction limit in the top bracket                                         | [26 USC 68](https://www.law.cornell.edu/uscode/text/26/68)                                                                                                                                   |
| 401(k), after-tax 401(k), catch-up and IRA limits                                   | [Notice 2025-67](https://www.irs.gov/pub/irs-drop/n-25-67.pdf)                                                                                                                               |
| Roth IRA phase-out rounding                                                         | [Publication 590-A](https://www.irs.gov/publications/p590a)                                                                                                                                  |
| Taxable part of a Roth conversion                                                   | [Form 8606 instructions](https://www.irs.gov/instructions/i8606)                                                                                                                             |
| HSA limits                                                                          | [Rev. Proc. 2025-19](https://www.irs.gov/pub/irs-drop/rp-25-19.pdf)                                                                                                                          |
| Dependent care                                                                      | [26 USC 129](https://www.law.cornell.edu/uscode/text/26/129), [FTB conformity summary](https://www.ftb.ca.gov/about-ftb/data-reports-plans/Summary-of-Federal-Income-Tax-Changes/index.html) |
| Social Security wage limit                                                          | [SSA](https://www.ssa.gov/oact/cola/cbb.html)                                                                                                                                                |
| Medicare, extra Medicare                                                            | [Topic 751](https://www.irs.gov/taxtopics/tc751), [Topic 560](https://www.irs.gov/taxtopics/tc560)                                                                                           |
| Net investment income tax                                                           | [Topic 559](https://www.irs.gov/taxtopics/tc559)                                                                                                                                             |
| Withholding on paychecks                                                            | [Publication 15-T](https://www.irs.gov/publications/p15t)                                                                                                                                    |
| Withholding on bonuses and stock                                                    | [Publication 15](https://www.irs.gov/publications/p15), [EDD DE 44](https://edd.ca.gov/siteassets/files/pdf_pub_ctr/de44.pdf)                                                                |
| Stock purchase plan sales and the $25,000 limit                                     | [Publication 525](https://www.irs.gov/publications/p525), [26 USC 423](https://www.law.cornell.edu/uscode/text/26/423)                                                                       |
| Capital loss limit                                                                  | [Topic 409](https://www.irs.gov/taxtopics/tc409)                                                                                                                                             |
| California brackets, standard deduction, exemption credit                           | [FTB Tax News, October 2026](https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html)                                                                                                |
| California exemption credit phase-out                                               | [2025 Form 540 booklet](https://www.ftb.ca.gov/forms/2025/2025-540-booklet.html), line 32                                                                                                    |
| California disability insurance                                                     | [EDD rates](https://edd.ca.gov/en/payroll_taxes/rates_and_withholding/)                                                                                                                      |
| HSA money counts as wages in California                                             | [EDD DE 231TP](https://edd.ca.gov/siteassets/files/pdf_pub_ctr/de231tp.pdf)                                                                                                                  |

**One estimate:** California hasn't published where its 2026 exemption credit starts shrinking. We use 2025's amounts
raised by 3.4%, the inflation rate it used for its other 2026 amounts. Replace it once the 2026 Form 540 booklet is out.

**Years after 2026** are estimates that grow each 2026 amount by a fixed rate.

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
