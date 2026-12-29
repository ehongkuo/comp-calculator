import { type ReactNode, useId, useRef, useState } from "react";
import { type Answers, GRANT_YEARS } from "./answers";
import { afterClick } from "./Fields";

type GrantYears = Answers["grantYears"];
export type YearsProps = {
  /** The label the box finishes, such as "Stock grant, total over". */
  label: ReactNode;
  /** Null for a saved schedule longer than we ask about. The box is blank then, and can stay that way. */
  value: GrantYears;
  /** Goes up each time they press Done. */
  attempt: number;
  onChange: (years: NonNullable<GrantYears>) => void;
};

const read = (text: string) => GRANT_YEARS.find((years) => years === text.trim());

/** A label that ends in a small box for the number of years, as in "Stock grant, total over [4] years". */
export function Years({ label, value, attempt, onChange }: YearsProps) {
  const id = useId();
  /** What they're typing, while it isn't saved. */
  const [typed, setTyped] = useState<string | null>(null);
  const [left, setLeft] = useState(false);
  const [seen, setSeen] = useState(attempt);
  if (seen !== attempt) {
    setSeen(attempt);
    setLeft(true);
  }
  /** The years before the last digit, which "12" goes back to: its 1 was saved on the way. */
  const before = useRef<GrantYears>(null);
  const isBlankFine = value == null && !typed?.trim();
  const isWrong = left && typed != null && !read(typed) && !isBlankFine;
  const save = (years: GrantYears) => {
    if (years && years !== value) onChange(years);
  };
  return (
    <>
      <div className="field-line">
        {label}
        <div className="field-box" data-bad={isWrong || undefined}>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            data-inline
            aria-label="Years the grant covers"
            aria-invalid={isWrong}
            aria-describedby={isWrong ? id : undefined}
            value={typed ?? value ?? ""}
            // One digit, so the next one typed replaces it.
            onClick={(e) => e.currentTarget.select()}
            onChange={(e) => {
              const text = e.target.value;
              const years = read(text);
              // A longer schedule can't be brought back, so it waits until they leave.
              const isSaved = !!years && value != null;
              setTyped(isSaved ? null : text);
              setLeft(false);
              if (isSaved) {
                before.current = value;
                save(years);
              } else if (text.trim()) {
                save(before.current);
                before.current = null;
              }
            }}
            onBlur={() => {
              before.current = null;
              if (typed && read(typed)) {
                save(read(typed) ?? null);
                setTyped(null);
              }
              afterClick(() => setLeft(true));
            }}
          />
        </div>
        <span aria-hidden="true">{value === "1" ? "year" : "years"}</span>
      </div>
      {isWrong && (
        <p className="field-error" id={id}>
          Enter 1 to 6 years.
        </p>
      )}
    </>
  );
}
