# Home page

The questions, beside the [money flow](../flow/README.md) they change.

| File            | Does                                                                               |
| --------------- | ---------------------------------------------------------------------------------- |
| `Home.tsx`      | The page: the sample or their own pay, what's open, and where focus goes           |
| `Editor.tsx`    | One group of questions, opened from the flow, a guess, the list or an add button   |
| `AddPay.tsx`    | "What else do you get?"                                                            |
| `Fields.tsx`    | Draws a question as a number, a choice or a state                                  |
| `questions.ts`  | Every question's words, limits and errors, and which ones each group asks          |
| `useAnswers.ts` | Saves each answer to the latest record, and holds the ones that can't be saved yet |
| `answers.ts`    | Turns the saved record into answers, and answers back into the record              |
| `words.ts`      | Names, and which questions sit behind each part of the flow                        |

Dates and moves have their own files, since their answers depend on each other:

| File                | Does                                                                         |
| ------------------- | ---------------------------------------------------------------------------- |
| `DatesAndMoves.tsx` | The buttons below the flow, and the rows in the list of answers              |
| `DatesEditor.tsx`   | The questions for a start date, one move, or pay from an earlier job         |
| `DateFields.tsx`    | Draws a date, a typed number or a state, with its mistake beside it          |
| `dates.ts`          | Reads and writes them in the saved record, and says what's wrong with a date |

## Rules

- **The sample stays separate.** It shows until salary and state are answered, and none of it is ever saved.
- **Skipping a question saves our default as `assumed`,** so the flow marks it as a guess.
- **Only usable answers are saved.** A mistake, or shares without a price, changes nothing until it's fixed.
- **Each change saves only itself,** onto the latest record, so another tab's answers stay.
- **Only "Remove" takes a piece of pay away.** A blank or unusable amount goes back to what it was before typing.
- **Text that can be read two ways is never guessed at.** "180.000,50" gets an error. A typed $ or % picks the unit.
- **Nothing sits behind the open questions on phones** when it's tapped or reached with Tab.
- **A salary under $10,000 waits** until they leave the field, since it's probably half typed.
- **Savings choices wait for an amount.** Choosing Roth and then "Cancel" saves nothing.
- **A first salary stays while it's being corrected,** at the last number we could use, so the sample doesn't come back.
- **"From savings" asks what can cause it,** four questions at most. With all five, the HSA is left to its own bar.
- **The page asks for one state.** Choosing another replaces every saved state, so an old one never stays behind.
- **A typed tax rate belongs to its state,** and so does the New York City answer. Going back to a state brings them back.
- **A state adds one question at most:** its rate, or in New York whether they live in the city.

**Dates and moves:**

- **The first place is where the job starts.** One dated before the job is where the earlier job was. Any other is a move.
- **A move needs the job's start date,** so its questions ask for both.
- **A group is saved once every field in it is right.** A mistake puts the record back to how it was when it opened.
- **Changing the first state keeps the moves.**

## Adding a kind of pay

1. Add its answers, and how they're read and written, to `answers.ts`. Put it in `PIECES` to offer it.
2. Add its questions to `questions.ts`, three at most.
3. Name it in `words.ts`, and say which part of the flow opens it.

TypeScript points out anything missing. Add it only when `src/math/` handles it.
