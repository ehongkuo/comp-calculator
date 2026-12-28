import { useCallback, useEffect, useState } from "react";
import { whenIdle } from "../whenIdle";

type MonthView = typeof import("./monthView");
let ready: MonthView | null = null;

/**
 * The month by month view. Like the questions, it loads once the page is idle, before most people have typed anything,
 * so nothing is requested once their pay is in the page. `load` is for opening it sooner, or trying again.
 */
export function useMonthView() {
  const [byMonth, setByMonth] = useState(ready);
  const load = useCallback(async () => {
    try {
      ready ??= await import("./monthView");
      setByMonth(ready);
      return true;
    } catch {
      return false;
    }
  }, []);
  useEffect(() => (ready ? undefined : whenIdle(load)), [load]);
  return { byMonth, load };
}
