import type { Reading } from "./found";
import type { Line } from "./lines";
import { readOffer } from "./offer";
import { isPaystub, readPaystub } from "./paystub";

/** Everything the document says that we're sure of. Its words are data: nothing in them is run or followed. */
export const readPay = (lines: Line[]): Reading =>
  isPaystub(lines) ? readPaystub(lines) : readOffer(lines);
