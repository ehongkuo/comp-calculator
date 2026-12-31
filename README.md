# Comp calculator

See where every dollar of your salary, bonus and stock goes: through taxes and savings, to where it ends up.

Early work in progress.

## Run it

You need [Node](https://nodejs.org) 24 or newer.

```sh
git config core.hooksPath .githooks                  # once, turns on the personal data check
npm install                                          # once
npx playwright install --only-shell chromium         # once, the browser the checks use
npm run dev                                          # opens the app at the address it prints
```

## Look up share prices, on your own computer only

The app run locally can fill in a company's latest share price from [Twelve Data](https://twelvedata.com). Its free plan
[can't be shown to other people](https://twelvedata.com/pricing), so the public site has no lookup, and a
[test](dev/publicBuild.test.ts) checks that.

1. Create a free Twelve Data account and copy its API key.
2. In this folder, beside `package.json`, create a file named `.env.local` with one line, and never commit it:

   ```sh
   TWELVE_DATA_KEY=paste-your-key-here
   ```

3. Run `npm run dev`, add stock, and look below "Share price today".

Git ignores that file, and only the dev server reads it. Twelve Data gets the company you search for or choose, never
your pay. The free plan allows 8 lookups a minute and 800 a day. Don't let other people open your local copy while it's on.

## Check it

`npm run check` runs everything below, in order, and stops at the first problem. Pull requests run the same command.

| Check | Command |
|---|---|
| Personal data | `npm run check:private` |
| Types | `npm run check:types` |
| Lint and formatting | `npm run check:lint` (`npm run fix` repairs most of it) |
| Unit tests | `npm run check:unit` |
| Build | `npm run build` |
| As easy to use as Monarch Money, on the built site | `npm run check:monarch` |
| Accessibility, layout and screenshots, on the built site | `npm run check:browser` |

The browser tests include hard limits on a first visit. To test one with AI visitors, run `/first-visit` in Claude Code.
Its [baseline](.claude/skills/first-visit/baseline.md) has today's score.

Screenshots at 375px and 1280px are saved in `screenshots/`, which isn't committed. On a pull request, open the
"App checks" run and find them under Artifacts at the bottom of its summary.

## Publish it

The site is live at <https://comp-calculator.sidequestapps.workers.dev>, hosted by Cloudflare. Merging doesn't publish.
For now, the owner decides when, and uploads the `dist` folder to Cloudflare by hand after `npm run check` passes on `main`.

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
| `src/lookup/` | The share price lookup, which only the app run locally has |
| `dev/` | What only the local dev server runs: it holds the key and asks Twelve Data |
| `src/storage/` | [Saved data](src/storage/README.md), and upgrades from older versions |
| `tests/monarch/` | [What makes Monarch Money easy to use](tests/monarch/principles.mjs), as marks the app is held to |
| `tests/browser/` | Tests that open the page. Unit tests sit beside the code they test |

The typeface, Hanken Grotesk, is in `src/fonts/` under the [SIL Open Font License](src/fonts/OFL.txt).
