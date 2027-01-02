import {
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { stateName } from "../flow/words";
import "../styles/opening.css";
import { BASICS } from "./basics";
import { errorIn, readTyped, STATE_OPTIONS, showNumber } from "./typed";

// The first visit: two questions, one at a time, with nothing else to look at. The picture comes after the second.

const SALARY = BASICS.salary();

type Props = {
  step: "salary" | "state";
  salary: number | null;
  onSalary: (salary: number) => void;
  onState: (code: string) => void;
  /** Off when something else on the page should be read first. */
  takesFocus: boolean;
};

export function Opening({ step, salary, onSalary, onState, takesFocus }: Props) {
  const box = useRef<HTMLElement>(null);
  // Kept here, so going back to the salary keeps what they typed for the state.
  const [place, setPlace] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: Each question takes the focus when it arrives.
  useEffect(() => {
    if (takesFocus) box.current?.querySelector("input")?.focus({ preventScroll: true });
  }, [step]);
  return (
    <section ref={box} className="opening" aria-label="Start here">
      {step === "salary" ? (
        <SalaryQuestion key={`salary ${salary}`} saved={salary} onDone={onSalary} />
      ) : (
        <StateQuestion key="state" text={place} setText={setPlace} onDone={onState} />
      )}
    </section>
  );
}

/** Less than this for a year is a mistake, such as pay for an hour or a salary in thousands. */
const LEAST = 1000;
/** Nobody means $180 a year, so two or three digits are thousands. */
const isShort = (text: string) => /^[2-9]\d$|^[1-9]\d\d$/.test(text);
const withCommas = (text: string) => {
  const [whole = "", ...cents] = text.replaceAll(",", "").split(".");
  return [whole && Number(whole).toLocaleString("en-US"), ...cents].join(".");
};
/** Adds the commas as they type. Anything that could be read two ways stays as they typed it. */
function tidy(next: string, before: string): string {
  const text = next.replace(/^\s*\$|\s+$/g, "");
  const k = /^(\d{1,4}(?:\.\d+)?)k$/i.exec(text.replaceAll(",", ""));
  if (k) return showNumber(Number(k[1]) * 1000);
  const count = (of: string) => of.split(",").length;
  const hasOnlyOurCommas = before === withCommas(before) && count(text) <= count(before);
  return hasOnlyOurCommas && /^[\d,]{1,12}(\.\d{0,2})?$/.test(text) ? withCommas(text) : text;
}

function SalaryQuestion(props: { saved: number | null; onDone: (salary: number) => void }) {
  const [text, setText] = useState(() => showNumber(props.saved));
  const [hasTried, setHasTried] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  /** How many digits are before the cursor, so new commas don't move it. */
  const [cursor, setCursor] = useState<{ after: number; isPastComma: boolean } | null>(null);
  /** What it said before a phone's keyboard began a word. Changing the text sooner would repeat it. */
  const settled = useRef(text);
  const settle = (typed: string, before: string) => {
    settled.current = tidy(typed, before);
    setText(settled.current);
  };
  const rest = isShort(text) ? ",000" : "";
  const { n } = readTyped(SALARY, text + rest);
  const error =
    errorIn(SALARY, text + rest) ||
    (n && n < LEAST ? "Enter the whole year, like 150,000 or 150k." : null);
  useLayoutEffect(() => {
    const { value } = input.current ?? { value: "" };
    if (!cursor) return;
    let at = 0;
    for (let seen = 0; at < value.length && seen < cursor.after; at++)
      if (value[at] !== ",") seen++;
    if (cursor.isPastComma && value[at] === ",") at++;
    input.current?.setSelectionRange(at, at);
  }, [cursor]);
  return (
    <BigQuestion
      label="What’s your yearly base salary?"
      go="Continue"
      text={`$${text}`}
      rest={rest}
      isReady={!error}
      hint="You can add stock and bonus after. What you type stays in this browser."
      error={hasTried ? error : null}
      onSubmit={() => {
        setHasTried(true);
        if (error) input.current?.focus();
        else props.onDone(n);
      }}
    >
      {(field) => (
        <>
          <span aria-hidden="true">$</span>
          <input
            {...field}
            ref={input}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="next"
            value={text}
            onChange={(e) => {
              const { value, selectionStart } = e.target;
              const { isComposing, inputType } = e.nativeEvent as InputEvent;
              setHasTried(false);
              if (isComposing) return setText(value);
              settle(value, inputType === "insertFromPaste" ? "" : settled.current);
              const before = value.slice(0, selectionStart ?? value.length);
              if (settled.current !== value)
                setCursor({
                  after: /k$/i.test(value) ? 99 : before.replace(/[,$\s]/g, "").length,
                  isPastComma: inputType === "deleteContentForward",
                });
            }}
            onCompositionEnd={(e) => settle(e.currentTarget.value, settled.current)}
            onBlur={() => rest && settle(text + rest, "")}
          />
        </>
      )}
    </BigQuestion>
  );
}

const MOST_SHOWN = 5;
/** Before they type, the states where the most people are paid this way. */
const COMMON = ["CA", "NY", "TX", "WA", "MA"];

/** The states that fit what they typed: a code, then names that start with it, then other words that do. */
export function findStates(text: string): string[] {
  const typed = text
    .trim()
    .toLowerCase()
    .replaceAll(".", "")
    .replace(/^nyc$|^new york c.*/, "new york")
    .replace(/^washington,? d.*/, "dc");
  if (!typed) return COMMON;
  const rank = ([code, name]: [string, string]) => {
    const words = name.toLowerCase();
    if (code.toLowerCase() === typed) return 0;
    if (words.startsWith(typed)) return 1;
    return words.split(" ").some((word) => word.startsWith(typed)) ? 2 : 3;
  };
  return STATE_OPTIONS.map((option) => ({ code: option[0], rank: rank(option) }))
    .filter((s) => s.rank < 3)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MOST_SHOWN)
    .map((s) => s.code);
}

