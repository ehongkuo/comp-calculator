# Baseline

Measured January 1, 2027, on commit `c40a54d` of pull request 106, with `sonnet` visitors and `opus` judges.

**88.1 out of 100.** One run of five visitors, scored 88 and 89 by two judges. The same judges gave `main` before it
(`7da0592`) 85 and 86. The last baseline was 77.5, on `b12b385`, from other judges, so the two can't be compared closely.

| Score | Average of 20 |
|---|---|
| Understands it | 17.5 |
| Gets value fast | 19.5 |
| Next question answered | 16 |
| Wants to explore | 17.5 |

## Three biggest problems

1. **Several take-home figures compete.** The headline is an average that no real paycheck may match. The newcomer had to
   work out which of three was the real one, and the visitor in a hurry ended on a $9,760 average.
2. **What the stock is worth in a month is below the first screen.** The visitor with an offer had to pick December and
   scroll to find it.
3. **The promise about privacy goes away once a salary is typed.** One line at the very bottom is left. The doubter
   noticed.

The hard limits also record a miss: 39 of the 51 places in the list still show no result until a tax rate is entered. No
visitor lives in one of them now.

## How much scores vary

Measured before New York was added, on commit `e746df9`: three identical runs, 15 visits, scored 8 times by 6 judges.
They averaged 70. New York then gave the newcomer no result at all.

| Compared | Difference |
|---|---|
| Two identical runs, scored side by side by one judge | 0 and 1 points. Both judges said "same" |
| The same visits, scored by different judges | Up to 7 points |
| Any two scores of the same app | Up to 8 points |

So only a side-by-side comparison means much. One of the two judges noticed that some screenshots were identical files,
which made "same" an easier answer. Two pairs is also a small sample, so the limit for a drop is 4 points, not 1.

## Proof that it can tell good from bad

**Clearly worse versions,** also measured before New York was added. Each row is one blind judge. The current app won
all four. The first run of each shared the same five visits to the current app, so the rows hold 15 visits to it, not 20.

| Worse version | Current app | Worse version | Gap |
|---|---|---|---|
| Old app, first run | 69 | 55 | 14 |
| Old app, second run | 70 | 51 | 19 |
| Planted problems, first run | 73 | 60 | 13 |
| Planted problems, second run | 74 | 60 | 14 |

The planted copy had a vague heading, an unlabeled sample (now unclear opening questions), jargon on the buttons and the result below the first screen.
Its math is the same.

**One small problem,** in a separate check on `b12b385` with two judges. The copy only hid the "What else do you get?"
buttons under "More options".

| Main | Copy | Judges who preferred main |
|---|---|---|
| 77.5 | 76.9 | Both |

The rule caught it, because both judges preferred main. The scores alone wouldn't have. **For small problems, the judges'
preference does the work.**

## What it can't show

- **How often it blocks a harmless change.** Two judges could both prefer one of two identical versions by chance. That
  hasn't been measured beyond the two identical pairs above, which each had one judge, and both said "same".
- **Real people.** AI visitors can show confusion and missing value. They can't prove anyone gets hooked, and they're
  probably more patient than people are.
- **Small problems in general.** Only one has been tried.
- **Much from "wants to explore" alone.** It gave the planted copy and the current app 14 each in one run.
- **That everyone stayed blind.** Visitors and judges are told what not to open, but nothing stops them.
