import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { SharePrice, YearSwitch } from "../../src/flow/Controls";
import { amounts, flowYears, isShown, type PartId, scaleFor, type Year } from "../../src/flow/flow";
import { sampleJob, samplePerson } from "../../src/flow/sample";
import { useMotion } from "../../src/flow/useMotion";
import { useSize } from "../../src/flow/useSize";
import {
  dollars,
  explain,
  guesses,
  label,
  notes,
  otherGuesses,
  sampleTitle,
} from "../../src/flow/words";
import { type Answers, read, type Vesting, write } from "../../src/homepage/answers";
import { LIKELY_SALARY, type NumberQuestion, questionsIn } from "../../src/homepage/questions";
import { answerText } from "../../src/homepage/words";
import type { Job, PayRecord, Person } from "../../src/model/pay";
import { emptyRecord } from "../../src/model/start";
import { NumberField, StateField } from "./Fields";
import { Bars, Diagram, Table } from "./Picture";
import {
  ASKS,
  type Changed,
  confirmVesting,
  hasStock,
  moves,
  type Next,
  nextQuestion,
  placeName,
  rankedGuesses,
  type Story,
  type Told,
  type Topic,
  tell,
  VESTING_CHOICES,
  without,
  withState,
  yearsOf,
} from "./story";

const DIAGRAM_WIDTH = 560;
const DROP = -30;
export type Last = { changed: Changed; before: PayRecord };
const TOPICS: Topic[] = ["stock", "bonus", "k401", "signOn", "hsa"];

