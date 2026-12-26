import type { PayRecord } from "../model/pay";
import { emptyRecord, SAMPLE_JOB_ID } from "../model/start";
import { isPayRecord } from "./check";
import { UPGRADES, type Upgrade, upgrade, VERSION } from "./upgrades";

export const KEY = "comp-calculator";

/**
 * Why changes aren't being saved right now:
 * - unavailable: the browser doesn't allow saving
 * - full: the browser is out of space, so the last version that fit is still saved
 * - damaged: something is saved but can't be read. It's left alone until they clear it
 * - newer: a newer version of the app saved it. It's left alone until they refresh or clear it
 */
export type Problem = "unavailable" | "full" | "damaged" | "newer";

export type PayState = {
  record: PayRecord;
  /** Whether there's anything to clear, saved or not. */
  hasData: boolean;
  problem: Problem | null;
  /** Puts back everything a clear removed. Gone once it could replace something new. */
  undo?: () => void;
};

type Options = {
  /** A function because reading `window.localStorage` can itself fail. */
  storage: () => Storage;
  version?: number;
  upgrades?: Record<number, Upgrade>;
  isValid?: (x: unknown) => x is PayRecord;
};

export type PayStore = ReturnType<typeof createPayStore>;

export function createPayStore({
  storage,
  version = VERSION,
  upgrades = UPGRADES,
  isValid = isPayRecord,
}: Options) {
  const listeners = new Set<() => void>();
  /** The saved text this state came from, to notice when another tab has changed it. */
  let seen: string | null = null;
  let state: PayState = { record: emptyRecord(), hasData: false, problem: null };
  /** Whether a clear can still be undone with this record on screen. */
  let isUndoable = (_: PayRecord) => false;

  function set(next: PayState) {
    state = next;
    for (const listener of listeners) listener();
  }

  function parse(text: string): Pick<PayState, "record" | "problem"> {
    try {
      const { version: from, ...saved } = JSON.parse(text);
      if (Number.isInteger(from) && from > version)
        return { record: emptyRecord(), problem: "newer" };
      if (Number.isInteger(from) && from > 0) {
        const record = upgrade(saved, from, version, upgrades);
        if (isValid(record)) return { record, problem: null };
      }
    } catch {
      // Not JSON, or an upgrade couldn't make sense of it.
    }
    return { record: emptyRecord(), problem: "damaged" };
  }

  /** Reads what's saved, unless it's what we already have. */
  function refresh() {
    let text: string | null;
    try {
      text = storage().getItem(KEY);
    } catch {
      if (state.problem !== "unavailable") set({ ...state, problem: "unavailable" });
      return;
    }
    if (text === seen) return;
    seen = text;
    set(
      text === null
        ? { record: emptyRecord(), hasData: false, problem: null }
        : { ...parse(text), hasData: true },
    );
  }

  refresh();

  return {
    get: () => state,

    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    refresh,

    /**
     * The only way to change the record. `change` gets the latest one and returns a new one without editing it.
     * The change always shows on screen. If it couldn't be saved, `problem` says why.
     */
    update(change: (record: PayRecord) => PayRecord) {
      refresh();
      const record = change(state.record);
      if (record === state.record) return;
      if (record.jobs.some((job) => job.id === SAMPLE_JOB_ID))
        throw new Error("The sample job can't be saved as the person's own");
      if (!isValid(record)) throw new Error("That change doesn't match the data model");

      let { problem } = state;
      if (problem !== "damaged" && problem !== "newer") {
        const text = JSON.stringify({ version, ...record });
        try {
          storage().setItem(KEY, text);
          seen = text;
          problem = null;
        } catch (error) {
          problem = whyNot(error);
        }
      }
      const { undo } = state;
      set({ record, hasData: true, problem, ...(undo && isUndoable(record) && { undo }) });
    },

    /**
     * Removes everything they entered, here and in the browser. With `undoWhile`, the new state has a way to put it all
     * back. It's there until another tab changes the record, or this one makes it something `undoWhile` says no to.
     * Until then a copy stays in this tab's memory, and nowhere else.
     */
    clear(undoWhile?: (record: PayRecord) => boolean) {
      refresh();
      const { undo: _, ...before } = state;
      const text = seen;
      let problem: Problem | null = null;
      try {
        storage().removeItem(KEY);
        seen = null;
      } catch {
        problem = "unavailable";
      }
      // If the browser refused, what was saved may still be there, so don't claim it's gone.
      const cleared: PayState = { record: emptyRecord(), hasData: seen !== null, problem };
      if (!undoWhile) return set(cleared);
      isUndoable = undoWhile;
      const undo = () => {
        refresh();
        if (state.undo !== undo) return;
        // What was saved can differ from what was on screen, such as data we couldn't read. Both go back as they were.
        if (seen !== text)
          try {
            if (text === null) storage().removeItem(KEY);
            else storage().setItem(KEY, text);
            seen = text;
          } catch (error) {
            set({ ...before, problem: before.problem ?? whyNot(error) });
            return;
          }
        set(before);
      };
      set({ ...cleared, undo });
    },
  };
}

const whyNot = (error: unknown): Problem =>
  error instanceof DOMException && error.name === "QuotaExceededError" ? "full" : "unavailable";
