import { useEffect, useState } from "react";

type Explain = typeof import("./explain").explain;
let ready: Explain | null = null;
/** Safe to call early, so the words are there when a part is chosen. */
export const loadExplain = async () => {
  ready ??= (await import("./explain")).explain;
};

const sayFailed: Explain = () => "That didn’t load. Check your connection and try again.";

/** What says what a part is. It loads once something is chosen or opened, and is null until then. */
export function useExplain(chosen: string | null): Explain | null {
  const [explain, setExplain] = useState(() => ready);
  useEffect(() => {
    if (!chosen || ready) return;
    let isCurrent = true;
    const show = (how: Explain | null) => isCurrent && setExplain(() => how);
    loadExplain().then(
      () => show(ready),
      () => show(sayFailed),
    );
    return () => {
      isCurrent = false;
      // Choosing anything again tries again.
      setExplain(() => ready);
    };
  }, [chosen]);
  return ready ?? explain;
}
