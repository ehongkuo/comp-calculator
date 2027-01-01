# Money flow

Where one job's money goes, as a diagram on larger screens and bars on phones.

```tsx
<MoneyFlow person={person} job={job} />;
```

It works out everything from those two, and saves nothing. When something needed is missing, it says what instead of
showing numbers. On someone's own page a missing state is different: see the rules. A job with the id `SAMPLE_JOB_ID` is labeled as a sample, and has no controls or list of guesses.

Pass `edit` to open questions from it. Then tapping a part or a guess tells the screen what to ask, instead of only
explaining it.

| File                                      | Does                                                                                          |
| ----------------------------------------- | --------------------------------------------------------------------------------------------- |
| `flow.ts`                                 | Turns each year of the job into parts and links, traces a part, and rounds the amounts        |
| `months.ts`                               | The 12 months: their names, a normal one, which bring more, and how they add up               |
| `monthView.ts`, `monthsDiffer.ts`         | What only that view needs, loaded once the page is idle, and what decides whether to offer it |
| `MonthColumns.tsx`                        | The 12 months as columns, and as a table                                                      |
| `story.ts`                                | The headline: what they'd keep of more pay, or what the last thing they added did             |
| `layout.ts`                               | Places the parts and ribbons of the diagram                                                   |
| `words.ts`                                | What it says: names, guesses and what's missing                                               |
| `notes.ts`                                | What "How we worked this out" says, loaded when it's opened                                   |
| `explain.ts`, `useExplain.ts`             | What each part is, loaded when one is chosen or the questions load                            |
| `MoneyFlow.tsx`                           | The whole view                                                                                |
| `Totals.tsx`                              | Total pay, taxes and take-home, above the flow                                                |
| `Diagram.tsx`, `Bars.tsx`, `Controls.tsx` | Its pieces                                                                                    |
| `Cells.tsx`, `cells.ts`                   | The bars on phones, and what each one opens to                                                |
| `YearDates.tsx`                           | The real dates a year covers, any move in it, and when a stock grant ends                     |
| `moves.ts`                                | Every move after the job starts, leaving out one to where they already are                    |
| `GuessList.tsx`                           | What we assumed, as buttons that open the question behind each guess                          |
| `LaterSection.tsx`                        | A section whose contents load when it's opened, so the first load stays small                 |
| `RatesSection.tsx`                        | The one with the rates                                                                        |
| `Rates.tsx`, `rateWords.ts`               | The rates that made up each tax, with links to the official pages                             |
| `sample.ts`                               | The made-up job shown before someone enters their own                                         |

## Rules

- **An average month** is the year divided by 12. **Each month** shows one of 12 real ones, with what an employer
  withholds in it instead of a twelfth of the year's tax. The gap to the year's final tax is what's owed or comes back
  at tax time, so the 12 months and that amount add up to the year. It's offered only when the months differ.
- **A month's name:** without a start date, the job starts in January. When it starts partway through a month, each
  month goes by the one it ends in. Stock on an anniversary counts in the month just finished.

- **One source.** The diagram, bars and table all read the same `Flow` and the same rounded `amounts`.
- **Money in equals money out** at every part, before and after rounding. The tests check this across thousands of
  made-up packages.
- **A move:** `places` on each year lists every state that taxes it. California, New York
  and Massachusetts can still tax stock after someone leaves.
- **A home in another state** (`twoStates` on each year) isn't a move. `places` lists both states, or only the home one when
  an agreement leaves the tax to it.
- **When a move makes a date matter** (`datesMatter`), the bonus and stock dates we assume show with the other
  assumptions. Tapping one opens its question, and the answer decides which state taxes that pay in every year. They also
  show month by month, where they decide what a month brings.
- **A calendar year** comes first in the list when someone earned pay at another job in the year this one starts. It's a
  real January to December with that year's own tax rules, and says "All of 2026". Adding that pay opens it.
  When our March guess leaves the bonus out of it, the page says so and asks.
- **Payroll taxes** name only the states in `payrollStates`. A state someone left can still tax their stock, but takes
  nothing from paychecks.
- **An employer match** goes straight from what comes in to the 401(k). It never touches cash pay. It can still
  leave more take-home cash: it shares a yearly limit with after-tax savings, so a large match can cut those, and what's
  cut stays as cash. The page says so when it happens.
- **Stock plan shares** ("Shares you bought") are paid for from cash pay and the discount. Sold right away, only the
  discount comes in, and it joins cash pay. The share price holds still during each purchase period, so a lower price
  buys more shares with the same money.
- **Total pay** counts a match and a stock plan's discount once each, as they come in. Shares someone paid for aren't pay,
  and neither is money from savings.
- **New York City's tax** is its own part. When living there is a guess, `cityChanges` lists every amount it changes.
- **When a stock grant ends before the last year shown,** the line under the switches says after which year. It reads the
  years at today's price, so trying another price never changes it.
- **The three totals** use the same amounts as the flow, for the same year, period and share price.
- **Before there's a state, or its rate,** the numbers leave state tax out and say so. Nothing stands in for it.
- **"Your next $1,000"** is that much more cash, run through the same math, for the chosen year and share price.
  In the year of a move it isn't shown, since it would depend on which side of the move the money is paid.
- **"Tax rates and official sources"** sits before the table of amounts. The math writes its lines as it works out each
  tax, so they add up to it. A new rate needs its official page in `src/math/officialSources.ts`.
- **With five kinds of pay coming in, the headline is shorter.** "Your next $1,000" leaves out the overall percent, and
  what an answer did to take-home isn't repeated beside that amount.
- **When selling shares doesn't cover the tax on them,** the headline says how much comes out of take-home cash. It never
  says "due" or "owed", because the year can still end in a refund.
- **When a share price moves cash the other way from stock,** the headline says it's tax. Shares sold for
  tax often don't cover all of it, so cash pays less when the price falls. A single rounding step gets no reason.
- **Under a tax rate, each amount that came off is on its own,** so the 401(k) isn't taken for part of the deduction. The
  amounts add up to the dollar.
- **One "estimate" mark covers a total's parts.** `estimates` in `words.ts` decides where they go.
- **The three totals carry the mark for taxes,** so the flow below them doesn't repeat it.
- **"Stock you keep" and the headline** always show the same amount. Cash from shares sold is in take-home.
- **On phones, what's in an open cell adds up to its amount.** Taxes are split by what paid them, cash or shares sold,
  since either can cover tax on the other.
- **Wide screens can switch to bars.** The choice isn't saved.
- **The switches stay at the top** beside the page's title, where the window is wide and tall enough.
- **Rounding:** to $10 a month or $100 a year. The 12 months are each rounded, and what's owed at tax time takes the
  difference, so the three amounts shown add up exactly. A part or the taxes subtotal can be off by less than one step, so the
  total is exact.
  Pay and savings the share price can't change are rounded first, so they hold still when the price moves.
- **The scale** fits the largest year at the highest share price tried so far, starting from today's. It holds still
  when the price falls, and only changes when the price passes that highest point. A new grant or a newly typed price starts it over.
  Month by month also leaves room for the grant price, so a lower price does the same whether it's typed or tried.
- **To see hard cases,** run `npm run dev` and open `/tests/browser/money-flow.html#everything`. The others are listed in
  `tests/browser/money-flow.tsx`.
