import { useMemo, useRef, useState } from "react";
import { payStore, usePay } from "../storage/usePay";
import {
  type Answers,
  chooseState,
  isPiece,
  OWNER,
  type Rates,
  read,
  restore,
  write,
} from "./answers";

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
  /** What's typed can't be used, so the record goes back to how it was before they began. */
  undo: (id: Id) => void;
};

/**
 * The saved answers, plus any the record can't hold yet, such as a schedule with no amount. Each change is made to
 * the latest record and touches nothing else, so two tabs can't undo each other's answers.
 */
export function useAnswers(rates: Rates, setRates: (rates: Rates) => void): Asking {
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
  const typing = useRef({ before: saved, saved: new Set<Id>() });
  const answers = { ...saved, ...waiting };

  /** Lets go of whatever the record now holds. */
  const settle = (all: Partial<Answers>) => {
    const now = read(payStore.get().record);
    setWaiting(
      pick(
        { ...now, ...all },
        idsOf(all).filter((id) => all[id] !== now[id]),
      ),
    );
  };
  return {
    answers,
    saved,
    change(changes) {
      let all = { ...waiting, ...changes };
      if (changes.state) {
        const [chosen, known] = chooseState(answers, changes.state, rates);
        setRates(known);
        all = { ...all, ...chosen };
      }
      const [first] = idsOf(changes);
      if (!first) return;
      payStore.update((latest) => write(latest, OWNER[first], { ...read(latest), ...all }));
      for (const id of idsOf(all)) typing.current.saved.add(id);
      settle(all);
    },
    start() {
      typing.current = { before: read(payStore.get().record), saved: new Set() };
    },
    undo(id) {
      const { before, saved: ids } = typing.current;
      if (ids.size) payStore.update((latest) => restore(latest, OWNER[id], pick(before, ids)));
      const { [id]: _, ...others } = { ...waiting, ...pick(answers, ids) };
      // Blank, so an amount from before isn't read in a unit chosen since.
      settle(isPiece(id) ? { ...others, [id]: null } : others);
      ids.clear();
    },
  };
}
