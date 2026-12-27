import { useEffect, useState } from "react";

type Explain = typeof import("./explain").explain;
let ready: Explain | null = null;
/** Safe to call early, so the words are there when a part is chosen. */
export const loadExplain = async () => {
  ready ??= (await import("./explain")).explain;
};

const sayFailed: Explain = () => "That didn’t load. Check your connection and try again.";

/** What says what a part is. It loads when a part is chosen, and is null until then. */
export function useExplain(isChosen: boolean): Explain | null {
  const [explain, setExplain] = useState(() => ready);
  useEffect(() => {
    if (!isChosen || ready) return;
    let isCurrent = true;
    const show = (how: Explain | null) => isCurrent && setExplain(() => how);
    loadExplain().then(
      () => show(ready),
      () => show(sayFailed),
    );
    return () => {
      isCurrent = false;
      // Choosing a part again tries again.
      setExplain(() => ready);
    };
  }, [isChosen]);
  return ready ?? explain;
}
