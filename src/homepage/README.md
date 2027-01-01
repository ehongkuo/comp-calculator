# Home page

The questions, beside the [money flow](../flow/README.md) they change.

| File                       | Does                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------- |
| `Home.tsx`                 | The page: the opening questions or their pay, what's open, and where focus goes       |
| `Opening.tsx`              | The two opening questions, one at a time, filled in as people type                    |
| `useEditors.ts`            | Loads the groups of questions once the page is idle, or right away when one is opened |
| `editors.ts`               | What loads with them                                                                  |
| `useTypedEarly.ts`         | Keeps what's typed while they load, and puts it in the first field                    |
| `Waiting.tsx`              | Stands in for a group that hasn't loaded, or couldn't                                 |
| `Editor.tsx`               | One group of questions, opened from the flow, a guess, the list or an add button      |
| `NextQuestion.tsx`         | One suggested question and the next two kinds of pay, with the rest behind "More"     |
| `StartOver.tsx`            | Clears everything at once, and offers to undo it                                      |
| `onlyBegun.ts`             | Whether so little is entered that a clear can still be undone                         |
| `next.ts`                  | Which question to suggest, from what's answered                                       |
| `AddPay.tsx`               | Other pay to add, inside an open group of questions                                   |
| `Fields.tsx`               | Draws a question as a number, a choice or a state                                     |
| `Split.tsx`                | Each year's percent of a stock grant                                                  |
| `Waits.tsx`                | Stands in for a question that waits its turn                                          |
| `Years.tsx`                | A label that ends in a box for the number of years                                    |
| `basics.ts`                | Salary, state, and what a state adds                                                  |
| `questions.ts`             | Every other question's words and limits, and which ones each group asks               |
| `typed.ts`                 | Reads and checks typed numbers                                                        |
| `useAnswers.ts`            | Saves each answer to the latest record, and holds the ones that can't be saved yet    |
| `answers.ts`               | Turns the saved record into answers, and answers back into the record                 |
| `matchAndPlan.ts`          | The 401(k) match and stock purchase plan: answers and saving                          |
| `matchAndPlanQuestions.ts` | What we ask about them                                                                |
| `most.ts`                  | What "Max" fills in for savings, and which IRS limit that is                          |
| `value.ts`                 | Keeps where each answer came from                                                     |
| `words.ts`                 | Names, and which questions sit behind each part of the flow                           |
| `editorWords.ts`           | What a group of questions says around them, loaded with the questions                 |

Dates and moves have their own files, since their answers depend on each other:

| File                | Does                                                                    |
| ------------------- | ----------------------------------------------------------------------- |
| `DatesAndMoves.tsx` | What to list behind "More", and the rows in the list of answers         |
| `MovesAfter.tsx`    | Any moves, and a way to add one, below the question about the state     |
| `DatesEditor.tsx`   | The questions for a start date, one move, or pay from an earlier job    |
| `DateFields.tsx`    | Draws a date, a typed number or a state, with its mistake beside it     |
| `readDates.ts`      | Reads them from the saved record                                        |
| `dates.ts`          | Writes them in the saved record, and says what's wrong with a date      |
| `earlierJob.ts`     | Keeps the earlier job's state when the state this job starts in changes |

## Rules

- **The first load has only what a first result needs.** The groups of questions load once the page is idle.
  Someone quick may have typed their pay by then. That only fetches the page's own code, and never sends what they typed. Nothing the page
  starts with may import `questions.ts`, `matchAndPlanQuestions.ts`, `dates.ts`, `Split.tsx`, `Years.tsx` or an editor, except as a type.
- **Nothing shows before both opening questions are answered:** no made-up numbers, and no picture of half an answer.
  Each answer is saved when they go on, so a refresh brings back the question they were on.
- **The opening shows what it fills in, in gray, before they go on.** "180" and "180k" are $180,000. A state needs its code
  or the start of a word in its name, and the first that fits is filled in. Less than $1,000 a year gets an error.
- **A state with one more question** asks it beside the picture, with the first two answers still open. Until we have its
  rate, the picture leaves state tax out and says so.
