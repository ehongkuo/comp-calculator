import { useMemo, useRef, useState } from "react";
import { dollars } from "../../src/flow/words";
import { read, write } from "../../src/homepage/answers";
import { LIKELY_SALARY, type NumberQuestion, questionsIn } from "../../src/homepage/questions";
import { answerText } from "../../src/homepage/words";
import type { PayRecord } from "../../src/model/pay";
import { emptyRecord } from "../../src/model/start";
import { NumberField, StateField } from "../first-result/Fields";
import { Editor, type Last, NextQuestion, Result, Sample } from "../first-result/Page";
import {
  ASKS,
  type Changed,
  hasStock,
  type Next,
  nextQuestion,
  placeName,
  type Told,
  type Topic,
  tell,
  withState,
  yearsOf,
} from "../first-result/story";
import { NO_SOURCE, type Source, StockEditor } from "./StockEditor";
import { tellState, tellStateless, withoutState } from "./story";
import { useLater } from "./useLater";

const DROP = -30;
const TOPICS: Topic[] = ["stock", "bonus", "k401", "signOn", "hsa"];

/** Like the first version, except that salary alone gives a result and stock starts with the company. */
export function Page() {
  // Until they choose a state, the record has one with no tax on pay. `state` is what they chose.
  const [record, setRecord] = useState(() => withoutState(emptyRecord()));
  const a = read(record);
  const [state, setState] = useState("");
  const [isAsking, setAsking] = useState(true);
  const [last, setLast] = useState<Last>({ changed: "basics", before: record });
  /** The state was the last thing they answered. */
  const [isNewState, setNewState] = useState(false);
  const [open, setOpen] = useState<Topic | null>(null);
  const [tried, setTried] = useState<Set<Next>>(new Set());
  const [price, setPrice] = useState(0);
  const [at, setAt] = useState(0);
  const [source, setSource] = useState<Source>(NO_SOURCE);
  const panel = useRef<HTMLDivElement>(null);
  const typing = useLater();

  const isOwn = (a.salary ?? 0) >= LIKELY_SALARY;
  const hasState = state !== "";
  const isBasics = !isOwn || !hasState || isAsking;
  const years = useMemo(() => yearsOf(record), [record]);
  const year = Math.min(at, Math.max(0, years.length - 1));
  /** Stock is a quiet second choice until there's a state. */
  const isStockFirst = isOwn && !hasState && !a.stock && !tried.has("stock");
  const next = isOwn ? nextQuestion(a, tried) : null;

  const show = () => {
    requestAnimationFrame(() => {
      const { top } = panel.current?.getBoundingClientRect() ?? { top: 0 };
      const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (top < 0 || top > innerHeight / 3)
        scrollBy({ top: top - 8, behavior: isCalm ? "instant" : "smooth" });
      panel.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
    });
  };
  const answer = (changed: Changed, after: PayRecord, before = record) => {
    setRecord(after);
    setLast({ changed, before });
    setNewState(false);
    setPrice(0);
  };
  const choose = (id: Next) => {
    if (id === "price") {
      setTried(new Set(tried).add("price"));
      setPrice(DROP);
      show();
    } else setOpen(id);
  };
  const askState = () => {
    setAsking(true);
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLSelectElement>(".basics select");
      field?.scrollIntoView({ block: "center" });
      field?.focus({ preventScroll: true });
    });
  };
  /** Only after changing them. The first time, choosing a state moves on by itself. */
  const closeBasics = () => {
    typing.now();
    if (isOwn && hasState) {
      setAsking(false);
      show();
    }
  };
  const [salary] = questionsIn("salary", a, a) as [NumberQuestion];
  const basics = (
    <form
      className="basics"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        closeBasics();
      }}
      onBlur={(e) => {
        typing.now();
        if (hasState && !e.currentTarget.contains(e.relatedTarget) && document.hasFocus())
          closeBasics();
      }}
    >
      <NumberField
        q={salary}
        value={a.salary}
        onChange={(c) =>
          typing.later(() => {
            // Half a salary, such as the 15 in 150,000, changes nothing.
            if ((c.salary ?? 0) < LIKELY_SALARY) return;
            setRecord((r) => write(r, "salary", { ...read(r), ...c }));
            setLast({ changed: "basics", before: record });
            setNewState(false);
            setPrice(0);
          })
        }
      />
      <div data-next={(isOwn && !hasState) || undefined}>
        <StateField
          value={state}
          isOptional
          hint={
            hasState
              ? undefined
              : isOwn
                ? "Next: see what your state takes."
                : "Optional. You can add it after you see a result."
          }
          onChange={(code, city) => {
            typing.now();
            setState(city ? `${code} ${city}` : code);
            setRecord((r) => (code ? withState(r, code, city, null) : withoutState(r)));
            setPrice(0);
            setNewState(code !== "");
            if (!code) setLast({ changed: "basics", before: record });
            else if (isOwn) {
              setAsking(false);
              show();
            }
          }}
        />
      </div>
    </form>
  );
  const summary = (
    <button type="button" className="summary" onClick={() => setAsking(true)}>
      <span>
        <b>{dollars(a.salary ?? 0)}</b> in <b>{placeName(a)}</b>
      </span>
      <em>Change</em>
    </button>
  );
  const added = TOPICS.filter((t) => (t === "k401" || t === "hsa" ? a[t] != null : a[t]));
  const listed = isOwn && added.length > 0 && (
    <ul className="listed">
      {added.map((t) => (
        <li key={t}>
          <button type="button" className="summary" onClick={() => setOpen(t)}>
            <span>
              {t === "stock" && source.company ? source.company.name : ASKS[t].name}{" "}
              <b>{answerText(t, a)}</b>
            </span>
            <em>Change</em>
          </button>
        </li>
      ))}
    </ul>
  );
  const others = TOPICS.filter(
    (t) => t !== next && (t === "k401" || t === "hsa" ? a[t] == null : !a[t]),
  );
  const asks =
    isOwn &&
    (isStockFirst ? (
      <button type="button" className="home-link" onClick={() => setOpen("stock")}>
        Add stock before my state
      </button>
    ) : (
      <NextQuestion key={next} next={next} others={others} onChoose={choose} />
    ));
  const close = (isDone: boolean, before: PayRecord) => {
    if (isDone) typing.now();
    else {
      typing.forget();
      answer("basics", before);
    }
    setOpen(null);
    show();
  };
  const editor =
    open === "stock" ? (
      <StockEditor
        record={record}
        source={source}
        onChange={(after, before, from) =>
          typing.later(() => {
            setSource(from);
            answer("stock", after, before);
          })
        }
        onClose={(isDone, before, from) => {
          close(isDone, before);
          setSource(from);
        }}
        onNone={() => {
          typing.forget();
          setTried(new Set(tried).add("stock"));
          setOpen(null);
        }}
      />
    ) : (
      open && (
        <Editor
          key={open}
          topic={open}
          record={record}
          onChange={(after, before) => typing.later(() => answer(open, after, before))}
          onClose={close}
        />
      )
    );

  const story = (told: Told) => {
    if (!hasState) return tellStateless(told);
    return isNewState && !told.change ? tellState(told) : tell(told);
  };
  return (
    <main
      className="home"
      data-own={(isOwn && hasState) || undefined}
      data-editing={!!open || undefined}
    >
      <header>
        <h1>See where your pay goes</h1>
        <p className="home-quiet home-intro">
          {isOwn && hasState
            ? "Follow every dollar of a job you have or one you’re considering."
            : "Your salary is enough to start."}
        </p>
      </header>
      <div className="home-layout">
        <div className="home-side">
          <div>
            {isBasics ? basics : summary}
            {listed}
          </div>
          <div className="side-ask">{editor || asks}</div>
        </div>
        <div className="home-result" ref={panel}>
          {isOwn ? (
            <Result
              record={record}
              last={isNewState ? { changed: "basics", before: record } : last}
              year={year}
              onYear={setAt}
              price={price}
              onPrice={tried.has("price") && hasStock(years) ? setPrice : null}
              onAnswer={(changed, after) => {
                answer(changed, after);
                show();
              }}
              onAddPrice={() => setOpen("stock")}
              asks={!open && asks}
              listed={listed}
              story={story}
              onAddState={hasState ? undefined : askState}
              note={
                source.kind === "private" &&
                hasStock(years) && (
                  <p className="money-flow-quiet private">
                    Many private companies’ stock isn’t taxed until it can be sold. This shows it
                    taxed as it arrives.
                  </p>
                )
              }
            />
          ) : (
            <Sample />
          )}
        </div>
      </div>
      <footer className="home-foot foot">
        <p>These are estimates, not advice. Your numbers stay in this browser.</p>
      </footer>
    </main>
  );
}
