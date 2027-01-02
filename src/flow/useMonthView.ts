import { useCallback, useState } from "react";

type MonthView = typeof import("./monthView");
let ready: MonthView | null = null;

/** The page calls this once it's idle, before most people have typed anything, so nothing is requested after that. */
export const loadMonthView = async () => {
  ready ??= await import("./monthView");
};

/** The month by month view. `load` is for opening it, which is at once when it's already here, or trying again. */
export function useMonthView() {
  const [byMonth, setByMonth] = useState(ready);
  const load = useCallback(async () => {
    try {
      await loadMonthView();
      setByMonth(ready);
      return true;
    } catch {
      return false;
    }
  }, []);
  return { byMonth, load };
}
