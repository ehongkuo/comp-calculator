import type { CSSProperties } from "react";
import { Stepper } from "./Controls";
import type { MonthSum, yearSum } from "./months";
import { dollars } from "./words";
import "../styles/months.css";

type Sum = ReturnType<typeof yearSum>;

/** The year's 12 months side by side. Picking one shows where that month's money goes. */
export function Months(props: {
  months: MonthSum[];
  at: number;
  /** What the tallest column could be, in any year and at any price they've tried. The others stay put. */
  most: number;
  sum: Sum;
  isPhone: boolean;
  assumesJanuary: boolean;
  onStart: (() => void) | undefined;
  onChange: (at: number) => void;
}) {
  const { months, at, most, sum, isPhone, onChange } = props;
  const hasStock = months.some((m) => m.stock > 0);
  const height = (value: number) => ({ "--part": Math.max(0, value) / most }) as CSSProperties;
  const bars = (m: MonthSum) => (
    <>
      <span aria-hidden="true">
        <i data-kind="cash" style={height(m.cash)} />
        {m.stock > 0 && <i data-kind="stock" style={height(m.stock)} />}
      </span>
      <small>{isPhone ? m.name[0] : m.name.slice(0, 3)}</small>
    </>
  );
  return (
    <section className="flow-months" aria-label="Each month">
      {props.assumesJanuary && (
        <p className="money-flow-quiet">
          We assume the job starts in January.{" "}
          {props.onStart && (
            <button type="button" className="home-link" data-topic="start" onClick={props.onStart}>
              Set start date
            </button>
          )}
        </p>
      )}
      <p className="money-flow-quiet">
        <i data-kind="cash" /> Cash to your bank
        {hasStock && (
          <>
            {" "}
            <i data-kind="stock" /> Stock, before tax
          </>
        )}
      </p>
      {isPhone ? (
        // Twelve fit across a phone, but not at a size to tap. The buttons below move between them.
        <>
          <div aria-hidden="true">
            {months.map((m, i) => (
              <div key={m.name} data-on={i === at || undefined}>
                {bars(m)}
              </div>
            ))}
          </div>
          <Stepper label="Month" one="month" at={at} count={months.length} onChange={onChange}>
            {months[at]?.name}
          </Stepper>
        </>
      ) : (
        <div>
          {months.map((m, i) => (
            <button
              key={m.name}
              type="button"
              aria-label={`${m.name.slice(0, 3)}: ${inWords(m)}`}
              aria-pressed={i === at}
              onClick={() => onChange(i)}
            >
              {bars(m)}
            </button>
          ))}
        </div>
      )}
      <p>{sumText(sum)}</p>
    </section>
  );
}

const inWords = ({ cash, stock }: MonthSum) =>
  `${dollars(cash)} in cash${stock > 0 ? ` and ${dollars(stock)} of stock` : ""}`;

function sumText({ paid, owed, left }: Sum) {
  const all = `The 12 months bring ${dollars(paid)} in cash.`;
  if (!owed) return `${all} The right amount of tax is withheld, so nothing changes at tax time.`;
  return owed > 0
    ? `${all} ${dollars(owed)} is still owed at tax time, which leaves ${dollars(left)}.`
    : `${all} ${dollars(-owed)} comes back at tax time, which makes ${dollars(left)}.`;
}

export function MonthTable({ months, sum }: { months: MonthSum[]; sum: Sum }) {
  const stock = months.reduce((n, m) => n + m.stock, 0);
  const row = (name: string, cash: number, arrives: number | null) => (
    <tr key={name}>
      <th scope="row">{name}</th>
      <td>{dollars(cash)}</td>
      {stock > 0 && <td>{arrives == null ? "" : dollars(arrives)}</td>}
    </tr>
  );
  return (
    <table className="month-table">
      <thead>
        <tr>
          <th scope="col">Month</th>
          <th scope="col">Cash to your bank</th>
          {stock > 0 && <th scope="col">Stock, before tax</th>}
        </tr>
      </thead>
      <tbody>
        {months.map((m) => row(m.name, m.cash, m.stock))}
        {sum.owed !== 0 &&
          row(sum.owed > 0 ? "Owed at tax time" : "Back at tax time", -sum.owed, null)}
        {row("The year", sum.left, stock)}
      </tbody>
    </table>
  );
}
