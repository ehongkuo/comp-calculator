import { type Flow, isShown, PART_IDS, PARTS, type PartId, type Period, trace } from "./flow";
import { BAR, layout, MARK } from "./layout";
import type { Picture } from "./useMotion";
import { amount, label, per, share } from "./words";

export type Drawn = {
  picture: Picture;
  shown: Record<PartId, number>;
  period: Period;
  /** What to say beside a total that depends on a guess, such as "estimate". It covers the parts under it. */
  marks: Partial<Record<PartId, string>>;
  selected: PartId | null;
  onSelect: (id: PartId) => void;
};

/** An amount. Screen readers also hear whether it's monthly or yearly. */
export function Amount({ id, shown, period }: Drawn & { id: PartId }) {
  return (
    <>
      {amount(shown[id], period)}
      <span className="visually-hidden"> {per(period)}</span>
    </>
  );
}

/** Room for a part's name and amount above its bar. */
const LABEL_WIDTH = 160;
const repeatsSalary = ({ parts }: Flow) => !isShown(Math.abs(parts.cashPay - parts.salary));

export function Diagram(props: Drawn & { width: number; text: number }) {
  const { picture, marks, selected, onSelect, width, text } = props;
  const { boxes, ribbons, height } = layout(
    picture.flow,
    width,
    picture.tallest,
    text,
    PART_IDS.filter((id) => marks[id]),
  );
  const on = selected && trace(picture.flow, selected);
  return (
    <fieldset className="flow-diagram" aria-label="Where the money goes" style={{ height }}>
      <svg width={width} height={height} aria-hidden="true">
        {ribbons.map((r) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: A larger mouse target. The buttons below do the same.
          <path
            key={`${r.from}-${r.to}`}
            d={r.path}
            data-kind={r.kind}
            data-off={(on && !(on.has(r.from) && on.has(r.to))) || undefined}
            onClick={() => onSelect(r.to === "cashPay" ? r.from : r.to)}
          />
        ))}
        {boxes.map((b) => (
          <rect
            key={b.id}
            x={b.x}
            y={b.y}
            width={BAR}
            height={Math.max(2, b.height)}
            rx={2}
            data-kind={PARTS[b.id].kind}
            data-off={(on && !on.has(b.id)) || undefined}
          />
        ))}
      </svg>
      {boxes
        // With only a salary, "Cash pay" would repeat it.
        .filter((b) => b.id !== "cashPay" || !repeatsSalary(picture.flow))
        .toSorted((a, b) => PART_IDS.indexOf(a.id) - PART_IDS.indexOf(b.id))
        .map((b) => {
          const { side } = PARTS[b.id];
          const isEnd = side === "out";
          const above = (44 + (side === "in" && marks[b.id] ? MARK : 0)) * text;
          return (
            <button
              key={b.id}
              type="button"
              data-part={b.id}
              aria-pressed={selected === b.id}
              data-end={isEnd || undefined}
              data-in={side === "in" || undefined}
              data-off={(on && !on.has(b.id)) || undefined}
              onClick={() => onSelect(b.id)}
              style={
                isEnd
                  ? { left: b.x - 4, top: b.slotY, width: width - b.x + 4, height: b.slot }
                  : {
                      left: b.x - 4,
                      top: b.y - above,
                      width: LABEL_WIDTH * text,
                      height: Math.max(above, b.height + above),
                    }
              }
            >
              <span>{label(b.id, picture.flow)}</span>
              {marks[b.id] && <em>{marks[b.id]}</em>}
              <small>
                <Amount {...props} id={b.id} /> <i>{share(b.id, picture.flow)}</i>
              </small>
            </button>
          );
        })}
    </fieldset>
  );
}
