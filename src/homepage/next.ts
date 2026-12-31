import { priceOf } from "../flow/words";
import { type Answers, has, offered, type PIECES } from "./answers";

/** Something to suggest: a kind of pay, or moving the share price, down or back to the grant's. */
export type Next = (typeof PIECES)[number] | "price" | "grantPrice";

/** How far today's share price would move to be back at the grant's, in percent. Null when it's there already. */
export const backToGrant = ({ price, grantPrice }: Answers) =>
  price && grantPrice && price !== grantPrice ? (grantPrice / price - 1) * 100 : null;

/** What to suggest, most useful first. */
const ORDER: Next[] = [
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

/** One suggestion at a time, from what they've answered. Null until there's a state, since that comes first. */
export function nextQuestion(
  a: Answers,
  tried: ReadonlySet<Next>,
  /** Going back to the grant price would show a difference, and no other price is being tried. */
  canGoBack = false,
): Next | null {
  if (a.salary == null || a.state == null) return null;
  const fits = (id: Next) => {
    if (id === "grantPrice") return canGoBack && has("stock", a) && backToGrant(a) != null;
    return id === "price" ? has("stock", a) : offered(a).includes(id);
  };
  return ORDER.find((id) => fits(id) && !tried.has(id)) ?? null;
}

/** How many kinds of pay show beside the suggestion. The first screen has room for no more. */
const SHOWN = 2;

/** The kinds of pay to show beside the suggestion, and the ones that wait behind "More". */
export function alsoOffered(
  a: Answers,
  tried: ReadonlySet<Next>,
  next: Next | null,
  /** Beside a first result there's no room for any (first-visit.spec.ts). */
  hasRoom = true,
) {
  const place = (form: Next) => ORDER.indexOf(form) + (tried.has(form) ? ORDER.length : 0);
  const left = offered(a)
    .filter((form) => form !== next)
    .sort((one, other) => place(one) - place(other));
  // Something they said they don't get isn't put in front of them again.
  const count = Math.min(hasRoom ? SHOWN : 0, left.filter((form) => !tried.has(form)).length);
  return { shown: left.slice(0, count), rest: left.slice(count) };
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
