import type { CSSProperties } from "react";
import {
  type Amounts,
  type Flow,
  INS,
  OUTS,
  PART_IDS,
  PARTS,
  type PartId,
  shown as shownParts,
  TAXES,
  trace,
} from "../../src/flow/flow";
import { BAR, layout } from "../../src/flow/layout";
import type { Picture as Drawn } from "../../src/flow/useMotion";
import { amount, dollars, label } from "../../src/flow/words";

// The app's diagram and bars, with two additions: a note beside an amount that moved, and an outline of how big stock
// was before the share price changed.

type Props = {
  picture: Drawn;
  shown: Amounts;
  /** "estimate" and "our guess" labels. A mark on a total covers the parts under it. */
  marks: Partial<Record<PartId, string>>;
  moved: Partial<Record<PartId, string>>;
  /** Before the share price changed. */
  before: Flow | null;
  selected: PartId | null;
  onSelect: (id: PartId) => void;
  /** No state yet: state tax keeps an empty place among the taxes. */
  noState?: boolean;
};
const OUTLINED: PartId[] = ["vesting", "stock"];

/** Just enough for state tax to get a place. */
const withPlace = (flow: Flow): Flow => ({ ...flow, parts: { ...flow.parts, state: 0.6 } });

function Text({ id, picture, shown, marks, moved, noState }: Props & { id: PartId }) {
  if (id === "state" && noState)
    return (
      <>
        <span>State income tax</span>
        <small>
          <span data-guess>Choose a state</span>
        </small>
      </>
    );
  const extra = marks[id] ?? moved[id];
  return (
    <>
      <span>{label(id, picture.flow)}</span>
      <small>
        {amount(shown[id], "year")}
        <span className="visually-hidden"> a year</span>
        {extra && (
          <span>
            {" · "}
            <span data-guess={(id === "state" && !!marks.state) || undefined}>{extra}</span>
          </span>
        )}
      </small>
    </>
  );
}

export function Diagram(props: Props & { width: number; text: number }) {
  const { picture, before, selected, onSelect, width, text } = props;
  const { boxes, ribbons, height } = layout(
    props.noState ? withPlace(picture.flow) : picture.flow,
    width,
    picture.tallest,
    text,
  );
  const px = (value: number) => (value / Math.max(1, picture.tallest)) * 300;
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
        {boxes.map((b) =>
          b.id === "state" && props.noState ? (
            <rect
              key={b.id}
              className="none"
              x={b.x + 0.5}
              y={b.slotY + b.slot / 2 - 12}
              width={BAR - 1}
              height={24}
              rx={2}
            />
          ) : (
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
          ),
        )}
        {before &&
          boxes
            .filter((b) => OUTLINED.includes(b.id) && px(before.parts[b.id]) > b.height)
            .map((b) => {
              const tall = px(before.parts[b.id]);
              // Both grow from the bottom, where the ribbon to the stock they keep runs.
              return (
                <rect
                  key={`${b.id} before`}
                  className="was"
                  x={b.x + 0.5}
                  y={b.y + b.height - tall}
                  width={BAR - 1}
                  height={tall - b.height}
                  rx={2}
                />
              );
            })}
      </svg>
      {boxes
        // With only a salary, "Cash pay" would repeat it.
        .filter(
          (b) => b.id !== "cashPay" || picture.flow.parts.cashPay - picture.flow.parts.salary > 1,
        )
        .toSorted((a, b) => PART_IDS.indexOf(a.id) - PART_IDS.indexOf(b.id))
        .map((b) => {
          const isEnd = PARTS[b.id].side === "out";
          const room =
            before && b.id === "vesting" ? Math.max(0, px(before.parts.vesting) - b.height) : 0;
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
                      top: b.y - above - room,
                      width: 190 * text,
                      height: Math.max(above, b.height + above + room),
                    }
              }
            >
              <Text {...props} id={b.id} />
            </button>
          );
        })}
    </fieldset>
  );
}

export function Bars(props: Props & { about: string | null }) {
  const { picture, shown, before, selected, onSelect, about } = props;
  const { flow, longest } = picture;
  const part = (value: number) => Math.max(0.006, value / longest);
  const row = (id: PartId) => (
    <div key={id} data-inner={TAXES.includes(id) || undefined}>
      <button
        type="button"
        data-part={id}
        aria-pressed={selected === id}
        data-off={(selected && selected !== id) || undefined}
        onClick={() => onSelect(id)}
      >
        <Text {...props} id={id} />
        {id === "state" && props.noState ? (
          <i className="none" />
        ) : (
          <i data-kind={PARTS[id].kind} style={{ "--part": part(flow.parts[id]) } as CSSProperties}>
            {before && OUTLINED.includes(id) && before.parts[id] > flow.parts[id] && (
              <u
                style={{
                  width: `${(before.parts[id] / Math.max(1, flow.parts[id])) * 100 - 100}%`,
                }}
              />
            )}
          </i>
        )}
      </button>
      {selected === id && about && <p className="money-flow-quiet">{about}</p>}
    </div>
  );
  const ends = shownParts(props.noState ? withPlace(flow) : flow, OUTS).flatMap(
    (id, i, all): PartId[] =>
      all.findIndex((x) => TAXES.includes(x)) === i ? ["taxes", id] : [id],
  );
  const ins = shownParts(flow, INS);
  const total = `${dollars(shown.total)} a year`;
  return (
    <fieldset className="flow-bars" aria-label="Where the money goes">
      <h3>
        Where it goes <span>{total}</span>
      </h3>
      {ends.map(row)}
      {/* With only a salary, the total above already says it. */}
      {ins.length > 1 && (
        <>
          <h3>
            What comes in <span>{total}</span>
          </h3>
          {ins.map(row)}
        </>
      )}
    </fieldset>
  );
}

export function Table(props: { flow: Flow; shown: Amounts; noState?: boolean }) {
  const { flow, shown } = props;
  const group = (ids: PartId[], total: string) => (
    <tbody>
      {shownParts(flow, ids).map((id) => (
        <tr key={id}>
          <th scope="row">{label(id, flow)}</th>
          <td>{amount(shown[id], "year")}</td>
        </tr>
      ))}
      {props.noState && ids === OUTS && (
        <tr>
          <th scope="row">State income tax</th>
          <td>Not added yet</td>
        </tr>
      )}
      <tr>
        <th scope="row">{total}, a year</th>
        <td>{dollars(shown.total)}</td>
      </tr>
    </tbody>
  );
  return (
    <table>
      {group(INS, "Total in")}
      {group(OUTS, "Total out")}
    </table>
  );
}
