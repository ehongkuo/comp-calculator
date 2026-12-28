// The people the marks are measured for. All of it is made up. Each story is here because it changes what's on screen.
// `answers` are typed the way a person would: the question's label, or the button that opens it first.

export const STORIES = [
  {
    id: "first-job",
    who: "Someone starting out in Texas, with a $70,000 salary and nothing else",
    salary: "70000",
    state: "TX",
    adds: [],
  },
  {
    id: "offer",
    who: "Someone weighing an offer in Washington: $130,000, a 10% bonus and $90,000 of stock",
    salary: "130000",
    state: "WA",
    adds: [
      ["Bonus", "Yearly bonus", "10"],
      ["Stock", "Stock grant", "90000"],
    ],
  },
  {
    id: "full-pay",
    who: "Someone in California with it all: $150,000, a 10% bonus, $200,000 of stock and 10% into a 401(k)",
    salary: "150000",
    state: "CA",
    adds: [
      ["Bonus", "Yearly bonus", "10"],
      ["Stock", "Stock grant", "200000"],
      ["401(k)", "Share of salary", "10"],
    ],
  },
  {
    id: "every-kind",
    who: "The same person with a match of 50% up to 6%, and 10% into a stock purchase plan",
    salary: "150000",
    state: "CA",
    adds: [
      ["Bonus", "Yearly bonus", "10"],
      ["Stock", "Stock grant", "200000"],
      ["401(k)", "Share of salary", "10"],
      ["401(k) match", "How much your employer adds", "50", "Up to how much of your salary", "6"],
      ["Stock purchase plan", "Share of salary", "10"],
    ],
  },
  {
    id: "typed-rate",
    who: "Someone in New Jersey, where the app needs their tax rate: $140,000 and a 10% bonus",
    salary: "140000",
    state: "NJ",
    rate: "5",
    adds: [["Bonus", "Yearly bonus", "10"]],
  },
  {
    id: "huge-grant",
    who: "Someone in New York City with $300,000 and a $2,000,000 stock grant",
    salary: "300000",
    state: "NY",
    adds: [["Stock", "Stock grant", "2000000"]],
  },
];
