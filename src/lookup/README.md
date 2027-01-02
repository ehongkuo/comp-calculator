# Looking up a share price

Fills in the latest closing share price from a company's name or ticker. It's a trial to see whether that's worth having, from
[issue 89](https://github.com/ehongkuo/comp-calculator/issues/89). It runs locally, on the [private Worker](../../docs/private-lookup.md), or on the [public calculator](../../docs/device-lookup.md).

| File              | Does                                                                 |
| ----------------- | -------------------------------------------------------------------- |
| `server.ts`       | Shared Twelve Data client and local Vite middleware                  |
| `worker.ts`       | Verifies Cloudflare Access for private assets and both lookup routes |
| `PriceLookup.tsx` | The search and "Update price", below "Share price today"             |
| `fills.ts`        | Counts the prices filled in, so the field drops anything half typed  |

The company is remembered by [`company.ts`](../storage/README.md).

## Rules

- **Public lookup.** The production Worker shares a rate limit and price cache across visitors. The optional private
  Worker checks a signed Cloudflare Access token and the owner's email on every request. The static preview
  build excludes lookup entirely.
- **Keep the key on the server.** The Worker reads a runtime secret. The local Vite plugin reads a local key
  and only handles same-origin GET requests over loopback, even with `--host`.
- **Only the search, or the company they picked, is sent,** and only when they press a button. Never pay.
- **Only shares that trade in the US, in dollars,** are offered, each once. Some listed abroad in dollars are only part of a
  share, so their price would be wrong. Funds are left out too.
- **Anything they type in the price while a lookup is on its way wins,** even half a price.
- **The search takes the price's place while it's open,** so the stock group still asks four things at most.
- **The date shows only while the price is the one we looked up.**

## Limits

The [free plan](https://twelvedata.com/pricing) allows 8 credits a minute and 800 a day. A search costs one and a price
costs one, so a first lookup is two and "Update price" is one. From its pricing page, read January 1, 2027.

The price is the last day's close, from [`/eod`](https://twelvedata.com/docs/market-data/end-of-day-price).
