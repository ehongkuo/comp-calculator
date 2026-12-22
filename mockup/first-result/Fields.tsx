import { useId, useState } from "react";
import type { Answers } from "../../src/homepage/answers";
import {
  errorIn,
  type NumberQuestion,
  readTyped,
  STATE_OPTIONS,
  showIn,
} from "../../src/homepage/questions";

// The app's fields, simplified: nothing here is saved.

export function NumberField(props: {
  q: NumberQuestion;
  value: number | null;
  onChange: (changes: Partial<Answers>) => void;
  onDone?: () => void;
  /** Shows what still needs fixing. */
  isChecked?: boolean;
  focus?: boolean;
}) {
  const { q, value } = props;
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const [left, setLeft] = useState(false);
  const text = typed ?? showIn(q, value);
  const error = left || props.isChecked ? errorIn(q, text) : null;
  return (
    <div className="field">
      <label htmlFor={id}>{q.label}</label>
      <div className="field-box" data-bad={!!error || undefined}>
        {q.before && <span aria-hidden="true">{q.before}</span>}
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={text}
          // biome-ignore lint/a11y/noAutofocus: They pressed a button to open this field.
          autoFocus={props.focus}
          aria-invalid={!!error}
          onChange={(e) => {
            setTyped(e.target.value);
            setLeft(false);
            const next = e.target.value;
            const { n, unit } = next.trim() ? readTyped(q, next) : { n: null };
            if (!errorIn(q, next))
              props.onChange({ [q.id]: n, ...(unit && q.units && { [q.units.id]: unit }) });
          }}
          onKeyDown={(e) => e.key === "Enter" && props.onDone?.()}
          onBlur={() => setLeft(true)}
        />
        {q.after && <span aria-hidden="true">{q.after}</span>}
        {q.units && (
          <div className="field-units" role="radiogroup" aria-label={`${q.label}, unit`}>
            {q.units.options.map((o) => (
              <label key={o.value}>
                <input
                  type="radio"
                  name={`${id}-unit`}
                  aria-label={o.name}
                  checked={q.units?.chosen === o.value}
                  onChange={() => {
                    setTyped(null);
                    props.onChange(o.changes);
                  }}
                />
                <b aria-hidden="true">{o.short}</b>
              </label>
            ))}
          </div>
        )}
      </div>
      {error && <p className="field-error">{error}</p>}
      {q.hint && <p className="field-hint">{q.hint}</p>}
    </div>
  );
}

/** New York is two choices, so the city's tax is an answer and never a guess. */
export function StateField(props: {
  value: string;
  onChange: (state: string, city: Answers["city"]) => void;
  /** For ../salary-first, where a result doesn't need a state. */
  isOptional?: boolean;
  hint?: string | undefined;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>State you live and work in</label>
      <div className="field-box">
        <select
          id={id}
          value={props.value}
          onChange={(e) => {
            const [state = "", city] = e.target.value.split(" ");
            props.onChange(state, (city as "yes" | "no" | undefined) ?? null);
          }}
        >
          <option value="" disabled={!props.isOptional}>
            Choose a state
          </option>
          {STATE_OPTIONS.flatMap(([code, name]) =>
            code === "NY"
              ? [
                  <option key="city" value="NY yes">
                    New York City
                  </option>,
                  <option key="outside" value="NY no">
                    New York, outside the city
                  </option>,
                ]
              : [
                  <option key={code} value={code}>
                    {name}
                  </option>,
                ],
          )}
        </select>
        <svg width="16" height="10" viewBox="0 0 16 10" aria-hidden="true">
          <path d="m2 2 6 6 6-6" />
        </svg>
      </div>
      {props.hint && <p className="field-hint">{props.hint}</p>}
    </div>
  );
}
