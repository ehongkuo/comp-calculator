// Makes small PDFs in code, so no document is ever kept in the repo. Everything put in them is invented.

/** Text and where it goes, in points from the top left. `right` lines up its right edge instead. */
export type Piece = { text: string; x: number; y: number; right?: boolean };
const SIZE = 10;

/** Close to Helvetica's own widths, which is enough to line up columns of numbers. */
const widthOf = (text: string) =>
  [...text].reduce((n, c) => n + (/[.,\s]/.test(c) ? 0.278 : 0.556) * SIZE, 0);

export function build(objects: string[], trailer = ""): Buffer {
  let file = "%PDF-1.7\n";
  const at = objects.map((body, i) => {
    const start = file.length;
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return start;
  });
  const table = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  file += at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("");
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${trailer} >>\nstartxref\n${table}\n%%EOF`;
  return Buffer.from(file, "latin1");
}
export const stream = (body: string, extra = "") =>
  `<< /Length ${body.length} ${extra} >>\nstream\n${body}\nendstream`;

/** `catalog` adds to the top of the file, and `more` adds objects, numbered from 6. */
export function pdf(pieces: Piece[], { catalog = "", more = [] as string[], trailer = "" } = {}) {
  const text = pieces
    .map(({ text, x, y, right }) => {
      const left = right ? x - widthOf(text) : x;
      const safe = text.replace(/[\\()]/g, "\\$&");
      return `BT /F1 ${SIZE} Tf ${left.toFixed(2)} ${792 - y} Td (${safe}) Tj ET`;
    })
    .join("\n");
  return build(
    [
      `<< /Type /Catalog /Pages 2 0 R ${catalog} >>`,
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
      stream(text),
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
      ...more,
    ],
    trailer,
  );
}

/** Paragraphs, as lines down the page. */
export const letter = (text: string): Piece[] =>
  text
    .trim()
    .split("\n")
    .map((line, i) => ({ text: line, x: 60, y: 60 + i * 14 }))
    .filter((p) => p.text);

/** Rows of cells lined up on their right edges, apart from the first cell of each table. */
export const grid = (y: number, columns: { x: number; right?: boolean }[], rows: string[][]) =>
  rows.flatMap((row, i) =>
    row.flatMap((text, n): Piece[] => {
      const column = columns[n];
      return text && column ? [{ text, y: y + i * 16, ...column }] : [];
    }),
  );
