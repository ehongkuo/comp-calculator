# Saved data

The only code that reads or writes the browser's storage. It keeps one record, shaped by
[src/model/pay.ts](../model/pay.ts) and explained in [docs/data-model.md](../../docs/data-model.md).

| File          | Does                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------ |
| `usePay.ts`   | What screens use: `usePay()` to read, `payStore.update()` and `payStore.clear()` to change |
| `payStore.ts` | Saves, loads and clears. Keeps open tabs in step                                           |
| `check.ts`    | Tells a good record from a damaged one                                                     |
| `upgrades.ts` | The version number, and the steps from older versions                                      |
| `company.ts`  | The company a share price was looked up for. Only in `npm run dev`                         |

## Rules

- **Only inputs are saved.** Calculate results from the record each time.
- **The sample stays out.** Give it the id `SAMPLE_JOB_ID` and keep it in its own code. Saving it is an error.
- **Never overwrite what we can't read.** Damaged data, or data from a newer version, stays as it is until the person
  clears it. `problem` says why saving is off.
- **A clear can be undone only if the screen asked for that,** and says how much can be entered before it can't. The copy is
  only in the tab's memory. `undo` is there exactly as long as it works, so show the button whenever it is.
- **The looked-up company is kept beside the record,** under its own key, since the public site has no lookup. Clearing
  their data clears it too, and undoing that doesn't bring it back.
- **Don't promise it lasts.** Browsers may delete it after a period without visits.

## Changing what's saved

1. Change `src/model/pay.ts`. TypeScript then points to the check in `check.ts` that needs the same change.
2. Raise `VERSION` and add the step to `UPGRADES`, even if older records still pass and the step changes nothing. It tells a
   tab still running the older app that the data is newer, not damaged.
3. Test the step with a complete older record, and confirm nothing the person entered is missing.
