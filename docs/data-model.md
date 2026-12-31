# Data model

How the app describes someone's pay. The input, the money flow, uploads and offer comparison all use this shape.

**What gets in:** a detail belongs here only if it changes the money flow and shows up in real pay packages.

## Three parts

| Part | What it holds | Rule |
|---|---|---|
| **Job** | One offer or current job: where, when and what it pays | Comparing offers means two jobs and one person |
| **Person** | What stays true whichever job they pick | Entered once |
| **Results** | Taxes, take-home cash, stock kept, the flow | Always calculated, never typed or saved |

"What if" controls, such as the share price slider, sit on top. They never change what the person entered.

## Job

- **Start date**, and whether it's an offer or a current job.
- **Places:** a list of states with the date each one starts. Usually one. If we don't have a state's tax rules, the
  person can enter its tax rate. In New York, it also holds whether they live in New York City, which has its own tax.
- **Share price** today, if known.
- **Company** whose price they looked up: name, ticker, market, and the last price found with its date. Only the app run
  locally can look one up, so the public site never fills this in. The share price is the one that counts.
- **Pieces of pay:** a list, so a job can have any number of each.

| Piece | Holds |
|---|---|
| Salary | Yearly amount and start date. A raise is another salary with a later date |
| Bonus | Percent of salary or dollars, and the month it's paid |
| One-time cash | Total and payment dates. Covers sign-on and relocation |
| Stock grant | Dollars or shares, grant price, start date, vesting schedule, how often it arrives and whether the first year's waits |
| Employer savings | 401(k) match rate and limit, with a second step if there is one, HSA contribution |
| Stock purchase plan | Discount, whether it looks back to the earlier price, and purchase months |
| Paycheck deductions | Amount and whether it comes out before tax, such as health insurance |

**A vesting schedule is a list of steps:** months after the start, and the percent that vests. It must add up to
100%. "Same amount each year" and "more later" are shortcuts that fill in the list. How many years a grant covers, from
1 to 6, and how much arrives in each are read from the list ([schedule.ts](../src/model/schedule.ts)), not saved beside it.

## Person

- **Tax situation:** filing status, age, other household income, and pay already earned elsewhere this year.
- **Choices:** 401(k) percent and type, after-tax 401(k), HSA, stock purchase percent, and what happens to shares when
  they vest or are bought through the plan. The job sets the limits, and the choice belongs to the person.
  Each 401(k) and HSA amount can be "max", the most the IRS allows that year.
- **Monthly spending**, if they want to see what's left over.

## Every value knows where it came from

| Source | Meaning |
|---|---|
| Typed | The person entered it |
| Document | Read from a paystub or offer letter, then confirmed by the person |
| Assumed | Our default, shown as a guess until they change it |

The sample on the home page is a separate job. Its values are never mixed into the person's own.

## Time

Every piece turns into dated payments. A month, a year of the job and a tax year are three ways to group the same list.

- **The home page shows years of the job,** each taxed as if it were one full calendar year. That keeps years and offers
  comparable, and it's labeled as an assumption.
- **A real tax year is a detail view.** It needs a start date and pay already earned this year.
- **On a work anniversary,** stock that vests belongs to the year just finished, and pay belongs to the new year.

## How it's stored

**Inputs → logic → outputs.** Only inputs are saved. Outputs are recalculated every time, so they can't go stale.

- **Where:** in the person's own browser (`localStorage`). No server, database or account.
- **What:** one small record holding the person, their jobs and a version number.
- **Version number:** when this shape changes, the app upgrades older saved records instead of losing them.
- **One place:** every screen reads and changes the same record. No screen keeps its own copy.
- **Clearing it:** a "Clear my data" button removes everything, for people on shared computers.

Browser storage isn't permanent. It stays on one device, and a browser may delete it after a period without visits. If
people want to keep their picture for longer, that's the reason to add a file download or an optional account.

## What we ask, and when

| Level | Details | If they don't say |
|---|---|---|
| **Quick picture** | Salary, state, bonus, stock amount. In New York, whether they live in the city | No bonus and no stock. In New York, that they live in the city. Salary and state are required |
| **When they add stock** | Years it covers, how much arrives each year, dollars or shares | Same amount each year for 4 years, every 3 months, first vest after 1 year. A 1-year grant has no wait |
| **Month by month** | The month a bonus is paid, how often stock arrives, whether the first year's waits | March, every 3 months, and it waits until the first year ends |
| **More detail** | One-time cash, 401(k), HSA, filing status, purchase plan, spending, more grants | Single, no savings, some shares sold to cover tax |
| **Exact dates** | Start date, move dates, grant prices, pay earned elsewhere | A full year in one state, with today's share price |

## Tested on eight made-up packages

Each was written in this shape and turned into dated payments, before tax.

| Package | Fits? | What it showed |
|---|---|---|
| Salary only, Texas | Yes | The smallest complete picture is two answers. A salary alone shows one without state tax |
| Standard: salary, bonus, $200,000 over 4 years with a 1-year wait | Yes | Year 1 of the job has $50,000 in stock. The first tax year has none, and the second has $87,500 |
| More stock later, sign-on paid over 2 years | Yes | One-time cash needs a list of dates. Vesting can change from yearly to twice a year |
| More stock up front, no wait | Yes | Year 1 pays $120,000 in stock and year 4 pays $30,000, so one "typical year" would mislead |
| Current job with two grants | Yes | Each grant needs its own start and price, and they overlap |
| Starts September 1 after another job | Yes, after a change | Added "pay already earned elsewhere", which affects tax brackets and yearly limits |
| Moves from California to Washington in July | Yes, after a change | State moved from the person to the job, as a dated list. It also lets two offers be in different states |
| 1,800 shares over 3 years, no dollar amount | Yes | Shares alone are enough if we have a share price, and grants aren't always 4 years |

The table covers what the shape can describe. The tax on each package is checked by hand in
[jobYears.test.ts](../src/math/jobYears.test.ts).

## Left out for now

Startup stock options, hourly and contract pay, commission, and stock that depends on performance targets.
