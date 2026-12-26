# Money flow

Where one job's money goes, as a diagram on larger screens and bars on phones.

```tsx
<MoneyFlow person={person} job={job} />;
```

It works out everything from those two, and saves nothing. When something needed is missing, it says what instead of
showing numbers. A job with the id `SAMPLE_JOB_ID` is labeled as a sample, and has no controls or list of guesses.

Pass `edit` to open questions from it. Then tapping a part or a guess tells the screen what to ask, instead of only
explaining it.

| File                                      | Does                                                                                   |
| ----------------------------------------- | -------------------------------------------------------------------------------------- |
| `flow.ts`                                 | Turns each year of the job into parts and links, traces a part, and rounds the amounts |
| `layout.ts`                               | Places the parts and ribbons of the diagram                                            |
| `words.ts`                                | Everything it says: explanations, guesses, notes and what's missing                    |
| `MoneyFlow.tsx`                           | The whole view                                                                         |
| `Diagram.tsx`, `Bars.tsx`, `Controls.tsx` | Its pieces                                                                             |
| `GuessList.tsx`                           | What we assumed, as buttons that open the question behind each guess                   |
| `sample.ts`                               | The made-up job shown before someone enters their own                                  |

## Rules

- **One source.** The diagram, bars and table all read the same `Flow` and the same rounded `amounts`.
- **Money in equals money out** at every part, before and after rounding. The tests check this across thousands of
  made-up packages.
- **A move:** `places` on each year lists every state that taxes it. California, New York
  and Massachusetts can still tax stock after someone leaves.
- **An employer match** goes straight from what comes in to the 401(k). It never touches cash pay. It can still
  leave more take-home cash: it shares a yearly limit with after-tax savings, so a large match can cut those, and what's
  cut stays as cash. The page says so when it happens.
- **Stock plan shares** ("Shares you bought") are paid for from cash pay and the discount. Sold right away, only the discount comes in, and it
  joins cash pay. The share price holds still during each purchase period, so a lower price buys more shares with the same
  money.
- **New York City's tax** is its own part. When living there is a guess, `cityChanges` lists every amount it changes.
- **Rounding:** to $10 a month or $100 a year. A part can be off by less than one step, so the total is exact.
- **The scale** fits the largest year at the highest share price tried so far, starting from today's. It holds still
  when the price falls, and only changes when the price passes that highest point.
- **To see hard cases,** run `npm run dev` and open `/tests/browser/money-flow.html#everything`. The others are listed in
  `tests/browser/money-flow.tsx`.
