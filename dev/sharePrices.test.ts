import type { IncomingMessage } from "node:http";
import { afterEach, expect, test, vi } from "vitest";
import { companiesIn, isOurs, latestIn, sharePrices } from "./sharePrices";

// Made-up companies and prices, in the shape Twelve Data answers with.

const listing = (symbol: string, more = {}) => ({
  symbol,
  instrument_name: `${symbol} Example`,
  mic_code: "XNGS",
  instrument_type: "Common Stock",
  country: "United States",
  currency: "USD",
  access: { plan: "Basic" },
  ...more,
});
const quote = { close: "62.50400", datetime: "2026-12-30", currency: "USD" };

const answerWith = (status: number, body: unknown) => {
  const fetching = vi.fn(async (_url: string, _options: RequestInit) =>
    Response.json(body, { status }),
  );
  vi.stubGlobal("fetch", fetching);
  return fetching;
};
afterEach(() => vi.unstubAllGlobals());

test("lists each US company once, and only what the free plan covers", () => {
  const data = [
    listing("ONE"),
    listing("ONE", { mic_code: "IEXG" }),
    listing("CAD", { country: "Canada", currency: "CAD" }),
    listing("FND", { instrument_type: "ETF" }),
    listing("PRO", { access: { plan: "Pro" } }),
    listing("TWO", { instrument_type: "REIT" }),
    { symbol: 3 },
    null,
  ];
  expect(companiesIn({ data })).toEqual([
    { name: "ONE Example", symbol: "ONE", market: "XNGS" },
    { name: "TWO Example", symbol: "TWO", market: "XNGS" },
  ]);
  expect(companiesIn({ data: "?" })).toEqual([]);
  expect(companiesIn({ data: [1, 2, 3, 4, 5, 6, 7].map((n) => listing(`N${n}`)) })).toHaveLength(5);
});

test("reads a price to the cent and the day it's from", () => {
  expect(latestIn(quote)).toEqual({ price: 62.5, on: "2026-12-30" });
  expect(latestIn({ ...quote, datetime: "2026-12-30 15:59:00" }).on).toBe("2026-12-30");
  for (const bad of [{ close: "0" }, { close: null }, { datetime: "soon" }, { currency: "EUR" }])
    expect(() => latestIn({ ...quote, ...bad })).toThrow("noPrice");
});

test("sends only the search or the ticker, with the key out of the address", async () => {
  const fetching = answerWith(200, { data: [listing("ONE")], status: "ok" });
  const prices = sharePrices("made-up-key");
  await prices.search("Example");
  // The same search again uses no lookup.
  await prices.search("example");
  expect(fetching).toHaveBeenCalledTimes(1);
  expect(fetching.mock.calls[0]?.[0]).toBe(
    "https://api.twelvedata.com/symbol_search?symbol=Example&outputsize=120&show_plan=true",
  );
  const quoting = answerWith(200, quote);
  await prices.latest("ONE", "XNGS");
  const [url, options] = quoting.mock.calls[0] ?? [];
  expect(url).toBe("https://api.twelvedata.com/quote?symbol=ONE&mic_code=XNGS");
  expect(options?.headers).toEqual({ Authorization: "apikey made-up-key" });
});

test.each([
  [429, "limit"],
  [401, "key"],
  [403, "noPrice"],
  [404, "noPrice"],
  [500, "failed"],
])("says why when it's refused with %i", async (code, problem) => {
  const refusal = { code, message: "Made up", status: "error" };
  for (const status of [code, 200]) {
    answerWith(status, refusal);
    await expect(sharePrices("k").latest("ONE", "XNGS")).rejects.toThrow(problem);
  }
});

test("a search that finds nothing isn't a problem, and no connection is", async () => {
  answerWith(404, { code: 404, status: "error" });
  expect(await sharePrices("k").search("nobody")).toEqual([]);
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("offline")));
  await expect(sharePrices("k").search("nobody")).rejects.toThrow("failed");
});

test("answers only this app, on this computer", () => {
  const from = (remoteAddress: string, site?: string, method = "GET") =>
    isOurs({
      method,
      socket: { remoteAddress },
      headers: { "sec-fetch-site": site },
    } as never as IncomingMessage);
  expect(from("127.0.0.1", "same-origin")).toBe(true);
  expect(from("::1", "same-origin")).toBe(true);
  expect(from("192.168.1.20", "same-origin")).toBe(false);
  expect(from("127.0.0.1", "cross-site")).toBe(false);
  expect(from("127.0.0.1")).toBe(false);
  expect(from("127.0.0.1", "same-origin", "POST")).toBe(false);
});
