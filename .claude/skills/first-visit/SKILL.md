---
name: first-visit
description: Tests whether a first-time visitor quickly sees that the app is useful. AI visitors who see only the screen visit two versions, and blind judges score them. Use before merging any change to what visitors see, or when asked how a page does with new visitors.
---

# First visit

Five AI visitors try each version, seeing only screenshots and the controls on screen. Two judges then score both
versions without being told which is which. `npm run check` covers what can be counted, in
`tests/browser/first-visit.spec.ts`. This covers what can't.

A comparison uses **12 agents**: 10 visitors and 2 judges. Starting this skill is the go-ahead to start them.

| File | Holds |
|---|---|
| [personas.json](personas.json) | The five visitors, with made-up pay |
| [visitor.md](visitor.md), [judge.md](judge.md) | What each agent is told. The rubric is in `judge.md` |
| `visit.mjs` | What a visitor uses to see and act |
| `runs.mjs` | Sets up visits, hides which version is which, and adds up scores |
| [baseline.md](baseline.md) | Today's score, how much it varies, and the proof that the test works |
| `worse.config.mjs` | Builds a copy with planted problems, to test the test |

## Compare a change with main

1. **Bring the branch up to date with main, then build both.** Otherwise the comparison also holds whatever main has
   gained since. Build outside the project, from its root, and serve both on free ports. Vite allows one preview at a time,
   so use a plain server. Note the process ids, and stop only those at the end.

   ```sh
   git fetch origin && git merge origin/main
   T=$(mktemp -d)
   mkdir "$T/main-src" && git archive origin/main | tar -x -C "$T/main-src"
   ln -s "$PWD/node_modules" "$T/main-src/node_modules"
   (cd "$T/main-src" && npx vite build --outDir "$T/main" --emptyOutDir)
   npx vite build --outDir "$T/change" --emptyOutDir
   python3 -m http.server 4341 --bind 127.0.0.1 --directory "$T/main" &
   python3 -m http.server 4342 --bind 127.0.0.1 --directory "$T/change" &
   ```

2. **Set up the visits.** Each command prints five briefs.

   ```sh
   node .claude/skills/first-visit/runs.mjs new "$T/visits" main http://127.0.0.1:4341
   node .claude/skills/first-visit/runs.mjs new "$T/visits" change http://127.0.0.1:4342
   ```

3. **Start one agent for each brief,** all at once: type `Explore`, which isn't shown this project's instructions, and
   model `sonnet`. Give it this and nothing more, since any hint about the app or the change spoils the visit:

   > Read BRIEF and do exactly what it says. Read nothing else except the screenshots it leads you to.

4. **Set up two judges** by running this twice. Start an `Explore` agent for each, with model `opus`:

   ```sh
   node .claude/skills/first-visit/runs.mjs judge "$T/visits" main change
   ```

   > Read BRIEF and do exactly what it says. Read nothing outside that folder.

   If a judge finishes without handing in, pipe the scores it wrote, unchanged, into the `go` file beside its brief, and
   say so in the pull request. If it wrote none, start a new judge on the same brief.

5. **Read the result:** `node .claude/skills/first-visit/runs.mjs result "$T/visits"`. Look at the screenshots behind the
   main complaints before repeating them, since a visitor or judge can be wrong.

**Blind by instruction, not by a barrier.** The briefs tell visitors and judges what not to open, and folder names give
nothing away. But they run on the same computer, so one that went looking could find the code or the key, which is in
`$T/visits-keys`. If one says it did, throw its work out and start another.

Never play a visitor or judge yourself, and never rewrite what they said. If you can't start agents, say the test
hasn't been run. Keep the models the same as the baseline's, or measure a new baseline.

## What counts as a drop

Compare the two versions as scored **by the same judges**. Don't compare a new score with the saved one: two judges
differed by up to 7 points on the same visits, and any two scores of the same app by up to 8. One judge scoring two
identical runs side by side differed by at most 1.

| Result | Means |
|---|---|
| Both judges say main is better, or the change averages more than 4 points below main, or more than 2 below on any one score | **A drop. Don't merge** |
| The judges disagree, or the change is 2 to 4 points below | **Unclear.** Repeat once with new visitors, and average all four judges. Still below by 2 or more is a drop |
| Anything else | **No drop** |

For small problems, the judges' preference does the work and the scores may barely move. See
[the proof](baseline.md#proof-that-it-can-tell-good-from-bad).

Put the scores, the judges' reasons and the main complaints in the pull request. After merging a change that scores
higher, update `baseline.md`.

## Change the test itself

After changing the visitors, the rubric, the tools or a model, prove it again before trusting it:

1. Build the planted copy: `npx vite build --config .claude/skills/first-visit/worse.config.mjs --outDir "$T/worse"`.
   It stops if the app's words have moved on. Update its list when that happens.
2. Compare it with main twice, with new visitors each time. Main must win every time.
3. Compare main with itself. The judges should say "same". Then update `baseline.md`.

If a worse version wins, fix the test and say so in the pull request. Don't rerun until it comes out right.
