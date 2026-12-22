import { type RefObject, useState } from "react";
import { flushSync } from "react-dom";
import { payStore } from "../storage/usePay";
import { AddPay } from "./AddPay";
import { type Answers, canRemove, type Form, has, read, remove, write } from "./answers";
import { Questions } from "./Fields";
import { NAMES, removeText } from "./words";

/** What a part of the flow is called and what it means, kept up to date as answers change. */
export type About = { title: string; text: string };

/** One group of questions. It keeps half-finished answers, and saves each one that can be shown. */
export function Editor(props: {
  /** Null for a part of the flow that nothing can change. */
  form: Form | null;
  isAdding: boolean;
  about: About | null;
  heading: RefObject<HTMLHeadingElement | null>;
  withChanges: (before: Answers, changes: Partial<Answers>) => Answers;
  onAdd: (form: Form) => void;
  onClose: () => void;
}) {
  const { form, isAdding, about, onAdd, onClose } = props;
  const [answers, setAnswers] = useState(() => read(payStore.get().record));
  const [attempt, setAttempt] = useState(0);
  const saved = read(payStore.get().record);

  const change = (changes: Partial<Answers>) => {
    if (!form) return;
    const next = props.withChanges(answers, changes);
    setAnswers(next);
    // Switching units can blank an amount we can't convert. That isn't the same as removing it.
    if (next.stockUnit !== answers.stockUnit && next.stock == null) return;
    payStore.update((record) => write(record, form, next));
  };

  const name = form && NAMES[form];
  const title = (!isAdding && about?.title) || name?.title || name?.name;
  const text = (!isAdding && about?.text) || name?.intro;
  return (
    <section className="editor" aria-labelledby="editor-title">
      <h2 id="editor-title" ref={props.heading} tabIndex={-1}>
        {title}
      </h2>
      {text && <p className="home-quiet">{text}</p>}
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          // Leaving the field finishes what's typed there.
          const field = document.activeElement;
          if (field instanceof HTMLInputElement) flushSync(() => field.blur());
          flushSync(() => setAttempt(attempt + 1));
          const wrong = e.currentTarget.querySelector<HTMLElement>('[aria-invalid="true"]');
          if (wrong) wrong.focus();
          else onClose();
        }}
      >
        {form && <Questions form={form} answers={answers} onChange={change} attempt={attempt} />}
        <div className="editor-actions">
          <button
            type="submit"
            className="home-main"
            // Keeps the field focused, so an error can't push this button away mid-click.
            onMouseDown={(e) => e.preventDefault()}
          >
            Done
          </button>
          {form && canRemove(form) && has(form, saved) && (
            <button
              type="button"
              className="home-link"
              onClick={() => {
                payStore.update((record) => remove(record, form));
                onClose();
              }}
            >
              {removeText(form)}
            </button>
          )}
        </div>
      </form>
      {isAdding && <AddPay answers={saved} except={form} onAdd={onAdd} />}
    </section>
  );
}
