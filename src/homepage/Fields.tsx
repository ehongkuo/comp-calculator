import { type ReactNode, useId, useState } from "react";
import type { Answers, Form } from "./answers";
import {
  type ChoiceQuestion,
  errorIn,
  LIKELY_SALARY,
  type NumberQuestion,
  parseNumber,
  questionsIn,
  STATE_OPTIONS,
  type StateQuestion,
  showNumber,
} from "./questions";

type Props = {
  form: Form | "basics";
  answers: Answers;
  onChange: (changes: Partial<Answers>) => void;
  /** Goes up each time they press Done, which shows what still needs fixing. */
  attempt?: number;
};

/** A group of questions in one column, each with its label above it. */
export function Questions({ form, answers, onChange, attempt = 0 }: Props) {
  return questionsIn(form, answers).map((q) => {
    if (q.kind === "state")
      return <StateField key={q.id} q={q} value={answers.state} onChange={onChange} />;
    if (q.kind === "choice")
      return <ChoiceField key={q.id} q={q} value={answers[q.id]} onChange={onChange} />;
    return (
      <NumberField key={q.id} q={q} value={answers[q.id]} attempt={attempt} onChange={onChange} />
    );
  });
}

function Field(props: {
  id: string;
  label: string;
  bad?: boolean;
  below?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={props.id}>{props.label}</label>
      <div className="field-box" data-bad={props.bad || undefined}>
        {props.children}
      </div>
      {props.below}
    </div>
  );
}

function NumberField(props: {
  q: NumberQuestion;
  value: number | null;
  attempt: number;
  onChange: Props["onChange"];
}) {
  const { q, value, attempt, onChange } = props;
  const id = useId();
  const [text, setText] = useState(showNumber(value));
  const [left, setLeft] = useState(false);
  const [seen, setSeen] = useState({ value, attempt });
  // The answer changed some other way, such as in another tab or by switching units.
  if (seen.value !== value) {
    setSeen({ value, attempt: seen.attempt });
    if (parseNumber(text) !== value) setText(showNumber(value));
  }
  if (seen.attempt !== attempt) {
    setSeen({ value, attempt });
    setLeft(true);
  }

  const error = errorIn(q, text);
  const shownError = left ? error : null;
  /** The picture follows the typing. A number we can't use changes nothing until it's fixed. */
  const save = (next: string, isDone: boolean) => {
    if (errorIn(q, next)) return;
    const n = next.trim() ? parseNumber(next) : null;
    if (q.id === "salary" && !isDone && (n ?? 0) < LIKELY_SALARY) return;
    if (n !== value) onChange({ [q.id]: n });
  };
  return (
    <Field
      id={id}
      label={q.label}
      bad={!!shownError}
      below={
        <>
          {shownError && (
            <p className="field-error" id={`${id}-error`}>
              {shownError}
            </p>
          )}
          {q.hint && (
            <p className="field-hint" id={`${id}-hint`}>
              {q.hint}
            </p>
          )}
        </>
      }
    >
      {q.before && <span aria-hidden="true">{q.before}</span>}
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={text}
        aria-invalid={!!shownError}
        aria-describedby={
          `${shownError ? `${id}-error ` : ""}${q.hint ? `${id}-hint` : ""}` || undefined
        }
        onChange={(e) => {
          setText(e.target.value);
          setLeft(false);
          save(e.target.value, false);
        }}
        onBlur={() => {
          setLeft(true);
          if (error) return;
          save(text, true);
          if (text.trim()) setText(showNumber(parseNumber(text)));
        }}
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
                  setLeft(false);
                  onChange(o.changes);
                }}
              />
              <b aria-hidden="true">{o.short}</b>
            </label>
          ))}
        </div>
      )}
    </Field>
  );
}

function ChoiceField(props: {
  q: ChoiceQuestion;
  value: string | null;
  onChange: Props["onChange"];
}) {
  const { q, value, onChange } = props;
  const name = useId();
  return (
    <fieldset className="field field-choice" aria-describedby={q.hint && `${name}-hint`}>
      <legend>{q.label}</legend>
      <div>
        {q.options.map((o) => (
          <label key={o.name}>
            <input
              type="radio"
              name={name}
              checked={value === o.value}
              onChange={() => onChange({ [q.id]: o.value })}
            />
            <span>
              {o.name}
              {o.heights && (
                <i aria-hidden="true">
                  {o.heights.map((percent, year) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: One bar for each year, always in this order.
                    <i key={year} style={{ height: `${percent * 2.4}%` }} />
                  ))}
                </i>
              )}
            </span>
          </label>
        ))}
      </div>
      {q.hint && (
        <p className="field-hint" id={`${name}-hint`}>
          {q.hint}
        </p>
      )}
    </fieldset>
  );
}

function StateField(props: {
  q: StateQuestion;
  value: string | null;
  onChange: Props["onChange"];
}) {
  const id = useId();
  return (
    <Field id={id} label={props.q.label}>
      <select
        id={id}
        autoComplete="off"
        value={props.value ?? ""}
        onChange={(e) => props.onChange({ state: e.target.value })}
      >
        <option value="" disabled>
          Choose a state
        </option>
        {STATE_OPTIONS.map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
      <svg width="16" height="10" viewBox="0 0 16 10" aria-hidden="true">
        <path d="m2 2 6 6 6-6" />
      </svg>
    </Field>
  );
}
