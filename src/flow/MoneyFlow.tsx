import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Job, Person } from "../model/pay";
import { SAMPLE_JOB_ID } from "../model/start";
import "../styles/money-flow.css";
import { Bars } from "./Bars";
import { PeriodSwitch, SharePrice, YearSwitch, yearName } from "./Controls";
import { Diagram } from "./Diagram";
import {
  amounts,
  type Flow,
  flowYears,
  INS,
  isShown,
  OUTS,
  type PartId,
  type Period,
  PRICE_RANGE,
  scaleFor,
  shown as shownParts,
  type Year,
} from "./flow";
import { GuessList } from "./GuessList";
import { useMotion } from "./useMotion";
import { useSize } from "./useSize";
import {
  amount,
  dollars,
  explain,
  guesses,
  label,
  limitText,
  notes,
  otherGuesses,
  per,
  percent,
  pool,
  priceEffect,
  priceText,
  problemText,
  sampleTitle,
  type Topic,
} from "./words";
import { YearDates } from "./YearDates";

/** Narrower than this, bars replace the diagram. */
const DIAGRAM_WIDTH = 560;

/** Lets a screen open its questions from the flow. Without it, parts are only explained. */
export type Editing = {
  /** The part being changed. */
  part: PartId | null;
  /** They tapped a part, or tapped the chosen one again. */
  onPart: (part: PartId | null) => void;
  onTopic: (topic: Topic) => void;
  /** The chosen part's name and explanation, whenever they change. */
  onAbout: (about: { title: string; text: string } | null) => void;
};
type Props = { person: Person; job: Job; edit?: Editing | undefined };

/** Where one job's money goes: a diagram on larger screens, bars on phones. */
export function MoneyFlow({ person, job, edit }: Props) {
  const base = useMemo(() => flowYears(person, job), [person, job]);
  if (!base.ok)
    return (
      <section className="money-flow" aria-labelledby="money-flow-title">
        <h2 id="money-flow-title">Not enough to show yet</h2>
        {base.problems.map((p) => (
          <p key={JSON.stringify(p)}>{problemText(p, job)}</p>
        ))}
      </section>
    );
  // The key starts over for another job, so motion never mixes one job's numbers with another's.
  return <Picture key={job.id} person={person} job={job} edit={edit} base={base.years} />;
}

