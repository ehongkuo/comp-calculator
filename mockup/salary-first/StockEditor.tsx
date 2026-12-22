import { useId, useRef, useState } from "react";
import { type Answers, read, write } from "../../src/homepage/answers";
import { type NumberQuestion, questionsIn } from "../../src/homepage/questions";
import type { PayRecord } from "../../src/model/pay";
import { NumberField } from "../first-result/Fields";
import { money } from "../first-result/story";
import { type Company, PRICE_DATE, search } from "./companies";

/** How we know the share price. "search" is before they've picked a company. */
export type Source = {
  kind: "search" | "company" | "typed" | "private" | "unknown";
  company: Company | null;
};
export const NO_SOURCE: Source = { kind: "search", company: null };

/** The company, then the amount. The price can also be typed, or left out. */
export function StockEditor(props: {
  record: PayRecord;
  source: Source;
  onChange: (after: PayRecord, before: PayRecord, source: Source) => void;
  onClose: (isDone: boolean, before: PayRecord, source: Source) => void;
  onNone: () => void;
}) {
  const [before] = useState(props.record);
  const [sourceBefore] = useState(props.source);
  const [source, setSource] = useState(props.source);
  const [draft, setDraft] = useState<Answers>(() => read(props.record));
  const [isChecked, setChecked] = useState(false);
  /** A new price that wasn't typed starts its field over. */
  const [filled, setFilled] = useState(0);

  const isShares = draft.stockUnit === "shares";
  const needsPrice = isShares && draft.price == null;
  const save = (changes: Partial<Answers>, from = source) => {
    const all = { ...draft, ...changes };
    setDraft(all);
    setChecked(false);
    // A company alone says nothing about their pay, so the picture waits for an amount.
    const isUsable = all.stock && (all.stockUnit === "dollars" || all.price != null);
    if (isUsable) props.onChange(write(before, "stock", all), before, from);
  };
  const choose = (next: Source) => {
    setSource(next);
    setFilled(filled + 1);
    save({ price: next.company?.price ?? null }, next);
  };
  const done = () => {
    if (draft.stock == null || needsPrice) setChecked(true);
    else props.onClose(true, before, source);
  };
  const cancel = () => props.onClose(false, before, sourceBefore);

  const [amount] = questionsIn("stock", draft, draft) as [NumberQuestion];
  const [price] = questionsIn("prices", draft, draft) as [NumberQuestion];
  const { company, kind } = source;
  const isFilled = company != null && draft.price === company.price;
  /** One question at a time: the amount waits until they've said something about the company. */
  const isFirst = kind === "search";
  const showsPrice =
    !isFirst && (kind === "company" || kind === "typed" || kind === "private" || isShares);
  // Blanks are only pointed out after Done. Sooner, the message would move the buttons as they reach for one.
  const priceField: NumberQuestion = {
    ...price,
    label: kind === "private" ? "Price per share, if you were given one" : "Share price",
    required:
      isShares && isChecked
        ? "Enter a share price, like 50, or switch to $ for dollars."
        : undefined,
    hint: isFilled
      ? `Closing price for ${company.name} on ${PRICE_DATE}.`
      : isShares && kind !== "private"
        ? "Turns your shares into dollars. Any price works to try it out."
        : kind === "private"
          ? "Leave it blank to enter the grant in dollars."
          : undefined,
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape cancels from any field.
    <section className="editor" onKeyDown={(e) => e.key === "Escape" && cancel()}>
      <h2>What happens to my stock when it arrives?</h2>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          done();
        }}
      >
        {kind === "search" || kind === "company" ? (
          <CompanyField
            company={company}
            onPick={(c) => choose({ kind: "company", company: c })}
            onClear={() => choose(NO_SOURCE)}
          />
        ) : (
          <p className="stock-how">
            <span>
              {kind === "typed" && "Using a price you type."}
              {kind === "private" && "Your company isn’t public."}
              {kind === "unknown" && "No share price needed for a grant in dollars."}
            </span>
            <button type="button" className="home-link" onClick={() => choose(NO_SOURCE)}>
              Search companies
            </button>
          </p>
        )}
        {kind === "search" && (
          <div className="stock-other">
            <button
              type="button"
              className="home-link"
              onClick={() => choose({ kind: "typed", company: null })}
            >
              Type a price
            </button>
            <button
              type="button"
              className="home-link"
              onClick={() => choose({ kind: "private", company: null })}
            >
              It isn’t public
            </button>
            <button
              type="button"
              className="home-link"
              onClick={() => choose({ kind: "unknown", company: null })}
            >
              I don’t know
            </button>
          </div>
        )}
        {showsPrice && (
          <NumberField
            key={`price ${filled}`}
            q={priceField}
            value={draft.price}
            onChange={save}
            isChecked={isChecked}
            focus={kind === "typed"}
          />
        )}
        {!isFirst && (
          <NumberField
            key={`amount ${filled}`}
            q={{
              ...amount,
              required: isChecked ? `Enter an amount, like ${amount.example}.` : undefined,
            }}
            value={draft.stock}
            onChange={save}
            isChecked={isChecked}
            focus={kind !== "typed"}
          />
        )}
        <div className="editor-actions">
          {isFirst ? (
            <button type="button" className="home-link" onClick={cancel}>
              Cancel
            </button>
          ) : (
            <button type="submit" className="home-main">
              Done
            </button>
          )}
          {isFirst && draft.stock ? null : draft.stock ? (
            <button type="button" className="home-link" onClick={cancel}>
              Cancel
            </button>
          ) : (
            <button type="button" className="home-link" onClick={props.onNone}>
              I don’t get stock
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

function CompanyField(props: {
  company: Company | null;
  onPick: (company: Company) => void;
  onClear: () => void;
}) {
  const { company } = props;
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(company?.name ?? "");
  const [isOpen, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const found = search(text);
  const shows = isOpen && text.trim() !== "";
  const pick = (c: Company) => {
    setText(c.name);
    setOpen(false);
    props.onPick(c);
  };
  return (
    <div className="field">
      <label htmlFor={id}>Company or ticker</label>
      <div className="field-box">
        <input
          ref={input}
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          // biome-ignore lint/a11y/noAutofocus: They pressed a button to open this field.
          autoFocus={!company}
          aria-expanded={shows && found.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={shows && found[at] ? `${id}-${found[at].ticker}` : undefined}
          aria-describedby={`${id}-hint`}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setAt(0);
            if (company) props.onClear();
          }}
          onKeyDown={(e) => {
            if (!shows) return;
            const c = found[at];
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const by = e.key === "ArrowDown" ? 1 : -1;
              if (found.length) setAt((at + by + found.length) % found.length);
            } else if (e.key === "Enter") {
              // Picks the company. It never closes the questions halfway.
              e.preventDefault();
              if (c) pick(c);
            } else if (e.key === "Escape") {
              e.stopPropagation();
              setOpen(false);
            }
          }}
          onBlur={() => setOpen(found.length === 0)}
        />
      </div>
      {shows && found.length > 0 && (
        <div className="matches" role="listbox" id={`${id}-list`} aria-label="Matching companies">
          {found.map((c, i) => (
            // biome-ignore lint/a11y/useKeyWithClickEvents: The arrow keys and Enter work from the field.
            <div
              key={c.ticker}
              id={`${id}-${c.ticker}`}
              role="option"
              tabIndex={-1}
              aria-selected={i === at}
              // Keeps focus in the field, so the list is still there for the click.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(c)}
            >
              <span>
                {c.name} <small>{c.ticker}</small>
              </span>
              <b>{money(c.price)}</b>
            </div>
          ))}
        </div>
      )}
      {shows && !found.length && (
        <p className="field-hint" role="status">
          We don’t have “{text.trim()}”. You can type its price instead.
        </p>
      )}
      <p className="field-hint" id={`${id}-hint`}>
        {company ? "" : "The search stays in this browser. Your company isn’t sent anywhere."}
      </p>
    </div>
  );
}
