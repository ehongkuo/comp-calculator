import { type ComponentType, type ToggleEventHandler, useEffect, useState } from "react";
import type { Year } from "./flow";

/** The rates behind the taxes, and their sources. They load when it's opened, so the first load stays small. */
export function RatesSection(props: {
  year: Year;
  open: boolean;
  onToggle: ToggleEventHandler<HTMLDetailsElement>;
}) {
  const { year, open, onToggle } = props;
  const [Rates, setRates] = useState<ComponentType<{ year: Year }>>();
  const [hasFailed, setHasFailed] = useState(false);
  useEffect(() => {
    if (!open || Rates) return;
    setHasFailed(false);
    import("./Rates").then(
      (loaded) => setRates(() => loaded.Rates),
      () => setHasFailed(true),
    );
  }, [open, Rates]);
  return (
    <details open={open} onToggle={onToggle}>
      <summary>Tax rates and official sources</summary>
      {Rates && <Rates year={year} />}
      <p role="status" className="money-flow-quiet">
        {hasFailed && "That didn’t load. Check your connection, then close this and open it again."}
      </p>
    </details>
  );
}
