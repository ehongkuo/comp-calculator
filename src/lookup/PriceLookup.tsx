import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Found } from "../../dev/sharePrices";
import type { Company } from "../model/pay";
import { findCompanies } from "./ask";
import "./lookup.css";
import { fromWhen } from "./says";
import { type Filled, useLatest } from "./useLatest";

/** How long typing has to stop before a search, since the free plan allows 8 lookups a minute. */
const PAUSE = 600;
const SHORTEST = 2;

export type PriceLookupProps = {
  company: Company | null;
  price: number | null;
  /** What they're typing as the price. */
  typing: string | null;
  onFill: (filled: Filled) => void;
};

/** Below "Share price today": finds a company, and fills in its latest price. */
export default function PriceLookup({ company, price, typing, onFill }: PriceLookupProps) {
  const id = useId();
  const [isChanging, setChanging] = useState(false);
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ search: string; companies: Found[] } | null>(null);
  const [sorry, setSorry] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const chosen = useRef<HTMLParagraphElement>(null);
  const { state, get, forget } = useLatest(
    `${typing ?? ""} ${price} ${company?.symbol}`,
    (filled) => {
      // What they pressed is about to go, so focus moves to what came of it.
      const isSearching = !!input.current;
      flushSync(() => {
        onFill(filled);
        setChanging(false);
        setText("");
        setFound(null);
      });
      if (isSearching) chosen.current?.focus({ preventScroll: true });
    },
  );

  const search = text.trim();
  useEffect(() => {
    if (search.length < SHORTEST) return;
    const asking = new AbortController();
    const wait = setTimeout(async () => {
      try {
        const companies = await findCompanies(search, asking.signal);
        if (!asking.signal.aborted) setFound({ search, companies });
      } catch (error) {
        if (!asking.signal.aborted) setSorry((error as Error).message);
      }
    }, PAUSE);
    return () => {
      clearTimeout(wait);
      asking.abort();
    };
  }, [search]);

  const problem = state.is === "failed" ? state.sorry : null;
  const isBusy = state.is === "busy";
  if (company && !isChanging) {
    const when = fromWhen(company, price, state.is === "done");
    return (
      <div className="lookup">
        <p ref={chosen} tabIndex={-1}>
          {company.name} ({company.symbol})
        </p>
        <p className="field-hint" role="status">
          {isBusy ? "Getting the price…" : (problem ?? when)}
        </p>
        <div className="lookup-actions">
          <button type="button" className="home-link" onClick={() => !isBusy && get(company)}>
            Update price
          </button>
          <button
            type="button"
            className="home-link"
            onClick={() => {
              flushSync(() => setChanging(true));
              input.current?.focus();
            }}
          >
            Change company
          </button>
        </div>
      </div>
    );
  }

  const companies = (search.length >= SHORTEST && found?.companies) || [];
  const isCurrent = found?.search === search;
  const says = isBusy
    ? "Getting the price…"
    : (problem ??
      sorry ??
      (search.length < SHORTEST
        ? null
        : !isCurrent
          ? "Searching…"
          : companies.length
            ? "Choose one to fill in its latest price."
            : "No US company found. Try its ticker, or type the price."));
  return (
    <div className="lookup">
      <label htmlFor={id}>Or find it by company name or ticker</label>
      <div className="field-box">
        <input
          ref={input}
          id={id}
          type="text"
          autoComplete="off"
          spellCheck={false}
          maxLength={60}
          value={text}
          aria-describedby={`${id}-says`}
          onChange={(e) => {
            setText(e.target.value);
            setSorry(null);
            forget();
          }}
          // Enter would finish the questions, before they've chosen a company.
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
        />
      </div>
      <p className="field-hint" id={`${id}-says`} role="status">
        {says}
      </p>
      {companies.length > 0 && (
        <ul aria-label="Companies found">
          {companies.map((one) => (
            <li key={one.symbol}>
              <button type="button" onClick={() => get(one)}>
                <span>{one.name}</span> <b>{one.symbol}</b>
              </button>
            </li>
          ))}
        </ul>
      )}
      {company && (
        <button
          type="button"
          className="home-link"
          onClick={() => {
            flushSync(() => {
              setChanging(false);
              setText("");
              setFound(null);
              setSorry(null);
              forget();
            });
            chosen.current?.focus({ preventScroll: true });
          }}
        >
          Keep {company.name}
        </button>
      )}
    </div>
  );
}
