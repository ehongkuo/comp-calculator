import type { ReactNode } from "react";
import { type Period, PRICE_RANGE, type Year } from "./flow";
import { priceText } from "./words";

/** More years than this don't fit side by side. */
const MOST_SIDE_BY_SIDE = 5;

type YearProps = {
  years: Pick<Year, "isCalendar" | "taxYear">[];
  at: number;
  compact: boolean;
  onChange: (at: number) => void;
};

/** "Year 1", or "All of 2026" for a calendar year. That one comes first. */
export function yearName(years: YearProps["years"], at: number) {
  if (years[at]?.isCalendar) return `All of ${years[at].taxYear}`;
  return `Year ${years[0]?.isCalendar ? at : at + 1}`;
}

export function YearSwitch({ years, at, compact, onChange }: YearProps) {
  const count = years.length;
  const option = (i: number) => {
    const name = yearName(years, i);
    return (
      <button
        key={i}
        type="button"
        aria-label={name}
        aria-pressed={i === at}
        onClick={() => onChange(i)}
      >
        {name.replace("Year ", "")}
      </button>
    );
  };
  if (!compact && count <= MOST_SIDE_BY_SIDE)
    return (
      <fieldset className="flow-switch flow-years" aria-label="Year on the job">
        {years[0]?.isCalendar && option(0)}
        <span aria-hidden="true">Year</span>
        {years.flatMap((y, i) => (y.isCalendar ? [] : [option(i)]))}
      </fieldset>
    );
  return (
    <Stepper label="Year on the job" one="year" {...{ at, count, onChange }}>
      {yearName(years, at)}
      {!years[at]?.isCalendar && ` of ${years.filter((y) => !y.isCalendar).length}`}
    </Stepper>
  );
}

/** One of a list at a time, where they don't fit side by side. */
export function Stepper(props: {
  label: string;
  /** What each step moves by, such as "year". */
  one: string;
  at: number;
  count: number;
  onChange: (at: number) => void;
  children: ReactNode;
}) {
  const { at, count, onChange } = props;
  // Stays focusable at either end, so keyboard focus isn't lost there.
  const step = (by: -1 | 1, name: string) => {
    const ended = at + by < 0 || at + by >= count;
    return (
      <button
        type="button"
        aria-label={name}
        aria-disabled={ended}
        onClick={() => !ended && onChange(at + by)}
      >
        <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true">
          <path d={by < 0 ? "M8 2 2 8l6 6" : "m2 2 6 6-6 6"} />
        </svg>
      </button>
    );
  };
  return (
    <fieldset className="flow-switch flow-stepper" aria-label={props.label}>
      {step(-1, `Previous ${props.one}`)}
      <span>{props.children}</span>
      {step(1, `Next ${props.one}`)}
    </fieldset>
  );
}

export function PeriodSwitch(props: {
  period: Period;
  /** Some months bring more than others, so there's something to see month by month. */
  hasMonths: boolean;
  onChange: (period: Period) => void;
}) {
  const option = (period: Period, name: string, says = name) => (
    <button
      type="button"
      aria-label={says}
      aria-pressed={props.period === period}
      onClick={() => props.onChange(period)}
    >
      {name}
    </button>
  );
  return (
    <fieldset className="flow-switch flow-period" aria-label="Show amounts">
      {option("month", props.hasMonths ? "Average" : "Average month", "Average month")}
      {props.hasMonths && option("oneMonth", "Each month")}
      {option("year", "Yearly")}
    </fieldset>
  );
}

/** Says what it shows next, since what's shown now is in plain sight. */
export function ChartSwitch(props: { isBars: boolean; onChange: (isBars: boolean) => void }) {
  return (
    <button type="button" className="flow-chart" onClick={() => props.onChange(!props.isBars)}>
      Show {props.isBars ? "flow" : "bars"}
    </button>
  );
}

/** A "what if" on top of the share prices the math uses. `change` is a percent. */
export function SharePrice(props: {
  prices: number[];
  change: number;
  onChange: (change: number) => void;
  /** Opens the question behind the price, where it can be typed. */
  onType?: (() => void) | undefined;
}) {
  const text = priceText(props.prices, props.change);
  const output = <output htmlFor="flow-price">{text}</output>;
  return (
    <div className="flow-price">
      <label htmlFor="flow-price">Share price</label>
      <input
        id="flow-price"
        type="range"
        min={PRICE_RANGE.min}
        max={PRICE_RANGE.max}
        step={5}
        value={props.change}
        aria-valuetext={text}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
      {props.onType ? (
        <button type="button" data-type-price onClick={props.onType}>
          {output}{" "}
          <span>
            Edit<span className="visually-hidden"> share price</span>
          </span>
        </button>
      ) : (
        output
      )}
    </div>
  );
}
