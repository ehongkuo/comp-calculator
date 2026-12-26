import type { Reading } from "./found";
import type { Line } from "./lines";
// Built into this file, so reading pasted text needs nothing from the network.
import ReadWorker from "./read.worker?worker&inline";

/** Far longer than any real document takes. */
const MOST_MS = 5_000;

/** Reads the words of a document in a worker, and really stops it when it's late or `signal` says so. */
export function readAway(words: string | Line[], signal: AbortSignal): Promise<Reading> {
  const worker = new ReadWorker();
  return new Promise<Reading>((resolve, reject) => {
    const fail = () => reject(new Error("It took too long."));
    const timer = setTimeout(fail, MOST_MS);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      fail();
    });
    worker.onmessage = ({ data }: MessageEvent<Reading>) => {
      clearTimeout(timer);
      resolve(data);
    };
    worker.onerror = () => {
      clearTimeout(timer);
      fail();
    };
    worker.postMessage(words);
  }).finally(() => worker.terminate());
}
