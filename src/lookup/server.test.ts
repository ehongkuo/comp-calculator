import { afterEach, describe, expect, test, vi } from "vitest";
import config from "../../vite.config";
import { answer, COMPANIES, isLocalLookup, PRICE } from "./server";

// Every company and price here is made up. Each reply is shaped like a real one from Twelve Data, seen January 1, 2027.

test("only same-origin GET requests from this computer can use the key", () => {
  for (const address of ["127.0.0.1", "::1", "::ffff:127.0.0.1"]) {
    expect(isLocalLookup("GET", address, "same-origin")).toBe(true);
  }
  for (const address of ["192.0.2.1", "::ffff:192.0.2.1", undefined]) {
    expect(isLocalLookup("GET", address, "same-origin")).toBe(false);
  }
  expect(isLocalLookup("POST", "::1", "same-origin")).toBe(false);
  expect(isLocalLookup("GET", "::1")).toBe(false);
  expect(isLocalLookup("GET", "::1", "cross-site")).toBe(false);
});

const KEY = "made-up-key";
const SEARCH = `${COMPANIES}?search=example`;
const CLOSE = `${PRICE}?symbol=EXMP&mic=XNGS`;

const company = (changes = {}) => ({
  symbol: "EXMP",
  instrument_name: "Example Corp",
  exchange: "NASDAQ",
  mic_code: "XNGS",
  exchange_timezone: "America/New_York",
  instrument_type: "Common Stock",
  country: "United States",
  currency: "USD",
  ...changes,
});
const close = (changes = {}) => ({
  symbol: "EXMP",
  exchange: "NASDAQ",
  mic_code: "XNGS",
  currency: "USD",
  datetime: "2026-12-31",
  close: "50.24900",
  ...changes,
});
/** Stands in for Twelve Data, and notes what it was sent. */
const service = (body: unknown, status = 200) => {
  const sent: { url: URL; headers: Headers }[] = [];
  const get: typeof fetch = async (url, init) => {
    sent.push({ url: new URL(String(url)), headers: new Headers(init?.headers) });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  };
  return { get, sent };
};

describe("finding a company", () => {
  test("sends only the search, with the key kept out of the address", async () => {
    const { get, sent } = service({ data: [company()], status: "ok" });
    expect(await answer(`${COMPANIES}?search=%20example%20&salary=180000`, KEY, get)).toEqual({
      companies: [{ symbol: "EXMP", name: "Example Corp", exchange: "NASDAQ", mic: "XNGS" }],
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url.href).toBe(
      "https://api.twelvedata.com/symbol_search?symbol=example&outputsize=120",
    );
    expect(sent[0]?.headers.get("Authorization")).toBe(`apikey ${KEY}`);
  });

  test("offers only shares in dollars, six at most", async () => {
    const others = [
      company({ currency: "EUR" }),
      company({ instrument_type: "ETF" }),
      company({ instrument_name: "" }),
      null,
    ];
    const many = Array.from({ length: 9 }, (_, i) => company({ symbol: `EX${i}` }));
    const found = await answer(SEARCH, KEY, service({ data: [...others, ...many] }).get);
    expect(found).toMatchObject({
      companies: ["EX0", "EX1", "EX2", "EX3", "EX4", "EX5"].map((symbol) => ({ symbol })),
    });
  });

  test("leaves out parts of a share sold abroad, and lists each share once", async () => {
    const data = [
      company({ symbol: "EXMPD", exchange: "BCBA", mic_code: "XBUE", country: "Argentina" }),
      company(),
      company({ exchange: "IEX", mic_code: "IEXG" }),
      company({ symbol: "EXMPB" }),
      company({ exchange: "BVS", mic_code: "XSGO", country: "Chile" }),
    ];
    expect(await answer(SEARCH, KEY, service({ data }).get)).toMatchObject({
      companies: [
        { symbol: "EXMP", mic: "XNGS" },
        { symbol: "EXMPB", mic: "XNGS" },
      ],
    });
  });

  test("finding none isn't a problem", async () => {
    for (const reply of [service({ data: [] }), service({ status: "error", code: 404 }, 404)])
      expect(await answer(SEARCH, KEY, reply.get)).toEqual({ companies: [] });
  });
});

describe("the latest price", () => {
  test("comes to the cent, with its day", async () => {
    const { get, sent } = service(close());
    expect(await answer(CLOSE, KEY, get)).toEqual({ price: 50.25, date: "2026-12-31" });
    expect(sent[0]?.url.href).toBe("https://api.twelvedata.com/eod?symbol=EXMP&mic_code=XNGS");
  });

  test.each([
    ["another currency", { currency: "GBp" }],
    ["no currency", { currency: undefined }],
    ["no price", { close: null }],
    ["under a cent", { close: "0.001" }],
    ["no day", { datetime: "" }],
  ])("isn't used with %s", async (_, changes) => {
    expect(await answer(CLOSE, KEY, service(close(changes)).get)).toEqual({ trouble: "none" });
  });
});

test.each([
  ["limit", 429],
  ["key", 401],
  ["key", 403],
  ["none", 404],
  ["down", 500],
])("says what went wrong: %s for %i, in the reply or inside it", async (trouble, code) => {
  const body = { code, message: "Something", status: "error" };
  expect(await answer(CLOSE, KEY, service(body, code).get)).toEqual({ trouble });
  expect(await answer(CLOSE, KEY, service(body).get)).toEqual({ trouble });
});

test("no connection, or a page that isn't data, is a lookup that didn't work", async () => {
  const offline = () => Promise.reject(new TypeError("fetch failed"));
  expect(await answer(SEARCH, KEY, offline)).toEqual({ trouble: "down" });
  expect(await answer(SEARCH, KEY, service("<html>").get)).toEqual({ trouble: "down" });
});

test("nothing is sent for a blank search or any other address", async () => {
  const { get, sent } = service({});
  expect(await answer(`${COMPANIES}?search=%20`, KEY, get)).toEqual({ trouble: "none" });
  expect(await answer(`${PRICE}?symbol=EXMP`, KEY, get)).toEqual({ trouble: "none" });
  expect(await answer("/local/other?search=example", KEY, get)).toBeNull();
  expect(sent).toEqual([]);
});

describe("when it's there", () => {
  afterEach(() => vi.unstubAllEnvs());
  const isOn = (env: { command: "build" | "serve"; mode: string; isPreview?: boolean }) => {
    const { define, plugins } = config(env);
    const hasServer = JSON.stringify(plugins).includes("price-lookup");
    expect(define?.["import.meta.env.PRICE_LOOKUP"]).toBe(String(hasServer));
    expect(JSON.stringify(define)).not.toContain(KEY);
    return hasServer;
  };

  test("only `npm run dev` with a key has it, never a build or a preview of one", () => {
    vi.stubEnv("TWELVE_DATA_KEY", KEY);
    expect(isOn({ command: "serve", mode: "development" })).toBe(true);
    expect(isOn({ command: "serve", mode: "production", isPreview: true })).toBe(false);
    expect(isOn({ command: "build", mode: "production" })).toBe(false);
    expect(isOn({ command: "build", mode: "development" })).toBe(false);
    vi.stubEnv("TWELVE_DATA_KEY", "");
    expect(isOn({ command: "serve", mode: "development" })).toBe(false);
  });
});
