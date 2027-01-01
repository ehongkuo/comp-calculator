import { type CSSProperties, useId } from "react";
import "../styles/cells.css";
import { type Cell, cellsOut } from "./cells";
import type { Drawn } from "./Diagram";
import { type Amounts, INS, PARTS, type PartId, shown as shownParts } from "./flow";
import { amount, dollars, label, per, share, shareOf } from "./words";

/** What the button inside an open cell says. Each tax is a button of its own, and some parts can't be changed. */
const CHANGE: Partial<Record<PartId, string>> = {
  spending: "Change spending",
  k401: "Change 401(k)",
  hsa: "Change HSA",
  waiting: "Change stock plan",
  planShares: "Change stock plan",
  stock: "Change what you keep",
};

/** How strong each tax's color is, so the split bar matches the lines under it. */
const SHADE: Partial<Record<PartId, number>> = {
  federal: 1,
  state: 0.72,
  city: 0.58,
  payroll: 0.45,
};
const shade = (id: PartId | undefined) => (id && SHADE[id]) ?? 1;

/** On phones, one cell for each place the money goes, which opens to what it's made of, and each thing that comes in. */
export function Cells(
  props: Omit<Drawn, "shown"> & {
    shown: Amounts;
    /** The cells they've opened. */
    open: readonly PartId[];
    onOpen: (open: PartId[]) => void;
    /** What a part is, in a sentence. */
    reason: (id: PartId) => string;
    /** The chosen part's explanation, when choosing one doesn't open its questions. */
    about: string | null;
    canChange: boolean;
  },
) {
  const { picture, shown, period, marks, selected, onSelect, open, onOpen, reason } = props;
  const { flow, longest } = picture;
  const inside = useId();
  const total = `${dollars(shown.total)} ${per(period)}`;
  const about = (id: PartId) =>
    selected === id && props.about && <p className="money-flow-quiet">{props.about}</p>;

  const face = (id: PartId, parts: PartId[], split: Cell["lines"] = []) => {
    const sum = (from: Record<PartId, number>) => parts.reduce((n, x) => n + from[x], 0);
    const mark = [id, ...parts].map((x) => marks[x]).find(Boolean);
    const value = sum(shown);
    return (
      <>
        <span>
          {label(id, flow)}
          {mark && <em> {mark}</em>}
        </span>{" "}
        <small>
          {amount(value, period)}
          <span className="visually-hidden"> {per(period)}</span>
        </small>{" "}
        <em>{parts.length > 1 || id === "taxes" ? shareOf(parts, flow) : share(id, flow)}</em>
        <i
          data-kind={PARTS[id].kind}
          style={{ "--part": Math.max(0.006, sum(flow.parts) / longest) } as CSSProperties}
        >
          {split.map((l) => (
            <b key={l.name} style={{ flexGrow: l.value, opacity: shade(l.id) }} />
          ))}
        </i>
      </>
    );
  };

  const out = (cell: Cell) => {
    const { id, parts, lines } = cell;
    const isOpen = open.includes(id);
    const isTaxes = id === "taxes";
    const isSelected = selected != null && (selected === id || parts.includes(selected));
    const why = isTaxes || id === "cash" || parts.length > 1 ? null : reason(parts[0] ?? id);
    const change = id === "cash" ? !shown.spending && "Add your spending" : CHANGE[id];
    return (
      <section
        key={id}
        data-parts={[id, ...parts].join(" ")}
        data-selected={isSelected || undefined}
      >
        <button
          type="button"
          data-part={id}
          aria-expanded={isOpen}
          aria-controls={`${inside}${id}`}
          onClick={() => onOpen(isOpen ? open.filter((x) => x !== id) : [...open, id])}
        >
          {face(id, parts, isOpen && isTaxes ? lines : [])}
        </button>
        <div id={`${inside}${id}`} hidden={!isOpen}>
          {isOpen && (
            <>
              {lines.length > 0 && (
                <ul>
                  {lines.map(({ id: part, about: kind, name, value }) => (
                    <li key={name}>
                      {part ? (
                        <button
                          type="button"
                          data-part={part}
                          aria-pressed={selected === part}
                          onClick={() => onSelect(part)}
                        >
                          <b data-kind={PARTS[part].kind} style={{ opacity: shade(part) }} />
                          <span>{name}</span> <small>{amount(value, period)}</small>
                        </button>
                      ) : (
                        <>
                          <span>{name}</span>{" "}
                          <small>{value < 0 ? `−${dollars(-value)}` : dollars(value)}</small>
                        </>
                      )}
                      {part && about(part)}
                      {kind && <p className="money-flow-quiet">{reason(kind)}</p>}
                    </li>
                  ))}
                </ul>
              )}
              {why && <p className="money-flow-quiet">{why}</p>}
              {props.canChange && change && (
                <button
                  type="button"
                  data-change={id}
                  aria-pressed={isSelected}
                  onClick={() => onSelect(parts[0] ?? id)}
                >
                  {change}
                </button>
              )}
            </>
          )}
        </div>
      </section>
    );
  };

  return (
    <fieldset className="flow-cells" aria-label="Where the money goes">
      <h3>
        Where it goes <span>{total}</span>
      </h3>
      {cellsOut(flow, shown, period).map(out)}
      <h3>
        What comes in <span>{total}</span>
      </h3>
      {shownParts(flow, INS).map((id) => (
        <section key={id} data-selected={selected === id || undefined}>
          <button
            type="button"
            data-part={id}
            aria-pressed={selected === id}
            onClick={() => onSelect(id)}
          >
            {face(id, [id])}
          </button>
          {about(id)}
        </section>
      ))}
    </fieldset>
  );
}
