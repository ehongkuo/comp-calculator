import { type RefObject, useCallback, useLayoutEffect, useRef } from "react";

/** Pressed along with other keys, or on their own by accident. They type nothing. */
const MODIFIERS = ["Shift", "Control", "Alt", "AltGraph", "Meta", "CapsLock"];

/**
 * What they type while a group of questions loads, before its first field is there. Without this, the start of a number
 * is lost and the rest lands in the field, so $250,000 could become $50,000.
 *
 * It only counts as one plain run of typing on the heading that stands in for the field. Once they press or click
 * anything else, they may mean another field, and two answers could join into one number. Then all of it is dropped:
 * an empty field is easy to see, and a wrong amount isn't.
 *
 * Returns what takes the text, and leaves none behind. It gives null if the text was dropped. `group` is what's opening,
 * and each one starts over.
 */
export function useTypedEarly(
  group: object | null,
  isWaiting: boolean,
  heading: RefObject<HTMLHeadingElement | null>,
) {
  const kept = useRef<string | null>("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: Another group starts over.
  useLayoutEffect(() => {
    if (!isWaiting) return;
    kept.current = "";
    const drop = () => {
      kept.current = null;
    };
    const onKey = (e: KeyboardEvent) => {
      // Still holding the Enter that opened this.
      if (MODIFIERS.includes(e.key) || (e.key === "Enter" && e.repeat)) return;
      const isPlain = !(e.ctrlKey || e.metaKey || e.altKey);
      if (kept.current == null) return;
      if (isPlain && e.key === "Backspace") kept.current = kept.current.slice(0, -1);
      else if (isPlain && e.key.length === 1 && e.key !== " ") kept.current += e.key;
      else drop();
    };
    const onFocus = (e: FocusEvent) => e.target !== heading.current && drop();
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", drop, true);
    document.addEventListener("focusin", onFocus);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", drop, true);
      document.removeEventListener("focusin", onFocus);
    };
  }, [group, isWaiting, heading]);
  return useCallback(() => {
    const text = kept.current;
    kept.current = "";
    return text;
  }, []);
}

/** Puts it in the field, as if they'd typed it there. */
export function typeInto(field: HTMLInputElement, text: string) {
  field.setRangeText(text, 0, field.value.length, "end");
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
