# Home page and input mockup

A clickable mockup for [issue 4](https://github.com/ehongkuo/comp-calculator/issues/4). All numbers are made up. The tax
math is a small estimate written for this mockup, not the app's engine.

- **Open it:** open `index.html` in a browser. There's nothing to install or build.
- **Check the math:** `node mockup/check.js` compares hand-worked examples, then confirms every flow adds up.
- **Check the page:** `node mockup/check-page.mjs` walks it in headless Chrome at 375px and desktop, counts the
  interactions, and tries the hard cases in [DESIGN.md](../DESIGN.md). Add a folder name to save screenshots.

## How it works

| Step | What happens |
|---|---|
| Arrive | Two questions, salary and state, beside a flow labeled as a sample |
| Answer both | The sample is replaced all at once. None of its bonus, stock or 401(k) carries over |
| "What else do you get?" | Adds one piece at a time, with one to three questions each |
| Tap part of the flow | Follows it from start to finish, and opens the questions behind it |
| "We assumed" | Lists each guess. Tapping one changes it, and it leaves the list |

Phones show bars instead of the money flow: the same parts, order, colors and amounts on one scale. Questions open over
the bottom of the screen so the bars stay in view.

## First result (issue 27)

`first-result/` is a separate clickable mockup for [issue 27](https://github.com/ehongkuo/comp-calculator/issues/27). It
uses the app's own math and styles, so its numbers are true, and it isn't part of the built site.

- **Open it:** `npm run dev -- --port 4371`, then <http://localhost:4371/mockup/first-result/>. Add `?test` to hide the
  mockup label.
- **Placeholder:** 5% for every state whose tax rules we don't have.

### Salary first

`npm run dev`, then `/mockup/salary-first/`. The same mockup, except that salary alone gives a result before state
tax, the state is optional, and stock starts with a company search. Every company, ticker and price in it is made up.
It shares its picture and questions with `first-result/`.
