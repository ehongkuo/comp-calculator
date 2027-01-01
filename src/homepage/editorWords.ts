import type { Form } from "./answers";
import { NAMES } from "./words";

// What a group of questions says around them. It loads with the questions.

/** A group's heading, when it isn't its name, and a line about it. */
export const ABOUT: Record<Form, { title?: string; intro?: string }> = {
  salary: {},
  state: {},
  home: {
    title: "Where you live",
    intro: "If you work in another state, both can tax your pay.",
  },
  bonus: { intro: "Cash paid once a year, on top of salary." },
  stock: { intro: "Shares your employer gives you over time, also called RSUs." },
  stockDates: {
    title: "When stock arrives",
    intro: "A grant arrives a part at a time, and each part is taxed when it does.",
  },
  signOn: { intro: "One-time cash for joining or moving." },
  k401: { intro: "Retirement savings that come out of your paycheck." },
  match: {
    intro: "Money your employer adds to your 401(k) when you put in your own.",
  },
  stockPlan: {
    intro: "Company stock bought from your paycheck at a discount, also called an ESPP.",
  },
  hsa: {
    title: "Health savings account (HSA)",
    intro: "Money set aside for health costs before income tax.",
  },
  prices: { intro: "What your stock is worth depends on both prices." },
  sales: { title: "When shares arrive" },
  spending: {},
  filing: { title: "How you file taxes" },
  age: { title: "Your age" },
  shortfall: {},
};

/** What "Remove" takes away. */
export const removeText = (form: Form) =>
  `Remove ${{ bonus: "bonus", stock: "stock", signOn: "sign-on cash", stockPlan: "stock plan", spending: "spending" }[form as string] ?? NAMES[form]}`;

/** Finishes one group of questions, and says which, so it doesn't sound like the end of everything. */
export const doneText = (form: Form | null) => (form ? `Done with ${DONE_WITH[form]}` : "Close");
const DONE_WITH: Record<Form, string> = {
  salary: "salary",
  state: "state",
  home: "home state",
  bonus: "bonus",
  stock: "stock",
  stockDates: "stock dates",
  signOn: "sign-on",
  k401: "401(k)",
  match: "match",
  stockPlan: "stock plan",
  hsa: "HSA",
  prices: "share price",
  sales: "new shares",
  spending: "spending",
  filing: "filing",
  age: "age",
  shortfall: "savings",
};
