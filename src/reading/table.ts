import { type Cell, cellsOf, type Line } from "./lines";

// A paystub's tables. The mistake to avoid is reading the year so far as this paycheck, so an amount whose column
// isn't certain stays out.

type Column = "current" | "ytd" | "hours" | "rate" | "other";
export type Row = {
  label: string;
  /** Only the columns we're sure of. */
  amounts: Partial<Record<Column, number>>;
  /** Whether we know which column each amount is in. */
  isSure: boolean;
  percent: number | null;
  /** Whose money it is. Null when it's under a heading we don't know. */
  from: "person" | "employer" | null;
  /** Rows of one table share a number. */
  table: number;
  words: string;
};

const HEADINGS: [Column, RegExp][] = [
  ["other", /(?:ytd|year[- ]to[- ]date) (?:hours|hrs|units)/y],
  [
    "ytd",
    /(?:(?:ytd|year[- ]to[- ]date)(?: (?:amount|earnings|total))?|(?:amount|earnings) ytd(?! (?:amount|earnings|total)))\b/y,
  ],
  // Not the title "Hours and Earnings".
  [
    "hours",
    /(?:(?:current|this period) )?(?<!(?:and|&) )(?:hours|hrs|units|quantity|qty)\b(?! (?:and|&) )/y,
  ],
  ["rate", /(?:(?:hourly|pay|base) )?rate\b/y],
  [
    "current",
    /(?:(?:current|this) (?:period|month|week|statement|paycheck|check|pay|amount|earnings|total)|current|period amount|amount)\b/y,
  ],
];
type Table = {
  title: string;
  columns: { kind: Column; left: number; right: number }[];
  from: number;
};

const MOST_IN_HEADING = 400;
/** The tables a heading line starts. Two can sit side by side. Null when it isn't a heading. */
function headingOf({ text, xs }: Line): Table[] | null {
  if (text.length > MOST_IN_HEADING) return null;
  const lower = text.toLowerCase();
  const tables: Table[] = [];
  const x = (i: number) => xs?.[i] ?? i;
  let title = "";
  let titleAt = 0;
  for (let i = 0; i < lower.length; ) {
    const isStart = !/\w/.test(lower[i - 1] ?? " ");
    const hit = isStart
      ? HEADINGS.map(([kind, pattern]) => {
          pattern.lastIndex = i;
          return { kind, length: pattern.exec(lower)?.[0].length ?? 0 };
        }).find((h) => h.length > 0)
      : undefined;
    if (!hit) {
      if (!title.trim()) titleAt = i;
      title += text[i++];
      continue;
    }
    const last = tables.at(-1);
    const isNew = !last || title.trim() || last.columns.some((c) => c.kind === hit.kind);
    const column = { kind: hit.kind, left: x(i), right: x(i + hit.length) };
    if (isNew) {
      const end = last?.columns.at(-1)?.right;
      const start = title.trim() ? x(titleAt) : column.left;
      const from = end == null ? Number.NEGATIVE_INFINITY : (end + start) / 2;
      tables.push({ title: title.trim(), columns: [column], from });
    } else last.columns.push(column);
    title = "";
    i += hit.length;
  }
  const isHeading = tables.some((t) => t.columns.some((c) => c.kind === "current"));
  return isHeading && !cellsOf({ text }).some((c) => c.amount != null) ? tables : null;
}

/** Which column each amount is in. Null when it isn't certain. */
function place(amounts: Cell[], { columns }: Table, hasPositions: boolean): Row["amounts"] | null {
  const chosen = amounts.map((a, i) => {
    if (amounts.length === columns.length) return columns[i];
    if (!hasPositions || amounts.length > columns.length) return undefined;
    const [near, next] = columns
      .map((c) => ({
        c,
        gap: Math.min(
          Math.abs(c.left - a.left),
          Math.abs(c.right - a.right),
          Math.abs(c.left + c.right - a.left - a.right) / 2,
        ),
      }))
      .sort((p, q) => p.gap - q.gap);
    return near && (!next || next.gap > near.gap * 2 + 4) ? near.c : undefined;
  });
  if (chosen.includes(undefined) || new Set(chosen).size !== chosen.length) return null;
  const row: Row["amounts"] = Object.fromEntries(
    chosen.map((c, i) => [c?.kind, amounts[i]?.amount]),
  );
  // The year so far includes this paycheck, so less than it means we have the columns wrong.
  const isPossible = row.current == null || row.ytd == null || row.current <= row.ytd + 0.01;
  return isPossible || (row.current ?? 0) <= 0 ? row : null;
}

