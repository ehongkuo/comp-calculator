import { type ReactNode, useId } from "react";
import { DATE_RANGE } from "./dates";
import { Field } from "./Fields";
import { type NumberRules, readTyped, STATE_OPTIONS, showIn } from "./questions";

// The fields for dates, moves and earlier pay. Each shows what's typed, and its mistake beside it.

type Props = {
  value: string;
  error?: string | undefined;
  hint?: string | undefined;
  /** Where to start, when the group opens with something blank. */
  isFirst: boolean;
  /** `isBroken` is a date that's half typed or doesn't exist. */
  onChange: (value: string, isBroken?: boolean) => void;
  onLeave: (input: HTMLInputElement) => void;
};

function useField({ error, hint, isFirst }: Props) {
  const id = useId();
  return {
    below: (
      <>
        {error && (
          <p className="field-error" id={`${id}-error`}>
            {error}
          </p>
        )}
        {hint && (
          <p className="field-hint" id={`${id}-hint`}>
            {hint}
          </p>
        )}
      </>
    ) as ReactNode,
    input: {
      id,
      "aria-invalid": !!error,
      "aria-describedby":
        [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined,
      "data-first": isFirst || undefined,
    },
  };
}

export function DateField(props: Props & { label: string }) {
  const { below, input } = useField(props);
  return (
    <Field id={input.id} label={props.label} bad={!!props.error} below={below}>
      <input
        {...input}
        {...DATE_RANGE}
        type="date"
        autoComplete="off"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value, e.target.validity.badInput)}
        onBlur={(e) => props.onLeave(e.target)}
      />
    </Field>
  );
}

export function NumberText(props: Props & { rules: NumberRules }) {
  const { rules } = props;
  const { below, input } = useField({ ...props, hint: rules.hint });
  return (
    <Field id={input.id} label={rules.label} bad={!!props.error} below={below}>
      {rules.before && <span aria-hidden="true">{rules.before}</span>}
      <input
        {...input}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        onBlur={(e) => {
          const { n } = readTyped(rules, props.value);
          const tidy = showIn(rules, n);
          // "60k" becomes "60,000".
          if (!Number.isNaN(n) && tidy !== props.value) props.onChange(tidy);
          props.onLeave(e.target);
        }}
      />
      {rules.after && <span aria-hidden="true">{rules.after}</span>}
    </Field>
  );
}

export function StateSelect(props: Props & { label: string }) {
  const { below, input } = useField(props);
  return (
    <Field id={input.id} label={props.label} bad={!!props.error} below={below}>
      <select
        {...input}
        autoComplete="off"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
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
