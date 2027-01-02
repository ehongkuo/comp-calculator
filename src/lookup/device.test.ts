import { afterEach, beforeEach, expect, test, vi } from "vitest";
import worker, { type DeviceBindings } from "./device";
import { COMPANIES, PRICE } from "./server";

const origin = "https://comp-calculator.sidequestapps.workers.dev";
const provider = vi.fn<typeof fetch>();
const limit = vi.fn(async () => ({ success: true }));
const cache = new Map<string, Response>();
const open = vi.fn(async () => ({
  match: async (url: string) => cache.get(url)?.clone(),
  put: async (url: string, response: Response) => cache.set(url, response),
}));
const env: DeviceBindings = {
  TWELVE_DATA_KEY: "mock-credential",
  LOOKUP_LIMIT: { limit },
  ASSETS: { fetch: async () => new Response("<html><head></head></html>") },
};
const quote = { symbol: "EXMP", mic: "XNAS" };
const close = { close: "80.00", currency: "USD", datetime: "2026-12-31" };

beforeEach(() => {
  vi.stubGlobal("fetch", provider);
  vi.stubGlobal("caches", { open });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  cache.clear();
});

const visit = (cookie: string, bindings: DeviceBindings, path = "/") =>
  worker.fetch(new Request(origin + path, { headers: { cookie } }), bindings);

async function pair() {
  const response = await visit("", env, "/?pair");
  const header = response.headers.get("Set-Cookie") ?? "";
  const cookie = header.split(";")[0] ?? "";
  const text = await response.text();
  const hash = text.match(/[a-f0-9]{64}/)?.[0] ?? "";
  expect(hash).toHaveLength(64);
  expect(header).toContain("HttpOnly");
  expect(header).toContain("Secure");
  expect(header).toContain("SameSite=Lax");
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(text).not.toContain(cookie.slice(cookie.indexOf("=") + 1));
  return { cookie, bindings: { ...env, LOOKUP_DEVICE_SHA256: hash } };
}

function post(
  cookie: string,
  bindings: DeviceBindings,
  path = PRICE,
  data: unknown = quote,
  from = origin,
) {
  return worker.fetch(
    new Request(origin + path, {
      method: "POST",
      headers: { cookie, Origin: from, "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),
    bindings,
  );
}

test("anyone can calculate but only a browser approved in Cloudflare can use lookup", async () => {
  const { cookie, bindings } = await pair();
  const stranger = await pair();
  const page = await visit("", bindings);
  expect(page.status).toBe(200);
  expect(page.headers.has("Set-Cookie")).toBe(false);
  expect(await page.text()).not.toContain("paired");
  const approved = await visit(cookie, bindings);
  expect(await approved.text()).toContain('<meta name="paired">');
  expect(approved.headers.get("Cache-Control")).toContain("no-store");
  expect(await (await visit(cookie, bindings, "/?pair")).text()).toContain(
    bindings.LOOKUP_DEVICE_SHA256,
  );
  for (const value of ["", stranger.cookie, `__Host-lookup=${bindings.LOOKUP_DEVICE_SHA256}`]) {
    expect((await post(value, bindings)).status).toBe(403);
    expect((await post(value, bindings, COMPANIES, { search: "Example" })).status).toBe(403);
  }
  expect((await post(cookie, env)).status).toBe(403);
  expect((await post(cookie, bindings, PRICE, quote, "https://other.example")).status).toBe(403);
  expect((await post(cookie, bindings, PRICE, { ...quote, salary: 100000 })).status).toBe(400);
  expect((await post(cookie, { ...bindings, TWELVE_DATA_KEY: "" })).status).toBe(503);
  expect((await worker.fetch(new Request("https://preview.example/?pair"), bindings)).status).toBe(
    404,
  );
  expect(open).not.toHaveBeenCalled();
  expect(provider).not.toHaveBeenCalled();
  expect(limit).not.toHaveBeenCalled();
});

test("pairing explains missing bindings only to the approved browser without using credits", async () => {
  const { cookie, bindings } = await pair();
  const status = async (config: DeviceBindings) => (await visit(cookie, config, "/?pair")).text();
  expect(await status(env)).toContain("Save this browser");
  expect(await status({ ...bindings, TWELVE_DATA_KEY: " " })).toContain("TWELVE_DATA_KEY");
  const withoutLimit = { ...bindings };
  delete withoutLimit.LOOKUP_LIMIT;
  expect(await status(withoutLimit)).toContain("LOOKUP_LIMIT");
  const page = await (await visit(cookie, withoutLimit)).text();
  expect(page).not.toContain("paired");
  expect(page).toContain("lookup-setup");
  expect(await (await visit(cookie, env)).text()).toContain("lookup-setup");
  expect(await (await visit("", bindings)).text()).not.toContain("lookup-setup");
  const ready = await status(bindings);
  expect(ready).toContain("Look up the price");
  expect(ready).not.toContain("mock-credential");
  expect(provider).not.toHaveBeenCalled();
  expect(limit).not.toHaveBeenCalled();
});

test("a successful close is reused only after authorization and only for the same listing", async () => {
  const { cookie, bindings } = await pair();
  provider.mockImplementation(async () => Response.json(close));
  for (const symbol of ["EXMP", "exmp"]) {
    const reply = await post(cookie, bindings, PRICE, { ...quote, symbol });
    expect(await reply.json()).toEqual({ price: 80, date: close.datetime });
    expect(reply.headers.get("Cache-Control")).toBe("no-store");
  }
  expect(provider).toHaveBeenCalledTimes(1);
  expect(limit).toHaveBeenCalledTimes(1);
  const [cached] = cache.values();
  expect(cached?.headers.get("Cache-Control")).toBe("max-age=86400");
  expect((await post(cookie, env)).status).toBe(403);
  expect((await post(cookie, bindings, "/local/cached-close")).status).toBe(404);
  await post(cookie, bindings, PRICE, { ...quote, mic: "XNYS" });
  expect(provider).toHaveBeenCalledTimes(2);
});

test("search and price share a budget and failures never enter the cache", async () => {
  const { cookie, bindings } = await pair();
  limit.mockResolvedValueOnce({ success: false }).mockResolvedValueOnce({ success: false });
  expect(await (await post(cookie, bindings, COMPANIES, { search: "Example" })).json()).toEqual({
    trouble: "limit",
  });
  expect(await (await post(cookie, bindings)).json()).toEqual({ trouble: "limit" });
  expect(provider).not.toHaveBeenCalled();
  provider.mockResolvedValueOnce(Response.json({ status: "error", code: 429 }));
  expect(await (await post(cookie, bindings)).json()).toEqual({ trouble: "limit" });
  provider.mockResolvedValueOnce(Response.json({ data: [] }));
  expect(await (await post(cookie, bindings, COMPANIES, { search: "Example" })).json()).toEqual({
    companies: [],
  });
  expect(cache.size).toBe(0);
  expect(limit).toHaveBeenCalledTimes(4);
  expect(limit).toHaveBeenCalledWith({ key: "provider" });
});
