# Comp calculator

See where every dollar of your salary, bonus and stock goes: through taxes and savings, to where it ends up.

Early work in progress.

## Run it

You need [Node](https://nodejs.org) 24 or newer.

```sh
git config core.hooksPath .githooks                  # once, turns on the personal data check
npm install                                          # once
npm run dev                                          # opens the app at the address it prints
```

### Look up a share price

On the [live calculator](https://comp-calculator.sidequestapps.workers.dev/), choose **Add stock → Shares → Look up the price**. Search by name or ticker. [How public lookup works](docs/device-lookup.md).

For owner-only access at the existing URL, see [protect the live calculator](docs/live-lookup.md).
This requires sign-in for the whole site once enabled. The [separate Worker](docs/private-lookup.md) remains
an option for keeping the original site public.

With a key from [Twelve Data](https://twelvedata.com), `npm run dev` can fill in a share price from a company's name.
Put the key in a file called `.env.local` beside this one, and start `npm run dev` again:

```sh
TWELVE_DATA_KEY=your-key
```

Git ignores that file. Static previews exclude lookup. The production key stays in the Worker. [More about it](src/lookup/README.md).

## Check it

[App checks](.github/workflows/checks.yml) runs validation, unit tests, Monarch, four browser shards and
applicable base screenshots in parallel. Open **Checks → App checks** for the required result and each
**Browser** job summary for timings. Only edits confined to the root agent instructions take the short path.
Privacy checks always run. [CI audit and measurement notes](docs/ci-performance.md).

To reproduce the checks locally, install Chromium once with `npx playwright install --only-shell chromium`,
then run `npm run check`. It runs the steps below in order and stops at the first problem.

| Check | Command |
|---|---|
| Personal data | `npm run check:private` |
| Types | `npm run check:types` |
| Lint and formatting | `npm run check:lint` (`npm run fix` repairs most of it) |
| Unit tests | `npm run check:unit` |
| Build | `npm run build` |
| As easy to use as Monarch Money, on the built site | `npm run check:monarch` |
| Production lookup build | `npm run build:device` |
| Accessibility, layout and screenshots, on the built site | `npm run check:browser` |

The browser tests include hard limits on a first visit. For an optional evaluation with AI visitors, manually invoke
`/first-visit` in Claude Code. Its [baseline](.claude/skills/first-visit/baseline.md) records past results.

### Reviewing UI changes

On a same-repository UI pull request, look for the **Screenshots** comment and the **PR screenshots** job
summary in App checks. The bot updates one comment per PR and leaves the description alone. Select an image
to enlarge it. **Before** shows the PR base and **After** shows the proposed merge. Both use the same fictional examples,
including simulated stock quotes. Expand identical views to see the shared image.
If a base scenario cannot run, the comment labels that capture unavailable.

[The selector](scripts/pr-screenshots.mjs) matches changed paths to up to four Playwright scenes at 375px and
1280px. It uses the opening and a filled calculator for unfamiliar UI paths and skips documentation-only changes.
CI reuses the proposed screenshots and reruns only the selected scenarios on an isolated build of the base.
It compares PNG bytes separately for each viewport and stores identical pairs once.
When adding a screen, capture it with fictional data in a browser test, add its path and scene to the selector,
and map the scene to its test title in [the base capture script](scripts/before-screenshots.mjs).
Only select examples suitable for a public preview. No images are committed.

App checks retains `pr-screenshots` for 14 days, including on forks without preview access. Failure captures
stay separate in `browser-failures-*` for seven days. Inline images depend on the Cloudflare preview URL remaining
available. If the preview fails, use the download link in App checks.

## Publish it

The site is live at <https://comp-calculator.sidequestapps.workers.dev>, hosted by Cloudflare. Every merge to `main` goes
live by itself, a few minutes later. Cloudflare serves `dist-device/` through the [production Worker](wrangler.jsonc).

- **Checks come before the merge.** `main` only takes pull requests that passed "App checks", "As easy to use as Monarch"
  and "No personal data". App and Monarch checks run only on pull requests. Update each branch from `main` and let
  its checks pass again before merging. The privacy check also runs on pushes to `main`.
- **To go back a version,** open the `comp-calculator` Worker on Cloudflare, then **Deployments**, and choose **Rollback**
  from the menu beside an earlier version. The next merge goes live over it, so revert the bad change on `main` too.
- **Keep the Worker's name.** It's part of the address, and the pay people save stays with the address.

### Pull request previews

For a pull request from a branch in this repository, open **View deployment** on the PR or follow **Open Cloudflare
preview** in the App checks run summary. Each update gets its own Worker version URL. Fork and Dependabot
pull requests skip the upload because they lack access to the deployment credentials.

The [App checks workflow](.github/workflows/checks.yml) waits for the browser checks, adds selected screenshots
to the preview build and runs `wrangler versions upload`. On a push to `main`, the [Cloudflare workflow](.github/workflows/cloudflare.yml) follows the Cloudflare Workers Builds check for that commit
and links to the live site on success. Workers Builds handles the production deployment.

To set up previews, enable **Preview URLs** under **Settings → Domains & Routes** on the existing Worker.
In **GitHub → Settings → Secrets and variables → Actions**, add the repository secret `CLOUDFLARE_API_TOKEN`
using a Cloudflare token with Workers Scripts Edit permission scoped to the hosting account. Add
`CLOUDFLARE_ACCOUNT_ID` as a repository variable or secret. Rerun the preview job after setup.

### Production

These defaults enable public lookup and manual entry. Set the [runtime secret](docs/device-lookup.md) in Cloudflare.

| Setting | Value |
|---|---|
| Repository | `ehongkuo/comp-calculator` |
| Production branch | `main`, with builds for other branches off |
| Root directory | `/` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |

Don't also publish it on GitHub Pages. It would share an address, and so the pay people save, with another site.

If the app starts to send, load or save anything new, or the host changes, update the privacy note in `src/SiteNotes.tsx` in the same change.

## Where things go

| Folder | Holds |
|---|---|
| `src/styles/tokens.css` | Colors, type, spacing and corners from [DESIGN.md](DESIGN.md) |
| `src/model/` | What a person can enter, from the [data model](docs/data-model.md) |
| `src/math/` | Tax and pay math |
| `src/homepage/` | The [home page](src/homepage/README.md): the questions, and what they change |
| `src/flow/` | The [money flow](src/flow/README.md): the diagram, the bars and their controls |
| `src/reading/` | [Reading a paystub or offer letter](src/reading/README.md), in the browser |
| `src/lookup/` | [Looking up a share price](src/lookup/README.md), on the live site and in development |
| `src/storage/` | [Saved data](src/storage/README.md), and upgrades from older versions |
| `tests/monarch/` | [What makes Monarch Money easy to use](tests/monarch/principles.mjs), as marks the app is held to |
| `tests/browser/` | Tests that open the page. Unit tests sit beside the code they test |

The typefaces, [Newsreader](src/fonts/newsreader-OFL.txt) and
[Libre Franklin](src/fonts/libre-franklin-OFL.txt), are in `src/fonts/` under the SIL Open Font License.
Libre Franklin has no equal-width digits of its own, so ours evens out the space around them.
