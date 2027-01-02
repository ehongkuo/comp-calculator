import { useCallback, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Field } from "../homepage/Fields";
import { type Remembered, recallCompany, rememberCompany } from "../storage/company";
import "../styles/lookup.css";
import { countFill } from "./fills";
import { type Answer, COMPANIES, type Company, PRICE, type Trouble } from "./server";

const TROUBLE: Record<Trouble, string> = {
  limit: "That’s all the lookups for now. Wait a minute, or type the price.",
  key: "Twelve Data didn’t accept the key. You can still type the price.",
  none: "There’s no price for that company. You can type it.",
  down: "The lookup didn’t work. Try again, or type the price.",
};
const NO_MATCH = "No company found. Try its ticker, or type the price.";
const LATEST =
  import.meta.env.MODE === "device"
    ? "Prices can take up to 24 hours to refresh."
    : "That’s the latest price.";

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const day = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

async function ask(path: string, query: Record<string, string>, signal: AbortSignal) {
  try {
    const reply = import.meta.env.PROD
      ? await fetch(path, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(query),
          redirect: "error",
          mode: "same-origin",
          signal,
        })
      : await fetch(`${path}?${new URLSearchParams(query)}`, { signal });
    if (!reply.ok) return { trouble: "down" } satisfies Answer;
    return (await reply.json()) as Answer;
  } catch {
    return { trouble: "down" } satisfies Answer;
  }
}

/**
 * Fills in a share price from a company's name, below the question that asks for one. The search takes that question's
 * place while it's open, so a group never asks more than four things. Nothing is
 * sent until they press a button, and then only what they searched for or the company they picked.
 */
export function PriceLookup(props: { price: number | null; onPrice: (price: number) => void }) {
  const { price } = props;
  const id = useId();
  const [known, setKnown] = useState(recallCompany);
  const [isOpen, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [companies, setCompanies] = useState<Company[]>([]);
  const [said, setSaid] = useState("");
  const [isBusy, setBusy] = useState(false);
  const lookup = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  const asking = useRef<AbortController>(null);
  /** They can change other answers while a price is on its way. */
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  // Closing the questions calls off a lookup that's still on its way.
  useEffect(() => () => asking.current?.abort(), []);

  /** Calls off whatever was asked, and clears what was said and found. */
  const reset = useCallback(() => {
    asking.current?.abort();
    setBusy(false);
    setSaid("");
    setCompanies([]);
  }, []);
  // A button that checks the answers, such as Done, needs the price back in sight to point out what's wrong with it.
  // A price on its way for a company they picked still comes.
  const isPicked = isBusy && companies.length > 0;
  useEffect(() => {
    const editor = lookup.current?.closest(".editor");
    if (!isOpen || !editor) return;
    const onClick = ({ target }: Event) => {
      const isOther = target instanceof Element && !lookup.current?.contains(target);
      if (!isOther || !target.closest("button")) return;
      flushSync(() => {
        if (!isPicked) reset();
        setOpen(false);
      });
    };
    editor.addEventListener("click", onClick, true);
    return () => editor.removeEventListener("click", onClick, true);
  }, [isOpen, isPicked, reset]);

  /** The question above, which starts over with each price filled in. */
  const question = () => lookup.current?.previousElementSibling;
  /** The answer, or null once something newer was asked. */
  const send = async (path: string, query: Record<string, string>) => {
    asking.current?.abort();
    const asked = new AbortController();
    asking.current = asked;
    setBusy(true);
    setSaid("One moment…");
    const answer = await ask(path, query, asked.signal);
    if (asked.signal.aborted) return null;
    setBusy(false);
    setSaid("trouble" in answer ? TROUBLE[answer.trouble] : "");
    return answer;
  };
  const find = async () => {
    if (!search.trim()) return input.current?.focus();
    setCompanies([]);
    const answer = await send(COMPANIES, { search: search.trim() });
    if (!answer || !("companies" in answer)) return;
    const { length } = answer.companies;
    setSaid(length ? `${length} ${length === 1 ? "match" : "matches"}. Pick one.` : NO_MATCH);
    flushSync(() => setCompanies(answer.companies));
    // On phones the questions scroll, and the matches would be out of sight below.
    list.current?.scrollIntoView({ block: "nearest" });
  };
  const fill = async (company: Company) => {
    const before = latest.current.price;
    const { symbol, name, exchange, mic } = company;
    // What they've typed isn't always saved, such as half a price.
    let isEdited = false;
    const onInput = () => {
      isEdited = true;
    };
    const field = question();
    field?.addEventListener("input", onInput);
    const answer = await send(PRICE, { symbol, mic });
    field?.removeEventListener("input", onInput);
    if (!answer || !("price" in answer)) return;
    if (isEdited || latest.current.price !== before)
      return setSaid("You changed the price, so we left it alone.");
    const next: Remembered = {
      symbol,
      name,
      exchange,
      mic,
      price: answer.price,
      date: answer.date,
    };
    rememberCompany(next);
    const hadFocus = lookup.current?.contains(document.activeElement);
    const wasInQuestion = question()?.contains(document.activeElement);
    flushSync(() => {
      setKnown(next);
      setOpen(false);
      setCompanies([]);
      setSearch("");
      setSaid(LATEST);
      countFill();
      latest.current.onPrice(answer.price);
    });
    // The company they picked is gone from the page, so go to what took its place.
    if (hadFocus) main.current?.focus();
    if (wasInQuestion) question()?.querySelector("input")?.focus();
  };
  const open = () => {
    reset();
    flushSync(() => setOpen(true));
    input.current?.focus();
  };
  const typeInstead = () => {
    reset();
    flushSync(() => setOpen(false));
    question()?.querySelector("input")?.focus();
  };

  return (
    <div className="lookup" ref={lookup} data-lookup data-open={isOpen || undefined}>
      {isOpen ? (
        <Field
          id={id}
          label="Company name or ticker"
          below={
            <p className="field-hint" id={`${id}-hint`}>
              Sends only what you type here to Twelve Data, never your pay.
            </p>
          }
        >
          <input
            ref={input}
            id={id}
            type="text"
            autoComplete="off"
            maxLength={100}
            aria-describedby={`${id}-hint`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              // Otherwise it finishes the whole group of questions.
              e.preventDefault();
              find();
            }}
          />
          <button type="button" className="field-max" onClick={find}>
            Search
          </button>
        </Field>
      ) : known ? (
        <>
          {known.price === price && (
            <p className="field-hint">
              {known.name} closed at {dollars.format(known.price)} on{" "}
              {day.format(new Date(`${known.date}T00:00Z`))}, from Twelve Data.
            </p>
          )}
          <div className="lookup-actions">
            <button type="button" className="home-link" ref={main} onClick={() => fill(known)}>
              Update price<span className="visually-hidden"> for {known.name}</span>
            </button>
            <button type="button" className="home-link" onClick={open}>
              Change company
            </button>
          </div>
        </>
      ) : (
        <button type="button" className="home-link" onClick={open}>
          Look up the price
        </button>
      )}
      <p className="field-hint" role="status" aria-busy={isBusy}>
        {said === LATEST && known?.price !== price ? "" : said}
      </p>
      {isOpen && companies.length > 0 && (
        <ul ref={list} aria-label="Companies">
          {companies.map((company) => (
            <li key={`${company.symbol} ${company.mic}`}>
              <button type="button" onClick={() => fill(company)}>
                {company.name}{" "}
                <span>
                  {company.symbol}, {company.exchange}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {isOpen && (
        <button type="button" className="home-link" onClick={typeInstead}>
          Type the price instead
        </button>
      )}
    </div>
  );
}
