import { type Answers, type Form, has, PIECES } from "./answers";
import { NAMES } from "./words";

/** Offers the kinds of pay they haven't added. Nothing when there are none left. */
export function AddPay(props: {
  answers: Answers;
  except?: Form | null;
  onAdd: (form: Form) => void;
}) {
  const left = PIECES.filter((form) => form !== props.except && !has(form, props.answers));
  if (!left.length) return null;
  return (
    <section className="add-pay">
      <h2>What else do you get?</h2>
      <div>
        {left.map((form) => (
          <button key={form} type="button" data-add={form} onClick={() => props.onAdd(form)}>
            {NAMES[form].name}
          </button>
        ))}
      </div>
    </section>
  );
}
