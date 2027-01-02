# Protect the existing live calculator

This option keeps [the same address](https://comp-calculator.sidequestapps.workers.dev/) and browser storage.
**Enabling it restricts the entire site to the owner.** Merging the config alone leaves the public deployment
in place. No additional hostname or Worker is required. Confirm the Twelve Data plan allows this personal use.

## One-time setup

1. In Cloudflare **Workers & Pages → comp-calculator → Settings → Domains & Routes**, enable Cloudflare
   Access on the existing workers.dev domain. In Zero Trust, open the generated Access application.
   Protect the entire hostname, including all paths. Set one Allow policy for only the owner's exact email
   with email one-time PIN or a trusted identity provider. Remove any broader policies or bypasses.
   Confirm a signed-out browser requires login and the owner's login succeeds before proceeding.
2. Deploy the Worker script first. Cloudflare cannot add runtime secrets to a static-assets-only deployment.
   In **comp-calculator → Settings → Build**, set the production commands for `main` and save both.

   | Setting | Command |
   | --- | --- |
   | Build command | `npm run build:private` |
   | Deploy command | `npx wrangler deploy --config wrangler.live.jsonc` |

   Trigger a new production build of the latest `main`. Confirm the deploy log uses `wrangler.live.jsonc`
   and the deployment succeeds. Keep these commands for future builds. PR previews use the default config.
   **Expect a temporary 403 even after login** until the identity secrets below are in place.
3. Refresh the dashboard. In **comp-calculator → Settings → Variables and Secrets**, add the following **Secret** values as
   runtime bindings. Save and deploy the settings. Never enter these in build variables, source, chat or logs.

   | Name | Value |
   | --- | --- |
   | `ACCESS_TEAM_DOMAIN` | Zero Trust team domain, such as `example.cloudflareaccess.com`, without a scheme or slash |
   | `ACCESS_AUD` | Application Audience (AUD) Tag from the Access application for this hostname |
   | `OWNER_EMAIL` | The one email allowed by the policy |
   | `TWELVE_DATA_KEY` | Provider API key entered directly in Cloudflare |

4. Open the original root URL. Sign in, enter the two initial answers if needed, then choose **Add stock →
   Shares → Look up the price**. Select a company, confirm the closing price and date, and try **Update price**.
   Verify signed-out requests to both the root and lookup routes require login. The private build refuses
   requests on version URLs. Missing identity settings give a 403. A missing provider key leaves manual entry usable.

The Worker verifies the signed Access token for every request. Only the search or ticker and exchange go to
Twelve Data. The calculator stores pay on this device. Signing out of Access does not erase browser storage.

## Rollback

Keep Access enabled. Remove unused lookup secrets while the Worker script is still deployed.
Restore the public build command `npm run build` and deploy command `npx wrangler deploy`. Rebuild main
and confirm the public version has no lookup before disabling Access if public access is intended.
Never promote a PR preview as the private production build.
