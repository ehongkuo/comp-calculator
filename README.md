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

Nothing is published yet, and the owner decides when. Merging never publishes.

1. Once, in the repository's settings under Pages, set the source to "GitHub Actions".
2. Under Actions, open "Publish the site" and run it on `main`. It runs every check above, then publishes the build it checked.

The build works at any folder of a site. To see it the way GitHub Pages serves it, run
`npm run build && npm run preview -- --base /comp-calculator/`.

If the app starts to send, load or save anything new, update the privacy note in `src/SiteNotes.tsx` in the same change.

## Where things go

| Folder | Holds |
|---|---|
| `src/styles/tokens.css` | Colors, type, spacing and corners from [DESIGN.md](DESIGN.md) |
| `src/model/` | What a person can enter, from the [data model](docs/data-model.md) |
| `src/math/` | Tax and pay math |
| `src/homepage/` | The [home page](src/homepage/README.md): the questions, and what they change |
| `src/flow/` | The [money flow](src/flow/README.md): the diagram, the bars and their controls |
| `src/reading/` | [Reading a paystub or offer letter](src/reading/README.md), in the browser |
| `src/storage/` | [Saved data](src/storage/README.md), and upgrades from older versions |
| `tests/monarch/` | [What makes Monarch Money easy to use](tests/monarch/principles.mjs), as marks the app is held to |
| `tests/browser/` | Tests that open the page. Unit tests sit beside the code they test |

The typeface, Hanken Grotesk, is in `src/fonts/` under the [SIL Open Font License](src/fonts/OFL.txt).
