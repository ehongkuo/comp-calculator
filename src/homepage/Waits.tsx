import { useId, useRef } from "react";
import { flushSync } from "react-dom";
import type { ChoiceQuestion } from "./typed";

export type WaitsProps = { q: ChoiceQuestion; value: string | null; onAsk: () => void };

/** A question waiting its turn: what it's set to, and a button that asks it in place of the other. */
export function Waits(props: WaitsProps) {
  const { q, value, onAsk } = props;
  const field = useRef<HTMLDivElement>(null);
  const id = useId();
  const chosen = value != null && q.options.find((o) => o.value === value)?.name;
  return (
    <div className="field-waits" ref={field}>
      <button
        type="button"
        className="home-link"
        aria-describedby={id}
        onClick={() => {
          const before = field.current?.previousElementSibling;
          const after = field.current?.nextElementSibling;
          flushSync(onAsk);
          // The button is gone, so go to the question that took its place.
          const asked = before?.isConnected
            ? before.nextElementSibling
            : after?.previousElementSibling;
          asked?.querySelector<HTMLInputElement>(":checked")?.focus();
        }}
      >
        {q.turn}
      </button>
      <p className="field-hint" id={id}>
        {chosen || q.hint}
      </p>
    </div>
  );
}
