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

function post(bindings: DeviceBindings, path = PRICE, data: unknown = quote, from = origin) {
  return worker.fetch(
    new Request(origin + path, {
      method: "POST",
      headers: { Origin: from, "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),
    bindings,
  );
}

test("the calculator and old setup link serve the same page without cookies", async () => {
  for (const path of ["/", "/?pair"]) {
    const page = await worker.fetch(new Request(origin + path), env);
    expect(page.status).toBe(200);
    expect(page.headers.has("Set-Cookie")).toBe(false);
    expect(await page.text()).toBe("<html><head></head></html>");
  }
  expect(provider).not.toHaveBeenCalled();
});

test("invalid requests and missing runtime bindings never reach the provider", async () => {
  expect((await post(env, PRICE, quote, "https://other.example")).status).toBe(403);
  expect((await post(env, PRICE, { ...quote, salary: 100000 })).status).toBe(400);
  expect((await post({ ...env, TWELVE_DATA_KEY: "" })).status).toBe(503);
  const withoutLimit = { ...env };
  delete withoutLimit.LOOKUP_LIMIT;
  expect((await post(withoutLimit)).status).toBe(503);
  expect((await post(env, "/local/other")).status).toBe(404);
  expect((await worker.fetch(new Request("https://preview.example/"), env)).status).toBe(404);
  expect(open).not.toHaveBeenCalled();
  expect(provider).not.toHaveBeenCalled();
  expect(limit).not.toHaveBeenCalled();
});

test("visitors share a cached close only for the same listing", async () => {
  provider.mockImplementation(async () => Response.json(close));
  for (const symbol of ["EXMP", "exmp"]) {
    const reply = await post(env, PRICE, { ...quote, symbol });
    expect(await reply.json()).toEqual({ price: 80, date: close.datetime });
    expect(reply.headers.get("Cache-Control")).toBe("no-store");
  }
  expect(provider).toHaveBeenCalledTimes(1);
  expect(limit).toHaveBeenCalledTimes(1);
  const [cached] = cache.values();
  expect(cached?.headers.get("Cache-Control")).toBe("max-age=86400");
  expect((await post(env, "/local/cached-close")).status).toBe(404);
  await post(env, PRICE, { ...quote, mic: "XNYS" });
  expect(provider).toHaveBeenCalledTimes(2);
});

test("search and price share a budget and failures never enter the cache", async () => {
  limit.mockResolvedValueOnce({ success: false }).mockResolvedValueOnce({ success: false });
  expect(await (await post(env, COMPANIES, { search: "Example" })).json()).toEqual({
    trouble: "limit",
  });
  expect(await (await post(env)).json()).toEqual({ trouble: "limit" });
  expect(provider).not.toHaveBeenCalled();
  provider.mockResolvedValueOnce(Response.json({ status: "error", code: 429 }));
  expect(await (await post(env)).json()).toEqual({ trouble: "limit" });
  provider.mockResolvedValueOnce(Response.json({ data: [] }));
  expect(await (await post(env, COMPANIES, { search: "Example" })).json()).toEqual({
    companies: [],
  });
  expect(cache.size).toBe(0);
  expect(limit).toHaveBeenCalledTimes(4);
  expect(limit).toHaveBeenCalledWith({ key: "provider" });
});
