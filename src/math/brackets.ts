export type BracketRow = {
  lower: number;
  upper: number;
  rate: number;
  income: number;
  tax: number;
};

export function brackets(income: number, ends: number[], rates: number[], mult = 1): number {
  let prev = 0,
    total = 0;
  ends.concat(Infinity).forEach((end, i) => {
    const upper = end * mult;
    total += Math.max(0, Math.min(income, upper) - prev) * (rates[i] ?? 0);
    prev = upper;
  });
  return total;
}

export function bracketRows(
  amount: number,
  ends: number[],
  rates: number[],
  mult = 1,
  offset = 0,
): BracketRow[] {
  let lower = 0;
  return ends.concat(Infinity).map((end, i) => {
    const upper = end * mult,
      income = Math.max(0, Math.min(offset + Math.max(0, amount), upper) - Math.max(lower, offset));
    const row = {
      lower,
      upper,
      rate: rates[i] ?? 0,
      income,
      tax: income * (rates[i] ?? 0),
    };
    lower = upper;
    return row;
  });
}
