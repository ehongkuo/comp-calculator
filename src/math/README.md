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

`fromPay` describes a **year of the job**, counted from its start date and taxed like a full calendar year.
`fromPayTaxYear(person, job, 2027)` describes a **real tax year** instead. It needs a start date. It counts only pay from
that day on, plus pay earned elsewhere that year. Both return the same thing.

Both return problems instead of numbers when something needed is missing, including a tax rate for a state
whose rules we don't have. Otherwise it
lists what it assumed, so screens can label it, and `places`, the states that tax the year.

`fromPay` uses **2027** tax rules (`TAX_YEAR`). California hasn't published its 2027 tables, so for California it also
lists the income tax as an estimate, and the withholding rate when there's a bonus, one-time cash or stock.
Massachusetts' 2027 figures are a draft, so its income tax is listed as an estimate too.

| File                                        | Does                                                                   |
| ------------------------------------------- | ---------------------------------------------------------------------- |
| `fromPay.ts`                                | Turns the [data model](../../docs/data-model.md) into the math's input |
| `compensation.ts`                           | One year of pay, start to finish                                       |
| `taxEngine.ts`                              | Yearly taxes, limits and brackets                                      |
| `newYork.ts`, `massachusetts.ts`            | Those states' and New York City's own rules                            |
| `stateEstimates.ts`                         | State tax estimates for 39 more places. Switched off for now           |
| `brackets.ts`                               | Tax from a list of brackets                                            |
| `places.ts`                                 | Which state taxes which pay, in a year with a move or after one        |
| `payrollCalendar.ts`                        | Paychecks and the tax withheld from each                               |
| `equity.ts`, `equitySchedule.ts`, `espp.ts` | Stock grants and stock purchase plans                                  |
| `taxSources.ts`                             | Splits the tax bill across salary, bonus and stock                     |
| `paystub.ts`                                | What confirmed paystubs say about later paychecks. Doesn't read files  |

Each test sits beside its file, as `name.test.ts`. `jobYears.test.ts` has the data model's eight packages, by hand.
`stateMoves.test.ts` has moves between California, New York and Massachusetts.

## Rules and sources

Federal rules cover tax years **2026** and **2027**. California's cover **2026**, plus its 2027 disability insurance
rate and paycheck withholding schedule. Each has a hand-worked example in the tests. A federal rule with one source works
the same in both years.

