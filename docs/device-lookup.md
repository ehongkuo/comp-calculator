# Personal stock lookup without a login screen

Use [the existing calculator](https://comp-calculator.sidequestapps.workers.dev/) as usual. Anyone can calculate
and type a price. Only one approved browser profile can request a search or a closing price. No Cloudflare Access
application is required. Confirm your Twelve Data plan permits hosted personal use and caching before activation.

## One-time setup after merge

1. In Cloudflare **Workers & Pages → comp-calculator → Settings → Build**, set the production build command to
   `npm run build` and the deploy command to `npx wrangler deploy`. The earlier `npm run build:device` and
   `npx wrangler deploy --config wrangler.device.jsonc` pair still works. Both deploy the same Worker.
   If the pairing link opens the calculator instead of showing a browser code, check for an assets-only
   deployment and trigger a production build of the latest main using the commands above.
2. If you previously enabled Cloudflare Access, keep it in place until the device deployment succeeds and
   you confirm manual entry works. Then remove the Access requirement if the calculator should be public.
3. In your own trusted browser, visit [the pairing link](https://comp-calculator.sidequestapps.workers.dev/?pair).
   This sets a random, secure, HttpOnly cookie and shows its SHA-256 fingerprint. Only approve the code displayed
   in your own browser at that exact address. The code alone cannot authorize a request.
4. In **Settings → Variables and Secrets**, add two runtime **Secret** values and deploy the changes.
   Set `LOOKUP_DEVICE_SHA256` to that 64-character code and `TWELVE_DATA_KEY` to the provider key.
   Enter both directly in Cloudflare. Keep them out of Git, build variables, logs and chat.
5. Reload the pairing link in that browser. It checks the browser code and required bindings without
   contacting Twelve Data. If it still asks for approval, check the browser profile, cookies and saved code.
   If it identifies a missing binding, follow the prompt. Approval does not validate the provider key.
6. Return to [the root URL](https://comp-calculator.sidequestapps.workers.dev/) in that browser and reload.
   Choose **Add stock → Shares → Look up the price**. Search and pick a match. In a different browser profile,
   confirm that the calculator opens without login and only manual entry is available.

## Limits and removal

- Reopening the pairing link reuses the browser cookie. It lasts up to one year. Clearing cookies, changing
  profiles or expiration requires repeating pairing and updating the fingerprint. Replace the fingerprint to
  switch browsers or remove it to revoke lookup. Reload after changes. Clearing saved pay is separate.
- Treat the browser cookie like a credential. Anyone with that browser profile can use lookup. Pay and saved
  prices remain in that browser's storage. Revocation blocks new requests but does not erase saved values.
- The Worker checks authorization before cache reads. Only successful closing prices are cached by symbol
  and market for up to 24 hours. Update price can return the same cached close. Search text is never cached.
- The Cloudflare rate limiter allows eight upstream requests per minute per location across search and price
  requests. It is approximate. Reserve namespace 1001 for this limiter. The provider still enforces its own
  minute and daily limits. Manual entry works when a limit is reached or the service is unavailable.
- To roll back, remove both runtime secrets and deploy `npm run build:static` with `npx wrangler deploy --config wrangler.static.jsonc`.
