import { type ToggleEventHandler, useRef } from "react";
import type { Year } from "./flow";
import { LaterSection } from "./LaterSection";

const load = () => import("./Rates");

/** The rates behind the taxes, and their sources. */
export function RatesSection(props: {
  year: Year;
  open: boolean;
  onToggle: ToggleEventHandler<HTMLDetailsElement>;
}) {
  const { year, ...section } = props;
  return (
    <LaterSection
      title="Tax rates and official sources"
      loading="Loading the rates…"
      load={load}
      section={useRef(null)}
      {...section}
    >
      {({ Rates }) => <Rates year={year} />}
    </LaterSection>
  );
}
