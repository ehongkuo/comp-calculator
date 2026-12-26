import { useState } from "react";
import { type Answers, type Form, has, PIECES } from "./answers";
import { ASKS, type Next, nextQuestion } from "./next";
import { NAMES } from "./words";

/** One suggested question. Everything else they could add waits behind a button. */
export function NextQuestion(props: {
  answers: Answers;
  tried: ReadonlySet<Next>;
  onAdd: (form: Form) => void;
  onDropPrice: () => void;
}) {
  const { answers, tried, onAdd } = props;
  const [isOpen, setOpen] = useState(false);
  const next = nextQuestion(answers, tried);
  const others = PIECES.filter((form) => form !== next && !has(form, answers));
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
        <button type="button" className="home-link" onClick={() => setOpen(true)}>
          Add something else
        </button>
      )}
      {isOpen && others.length > 0 && (
        <ul>
          {others.map((form, i) => (
            <li key={form}>
              <button
                type="button"
                className="home-link"
                data-add={form}
                // The button they pressed is gone, so focus moves to the first thing it showed.
                ref={i === 0 ? focusOnce : undefined}
                onClick={() => onAdd(form)}
              >
                {NAMES[form].name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const focusOnce = (button: HTMLButtonElement | null) => button?.focus({ preventScroll: true });
