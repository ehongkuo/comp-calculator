import {
  type ReactNode,
  type ToggleEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Problem } from "../math/fromPay";
import type { Job, Person } from "../model/pay";
import { SAMPLE_JOB_ID } from "../model/start";
import "../styles/money-flow.css";
import { Bars } from "./Bars";
import { Cells } from "./Cells";
import { ChartSwitch, PeriodSwitch, SharePrice, YearSwitch, yearName } from "./Controls";
import { Diagram } from "./Diagram";
import {
  amounts,
  atGrantPrices,
  type Flow,
  flowYears,
  grantEndsAfter,
  INS,
  isShown,
  keepOfNext,
  type NoStateTax,
  OUTS,
  type PartId,
  type Period,
  PRICE_RANGE,
  scaleFor,
  shown as shownParts,
  takeHome,
  type Year,
  yearsSoFar,
} from "./flow";
import { GuessList } from "./GuessList";
import { LaterSection } from "./LaterSection";
import { monthsDiffer } from "./monthsDiffer";
import { RatesSection } from "./RatesSection";
import { type Last, tell, tellTyped } from "./story";
import { Totals } from "./Totals";
import { useExplain } from "./useExplain";
import { useMonthView } from "./useMonthView";
import { useMotion } from "./useMotion";
import { useSize } from "./useSize";
import {
  amount,
  dollars,
  estimates,
  guesses,
  label,
  limitText,
  otherGuesses,
  per,
  priceRange,
  priceText,
  problemText,
  sampleTitle,
  type Topic,
} from "./words";
import { YearDates } from "./YearDates";

const loadNotes = () => import("./notes");

/** Narrower than this, bars replace the diagram. */
const DIAGRAM_WIDTH = 560;

/** Lets a screen open its questions from the flow. Without it, parts are only explained. */
export type Editing = {
  /** The part being changed. */
  part: PartId | null;
  /** They tapped a part, or tapped the chosen one again. */
  onPart: (part: PartId | null) => void;
  onTopic: (topic: Topic) => void;
  /** They want to type a share price instead of sliding it. */
  onTypePrice: () => void;
  /** The chosen part's name and explanation, whenever they change. */
  onAbout: (about: { title: string; text: string } | null) => void;
  /** How far they moved the share price, in percent. */
  price: number;
  onPrice: (change: number) => void;
  /** They moved the price after their last answer, so the headline is about that. */
  isPriceLatest: boolean;
  /** A share price was their last answer, so the headline is about how far today's is from the grant's. */
  isTypedPriceLatest: boolean;
  /** Whether today's typed price and the grant's make a difference worth showing, in the year and period chosen. */
  onPriceGap: (hasGap: boolean) => void;
  /** The last thing they added, so the headline can say what it did. */
  last: Last | null;
  /** The next question, when there's no room for it beside the flow. */
  next: ReactNode;
  /** How they were looking at it before, to start from. */
  startView: View | null;
  onView: (view: View) => void;
};
/** How they're looking at the numbers. None of it is saved. */
export type View = {
  /** 1 is the first year of the job, and 0 is the calendar year before it in the list, when there is one. */
  year: number;
  period: Period;
  /** The month they picked, 0 to 11. Null for the one that's most like the others. */
  month: number | null;
  choseBars: boolean;
  /** The highest share price they tried, in percent, which the picture has room for. */
  highest: number;
  showsAllGuesses: boolean;
  /** The cells they opened, on phones. */
  cells: readonly PartId[];
  /** The sections they opened below the picture. */
  sections: readonly Section[];
};
type Section = "rates" | "table" | "how";
const START: View = {
  year: 1,
  period: "month",
  month: null,
  choseBars: false,
  highest: 0,
  showsAllGuesses: false,
  cells: [],
  sections: [],
};
type Props = { person: Person; job: Job; edit?: Editing | undefined };

/** Where one job's money goes: a diagram on larger screens, bars on phones. */
export function MoneyFlow({ person, job, edit }: Props) {
  const base = useMemo(() => yearsSoFar(person, job), [person, job]);
  // Someone's own page always has something to show. Elsewhere, a missing state is a problem to point out.
  if (base.ok && base.missing && !edit)
    return <Missing job={job} problems={problemsIn(person, job)} />;
  if (!base.ok) return <Missing job={job} problems={base.problems} />;
  // The key starts over for another job, so motion never mixes one job's numbers with another's.
  return (
    <Picture
      key={job.id}
      person={person}
      job={base.shown}
      named={job}
      edit={edit}
      base={base.years}
      missing={base.missing}
    />
  );
}

