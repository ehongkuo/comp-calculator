import { type Period, PRICE_RANGE } from "./flow";
import { priceText } from "./words";

/** More years than this don't fit side by side. */
const MOST_SIDE_BY_SIDE = 5;

type YearProps = { count: number; at: number; compact: boolean; onChange: (at: number) => void };

export function YearSwitch({ count, at, compact, onChange }: YearProps) {
  if (!compact && count <= MOST_SIDE_BY_SIDE)
    return (
      <fieldset className="flow-switch flow-years" aria-label="Year on the job">
        <span aria-hidden="true">Year</span>
        {Array.from({ length: count }, (_, i) => i).map((i) => (
          <button
            key={i}
            type="button"
            aria-label={`Year ${i + 1}`}
            aria-pressed={i === at}
            onClick={() => onChange(i)}
          >
            {i + 1}
          </button>
        ))}
      </fieldset>
    );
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
    <fieldset className="flow-switch flow-stepper" aria-label="Year on the job">
      {step(-1, "Previous year")}
      <span>
        Year {at + 1} of {count}
      </span>
      {step(1, "Next year")}
    </fieldset>
  );
}

export function PeriodSwitch(props: { period: Period; onChange: (period: Period) => void }) {
  const option = (period: Period, name: string) => (
    <button
      type="button"
      aria-pressed={props.period === period}
      onClick={() => props.onChange(period)}
    >
      {name}
    </button>
  );
  return (
    <fieldset className="flow-switch flow-period" aria-label="Show amounts">
      {option("month", "Monthly")}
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
