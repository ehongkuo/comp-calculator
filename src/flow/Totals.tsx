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
  return (
    <dl className="flow-totals">
      <div>
        <dt>Total {pool(flow)}</dt>
        <dd>
          <b>{say(totalPay(shown), income(flow))}</b>{" "}
          <small>
            {month ? `in ${month}` : per(period)}
            {INS.some((id) => marks.has(id)) && <em> estimate</em>}
          </small>
        </dd>
      </div>
      <div>
        <dt>{month ? "Tax withheld" : "Taxes"}</dt>
        <dd>
          <b>{say(shown.taxes, taxes)}</b> <span>{percent(taxes, flow)}</span>
          {taxMark && <small>{taxMark}</small>}
        </dd>
      </div>
      <div>
        <dt>Take-home cash</dt>
        <dd>
          <b>{say(home, homeExact)}</b>{" "}
          {isShown(homeExact) && <span>{percent(homeExact, flow)}</span>}
          {homeNote && <small>{homeNote}</small>}
        </dd>
      </div>
    </dl>
  );
}
