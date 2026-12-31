import { useState } from "react";
import type { Answers, Form } from "./answers";
import type { offers } from "./DatesAndMoves";
import { alsoOffered, askFor, type Next, nextQuestion } from "./next";
import type { DatesForm } from "./readDates";
import { NAMES } from "./words";

/** One suggested question, and the next few kinds of pay to add. The less common ones wait behind a button. */
export function NextQuestion(props: {
  answers: Answers;
  tried: ReadonlySet<Next>;
  canGoBack: boolean;
  /** There's a lot on screen already, so only the question. What it's about is said once they open it. */
  isBrief: boolean;
  /** They've only given their salary and state, so everything else still waits behind the button. */
  isFirstResult: boolean;
  onAdd: (form: Form) => void;
  /** Dates and moves they could add. Never suggested, only listed. */
  dates: ReturnType<typeof offers>;
  onDates: (form: DatesForm, from: string) => void;
  /** They want to see another share price. */
  onTryPrice: (to: "price" | "grantPrice") => void;
}) {
  const { answers, tried, onAdd, dates, onDates } = props;
  const [isOpen, setOpen] = useState(false);
  const next = nextQuestion(answers, tried, props.canGoBack);
  const ask = next && askFor(next, answers);
  const { shown, rest } = alsoOffered(answers, tried, next, !props.isFirstResult);
  const adding = (form: Form & Next) => ({
    name: form === "signOn" ? "Sign-on" : NAMES[form].name,
    label: askFor(form, answers).button,
    mark: { "data-add": form },
    open: () => onAdd(form),
  });
  const first = shown.map(adding);
  const others = [
    ...rest.map(adding),
    ...dates.map(({ name, form }) => ({
      name,
      label: undefined,
      mark: { "data-dates-add": form.kind },
      open: () => onDates(form, `[data-dates-add="${form.kind}"]`),
    })),
  ];
  const listed = isOpen ? [...first, ...others] : first;
  if (!next && !first.length && !others.length) return null;
  return (
    <section className="next" aria-label="What to look at next">
      {next && ask && (
        <>
          <h2>{ask.question}</h2>
          {ask.text && !props.isBrief && <p className="home-quiet">{ask.text}</p>}
          <button
            type="button"
            className="home-main"
            data-add={next}
            onClick={() =>
              next === "price" || next === "grantPrice" ? props.onTryPrice(next) : onAdd(next)
            }
          >
            {ask.button}
          </button>
        </>
      )}
      <div className="add-pay">
        <div>
          {listed.map(({ name, label, mark, open }, i) => (
            <button
              key={name}
              type="button"
              aria-label={label}
              {...mark}
              // The button they pressed is gone, so focus moves to the first thing it showed.
              ref={isOpen && i === first.length ? focusOnce : undefined}
              onClick={open}
            >
              {name}
            </button>
          ))}
          {others.length > 0 && !isOpen && (
            <button
              type="button"
              className="home-link"
              data-more
              aria-label={first.length ? "More to add" : undefined}
              onClick={() => setOpen(true)}
            >
              {first.length ? "More" : "Add something else"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

const focusOnce = (button: HTMLButtonElement | null) => button?.focus({ preventScroll: true });
