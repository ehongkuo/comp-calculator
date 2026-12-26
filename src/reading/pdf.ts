import { getDocument, PDFWorker } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { type Line, plain } from "./lines";

// Reads the text of a PDF, in a worker that's thrown away afterwards. This file and the library load only when
// someone chooses a file. No address is given for extra fonts or decoders, so there's nothing for it to fetch.

/** Why a PDF gave no text. */
export type Trouble = "locked" | "noText" | "tooBig" | "broken";
export class PdfError extends Error {
  readonly trouble: Trouble;
  constructor(trouble: Trouble) {
    super(trouble);
    this.trouble = trouble;
  }
}

const MOST_PAGES = 20;
const MOST_TEXT = 200_000;
const MOST_MS = 20_000;

/** Starts the reader. Once this is done, reading a file needs nothing from the network. */
export function startReader(): Promise<Worker> {
  const worker = new Worker(workerUrl, { type: "module" });
  return new Promise((resolve, reject) => {
    worker.addEventListener("message", () => resolve(worker), { once: true });
    worker.addEventListener("error", () => reject(new Error("The reader didn’t load.")), {
      once: true,
    });
  });
}

type Item = { text: string; x: number; y: number; width: number; size: number };

export async function readPdf(data: ArrayBuffer, port: Worker): Promise<Line[]> {
  const worker = PDFWorker.create({ port });
  const task = getDocument({
    data,
    worker,
    disableFontFace: true,
    useSystemFonts: false,
    useWasm: false,
    enableXfa: false,
    verbosity: 0,
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new PdfError("tooBig")), MOST_MS);
  });
  const lines = async () => {
    const pdf = await task.promise;
    const all: Line[] = [];
    let length = 0;
    for (let n = 1; n <= Math.min(pdf.numPages, MOST_PAGES); n++) {
      const page = await pdf.getPage(n);
      const items: Item[] = [];
      const reader = page.streamTextContent().getReader();
      for (let next = await reader.read(); !next.done; next = await reader.read()) {
        for (const item of next.value.items) {
          if (!("str" in item)) continue;
          const [, b = 0, , , x = 0, y = 0] = item.transform as number[];
          // Text on its side, such as a watermark, isn't part of any line.
          if (Math.abs(b) > 0.01) continue;
          length += item.str.length + 1;
          items.push({ text: item.str, x, y, width: item.width, size: item.height });
        }
        if (length > MOST_TEXT) throw new PdfError("tooBig");
      }
      all.push(...layOut(items), { text: "" });
    }
    if (!/[a-z]{3}/i.test(all.map((l) => l.text).join(""))) throw new PdfError("noText");
    return all;
  };
  try {
    return await Promise.race([lines(), late]);
  } catch (error) {
    if (error instanceof PdfError) throw error;
    const isLocked = error instanceof Error && error.name === "PasswordException";
    throw new PdfError(isLocked ? "locked" : "broken");
  } finally {
    clearTimeout(timer);
    // Stops it even in the middle of a file made to never finish.
    port.terminate();
    worker.destroy();
  }
}

/** Puts pieces of text back into lines, from where they sit on the page. */
export function layOut(items: Item[]): Line[] {
  const rows: Item[][] = [];
  const seen = items.filter((i) => i.text.trim()).sort((a, b) => b.y - a.y);
  for (const item of seen) {
    const row = rows.at(-1);
    const first = row?.[0];
    if (row && first && Math.abs(first.y - item.y) < Math.max(2, first.size * 0.4)) row.push(item);
    else rows.push([item]);
  }
  const lines: Line[] = [];
  let before: Item | undefined;
  for (const row of rows) {
    const [first] = row;
    if (!first) continue;
    // A gap taller than a line of text starts a new paragraph.
    if (before && before.y - first.y > Math.max(before.size, first.size) * 1.9)
      lines.push({ text: "" });
    before = first;
    let text = "";
    const xs: number[] = [];
    let end: number | null = null;
    for (const { text: raw, x, width, size } of row.sort((a, b) => a.x - b.x)) {
      if (end != null) {
        const gap = x - end;
        const between =
          gap > size * 0.9 ? "\t" : gap > size * 0.15 && !text.endsWith(" ") ? " " : "";
        if (between) xs.push(end);
        text += between;
      }
      const part = plain(raw);
      for (let i = 0; i < part.length; i++) xs.push(x + (width * i) / part.length);
      text += part;
      end = x + width;
    }
    lines.push({ text, xs: [...xs, end ?? 0] });
  }
  return lines;
}
