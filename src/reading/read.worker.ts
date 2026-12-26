import { type Line, linesOf } from "./lines";
import { readPay } from "./read";

// Runs away from the page, so a document that takes too long can be stopped and never freezes it.
self.onmessage = ({ data }: MessageEvent<string | Line[]>) =>
  self.postMessage(readPay(typeof data === "string" ? linesOf(data) : data));
