import { type ComponentType, useState } from "react";
import type { Year } from "./flow";

/** The rates behind the taxes, and their sources. They load when it's opened, so the first load stays small. */
export function RatesSection({ year }: { year: Year }) {
  const [Rates, setRates] = useState<ComponentType<{ year: Year }>>();
  const [hasFailed, setHasFailed] = useState(false);
  const load = async () => {
    setHasFailed(false);
    try {
      const { Rates } = await import("./Rates");
      setRates(() => Rates);
    } catch {
      setHasFailed(true);
    }
  };
  return (
    <details onToggle={(e) => e.currentTarget.open && !Rates && load()}>
      <summary>Tax rates and official sources</summary>
      {Rates && <Rates year={year} />}
      <p role="status" className="money-flow-quiet">
        {hasFailed && "That didn’t load. Check your connection, then close this and open it again."}
      </p>
    </details>
  );
}