export function Page() {
  const [record, setRecord] = useState(emptyRecord);
  const a = read(record);
  const [state, setState] = useState("");
  const [isAsking, setAsking] = useState(true);
  const [last, setLast] = useState<Last>({ changed: "basics", before: record });
  const [open, setOpen] = useState<Topic | null>(null);
  const [tried, setTried] = useState<Set<Next>>(new Set());
  const [price, setPrice] = useState(0);
  const [at, setAt] = useState(0);
  const panel = useRef<HTMLDivElement>(null);

  const isOwn = (a.salary ?? 0) >= LIKELY_SALARY && !!a.state;
  const isBasics = !isOwn || isAsking;
  const next = isOwn ? nextQuestion(a, tried) : null;
  const years = useMemo(() => yearsOf(record), [record]);
  const year = Math.min(at, Math.max(0, years.length - 1));

  /** The answer is at the top of the picture, so go there. */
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
    setPrice(0);
  };
  const choose = (id: Next) => {
    if (id === "price") {
      setTried(new Set(tried).add("price"));
      setPrice(DROP);
      show();
    } else setOpen(id);
  };
  const closeBasics = () => {
    if (!isOwn) return;
    setAsking(false);
    setLast({ changed: "basics", before: record });
    show();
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
      onBlur={(e) =>
        !e.currentTarget.contains(e.relatedTarget) && document.hasFocus() && closeBasics()
      }
    >
      <NumberField
        q={salary}
        value={a.salary}
        onChange={(c) => setRecord((r) => write(r, "salary", { ...read(r), ...c }))}
      />
      <StateField
        value={state}
        onChange={(code, city) => {
          setState(city ? `${code} ${city}` : code);
          const after = withState(record, code, city, null);
          setRecord(after);
          setLast({ changed: "basics", before: after });
          if ((a.salary ?? 0) >= LIKELY_SALARY) {
            setAsking(false);
            show();
          }
        }}
      />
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
  const listed = isOwn && !isBasics && added.length > 0 && (
    <ul className="listed">
      {added.map((t) => (
        <li key={t}>
          <button type="button" className="summary" onClick={() => setOpen(t)}>
            <span>
              {ASKS[t].name} <b>{answerText(t, a)}</b>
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
  const asks = isOwn && !isBasics && (
    <NextQuestion key={next} next={next} others={others} onChoose={choose} />
  );
  const editor = open && (
    <Editor
      key={open}
      topic={open}
      record={record}
      onChange={(after, before) => answer(open, after, before)}
      onClose={(isDone, before) => {
        setOpen(null);
        if (!isDone) {
          setRecord(before);
          setLast({ changed: "basics", before });
        }
        show();
      }}
      onNone={
        open === "stock"
          ? () => {
              setTried(new Set(tried).add("stock"));
              setOpen(null);
            }
          : undefined
      }
    />
  );

  return (
    <main className="home" data-own={isOwn || undefined} data-editing={!!open || undefined}>
      <header>
        <h1>See where your pay goes</h1>
        <p className="home-quiet home-intro">
          {isOwn
            ? "Follow every dollar of a job you have or one you’re considering."
            : "Two answers show what you keep."}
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
              key="own"
              record={record}
              last={last}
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

export function NextQuestion(props: {
  next: Next | null;
  others: Topic[];
  onChoose: (id: Next) => void;
}) {
  const [isOpen, setOpen] = useState(false);
  const { next, others } = props;
  return (
    <section className="next" aria-label="What to look at next">
      {next && (
        <>
          <h2>{ASKS[next].question}</h2>
          <p className="home-quiet">{ASKS[next].text}</p>
          <button type="button" className="home-main" onClick={() => props.onChoose(next)}>
            {ASKS[next].button}
          </button>
        </>
      )}
      {others.length > 0 && !isOpen && (
        <button type="button" className="home-link" onClick={() => setOpen(true)}>
          Add something else
        </button>
      )}
      {isOpen && (
        <ul>
          {others.map((t) => (
            <li key={t}>
              <button type="button" className="home-link" onClick={() => props.onChoose(t)}>
                {ASKS[t].name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** One or two fields for one kind of pay. The picture follows as they type. */
export function Editor(props: {
  topic: Topic;
  record: PayRecord;
  onChange: (after: PayRecord, before: PayRecord) => void;
  onClose: (isDone: boolean, before: PayRecord) => void;
  onNone?: (() => void) | undefined;
}) {
  const { topic } = props;
  const [before] = useState(props.record);
  const [draft, setDraft] = useState<Answers>(() => read(props.record));
  const [isChecked, setChecked] = useState(false);
  const [amount] = questionsIn(topic, draft, draft) as [NumberQuestion];
  const [price] = questionsIn("prices", draft, draft) as [NumberQuestion];
  const fields: NumberQuestion[] =
    topic === "stock"
      ? [
          amount,
          {
            ...price,
            hint:
              draft.stockUnit === "shares" ? price.hint : "Leave it blank if you don’t know it.",
          },
        ]
      : [amount];
  const isMissing =
    draft[topic] == null ||
    (draft.stockUnit === "shares" && topic === "stock" && draft.price == null);
  const change = (changes: Partial<Answers>) => {
    const all = { ...draft, ...changes };
    setDraft(all);
    setChecked(false);
    props.onChange(write(before, topic, all), before);
  };
  const done = () => (isMissing ? setChecked(true) : props.onClose(true, before));
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape cancels from any field.
    <section
      className="editor"
      onKeyDown={(e) => e.key === "Escape" && props.onClose(false, before)}
    >
      <h2>{ASKS[topic].question}</h2>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          done();
        }}
      >
        {fields.map((q, i) => (
          <NumberField
            key={q.id}
            q={
              isMissing && isChecked && i === 0
                ? { ...q, required: `Enter an amount, like ${q.example}.` }
                : q
            }
            value={draft[q.id]}
            onChange={change}
            isChecked={isChecked}
            focus={i === 0}
          />
        ))}
        <div className="editor-actions">
          <button type="submit" className="home-main">
            Done
          </button>
          {props.onNone && !draft.stock ? (
            <button type="button" className="home-link" onClick={props.onNone}>
              I don’t get stock
            </button>
          ) : (
            <button
              type="button"
              className="home-link"
              onClick={() => props.onClose(false, before)}
            >
              Cancel
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

const sampleYears = flowYears(samplePerson, sampleJob);
export function Sample() {
  if (!sampleYears.ok) return null;
  return (
    <Panel
      person={samplePerson}
      job={sampleJob}
      base={sampleYears.years}
      years={sampleYears.years}
      low={sampleYears.years}
      at={0}
      story={{
        title: sampleTitle(sampleJob),
        text: "Made-up numbers for one year, with stock at $50 a share.",
      }}
      isSample
    />
  );
}

export function Result(props: {
  record: PayRecord;
  last: Last;
  year: number;
  onYear: (at: number) => void;
  price: number;
  onPrice: ((change: number) => void) | null;
  onAnswer: (changed: Changed, after: PayRecord) => void;
  onAddPrice: () => void;
  asks: ReactNode;
  listed: ReactNode;
  /** The three below are for ../salary-first. */
  story?: (told: Told) => Story;
  /** No state yet, so state tax isn't in any amount. */
  onAddState?: (() => void) | undefined;
  /** Something true of this pay that the numbers can't show. */
  note?: ReactNode;
}) {
  const { record, last, year: at, price } = props;
  const [job] = record.jobs as [Job];
  const base = useMemo(() => yearsOf(record), [record]);
  const years = useMemo(() => (price ? yearsOf(record, price) : base), [record, price, base]);
  const low = useMemo(() => yearsOf(record, props.onPrice ? -80 : 0), [record, props.onPrice]);
  const told = { ...last, before: without(record, last), record, at, change: price };
  const now = years[at] as Year;
  const guess = rankedGuesses(record, at)[0];
  // The years are only worth switching between when they differ.
  const incomes = base.map((y) => amounts(y.flow, "year").total);
  const isVaried = Math.max(...incomes) - Math.min(...incomes) >= 100;
  const a = read(record);
  return (
    <Panel
      person={record.person}
      job={job}
      base={base}
      years={years}
      low={low}
      at={at}
      story={(props.story ?? tell)(told)}
      onAddState={props.onAddState}
      moved={moves(told, amounts(now.flow, "year"))}
      asks={props.asks}
      listed={props.listed}
      controls={
        <>
          {isVaried && (
            <div className="years">
              <YearSwitch count={base.length} at={at} compact={false} onChange={props.onYear} />
            </div>
          )}
          {props.onPrice && (
            <div className="price">
              <SharePrice prices={now.prices} change={price} onChange={props.onPrice} />
              {!now.prices.length && (
                <button type="button" className="home-link" onClick={props.onAddPrice}>
                  Add the share price to see it in dollars
                </button>
              )}
            </div>
          )}
          {props.note}
        </>
      }
      guess={
        guess && (
          <section className="guess" key={guess.id} aria-label="Our biggest guess">
            <p>
              <b>{guess.text}</b>{" "}
              {props.onAddState ? guess.effect.replace(/\.$/, ", before state tax.") : guess.effect}
            </p>
            {guess.id === "rate" && (
              <RateField
                onUse={(rate) =>
                  props.onAnswer("rate", withState(record, a.state ?? "", a.city, rate))
                }
              />
            )}
            {guess.id === "filing" && (
              <div className="choices">
                {(
                  [
                    ["single", "I file as single"],
                    ["marriedJointly", "Married, filing together"],
                  ] as const
                ).map(([value, name]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() =>
                      props.onAnswer("filing", write(record, "filing", { ...a, filing: value }))
                    }
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
            {guess.id === "vesting" && (
              <div className="choices">
                {VESTING_CHOICES.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() =>
                      props.onAnswer("vesting", confirmVesting(record, c.value as Vesting))
                    }
                  >
                    {c.name}
                    <i aria-hidden="true">
                      {c.heights.map((percent, y) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: One bar for each year, always in this order.
                        <i key={y} style={{ height: `${percent * 2.4}%` }} />
                      ))}
                    </i>
                  </button>
                ))}
              </div>
            )}
          </section>
        )
      }
    />
  );
}

function RateField({ onUse }: { onUse: (rate: number) => void }) {
  const [rate, setRate] = useState<number | null>(null);
  const [isChecked, setChecked] = useState(false);
  const blank = { ...emptyRecord() };
  const [, q] = questionsIn("state", { ...read(blank), state: "CO" }, read(blank)) as [
    unknown,
    NumberQuestion,
  ];
  const use = () => (rate == null ? setChecked(true) : onUse(rate));
  return (
    <div className="rate">
      <NumberField
        q={{ ...q, label: "Your state tax rate", hint: undefined }}
        value={rate}
        isChecked={isChecked}
        onChange={(c) => setRate(c.rate ?? null)}
        onDone={use}
      />
      <button type="button" onClick={use}>
        Use my rate
      </button>
    </div>
  );
}

function Panel(props: {
  person: Person;
  job: Job;
  base: Year[];
  years: Year[];
  /** At the lowest share price, so nothing rescales as it falls. */
  low: Year[];
  at: number;
  story: Story;
  moved?: Partial<Record<PartId, string>>;
  controls?: ReactNode;
  guess?: ReactNode;
  asks?: ReactNode;
  listed?: ReactNode;
  isSample?: boolean;
  onAddState?: (() => void) | undefined;
}) {
  const { person, job, base, years, at, story, moved = {}, isSample } = props;
  const [ref, size] = useSize<HTMLDivElement>();
  const [selected, setSelected] = useState<PartId | null>(null);
  const year = years[at] as Year;
  const { flow } = year;
  const [highest, setHighest] = useState(0);
  const rise = Math.max(0, ...years.map((y) => scaleFor([y]).tallest));
  if (years !== base && rise > highest) setHighest(rise);
  const scale = scaleFor([...base, ...years, ...props.low]);
  const tallest = Math.max(scale.tallest, years === base ? 0 : highest);
  const { picture, animate } = useMotion({ flow, tallest, longest: scale.longest });
  const drawnLast = useRef({ base, picture });
  useLayoutEffect(() => {
    if (drawnLast.current.base !== base) animate(drawnLast.current.picture);
    drawnLast.current = { base, picture };
  });
  useEffect(() => {
    if (!selected) return;
    const clear = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null);
    document.addEventListener("keydown", clear);
    return () => document.removeEventListener("keydown", clear);
  }, [selected]);

  const shown = amounts(flow, "year");
  const chosen = selected && isShown(flow.parts[selected]) ? selected : null;
  const about = chosen
    ? explain(chosen, { year, shown, period: "year", person, whose: isSample ? "this" : "your" })
    : null;
  const guessed = guesses(person, job, year);
  // A mark on a total covers the parts under it. A part has its own only when we don't have the rules for it.
  const marks: Partial<Record<PartId, string>> = {
    taxes: "estimate",
    ...(job.places[0]?.taxRatePercent?.source === "assumed" && {
      state: `${job.places[0].taxRatePercent.value}% guess`,
    }),
    ...(job.pay.some((p) => p.kind === "stockGrant" && p.vesting.source === "assumed") && {
      vesting: "estimate",
    }),
    ...(props.onAddState && { taxes: "no state tax yet", cash: "before state tax" }),
  };
  const isPhone = size != null && size.width < DIAGRAM_WIDTH * size.text;
  const drawn = {
    picture,
    shown: amounts(picture.flow, "year"),
    marks,
    moved,
    noState: !!props.onAddState,
    before: years !== base ? ((base[at] as Year).flow ?? null) : null,
    selected: chosen,
    onSelect: (id: PartId) => {
      if (id === "state" && props.onAddState) return props.onAddState();
      setSelected(id === selected ? null : id);
      // Our guessed rate can be corrected from the amount it changes.
      if (id === "state" && marks.state)
        document.querySelector<HTMLElement>(".rate input")?.focus();
    },
  };
  return (
    <section className="money-flow" data-sample={isSample || undefined} aria-labelledby="title">
      <div className="story" aria-live="polite">
        <h2 id="title" tabIndex={-1}>
          {story.title}
        </h2>
        <p className="money-flow-quiet">{story.text}</p>
      </div>
      {props.controls}
      <div ref={ref} className="money-flow-picture">
        {size &&
          (isPhone ? (
            <Bars {...drawn} about={about} />
          ) : (
            <Diagram {...drawn} width={size.width} text={size.text} />
          ))}
      </div>
      {!isPhone && (
        <p className="money-flow-quiet about">
          {chosen ? (
            <>
              <b>{label(chosen, flow)}:</b> {about}
            </>
          ) : (
            "Amounts are for a full year. Select any part to follow it."
          )}
        </p>
      )}
      {/* On phones the next question comes right after the picture. On desktop it's beside it. */}
      {props.asks && <div className="after-ask">{props.asks}</div>}
      {props.guess}
      {props.listed}
      {!isSample && (
        <div className="more">
          <details>
            <summary>See these numbers as a table</summary>
            <Table flow={flow} shown={shown} noState={!!props.onAddState} />
          </details>
          <details>
            <summary>How we worked this out</summary>
            <ul>
              {props.onAddState && (
                <li>State tax isn’t in these numbers until you choose a state.</li>
              )}
              <li>{otherGuesses(guessed)}</li>
              {notes(job, year)
                .filter((n) => !n.startsWith("Monthly"))
                .map((n) => (
                  <li key={n}>{n}</li>
                ))}
            </ul>
          </details>
        </div>
      )}
    </section>
  );
}
