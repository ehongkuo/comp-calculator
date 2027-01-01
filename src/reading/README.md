# Reading a paystub or offer letter

Optional, and off the main path. Someone picks a PDF or pastes its text, ticks each value that's right, and only those
are saved, marked as from a `document`.

| File          | Does                                                                                   |
| ------------- | -------------------------------------------------------------------------------------- |
| `ReadPay.tsx` | The link on the home page. All that's in the first load                                |
| `Reader.tsx`  | The panel: choose or paste, then check each value                                      |
| `pdf.ts`      | A PDF's text as lines, using [PDF.js](https://mozilla.github.io/pdf.js/) in a worker   |
| `lines.ts`    | Lines, the words and numbers in one, and sentences                                     |
| `table.ts`    | A paystub's tables, and which column each amount is in                                 |
| `paystub.ts`  | What a paystub says. Savings come from the paystub math in `src/math/paystub.ts`       |
| `offer.ts`    | What an offer letter says                                                              |
| `grant.ts`    | Whether a grant is plainly four years, needs its years asked, or has a doubtful amount |
| `extras.ts`   | A letter's start date, 401(k) match and stock purchase plan discount                   |
| `aside.ts`    | Sentences about the letter, the job or places, which change nothing said before them   |
| `later.ts`    | Later sentences that put a salary, bonus, sign-on or grant in doubt, or correct it     |
| `standing.ts` | Whether the document can be gone by: real, still on, settled and about this person     |
| `places.ts`   | Which states some words name                                                           |
| `money.ts`    | Signs of money that isn't US dollars                                                   |
| `only.ts`     | Whether text is made only of known words, in one pass                                  |
| `readAway.ts` | Runs the reading in a worker (`read.worker.ts`), and stops it after 5 seconds          |
| `year.ts`     | Signs that a year of pay isn't 12 plain months                                         |
| `found.ts`    | Settles on one value for each thing, clear or to check, or a reason to leave it blank  |
| `confirm.ts`  | Puts confirmed values in the record                                                    |

## Rules

- **Nothing leaves the browser.** The reader loads when "Choose a PDF" is pressed, before there's a file. A browser test
  reads one with the network off.
- **Nothing is kept but what's ticked.** The file and its text live in the open panel and go when it closes.
- **Nothing starts ticked,** and each value shows the document's own words and any sum we did.
- **Every value is clear, to check or blank.** It's clear when every word around it is one we know. One likely amount
  with a condition, a rough figure or unknown wording after it is marked "Check this", with the line that caused the
  doubt. Two answers, "up to", an unclear column or an amount that may not be theirs leaves it blank and says why.
- **The aim is that no wrong or doubtful value is offered as clear.** `levels.test.ts` holds that on a fixed set of
  made-up documents in `levels.json`, and that at least 90% of plainly stated values are clear. A miss blocks a merge. A
  letter worded in a new way can still slip through, so add it to the set when it does.
- **A condition counts wherever it's said.** "Subject to board approval" marks a grant in the same sentence or another.
- **A grant that isn't plainly four years is asked about.** That includes one with no length given. Its label ends in the
  same box for the years as the stock section has, and nothing is filled in for them.
  Typing the years ticks it. It starts even, and they can change that later. When something puts the
  amount in doubt, it's also marked "Check this".
- **A stock purchase plan isn't a grant.** A sentence made only of words we know about a plan, where any stock is stock
  they buy, says nothing of the grant. "The shares" could be the grant's, so that sentence can still put it in doubt. So
  can one that could be about both, or either, such as "Both are subject to approval."
- **Only wording we know counts.** An amount in a letter is clear when every word around it is on our lists, and a paystub
  line when its label is. A list of wording to refuse always misses some.
- **A salary or a savings rate comes only from a full, ordinary paycheck:** regular pay, a whole pay period and nothing
  else earned. Money from the employer is never counted as the person's.
- **A paycheck is never mixed up with the year so far.** An amount whose column isn't certain isn't used.
- **Nothing in a document can freeze the page.** The words are read in a worker that's stopped if it's slow. Don't write
  `(a|b)*$` in a pattern when two pieces could match the same text: use `isOnly`.
- **A document is only ever text.** It's never run, followed or shown as HTML. Size, pages, text and time are capped.
- **Scans and photos aren't read.** We say so, and offer pasting or typing.

- **The rest of the letter has to agree.** A start date, match or purchase plan counts only when every other sentence about it
  is made of words we know change nothing. Anything else about it, wherever it is, marks it "Check this".
- **A slash date needs settling.** 06/07 is used only when another date or its weekday shows which way round it goes.
- **What a letter can't know is asked.** Shares need a price, and a stock purchase plan needs what the person puts in.
  Both are saved as typed.

## Adding a layout

Add a made-up sample to `samples.test.ts` first, with what it truly says. One wording goes in `wordings.test.ts`. Never use a real document, even with the names changed.
