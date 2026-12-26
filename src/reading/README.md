# Reading a paystub or offer letter

Optional, and off the main path. Someone picks a PDF or pastes its text, ticks each value that's right, and only those
are saved, marked as from a `document`.

| File          | Does                                                                                 |
| ------------- | ------------------------------------------------------------------------------------ |
| `ReadPay.tsx` | The link on the home page. All that's in the first load                              |
| `Reader.tsx`  | The panel: choose or paste, then check each value                                    |
| `pdf.ts`      | A PDF's text as lines, using [PDF.js](https://mozilla.github.io/pdf.js/) in a worker |
| `lines.ts`    | Lines, the words and numbers in one, and sentences                                   |
| `table.ts`    | A paystub's tables, and which column each amount is in                               |
| `paystub.ts`  | What a paystub says. Savings come from the paystub math in `src/math/paystub.ts`     |
| `offer.ts`    | What an offer letter says                                                            |
| `found.ts`    | Settles on one value for each thing, or a reason to leave it blank                   |
| `confirm.ts`  | Puts confirmed values in the record                                                  |

## Rules

- **Nothing leaves the browser.** The reader loads when "Choose a PDF" is pressed, before there's a file. A browser test
  reads one with the network off.
- **Nothing is kept but what's ticked.** The file and its text live in the open panel and go when it closes.
- **Nothing starts ticked,** and each value shows the document's own words and any sum we did.
- **Blank beats wrong.** Two answers, "up to", an unclear column or an unusual schedule leaves it blank and says why.
- **A paycheck is never mixed up with the year so far.** An amount whose column isn't certain isn't used.
- **A document is only ever text.** It's never run, followed or shown as HTML. Size, pages, text and time are capped.
- **Scans and photos aren't read.** We say so, and offer pasting or typing.

## Adding a layout

Add a made-up sample to `read.test.ts` first. Never use a real document, even with the names changed.
