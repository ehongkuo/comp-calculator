import { createRemoteJWKSet, jwtVerify } from "jose";
import { type Answer, COMPANIES, findCompanies, latestClose, PRICE } from "./server";

export interface Bindings {
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  OWNER_EMAIL?: string;
  TWELVE_DATA_KEY?: string;
  ASSETS: { fetch(request: Request): Promise<Response> };
}

// Cache public signing keys only. The issuer comes from configuration, never the token.
let keys: { issuer: string; resolve: ReturnType<typeof createRemoteJWKSet> } | undefined;
async function isOwner(request: Request, env: Bindings) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  const domain = env.ACCESS_TEAM_DOMAIN;
  const audience = env.ACCESS_AUD?.trim();
  const owner = env.OWNER_EMAIL?.trim().toLowerCase();
  if (
    !token ||
    !owner ||
    !audience ||
    !domain ||
    !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(domain)
  )
    return false;

  const issuer = `https://${domain}`;
  if (keys?.issuer !== issuer)
    keys = { issuer, resolve: createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer)) };
  const { payload } = await jwtVerify(token, keys.resolve, {
    algorithms: ["RS256"],
    issuer,
    audience,
    requiredClaims: ["exp", "sub", "email"],
  });
  return (
    payload.type === "app" &&
    typeof payload.email === "string" &&
    payload.email.toLowerCase() === owner
  );
}

const failure = (status: number) =>
  Response.json({ trouble: "down" }, { status, headers: { "Cache-Control": "no-store" } });

// A browser or proxy may omit Content-Length. Bound the actual body either way.
async function readFields(request: Request): Promise<Record<string, unknown> | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(1024);
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.byteLength > bytes.length) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, size);
    size += value.byteLength;
  }
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const data = JSON.parse(decoder.decode(bytes.subarray(0, size)));
  return data && typeof data === "object" && !Array.isArray(data) ? data : null;
}

export async function lookup(
  request: Request,
  url: URL,
  key: string,
  service = { findCompanies, latestClose },
) {
  if (request.method !== "POST") return failure(405);
  if (request.headers.get("Origin") !== url.origin) return failure(403);
  const mediaType = request.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase();
  if (url.search || mediaType !== "application/json") return failure(400);
  const data = await readFields(request).catch(() => null);
  if (!data) return failure(400);
  const fields = Object.keys(data).length;
  const { search, symbol, mic } = data;
  let result: Answer;
  if (
    url.pathname === COMPANIES &&
    fields === 1 &&
    typeof search === "string" &&
    search.trim() &&
    search.length <= 100 &&
    !/\p{Cc}/u.test(search)
  ) {
    result = await service.findCompanies(search.trim(), key);
  } else if (
    url.pathname === PRICE &&
    fields === 2 &&
    typeof symbol === "string" &&
    /^[A-Z0-9./-]{1,24}$/i.test(symbol) &&
    typeof mic === "string" &&
    /^[A-Z0-9]{4}$/.test(mic)
  ) {
    result = await service.latestClose(symbol, mic, key);
  } else return failure(400);

  // Never relay provider diagnostics or an echoed credential.
  const body = JSON.stringify(result);
  if (body.includes(key)) return failure(502);
  return new Response(body, {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export default {
  async fetch(request: Request, env: Bindings): Promise<Response> {
    const url = new URL(request.url);
    if (url.protocol !== "https:" || !(await isOwner(request, env).catch(() => false)))
      return failure(403);
    try {
      if (url.pathname === COMPANIES || url.pathname === PRICE) {
        const key = env.TWELVE_DATA_KEY?.trim();
        if (!key) return failure(503);
        return await lookup(request, url, key);
      }
      if (url.pathname.startsWith("/local/")) return failure(404);
      if (request.method !== "GET" && request.method !== "HEAD") return failure(405);
      const asset = await env.ASSETS.fetch(request);
      const response = new Response(asset.body, asset);
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    } catch {
      return failure(502);
    }
  },
};
