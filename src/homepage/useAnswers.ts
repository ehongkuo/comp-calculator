import { useMemo, useRef, useState } from "react";
import { payStore, usePay } from "../storage/usePay";
import {
  type Answers,
  chooseHome,
  chooseState,
  chooseVesting,
  chooseYears,
  isPiece,
  isSame,
  OWNER,
  read,
  restore,
  type StateAnswers,
  write,
} from "./answers";
import { isLimit, withChanges, withLimits, withUnit } from "./matchAndPlan";

type Id = keyof Answers;
const idsOf = (some: Partial<Answers>) => Object.keys(some) as Id[];
const pick = (from: Answers, ids: Iterable<Id>): Partial<Answers> =>
  Object.fromEntries([...ids].map((id) => [id, from[id]]));

export type Asking = {
  /** What to show in each question. */
  answers: Answers;
  /** What's in the record. */
  saved: Answers;
  change: (changes: Partial<Answers>) => void;
  /** They began typing in a field. */
  start: () => void;
  /** They began erasing what they typed. */
  erase: (id: Id) => void;
  /** What's typed can't be used, so the record goes back to how it was before they began. */
  undo: (id: Id) => void;
};

/**
 * The saved answers, plus any the record can't hold yet, such as a schedule with no amount. Each change is made to
 * the latest record and touches nothing else, so two tabs can't undo each other's answers.
 */
export function useAnswers(
  byState: StateAnswers,
  setByState: (answers: StateAnswers) => void,
  onChange?: (group: (typeof OWNER)[Id], typed: Id[]) => void,
): Asking {
  const { record } = usePay();
  const saved = useMemo(() => read(record), [record]);
  const [waiting, setWaiting] = useState<Partial<Answers>>({});
  const hasJob = record.jobs.length > 0;
  const [hadJob, setHadJob] = useState(hasJob);
  if (hadJob !== hasJob) {
    setHadJob(hasJob);
    // Cleared, here or in another tab.
    if (!hasJob) setWaiting({});
  }
  const typing = useRef({ before: saved, saved: {} as Partial<Answers>, isFirst: false });
  const answers = withChanges(saved, waiting);

  /** Lets go of whatever the record now holds. */
  const settle = (all: Partial<Answers>) => {
    const now = read(payStore.get().record);
    const changed = idsOf(all).filter((id) => !isSame(all[id], now[id]));
    // The same number in another unit isn't the same limit, and a limit never waits without its unit.
    const isLimitWaiting = changed.some(isLimit);
    setWaiting(
      pick(
        { ...now, ...all },
        idsOf(all).filter((id) => changed.includes(id) || (isLimitWaiting && isLimit(id))),
      ),
    );
  };
  return {
    answers,
    saved,
    change(changes) {
      let all = withUnit({ ...waiting, ...changes }, answers.matchUnit);
      if (changes.state) {
        const [chosen, known] = chooseState(answers, changes.state, byState);
        setByState(known);
        all = { ...all, ...chosen };
      }
      if (changes.home) {
        const [chosen, known] = chooseHome(answers, changes.home, byState);
        setByState(known);
        all = { ...all, ...chosen };
      }
      if (changes.grantYears) {
        const [chosen, known] = chooseYears(answers, changes.grantYears, byState);
        setByState(known);
        all = { ...all, ...chosen, ...changes };
      } else if (changes.vesting !== undefined) {
        const [chosen, known] = chooseVesting(answers, changes.vesting, byState);
        setByState(known);
        all = { ...all, ...chosen, ...changes };
      }
      const [first] = idsOf(changes);
      if (!first) return;
      payStore.update((latest) => write(latest, OWNER[first], withChanges(read(latest), all)));
      const mine = pick(read(payStore.get().record), withLimits(idsOf(all)));
      Object.assign(typing.current.saved, mine);
      settle(all);
      onChange?.(OWNER[first], idsOf(changes));
    },
    start() {
      const before = read(payStore.get().record);
      typing.current = { before, saved: {}, isFirst: before.salary == null };
    },
    erase(id) {
      // A first salary has only the sample behind it, so erasing goes back to the last whole number instead.
      if (id !== "salary" || !typing.current.isFirst) return;
      typing.current = { ...typing.current, before: read(payStore.get().record), saved: {} };
    },
    undo(id) {
      const { before, saved: mine } = typing.current;
      const ids = idsOf(mine);
      // A first salary that was never whole has only the sample behind it, so the last one we could use stays.
      if (ids.length && !(id === "salary" && before.salary == null))
        payStore.update((latest) => {
          // Another tab may have changed or removed some of these since. Those stay as they are now.
          const now = read(latest);
          const isUntouched = (i: Id) => isSame(now[i], mine[i]);
          const areLimitsUntouched = ids.filter(isLimit).every(isUntouched);
          const untouched = ids.filter((i) => (isLimit(i) ? areLimitsUntouched : isUntouched(i)));
          return untouched.includes(id)
            ? restore(latest, OWNER[id], pick(before, untouched))
            : latest;
        });
      const others: Partial<Answers> = { ...waiting, ...pick(answers, ids) };
      delete others[id];
      // Blank, so an amount from before isn't read in a unit chosen since.
      settle(isPiece(id) ? { ...others, [id]: null } : others);
      typing.current.saved = {};
    },
  };
}
