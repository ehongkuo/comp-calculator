import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

// Looks up companies and share prices for the app run locally. Only the local dev server runs this. The key stays here:
// it's never sent to the page, and the built site has no part of this. README.md says how to turn it on.
//
// Twelve Data's free plan is for testing and can't be shown to other people, so this must never be published.
// Checked December 31, 2026:
// - Search and quote, 1 credit each: https://twelvedata.com/docs
// - 8 credits a minute and 800 a day: https://twelvedata.com/pricing

export const TWELVE_DATA = "https://api.twelvedata.com";
const LONGEST_WAIT = 10_000;
const MOST_FOUND = 5;
const MOST_KEPT = 200;

export type Found = { name: string; symbol: string; market: string };
export type Latest = { price: number; on: string };
/**
 * Why there's no answer:
 * - limit: the free plan's lookups are used up for now
 * - key: the key is wrong
 * - noPrice: there's no price for that company
 * - failed: anything else, such as no connection
 */
export type Problem = "limit" | "key" | "noPrice" | "failed";
export class LookupError extends Error {
  problem: Problem;
  constructor(problem: Problem) {
    super(problem);
    this.problem = problem;
  }
}

type Details = Record<string, unknown>;
const isDetails = (x: unknown): x is Details => typeof x === "object" && x !== null;

/** Funds and the like, which nobody is paid in. */
const NOT_A_COMPANY = /fund|etf|etn|warrant|right|bond|preferred|index|trust/i;
/** US listings in dollars that the free plan covers, once each. The same company is often listed on several markets. */
export function companiesIn(answer: unknown): Found[] {
  const list = isDetails(answer) && Array.isArray(answer.data) ? answer.data : [];
  const found = new Map<string, Found>();
  for (const item of list) {
    if (!isDetails(item) || found.size === MOST_FOUND) continue;
    const { symbol, instrument_name: name, mic_code: market, instrument_type: type } = item;
    const plan = isDetails(item.access) ? item.access.plan : "Basic";
    if (typeof symbol !== "string" || typeof name !== "string" || typeof market !== "string")
      continue;
    if (item.country !== "United States" || item.currency !== "USD" || plan !== "Basic") continue;
    if (NOT_A_COMPANY.test(String(type)) || found.has(symbol)) continue;
    found.set(symbol, { name, symbol, market });
  }
  return [...found.values()];
}

/** The latest price and the trading day it's from. */
export function latestIn(answer: unknown): Latest {
  if (!isDetails(answer)) throw new LookupError("failed");
  const price = Math.round(Number(answer.close) * 100) / 100;
  const [on] = /^\d{4}-\d{2}-\d{2}/.exec(String(answer.datetime)) ?? [];
  if (!(price > 0) || !on || answer.currency !== "USD") throw new LookupError("noPrice");
  return { price, on };
}

/** Only the search text, or the chosen ticker and its market, goes out. Never pay. */
export function sharePrices(key: string, from = TWELVE_DATA) {
  /** Going back to a search already made doesn't use another lookup. */
  const searches = new Map<string, Found[]>();

  async function ask(path: string, details: Record<string, string>): Promise<unknown> {
    let answer: unknown;
    let status: number;
    try {
      const response = await fetch(`${from}/${path}?${new URLSearchParams(details)}`, {
        headers: { Authorization: `apikey ${key}` },
        redirect: "error",
        signal: AbortSignal.timeout(LONGEST_WAIT),
      });
      status = response.status;
      answer = await response.json();
    } catch {
      throw new LookupError("failed");
    }
    const code = isDetails(answer) && answer.status === "error" ? Number(answer.code) : status;
    if (code === 429) throw new LookupError("limit");
    if (code === 401) throw new LookupError("key");
    // Not found, or not in the free plan.
    if (code === 403 || code === 404) throw new LookupError("noPrice");
    if (code !== 200) throw new LookupError("failed");
    return answer;
  }

  return {
    async search(text: string): Promise<Found[]> {
      const id = text.toLowerCase();
      const before = searches.get(id);
      if (before) return before;
      let found: Found[];
      try {
        found = companiesIn(
          await ask("symbol_search", { symbol: text, outputsize: "120", show_plan: "true" }),
        );
      } catch (error) {
        if (!(error instanceof LookupError) || error.problem !== "noPrice") throw error;
        found = [];
      }
      if (searches.size === MOST_KEPT) searches.clear();
      searches.set(id, found);
      return found;
    },
    latest: async (symbol: string, market: string): Promise<Latest> =>
      latestIn(await ask("quote", { symbol, mic_code: market })),
  };
}

const THIS_COMPUTER = ["127.0.0.1", "::1", "::ffff:127.0.0.1"];
/** Only this app, open on this computer. Not other devices on the network, or other sites open in the browser. */
export const isOurs = (request: IncomingMessage) =>
  request.method === "GET" &&
  THIS_COMPUTER.includes(request.socket.remoteAddress ?? "") &&
  request.headers["sec-fetch-site"] === "same-origin";

const TEXT = /^.{1,60}$/u;
const CODE = /^[\w.:/-]{1,20}$/;

/** Answers the page's lookups. Without a key it does nothing. */
export function sharePriceServer(key: string | undefined, from?: string): Plugin {
  return {
    name: "share-prices",
    apply: "serve",
    configureServer(server) {
      if (!key) return;
      const prices = sharePrices(key, from);
      const reply = (response: ServerResponse, status: number, body: unknown) => {
        response.writeHead(status, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        });
        response.end(JSON.stringify(body));
      };
      server.middlewares.use("/local/", async (request, response) => {
        if (!isOurs(request)) return reply(response, 403, { problem: "failed" });
        const { pathname, searchParams } = new URL(request.url ?? "", "http://localhost");
        const get = (name: string) => searchParams.get(name)?.trim() ?? "";
        try {
          if (pathname === "/companies" && TEXT.test(get("search")))
            return reply(response, 200, await prices.search(get("search")));
          if (pathname === "/price" && CODE.test(get("symbol")) && CODE.test(get("market")))
            return reply(response, 200, await prices.latest(get("symbol"), get("market")));
          reply(response, 400, { problem: "failed" });
        } catch (error) {
          reply(response, 502, {
            problem: error instanceof LookupError ? error.problem : "failed",
          });
        }
      });
    },
  };
}
