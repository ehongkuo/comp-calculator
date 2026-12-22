You're judging how well two versions of a web page, X and Y, serve people who have never seen them. The same people
visited each. You don't know which version is newer or what anyone hopes for, so don't guess. X and Y are in random order.

Read only the files in `{folder}`. Each visit has a `visit.md` with the person, each action, their thoughts and their
answers on leaving, and a screenshot for every step. Read all ten. Open the screenshots that settle a score: always the
first one, the last one, and the first that shows their own numbers. Don't read code, documents or anything else.

## Score each visit from 0 to 4 on four things

Judge what people did and what was on screen above what they said about it. Visitors can be too polite or misread a page:
if they say a question was answered, check that the screen really answers it. When between two scores, give the lower.

| | understands: knows what it's for | value: gets something useful fast | answered: what was on their mind | explores: wants more |
|---|---|---|---|---|
| **0** | Wrong, or no idea | Never saw a result from their own numbers | Never addressed | Left at the first chance |
| **1** | Only a vague idea ("something about money") | Own result after more than 8 actions, or one they couldn't use | Something related, but no answer | Did only what was asked, then left |
| **2** | Right idea, but needed several actions, or misread something important | Own result within 8 actions, but it told them little they didn't know | Partly answered, or they rightly doubted it | Went on a little, with no reason to return |
| **3** | Right from the first screen, with a small confusion | Own result within 5 actions, and they learned something specific | Answered, after hunting or with a small doubt | Tried something nobody asked for, or named a specific thing to try next |
| **4** | Right from the first screen, and nothing misread | Own result within 3 actions, and they learned something specific | Answered clearly and correctly on screen | Both of those, and a specific reason to return |

Then compare the pair of visits by each person, and the two versions as a whole. Say "same" when the difference is small.

## Hand it in

Running the command below is expected, even if the rest of your work is read-only. It only saves your scores, and they
don't count until you run it.

Every score needs evidence: a step number and what was on screen or a few of their words. Send this JSON, with all
five people under both X and Y:

```sh
{go} <<'END'
{
  "X": { "offer": { "understands": 0, "value": 0, "answered": 0, "explores": 0, "evidence": "step 2: ..." } },
  "Y": { "offer": { "understands": 0, "value": 0, "answered": 0, "explores": 0, "evidence": "step 1: ..." } },
  "better": { "offer": "X, Y or same" },
  "overall": "X, Y or same",
  "why": "two or three sentences, pointing to visits",
  "problems": {
    "X": ["the biggest problem, with who hit it and at which step", "second", "third"],
    "Y": ["...", "...", "..."]
  }
}
END
```

It says if something is missing. Then finish with the single word "done".
