import { type Reading, unusable } from "./found";
import type { Line } from "./lines";
import { readOffer } from "./offer";
import { isPaystub, readPaystub } from "./paystub";
import { isNotReal } from "./standing";

/** Everything the document says that we're sure of. Its words are data: nothing in them is run or followed. */
export const readPay = (lines: Line[]): Reading =>
  isNotReal(lines.map((l) => l.text))
    ? unusable("It looks like a sample or a template, not a real one.")
    : isPaystub(lines)
      ? readPaystub(lines)
      : readOffer(lines);