const EMPLOYER =
  /\b(?:employer|company|er|us|we(?! (?:took|withheld|deducted))|our|firm|corporate|sponsor\w*|non-?elective|profit[- ]sharing|safe harbor|on your behalf|for you)\b|\bmatch/i;
/** Headings over the person's own pay and deductions. Under any other, whose money it is isn't certain. */
const PERSON =
  /^(?:\W|\b(?:your|my|employee|ee|earnings?|deductions?|tax(?:es|able)?|pay|wages|income|hours|gross|net|description|type|item|code|other|statutory|voluntary|regular|pre|post|before|after|and|withh\w+|contributions|savings|retirement|elections?|details?|summary|federal|state|local)\b)*$/i;

export function rowsOf(lines: Line[]): Row[] {
  const rows: Row[] = [];
  const mentionsYtd = lines.some((l) => /\bytd\b|year[- ]to[- ]date/i.test(l.text));
  let tables: Table[] = [];
  let first = 0;
  let section = "";
  for (const line of lines) {
    const heading = headingOf(line);
    if (heading) {
      first += tables.length;
      tables = heading;
      // A title can sit in its own line above the columns.
      section = EMPLOYER.test(section) ? section : "";
      continue;
    }
    const cells = cellsOf(line);
    if (cells.length && cells.every((c) => c.amount == null && c.percent == null)) {
      section = line.text;
      continue;
    }
    const hasPositions = !!line.xs;
    // By position when there is one. Otherwise by order, each run of words starting a new row.
    const groups: { cells: Cell[]; table: number | null }[] = [];
    for (const cell of cells) {
      const middle = (cell.left + cell.right) / 2;
      const table = hasPositions
        ? Math.max(
            0,
            tables.findLastIndex((t) => middle >= t.from),
          )
        : null;
      const group = groups.at(-1);
      const isWords = cell.amount == null && cell.percent == null;
      const isNext = isWords && group?.cells.some((c) => c.amount != null);
      if (!group || isNext || group.table !== table) groups.push({ cells: [cell], table });
      else group.cells.push(cell);
    }
    groups.forEach((group, i) => {
      const isSameCount = groups.length === tables.length;
      const at = tables.length === 1 ? 0 : (group.table ?? (isSameCount ? i : null));
      const table = at == null ? undefined : tables[at];
      const amounts = group.cells.filter((c) => c.amount != null);
      const label = group.cells
        .filter((c) => c.amount == null && c.percent == null)
        .map((c) => c.text)
        .join(" ")
        // Dots that lead across to the amount.
        .replace(/\s*\.{3,}\s*/g, " ")
        .trim();
      if (!label) return;
      const alone =
        !tables.length && !mentionsYtd && amounts.length === 1 ? amounts[0]?.amount : null;
      const placed = table ? place(amounts, table, hasPositions) : null;
      rows.push({
        label,
        amounts: placed ?? (alone != null ? { current: alone } : {}),
        isSure: placed != null || alone != null,
        percent: group.cells.find((c) => c.percent != null)?.percent ?? null,
        from: [label, table?.title ?? "", section].some((t) => EMPLOYER.test(t))
          ? "employer"
          : [table?.title ?? "", tables.length ? section : ""].every((t) => PERSON.test(t))
            ? "person"
            : null,
        table: first + (at ?? -1),
        words: group.cells.map((c) => c.text).join(" "),
      });
    });
  }
  return rows;
}
