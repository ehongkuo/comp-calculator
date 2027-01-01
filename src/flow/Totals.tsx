import type { CSSProperties } from "react";
import {
  type Amounts,
  type Flow,
  INS,
  income,
  isShown,
  type NoStateTax,
  type PartId,
  type Period,
  takeHome,
  totalPay,
} from "./flow";
import { amount, dollars, per, percent, pool } from "./words";

/** The three numbers everything else explains. They match the flow for the same year, period and share price. */
export function Totals(props: {
  flow: Flow;
  shown: Amounts;
  period: Period;
  marks: Set<PartId>;
  missing: NoStateTax | null;
  /** The month these are for, when they're for one. */
  month: string | null;
  /** What changed the take-home cash, in plain words. */
  note: string | null;
}) {
  const { flow, shown, period, month, marks, missing, note } = props;
  const home = takeHome(shown);
  const { taxes } = flow.parts;
  const homeExact = takeHome(flow.parts);
  /** The same words as the flow for an amount too small to round up to anything. */
  const say = (value: number, exact: number) =>
    value === 0 && isShown(exact) ? amount(0, period) : dollars(value);
  const taxMark = missing ? "no state tax yet" : marks.has("taxes") && "estimate";
  // One line, so the flow below doesn't move when a plan's discount makes this an estimate too.
  const homeNote = [marks.has("cash") && "estimate", note].filter(Boolean).join(" · ");
  const cash = say(home, homeExact);
  const tax = say(shown.taxes, taxes);
  const total = say(totalPay(shown), income(flow));
  return (
    <dl className="flow-totals" style={sizeFor(tax, total)}>
      <div data-home style={sizeFor(cash)}>
        <dt>Take-home cash</dt>
        <dd>
          <b>{cash}</b> {isShown(homeExact) && <span>{percent(homeExact, flow)}</span>}
          <small>{homeNote}</small>
        </dd>
      </div>
      <div data-taxes>
        <dt>{month ? "Tax withheld" : "Taxes"}</dt>
        <dd>
          <b>{tax}</b> <span>{percent(taxes, flow)}</span>
          <small>{taxMark}</small>
        </dd>
      </div>
      <div>
        <dt>Total {pool(flow)}</dt>
        <dd>
          <b>{total}</b>{" "}
          <small>
            {month ? `in ${month}` : per(period)}
            {INS.some((id) => marks.has(id)) && <em> estimate</em>}
          </small>
        </dd>
      </div>
    </dl>
  );
}

/** Amounts shrink when the longest of them is too long for its place. */
const sizeFor = (...amounts: string[]) =>
  ({ "--length": Math.max(...amounts.map((text) => text.length)) }) as CSSProperties;
