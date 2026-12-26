import {
  type Amounts,
  type Flow,
  INS,
  type NoStateTax,
  type PartId,
  type Period,
  takeHome,
} from "./flow";
import { dollars, per, percent } from "./words";

/** The three numbers everything else explains. They match the flow for the same year, period and share price. */
export function Totals(props: {
  flow: Flow;
  shown: Amounts;
  period: Period;
  marks: Set<PartId>;
  missing: NoStateTax | null;
  /** What changed the take-home cash, in plain words. */
  note: string | null;
}) {
  const { flow, shown, period, marks, missing, note } = props;
  const home = takeHome(shown);
  const { cash, spending, fromSavings } = flow.parts;
  const taxMark = missing ? "no state tax yet" : marks.has("taxes") && "estimate";
  return (
    <dl className="flow-totals">
      <div>
        <dt>Total pay</dt>
        <dd>
          <b>{dollars(shown.total)}</b>{" "}
          <small>
            {per(period)}
            {INS.some((id) => marks.has(id)) && <em> estimate</em>}
          </small>
        </dd>
      </div>
      <div>
        <dt>Taxes</dt>
        <dd>
          <b>{dollars(shown.taxes)}</b> <span>{percent(flow.parts.taxes, flow)}</span>
          {taxMark && <small>{taxMark}</small>}
        </dd>
      </div>
      <div>
        <dt>Take-home</dt>
        <dd>
          <b>{dollars(home)}</b>{" "}
          {home > 0 && <span>{percent(cash + spending - fromSavings, flow)}</span>}
          {note && <small>{note}</small>}
        </dd>
      </div>
    </dl>
  );
}
