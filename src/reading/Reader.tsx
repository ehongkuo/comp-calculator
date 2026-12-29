import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { dollars } from "../flow/words";
import { type Answers, type Form, has, read } from "../homepage/answers";
import { parseNumber } from "../homepage/typed";
import { answerText, share401k } from "../homepage/words";
import { payStore, usePay } from "../storage/usePay";
import { confirm } from "./confirm";
import { type Doubt, type Found, type Id, isUnsettled, LABELS, type Reading } from "./found";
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
  bonus: "bonus",
  stock: "stock",
  vesting: null,
  signOn: "signOn",
  k401: null,
  afterTax: null,
  hsa: "hsa",
  filing: "filing",
};
/** What confirming this would take the place of. */
function replaces({ id, answers }: Found, now: Answers): string | null {
  const isSame = Object.entries(answers).every(([key, v]) => now[key as keyof Answers] === v);
  if (isSame) return "Already in your pay";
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
  const form = FORMS[id];
  return form && has(form, now) ? `Replaces ${answerText(form, now)}` : null;
}

function Review(props: { reading: Reading; onBack: () => void; onAdd: (count: number) => void }) {
  const { found, blank } = props.reading;
  const { record } = usePay();
  const now = useMemo(() => read(record), [record]);
  const [ticked, setTicked] = useState<Id[]>([]);
  const [price, setPrice] = useState("");
  const [isTried, setIsTried] = useState(false);
  const priceField = useRef<HTMLInputElement>(null);
  const id = useId();

  const chosen = found.filter((f) => ticked.includes(f.id));
  const answers: Partial<Answers> = Object.assign({}, ...chosen.map((f) => f.answers));
  const needsPrice = answers.stockUnit === "shares" && now.price == null;
  const typedPrice = parseNumber(price.replace("$", ""));
  const isPriceBad = needsPrice && !(typedPrice > 0 && typedPrice <= 1e6);
  const hasStock = answers.stock != null || now.stock != null;

  const add = () => {
    setIsTried(true);
    if (isPriceBad) return priceField.current?.focus();
    payStore.update((latest) => confirm(latest, answers, needsPrice ? typedPrice : undefined));
    props.onAdd(chosen.length);
  };
  return (
    <>
      <p className="home-quiet">Tick the ones that are right. Only those are added to your pay.</p>
      <ul className="reader-found">
        {found.map((f) => {
          const note = replaces(f, now);
          const isWaiting = f.id === "vesting" && !hasStock;
          return (
            <li key={f.id}>
              <label>
                <input
                  type="checkbox"
                  disabled={isWaiting}
                  checked={ticked.includes(f.id) && !isWaiting}
                  aria-describedby={`${id}-${f.id}`}
                  onChange={(e) =>
                    setTicked(
                      e.target.checked
                        ? [...ticked, f.id]
                        : // Its schedule goes with it.
                          ticked.filter(
                            (t) => t !== f.id && !(f.id === "stock" && t === "vesting"),
                          ),
                    )
                  }
                />
                <span>
                  <span>{LABELS[f.id]}</span>
                  <b>{f.value}</b>
                </span>
              </label>
              <div id={`${id}-${f.id}`}>
                <q>{f.words}</q>
                {f.how && <p>{f.how}</p>}
                {note && <p>{note}</p>}
                {isWaiting && <p>Tick the stock grant first.</p>}
              </div>
              {f.id === "stock" && needsPrice && (
                <div className="field">
                  <label htmlFor={`${id}-price`}>Share price today</label>
                  <div className="field-box" data-bad={(isTried && isPriceBad) || undefined}>
                    <span aria-hidden="true">$</span>
                    <input
                      ref={priceField}
                      id={`${id}-price`}
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={price}
                      aria-invalid={isTried && isPriceBad}
                      aria-describedby={`${id}-price-help`}
                      onChange={(e) => {
                        setPrice(e.target.value);
                        setIsTried(false);
                      }}
                    />
                  </div>
                  <p
                    id={`${id}-price-help`}
                    className={isTried && isPriceBad ? "field-error" : "field-hint"}
                  >
                    {isTried && isPriceBad
                      ? "Enter a share price, like 50."
                      : "Turns your shares into dollars."}
                  </p>
                </div>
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
