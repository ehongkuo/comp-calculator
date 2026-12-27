import { priceOf } from "../flow/words";
import { type Answers, has, offered, type PIECES } from "./answers";

/** Something to suggest: a kind of pay, or moving the share price, down or back to the grant's. */
export type Next = (typeof PIECES)[number] | "price" | "grantPrice";

/** How far today's share price would move to be back at the grant's, in percent. Null when it's there already. */
export const backToGrant = ({ price, grantPrice }: Answers) =>
  price && grantPrice && price !== grantPrice ? (grantPrice / price - 1) * 100 : null;

/** One suggestion at a time, from what they've answered. Null until there's a state, since that comes first. */
export function nextQuestion(
  a: Answers,
  tried: ReadonlySet<Next>,
  /** Going back to the grant price would show a difference, and no other price is being tried. */
  canGoBack = false,
): Next | null {
  if (a.salary == null || a.state == null) return null;
  const order: Next[] = [
    "stock",
    "grantPrice",
    "price",
    "bonus",
    "k401",
    "signOn",
    "hsa",
    "match",
    "stockPlan",
  ];
  const fits = (id: Next) => {
    if (id === "grantPrice") return canGoBack && has("stock", a) && backToGrant(a) != null;
    return id === "price" ? has("stock", a) : offered(a).includes(id);
  };
  return order.find((id) => fits(id) && !tried.has(id)) ?? null;
}

type Ask = { question: string; text?: string; button: string };
export function askFor(next: Next, a: Answers): Ask {
  if (next !== "grantPrice") return ASKS[next];
  return {
    question: `What if shares ${(backToGrant(a) ?? 0) > 0 ? "climb" : "fall"} back?`,
    button: `Try ${priceOf(a.grantPrice ?? 0)} a share`,
  };
}
const ASKS: Record<Exclude<Next, "grantPrice">, Ask> = {
  stock: {
    question: "What happens when stock arrives?",
    text: "It’s taxed as pay that day.",
    button: "Add stock",
  },
  price: {
    question: "What if shares drop?",
    button: "Try 30% lower",
  },
  bonus: {
    question: "How much of a bonus would I keep?",
    text: "It’s taxed on top of your salary.",
    button: "Add bonus",
  },
  k401: {
    question: "What would a 401(k) cost me?",
    text: "A traditional one lowers your tax now.",
    button: "Add 401(k)",
  },
  signOn: {
    question: "How much sign-on cash would I keep?",
    text: "It’s taxed when it’s paid.",
    button: "Add sign-on cash",
  },
  hsa: {
    question: "What would an HSA cost me?",
    text: "A health savings account lowers your tax too.",
    button: "Add HSA",
  },
  match: {
    question: "Does your employer add to your 401(k)?",
    text: "A match is extra pay that goes straight into it.",
    button: "Add 401(k) match",
  },
  stockPlan: {
    question: "What is a stock purchase plan worth to me?",
    text: "It sells you company stock at a discount.",
    button: "Add stock purchase plan",
  },
};
