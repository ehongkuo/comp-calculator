import {
  type ComponentType,
  Fragment,
  lazy,
  type ReactNode,
  Suspense,
  useId,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { fillsSoFar } from "../lookup/fills";
import type { Answers, Form } from "./answers";
import { NO_NEXT_MATCH } from "./matchAndPlan";
import type { SplitProps } from "./Split";
import {
  type ChoiceQuestion,
  errorIn,
  LIKELY_SALARY,
  type NumberQuestion,
  type Question,
  readTyped,
  STATE_OPTIONS,
  type StateQuestion,
  showIn,
} from "./typed";
import type { Asking } from "./useAnswers";
import type { YearsProps } from "./Years";

type Props = {
  form: Form | "basics";
  /** What the group asks right now. `opened` is the answers when it opened. */
  ask: (answers: Answers, saved: Answers, opened: Answers) => Question[];
  /** Asks for each year's percent. Only the groups that load later need it. */
  Split?: ComponentType<SplitProps>;
  /** Asks for a number of years inside a label. Loads later too. */
  Years?: ComponentType<YearsProps>;
  asking: Asking;
  /** Goes up each time they press Done, which shows what still needs fixing. */
  attempt?: number;
};

/** Only in `npm run dev` with a key. Every use asks for the flag itself, so a build leaves all of it out. */
const PriceLookup = import.meta.env.PRICE_LOOKUP
  ? lazy(() => import("../lookup/PriceLookup").then((all) => ({ default: all.PriceLookup })))
  : null;

/** A group of questions in one column, each with its label above it. */
export function Questions({ form, ask, Split, Years, asking, attempt = 0 }: Props) {
  const { answers, saved, change } = asking;
  const [opened] = useState(saved);
  const questions = ask(answers, saved, opened);
  const [turn, setTurn] = useState<Question["id"] | null>(null);
  const turns = questions.filter((q) => q.kind === "choice" && q.turn);
  const waiting = turns.filter((q, i) => (turn ? q.id !== turn : i > 0));
  const fields = questions.map((q) => {
    if (q.kind === "state")
      return (
        <StateField
          key={q.id}
          q={q}
          value={answers[q.id]}
          isNext={form === "basics" && saved.salary != null}
          onChange={change}
        />
      );
    if (q.kind === "choice" && waiting.includes(q))
      return <Waits key={q.id} q={q} value={answers[q.id]} onAsk={() => setTurn(q.id)} />;
    if (q.kind === "choice")
      return (
        <ChoiceField key={q.id} q={q} value={answers[q.id]} onChange={change}>
          {q.splitInto && Split && (
            <Split
              key={q.splitInto}
              years={q.splitInto}
              value={answers.yearly}
              attempt={attempt}
              onChange={(yearly) => change({ yearly })}
            />
          )}
        </ChoiceField>
      );
    // A tax rate's field starts over with each state, along with anything half typed in it.
    const key =
      q.id === "rate"
        ? `rate ${answers.state}`
        : q.id === "homeRate"
          ? `rate ${answers.home}`
          : import.meta.env.PRICE_LOOKUP && q.id === "price"
            ? `price ${fillsSoFar()}`
            : q.id;
    const answer = answers[q.id];
    const value = answer === "max" ? (q.max?.fills ?? null) : answer;
    const field = (
      <NumberField
        key={key}
        q={q}
        value={value}
        attempt={attempt}
        asking={asking}
        above={
          q.labelToYears && Years
            ? (id) => (
                <Years
                  label={<label htmlFor={id}>{q.labelToYears}</label>}
                  value={answers.grantYears}
                  attempt={attempt}
                  onChange={(grantYears) => change({ grantYears })}
                />
              )
            : undefined
        }
      />
    );
    if (!import.meta.env.PRICE_LOOKUP || !PriceLookup || q.id !== "price") return field;
    return (
      <Fragment key={q.id}>
        {field}
        <Suspense>
          <PriceLookup price={answers.price} onPrice={(price) => change({ price })} />
        </Suspense>
      </Fragment>
    );
  });
  return form === "match" ? (
    <>
      {fields}
      <SecondStep isOpen={answers.isNextMatchOpen} onChange={change} />
    </>
  ) : (
    fields
  );
}

/** A question waiting its turn: what it's set to, and a button that asks it in place of the other. */
function Waits(props: { q: ChoiceQuestion; value: string | null; onAsk: () => void }) {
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

/** Some matches change after the first few percent. The questions about that wait until they're asked for. */
function SecondStep(props: { isOpen: boolean; onChange: Asking["change"] }) {
  const { isOpen, onChange } = props;
  const button = useRef<HTMLButtonElement>(null);
  return (
    <button
      ref={button}
      type="button"
      className="home-link field-more"
      onClick={() => {
        flushSync(() => onChange(isOpen ? NO_NEXT_MATCH : { isNextMatchOpen: true }));
        // The new questions are above the button, so go to the first of them.
        if (!isOpen)
          button.current?.parentElement
            ?.querySelectorAll<HTMLInputElement>('input[type="text"]')[2]
            ?.focus();
      }}
    >
      {isOpen ? "Remove second step" : "Add a second step"}
    </button>
  );
}

export function Field(props: {
  id: string;
  label: string;
  /** Stands in for the label when there's more to it than words. */
  above?: ReactNode;
  bad?: boolean;
  isNext?: boolean;
  below?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="field" data-next={props.isNext || undefined}>
      {props.above ?? <label htmlFor={props.id}>{props.label}</label>}
      <div className="field-box" data-bad={props.bad || undefined}>
        {props.children}
      </div>
      {props.below}
    </div>
  );
}

let isPressed = false;
document.addEventListener("mousedown", () => (isPressed = true), true);
document.addEventListener("mouseup", () => (isPressed = false), true);
export const isMouseDown = () => isPressed;
/** An error that appears mid-click moves the button they're pressing, and the click is lost. So it waits. */
export function afterClick(show: () => void) {
  if (isPressed) document.addEventListener("mouseup", () => setTimeout(show), { once: true });
  else show();
}
/** The same for saving what's typed, but just before the click does its part, since that may close the questions. */
export function onRelease(save: () => void) {
  if (isPressed) document.addEventListener("mouseup", save, { once: true });
  else save();
}

function NumberField(props: {
  q: NumberQuestion;
  value: number | null;
  attempt: number;
  asking: Asking;
  /** What stands in for the label, given the field's id. */
  above?: ((id: string) => ReactNode) | undefined;
}) {
  const { q, value, attempt } = props;
  const { change, start, erase, undo } = props.asking;
  const id = useId();
  /** What they're typing. Null once it's saved, so the field shows the answer itself. */
  const [typed, setTyped] = useState<string | null>(null);
  const [left, setLeft] = useState(false);
  const [seen, setSeen] = useState(attempt);
  const isTyping = useRef(false);
  const isErasing = useRef(false);
  if (seen !== attempt) {
    setSeen(attempt);
    setLeft(true);
  }

  const text = typed ?? showIn(q, value);
  const error = errorIn(q, text);
  const shownError = left ? error : null;
  /** The picture follows the typing. Until there's a number we can use, it goes back to what it was. */
  const save = (next: string, isDone: boolean) => {
    const { n, unit } = next.trim() ? readTyped(q, next) : { n: null };
    const isHalfTyped = q.id === "salary" && !isDone && (n ?? 0) < LIKELY_SALARY;
    if (errorIn(q, next) || isHalfTyped || (n == null && q.isAmount)) undo(q.id);
    else {
      // A typed $ or % does all that the switch does, since other answers can share the unit.
      const switched = unit && q.units?.options.find((o) => o.value === unit)?.changes;
      change({ ...switched, [q.id]: n });
    }
  };
  const finish = () => {
    isTyping.current = false;
    isErasing.current = false;
    if (typed == null || error) return;
    save(typed, true);
    setTyped(null);
  };
  return (
    <Field
      id={id}
      label={q.label}
      above={props.above?.(id)}
      bad={!!shownError}
      below={
        <>
          {shownError && (
            <p className="field-error" id={`${id}-error`}>
              {shownError}
            </p>
          )}
          {/* "Max" changes the hint, and focus stays on the button, so it's read out. */}
          <div aria-live={q.max && "polite"}>
            {q.hint && (
              <p className="field-hint" id={`${id}-hint`}>
                {q.hint}
              </p>
            )}
          </div>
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
        aria-label={props.above && q.label}
        aria-invalid={!!shownError}
        aria-describedby={
          `${shownError ? `${id}-error ` : ""}${q.hint ? `${id}-hint` : ""}` || undefined
        }
        onChange={(e) => {
          if (!isTyping.current) start();
          isTyping.current = true;
          const isShorter = e.target.value.length < text.length;
          if (isShorter && !isErasing.current) erase(q.id);
          isErasing.current = isShorter;
          setTyped(e.target.value);
          setLeft(false);
          save(e.target.value, false);
        }}
        onKeyDown={(e) => e.key === "Enter" && finish()}
        onBlur={() => {
          finish();
          afterClick(() => setLeft(true));
        }}
      />
      {q.after && <span aria-hidden="true">{q.after}</span>}
      {q.max && (
        <button
          type="button"
          className="field-max"
          data-on={q.max.isOn || undefined}
          aria-label={`Max ${q.max.name}`}
          onClick={() => {
            setLeft(false);
            setTyped(null);
            change({ [q.id]: "max" });
          }}
        >
          Max
        </button>
      )}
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
                  setTyped(null);
                  change(o.changes);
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

export function ChoiceField(props: {
  q: ChoiceQuestion;
  value: string | null;
  onChange: Asking["change"];
  children?: ReactNode;
}) {
  const { q, value, onChange } = props;
  const name = useId();
  return (
    <fieldset className="field field-choice" aria-describedby={q.hint && `${name}-hint`}>
      <legend>{q.label}</legend>
      <div data-row={q.isRow || undefined} data-paired={q.isPaired || undefined}>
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
                    <i key={year} style={{ height: `${Math.min(100, percent * 2.4)}%` }} />
                  ))}
                </i>
              )}
            </span>
          </label>
        ))}
      </div>
      {props.children}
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
  /** There's a salary, so this is what to answer next. */
  isNext: boolean;
  onChange: Asking["change"];
}) {
  const id = useId();
  const isNext = props.isNext && !props.value;
  const hint = isNext ? "Next: see what your state takes." : props.q.hint;
  return (
    <Field
      id={id}
      label={props.q.label}
      isNext={isNext}
      below={
        hint && (
          <p className="field-hint" id={`${id}-hint`}>
            {hint}
          </p>
        )
      }
    >
      <select
        id={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        autoComplete="off"
        value={props.value ?? ""}
        onChange={(e) => props.onChange({ [props.q.id]: e.target.value })}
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

/** Leaving a field finishes what's typed there. */
export function finishTyping() {
  const field = document.activeElement;
  if (field instanceof HTMLInputElement && field.type === "text") field.blur();
}