function StateQuestion(props: {
  text: string;
  setText: (text: string) => void;
  onDone: (code: string) => void;
}) {
  const { text, setText, onDone } = props;
  const list = useId();
  const input = useRef<HTMLInputElement>(null);
  /** Nothing is chosen for them until they type, or go down the list. */
  const [at, setAt] = useState(text.trim() ? 0 : -1);
  const [hasTried, setHasTried] = useState(false);
  const found = useMemo(() => findStates(text), [text]);
  const isTyped = text.trim() !== "";
  const chosen = found[at];
  const name = chosen ? stateName(chosen) : "";
  const startsIt = name.toLowerCase().startsWith(text.trim().toLowerCase());
  const error = chosen
    ? null
    : !isTyped
      ? "Type a state, or pick one below."
      : "No state matches that. Try its name or two letters, like TX.";
  return (
    <BigQuestion
      label="What state do you work in?"
      go="See where it goes"
      text={text}
      rest={name && (startsIt ? name.slice(text.length) : ` ${name}`)}
      isReady={chosen != null}
      hint="Working from home? Use the state you’re in."
      error={hasTried ? error : null}
      onSubmit={() => {
        setHasTried(true);
        if (chosen) onDone(chosen);
        else input.current?.focus();
      }}
      below={
        found.length > 0 && (
          <div id={list} role="listbox" aria-label="States">
            {found.map((code, i) => (
              // biome-ignore lint/a11y/useKeyWithClickEvents: The arrow keys and Enter choose it from the field.
              <div
                key={code}
                id={`${list}-${code}`}
                role="option"
                tabIndex={-1}
                aria-selected={i === at}
                // The field keeps the focus.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onDone(code)}
              >
                {stateName(code)}
              </div>
            ))}
          </div>
        )
      }
    >
      {(field) => (
        <input
          {...field}
          ref={input}
          type="text"
          role="combobox"
          aria-expanded={found.length > 0}
          aria-controls={list}
          aria-autocomplete="both"
          aria-activedescendant={chosen && `${list}-${chosen}`}
          autoComplete="off"
          autoCapitalize="words"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setAt(e.target.value.trim() ? 0 : -1);
            setHasTried(false);
          }}
          onKeyDown={(e) => {
            const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
            if (!move || !found.length) return;
            e.preventDefault();
            setAt((Math.max(at, move < 0 ? 0 : -1) + move + found.length) % found.length);
          }}
        />
      )}
    </BigQuestion>
  );
}

/** One question with its answer in very large type, and a thin arrow to go on. */
function BigQuestion(props: {
  label: string;
  /** What the arrow does, for people who can't see it. */
  go: string;
  text: string;
  /** The end of the answer, filled in behind what they typed. */
  rest: string;
  isReady: boolean;
  hint: string;
  error: string | null;
  onSubmit: () => void;
  below?: ReactNode;
  children: (field: {
    id: string;
    "aria-describedby": string;
    "aria-invalid": boolean;
  }) => ReactNode;
}) {
  const { text, rest, error } = props;
  const id = useId();
  return (
    <form
      noValidate
      data-ready={props.isReady || undefined}
      onSubmit={(e) => {
        e.preventDefault();
        props.onSubmit();
      }}
    >
      <h2>
        <label htmlFor={id}>{props.label}</label>
      </h2>
      <div className="opening-line">
        {/* The type shrinks until the whole answer fits on one line. */}
        <div
          className="opening-answer"
          style={{ "--length": Math.max(4, text.length + rest.length) } as React.CSSProperties}
        >
          <div
            className="opening-rest"
            data-names={props.below != null || undefined}
            aria-hidden="true"
          >
            <i>{text}</i>
            <b key={rest}>{rest}</b>
          </div>
          {props.children({
            id,
            "aria-describedby": `${id}-say`,
            "aria-invalid": error != null,
          })}
        </div>
        <button type="submit" className="opening-go" aria-label={props.go}>
          <svg viewBox="0 0 100 60" aria-hidden="true">
            <path d="M2 30h95M71 4l26 26-26 26" />
          </svg>
        </button>
      </div>
      <p id={`${id}-say`} role="status" className={error ? "field-error" : "home-quiet"}>
        {error ?? props.hint}
      </p>
      {props.below}
    </form>
  );
}
