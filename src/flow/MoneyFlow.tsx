import { useEffect, useMemo, useState } from "react";
import type { Job, Person } from "../model/pay";
import { SAMPLE_JOB_ID } from "../model/start";
import "../styles/money-flow.css";
import { Bars } from "./Bars";
import { PeriodSwitch, SharePrice, YearSwitch } from "./Controls";
import { Diagram } from "./Diagram";
import {
  amounts,
  type Flow,
  flowYears,
  INS,
  income,
  isShown,
  OUTS,
  type PartId,
  type Period,
  shown as shownParts,
  type Year,
} from "./flow";
import { useMotion } from "./useMotion";
import { useSize } from "./useSize";
import {
  amount,
  dollars,
  explain,
  guesses,
  label,
  notes,
  per,
  percent,
  pool,
  priceEffect,
  problemText,
  sampleTitle,
} from "./words";

/** Narrower than this, bars replace the diagram. */
const DIAGRAM_WIDTH = 560;

/** Where one job's money goes: a diagram on larger screens, bars on phones. */
export function MoneyFlow({ person, job }: { person: Person; job: Job }) {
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
  return <Picture key={job.id} person={person} job={job} base={base.years} />;
}

function Picture({ person, job, base }: { person: Person; job: Job; base: Year[] }) {
  const [chosenYear, setYear] = useState(0);
  const [period, setPeriod] = useState<Period>("month");
  const [chosenPrice, setPrice] = useState(0);
  const [chosenPart, setPart] = useState<PartId | null>(null);
  const [ref, size] = useSize<HTMLDivElement>();

  const hasStock = base.some((y) => isShown(y.flow.parts.vesting));
  const price = hasStock ? chosenPrice : 0;
  const years = useMemo(() => {
    if (!price) return base;
    const changed = flowYears(person, job, price / 100);
    return changed.ok ? changed.years : base;
  }, [person, job, base, price]);
  const at = Math.min(chosenYear, years.length - 1);
  const [year, before] = [years[at] as Year, base[at] as Year];
  const { flow } = year;

  const { picture, animate, stop } = useMotion({
    flow,
    // The largest of any year, at today's price too, so nothing rescales between years or as the price falls.
    ...useMemo(() => {
      const flows = [...base, ...years].map((y) => y.flow);
      const parts = (f: Flow) => [...INS, ...OUTS, "taxes" as const].map((id) => f.parts[id]);
      return {
        tallest: Math.max(...flows.map((f) => income(f) + f.parts.fromSavings)),
        longest: Math.max(...flows.flatMap(parts)),
      };
    }, [base, years]),
  });

  const isSample = job.id === SAMPLE_JOB_ID;
  const whose = isSample ? "this" : "your";
  const shown = amounts(flow, period);
  const selected = chosenPart && isShown(flow.parts[chosenPart]) ? chosenPart : null;
  useEffect(() => {
    if (!selected) return;
    const clear = (e: KeyboardEvent) => e.key === "Escape" && setPart(null);
    document.addEventListener("keydown", clear);
    return () => document.removeEventListener("keydown", clear);
  }, [selected]);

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
  const about = selected ? explain(selected, { flow, shown, period, person, job, whose }) : null;
  const taxes = `${percent(flow.parts.taxes, flow)} of ${whose} ${pool(flow)} goes to taxes`;
  const effect = price ? priceEffect(price, shown, amounts(before.flow, period), period) : null;
  const detail =
    selected && !isPhone ? (
      <>
        <b>{label(selected, flow)}:</b> {about}
      </>
    ) : (
      (effect ?? `Tap any part to ${isPhone ? "see what it is" : "follow it"}.`)
    );

  return (
    <section
      className="money-flow"
      data-sample={isSample || undefined}
      aria-labelledby="money-flow-title"
    >
      <h2 id="money-flow-title">{isSample ? sampleTitle(job) : taxes}</h2>
      {isSample && <p className="money-flow-quiet">Made-up numbers. {taxes}.</p>}
      <div className="money-flow-controls">
        {years.length > 1 && (
          <YearSwitch
            count={years.length}
            at={at}
            compact={isPhone}
            onChange={(next) => {
              animate();
              setYear(next);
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
      {hasStock && (
        <SharePrice
          price={job.sharePrice?.value}
          change={price}
          onChange={(next) => {
            stop();
            setPrice(next);
          }}
        />
      )}
      <div ref={ref} className="money-flow-picture">
        {size &&
          (isPhone ? (
            <Bars {...drawn} about={about} />
          ) : (
            <Diagram {...drawn} width={size.width} text={size.text} />
          ))}
      </div>
      <p className="money-flow-detail money-flow-quiet">{detail}</p>
      <p className="money-flow-quiet">
        We assumed {new Intl.ListFormat("en-US").format(guessed.map((g) => g.text))}.
      </p>
      <details>
        <summary>See these numbers as a table</summary>
        <Table flow={flow} period={period} />
      </details>
      <details>
        <summary>How we worked this out</summary>
        <ul>
          {notes(job, year).map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </details>
      <Announcer
        text={
          selected
            ? `${label(selected, flow)}: ${about}`
            : `Year ${at + 1}. ${label("cash", flow)} ${dollars(shown.cash)}, taxes ${dollars(shown.taxes)}, ${per(period)}.`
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
