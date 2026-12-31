import { useCallback, useEffect, useRef, useState } from "react";
import type { Found } from "../../dev/sharePrices";
import type { Company } from "../model/pay";
import { latestPrice } from "./ask";

/** What a lookup changes. */
export type Filled = { price: number; company: Company };
export type State = { is: "idle" | "busy" | "done" } | { is: "failed"; sorry: string };

/**
 * Gets a company's latest price and hands it to `onFill`. `answer` is what it would replace: if that changes on the way,
 * such as when they type a price, theirs stays.
 */
export function useLatest(answer: string, onFill: (filled: Filled) => void) {
  const [state, setState] = useState<State>({ is: "idle" });
  const asked = useRef<AbortController | null>(null);
  const fill = useRef(onFill);
  useEffect(() => {
    fill.current = onFill;
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: It's what they changed that calls the lookup off.
  useEffect(
    () => () => {
      if (!asked.current) return;
      asked.current.abort();
      asked.current = null;
      setState({ is: "idle" });
    },
    [answer],
  );

  const get = useCallback(async ({ name, symbol, market }: Found) => {
    asked.current?.abort();
    const asking = new AbortController();
    asked.current = asking;
    setState({ is: "busy" });
    try {
      const latest = await latestPrice({ name, symbol, market }, asking.signal);
      if (asking.signal.aborted) return;
      asked.current = null;
      setState({ is: "done" });
      fill.current({ price: latest.price, company: { name, symbol, market, latest } });
    } catch (error) {
      if (asking.signal.aborted) return;
      asked.current = null;
      setState({ is: "failed", sorry: (error as Error).message });
    }
  }, []);
  /** Calls off a lookup on its way, and lets go of what the last one said. */
  const forget = useCallback(() => {
    asked.current?.abort();
    asked.current = null;
    setState({ is: "idle" });
  }, []);
  return { state, get, forget };
}
