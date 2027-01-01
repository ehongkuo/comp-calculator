import { useCallback, useEffect, useState } from "react";
import { loadExplain } from "../flow/useExplain";
import { loadMonthView } from "../flow/useMonthView";
import { whenIdle } from "../whenIdle";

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
    if (!isOpen)
      return whenIdle(() => {
        load();
        // Opening it tries again.
        loadMonthView().catch(() => {});
      });
    load();
    return;
  }, [editors, isOpen, load]);
  return { editors, hasFailed, load };
}