- **A share price they tried stays** until they type one or remove their stock. The headline is about whichever came last, that or an answer.
- **Beside the flow, tall questions scroll on their own,** and the button that finishes them stays on screen.
- **That button names its group,** as in "Done with stock", since "Done" sounds like the end of everything.
- **The next two kinds of pay show beside the suggestion,** in the order `next.ts` suggests them. More would pass the
  word limit in [principles.mjs](../../tests/monarch/principles.mjs). Beside the longest list of answers there's room for
  one. Beside a state's one more question there's no room for any, so there they're behind "Add something else".
- **"Start over" shows once something is entered,** and asks nothing first. On a first visit it waits until they go past
  the opening questions, since a first result has no room for it.
- **With more than six answers beside the flow, only the salary and state are listed.** The rest are behind "Show 5 more",
  and each kind of pay also opens from its own part of the flow. Phones list them all, at the end of the page.
- **Undo brings back their pay and how they were looking at it.** It stays until there's more than a state or a salary
  under $10,000, which is probably half typed, or until another tab changes something or the page is refreshed.
- **Skipping a question saves our default as `assumed`,** so the flow marks it as a guess.
- **Only usable answers are saved.** A mistake, or shares without a price, changes nothing until it's fixed.
- **Each change saves only itself,** onto the latest record, so another tab's answers stay.
- **The number of years is typed inside the grant's label.** Each length they can use saves as they type it, and one they
  can't goes back to the last one they meant. A saved schedule longer than six years leaves the box blank, and stays until
  they type another and leave the box.
- **A cliff holds stock back, then pays what built up at once.** One no longer than the time between arrivals changes
  nothing, so it isn't offered, but one they chose is kept in case they change how often stock arrives.
- **How often stock arrives and its cliff are the same questions** in the stock group and behind the guess under "Each month".
- **A grant in shares has one question too many,** so those two take turns. The one waiting shows its answer and a button.
- **Only "Remove" takes a piece of pay away.** A blank or unusable amount goes back to what it was before typing.
- **Text that can be read two ways is never guessed at.** "180.000,50" gets an error. A typed $ or % picks the unit.
- **Nothing sits behind the open questions on phones** when it's tapped or reached with Tab.
- **A salary under $10,000 waits** until they leave the field, since it's probably half typed.
- **Savings choices wait for an amount.** Choosing Roth and then "Cancel" saves nothing.
- **"Max" is saved as "max", not an amount,** so it follows the age, match, salary and HSA cover. Typing an amount
  replaces it. The hint names the limit it used, for a full year.
- **A 401(k) match is offered once there's a 401(k),** since nothing is matched without one. It waits for both amounts.
- **A second step in the match is asked for,** behind "Add a second step", so the first questions stay at two. Its limit
  uses the same unit as the first.
- **The match and the stock purchase plan are suggested last.** Until then they wait behind "More".
- **The stock purchase plan doesn't ask about looking back or purchase months.** Neither changes a year's total while the
  share price holds still.
- **"From savings" asks what can cause it,** four questions at most. With more, the last ones are left to their own bars.
- **The page asks for one state,** where the job starts. Moves are never suggested, only listed with everything else.
- **A typed tax rate belongs to its state,** and so does the New York City answer. Going back to a state brings them back.
- **A state adds one question at most:** its rate, or in New York whether they live in the city.

**Dates and moves:**

- **The first place is where the job starts.** One dated before the job is where the earlier job was. Any other is a move.
- **A move needs the job's start date,** so its questions ask for both.
- **A move to a state they're already in** is kept but not listed, since changing the first state can bring it back.
  `movesIn` decides, here and in the flow.
- **A group is saved once every field in it is right.** A mistake puts the record back to how it was when it opened.
- **Changing the first state keeps the moves,** and the earlier job's own state.

## Adding a kind of pay

1. Add its answers, and how they're read and written, to `answers.ts`. Put it in `PIECES` to offer it.
2. Add its questions to `questions.ts`, three at most.
3. Name it in `words.ts`, and say which part of the flow opens it.

TypeScript points out anything missing. Add it only when `src/math/` handles it.
