import { type ReactNode, type RefObject, useId, useRef, useState } from "react";
import { type Answers, GRANT_YEARS } from "./answers";
import { afterClick, onRelease } from "./Fields";

type GrantYears = Answers["grantYears"];
export type YearsProps = {
  /** The label the box finishes, such as "Stock grant, total over". */
  label: ReactNode;
  /** Null for a saved schedule longer than we ask about. The box is blank then, and can stay that way. */
  value: GrantYears;
  /** Goes up each time they press Done. */
  attempt: number;
  /** Null only with `isNeeded`. */
  onChange: (years: GrantYears) => void;
  /**
   * For a grant that isn't saved yet, whose length nobody has said. Everything typed is passed on, null when we can't use
   * it. While this is true a blank box is a mistake too, and while it's false nothing is.
   */
  isNeeded?: boolean;
  field?: RefObject<HTMLInputElement | null>;
};

const read = (text: string) => GRANT_YEARS.find((years) => years === text.trim());

/** A label that ends in a small box for the number of years, as in "Stock grant, total over [4] years". */
export function Years({ label, value, attempt, onChange, isNeeded, field }: YearsProps) {
  const id = useId();
  /** What they're typing, while it isn't saved. */
  const [typed, setTyped] = useState<string | null>(null);
  const [left, setLeft] = useState(false);
  const [seen, setSeen] = useState(attempt);
  if (seen !== attempt) {
    setSeen(attempt);
    setLeft(true);
  }
  const shown = typed ?? value ?? "";
  /**
   * The years before the digit just saved. "12" goes back to them, since its 1 was saved on the way. When the digit is
   * what's left of a mistake, erasing it or making another goes back to them too.
   */
  const before = useRef<{ years: GrantYears; isLeftover: boolean } | null>(null);
  const isBlankFine = !isNeeded && value == null && !typed?.trim();
  const isWrong =
    left && isNeeded !== false && (isNeeded || typed != null) && !read(shown) && !isBlankFine;
  const save = (years: GrantYears | undefined) => {
    if (years && years !== value) onChange(years);
  };
  return (
    <>
      <div className="field-line">
        {label}
        <div className="field-box" data-bad={isWrong || undefined}>
          <input
            ref={field}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            data-inline
            aria-label="Years the grant covers"
            aria-invalid={isWrong}
            aria-describedby={isWrong ? id : undefined}
            value={shown}
            // One digit, so the next one typed replaces it.
            onClick={(e) => {
              const box = e.currentTarget;
              box.select();
              // Clicking text that was already selected drops the selection just after this.
              if (isNeeded != null) setTimeout(() => box.select());
            }}
            // Unlike a change, this also hears the same number typed over itself.
            onInput={(e) => {
              if (isNeeded == null) return;
              const text = e.currentTarget.value;
              const years = read(text) ?? null;
              setTyped(years ? null : text);
              setLeft(false);
              onChange(years);
            }}
            onChange={(e) => {
              if (isNeeded != null) return;
              const text = e.target.value;
              const isErasing = (e.nativeEvent as InputEvent).inputType?.startsWith("delete");
              // One that would replace a longer schedule waits until they leave, since that can't be brought back.
              const isSaved = !!read(text) && value != null;
              const isGrowing = text.length > shown.length && text.includes(shown);
              const last = before.current;
              setTyped(isSaved ? null : text);
              setLeft(false);
              if (isSaved) save(read(text));
              else if (isGrowing || last?.isLeftover) save(last?.years);
              before.current = isSaved
                ? {
                    years: last?.isLeftover ? last.years : value,
                    isLeftover: !!isErasing && !read(shown),
                  }
                : null;
            }}
            onBlur={() => {
              before.current = null;
              if (typed && read(typed))
                onRelease(() => {
                  save(read(typed));
                  setTyped(null);
                });
              if (isNeeded !== false) afterClick(() => setLeft(true));
            }}
          />
        </div>
        <span aria-hidden="true">{read(shown) === "1" ? "year" : "years"}</span>
      </div>
      {isWrong && (
        <p className="field-error" id={id}>
          Enter 1 to 6 years.
        </p>
      )}
    </>
  );
}
