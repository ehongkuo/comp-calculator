import { Amount, type Drawn } from "./Diagram";
import { INS, OUTS, PARTS, type PartId, shown as shownParts, TAXES } from "./flow";
import { dollars, label, per, share } from "./words";

/** The same parts, order, colors and amounts as the diagram, as bars on one scale. */
export function Bars(
  props: Drawn & { shown: { total: number }; about: string | null; hasPercents: boolean },
) {
  const { picture, shown, period, marks, selected, onSelect, about, hasPercents } = props;
  const { flow, longest } = picture;
  const total = `${dollars(shown.total)} ${per(period)}`;
  const row = (id: PartId) => (
    <div key={id} data-inner={TAXES.includes(id) || undefined}>
      <button
        type="button"
        data-part={id}
        aria-pressed={selected === id}
        data-off={(selected && selected !== id) || undefined}
        onClick={() => onSelect(id)}
      >
        <span>{label(id, flow)}</span>
        <small>
          <Amount {...props} id={id} />
          {hasPercents && <span> {share(id, flow)}</span>}
          {marks[id] && <span> · {marks[id]}</span>}
        </small>
        <i
          data-kind={PARTS[id].kind}
          style={{ "--part": Math.max(0.006, flow.parts[id] / longest) } as React.CSSProperties}
        />
      </button>
      {selected === id && about && <p className="money-flow-quiet">{about}</p>}
    </div>
  );
  // The three taxes sit under their total.
  const ends = shownParts(flow, OUTS).flatMap((id, i, all): PartId[] =>
    all.findIndex((x) => TAXES.includes(x)) === i ? ["taxes", id] : [id],
  );
  return (
    <fieldset className="flow-bars" aria-label="Where the money goes">
      <h3>
        Where it goes <span>{total}</span>
      </h3>
      {ends.map(row)}
      <h3>
        What comes in <span>{total}</span>
      </h3>
      {shownParts(flow, INS).map(row)}
    </fieldset>
  );
}
