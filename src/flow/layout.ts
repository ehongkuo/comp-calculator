import { type Flow, INS, isShown, type Kind, OUTS, PARTS, type PartId, shown, TAXES } from "./flow";

// Places the parts of a flow, and the ribbons between them, inside a given width.

export type Box = { id: PartId; x: number; y: number; height: number; slotY: number; slot: number };
export type Ribbon = { from: PartId; to: PartId; kind: Kind; path: string };
export type Layout = { boxes: Box[]; ribbons: Ribbon[]; height: number };

export const BAR = 12;
/** Room for the end labels, to the right of their bars. */
const END_LABEL = 190;
const LABEL = 52;
/** One more line, for the mark under the amount of something that comes in. A ribbon rises where a longer line would go. */
export const MARK = 20;
/** How far a ribbon runs level first, so it doesn't rise through the label above its part. */
const LEVEL = 84;
/** Closer than this, there's no room for the level part and the curve. */
const NEAREST = 176;
const GAP = 8;
const PASSING: PartId[] = ["matchSaved", "waiting", "planShares"];
const GROUP = 20;
/** How tall the largest total is drawn. */
const TALLEST = 300;

/** `most` is the total that fills the height. `text` is how much larger than normal the person's text is. */
export function layout(
  flow: Flow,
  width: number,
  most: number,
  text = 1,
  marked: PartId[] = [],
): Layout {
  const [label, gap, group] = [LABEL * text, GAP * text, GROUP * text];
  const mark = (id: PartId) => (marked.includes(id) ? MARK * text : 0);
  const px = (value: number) => (value / Math.max(1, most)) * TALLEST;
  const x = {
    in: 0,
    pay: Math.max(width * 0.25, NEAREST * text),
    taxes: width * 0.5,
    out: width - END_LABEL * text,
  };
  const boxes = new Map<PartId, Box>();
  const place = (id: PartId, left: number, y: number) => {
    const height = px(flow.parts[id]);
    boxes.set(id, { id, x: left, y, height, slotY: y, slot: height });
  };

  // Each end gets room for its label and a 44px target, however small its bar is.
  let y = label;
  let previous: Kind | undefined;
  let above = 0;
  for (const id of shown(flow, OUTS)) {
    const { kind } = PARTS[id];
    if (previous && previous !== kind) y += group;
    // The "Taxes" label sits above the first tax, clear of the ribbon to the part before it.
    if (previous && previous !== kind && kind === "taxes") y = Math.max(y, above + label);
    previous = kind;
    const height = px(flow.parts[id]);
    const slot = Math.max(height, label - gap);
    boxes.set(id, { id, x: x.out, y: y + (slot - height) / 2, height, slotY: y, slot });
    above = y + (slot + height) / 2;
    y += slot + gap;
  }
  const endsBottom = y;

  y = label;
  for (const id of shown(flow, INS)) {
    if (id === "vesting") continue;
    y += mark(id);
    place(id, x.in, y);
    y += px(flow.parts[id]) + label;
  }
  if (isShown(flow.parts.cashPay)) place("cashPay", x.pay, label);
  if (isShown(flow.parts.vesting)) {
    // Level with the stock they keep, so that ribbon runs straight across.
    const kept = boxes.get("stock");
    const bottom = kept ? kept.y + kept.height : endsBottom;
    place("vesting", x.in, Math.max(y + group + mark("vesting"), bottom - px(flow.parts.vesting)));
  }
  const taxes = TAXES.flatMap((id) => boxes.get(id) ?? []);
  // Level with the first tax, so no ribbon rises through the label above.
  const [first] = taxes;
  if (first) place("taxes", x.taxes, first.y);

  const used = { out: new Map<PartId, number>(), in: new Map<PartId, number>() };
  const ribbons = flow.links.flatMap((link): Ribbon[] => {
    const [a, b] = [boxes.get(link.from), boxes.get(link.to)];
    if (!a || !b || !isShown(link.value)) return [];
    const height = px(link.value);
    const [left, right] = [used.out.get(a.id) ?? 0, used.in.get(b.id) ?? 0];
    used.out.set(a.id, left + height);
    used.in.set(b.id, right + height);
    const kind = PARTS[b.id].kind;
    const passes = PASSING.includes(b.id);
    // Rising through its own label, or falling through the one below it.
    const isLevel = PARTS[a.id].side === "in" && (passes || b.y + right < a.y + left);
    return [
      {
        from: a.id,
        to: b.id,
        kind: kind === "taxes" || kind === "savings" ? kind : PARTS[a.id].kind,
        path: ribbon(a.x + BAR, a.y + left, b.x, b.y + right, height, {
          level: isLevel ? LEVEL * text : 0,
          // These pass the taxes on their way across, so they get clear above or below first, then run straight.
          settled: first && passes ? x.taxes - GAP * text : b.x,
        }),
      },
    ];
  });
  const height = Math.max(endsBottom, ...[...boxes.values()].map((b) => b.y + b.height + gap));
  return { boxes: [...boxes.values()], ribbons, height };
}

/** Runs level first, curves, and is at its final height by `settled`. */
function ribbon(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  height: number,
  { level, settled }: { level: number; settled: number },
) {
  const from = x1 + level;
  const middle = (from + settled) / 2;
  const n = (v: number) => v.toFixed(2);
  const curve = (a: number, b: number, end: number) =>
    `C${n(middle)},${n(a)} ${n(middle)},${n(b)} ${n(end)},${n(b)}`;
  return `M${n(x1)},${n(y1)}H${n(from)}${curve(y1, y2, settled)}H${n(x2)}V${n(y2 + height)}H${n(settled)}${curve(y2 + height, y1 + height, from)}H${n(x1)}Z`;
}
