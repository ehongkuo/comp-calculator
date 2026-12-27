import { stateName } from "../flow/words";
import { type Answers, asksCity, needsRate } from "./answers";
import type { ChoiceQuestion, NumberQuestion, StateQuestion } from "./typed";

// The first questions. They come with the page, and the rest wait in questions.ts until something is opened.

const NO_SALARY = "Enter a yearly salary above $0. We can’t show a job without one yet.";
export const NOT_SURE = { value: null, name: "Not sure" };

export const BASICS = {
  salary: () => ({
    kind: "number",
    id: "salary",
    label: "Yearly salary",
    before: "$",
    most: 1e7,
    example: "150,000 or 150k",
    required: NO_SALARY,
    notZero: NO_SALARY,
  }),
  state: () => ({ kind: "state", id: "state", label: "State you work in" }),
  rate: (a) => ({
    kind: "number",
    id: "rate",
    label: "Your state income tax rate",
    after: "%",
    most: 20,
    example: "5",
    required: "Enter a rate, like 5. Use 0 if you pay none.",
    hint: `We don’t have ${stateName(a.state ?? "")}’s tax rules yet, so we use one flat rate from you. It’s the share of your pay that goes to state income tax.`,
  }),
  city: (a) => ({
    kind: "choice",
    id: "city",
    label: "Do you live in New York City?",
    options: [{ value: "yes", name: "Yes" }, { value: "no", name: "No" }, NOT_SURE],
    hint: a.city ? undefined : "The city has its own income tax. We’ll assume you live there.",
  }),
} satisfies Record<string, (a: Answers) => NumberQuestion | ChoiceQuestion | StateQuestion>;

/** One more question at most, for the few states that need it. */
export const aboutState = (state: string | null) => [
  ...(needsRate(state) ? ["rate" as const] : []),
  ...(asksCity(state) ? ["city" as const] : []),
];
export const basicsIn = (a: Answers) =>
  (["salary", "state", ...aboutState(a.state)] as const).map((id) => BASICS[id](a));
