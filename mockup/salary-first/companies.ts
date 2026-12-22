// MADE UP. None of these companies, tickers or prices is real. The real app needs a licensed source of prices.

export type Company = { name: string; ticker: string; price: number };

export const PRICE_DATE = "December 21, 2026";
export const COMPANIES: Company[] = [
  { name: "Quillmere Software", ticker: "QLMR", price: 84.25 },
  { name: "Bramblegate Systems", ticker: "BRGT", price: 212 },
  { name: "Ostrevale Cloud", ticker: "OSTV", price: 37.85 },
  { name: "Tindlewick Labs", ticker: "TNDW", price: 118.45 },
  { name: "Harrowfen Robotics", ticker: "HRFN", price: 52.65 },
  { name: "Larkspindle Data", ticker: "LKSD", price: 9.75 },
  { name: "Mossgantry Networks", ticker: "MSGT", price: 146 },
  { name: "Pebblequay Payments", ticker: "PBQY", price: 63.15 },
  { name: "Vantrillo Health", ticker: "VTRL", price: 28.95 },
  { name: "Zephyrcroft Games", ticker: "ZPCR", price: 402.35 },
];

const MOST = 4;
/** Any word of the name, or the ticker, that starts with what they typed. Tickers first. */
export function search(text: string): Company[] {
  const typed = text.trim().toLowerCase();
  if (!typed) return [];
  const isTicker = (c: Company) => c.ticker.toLowerCase().startsWith(typed);
  const isName = (c: Company) =>
    c.name.toLowerCase().startsWith(typed) ||
    c.name
      .toLowerCase()
      .split(" ")
      .some((word) => word.startsWith(typed));
  return [
    ...COMPANIES.filter(isTicker),
    ...COMPANIES.filter((c) => !isTicker(c) && isName(c)),
  ].slice(0, MOST);
}
