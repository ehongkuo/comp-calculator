import { type Answer, COMPANIES, findCompanies, latestClose, PRICE } from "./server";
import { type Bindings, lookup } from "./worker";

const origin = "https://comp-calculator.sidequestapps.workers.dev";
const cookie = "__Host-lookup";
const noStore = { "Cache-Control": "private, no-store" };

export interface DeviceBindings extends Pick<Bindings, "ASSETS" | "TWELVE_DATA_KEY"> {
  LOOKUP_DEVICE_SHA256?: string;
  LOOKUP_LIMIT?: { limit(input: { key: string }): Promise<{ success: boolean }> };
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function fingerprint(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return hex(new Uint8Array(digest));
}

function device(request: Request) {
  const fields = request.headers.get("Cookie")?.split(";") ?? [];
  const value = fields
    .find((s) => s.trim().startsWith(`${cookie}=`))
    ?.trim()
    .slice(cookie.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : null;
}

// Anyone can request a browser ID. Only the owner can approve its hash in Cloudflare.
async function pair(request: Request, env: DeviceBindings) {
  const token = device(request) ?? hex(crypto.getRandomValues(new Uint8Array(32)));
  const code = await fingerprint(token);
  const approved = code === env.LOOKUP_DEVICE_SHA256?.trim();
  let message =
    "Save this browser’s code as LOOKUP_DEVICE_SHA256 in Cloudflare, then reload this page.";
  if (approved) {
    if (!env.TWELVE_DATA_KEY?.trim())
      message = "Browser approved. Add the TWELVE_DATA_KEY runtime secret in Cloudflare.";
    else if (!env.LOOKUP_LIMIT)
      message = "Browser approved. Redeploy the device Worker with the LOOKUP_LIMIT binding.";
    else
      message =
        "Browser approved. Return to the calculator and choose Add stock → Shares → Look up the price.";
  }
  return new Response(`${message}\n\nBrowser code (keep private)\n${code}\n`, {
    headers: {
      ...noStore,
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Set-Cookie": `${cookie}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`,
    },
  });
}

async function authorized(request: Request, env: DeviceBindings) {
  const token = device(request);
  const expected = env.LOOKUP_DEVICE_SHA256?.trim();
  return !!token && !!expected && (await fingerprint(token)) === expected;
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
        if (!(await authorized(request, env))) return unavailable(403);
        const key = env.TWELVE_DATA_KEY?.trim();
        if (!key || !env.LOOKUP_LIMIT) return unavailable(503);
        return await lookup(request, url, key, prices(env));
      }
      if (request.method !== "GET" && request.method !== "HEAD") return unavailable(405);
      if (url.pathname !== "/") return env.ASSETS.fetch(request);
      if (url.search === "?pair" && request.method === "GET") return await pair(request, env);

      // Only the UI depends on this marker. Both API calls independently check the cookie.
      const page = await env.ASSETS.fetch(new Request(origin));
      const html = await page.text();
      const paired =
        env.TWELVE_DATA_KEY?.trim() && env.LOOKUP_LIMIT && (await authorized(request, env));
      const marker = paired ? "paired" : device(request) ? "lookup-setup" : null;
      const content = marker ? html.replace("<head>", `<head><meta name="${marker}">`) : html;
      return new Response(request.method === "HEAD" ? null : content, {
        status: page.status,
        headers: { ...noStore, "Content-Type": "text/html; charset=utf-8" },
      });
    } catch {
      return unavailable(502);
    }
  },
};
