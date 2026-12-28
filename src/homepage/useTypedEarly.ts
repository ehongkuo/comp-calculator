import { type RefObject, useLayoutEffect, useRef } from "react";

/**
 * What they type while a group of questions loads, before its first field is there. Without this, the start of a number
 * is lost and the rest lands in the field, so $250,000 could become $50,000. Only keys pressed on the heading that
 * stands in for the field count. `group` is what's opening, and each one starts with nothing kept.
 */
export function useTypedEarly(
  group: object | null,
  isWaiting: boolean,
  heading: RefObject<HTMLHeadingElement | null>,
) {
  const kept = useRef("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: Another group starts over.
  useLayoutEffect(() => {
    if (!isWaiting) return;
    kept.current = "";
    const keep = (e: KeyboardEvent) => {
      if (e.target !== heading.current || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Backspace") kept.current = kept.current.slice(0, -1);
      else if (e.key.length === 1 && e.key !== " ") kept.current += e.key;
    };
    document.addEventListener("keydown", keep);
    return () => document.removeEventListener("keydown", keep);
  }, [group, isWaiting, heading]);
  return kept;
}

/** Puts it in the field, as if they'd typed it there. */
export function typeInto(field: HTMLInputElement, text: string) {
  field.setRangeText(text, 0, field.value.length, "end");
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
