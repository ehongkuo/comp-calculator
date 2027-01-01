import { type RefObject, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { payStore, usePay } from "../storage/usePay";
import { read } from "./answers";
import { DateField, NumberText, StateSelect } from "./DateFields";
import {
  asks,
  canRemoveDates,
  type Draft,
  type DraftId,
  draftOf,
  EARLIER_PAY,
  type Entry,
  entryOf,
  errorsIn,
  removeDates,
  writeDates,
} from "./dates";
import type { About } from "./Editor";
import { afterClick, ChoiceField } from "./Fields";
import { questionsIn } from "./questions";
import { type DatesForm, readDates } from "./readDates";
import { type ChoiceQuestion, type NumberRules, readTyped } from "./typed";

const TITLES = {
  start: { title: "Start date", text: "The day this job starts, or started." },
  move: { title: "A move to another state", text: "Each state taxes the pay you get there." },
  earlier: {
    title: "Pay from an earlier job",
    text: "What another job paid you in the same year, before this one. You’ll see that whole year.",
  },
};

/** The start date, one move, or pay from an earlier job. Saved as soon as every field in it is right. */
export function DatesEditor(props: {
  form: DatesForm;
  /** The part of the flow it was opened from, if it was. */
  about: About | null;
  heading: RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
  /** One of their answers changed. */
  onChange: () => void;
}) {
  const { onClose, heading } = props;
  const { record } = usePay();
  /** Which move this is changes each time it's saved. */
  const [form, setForm] = useState(props.form);
  const [draft, setDraft] = useState(() => draftOf(record, form));
  const [broken, setBroken] = useState<ReadonlySet<DraftId>>(new Set());
  /** Fields they've finished with, whose mistakes can show. */
  const [left, setLeft] = useState<ReadonlySet<DraftId>>(new Set());
  const [isTried, setIsTried] = useState(false);
  const [opened] = useState((): Entry => {
    const { start, earlier } = readDates(record);
    const place = form.kind === "move" ? form.move : (earlier?.place ?? null);
    return { start, place, amount: earlier?.amount ?? null };
  });
  const [isSaved, setIsSaved] = useState(false);
  /** A tax rate and a city belong to their state, so going back to one brings them back. */
  const byState = useRef<Record<string, Pick<Draft, "rate" | "city">>>({});
  const fields = useRef<HTMLFormElement>(null);

  const about = (d: Draft) => {
    const answers = { ...read(record), state: d.state, rate: null, city: d.city };
    const [rate, city] = ["rate", "city"].map((id) =>
      questionsIn("state", answers, answers).find((q) => q.id === id),
    );
    return {
      rate: (rate as NumberRules | undefined) ?? null,
      city: city as ChoiceQuestion | undefined,
    };
  };
  const check = (d: Draft, bad = broken) => errorsIn(record, form, d, about(d).rate, bad);
  const questions = about(draft);
  const errors = check(draft);
  const ids = asks(record, form, draft);
  const [firstBlank] = useState(() => ids.find((id) => !draft[id] && id !== "city"));

  /** Keeps the picture on their last usable answers. With a mistake in one, it goes back to how it was. */
  const change = (id: DraftId, value: string | null, isBroken = false) => {
    let next = { ...draft, [id]: value } as Draft;
    if (id === "state") {
      byState.current[draft.state] = { rate: draft.rate, city: draft.city };
      next = { ...next, ...(byState.current[next.state] ?? { rate: "", city: null }) };
    }
    const bad = new Set(broken);
    if (isBroken) bad.add(id);
    else bad.delete(id);
    setDraft(next);
    setBroken(bad);
    setIsTried(false);
    setLeft(new Set([...left].filter((other) => other !== id)));

    if (canSave(next, bad)) {
      saveDraft(next);
      setIsSaved(true);
    } else if (isSaved) {
      save(opened);
      setIsSaved(false);
    }
  };
  const canSave = (d: Draft, bad = broken) =>
    !Object.keys(check(d, bad)).length && !(form.kind === "start" && !d.start);
  const saveDraft = (d: Draft) => {
    const { rate } = about(d);
    save(
      entryOf(record, form, d, {
        rate: rate && readTyped(rate, d.rate).n,
        amount: form.kind === "earlier" ? readTyped(EARLIER_PAY, d.amount).n : null,
      }),
    );
  };
  const save = (entry: Entry) => {
    payStore.update((latest) => writeDates(latest, form, entry));
    props.onChange();
    if (form.kind === "move") setForm({ kind: "move", move: entry.place });
  };
  const leave = (id: DraftId) => (input: HTMLInputElement) => {
    // A date that was never whole changes nothing, so this is the first we hear of it.
    if (input.validity.badInput) setBroken((now) => new Set([...now, id]));
    afterClick(() => setLeft((now) => new Set([...now, id])));
  };
  /** Nothing typed yet isn't a mistake until they press Done. */
  const errorFor = (id: DraftId) =>
    isTried || (left.has(id) && (draft[id] || broken.has(id))) ? errors[id] : undefined;

  const { earlier, start } = readDates(record);
  const yearOfPay = earlier?.taxYear;
  const isOtherYear = start && yearOfPay && !start.startsWith(String(yearOfPay));
  const startHint =
    form.kind === "start" && isOtherYear
      ? `Your earlier pay was in ${yearOfPay}, so it isn’t shown. Open it again to count it in ${start.slice(0, 4)}.`
      : undefined;

  const field = (id: DraftId) => ({
    value: draft[id] ?? "",
    error: errorFor(id),
    isFirst: id === firstBlank,
    onChange: (value: string, isBroken?: boolean) => change(id, value, isBroken),
    onLeave: leave(id),
  });
  const isEarlier = form.kind === "earlier";
  const ask = (id: DraftId) => {
    switch (id) {
      case "start":
        return <DateField key={id} label="Date this job starts" hint={startHint} {...field(id)} />;
      case "date":
        return <DateField key={id} label="Date you move" {...field(id)} />;
      case "amount": {
        const label = draft.start
          ? `What it paid in ${draft.start.slice(0, 4)}`
          : EARLIER_PAY.label;
        return <NumberText key={id} rules={{ ...EARLIER_PAY, label }} {...field(id)} />;
      }
      case "rate":
        return (
          questions.rate && (
            <NumberText key={`rate ${draft.state}`} rules={questions.rate} {...field(id)} />
          )
        );
      case "city":
        return (
          questions.city && (
            <ChoiceField
              key={id}
              q={{
                ...questions.city,
                label: `${isEarlier ? "Did" : "Will"} you live in New York City?`,
              }}
              value={draft.city}
              onChange={({ city = null }) => change("city", city)}
            />
          )
        );
      case "state":
        return (
          <StateSelect
            key={id}
            label={isEarlier ? "State you worked in" : "State you move to"}
            {...field(id)}
          />
        );
    }
  };

  const { title, text } = props.about ?? TITLES[form.kind];
  return (
    <section className="editor" aria-labelledby="editor-title">
      <h2 id="editor-title" ref={heading} tabIndex={-1}>
        {title}
      </h2>
      <p className="home-quiet">{text}</p>
      <form
        noValidate
        ref={fields}
        onSubmit={(e) => {
          e.preventDefault();
          const at = document.activeElement;
          flushSync(() => at instanceof HTMLInputElement && at.blur());
          flushSync(() => setIsTried(true));
          const wrong = fields.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
          if (!wrong) {
            // Earlier pay counts in the year the job starts, which may have changed since it was entered.
            if (isEarlier && canSave(draft)) saveDraft(draft);
            return onClose();
          }
          wrong.focus({ preventScroll: true });
          // On phones the buttons stay at the bottom, so keep the message out from behind them.
          wrong.closest(".field")?.scrollIntoView({ block: "nearest" });
        }}
      >
        {ids.map(ask)}
        <div className="editor-actions">
          <button type="submit" className="home-main">
            {
              {
                start: "Done with start date",
                move: "Done with move",
                earlier: "Done with earlier job",
              }[form.kind]
            }
          </button>
          {canRemoveDates(record, form) ? (
            <button
              type="button"
              className="home-link"
              onClick={() => {
                payStore.update((latest) => removeDates(latest, form));
                props.onChange();
                onClose();
              }}
            >
              {
                { start: "Remove start date", move: "Remove move", earlier: "Remove pay" }[
                  form.kind
                ]
              }
            </button>
          ) : (
            !isSaved &&
            !(form.kind === "start" && opened.start) && (
              <button type="button" className="home-link" onClick={onClose}>
                Cancel
              </button>
            )
          )}
        </div>
      </form>
    </section>
  );
}
