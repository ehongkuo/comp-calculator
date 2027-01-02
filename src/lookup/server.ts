import type { Plugin } from "vite";

// Shared by the private Worker and local development. Only route names and types are used by the UI.

/** A company whose shares trade in the US, in dollars. */
export type Company = { symbol: string; name: string; exchange: string; mic: string };
/** What a share closed at, and the day it did: "2026-12-31". */
export type Close = { price: number; date: string };
/**
 * Why there's no answer:
 * - limit: the free plan's lookups are used up, for this minute or for today
 * - key: Twelve Data didn't accept the key, or the plan doesn't cover this
 * - none: it has nothing for this company
 * - down: anything else, such as no connection
 */
export type Trouble = "limit" | "key" | "none" | "down";
export type Answer = { companies: Company[] } | Close | { trouble: Trouble };

export const COMPANIES = "/local/companies";
export const PRICE = "/local/price";
const SERVICE = "https://api.twelvedata.com";
const MOST_MATCHES = 6;
/** What someone can be paid in. The rest are funds, bonds, currencies and the like. */
const SHARES = new Set([
  "American Depositary Receipt",
  "Common Stock",
  "Depositary Receipt",
  "Limited Partnership",
  "REIT",
]);

type Details = Record<string, unknown>;
const isDetails = (x: unknown): x is Details => typeof x === "object" && x !== null;
const text = (x: unknown) => (typeof x === "string" ? x.trim() : "");

const TROUBLE: Record<number, Trouble> = { 401: "key", 403: "key", 404: "none", 429: "limit" };

/** Asks Twelve Data. All it's sent is what's in `query`, and the key. */
async function ask(
  path: string,
  query: Record<string, string>,
  key: string,
  get: typeof fetch,
): Promise<{ body: Details } | { trouble: Trouble }> {
  const address = `${SERVICE}${path}?${new URLSearchParams(query)}`;
  const reply = await get(address, {
    redirect: "error",
    headers: { Authorization: `apikey ${key}` },
    signal: AbortSignal.timeout(10_000),
  });
  const body: unknown = await reply.json().catch(() => null);
  // A mistake can come as a 200 with its code inside.
  const code = isDetails(body) && body.status === "error" ? Number(body.code) : reply.status;
  if (code !== 200 || !isDetails(body)) return { trouble: TROUBLE[code] ?? "down" };
  return { body };
}

/**
 * Only what trades in the US. Elsewhere, something priced in dollars can be a small part of a share, such as Argentina's
 * CEDEARs, or even a bond listed as a stock.
 */
function readCompany(x: unknown): Company[] {
  if (!isDetails(x) || x.country !== "United States" || x.currency !== "USD") return [];
  if (!SHARES.has(text(x.instrument_type))) return [];
  const company = {
    symbol: text(x.symbol),
    name: text(x.instrument_name),
    exchange: text(x.exchange),
    mic: text(x.mic_code),
  };
  return Object.values(company).every(Boolean) ? [company] : [];
}

export async function findCompanies(
  search: string,
  key: string,
  get: typeof fetch = fetch,
): Promise<Answer> {
  const reply = await ask("/symbol_search", { symbol: search, outputsize: "120" }, key, get);
  if ("trouble" in reply) return reply.trouble === "none" ? { companies: [] } : reply;
  const { data } = reply.body;
  if (!Array.isArray(data)) return { trouble: "down" };
  // The same share is listed again for each place it trades, with its own exchange first.
  const companies = data
    .flatMap(readCompany)
    .filter(({ symbol }, i, all) => all.findIndex((other) => other.symbol === symbol) === i);
  return { companies: companies.slice(0, MOST_MATCHES) };
}

export async function latestClose(
  symbol: string,
  mic: string,
  key: string,
  get: typeof fetch = fetch,
): Promise<Answer> {
  const reply = await ask("/eod", { symbol, mic_code: mic }, key, get);
  if ("trouble" in reply) return reply;
  const { close, currency, datetime } = reply.body;
  const price = Math.round(Number(close) * 100) / 100;
  const date = text(datetime).slice(0, 10);
  const isUsable =
    price > 0 &&
    Number.isFinite(price) &&
    Number.isFinite(Date.parse(date)) &&
    /^\d{4}-\d\d-\d\d$/.test(date);
  // Another currency would be read as dollars.
  return currency === "USD" && isUsable ? { price, date } : { trouble: "none" };
}

/** Answers the page's two questions. Anything else isn't for us. */
export async function answer(
  address: string,
  key: string,
  get?: typeof fetch,
): Promise<Answer | null> {
  const { pathname, searchParams } = new URL(address, "http://localhost");
  const asked = (name: string) => (searchParams.get(name) ?? "").trim().slice(0, 100);
  const isCompanies = pathname === COMPANIES;
  if (!isCompanies && pathname !== PRICE) return null;
  const [first, mic] = [asked(isCompanies ? "search" : "symbol"), asked("mic")];
  if (!first || (!isCompanies && !mic)) return { trouble: "none" };
  try {
    return await (isCompanies ? findCompanies(first, key, get) : latestClose(first, mic, key, get));
  } catch {
    return { trouble: "down" };
  }
}

// Even when Vite is shared on the network, only this computer can use the key.
export function isLocalLookup(method?: string, address?: string, site?: string | string[]) {
  return (
    method === "GET" &&
    site === "same-origin" &&
    (address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1")
  );
}

/** Adds the lookup to `npm run dev`. */
export const priceLookup = (key: string): Plugin => ({
  name: "price-lookup",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use(async (request, response, next) => {
      const path = request.url ?? "";
      if (!path.startsWith("/local/")) return next();
      // Another site open in the same browser can't use up the lookups.
      const from = request.headers["sec-fetch-site"];
      const found = isLocalLookup(request.method, request.socket.remoteAddress, from)
        ? await answer(path, key)
        : null;
      response.statusCode = found ? 200 : 404;
      response.setHeader("Content-Type", "application/json");
      response.setHeader("Cache-Control", "no-store");
      response.end(JSON.stringify(found));
    });
  },
});
