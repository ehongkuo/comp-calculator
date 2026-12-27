import {
  type ComponentType,
  type ToggleEventHandler,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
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
  const section = useRef<HTMLDetailsElement>(null);
  /** The control they'd moved on to while the rates loaded, and where it was on screen. */
  const reached = useRef<{ control: Element; top: number } | null>(null);
  useEffect(() => {
    if (!open || Rates) return;
    let isCurrent = true;
    setHasFailed(false);
    import("./Rates").then(
      (loaded) => {
        if (!isCurrent) return;
        reached.current = section.current && reachedPast(section.current);
        setRates(() => loaded.Rates);
      },
      () => isCurrent && setHasFailed(true),
    );
    return () => {
      isCurrent = false;
    };
  }, [open, Rates]);
  // The rates push everything after them down. Keep what they'd reached where it was.
  useLayoutEffect(() => {
    if (!Rates || !reached.current) return;
    const { control, top } = reached.current;
    reached.current = null;
    scrollBy({ top: control.getBoundingClientRect().top - top, behavior: "instant" });
  }, [Rates]);
  return (
    <details ref={section} open={open} onToggle={onToggle}>
      <summary>Tax rates and official sources</summary>
      {Rates && <Rates year={year} />}
      <p role="status" className="money-flow-quiet">
        {hasFailed
          ? "That didn’t load. Check your connection, then close this and open it again."
          : open && !Rates && "Loading the rates…"}
      </p>
    </details>
  );
}

/** What has focus, if it's after the section and on screen. */
function reachedPast(section: Element) {
  const control = document.activeElement;
  if (!control || !(section.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING))
    return null;
  if (section.contains(control)) return null;
  const { top, bottom } = control.getBoundingClientRect();
  return bottom > 0 && top < innerHeight ? { control, top } : null;
}
