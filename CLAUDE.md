# Working on this project

1. Read [GOALS.md](GOALS.md) before proposing work, and [DESIGN.md](DESIGN.md) before changing anything people see.
2. If a request conflicts with a promise in GOALS.md, stop and ask the owner.
3. Keep personal data out. See below.
4. Every tax rule needs an official source, the tax year it covers and a hand-checked example in the tests.
5. The [`/first-visit`](.claude/skills/first-visit/SKILL.md) evaluation is optional and advisory. Run it only when the
   user manually invokes it in Claude Code. Never invoke it automatically during development, review or merge checks.
6. The owner approves changes to GOALS.md and DESIGN.md. Don't edit them to make a change pass.
7. `npm run check:monarch` holds the app to what makes Monarch Money easy to use. A mark the app meets can't slip. If a
   change needs one to, or needs a mark changed in [principles.mjs](tests/monarch/principles.mjs), ask the owner.

## Automated tests

Write or update tests with the code. Let GitHub Actions run them on the pull request. In local and cloud agent
sessions, only install test browsers or run automated tests (including focused tests and `npm run check`) when
the user explicitly asks. Always run the personal-data hooks below.

Review the diff and share the PR link so the user can follow **Checks**. Unless asked to monitor or merge,
report pending checks and hand off without waiting. For failures, start with the GitHub Actions logs and artifacts.
All required checks must pass before merging.

## Personal data

This repo is public, and anything pushed stays public even if it's deleted later.

- **Never commit anything real about a person,** including the owner: pay, grants, share prices tied to them, employer,
  paystubs, offer letters, account details, emails or folder paths. This covers code, tests, screenshots, commit
  messages, issues and pull requests.
- **Make numbers up from scratch.** Don't round or adjust real ones. Example: $180,000 salary, 10% bonus, $200,000 grant.
- **Copying from another project?** Assume its tests and defaults hold real data, and replace them before the first commit.
- **Look at every screenshot** before committing it. The check can't read images.
- **Never skip or weaken the check** (`--no-verify`, or editing the script to pass). If it seems wrong, ask the owner.

After cloning, turn the check on with `git config core.hooksPath .githooks`. It runs on every commit and reads extra
names and figures from `~/.config/comp-calculator/private-terms.txt`, which stays on the owner's computer. Issues and
pull request text aren't checked automatically, so read them before posting.
