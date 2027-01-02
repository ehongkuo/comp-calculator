import { type ReactNode, type RefObject, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { payStore } from "../storage/usePay";
import { AddPay } from "./AddPay";
import { canRemove, type Form, forgetYears, has, remove, type StateAnswers } from "./answers";
import { ABOUT, doneText, removeText } from "./editorWords";
import { finishTyping, Questions } from "./Fields";
import { NO_NEXT_MATCH } from "./matchAndPlan";
import { questionsIn } from "./questions";
import { Split } from "./Split";
import { type Asking, useAnswers } from "./useAnswers";
import { Waits } from "./Waits";
import { NAMES } from "./words";
import { Years } from "./Years";

/** What a part of the flow is called and what it means, kept up to date as answers change. */
export type About = { title: string; text: string };

/** One group of questions. Each answer is saved as soon as it can be shown. */
export function Editor(props: {
  /** Null for a part of the flow that nothing can change. */
  form: Form | null;
  isAdding: boolean;
  about: About | null;
  heading: RefObject<HTMLHeadingElement | null>;
  byState: StateAnswers;
  setByState: (answers: StateAnswers) => void;
  onAdd: (form: Form) => void;
  /** More about this group, below its questions. */
  after?: ReactNode;
  onClose: () => void;
  /** One of their answers changed. */
  onChange: Parameters<typeof useAnswers>[2];
  /** They said they don't get this. */
  onNone: () => void;
}) {
  const { form, isAdding, about, onAdd, onClose } = props;
  const asking = useAnswers(props.byState, props.setByState, props.onChange);
  const { saved } = asking;
  const [attempt, setAttempt] = useState(0);
  const questions = useRef<HTMLFormElement>(null);

  /** Points out the first thing that still needs fixing, if there is one. */
  const isFinished = () => {
    flushSync(finishTyping);
    flushSync(() => setAttempt(attempt + 1));
    const wrong = questions.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    wrong?.focus();
    return !wrong;
  };

  const own = form && ABOUT[form];
  const title = (!isAdding && about?.title) || own?.title || (form && NAMES[form]);
  const text = (!isAdding && about?.text) || own?.intro;
  return (
    <section className="editor" aria-labelledby="editor-title">
      <h2 id="editor-title" ref={props.heading} tabIndex={-1}>
        {title}
      </h2>
      {text && <p className="home-quiet">{text}</p>}
      <form
        noValidate
        ref={questions}
        onSubmit={(e) => {
          e.preventDefault();
          if (isFinished()) onClose();
        }}
      >
        {form && (
          <Questions
            ask={(...all) => questionsIn(form, ...all)}
            Split={Split}
            Years={Years}
            Waits={Waits}
            asking={asking}
            attempt={attempt}
          />
        )}
        {form === "match" && (
          <SecondStep isOpen={asking.answers.isNextMatchOpen} onChange={asking.change} />
        )}
        <div className="editor-actions">
          <button type="submit" className="home-main">
            {doneText(form)}
          </button>
          {isAdding && form && !has(form, saved) && (
            <button
              type="button"
              className="home-link"
              onClick={form === "stock" ? props.onNone : onClose}
            >
              {form === "stock" ? "I don’t get stock" : "Cancel"}
            </button>
          )}
          {form && canRemove(form) && has(form, saved) && (
            <button
              type="button"
              className="home-link"
              onClick={() => {
                payStore.update((record) => remove(record, form));
                if (form === "stock") props.setByState(forgetYears(props.byState));
                onClose();
              }}
            >
              {removeText(form)}
            </button>
          )}
        </div>
      </form>
      {props.after}
      {isAdding && (
        <AddPay answers={saved} except={form} onAdd={(next) => isFinished() && onAdd(next)} />
      )}
    </section>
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
