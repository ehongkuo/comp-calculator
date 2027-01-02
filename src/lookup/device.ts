import { type Answer, COMPANIES, findCompanies, latestClose, PRICE } from "./server";
import { type Bindings, lookup } from "./worker";

const origin = "https://comp-calculator.sidequestapps.workers.dev";
const noStore = { "Cache-Control": "private, no-store" };

export interface DeviceBindings extends Pick<Bindings, "ASSETS" | "TWELVE_DATA_KEY"> {
  LOOKUP_LIMIT?: { limit(input: { key: string }): Promise<{ success: boolean }> };
}

// Only successful normalized closes enter a named edge cache. Search text is never cached.
function prices(env: DeviceBindings) {
  async function allowed() {
    return (await env.LOOKUP_LIMIT?.limit({ key: "provider" }))?.success === true;
  }
  return {
    async findCompanies(search: string, key: string): Promise<Answer> {
      return (await allowed()) ? findCompanies(search, key) : { trouble: "limit" };
    },
    async latestClose(symbol: string, mic: string, key: string): Promise<Answer> {
      const id = new URLSearchParams({ symbol: symbol.toUpperCase(), mic });
      const address = `${origin}/local/cached-close?${id}`;
      const cache = await caches.open("closing-prices-v1").catch(() => null);
      const hit = await cache?.match(address).catch(() => null);
      if (hit) return (await hit.json()) as Answer;
      if (!(await allowed())) return { trouble: "limit" };
      const result = await latestClose(symbol, mic, key);
      if ("price" in result && cache) {
        const saved = Response.json(result, { headers: { "Cache-Control": "max-age=86400" } });
        await cache.put(address, saved).catch(() => undefined);
      }
      return result;
    },
  };
}

const unavailable = (status: number) =>
  Response.json({ trouble: "down" }, { status, headers: noStore });

export default {
  async fetch(request: Request, env: DeviceBindings): Promise<Response> {
    const url = new URL(request.url);
    if (url.origin !== origin) return unavailable(404);
    try {
      if (url.pathname.startsWith("/local/")) {
        if (url.pathname !== COMPANIES && url.pathname !== PRICE) return unavailable(404);
        const key = env.TWELVE_DATA_KEY?.trim();
        if (!key || !env.LOOKUP_LIMIT) return unavailable(503);
        return await lookup(request, url, key, prices(env));
      }
      if (request.method !== "GET" && request.method !== "HEAD") return unavailable(405);
      return await env.ASSETS.fetch(request);
    } catch {
      return unavailable(502);
    }
  },
};
