import type { Period } from "./flow";
import {
  type Amounts,
  type Flow,
  INS,
  OUTS,
  PARTS,
  type PartId,
  ROUNDING,
  shown,
  TAXES,
} from "./flow";
import { label } from "./words";

// On phones, each place money goes is a cell that opens to what it's made of.

/** One line inside an open cell. Its parts are what it's about, when something else shows them too. */
export type Line = {
  name: string;
  value: number;
  id?: PartId;
  /** What explains it, when the cell holds several kinds of saving. */
  about?: PartId;
};
export type Cell = {
  id: PartId;
  /** Every part it stands for. Retirement savings are one cell, whoever puts them in. */
  parts: PartId[];
  /** They add up to the cell's amount. Empty when it's only one thing. */
  lines: Line[];
};

const RETIREMENT: PartId[] = ["k401", "matchSaved", "afterTax401k"];
const sum = (values: number[]) => values.reduce((n, v) => n + v, 0);

/** Where the money goes, in the same order as the diagram. `now` is the rounded amounts of the same flow. */
export function cellsOut(flow: Flow, now: Amounts, period: Period): Cell[] {
  const ends = shown(flow, OUTS);
  const line = (id: PartId): Line => ({ id, name: label(id, flow), value: now[id] });
  const less = (id: PartId): Line => ({ name: label(id, flow), value: -now[id] });
  const cells: Cell[] = [];
  const isIn = (group: PartId[]) => cells.some((c) => c.parts.some((id) => group.includes(id)));
  const stock = soldStock(flow, now, period);
  for (const id of ends) {
    if (TAXES.includes(id)) {
      if (isIn(TAXES)) continue;
      const parts = ends.filter((x) => TAXES.includes(x));
      cells.push({ id: "taxes", parts, lines: parts.map(line) });
    } else if (RETIREMENT.includes(id)) {
      if (isIn(RETIREMENT)) continue;
      const parts = ends.filter((x) => RETIREMENT.includes(x));
      const names = { k401: "From your pay", matchSaved: "Employer match" } as Record<
        string,
        string
      >;
      const lines = parts.map(
        (x): Line => ({
          name: names[x] ?? label(x, flow),
          value: now[x],
          ...(parts.length > 1 && { about: x }),
        }),
      );
      cells.push({ id: "k401", parts, lines });
    } else if (id === "cash") {
      cells.push({ id, parts: [id], lines: toCash(flow, now, stock, less) });
    } else if (id === "stock") {
      const lines = [
        { name: "Stock that vested", value: now.vesting },
        { name: "Sold to pay tax", value: -stock.forTax },
        { name: "Sold for cash", value: -stock.forCash },
      ];
      cells.push({ id, parts: [id], lines: lines.filter((l) => l.value) });
    } else cells.push({ id, parts: [id], lines: [] });
  }
  return cells;
}

/** The stock that didn't stay stock: what paid taxes, and the rest. */
function soldStock(flow: Flow, now: Amounts, period: Period) {
  const { months, unit } = ROUNDING[period];
  const sold = now.vesting - now.stock;
  const exact = sum(
    flow.links
      .filter((l) => l.from === "vesting" && l.to !== "taxes" && l.to !== "stock")
      .map((l) => l.value),
  );
  // Within what the rounded amounts leave room for, so neither tax comes out below zero.
  const rounded = Math.round(exact / months / unit) * unit;
  const forCash = Math.min(sold, Math.max(0, sold - now.taxes, rounded));
  return { forCash, forTax: sold - forCash };
}

/** Everything that came in as cash, less everything that went somewhere else. */
function toCash(
  flow: Flow,
  now: Amounts,
  stock: ReturnType<typeof soldStock>,
  less: (id: PartId) => Line,
): Line[] {
  const into = INS.filter((id) => PARTS[id].kind === "cash" || id === "purchasePlan");
  const from = OUTS.filter(
    (id) => !TAXES.includes(id) && !(["cash", "matchSaved", "stock"] as PartId[]).includes(id),
  );
  const lines = [
    ...into.map((id) => ({ name: label(id, flow), value: now[id] })),
    { name: "Stock sold for cash", value: stock.forCash },
    ...from.map(less),
    { name: "Taxes paid from cash", value: stock.forTax - now.taxes },
  ];
  return lines.filter((l) => l.value);
}
