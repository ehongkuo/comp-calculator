import { type Answers, has, offered, type PIECES } from "./answers";

/** Something to suggest: a kind of pay, or moving the share price. */
export type Next = (typeof PIECES)[number] | "price";

/** One suggestion at a time, from what they've answered. Null until there's a state, since that comes first. */
export function nextQuestion(a: Answers, tried: ReadonlySet<Next>): Next | null {
  if (a.salary == null || a.state == null) return null;
  const order: Next[] = ["stock", "price", "bonus", "k401", "signOn", "hsa", "match", "stockPlan"];
  const fits = (id: Next) => (id === "price" ? has("stock", a) : offered(a).includes(id));
  return order.find((id) => fits(id) && !tried.has(id)) ?? null;
}

export const ASKS: Record<Next, { question: string; text?: string; button: string }> = {
  stock: {
    question: "What happens to my stock when it arrives?",
    text: "It’s taxed as pay that day.",
    button: "Add stock",
  },
  price: {
    question: "What if the share price drops?",
    button: "Drop it 30%",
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
    text: "It’s taxed in the year it’s paid.",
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