function Picture({ person, job, edit, base }: Props & { base: Year[] }) {
  /** 1 is the first year of the job, and 0 is the calendar year before it in the list, when there is one. */
  const [chosenYear, setYear] = useState(1);
  const first = base[0]?.isCalendar ? 0 : 1;
  const [wasFirst, setWasFirst] = useState(first);
  if (wasFirst !== first) {
    // Pay from an earlier job shows only in its calendar year, so go there when it's added.
    setWasFirst(first);
    if (first === 0 || chosenYear === 0) setYear(first);
  }
  const [period, setPeriod] = useState<Period>("month");
  const [chosenPrice, setPrice] = useState(0);
  const [highest, setHighest] = useState(0);
  const [tapped, setTapped] = useState<PartId | null>(null);
  const [chosenPart, setPart] = edit ? [edit.part, edit.onPart] : [tapped, setTapped];
  const how = useRef<HTMLDetailsElement>(null);
  const [ref, size] = useSize<HTMLDivElement>();

  const hasStock = base.some((y) => isShown(y.flow.parts.vesting));
  const price = hasStock ? chosenPrice : 0;
  const [years, scale] = useMemo(() => {
    const at = (change: number) => {
      const changed = change ? flowYears(person, job, change / 100) : null;
      return changed?.ok ? changed.years : base;
    };
    // Room for the highest price so far, so nothing rescales between years or as the price falls.
    // Falling can mean drawing more from savings, so there's room for the lowest price too.
    const all = [base, at(hasStock ? highest : 0), at(hasStock ? PRICE_RANGE.min : 0)].flat();
    return [at(price), scaleFor(all)];
  }, [person, job, base, hasStock, price, highest]);
  const at = Math.min(Math.max(0, chosenYear - first), years.length - 1);
  const [year, before] = [years[at] as Year, base[at] as Year];
  const { flow } = year;

  const { picture, animate, stop } = useMotion({ flow, ...scale });
  // An answer changed, so move there from what was last drawn.
  const drawnLast = useRef({ base, picture });
  useLayoutEffect(() => {
    if (drawnLast.current.base !== base) animate(drawnLast.current.picture);
    drawnLast.current = { base, picture };
  });

  const isSample = job.id === SAMPLE_JOB_ID;
  const whose = isSample ? "this" : "your";
  const shown = amounts(flow, period);
  const selected = chosenPart && isShown(flow.parts[chosenPart]) ? chosenPart : null;
  const isTraced = !edit && selected != null;
  useEffect(() => {
    if (!isTraced) return;
    const clear = (e: KeyboardEvent) => e.key === "Escape" && setTapped(null);
    document.addEventListener("keydown", clear);
    return () => document.removeEventListener("keydown", clear);
  }, [isTraced]);

  const guessed = guesses(person, job, year);
  const drawn = {
    picture,
    shown: amounts(picture.flow, period),
    period,
    marks: new Set(guessed.flatMap((g) => g.marks)),
    selected,
    onSelect: (id: PartId) => setPart(id === selected ? null : id),
  };
  const isPhone = size != null && size.width < DIAGRAM_WIDTH * size.text;
  const about = selected ? explain(selected, { year, shown, period, person, whose }) : null;
  const title = selected && label(selected, flow);
  const onAbout = edit?.onAbout;
  useLayoutEffect(() => {
    onAbout?.(title && about ? { title, text: about } : null);
    return () => onAbout?.(null);
  }, [onAbout, title, about]);
  const limit = limitText(year);
  const taxes = `${percent(flow.parts.taxes, flow)} of ${whose} ${pool(flow)} goes to taxes`;
  const effect = price ? priceEffect(price, shown, amounts(before.flow, period), period) : null;
  const detail =
    selected && !isPhone && !edit ? (
      <>
        <b>{label(selected, flow)}:</b> {about}
      </>
    ) : (
      (effect ??
      (edit
        ? `Tap any ${isPhone ? "amount to change it" : "part to follow it and change it"}.`
        : `Tap any part to ${isPhone ? "see what it is" : "follow it"}.`))
    );

  const drawing = size && (
    <div className="money-flow-picture">
      {isPhone ? (
        <Bars {...drawn} about={edit ? null : about} />
      ) : (
        <Diagram {...drawn} width={size.width} text={size.text} />
      )}
    </div>
  );
  return (
    <section
      className="money-flow"
      data-sample={isSample || undefined}
      aria-labelledby="money-flow-title"
    >
      <h2 id="money-flow-title">{isSample ? sampleTitle(job) : taxes}</h2>
      {isSample && (
        <p className="money-flow-quiet">
          Made-up numbers for year 1, per month, at {priceText(year.prices, 0)} a share. Enter a
          salary and state to see yours.
        </p>
      )}
      {!isSample && (
        <div className="money-flow-controls">
          {years.length > 1 && (
            <YearSwitch
              years={years}
              at={at}
              compact={isPhone}
              onChange={(next) => {
                animate();
                setYear(next + first);
              }}
            />
          )}
          <PeriodSwitch
            period={period}
            onChange={(next) => {
              stop();
              setPeriod(next);
            }}
          />
        </div>
      )}
      {!isSample && <YearDates job={job} year={year} number={at + first} />}
      <div ref={ref}>
        {/* The slider sits below the bars and above the diagram. The picture is what moves, so the slider
            keeps keyboard focus when a turned or resized screen switches between them. */}
        {isPhone && drawing}
        {hasStock && !isSample && (
          <SharePrice
            prices={year.prices}
            change={price}
            onChange={(next) => {
              stop();
              setPrice(next);
              setHighest((highest) => Math.max(highest, next));
            }}
          />
        )}
        {!isPhone && drawing}
      </div>
      <p className="money-flow-detail money-flow-quiet">{detail}</p>
      {edit ? (
        <GuessList
          guesses={guessed}
          year={year}
          isPhone={isPhone}
          onTopic={edit.onTopic}
          onRules={() => {
            if (!how.current) return;
            how.current.open = true;
            how.current.scrollIntoView({ block: "center" });
            how.current.querySelector("summary")?.focus({ preventScroll: true });
          }}
        />
      ) : (
        !isSample && (
          <p className="money-flow-quiet">
            We assumed {new Intl.ListFormat("en-US").format(guessed.map((g) => g.text))}.
          </p>
        )
      )}
      {limit && <p className="money-flow-quiet">{limit}</p>}
      <details>
        <summary>See these numbers as a table</summary>
        <Table flow={flow} period={period} />
      </details>
      <details ref={how}>
        <summary>How we worked this out</summary>
        <ul>
          {(edit || isSample) && <li>{otherGuesses(guessed)}</li>}
          {notes(job, year).map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </details>
      <Announcer
        text={
          selected
            ? `${label(selected, flow)}: ${about}`
            : `${yearName(years, at)}. ${label("cash", flow)} ${dollars(shown.cash)}, taxes ${dollars(shown.taxes)}, ${per(period)}.`
        }
      />
    </section>
  );
}

function Table({ flow, period }: { flow: Flow; period: Period }) {
  const shown = amounts(flow, period);
  const group = (ids: PartId[], total: string) => (
    <tbody>
      {shownParts(flow, ids).map((id) => (
        <tr key={id}>
          <th scope="row">{label(id, flow)}</th>
          <td>{amount(shown[id], period)}</td>
        </tr>
      ))}
      <tr>
        <th scope="row">
          {total}, {per(period)}
        </th>
        <td>{dollars(shown.total)}</td>
      </tr>
    </tbody>
  );
  return (
    <table>
      {group(INS, "Total in")}
      {group(OUTS, "Total out")}
    </table>
  );
}

/** Tells screen readers what changed, once it settles. Says nothing when the page first loads. */
function Announcer({ text }: { text: string }) {
  const [first] = useState(text);
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (text === first && !said) return;
    const wait = setTimeout(() => setSaid(text), 600);
    return () => clearTimeout(wait);
  }, [text, first, said]);
  return (
    <p className="visually-hidden" aria-live="polite">
      {said}
    </p>
  );
}
