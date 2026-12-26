// The text of a document as lines, however it got here. Nothing here knows about pay.

/** One line. A tab marks a wide gap, such as between columns. */
export type Line = {
  text: string;
  /** Where each character starts across the page, and where the last one ends. Only a PDF has these. */
  xs?: number[];
};

/** Text we didn't write, so odd spaces, dashes and invisible characters are made plain first. */
export const plain = (text: string) =>
  text
    .replace(/\p{Z}/gu, " ")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[^\P{C}\t]/gu, "");

/** Pasted text. Two or more spaces, or an upright bar, count as a gap between columns. */
export const linesOf = (text: string): Line[] =>
  text.split(/\r\n?|\n/).map((line) => ({
    text: plain(line)
      .trim()
      .replace(/ {2,}|\s*[\t|]\s*/g, "\t")
      .replace(/^\t+|\t+$/g, ""),
  }));

export type Cell = {
  text: string;
  /** Its size, for an amount. Null for words and percents. */
  amount: number | null;
  percent: number | null;
  left: number;
  right: number;
};

// "401(k)", "2026-05-01" and "1.234,50" aren't amounts. Brackets and minus signs only say it's taken away.
const NUMBER =
  /(?<!\S)[-(]?(?:\$ ?)?[-(]?(?!401 ?\(?k)(\d{1,3}(?:,\d{3})+|\d+)?(\.\d{1,6})?\)?(-|%| %)?(?!\S)/gi;

/** A line's words and numbers, in order. */
export function cellsOf({ text, xs }: Line): Cell[] {
  const cells: Cell[] = [];
  const at = (i: number) => xs?.[i] ?? i;
  const add = (from: number, to: number, amount: number | null, percent: number | null) => {
    const part = text.slice(from, to);
    if (!part.trim()) return;
    const start = from + part.length - part.trimStart().length;
    const end = start + part.trim().length;
    cells.push({ text: part.trim(), amount, percent, left: at(start), right: at(end) });
  };
  const addWords = (from: number, to: number) => {
    let start = from;
    for (const part of text.slice(from, to).split("\t")) {
      add(start, start + part.length, null, null);
      start += part.length + 1;
    }
  };
  let done = 0;
  for (const match of text.matchAll(NUMBER)) {
    const [all, whole = "", part = "", sign = ""] = match;
    if (!whole && !part) continue;
    addWords(done, match.index);
    const n = Number(`${whole.replaceAll(",", "") || 0}${part}`);
    const isPercent = sign.includes("%");
    done = match.index + all.length;
    add(match.index, done, isPercent ? null : n, isPercent ? n : null);
  }
  addWords(done, text.length);
  return cells;
}

const MOST_IN_SENTENCE = 1500;
/**
 * Sentences and labelled lines, with the line breaks inside a paragraph taken out. A break ends a statement when it
 * isn't clearly a wrap, since splitting too much only loses a value, and joining too much could mix two up.
 */
export function statementsOf(lines: Line[]): string[] {
  const longest = Math.max(0, ...lines.map((l) => l.text.length));
  const blocks: string[] = [];
  let before = "";
  for (const { text } of lines) {
    const isWrap =
      before.length >= Math.max(50, longest * 0.6) &&
      !/[.:;]$/.test(before) &&
      !/^(?:[-•*·▪●]|\d+[.)]\s|[A-Z][^.:\t]{1,40}[:\t])/.test(text);
    // The middle of a sentence, or a value under its label.
    const isRest = before && !/[.;]$/.test(before) && /^(?:-? ?\$|[a-z(])/.test(text);
    if (text && (isWrap || isRest)) blocks.push(`${blocks.pop() ?? ""} ${text}`);
    else if (text) {
      // A sentence that ended a line, but may not have ended the paragraph, stands alone all the same.
      blocks.push(text);
    }
    before = text;
  }
  return (
    blocks
      .flatMap((b) => b.replace(/\s+/g, " ").split(/(?<=[.;!?])\s+(?=[A-Z"•])/))
      // Longer than any sentence, so there is no telling what belongs to what.
      .filter((s) => s && s.length <= MOST_IN_SENTENCE)
  );
}
