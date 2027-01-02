# Looking up a share price

Fills in the latest closing share price from a company's name or ticker. It's a trial to see whether that's worth having, from
[issue 89](https://github.com/ehongkuo/comp-calculator/issues/89). It works only in `npm run dev`, with a key.

| File              | Does                                                                             |
| ----------------- | -------------------------------------------------------------------------------- |
| `server.ts`       | Runs in `npm run dev`. Holds the key, asks Twelve Data and tidies up its answers |
| `PriceLookup.tsx` | The search and "Update price", below "Share price today"                         |
| `fills.ts`        | Counts the prices filled in, so the field drops anything half typed              |

The company is remembered by [`company.ts`](../storage/README.md).

## Rules

- **Never in a build.** Twelve Data's free plan is for personal or internal use. Showing prices to other people needs a
  paid plan. `vite.config.ts` turns `import.meta.env.PRICE_LOOKUP` off in every build, and a test searches the built site for it.
- **The key stays out of the browser.** Only `server.ts` has it. Don't give it a name starting with `VITE_`, since those
  are put in the page.
- **Only this computer can use the key.** The server requires a same-origin GET over loopback, even with `--host`.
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
