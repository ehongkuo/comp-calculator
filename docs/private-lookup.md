# Personal share price lookup

Use a separate custom hostname on a Cloudflare-managed domain. The private site has its own browser storage.
Pay and remembered companies stay on that origin on each device. Signing out of Access does not clear browser
storage. Use a private browser profile on a shared computer or clear saved data before signing out.

The public Worker, public build and PR previews do not include this feature. The private Worker authenticates
every request, including static assets, and accepts same-origin JSON POSTs to `/local/companies` and
`/local/price`. The paths match the local UI. Only a search or a ticker and exchange go to Twelve Data.
Check that your [Twelve Data plan](https://twelvedata.com/pricing) permits this hosted, single-user use before deployment.

## First deployment

1. Choose an unused hostname in an active Cloudflare zone, with no existing DNS record. In Cloudflare Zero Trust,
   configure an identity provider or email one-time PIN. In **Access → Applications**, add a **Self-hosted**
   application for the entire hostname, with the path empty. Give it one **Allow** policy with **Include → Emails**
   set to your one exact email address. Remove broad policies and bypass rules. Save it before attaching the domain.
2. Copy the application's **Application Audience (AUD) Tag** and find your team domain in Zero Trust settings.
   Use the team domain alone, such as `example.cloudflareaccess.com`, without a scheme or trailing slash.
3. After PR checks pass, run these commands from the repository root with Node 24+ and Wrangler authenticated
   to the intended account. Check that the Worker name `comp-calculator-private` is unused before first deployment.
   This creates a separate Worker with no workers.dev or preview URL and no public domain yet.

   ```sh
   npm ci
   npm run build:private
   npx wrangler whoami
   npx wrangler deploy --config wrangler.private.jsonc
   ```

4. Run each command separately from an interactive terminal. Enter the corresponding value only at its hidden
   prompt. The four values in order are the team domain, application AUD, allowed email, and provider API key.
   These commands create runtime secrets on the private Worker. Keep them out of shell arguments, build variables,
   source files, screenshots, chat and logs. Never enable request header or body logging.

   ```sh
   npx wrangler secret put ACCESS_TEAM_DOMAIN --config wrangler.private.jsonc
   npx wrangler secret put ACCESS_AUD --config wrangler.private.jsonc
   npx wrangler secret put OWNER_EMAIL --config wrangler.private.jsonc
   npx wrangler secret put TWELVE_DATA_KEY --config wrangler.private.jsonc
   ```

5. Under **Workers & Pages → comp-calculator-private → Settings → Domains & Routes**, add a **Custom Domain**
   matching the protected hostname exactly. Keep workers.dev and preview URLs off. Do not add a cache rule that
   overrides the Worker's no-store responses. Keep this hostname covered by Access on every path.
6. In a signed-out private window confirm that the root and lookup paths require Access login. A different
   account must be denied. Sign in as the owner, answer the opening questions and choose **Add stock → Shares →
   Look up the price**. Search, select a company, confirm the dated closing price, then try **Update price**.
   If the session expires, reload and sign in again. The calculator still accepts typed prices if lookup fails.

## Operation

The Worker verifies the Access JWT signature using the configured team's public keys, issuer, audience, expiry,
application token type and owner email. Missing identity settings deny access. A missing provider secret disables
lookups. Only bind secrets to the private Worker. No Access service token or provider key belongs in the browser.

For subsequent releases, rebuild with `npm run build:private` and deploy with the same explicit private config.
Public CI does not publish this Worker. Use the secret prompt again for rotations. To disable access, remove
the custom domain before removing its Access policy. To disable just lookups, remove the private provider binding.
