import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import config from "../../vite.config";
import live from "./live";
import { COMPANIES, PRICE } from "./server";
import worker, { type Bindings } from "./worker";

const origin = "https://private.example";
const team = "example.cloudflareaccess.com";
const issuer = `https://${team}`;
const env = {
  ACCESS_TEAM_DOMAIN: team,
  ACCESS_AUD: "private-app",
  OWNER_EMAIL: "owner@example.com",
  TWELVE_DATA_KEY: "mock-provider-credential",
  ASSETS: { fetch: vi.fn(async () => new Response("private page")) },
};
const pair = await generateKeyPair("RS256");
const jwk = await exportJWK(pair.publicKey);
const sign = (claims = {}, key = pair.privateKey) =>
  new SignJWT({
    iss: issuer,
    aud: [env.ACCESS_AUD],
    email: env.OWNER_EMAIL,
    type: "app",
    sub: "example",
    exp: Math.floor(Date.now() / 1000) + 300,
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256", kid: "example" })
    .sign(key);
const owner = await sign();
const provider = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    if (String(url) === `${issuer}/cdn-cgi/access/certs`)
      return Response.json({ keys: [{ ...jwk, kid: "example" }] });
    return provider(url, init);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function request(path: string, token: string, body?: unknown, from = origin) {
  const headers = new Headers({ "Cf-Access-Authenticated-User-Email": env.OWNER_EMAIL });
  if (token) headers.set("Cf-Access-Jwt-Assertion", token);
  if (body === undefined) return new Request(origin + path, { headers });
  const json = JSON.stringify(body);
  headers.set("Origin", from);
  headers.set("Content-Type", "application/json");
  headers.set("Content-Length", String(new TextEncoder().encode(json).length));
  return new Request(origin + path, { method: "POST", body: json, headers });
}
const search = { search: "Example" };
const quote = { symbol: "EXMP", mic: "XNAS" };

test("only the private build includes the UI, without starting the dev plugin", () => {
  const result = config({ command: "build", mode: "private" });
  expect(result.define?.["import.meta.env.PRICE_LOOKUP"]).toBe("true");
  expect(result.build?.outDir).toBe("dist-private");
  expect(JSON.stringify(result.plugins)).not.toContain("price-lookup");
  expect(config({ command: "build", mode: "production" }).build?.outDir).toBe("dist");
});

test("the live root requires the owner and previews cannot serve the private app", async () => {
  const root = "https://comp-calculator.sidequestapps.workers.dev";
  const preview = "https://example-comp-calculator.sidequestapps.workers.dev";
  const headers = { "Cf-Access-Jwt-Assertion": owner };
  for (const path of ["/", "/assets/app.js", COMPANIES, PRICE]) {
    expect((await live.fetch(new Request(root + path), env)).status).toBe(403);
    expect((await live.fetch(new Request(preview + path, { headers }), env)).status).toBe(404);
  }
  expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  expect(provider).not.toHaveBeenCalled();

  const page = await live.fetch(new Request(root, { headers }), env);
  expect(await page.text()).toBe("private page");
  provider.mockResolvedValueOnce(Response.json({ data: [] }));
  const req = new Request(root + COMPANIES, {
    method: "POST",
    headers: { ...headers, Origin: root, "Content-Type": "application/json" },
    body: JSON.stringify(search),
  });
  expect(await (await live.fetch(req, env)).json()).toEqual({ companies: [] });
  expect(provider).toHaveBeenCalledTimes(1);
});

test("an email header alone, forged tokens and other identities cannot reach assets or prices", async () => {
  const other = await generateKeyPair("RS256");
  for (const token of [
    "",
    "invalid",
    await sign({}, other.privateKey),
    await sign({ exp: 1 }),
    await sign({ exp: undefined }),
    await sign({ nbf: 4102444800 }),
    await sign({ iss: "https://other.example" }),
    await sign({ aud: "other" }),
    await sign({ email: "other@example.com" }),
    await sign({ type: "service" }),
  ]) {
    for (const req of [
      request("/", token),
      request(COMPANIES, token, search),
      request(PRICE, token, quote),
    ])
      expect((await worker.fetch(req, env)).status).toBe(403);
  }
  expect(provider).not.toHaveBeenCalled();
  expect(env.ASSETS.fetch).not.toHaveBeenCalled();
});

test("missing settings and unavailable signing keys fail closed", async () => {
  for (const name of ["ACCESS_TEAM_DOMAIN", "ACCESS_AUD", "OWNER_EMAIL", "TWELVE_DATA_KEY"]) {
    const bindings: Bindings = { ...env, [name]: "" };
    const response = await worker.fetch(request(PRICE, owner, quote), bindings);
    expect(response.status).toBe(name === "TWELVE_DATA_KEY" ? 503 : 403);
  }
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  expect(
    (
      await worker.fetch(request("/", owner), {
        ...env,
        ACCESS_TEAM_DOMAIN: "offline.cloudflareaccess.com",
      })
    ).status,
  ).toBe(403);
  expect(provider).not.toHaveBeenCalled();
});

test("the signed-in owner can load private assets without a provider request", async () => {
  const page = await worker.fetch(request("/", owner), env);
  expect(await page.text()).toBe("private page");
  expect(page.headers.get("Cache-Control")).toContain("no-store");
  expect(provider).not.toHaveBeenCalled();
});

test("only the two same-origin POST shapes can use the provider", async () => {
  for (const req of [
    request(PRICE, owner),
    request(PRICE, owner, quote, "https://elsewhere.example"),
    request(COMPANIES, owner, { ...search, salary: 100000 }),
    request(PRICE, owner, { ...quote, mic: "" }),
    request(PRICE, owner, { ...quote, symbol: "A,B" }),
    request(COMPANIES, owner, { search: " ".repeat(1050) }),
    request(`${PRICE}?extra=1`, owner, quote),
    request("/local/other", owner, search),
  ]) {
    expect((await worker.fetch(req, env)).ok).toBe(false);
  }
  expect(provider).not.toHaveBeenCalled();
});

test("without Content-Length the byte limit still applies and search works", async () => {
  provider.mockResolvedValueOnce(Response.json({ data: [] }));
  const oversized = request(COMPANIES, owner, search);
  const padded = new Request(oversized.url, {
    method: "POST",
    headers: oversized.headers,
    body: " ".repeat(1024) + JSON.stringify(search),
  });
  padded.headers.delete("Content-Length");
  expect((await worker.fetch(padded, env)).status).toBe(400);
  expect(provider).not.toHaveBeenCalled();

  const normal = request(COMPANIES, owner, search);
  normal.headers.delete("Content-Length");
  expect(await (await worker.fetch(normal, env)).json()).toEqual({ companies: [] });
  expect(provider).toHaveBeenCalledTimes(1);
});

test("search and closing price use a server-only header and return whitelisted data", async () => {
  provider
    .mockResolvedValueOnce(
      Response.json({
        data: [
          {
            symbol: "EXMP",
            mic_code: "XNAS",
            instrument_name: "Example Corp",
            exchange: "NASDAQ",
            instrument_type: "Common Stock",
            country: "United States",
            currency: "USD",
            extra: env.TWELVE_DATA_KEY,
          },
        ],
      }),
    )
    .mockResolvedValueOnce(
      Response.json({ close: "80.004", datetime: "2026-12-31", currency: "USD" }),
    );
  const list = await worker.fetch(request(COMPANIES, owner, search), env);
  expect(await list.json()).toEqual({
    companies: [{ ...quote, name: "Example Corp", exchange: "NASDAQ" }],
  });
  const price = await worker.fetch(request(PRICE, owner, quote), env);
  expect(await price.json()).toEqual({ price: 80, date: "2026-12-31" });
  expect(price.headers.get("Cache-Control")).toBe("no-store");
  expect(provider.mock.calls.map(([url]) => url)).toEqual([
    "https://api.twelvedata.com/symbol_search?symbol=Example&outputsize=120",
    "https://api.twelvedata.com/eod?symbol=EXMP&mic_code=XNAS",
  ]);
  for (const [, init] of provider.mock.calls) {
    expect(init?.headers).toEqual({ Authorization: `apikey ${env.TWELVE_DATA_KEY}` });
    expect(init?.redirect).toBe("error");
  }
});

test("network errors and provider messages never reach the browser", async () => {
  provider
    .mockRejectedValueOnce(new Error(env.TWELVE_DATA_KEY))
    .mockResolvedValueOnce(
      Response.json({ status: "error", code: 429, message: env.TWELVE_DATA_KEY }),
    );
  for (const trouble of ["down", "limit"]) {
    const reply = await worker.fetch(request(PRICE, owner, quote), env);
    expect(await reply.json()).toEqual({ trouble });
  }
});
