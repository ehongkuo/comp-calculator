# Public stock lookup

On the [calculator](https://comp-calculator.sidequestapps.workers.dev/), choose **Add stock → Shares → Look up the price**.
Enter a company or ticker, search and pick a US listing. The calculator fills in the latest available closing
price and shows its date. You can always type a price.

## Production

- Confirm the Twelve Data subscription permits public display and caching before publishing.
- Use `npm run build` and `npx wrangler deploy`. The earlier `npm run build:device` and
  `npx wrangler deploy --config wrangler.device.jsonc` still deploy the same site.
- Under **Workers & Pages → comp-calculator → Settings → Variables and Secrets**, keep
  `TWELVE_DATA_KEY` as a runtime **Secret**. Never put it in build variables, Git, logs or chat.
- No browser approval or sign-in is required. The Worker ignores the old browser cookie and
  `LOOKUP_DEVICE_SHA256`. That obsolete binding can be removed after deployment.

## Shared quota

Anyone can use the search and closing price endpoints. Origin checks prevent accidental cross-site use
but cannot protect the quota from deliberate requests. Only the query or listing is sent to Twelve Data.
The Worker caches successful closes by ticker and market for up to 24 hours. Searches are uncached.
The shared limiter allows approximately eight upstream requests per minute per Cloudflare location.
The provider also enforces its own limits. When the quota runs out, manual entry remains available.