function Missing({ job, problems }: { job: Job; problems: Problem[] }) {
  return (
    <section className="money-flow" aria-labelledby="money-flow-title">
      <h2 id="money-flow-title">Not enough to show yet</h2>
      {problems.map((p) => (
        <p key={JSON.stringify(p)}>{problemText(p, job)}</p>
      ))}
    </section>
  );
}
const problemsIn = (person: Person, job: Job) => {
  const years = flowYears(person, job);
  return years.ok ? [] : years.problems;
};

/** What a percent of the share price is a percent of. */
const grantIn = (job: Job) =>
  JSON.stringify([job.sharePrice, job.pay.filter((p) => p.kind === "stockGrant")]);

/** `job` is the one behind the numbers. `named` is what they entered, which may still need a state or its rate. */
function Picture(props: Props & { named: Job; base: Year[]; missing: NoStateTax | null }) {
  const { person, job, named, edit, base, missing } = props;
  const [view, setView] = useState(edit?.startView ?? START);
  const { year: chosenYear, choseBars, highest } = view;
  const look = (changes: Partial<View>) => setView((view) => ({ ...view, ...changes }));
  const onView = edit?.onView;
  useLayoutEffect(() => onView?.(view), [onView, view]);
  const first = base[0]?.isCalendar ? 0 : 1;
  const [wasFirst, setWasFirst] = useState(first);
  if (wasFirst !== first) {
    // Pay from an earlier job shows only in its calendar year, so go there when it's added.
    setWasFirst(first);
    if (first === 0 || chosenYear === 0) look({ year: first });
  }
  const [movedPrice, movePrice] = useState(0);
  const [chosenPrice, setPrice] = edit ? [edit.price, edit.onPrice] : [movedPrice, movePrice];
  const grant = grantIn(named);
  const [triedOn, setTriedOn] = useState(grant);
  const [tapped, setTapped] = useState<PartId | null>(null);
  const [chosenPart, setPart] = edit ? [edit.part, edit.onPart] : [tapped, setTapped];
  const how = useRef<HTMLDetailsElement>(null);
  const [ref, size] = useSize<HTMLDivElement>();

  const hasStock = base.some((y) => isShown(y.flow.parts.vesting));
  const price = hasStock ? chosenPrice : 0;
  if (triedOn !== grant) {
    // Another grant, or another price typed for it, so what they tried before says nothing about this one.
    setTriedOn(grant);
    look({ highest: Math.max(0, price) });
  } else if (price > highest) {
    // However it got there: the slider, or a button beside the flow.
    look({ highest: price });
  }
  const { byMonth, load } = useMonthView();
  const [hasFailed, setFailed] = useState(false);
  /** Counts choices of a period, so one that loads slowly never replaces a later one. */
  const chosen = useRef(0);
  const hasMonths = useMemo(() => monthsDiffer(base), [base]);
  const period = view.period === "oneMonth" && !(hasMonths && byMonth) ? "month" : view.period;
  const isByMonth = period === "oneMonth";
  /** What the headline compares: whole years, or their average months. One month on its own has its own headline. */
  const perAverage = period === "year" ? "year" : "month";
  /** The same years with shares still at their grant price. */
  const atGrant = useMemo(() => {
    const then = atGrantPrices(job);
    const years = then && flowYears(person, then);
    return years?.ok ? years.years : null;
  }, [person, job]);
  const [years, scale, tallest] = useMemo(() => {
    const at = (change: number) => {
      const changed = change ? flowYears(person, job, change / 100) : null;
      return changed?.ok ? changed.years : base;
    };
    // Room for the highest price so far, so nothing rescales between years or as the price falls.
    // Falling can mean drawing more from savings, so there's room for the lowest price too.
    const all = [base, at(hasStock ? highest : 0), at(hasStock ? PRICE_RANGE.min : 0)].flat();
    // The months also have room for the grant price, so typing a lower one moves them the same way the slider does.
    const flows =
      isByMonth && byMonth
        ? [...all, ...(atGrant ?? [])].flatMap(byMonth.toMonths).map((m) => m.flow)
        : all.map((y) => y.flow);
    // The months' columns hold their scale the same way.
    const tallest = Math.max(
      1,
      ...flows.map(({ parts }) => Math.max(takeHome(parts), parts.vesting)),
    );
    return [at(price), scaleFor(flows), tallest];
  }, [person, job, base, atGrant, hasStock, price, highest, isByMonth, byMonth]);
  const at = Math.min(Math.max(0, chosenYear - first), years.length - 1);
  const [year, before] = [years[at] as Year, base[at] as Year];
  const months = useMemo(
    () =>
      isByMonth && byMonth
        ? byMonth.monthSums(year, byMonth.monthNames(job, year, at + first))
        : null,
    [job, year, at, first, isByMonth, byMonth],
  );
  const picked = months && byMonth ? (view.month ?? byMonth.normalMonth(months)) : null;
  const month = (months && picked != null && months[picked]?.name) || null;
  /** The year's, or the month's they picked. */
  const flow = (picked != null && byMonth?.toMonths(year)[picked]?.flow) || year.flow;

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

  const last = edit?.last ?? null;
  /** The last thing they added, at the same share price. */
  const without = useMemo(() => {
    const years = last && yearsSoFar(last.person, last.job, price / 100);
    return years?.ok ? years.years : null;
  }, [last, price]);
  const then = atGrant?.[at];
  const typed = then
    ? {
        today: priceRange(before.prices),
        atGrant: priceRange(then.prices),
        was: amounts(then.flow, perAverage),
      }
    : null;
  const hasGap =
    typed != null && tellTyped(amounts(before.flow, perAverage), typed, perAverage) != null;
  const onPriceGap = edit?.onPriceGap;
  useLayoutEffect(() => onPriceGap?.(hasGap), [onPriceGap, hasGap]);
  const next = useMemo(
    () => keepOfNext(person, job, at + first - 1, price / 100, year.isCalendar),
    [person, job, at, first, price, year.isCalendar],
  );
  const was = without && (without[at] ?? without.at(-1));
  const told = tell({
    person,
    job: missing ? named : job,
    year,
    now: amounts(year.flow, perAverage),
    period: perAverage,
    price:
      price && (edit?.isPriceLatest ?? true)
        ? { change: price, was: amounts(before.flow, perAverage) }
        : null,
    last: last && was ? { added: last.added, was: amounts(was.flow, perAverage) } : null,
    typed: edit?.isTypedPriceLatest ? typed : null,
    next,
    missing,
  });
  const story = months && byMonth ? byMonth.tellMonths(months) : told;

  const guessed = guesses(person, job, year, period);
  const estimated = estimates(guessed);
  // The totals just above mark the same taxes, and take-home cash, so the flow doesn't say it again.
  const marks = Object.fromEntries(
    [...estimated]
      .filter((id) => id !== "taxes" && (id !== "cash" || isShown(flow.parts.spending)))
      .map((id) => [id, "estimate"]),
  );
  const drawn = {
    picture,
    shown: amounts(picture.flow, period),
    period,
    marks: missing ? { ...marks, taxes: "no state tax yet" } : marks,
    selected,
    onSelect: (id: PartId) => setPart(id === selected ? null : id),
  };
  const isPhone = size != null && size.width < DIAGRAM_WIDTH * size.text;
  const isCrowded = size != null && size.width < 704 * size.text;
  /** Cells are all that fits on phones. Wider screens can choose bars. */
  const isBars = isPhone || choseBars;
  const explain = useExplain(selected ?? (isPhone ? view.cells.join(" ") : null));
  const explained = { job, year: { ...year, flow }, shown, period, person, whose } as const;
  const about = selected ? (explain?.(selected, explained) ?? "One moment…") : null;
  const title = selected && label(selected, flow);
  const onAbout = edit?.onAbout;
  useLayoutEffect(() => {
    onAbout?.(title && about && explain ? { title, text: about } : null);
    return () => onAbout?.(null);
  }, [onAbout, title, about, explain]);
  const limit = limitText(year);
  const detail =
    selected && !isBars && !edit ? (
      <>
        <b>{label(selected, flow)}:</b> {about}
      </>
    ) : isPhone ? (
      "Tap a category to open it."
    ) : edit ? (
      `Tap any ${isBars ? "amount to change it" : "part to follow it and change it"}.`
    ) : (
      `Tap any part to ${isBars ? "see what it is" : "follow it"}.`
    );

  const section = (name: Section) => ({
    open: view.sections.includes(name),
    onToggle: (e: ToggleEvent<HTMLDetailsElement>) => {
      const { open } = e.currentTarget;
      setView((view) => {
        const others = view.sections.filter((s) => s !== name);
        return { ...view, sections: open ? [...others, name] : others };
      });
    },
  });

  const drawing = size && (
    <div className="money-flow-picture">
      {isPhone ? (
        <Cells
          {...drawn}
          open={view.cells}
          onOpen={(cells) => look({ cells })}
          reason={(id) => explain?.(id, explained, true) ?? "One moment…"}
          about={edit ? null : about}
          canChange={edit != null}
        />
      ) : isBars ? (
        <Bars {...drawn} about={edit ? null : about} />
      ) : (
        <Diagram {...drawn} width={size.width} text={size.text} />
      )}
    </div>
  );
  const headline = (
    <div key="story" className="flow-story">
      <h2 id="money-flow-title">{isSample ? sampleTitle(job) : story.title}</h2>
      <p className="money-flow-quiet">
        {isSample
          ? `Made-up numbers for an average month of year 1, at ${priceText(year.prices, 0)} a share.`
          : story.text}
      </p>
    </div>
  );
  const totals = (
    <Totals
      key="totals"
      flow={flow}
      shown={shown}
      period={period}
      month={month}
      marks={estimated}
      missing={missing}
      note={isSample ? null : story.note}
    />
  );
  return (
    <section
      className="money-flow"
      data-sample={isSample || undefined}
      data-stock={(hasStock && !isSample) || undefined}
      aria-labelledby="money-flow-title"
    >
      {/* The label comes first, so nobody takes the sample for their own pay. */}
      {isSample ? [headline, totals] : [totals, headline]}
      {!isSample && (
        <div className="money-flow-controls">
          {years.length > 1 && (
            <YearSwitch
              years={years}
              at={at}
              // A calendar year and three periods don't fit in one row on the narrowest desktops.
              compact={isPhone || (isCrowded && !!base[0]?.isCalendar && hasMonths)}
              onChange={(next) => {
                animate();
                look({ year: next + first });
              }}
            />
          )}
          {size && !isPhone && (
            <ChartSwitch isBars={isBars} onChange={(choseBars) => look({ choseBars })} />
          )}
          <PeriodSwitch
            period={period}
            hasMonths={hasMonths}
            onChange={async (next) => {
              const choice = ++chosen.current;
              const isLoaded = next !== "oneMonth" || byMonth != null || (await load());
              if (choice !== chosen.current) return;
              setFailed(!isLoaded);
              if (!isLoaded) return;
              stop();
              look({ period: next });
            }}
          />
        </div>
      )}
      <div role="status">
        {hasFailed && "That didn’t load. Check your connection and try again."}
      </div>
      {!isSample && (
        <YearDates job={job} year={year} number={at + first} grantEnds={grantEndsAfter(base)} />
      )}
      {picked != null && months && byMonth && size && (
        <byMonth.Months
          months={months}
          at={picked}
          most={tallest}
          sum={byMonth.yearSum(year, months)}
          isPhone={isPhone}
          onChange={(next) => {
            animate();
            look({ month: next });
          }}
        />
      )}
      <div ref={ref}>
        {/* The slider sits below the bars and above the diagram. The picture is what moves, so the slider
            keeps keyboard focus when a turned or resized screen switches between them. */}
        {isPhone && drawing}
        {hasStock && !isSample && (
          <SharePrice
            prices={year.prices}
            change={price}
            onType={edit?.onTypePrice}
            onChange={(next) => {
              stop();
              setPrice(next);
            }}
          />
        )}
        {!isPhone && drawing}
      </div>
      <p className="money-flow-detail money-flow-quiet">{detail}</p>
      {edit?.next}
      {edit ? (
        <GuessList
          guesses={guessed}
          year={year}
          isPhone={isPhone}
          showsAll={view.showsAllGuesses}
          onShowAll={() => look({ showsAllGuesses: true })}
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
      <RatesSection year={year} {...section("rates")} />
      <details {...section("table")}>
        <summary>See these numbers as a table</summary>
        {months && byMonth && (
          <byMonth.MonthTable months={months} sum={byMonth.yearSum(year, months)} />
        )}
        <Table flow={flow} period={period} month={month} />
      </details>
      <LaterSection
        title="How we worked this out"
        loading="Loading this…"
        load={loadNotes}
        section={how}
        {...section("how")}
      >
        {({ notes }) => (
          <ul>
            {(edit || isSample) && <li>{otherGuesses(guessed)}</li>}
            {missing && <li>State tax isn’t in these numbers yet.</li>}
            {[...((months && byMonth?.monthNotes(job, year)) ?? []), ...notes(job, year)].map(
              (n) => (
                <li key={n}>{n}</li>
              ),
            )}
          </ul>
        )}
      </LaterSection>
      <Announcer
        text={
          selected
            ? `${label(selected, flow)}: ${about}`
            : `${yearName(years, at)}${month ? `, ${month}` : ""}. ${label("cash", flow)} ${dollars(shown.cash)}, taxes ${dollars(shown.taxes)}, ${per(period)}.`
        }
      />
    </section>
  );
}

function Table({ flow, period, month }: { flow: Flow; period: Period; month: string | null }) {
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
          {total}, {month ?? per(period)}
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
