import { PART_IDS, PARTS, type PartId, type Period, trace } from "./flow";
import { BAR, layout } from "./layout";
import type { Picture } from "./useMotion";
import { amount, label, per } from "./words";

export type Drawn = {
  picture: Picture;
  shown: Record<PartId, number>;
  period: Period;
  /** Amounts that depend on a guess. */
  marks: Set<PartId>;
  selected: PartId | null;
  onSelect: (id: PartId) => void;
};

/** A part's name and amount. Screen readers also hear whether it's monthly or yearly. */
export function PartText({ id, picture, shown, period, marks }: Drawn & { id: PartId }) {
  return (
    <>
      <span>{label(id, picture.flow)}</span>
      <small>
        {amount(shown[id], period)}
        <span className="visually-hidden"> {per(period)}</span>
        {marks.has(id) && <span> · guess</span>}
      </small>
    </>
  );
}

export function Diagram(props: Drawn & { width: number; text: number }) {
  const { picture, selected, onSelect, width, text } = props;
  const { boxes, ribbons, height } = layout(picture.flow, width, picture.tallest, text);
  const on = selected && trace(picture.flow, selected);
  const above = 44 * text;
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
        .toSorted((a, b) => PART_IDS.indexOf(a.id) - PART_IDS.indexOf(b.id))
        .map((b) => {
          const isEnd = PARTS[b.id].side === "out";
          return (
            <button
              key={b.id}
              type="button"
              data-part={b.id}
              aria-pressed={selected === b.id}
              data-end={isEnd || undefined}
              data-off={(on && !on.has(b.id)) || undefined}
              onClick={() => onSelect(b.id)}
              style={
                isEnd
                  ? { left: b.x - 4, top: b.slotY, width: width - b.x + 4, height: b.slot }
                  : {
                      left: b.x - 4,
                      top: b.y - above,
                      width: 136 * text,
                      height: Math.max(above, b.height + above),
                    }
              }
            >
              <PartText {...props} id={b.id} />
            </button>
          );
        })}
    </fieldset>
  );
}
