import { dateText } from "../flow/words";
import type { Company } from "../model/pay";

/** When the price is from, unless they've typed another since. */
export const fromWhen = ({ symbol, latest }: Company, price: number | null, isNew: boolean) =>
  price === latest.price &&
  `${isNew ? "Updated. " : ""}${symbol} price from ${dateText(latest.on)}.`;
