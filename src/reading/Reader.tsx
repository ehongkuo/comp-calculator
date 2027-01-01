import {
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { dateText, dollars } from "../flow/words";
import { type Answers, type Form, has, read } from "../homepage/answers";
import { readDates } from "../homepage/readDates";
import { parseNumber } from "../homepage/typed";
import { answerText, overYears, share401k } from "../homepage/words";
import { Years } from "../homepage/Years";
import type { PayRecord } from "../model/pay";
import { payStore, usePay } from "../storage/usePay";
import { confirm, startError } from "./confirm";
import {
  type Doubt,
  type Found,
  type Id,
  isUnsettled,
  LABELS,
  labelOf,
  type Reading,
} from "./found";
import type { Line } from "./lines";
import type { Trouble } from "./pdf";
import { readAway } from "./readAway";
import "./reader.css";

const INSTEAD = "Paste its text below, or type your pay instead.";
const NO_PAY = "We didn’t find any pay in that. Type it in instead.";
const NOT_SURE = "It mentions pay, but nothing we’re sure enough of. Type it in instead.";
const TOO_SLOW = "That took too long to read, so we stopped. Type your pay instead.";
const TROUBLES: Record<Trouble | "notPdf" | "picture" | "notLoaded", string> = {
  locked: `This PDF needs a password, so we can’t read it. ${INSTEAD}`,
  noText: `This PDF is a scan or picture with no text in it, so we can’t read it. ${INSTEAD}`,
  picture: `We can’t read photos or pictures. ${INSTEAD}`,
  tooBig: `This PDF is too large for us to read. ${INSTEAD}`,
  broken: `This PDF is damaged, so we can’t read it. ${INSTEAD}`,
  notPdf: `We can only read PDFs. ${INSTEAD}`,
  notLoaded: `The PDF reader didn’t load. Check your connection and try again, or paste the text below.`,
};
const MOST_BYTES = 15_000_000;
const MOST_PASTED = 200_000;

type Pdf = typeof import("./pdf");
/** The library and its worker, ready before any file is opened. */
const load = async (): Promise<{ pdf: Pdf; worker: Worker }> => {
  const pdf = await import("./pdf");
  return { pdf, worker: await pdf.startReader() };
};

/**
 * Reads a paystub or offer letter and asks about each value. The file, its text and what was found live only in this
 * component, so closing it lets go of all of them.
 */
export function Reader({ onClose }: { onClose: (added: number, isTyping: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = useId();
  const [reading, setReading] = useState<Reading | null>(null);
  const added = useRef(0);
  const isTyping = useRef(false);
  useEffect(() => {
    const box = dialog.current;
    box?.showModal();
    return () => box?.close();
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: A new step starts at its heading.
  useLayoutEffect(() => {
    heading.current?.focus();
    dialog.current?.scrollTo(0, 0);
  }, [reading]);
  return (
    <dialog
      ref={dialog}
      className="reader"
      aria-labelledby={title}
      onClose={() => onClose(added.current, isTyping.current)}
    >
      <h2 id={title} ref={heading} tabIndex={-1}>
        {reading ? "Check each value" : "Fill in from a paystub or offer letter"}
      </h2>
      {reading ? (
        <Review
          reading={reading}
          onBack={() => setReading(null)}
          onAdd={(count) => {
            added.current = count;
            dialog.current?.close();
          }}
        />
      ) : (
        <Choose
          onRead={setReading}
          onCancel={() => dialog.current?.close()}
          onType={() => {
            isTyping.current = true;
            dialog.current?.close();
          }}
        />
      )}
    </dialog>
  );
}

function Choose(props: {
  onRead: (reading: Reading) => void;
  onCancel: () => void;
  onType: () => void;
}) {
  const [text, setText] = useState("");
  const [trouble, setTrouble] = useState("");
  const [doubts, setDoubts] = useState<Doubt[]>([]);
  const [isReading, setIsReading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const loading = useRef<ReturnType<typeof load> | null>(null);
  const isGone = useRef(false);
  const reader = useRef<AbortController | null>(null);
  const id = useId();

  /** Lets go of the worker, whether or not it was used. */
  const stop = () => {
    loading.current?.then(({ worker }) => worker.terminate()).catch(() => {});
    loading.current = null;
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: Only when this closes.
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
      reader.current?.abort();
      stop();
    };
  }, []);

  const start = () => {
    loading.current ??= load();
    // Said when they choose a file, since they may not.
    loading.current.catch(() => {});
    return loading.current;
  };
  const use = async (words: string | Line[]) => {
    setIsReading(true);
    reader.current = new AbortController();
    const reading = await readAway(words, reader.current.signal).catch(() => null);
    if (isGone.current) return;
    setIsReading(false);
    if (reading?.found.length) return props.onRead(reading);
    const unsettled = reading?.blank.filter(isUnsettled) ?? [];
    setDoubts(unsettled);
    setTrouble(!reading ? TOO_SLOW : unsettled.length ? NOT_SURE : NO_PAY);
  };
  const clear = () => {
    setTrouble("");
    setDoubts([]);
  };
  const open = async (chosen: File) => {
    clear();
    const isPicture = /^image\//.test(chosen.type);
    if (isPicture || chosen.size > MOST_BYTES) {
      stop();
      return setTrouble(isPicture ? TROUBLES.picture : TROUBLES.tooBig);
    }
    setIsReading(true);
    let found = "";
    let lines: Line[] = [];
    try {
      const { pdf, worker } = await start();
      const data = await chosen.arrayBuffer();
      const top = new TextDecoder("latin1").decode(data.slice(0, 1024));
      if (!top.includes("%PDF-")) found = TROUBLES.notPdf;
      else
        lines = await pdf.readPdf(data, worker).catch((error) => {
          found = TROUBLES[error instanceof pdf.PdfError ? error.trouble : "broken"];
          return [];
        });
    } catch {
      found = TROUBLES.notLoaded;
    }
    stop();
    if (isGone.current) return;
    setIsReading(false);
    if (found) setTrouble(found);
    else use(lines);
  };

  return (
    <>
      <p className="home-quiet">
        It’s read in this browser. Nothing is uploaded, and neither the file nor its text is kept.
      </p>
      <input
        ref={file}
        type="file"
        accept=".pdf,application/pdf"
        hidden
        aria-label="PDF file"
        onChange={(e) => {
          const [chosen] = e.target.files ?? [];
          // Choosing the same file again should read it again.
          e.target.value = "";
          if (chosen) open(chosen);
        }}
      />
      <button
        type="button"
        className="home-main"
        disabled={isReading}
        onClick={() => {
          start();
          file.current?.click();
        }}
      >
        {isReading ? "Reading…" : "Choose a PDF"}
      </button>
      <p className="field-hint">Scans and photos can’t be read. Paste or type those instead.</p>
      <p className="field-error" role="alert">
        {trouble}
      </p>
      <Blanks doubts={doubts} />
      {trouble && (
        <button type="button" className="reader-second" onClick={props.onType}>
          Type it in
        </button>
      )}
      <label className="reader-label" htmlFor={id}>
        Or paste its text
      </label>
      {/* Some browsers and tools send what's in a field away to check its spelling. */}
      <textarea
        id={id}
        rows={5}
        value={text}
        maxLength={MOST_PASTED}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        data-gramm="false"
        onChange={(e) => setText(e.target.value)}
      />
      <div className="reader-actions">
        <button
          type="button"
          className="reader-second"
          disabled={!text.trim() || isReading}
          onClick={() => {
            clear();
            use(text);
          }}
        >
          Read this text
        </button>
        <button type="button" className="home-link" onClick={props.onCancel}>
          Cancel
        </button>
      </div>
    </>
  );
}

const FORMS: Record<Id, Form | null> = {
  salary: "salary",
  state: "state",
  start: null,
  bonus: "bonus",
  stock: "stock",
  vesting: null,
  signOn: "signOn",
  match: "match",
  stockPlan: null,
  k401: null,
  afterTax: null,
  hsa: "hsa",
  filing: "filing",
};
const isIn = (now: Answers, answers: Partial<Answers>) =>
  Object.entries(answers).every(([key, v]) => now[key as keyof Answers] === v);
/** What can only be added with another. */
const NEEDS: Partial<Record<Id, Id>> = { vesting: "stock", start: "salary" };

/** It leads into the line that caused the doubt, when there is one. */
const reasonOf = ({ why, line }: NonNullable<Found["check"]>) =>
  line ? why.replace(/\.$/, ":") : why;

/** What confirming this would take the place of. */
function replaces({ id, answers, start }: Found, now: Answers, record: PayRecord): string | null {
  if (start) {
    const old = readDates(record).start;
    return old && (old === start ? "Already in your pay" : `Replaces ${dateText(old)}`);
  }
  if (isIn(now, answers)) return "Already in your pay";
  if (id === "vesting") return now.vesting && "Replaces the schedule you have now";
  if (id === "k401") {
    if (now.k401 == null) return null;
    const type = now.k401Type === "roth" ? "Roth" : "traditional";
    return `Replaces ${share401k(now.k401)}, ${type}${now.k401Type ? "" : " (our guess)"}`;
  }
  if (id === "afterTax")
    return now.afterTax
      ? `Replaces ${now.afterTax === "max" ? "the most allowed" : dollars(now.afterTax)}`
      : null;
  if (id === "stockPlan")
    return now.plan && now.planDiscount ? `Replaces ${now.planDiscount}%` : null;
  const form = FORMS[id];
  return form && has(form, now) ? `Replaces ${answerText(form, now)}` : null;
}

function Review(props: { reading: Reading; onBack: () => void; onAdd: (count: number) => void }) {
  const { found, blank } = props.reading;
  const { record } = usePay();
  const now = useMemo(() => read(record), [record]);
  const [ticked, setTicked] = useState<Id[]>([]);
  const [price, setPrice] = useState("");
  const [years, setYears] = useState<Answers["grantYears"]>(null);
  const [plan, setPlan] = useState("");
  const [isTried, setIsTried] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const yearsField = useRef<HTMLInputElement>(null);
  const priceField = useRef<HTMLInputElement>(null);
  const planField = useRef<HTMLInputElement>(null);
  const id = useId();

  const chosen = found.filter((f) => ticked.includes(f.id));
  /** With the years they typed. A new grant starts as the same amount each year. The one they have keeps its split. */
  const answersOf = (f: Found): Partial<Answers> => {
    if (!f.asks) return f.answers;
    const mine = { ...f.answers, grantYears: years };
    return isIn(now, mine) ? mine : { ...mine, vesting: null, yearly: null };
  };
  const answers: Partial<Answers> = Object.assign({}, ...chosen.map(answersOf));
  const isYearsBad = !years && chosen.some((f) => f.asks);
  const needsPrice = answers.stockUnit === "shares" && now.price == null;
  const typedPrice = parseNumber(price.replace("$", ""));
  const isPriceBad = needsPrice && !(typedPrice > 0 && typedPrice <= 1e6);
  const needsPlan = answers.planDiscount != null && !now.plan;
  const typedPlan = parseNumber(plan.replace("%", ""));
  const isPlanBad = needsPlan && !(typedPlan > 0 && typedPlan <= 100);
  const start = chosen.find((f) => f.start)?.start;
  const hasJob = answers.salary != null || record.jobs.length > 0;
  const hasStock = answers.stock != null || now.stock != null;

  /** An error goes once they start to fix it. */
  const typing = (set: (value: string) => void) => (value: string) => {
    set(value);
    setIsTried(false);
  };
  const add = () => {
    setIsTried(true);
    if (isYearsBad) {
      setAttempt(attempt + 1);
      return yearsField.current?.focus();
    }
    if (isPriceBad) return priceField.current?.focus();
    if (isPlanBad) return planField.current?.focus();
    const rest = {
      ...(needsPrice && { price: typedPrice }),
      ...(needsPlan && { plan: typedPlan }),
      ...(start && { start }),
      hasYears: chosen.some((f) => f.asks),
    };
    payStore.update((latest) => confirm(latest, answers, rest));
    props.onAdd(chosen.length);
  };
  return (
    <>
      <p className="home-quiet">Tick the ones that are right. Only those are added to your pay.</p>
      <ul className="reader-found">
        {found.map((f) => {
          const note = replaces({ ...f, answers: answersOf(f) }, now, record);
          const dateError = f.start && startError(record, f.start);
          const waitsFor =
            f.id === "vesting" && !hasStock
              ? "Tick the stock grant first."
              : f.start && !hasJob
                ? "Tick your salary first."
                : dateError
                  ? "It doesn’t fit the moves or earlier pay you’ve added."
                  : null;
          const tick = (
            <input
              id={`${id}-${f.id}-tick`}
              type="checkbox"
              disabled={!!waitsFor}
              checked={ticked.includes(f.id) && !waitsFor}
              aria-label={
                f.asks &&
                `Stock grant, total${overYears(years)}, ${f.value}${f.check ? ", check this" : ""}`
              }
              aria-describedby={`${id}-${f.id}`}
              onChange={(e) =>
                setTicked(
                  e.target.checked
                    ? [...ticked, f.id]
                    : // What needs it goes with it.
                      ticked.filter((t) => t !== f.id && NEEDS[t] !== f.id),
                )
              }
            />
          );
          const mark = f.check && <span className="reader-check">Check this</span>;
          return (
            <li key={f.id}>
              {f.asks ? (
                <div className="reader-years">
                  <Years
                    label={
                      <label className="reader-tick" htmlFor={`${id}-${f.id}-tick`}>
                        {tick}
                        {labelOf(f)}
                      </label>
                    }
                    value={years}
                    attempt={attempt}
                    isNeeded={ticked.includes(f.id)}
                    field={yearsField}
                    onChange={(typed) => {
                      setYears(typed);
                      // Saying how long it is means they want it.
                      if (typed && !ticked.includes(f.id)) setTicked([...ticked, f.id]);
                    }}
                  />
                  {mark}
                  <b>{f.value}</b>
                </div>
              ) : (
                <label className="reader-tick" htmlFor={`${id}-${f.id}-tick`}>
                  {tick}
                  <span>
                    <span>
                      {labelOf(f)}
                      {mark && <> {mark}</>}
                    </span>
                    <b>{f.value}</b>
                  </span>
                </label>
              )}
              <div className="reader-why" id={`${id}-${f.id}`}>
                <q>{f.words}</q>
                {f.how && <p>{f.how}</p>}
                {f.check && <p className="reader-doubt">{reasonOf(f.check)}</p>}
                {f.check?.line && <q>{f.check.line}</q>}
                {f.asks && (
                  <p>
                    Enter how many years it covers, from 1 to 6. It starts as the same amount each
                    year.
                  </p>
                )}
                {note && <p>{note}</p>}
                {f.id === "match" && !now.k401 && <p>Counts once you put money in a 401(k).</p>}
                {waitsFor && <p>{waitsFor}</p>}
              </div>
              {f.id === "stock" && needsPrice && (
                <Needed
                  label="Share price today"
                  before="$"
                  hint="Turns your shares into dollars."
                  error={isTried && isPriceBad ? "Enter a share price, like 50." : ""}
                  field={priceField}
                  text={price}
                  onChange={typing(setPrice)}
                />
              )}
              {f.id === "stockPlan" && needsPlan && (
                <Needed
                  label="Share of salary you’ll put in"
                  after="%"
                  hint="The discount only counts on what you buy."
                  error={isTried && isPlanBad ? "Enter a percent, like 10." : ""}
                  field={planField}
                  text={plan}
                  onChange={typing(setPlan)}
                />
              )}
            </li>
          );
        })}
      </ul>
      <Blanks doubts={blank} />
      {now.salary == null && chosen.length > 0 && answers.salary == null && (
        <p className="home-quiet" role="status">
          You’ll need to type your salary to see your own result.
        </p>
      )}
      <div className="reader-actions">
        <button type="button" className="home-main" disabled={!chosen.length} onClick={add}>
          {chosen.length === 1
            ? "Add 1 value"
            : `Add ${chosen.length || ""} values`.replace("  ", " ")}
        </button>
        <button type="button" className="home-link" onClick={props.onBack}>
          Read another
        </button>
        <button type="button" className="home-link" onClick={() => props.onAdd(0)}>
          Cancel
        </button>
      </div>
    </>
  );
}

/** A number a value can't be used without, which the document doesn't say. */
function Needed(props: {
  label: string;
  before?: string;
  after?: string;
  hint: string;
  error: string;
  field: RefObject<HTMLInputElement | null>;
  text: string;
  onChange: (text: string) => void;
}) {
  const { error } = props;
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      <div className="field-box" data-bad={!!error || undefined}>
        {props.before && <span aria-hidden="true">{props.before}</span>}
        <input
          ref={props.field}
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={props.text}
          aria-invalid={!!error}
          aria-describedby={`${id}-help`}
          onChange={(e) => props.onChange(e.target.value)}
        />
        {props.after && <span aria-hidden="true">{props.after}</span>}
      </div>
      <p id={`${id}-help`} className={error ? "field-error" : "field-hint"}>
        {error || props.hint}
      </p>
    </div>
  );
}

/** What was left out, and why. */
function Blanks({ doubts }: { doubts: Doubt[] }) {
  if (!doubts.length) return null;
  return (
    <section className="reader-blank">
      <h3>Left blank</h3>
      <ul>
        {doubts.map((b) => (
          <li key={b.id}>
            <b>{LABELS[b.id]}:</b> {b.why}
          </li>
        ))}
      </ul>
    </section>
  );
}
