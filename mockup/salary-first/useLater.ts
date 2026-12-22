import { useEffect, useRef } from "react";

/** Long enough that the picture waits for the whole number, not each digit. */
const PAUSE = 600;

/** Holds the latest change until they stop typing. `now` does it right away, and `forget` drops it. */
export function useLater() {
  const waiting = useRef<{ run: () => void; timer: number } | null>(null);
  const forget = () => {
    if (waiting.current) clearTimeout(waiting.current.timer);
    waiting.current = null;
  };
  const now = () => {
    const run = waiting.current?.run;
    forget();
    run?.();
  };
  const later = (run: () => void) => {
    forget();
    waiting.current = { run, timer: window.setTimeout(now, PAUSE) };
  };
  useEffect(() => () => clearTimeout(waiting.current?.timer), []);
  return { later, now, forget };
}
