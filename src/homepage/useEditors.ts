import { useCallback, useEffect, useState } from "react";
import { loadExplain } from "../flow/useExplain";

type Editors = typeof import("./editors");
let ready: Editors | null = null;

/**
 * The groups of questions, which load once the page has nothing else to do. That's before most people have typed
 * anything, so opening one is instant. Pressed sooner, or when that failed, they load right then. It only fetches the
 * page's own code, and never sends what they typed.
 */
export function useEditors(isOpen: boolean) {
  const [editors, setEditors] = useState(ready);
  const [hasFailed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [loaded] = await Promise.all([import("./editors"), loadExplain()]);
      ready = loaded;
      setEditors(ready);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    if (editors) return;
    if (!isOpen) return whenIdle(load);
    load();
    return;
  }, [editors, isOpen, load]);
  return { editors, hasFailed, load };
}

/** Safari doesn't say when it's idle, so there it's a moment later. */
function whenIdle(work: () => void) {
  if (!("requestIdleCallback" in window)) {
    const wait = setTimeout(work, 200);
    return () => clearTimeout(wait);
  }
  const wait = requestIdleCallback(work, { timeout: 2000 });
  return () => cancelIdleCallback(wait);
}
