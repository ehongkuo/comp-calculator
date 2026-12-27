import { useState } from "react";
import { type Answers, type Form, offered } from "./answers";
import type { offers } from "./DatesAndMoves";
import { ASKS, type Next, nextQuestion } from "./next";
import type { DatesForm } from "./savedDates";
import { NAMES } from "./words";

/** One suggested question. Everything else they could add waits behind a button. */
export function NextQuestion(props: {
  answers: Answers;
  tried: ReadonlySet<Next>;
  onAdd: (form: Form) => void;
  /** Dates and moves they could add. Never suggested, only listed. */
  dates: ReturnType<typeof offers>;
  onDates: (form: DatesForm, from: string) => void;
  onDropPrice: () => void;
}) {
  const { answers, tried, onAdd, dates, onDates } = props;
  const [isOpen, setOpen] = useState(false);
  const next = nextQuestion(answers, tried);
  const others = [
    ...offered(answers)
      .filter((form) => form !== next)
      .map((form) => ({
        name: NAMES[form].name,
        mark: { "data-add": form },
        open: () => onAdd(form),
      })),
    ...dates.map(({ name, form }) => ({
      name,
      mark: { "data-dates-add": form.kind },
      open: () => onDates(form, `[data-dates-add="${form.kind}"]`),
    })),
  ];
  if (!next && !others.length) return null;
  return (
    <section className="next" aria-label="What to look at next">
      {next && (
        <>
          <h2>{ASKS[next].question}</h2>
          {ASKS[next].text && <p className="home-quiet">{ASKS[next].text}</p>}
          <button
            type="button"
            className="home-main"
            data-add={next}
            onClick={() => (next === "price" ? props.onDropPrice() : onAdd(next))}
          >
            {ASKS[next].button}
          </button>
        </>
      )}
      {others.length > 0 && !isOpen && (
        <button type="button" className="home-link" data-more onClick={() => setOpen(true)}>
          Add something else
        </button>
      )}
      {isOpen && others.length > 0 && (
        <ul>
          {others.map(({ name, mark, open }, i) => (
            <li key={name}>
              <button
                type="button"
                className="home-link"
                {...mark}
                // The button they pressed is gone, so focus moves to the first thing it showed.
                ref={i === 0 ? focusOnce : undefined}
                onClick={open}
              >
                {name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const focusOnce = (button: HTMLButtonElement | null) => button?.focus({ preventScroll: true });
