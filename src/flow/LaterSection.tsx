import {
  type ReactNode,
  type RefObject,
  type ToggleEventHandler,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/** A section at the end of the flow whose contents load when it's opened, so the first load stays small. */
export function LaterSection<T extends object>(props: {
  title: string;
  /** What to say while it loads. */
  loading: string;
  /** The same function every time, or it loads again. */
  load: () => Promise<T>;
  children: (loaded: T) => ReactNode;
  open: boolean;
  onToggle: ToggleEventHandler<HTMLDetailsElement>;
  section: RefObject<HTMLDetailsElement | null>;
}) {
  const { title, loading, load, children, open, onToggle, section } = props;
  const [loaded, setLoaded] = useState<T>();
  const [hasFailed, setHasFailed] = useState(false);
  /** The control they'd moved on to while it loaded, and where it was on screen. */
  const reached = useRef<{ control: Element; top: number } | null>(null);
  useEffect(() => {
    if (!open || loaded) return;
    let isCurrent = true;
    setHasFailed(false);
    load().then(
      (found) => {
        if (!isCurrent) return;
        reached.current = section.current && reachedPast(section.current);
        setLoaded(found);
      },
      () => isCurrent && setHasFailed(true),
    );
    return () => {
      isCurrent = false;
    };
  }, [open, loaded, load, section]);
  // The contents push everything after them down. Keep what they'd reached where it was.
  useLayoutEffect(() => {
    if (!loaded || !reached.current) return;
    const { control, top } = reached.current;
    reached.current = null;
    scrollBy({ top: control.getBoundingClientRect().top - top, behavior: "instant" });
  }, [loaded]);
  return (
    <details ref={section} open={open} onToggle={onToggle}>
      <summary>{title}</summary>
      {loaded && children(loaded)}
      <p role="status" className="money-flow-quiet">
        {hasFailed
          ? "That didn’t load. Check your connection, then close this and open it again."
          : open && !loaded && loading}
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
