import { useState } from "react";
import type { Year } from "./flow";
import { type Guess, rulesText, type Topic } from "./words";

/** The rest wait behind a button so the list stays short. */
const FIRST = 3;

/**
 * What we assumed. Tapping one opens the question that replaces it, and then it leaves the list. One we have no question
 * for opens "How we worked this out".
 */
export function GuessList(props: {
  guesses: Guess[];
  year: Year;
  isPhone: boolean;
  onTopic: (topic: Topic) => void;
  /** Opens "How we worked this out", which explains the tax rules and anything that can't be changed. */
  onRules: () => void;
}) {
  const [showsAll, setShowsAll] = useState(false);
  const asked = props.guesses.flatMap((g) => (g.asks ? [{ ...g.asks, text: g.text }] : []));
  // Hiding a single row would save nothing, since the button takes a row too.
  const isShort = !showsAll && asked.length > FIRST + 1;
  const listed = isShort ? asked.slice(0, FIRST) : asked;
  return (
    <section className="guesses" data-rows={props.isPhone || undefined} aria-label="We assumed">
      <h3>We assumed</h3>
      <ul>
        {listed.map(({ topic, name, value, text }, i) => (
          <li key={text}>
            <button
              type="button"
              data-topic={topic ?? undefined}
              // The button they pressed is gone, so focus moves to the first guess it showed.
              ref={showsAll && i === FIRST ? focusOnce : undefined}
              onClick={() => (topic ? props.onTopic(topic) : props.onRules())}
            >
              {props.isPhone ? (
                <>
                  <span>{name}</span> <b>{value}</b>
                </>
              ) : (
                <b>{text}</b>
              )}
            </button>
          </li>
        ))}
        {isShort && (
          <li>
            <button type="button" aria-expanded={false} onClick={() => setShowsAll(true)}>
              <b>Show {asked.length - FIRST} more guesses</b>
            </button>
          </li>
        )}
        <li>
          <button type="button" onClick={props.onRules}>
            {props.isPhone ? (
              <>
                <span>Tax rules</span>{" "}
                <b>
                  {props.year.taxYear}
                  {!props.year.isCalendar && ", full years"}
                </b>
              </>
            ) : (
              <b>{rulesText(props.year)}</b>
            )}
          </button>
        </li>
      </ul>
    </section>
  );
}

const focusOnce = (button: HTMLButtonElement | null) => button?.focus({ preventScroll: true });
