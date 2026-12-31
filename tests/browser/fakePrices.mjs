// Stands in for Twelve Data, so tests need no key or connection. Every company and price is made up. The shape of each
// answer is from https://twelvedata.com/docs, checked December 31, 2026.
import { createServer } from "node:http";

const KEY = "made-up-key";
const listing = (symbol, instrument_name, more = {}) => ({
  symbol,
  instrument_name,
  exchange: "NASDAQ",
  mic_code: "XNGS",
  exchange_timezone: "America/New_York",
  instrument_type: "Common Stock",
  country: "United States",
  currency: "USD",
  access: { global: "Basic", plan: "Basic", plan_business: "Basic" },
  ...more,
});
const LISTINGS = [
  listing("EXMPL", "Example Robotics, Inc."),
  listing("EXMPL", "Example Robotics, Inc.", { exchange: "IEX", mic_code: "IEXG" }),
  listing("EXMP1", "Example Robotics, Inc.", { country: "Germany", currency: "EUR" }),
  listing("EXFND", "Example Robotics Fund", { instrument_type: "ETF" }),
  listing("EXFDS", "Example Foods Corporation"),
];
const PRICES = { EXMPL: { close: "62.50000", datetime: "2026-12-30" } };

const asked = [];
createServer((request, response) => {
  const { pathname, searchParams } = new URL(request.url ?? "", "http://localhost");
  const reply = (code, body) => {
    response.writeHead(code, { "Content-Type": "application/json" });
    response.end(JSON.stringify(body));
  };
  const refuse = (code) => reply(code, { code, message: "Made-up problem", status: "error" });
  // For tests: everything the app has asked for.
  if (pathname === "/asked") return reply(200, asked);
  asked.push(`${pathname}?${searchParams}`);
  if (request.headers.authorization !== `apikey ${KEY}`) return refuse(401);
  const symbol = searchParams.get("symbol") ?? "";
  if (pathname === "/symbol_search") {
    if (symbol === "too many") return refuse(429);
    const data = LISTINGS.filter((one) =>
      `${one.symbol} ${one.instrument_name}`.toLowerCase().includes(symbol.toLowerCase()),
    );
    return reply(200, { data, status: "ok" });
  }
  const price = PRICES[symbol];
  if (pathname !== "/quote" || !price) return refuse(404);
  // Slow enough to type during.
  setTimeout(() => reply(200, { symbol, currency: "USD", ...price }), 300);
}).listen(Number(process.argv[2]), "127.0.0.1");
