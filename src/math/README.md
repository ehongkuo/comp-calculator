# Tax and pay math

Plain TypeScript with no React. It came from an earlier project of the owner's, and gives the same results except for
the [corrections](#corrections-to-the-earlier-version) below.

```ts
const translated = fromPay(person, job, 1); // year 1 of the job
if (translated.ok) {
  const pay = calculatePay(translated.input); // every paycheck, vest, contribution and tax
  const flow = cashFlow(pay); // where the cash goes
  const split = attributeTaxes(pay); // which pay caused which tax. The page doesn't show it, so it isn't loaded
}
```

`fromPay` describes a **year of the job**, counted from its start date and taxed like a full calendar year.
`fromPayTaxYear(person, job, 2027)` describes a **real tax year** instead. It needs a start date. It counts only pay from
that day on, plus pay earned elsewhere that year. Both return the same thing.

Both return problems instead of numbers when something needed is missing, including a tax rate for a state
whose rules we don't have. Otherwise it
lists what it assumed, so screens can label it, and `places`, the states that tax the year.

`fromPay` uses **2027** tax rules (`TAX_YEAR`). California hasn't published its 2027 tables, so for California it also
lists the income tax as an estimate.
Massachusetts' 2027 figures are a draft, so its income tax is listed as an estimate too.

| File                                        | Does                                                                   |
| ------------------------------------------- | ---------------------------------------------------------------------- |
| `fromPay.ts`                                | Turns the [data model](../../docs/data-model.md) into the math's input |
| `compensation.ts`                           | One year of pay, start to finish                                       |
| `mostSaved.ts`                              | The most someone can put in a 401(k) and an HSA                        |
| `taxEngine.ts`                              | Yearly taxes, limits and brackets                                      |
| `newYork.ts`, `massachusetts.ts`            | Those states' and New York City's own rules                            |
| `brackets.ts`                               | Tax from a list of brackets                                            |
| `places.ts`                                 | Which state taxes which pay, in a year with a move or after one        |
| `twoStates.ts`                              | Living in one state and working in another: who taxes it, who credits  |
| `payrollCalendar.ts`                        | Paychecks and the tax withheld from each                               |
| `equity.ts`, `equitySchedule.ts`, `espp.ts` | Stock grants and stock purchase plans                                  |
| `withholding.test.ts`                       | What's withheld each month against what's owed, by hand                |
| `bill.ts`                                   | The rates that made up each tax, for showing                           |
| `officialSources.ts`                        | The official page behind each rate the app shows                       |
| `taxSources.ts`                             | Splits the tax bill across salary, bonus and stock                     |
| `paystub.ts`                                | What confirmed paystubs say about later paychecks. Doesn't read files  |

Each test sits beside its file, as `name.test.ts`. `jobYears.test.ts` has the data model's eight packages, by hand.
`stateMoves.test.ts` has moves between California, New York and Massachusetts, and `twoStates.test.ts` has homes in
another state.

## Rules and sources

Federal rules cover tax years **2026** and **2027**. California's cover **2026**, plus its 2027 disability insurance
rate and paycheck withholding schedule. Each has a hand-worked example in the tests. A federal rule with one source works
the same in both years.

| Rule                                                                                 | Source                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Federal brackets, standard deduction, gains rates, AMT amounts, health FSA, transit  | 2026: [Rev. Proc. 2025-32](https://www.irs.gov/irb/2025-45_IRB). 2027: [Rev. Proc. 2026-35](https://www.irs.gov/irb/2026-48_irb)                                                                                                            |
| AMT on long-term gains                                                               | [26 USC 55(b)(3)](https://www.law.cornell.edu/uscode/text/26/55)                                                                                                                                                                            |
| State and local tax deduction limit                                                  | 2026: [Publication 505](https://www.irs.gov/publications/p505). 2027: 1% more, by [Public Law 119-21, section 70120](https://www.govinfo.gov/content/pkg/PLAW-119publ21/html/PLAW-119publ21.htm)                                            |
| Itemized deduction limit in the top bracket                                          | [26 USC 68](https://www.law.cornell.edu/uscode/text/26/68)                                                                                                                                                                                  |
| 401(k), after-tax 401(k), catch-up and IRA limits, Roth IRA income range             | 2026: [Notice 2025-67](https://www.irs.gov/pub/irs-drop/n-25-67.pdf). 2027: [Notice 2026-66](https://www.irs.gov/irb/2026-48_irb)                                                                                                           |
| Roth IRA phase-out rounding                                                          | [Publication 590-A](https://www.irs.gov/publications/p590a)                                                                                                                                                                                 |
| Taxable part of a Roth conversion                                                    | [Form 8606 instructions](https://www.irs.gov/instructions/i8606)                                                                                                                                                                            |
| HSA limits                                                                           | 2026: [Rev. Proc. 2025-19](https://www.irs.gov/pub/irs-drop/rp-25-19.pdf). 2027: [Rev. Proc. 2026-24](https://www.irs.gov/irb/2026-25_irb)                                                                                                  |
| $1,000 more in an HSA from age 55, less what an employer puts in                     | [Publication 969](https://www.irs.gov/publications/p969)                                                                                                                                                                                    |
| HSA limit by the month, for a plan held on the first of each                         | [26 USC 223(b)](https://www.law.cornell.edu/uscode/text/26/223)                                                                                                                                                                             |
| No cut in 401(k) limits for joining partway through a plan's year                    | [26 CFR 1.415(j)-1(d)](https://www.law.cornell.edu/cfr/text/26/1.415(j)-1), [1.401(a)(17)-1(b)(3)(iii)(B)](https://www.law.cornell.edu/cfr/text/26/1.401(a)(17)-1)                                                                          |
| All money going in can't pass pay from this job. Catch-up money isn't counted        | [26 CFR 1.415(c)-1](https://www.law.cornell.edu/cfr/text/26/1.415(c)-1)                                                                                                                                                                     |
| Dependent care                                                                       | [26 USC 129](https://www.law.cornell.edu/uscode/text/26/129), [FTB conformity summary](https://www.ftb.ca.gov/about-ftb/data-reports-plans/Summary-of-Federal-Income-Tax-Changes/index.html)                                                |
| Social Security wage limit                                                           | [SSA](https://www.ssa.gov/oact/cola/cbb.html). 2027: [Federal Register notice](https://www.federalregister.gov/documents/full_text/text/2026/10/26/2026-21796.txt)                                                                          |
| Medicare, extra Medicare                                                             | [Topic 751](https://www.irs.gov/taxtopics/tc751), [Topic 560](https://www.irs.gov/taxtopics/tc560)                                                                                                                                          |
| Net investment income tax                                                            | [Topic 559](https://www.irs.gov/taxtopics/tc559)                                                                                                                                                                                            |
| Withholding on paychecks                                                             | 2027: [Publication 15-T](https://www.irs.gov/publications/p15t), worksheet 1A and page 11                                                                                                                                                   |
| Withholding on bonuses and stock: 22%, then 37% past $1 million in a year            | 2027: [Publication 15](https://www.irs.gov/publications/p15), section 7                                                                                                                                                                     |
| California withholding on bonuses and stock: 10.23%                                  | 2027: [EDD DE 44](https://edd.ca.gov/siteassets/files/pdf_pub_ctr/de44.pdf), page 28                                                                                                                                                        |
| Nothing withheld when stock plan shares are sold                                     | [26 USC 421(b)](https://www.law.cornell.edu/uscode/text/26/421)                                                                                                                                                                             |
| Stock purchase plan sales, and the $25,000 limit, which never rises with inflation   | [Publication 525](https://www.irs.gov/publications/p525), [26 USC 423(b)(8)](https://www.law.cornell.edu/uscode/text/26/423)                                                                                                                |
| Largest stock purchase plan discount, 15%                                            | [26 USC 423(b)(6)](https://www.law.cornell.edu/uscode/text/26/423)                                                                                                                                                                          |
| No tax when a plan buys, and no Social Security or Medicare on the discount          | [Topic 427](https://www.irs.gov/taxtopics/tc427), [26 USC 3121(a)(22)](https://www.law.cornell.edu/uscode/text/26/3121)                                                                                                                     |
| Pay that counts for a 401(k) match, and the limit on all money going in              | 2026: [Notice 2025-67](https://www.irs.gov/pub/irs-drop/n-25-67.pdf). 2027: [Notice 2026-66](https://www.irs.gov/irb/2026-48_irb)                                                                                                           |
| A match in steps, such as 100% of the first 3% of pay and 50% of the next 2%         | [26 CFR 1.401(k)-3(c)(2)](https://www.law.cornell.edu/cfr/text/26/1.401(k)-3)                                                                                                                                                               |
| No tax on a 401(k) match until it's taken out                                        | [26 USC 402(a)](https://www.law.cornell.edu/uscode/text/26/402), [26 USC 3121(a)(5)](https://www.law.cornell.edu/uscode/text/26/3121)                                                                                                       |
| A 401(k) match can be lost by leaving early                                          | [IRS](https://www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-vesting)                                                                                                                                             |
| Capital loss limit                                                                   | [Topic 409](https://www.irs.gov/taxtopics/tc409)                                                                                                                                                                                            |
| California brackets, standard deduction, exemption credit                            | [FTB Tax News, October 2026](https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html)                                                                                                                                               |
| California exemption credit phase-out                                                | [2025 Form 540 booklet](https://www.ftb.ca.gov/forms/2025/2025-540-booklet.html), line 32                                                                                                                                                   |
| California withholding on paychecks, 2027                                            | [EDD schedule, Method B](https://edd.ca.gov/siteassets/files/pdf_pub_ctr/27methb.pdf)                                                                                                                                                       |
| California disability insurance                                                      | 2026 and 2027: [EDD rates](https://edd.ca.gov/en/payroll_taxes/rates_and_withholding/)                                                                                                                                                      |
| HSA money counts as wages in California                                              | [EDD DE 231TP](https://edd.ca.gov/siteassets/files/pdf_pub_ctr/de231tp.pdf)                                                                                                                                                                 |
| Tax in a year with a move: a full year's tax, times California's share of the income | 2025: [Form 540NR booklet](https://www.ftb.ca.gov/forms/2025/2025-540nr-booklet.html), lines 32 to 39 and 72, [Publication 1100](https://www.ftb.ca.gov/forms/misc/1100.html)                                                               |
| Stock that vests, and stock plan discounts, after leaving California                 | [Publication 1004](https://www.ftb.ca.gov/forms/misc/1004.html), 2015, still current. [FTB residency manual](https://www.ftb.ca.gov/tax-pros/procedures/residency-and-sourcing-technical-manual-disclosure.pdf), January 2026, section 3275 |
| Bonuses, sign-on and moving cash after leaving California                            | FTB residency manual, sections 3220, 3235 and 3990                                                                                                                                                                                          |
| California withholding and disability insurance after a move                         | [EDD DE 44](https://edd.ca.gov/siteassets/files/pdf_pub_ctr/de44.pdf), [DE 231SK](https://edd.ca.gov/siteassets/files/pdf_pub_ctr/de231sk.pdf), [DE 231D](https://edd.ca.gov/siteassets/files/pdf_pub_ctr/de231d.pdf)                       |
| Social Security with two employers in a year                                         | [Topic 608](https://www.irs.gov/taxtopics/tc608)                                                                                                                                                                                            |
| One 401(k) limit across employers                                                    | [IRS](https://www.irs.gov/retirement-plans/how-much-salary-can-you-defer-if-youre-eligible-for-more-than-one-retirement-plan)                                                                                                               |
| Full HSA limit for someone covered in December                                       | 2025: [Publication 969](https://www.irs.gov/publications/p969), last-month rule                                                                                                                                                             |

FTB is California's income tax agency, and EDD runs its payroll taxes. The rules for moves are the latest published, and
we use them for 2026 and 2027.

**One estimate:** California hasn't published where its 2026 exemption credit starts shrinking. We use 2025's amounts
raised by 3.4%, the inflation rate it used for its other 2026 amounts. Replace it once the 2026 Form 540 booklet is out.

**Estimates** grow the latest published amounts by a fixed rate:

- **Federal, after 2027:** grows from 2027.
- **California, after 2026:** the yearly tax grows from 2026, because its 2027 tables aren't published. Paycheck
  withholding for 2027 is the published schedule, which uses 2026's amounts and withholds 10% more than the brackets.
  It grows after 2027. The rate withheld from bonuses and stock stays at 2027's 10.23%.
  Disability insurance stays at 2027's 1.4%.

**Married people** are withheld from with the married table and two California allowances, even when the spouse works
too. That can withhold too little. It changes what's withheld, not the tax due.

## New York and Massachusetts

Both cover **2026** and **2027**. "2025" marks the latest instructions published, used for both years. All were opened on
December 21 and 22, 2026.

| Rule                                                                   | Source                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New York State brackets, and taking back the lower ones                | 2027, in law through 2032: [Tax Law 601](https://www.nysenate.gov/legislation/laws/TAX/601). 2026: [IT-2105-I](https://www.tax.ny.gov/pdf/2026/inc/it2105i_2026.pdf)                                                                                                                                                                                                                                            |
| New York standard deduction, $8,000 or $16,050                         | [Tax Law 614](https://www.nysenate.gov/legislation/laws/TAX/614)                                                                                                                                                                                                                                                                                                                                                |
| New York City brackets                                                 | [Tax Law 1304](https://www.nysenate.gov/legislation/laws/TAX/1304) and [1304-B](https://www.nysenate.gov/legislation/laws/TAX/1304-B), in law through 2029                                                                                                                                                                                                                                                      |
| New York City school tax credit                                        | [Tax Law 606(ggg)](https://www.nysenate.gov/legislation/laws/TAX/606), and 2026's IT-2105-I                                                                                                                                                                                                                                                                                                                     |
| New York withholding                                                   | 2027: [NYS-50-T-NYS](https://www.tax.ny.gov/forms/publications/wt/nys50-t-nys.htm), January 2027. City: [NYS-50-T-NYC](https://www.tax.ny.gov/forms/publications/wt/nys50-t-nyc.htm), updated October 29, 2026                                                                                                                                                                                                  |
| New York Paid Family Leave                                             | 2027: [rate decision](https://www.dfs.ny.gov/apps-and-licensing/health-insurers/pfl-rate-decision-2027-page) and [2027 page](https://paidfamilyleave.ny.gov/2027). 2026: [2026 page](https://paidfamilyleave.ny.gov/2026). Bonuses count: [cost page](https://paidfamilyleave.ny.gov/cost)                                                                                                                      |
| New York disability insurance, at most 60 cents a week                 | [Workers' Compensation Law 209](https://www.nysenate.gov/legislation/laws/WKC/209)                                                                                                                                                                                                                                                                                                                              |
| New York in a year with a move, and stock after leaving                | 2025: [IT-203-I](https://www.tax.ny.gov/pdf/current_forms/it/it203i.pdf). [TSB-M-07(7)I](https://www.tax.ny.gov/pdf/memos/income/m07_7i.pdf), 2007                                                                                                                                                                                                                                                              |
| New York City for part of a year                                       | 2025: [IT-360.1-I](https://www.tax.ny.gov/pdf/current_forms/it/it360_1i.pdf)                                                                                                                                                                                                                                                                                                                                    |
| New York's credit for another state's tax                              | 2025: [IT-112-R-I](https://www.tax.ny.gov/pdf/current_forms/it/it112ri.pdf)                                                                                                                                                                                                                                                                                                                                     |
| Massachusetts rates: 5%, and 8.5% on short-term gains                  | [Tax rates](https://www.mass.gov/info-details/tax-rates), updated December 30, 2025                                                                                                                                                                                                                                                                                                                             |
| Massachusetts 4% surtax                                                | 2026, past $1,107,750: [surtax page](https://www.mass.gov/info-details/massachusetts-4-surtax-on-taxable-income). 2027, past $1,143,700: the **draft** [Circular M](https://www.mass.gov/doc/draft-massachusetts-circular-m-income-tax-withholding-tables-at-50-effective-january-1-2027/download), December 11, 2026                                                                                           |
| Massachusetts withholding, 2027                                        | The same draft Circular M, pages 12 and 13                                                                                                                                                                                                                                                                                                                                                                      |
| Massachusetts exemption: $4,400, or $8,800 together                    | [Exemptions page](https://www.mass.gov/info-details/personal-income-tax-exemptions), updated November 24, 2026, and line 4a of the [draft 2026 Form 1-NR/PY](https://www.mass.gov/doc/draft-2026-form-1-nrpy-massachusetts-nonresidentpart-year-tax-return/download), November 18, 2026                                                                                                                         |
| Massachusetts deduction for Social Security and Medicare, up to $2,000 | [Deduction page](https://www.mass.gov/info-details/social-security-and-medicare-fica-deduction), December 18, 2026                                                                                                                                                                                                                                                                                              |
| Massachusetts taxable income and losses                                | [Taxable income](https://www.mass.gov/info-details/gross-adjusted-gross-and-taxable-income), December 20, 2024                                                                                                                                                                                                                                                                                                  |
| Massachusetts in a year with a move, and HSA money                     | [Part-year guide](https://www.mass.gov/info-details/massachusetts-personal-income-tax-guide-for-part-year-and-nonresidents), September 4, 2026. [Deductions and exemptions](https://www.mass.gov/info-details/ma-nonresident-and-part-year-resident-deductions-and-exemptions), October 25, 2024                                                                                                                |
| Stock and bonuses after leaving Massachusetts                          | [830 CMR 62.5A.1](https://www.mass.gov/regulations/830-CMR-625a1-non-resident-income-tax)                                                                                                                                                                                                                                                                                                                       |
| Massachusetts' credit for another state's tax                          | [Credit worksheets](https://www.mass.gov/info-details/surtax-examples-and-ojc-instructions-with-worksheets), December 22, 2023                                                                                                                                                                                                                                                                                  |
| Massachusetts Paid Family and Medical Leave, 0.46% in 2026 and 2027    | [Rates](https://www.mass.gov/info-details/paid-family-and-medical-leave-employer-contribution-rates-and-calculator), October 1, 2026. What counts as pay: [wage reporting](https://www.mass.gov/info-details/wage-contributions-reporting-for-paid-family-and-medical-leave), October 21, 2024, and [M.G.L. c. 151A, section 1](https://malegislature.gov/Laws/GeneralLaws/PartI/TitleXXI/Chapter151A/Section1) |
| California's credit for New York's or Massachusetts' tax               | 2025: [Schedule S instructions](https://www.ftb.ca.gov/forms/2025/2025-540-s-instructions.html)                                                                                                                                                                                                                                                                                                                 |

**How New York takes back its lower brackets:** past $107,650 of income, the savings from the lower rates shrink over the
next $50,000. After that the top rate reached applies to all taxable income. Each higher bracket does the same again.

**401(k), HSA and gains:** neither state taxes 401(k) or HSA money going in. New York taxes gains like pay. In
Massachusetts, losses on shares don't lower the tax on pay.

**Estimates and assumptions:**

- **Massachusetts' 2027 surtax threshold and withholding are from a draft** marked subject to change. Replace them when the
  final Circular M is out. The page labels the tax an estimate.
- **Vested stock counts toward New York's family leave contribution.** The state says bonuses count, and doesn't mention
  stock. The page says so when it can change the number.
- **The Massachusetts surtax threshold isn't cut for part of a year.** We found no source that says either way. The page says
  so for a high income in a year with a move.
- **2026 New York withholding uses 2027's tables,** including the rates for bonuses and stock. The tax due uses 2026's own
  brackets. Only a calendar-year view of 2026 uses them, and `newYorkWithholdingFrom2027` labels it.
- **Someone in New York lives in New York City** until they say. It's a marked guess.
- **New York withholding** claims no exemptions. In Massachusetts each person claims themselves, and a spouse with no pay.
- **On the federal return,** New York disability and Massachusetts leave contributions count as state tax. New York family
  leave doesn't.
- **After the law runs out,** New York's brackets stay the same. Massachusetts' threshold grows from 2027.

## States with a typed rate

The typed rate applies to pay after 401(k), HSA and benefit money, except where a state taxes that money going in. Pages
opened December 31, 2026.

| State        | Taxes going in           | Leaves out   | Source                                                                                                                                                                                                                                                                                                                                                                  |
| ------------ | ------------------------ | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New Jersey   | HSA money                | 401(k) money | [TB-39(R)](https://www.nj.gov/treasury/taxation/pdf/pubs/tb/tb39r.pdf): pay given up for a cafeteria plan is taxed, and 401(k) money isn't. [NJ-WT](https://www.nj.gov/treasury/taxation/pdf/current/njwt.pdf) lists what's left out, and HSAs aren't on it. A [2026 bill](https://pub.njleg.gov/Bills/2026/A3000/2634_I1.HTM) would change that, so check it each year |
| Pennsylvania | Traditional 401(k) money | HSA money    | Income tax guide: [401(k)](https://www.pa.gov/agencies/revenue/forms-and-publications/pa-personal-income-tax-guide/gross-compensation.html), [HSA](https://www.pa.gov/agencies/revenue/forms-and-publications/pa-personal-income-tax-guide/deductions-and-credits.html)                                                                                                 |

**How the others were checked:** the Federation of Tax Administrators lists
[where each state's tax starts](https://taxadmin.org/wp-content/uploads/resources/tax_rates/stg_pts.pdf) (January 2023).
All but five of these states start from federal income, which already leaves out both. The five are New Jersey, Pennsylvania,
Alabama, Arkansas and Mississippi. The last three let people deduct HSA money
([Alabama](https://law.justia.com/codes/alabama/title-40/chapter-18/article-1/section-40-18-15-6/),
[Arkansas](https://www.dfa.arkansas.gov/wp-content/uploads/2025_AR1000F_and_AR1000NR_Instructions.pdf),
[Mississippi](https://www.dor.ms.gov/sites/default/files/tax-forms/individual/80100241.pdf)). Alabama has left out 401(k)
money [since 1985](https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25f40bk.pdf). We found nothing official that
says Arkansas or Mississippi tax it, and didn't read every other state's own list of additions.

**Not counted:** New Jersey also taxes health insurance paid for by giving up pay. Money an employer
puts in an HSA may be taxed there too. The page doesn't ask about either.

## What's withheld, month by month

`months` has each month's pay, what the employer withholds, and `bankCash`, the money that reaches the bank.
`taxBalance` is what's still owed at tax time, or a refund when it's negative. The months' `bankCash` less `taxBalance`
is the year's `afterTaxCash`. `withholding.test.ts` works through 2027 by hand.

- **Bonuses and stock often have too little withheld.** The rate is flat, 22% for federal tax, and higher pay owes more.
- **Months have two paychecks each,** so every one is alike. Someone paid every two weeks has two months with an extra
  one. The year itself counts 26. That leaves more or less of the Social Security limit when stock arrives, so the months
  use the year's count of shares sold for tax, and any difference is settled at tax time (`evenMonths` in
  [monthsDiffer.ts](../flow/monthsDiffer.ts)).
- **Cash rises late in the year** once pay passes the Social Security limit.
- **The person's W-4 is a plain one,** with one job and nothing in steps 2 to 4.
- **Tax on other household income isn't withheld,** and a raise is spread over its whole year. The page asks for neither.

## Moves, start dates and other jobs

**California, New York and Massachusetts** tax everything that arrives while someone lives there. After they leave, each
still taxes its part of stock, bonuses and sign-on cash. Example: a $180,000 salary, a move to Washington after 6 months, and $50,000 of stock
that vests at month 12. California taxes $90,000 of salary and 6/12 of the stock, $25,000. That's half of the $230,000,
so it gets half of a full year's tax. New York works the same way. Massachusetts taxes its own part directly, with its
exemption cut to the months lived there.

**When two of them tax the same pay,** the state they live in gives a credit: the other state's tax on that pay or its
own, whichever is less. Example: the same job, moving from New York to Massachusetts. Both tax $25,000 of the stock. New
York's tax on it is $1,479 and Massachusetts' is $1,212.50, so Massachusetts takes $1,212.50 off.

**New York City** taxes only what arrives while someone lives there, and gives no credit.

What we assumed, where the rules leave room or we don't ask:

- **Time is counted in months, not workdays.** The month of a move is split by its days.
- **Which side of a move stock is on** goes by the day it vests, even when a year of the job counts it at the end of that
  month. On the day of the move itself, it comes first.
- **Stock** is earned evenly from its grant to its vest, and a **stock plan discount** over the offering.
- **A bonus** is earned over the 12 months before it's paid. With no month given, that's March.
- **Dates we assumed** for stock and bonuses are listed as guesses in the year of a move, and after leaving California, New
  York or Massachusetts for as long as they change how much of it was earned there.
- **Sign-on cash** is earned from the first day to each payment, since it usually has to be paid back by someone who
  leaves early. California treats one that never has to be paid back differently.
- **Moving cash** is treated like sign-on cash, because one-time cash doesn't say which it is. California doesn't tax
  someone who has left on payments for moving out, so its part can be too high.
- **A spouse** moves too, and other income arrives evenly through the year.
- **A state with a typed rate** taxes only what arrives while they live there. It may really tax more after a move.
- **Tax is withheld for one state at a time.** When two states tax the same pay, neither withholds on the other's part.

In a **real tax year**:

- **Places before the job starts** count, since someone may have moved for it.
- **Pay from another job** was earned in the state they lived in on January 1, with nothing saved in its 401(k) or HSA.
  We don't know what that employer withheld. We work it out as if the pay came evenly each month and lasted all year,
  which is how withholding works.
- **The first bonus** covers only the months worked before it.
- **Yearly amounts,** such as HSA savings and deductions, are cut to the months worked.
- **"Max" isn't cut the same way.** For a 401(k) it's the full limit, up to what this job pays that year. For an HSA it's
  one twelfth of the limit for each month that begins at this job. We leave out the last-month rule, which allows the full
  amount to someone who then keeps the health plan for a year.

**Adding a state's rules:** its yearly tax goes in `stateYear` and its withholding in `supplementalStateRate`
(`taxEngine.ts`), its paychecks in `withholdIncomeTax` (`payrollCalendar.ts`), and whether it taxes pay after someone
leaves in `places.ts`. Payroll contributions go in `contributions`, credits in `withCredits` (`taxEngine.ts`), and the
state joins `withRules` in `fromPay.ts`.

## Living in one state and working in another

Usually the state they work in taxes that work as a nonresident's, the way it taxes part of a year. The state they live
in taxes everything, and gives a credit: the other state's tax on that pay or its own, whichever is less. So the two
together come to the higher of the two taxes. The exceptions, with pages opened January 1, 2027:

| Rule                                                                                                                                                                                                   | Tax year                           | Source                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| California taxes nonresidents on work done there                                                                                                                                                       | 2025, the latest                   | [FTB: part-year and nonresident](https://ftb.ca.gov/file/personal/residency-status/part-year-and-nonresident.html), [Form 540NR booklet](https://www.ftb.ca.gov/forms/2025/2025-540nr-booklet.html)                                                                            |
| New York taxes nonresidents on work for a New York office, even on days worked at home, unless the home counts as the employer's own office                                                            | Current, updated October 27, 2026  | [Nonresident FAQ](https://www.tax.ny.gov/pit/file/nonresident-faqs.htm), [TSB-M-06(5)I](https://tax.ny.gov/pdf/memos/income/m06_5i.pdf)                                                                                                                                        |
| Massachusetts taxes nonresidents on work done there                                                                                                                                                    | Current, updated September 4, 2026 | [Guide for nonresidents](https://www.mass.gov/info-details/massachusetts-personal-income-tax-guide-for-part-year-and-nonresidents), [830 CMR 62.5A.1](https://www.mass.gov/regulations/830-CMR-625a1-non-resident-income-tax)                                                  |
| DC can't tax people who live somewhere else                                                                                                                                                            | Current law                        | [D.C. Code 1-206.02(a)(5)](https://code.dccouncil.gov/us/dc/council/code/sections/1-206.02)                                                                                                                                                                                    |
| California's credit is only for work done somewhere else, so there's none for New York's tax on work done at home in California                                                                        | 2025                               | [Schedule S instructions](https://www.ftb.ca.gov/forms/2025/2025-540-s-instructions.html)                                                                                                                                                                                      |
| Between California and Arizona, Oregon or Virginia, the state they work in gives the credit. The page offers it to people living in those three, and doesn't list them for people living in California | 2025                               | The same Schedule S instructions                                                                                                                                                                                                                                               |
| New York's credit, which the city's tax doesn't get                                                                                                                                                    | 2025                               | [IT-112-R-I](https://www.tax.ny.gov/pdf/current_forms/it/it112ri.pdf)                                                                                                                                                                                                          |
| Massachusetts' credit, for any tax another state is owed                                                                                                                                               | Current law                        | [M.G.L. c. 62, section 6(a)](https://malegislature.gov/Laws/GeneralLaws/PartI/TitleIX/Chapter62/Section6), [credit page](https://www.mass.gov/info-details/learn-about-the-income-tax-paid-to-another-jurisdiction-credit)                                                     |
| New Jersey's credit                                                                                                                                                                                    | 2025                               | [GIT-3W](https://www.nj.gov/treasury/taxation/pdf/pubs/tgi-ee/git3w.pdf), January 2026                                                                                                                                                                                         |
| New Jersey gives it for New York's tax on work done at home                                                                                                                                            | Since 2020                         | [Refundable credit](https://www.nj.gov/treasury/taxation/individuals/refundablegitcredit.shtml): winning that tax back from New York means owing more to New Jersey                                                                                                            |
| Connecticut gives it for the same tax                                                                                                                                                                  | Since 2019                         | [Connecticut legislature's research office, 2025-R-0067](https://prdext3.cga.ct.gov/2025/rpt/pdf/2025-R-0067.pdf)                                                                                                                                                              |
| Payroll contributions go by where the work is done                                                                                                                                                     | Current                            | California: [DE 231D](https://edd.ca.gov/pdf_pub_ctr/de231d.pdf). Massachusetts: [who's covered](https://www.mass.gov/info-details/who-in-your-workforce-does-the-pfml-law-cover). New York: [employers outside the state](https://paidfamilyleave.ny.gov/out-state-employers) |
| An employer withholds for the state of the work, and then what the home state would take beyond that                                                                                                   | Current                            | California: [DE 231D](https://edd.ca.gov/pdf_pub_ctr/de231d.pdf). Massachusetts: [Directive 91-4](https://www.mass.gov/directive/directive-91-4-multiple-state-withholding-requirements)                                                                                       |

**Agreements to tax only at home.** Each state lists its own. A pair counts when either state lists it, and every pair is
in `twoStates.test.ts`.

| State        | With                                                                  | Tax year   | Source                                                                                                                                                                                        |
| ------------ | --------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Illinois     | Iowa, Kentucky, Michigan, Wisconsin                                   | Current    | [Illinois](https://tax.illinois.gov/questionsandanswers/answer.806.html)                                                                                                                      |
| Indiana      | Kentucky, Michigan, Ohio, Pennsylvania, Wisconsin                     | 2025       | [IT-40RNR](https://forms.in.gov/Download.aspx?id=16925)                                                                                                                                       |
| Kentucky     | Illinois, Indiana, Michigan, Ohio, Virginia, West Virginia, Wisconsin | 2025       | [740-NP-R](https://revenue.ky.gov/Forms/740-NP-R%20(2025).pdf)                                                                                                                                |
| Maryland     | DC, Pennsylvania, Virginia, West Virginia                             | Since 2011 | [Release 3](https://www.marylandcomptroller.gov/content/dam/mdcomp/tax/legal-publications/administrative-releases/income-and-estate-tax/ar_it3.pdf)                                           |
| Michigan     | Illinois, Indiana, Kentucky, Minnesota, Ohio, Wisconsin               | Current    | [Michigan](https://michigan.gov/en/taxes/questions/iit/accordion/residency/are-my-wages-earned-in-another-state-taxable-in-michigan-if-i-am-a-michigan-resident-1)                            |
| Minnesota    | Michigan, North Dakota                                                | Current    | [Minnesota](https://www.revenue.state.mn.us/mndor-pp/6596?type=html)                                                                                                                          |
| Montana      | North Dakota                                                          | Current    | [Montana](https://mtrevenue.gov/taxes/wage-withholding/north-dakota-reciprocity-agreement)                                                                                                    |
| New Jersey   | Pennsylvania                                                          | 2025       | [GIT-3W](https://www.nj.gov/treasury/taxation/pdf/pubs/tgi-ee/git3w.pdf)                                                                                                                      |
| Ohio         | Indiana, Kentucky, Michigan, Pennsylvania, West Virginia              | Current    | [IT 4NR](https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/forms/employer_withholding/generic/wth_it4nr.pdf)                                                                              |
| Pennsylvania | Indiana, Maryland, New Jersey, Ohio, Virginia, West Virginia          | Current    | [Income tax guide](https://pa.gov/agencies/revenue/forms-and-publications/pa-personal-income-tax-guide/income-subject-withholding-estimated-payments-penalties-interest-other-additions.html) |
| Virginia     | DC, Kentucky, Maryland, Pennsylvania, West Virginia                   | Current    | [Virginia](https://www.tax.virginia.gov/reciprocity)                                                                                                                                          |
| Wisconsin    | Illinois, Indiana, Kentucky, Michigan                                 | 2026       | [Publication 121](https://www.revenue.wi.gov/DOR%20Publications/pb121.pdf), January 2026                                                                                                      |

We use the latest pages published for both 2026 and 2027.

What we assumed:

- **Someone lives in the state they work in** until they say. It's a marked guess, and one tap opens it.
- **All the work is done in one place.** Someone who works some days in each state owes the work state less.
- **Agreements have conditions** we don't ask about. Virginia's needs no home there and at most 183 days, Kentucky's with
  Virginia needs a daily commute, and Minnesota's needs going home at least once a month. The page says there are some.
- **States whose rules we don't have give a credit** for tax on work done somewhere else. For New York's tax on work done
  at home, only Connecticut, Massachusetts and New Jersey do, and the rest give none. We found no official page that says
  so for each of the others. Both are marked guesses.
- **A typed rate** stands for that state's whole tax before any credit, and the same rate applies to nonresidents.
- **Other household income** is earned at home, and only the home state taxes it. Stock sold right away is the same,
  apart from the discount on plan shares, which is pay.
- **A home in another state can only be entered for the first state,** not for one after a move or for an earlier job in
  another state. There we assume someone lived where they worked, and the page lists that guess.
- **When New York and a home state both tax work done at home with no credit,** the employer withholds only the
  higher of the two, so the rest is due at tax time.

## Corrections to the earlier version

| Rule                                                  | Before                                                                                            | Now                                             |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| California 2026 tables                                | 2025 tables raised 3%                                                                             | Published 2026 tables                           |
| California exemption credit phase-out                 | Too fast for single filers and too slow for joint filers. Used California income                  | $6 per person for each $2,500 of federal income |
| AMT on long-term gains                                | Gains lost some of their 15% room                                                                 | Room is based on regular taxable income         |
| Flat state rate typed by the person                   | Subtracted California's standard deduction, and withheld California's rate from bonuses and stock | Uses only the typed rate                        |
| California disability insurance on employer HSA money | In the yearly bill, not in paychecks                                                              | In both                                         |
| Two bonuses in different months                       | Both withheld from in the first one's month                                                       | Each in its own month                           |
| One-time cash                                         | Paid and withheld from in the bonus month                                                         | On its own dates                                |
| Roth IRA phase-out                                    | No minimum                                                                                        | $200 minimum until it reaches zero              |

## Not covered

Head of household and married filing separately, California's AMT, tax on interest and dividends beyond regular rates,
credits for children, rent and low incomes, Yonkers' tax, city and county taxes on pay other than New York City's (such as Philadelphia's, and Indiana's counties'),
states other than
California, New York, Massachusetts and those with no tax on pay (a typed rate applies to all taxable pay, with no
deduction or brackets), and small employee payroll taxes in Alaska
and Washington.
