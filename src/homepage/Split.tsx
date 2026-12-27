import { useId, useState } from "react";
import { afterClick, Field } from "./Fields";
import { checkSplit } from "./questions";
import { showNumber } from "./typed";

/** A year they left blank, or that we couldn't read, is NaN. */
const showPercent = (n = NaN) => showNumber(Number.isNaN(n) ? null : n, 3);
export type SplitProps = {
  years: number;
  value: number[] | null;
  /** Goes up each time they press Done. */
  attempt: number;
  onChange: (yearly: number[]) => void;
};
/** The percent that arrives in each year. The record takes it once the years add up to 100%. */
export function Split(props: SplitProps) {
  const { years, attempt } = props;
  const id = useId();
  const [texts, setTexts] = useState(() =>
    Array.from({ length: years }, (_, i) => showPercent(props.value?.[i])),
  );
  const [left, setLeft] = useState(false);
  const [seen, setSeen] = useState(attempt);
  if (seen !== attempt) {
    setSeen(attempt);
    setLeft(true);
  }

  const { isDone, isBad, text } = checkSplit(texts);
  const isWrong = left && !isDone;
  return (
    <fieldset
      className="field-split"
      aria-label="Percent that arrives each year"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) afterClick(() => setLeft(true));
      }}
    >
      <div>
        {texts.map((typed, year) => (
          <Field
            // biome-ignore lint/suspicious/noArrayIndexKey: One field for each year, always in this order.
            key={year}
            id={`${id}-${year}`}
            label={`Year ${year + 1}`}
            bad={isWrong && !!isBad[year]}
          >
            <input
              id={`${id}-${year}`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={typed}
              aria-invalid={isWrong && isBad[year]}
              aria-describedby={`${id}-sum`}
              onChange={(e) => {
                const next = texts.with(year, e.target.value);
                setTexts(next);
                setLeft(false);
                props.onChange(checkSplit(next).yearly);
              }}
            />
            <span aria-hidden="true">%</span>
          </Field>
        ))}
      </div>
      <p className={isWrong ? "field-error" : "field-hint"} id={`${id}-sum`}>
        {text}
      </p>
    </fieldset>
  );
}