| Rule                                                                                 | Source                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Federal brackets, standard deduction, gains rates, AMT amounts, health FSA, transit  | 2026: [Rev. Proc. 2025-32](https://www.irs.gov/irb/2025-45_IRB). 2027: [Rev. Proc. 2026-35](https://www.irs.gov/irb/2026-48_irb)                                                                                                            |
| AMT on long-term gains                                                               | [26 USC 55(b)(3)](https://www.law.cornell.edu/uscode/text/26/55)                                                                                                                                                                            |
| State and local tax deduction limit                                                  | 2026: [Publication 505](https://www.irs.gov/publications/p505). 2027: 1% more, by [26 USC 164(b)(7)](https://www.law.cornell.edu/uscode/text/26/164)                                                                                        |
| Itemized deduction limit in the top bracket                                          | [26 USC 68](https://www.law.cornell.edu/uscode/text/26/68)                                                                                                                                                                                  |
| 401(k), after-tax 401(k), catch-up and IRA limits, Roth IRA income range             | 2026: [Notice 2025-67](https://www.irs.gov/pub/irs-drop/n-25-67.pdf). 2027: [Notice 2026-66](https://www.irs.gov/irb/2026-48_irb)                                                                                                           |
| Roth IRA phase-out rounding                                                          | [Publication 590-A](https://www.irs.gov/publications/p590a)                                                                                                                                                                                 |
| Taxable part of a Roth conversion                                                    | [Form 8606 instructions](https://www.irs.gov/instructions/i8606)                                                                                                                                                                            |
| HSA limits                                                                           | 2026: [Rev. Proc. 2025-19](https://www.irs.gov/pub/irs-drop/rp-25-19.pdf). 2027: [Rev. Proc. 2026-24](https://www.irs.gov/irb/2026-25_irb)                                                                                                  |
| Dependent care                                                                       | [26 USC 129](https://www.law.cornell.edu/uscode/text/26/129), [FTB conformity summary](https://www.ftb.ca.gov/about-ftb/data-reports-plans/Summary-of-Federal-Income-Tax-Changes/index.html)                                                |
| Social Security wage limit                                                           | [SSA](https://www.ssa.gov/oact/cola/cbb.html). 2027: [Federal Register notice](https://www.federalregister.gov/documents/full_text/text/2026/10/26/2026-21796.txt)                                                                          |
| Medicare, extra Medicare                                                             | [Topic 751](https://www.irs.gov/taxtopics/tc751), [Topic 560](https://www.irs.gov/taxtopics/tc560)                                                                                                                                          |
| Net investment income tax                                                            | [Topic 559](https://www.irs.gov/taxtopics/tc559)                                                                                                                                                                                            |
| Withholding on paychecks                                                             | [Publication 15-T](https://www.irs.gov/publications/p15t)                                                                                                                                                                                   |
| Withholding on bonuses and stock                                                     | [Publication 15](https://www.irs.gov/publications/p15), [EDD DE 44](https://edd.ca.gov/siteassets/files/pdf_pub_ctr/de44.pdf)                                                                                                               |
| Stock purchase plan sales and the $25,000 limit                                      | [Publication 525](https://www.irs.gov/publications/p525), [26 USC 423](https://www.law.cornell.edu/uscode/text/26/423)                                                                                                                      |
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
  It grows after 2027. The rate withheld from bonuses and stock stays at 2026's 10.23%, not confirmed for 2027.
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
  brackets. The page only shows 2027. A screen that shows 2026 gets `newYorkWithholdingFrom2027` to label it.
- **Someone in New York lives in New York City** until they say. It's a marked guess.
- **New York withholding** claims no exemptions. In Massachusetts each person claims themselves, and a spouse with no pay.
- **On the federal return,** New York disability and Massachusetts leave contributions count as state tax. New York family
  leave doesn't.
- **After the law runs out,** New York's brackets stay the same. Massachusetts' threshold grows from 2027.

## State tax estimates

For the 39 places whose full rules we don't have, `stateEstimates.ts` has one table of brackets, deductions, exemptions
and credits. **It's switched off:** those places still ask for a rate until the page can say the tax is an estimate. To
switch it on, set `ESTIMATE_STATES` to `true` in `fromPay.ts`. To try it, pass `true` as the last argument of `fromPay`.

- **It's always flagged.** `fromPay` lists `stateTaxEstimated`. `STATE_ESTIMATES[code]` has the year, source and how sure
  we are, the main city whose tax isn't counted, and whether a typical county's is.
- **A rate the person types replaces it,** even 0%.
- **The same figures serve every year.** When they come from two years, `year` is the older one.
- **Federal tax comes first in Alabama and Oregon,** which take it off their own income. We use the federal tax of someone
  with no state tax to deduct. That's exact unless they itemize, and then it's off by less than $100.
- **Counties:** every county in Maryland and Indiana taxes income. We add 3.2% in Maryland, where most charge 3% to 3.2%,
  and Indiana's middle rate, 1.95%.
- **Withholding is simplified.** Each paycheck has its part of the tax on a year of paychecks like it. A bonus or vest has
  what it adds to that. So what's withheld matches the tax due in a plain year. Real employers often use a flat rate.
- **After a move,** the state taxes only what arrived while they lived there, like a state with a typed rate.

The figures were gathered on December 22, 2026. "Checked" says whether the main ones were read on the state's own site.

| Place and source                                                                                                                        | Tax year                         | Checked             | Sure   |
| --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ------------------- | ------ |
| [Alabama](https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25stddeduction40nr.pdf)                                            | 2026                             | Partly              | Medium |
| [Arizona](https://www.azleg.gov/legtext/57leg/2R/laws/0140.pdf)                                                                         | 2026 law                         | Yes                 | Medium |
| [Arkansas](https://help.nfc.usda.gov/bulletins/2026/1781190112.htm)                                                                     | 2026                             | Older version       | Medium |
| [Colorado](https://tax.colorado.gov/sites/default/files/2026-11/DR_1098_2027.pdf)                                                       | 2027                             | Yes                 | Medium |
| [Connecticut](https://portal.ct.gov/-/media/drs/forms/2026/wth/tpg-211_1226.pdf)                                                        | 2027                             | Yes                 | High   |
| [Delaware](https://revenue.delaware.gov/software-developer/tax-rate-changes/)                                                           | 2014 and later                   | Yes                 | High   |
| [District of Columbia](https://otr.cfo.dc.gov/page/dc-individual-and-fiduciary-income-tax-rates)                                        | 2026                             | Yes                 | High   |
| [Georgia](https://dor.georgia.gov/document/document/2026-employers-tax-guide-updated-september-2026/download)                           | 2026                             | Yes                 | High   |
| [Hawaii](https://files.hawaii.gov/tax/news/announce/ann26-06.pdf)                                                                       | 2027                             | Yes                 | High   |
| [Idaho](https://tax.idaho.gov/wp-content/uploads/pubs/EPB00745/EPB00745_07-23-2026.pdf)                                                 | 2026-2027 mix                    | Partly              | Medium |
| [Illinois](https://tax.illinois.gov/forms/withholding/currentyear/il-700-t-withholding-guide-tables.html)                               | 2027                             | Yes                 | High   |
| [Indiana](https://www.in.gov/dA/92797e5a5f/dn01.pdf)                                                                                    | 2027                             | Yes                 | High   |
| [Iowa](https://revenue.iowa.gov/media/61/download)                                                                                      | 2027                             | Yes                 | High   |
| [Kansas](https://www.ksrevenue.gov/pdf/ip26.pdf)                                                                                        | 2026                             | Yes                 | High   |
| [Kentucky](https://revenue.ky.gov/News/Pages/Kentucky-DOR-Announces-2027-Standard-Deduction.aspx)                                       | 2027                             | Partly              | High   |
| [Louisiana](https://dam.ldr.la.gov/taxforms/1306-1-26.pdf)                                                                              | 2026                             | In a search summary | Medium |
| [Maine](https://legislature.maine.gov/statutes/36/title36sec5124-C.html)                                                                | 2026 brackets, 2027 deduction    | Partly              | Medium |
| [Maryland](https://www.marylandcomptroller.gov/content/dam/mdcomp/tax/forms/2027/mw507.pdf)                                             | 2027 deduction, 2026 brackets    | Partly              | Medium |
| [Michigan](https://www.michigan.gov/taxes/business-taxes/withholding/calendar-year-tax-information)                                     | 2027                             | In a search summary | High   |
| [Minnesota](https://www.revenue.state.mn.us/sites/default/files/2026-12/inflation-adjusted-amounts-2027.pdf)                            | 2027                             | Yes                 | High   |
| [Mississippi](https://www.dor.ms.gov/node/14)                                                                                           | 2027 rate, 2026 deductions       | In a search summary | Medium |
| [Missouri](https://dor.mo.gov/forms/4282_2027.pdf)                                                                                      | 2027                             | Yes                 | High   |
| [Montana](https://revenue.mt.gov/news/recent-news/HB-337)                                                                               | 2027                             | Yes                 | High   |
| [Nebraska](https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/drafts/f_1040n-es.pdf)                                        | 2027 draft                       | State draft         | High   |
| [New Jersey](https://www.nj.gov/treasury/taxation/pdf/current/njtaxratesch.pdf)                                                         | 2020 and later                   | Yes                 | High   |
| [New Mexico](https://taxfoundation.org/data/all/state/state-income-tax-rates-2026/)                                                     | 2026                             | Brackets only       | Medium |
| [North Carolina](https://www.ncdor.gov/income-tax-withholding-tables-and-instructions-employers/open)                                   | 2027                             | Yes                 | High   |
| [North Dakota](https://www.tax.nd.gov/sites/www/files/documents/forms/individual/2025-iit/28709-form-nd-1es-2026.pdf)                   | 2026 brackets, 2027 deduction    | Yes                 | High   |
| [Ohio](https://codes.ohio.gov/ohio-revised-code/section-5747.02)                                                                        | 2026                             | Yes                 | High   |
| [Oklahoma](https://oklahoma.gov/content/dam/ok/en/tax/documents/resources/publications/businesses/withholding-tables/WHTables-2027.pdf) | 2027                             | Yes                 | High   |
| [Oregon](https://www.oregon.gov/dor/forms/FormsPubs/withholding-tax-formulas_206-436_2026.pdf)                                          | 2026                             | Yes                 | Medium |
| [Pennsylvania](https://www.pa.gov/en/agencies/revenue/resources/tax-rates.html)                                                         | current                          | Yes                 | High   |
| [Rhode Island](https://tax.ri.gov/sites/g/files/xkgbur541/files/2026-11/ADV_2026_24_Inflation_Adjustments.pdf)                          | 2027                             | Yes                 | High   |
| [South Carolina](https://dor.sc.gov/sites/dor/files/policies/IL26-20.pdf)                                                               | 2026                             | Yes                 | High   |
| [Utah](https://le.utah.gov/xcode/Title59/Chapter10/C59-10-S1018_2026050620260506.pdf)                                                   | 2026 credit line, 2027 deduction | Partly              | Medium |
| [Vermont](https://help.nfc.usda.gov/bulletins/2026/1780320782.htm)                                                                      | 2026                             | No                  | Medium |
| [Virginia](https://www.tax.virginia.gov/sites/default/files/taxforms/individual-income-tax/2026/income-tax-table-2026.pdf)              | 2027 deduction, 2026 rates       | Yes                 | High   |
| [West Virginia](https://code.wvlegislature.gov/11-21-4J/)                                                                               | 2026                             | Yes                 | High   |
| [Wisconsin](https://www.revenue.wi.gov/Pages/FAQS/pcs-taxrates.aspx)                                                                    | 2026                             | Yes                 | High   |

Pennsylvania also taxes 401(k) money going in: [compensation guide](https://www.pa.gov/agencies/revenue/forms-and-publications/pa-personal-income-tax-guide/gross-compensation).

**Extra rules** are in when leaving them out would be wrong by more than $300 at a salary from $50,000 to $300,000. These
are left out:

| Left out                                       | Most it's wrong by, $50,000 to $300,000 | Past that                                               |
| ---------------------------------------------- | --------------------------------------- | ------------------------------------------------------- |
| Illinois: no exemption at high incomes         | $150 too low, from $250,000 single      | $299 for a couple, from $500,000                        |
| Minnesota: a smaller deduction at high incomes | $141 too low                            | $1,245 single, or $2,490 for a couple                   |
| Missouri: part of the federal tax comes off    | $91 too high                            | Nothing                                                 |
| Ohio: exemptions change with income            | $14 too high                            | $52 too low single, or $105 for a couple, from $500,000 |

Arkansas takes back $287 of its lower rates past $94,700. That's a band in its table, so it needs no rule.

**Employee payroll taxes** are in when they're over about $300 a year on $150,000: Colorado, Connecticut, Delaware, Hawaii,
Maine, Maryland, Minnesota, New Jersey, Oregon and Rhode Island. Each has its own source in the file. We use the most an
employer can take. Pennsylvania's 0.07%, $105, is left out. Delaware's and Rhode Island's are 2026's.

**Known gaps:**

- **Colorado's 2027 rates are being challenged in court.** They're new, from Amendment 87. The old flat rate could return.
- **Vermont has no state source.** Its figures were worked back from a US Department of Agriculture payroll bulletin.
- **Arkansas and New Mexico** rest on that kind of bulletin and on the Tax Foundation. We didn't find the state's own page.
- **Idaho** may be about $255 too low, or $510 for a couple. Its untaxed first $4,811 is 2025's.
- **Oregon's transit tax** is 0.1%. We found no 2027 notice.
- **New Jersey** seems to tax HSA money and health premiums. We found no clear state page, so we don't. On $9,000 of HSA
  money that's up to $573 too low.
- **Cities aren't counted.** In Philadelphia, that's more than the state's own tax.
- **Gains on shares are taxed like pay,** though some states tax them less.
- **Two earners** can owe less than we show in some states, such as Arkansas, Delaware and Missouri.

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

- **Time is counted in months, not workdays.** In a year of the job, a move partway through a month counts from the next one.
- **Stock** is earned evenly from its grant to its vest, and a **stock plan discount** over the offering.
- **A bonus** is earned over the 12 months before it's paid. With no month given, that's March.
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
  We don't know what that employer withheld, so `taxBalance` includes the tax on that pay.
- **The first bonus** covers only the months worked before it.
- **Yearly amounts,** such as HSA savings and deductions, are cut to the months worked.

**Adding a state's rules:** its yearly tax goes in `stateYear` and its withholding in `supplementalStateRate`
(`taxEngine.ts`), its paychecks in `withholdIncomeTax` (`payrollCalendar.ts`), and whether it taxes pay after someone
leaves in `places.ts`. Payroll contributions go in `contributions`, credits in `withCredits` (`taxEngine.ts`), and the
state joins `withRules` in `fromPay.ts`.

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
credits for children, rent and low incomes, Yonkers' tax, living in one state while working in another, states other than
California, New York, Massachusetts and those with no tax on pay (a typed rate applies to all taxable pay, with no
deduction or brackets, and [estimates](#state-tax-estimates) are switched off), and small employee payroll taxes in Alaska
and Washington.
