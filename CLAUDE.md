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

## Development workflow

Follow [README.md](README.md) for setup and releases. Use Node 24+ and install dependencies only as needed.
For visible changes, follow the [design checklist](DESIGN.md#before-a-change-is-done). Show information, never advice.

- **Implementation:** Start new work on a separate branch from current main. Preserve others' work. Write code
  and relevant tests, review the diff, commit, push and open or update a GitHub PR.
- **Verification:** Leave tests, builds, linting, type checks and browser checks to GitHub Actions. In local
  and cloud sessions, only run these or install test browsers if the user explicitly requests local execution.
  Always run mandatory security and privacy hooks. Never weaken checks.
- **Default:** Share the PR link and stop immediately. The user monitors CI. Do not wait or poll.
- **Autonomous** (`/goal` or explicit request for autonomous iteration): Define success criteria. Check CI every
  3–5 minutes while pending. Read relevant failure logs, fix the cause and push to the same PR. Repeat until
  criteria and required checks pass or a persistent blocker needs user input. Keep updates brief.
- **Release:** Merge, enable auto-merge or deploy only with explicit authorization. Before merging, update
  from main and ensure required checks pass again. Main deploys automatically. Never publish experimental branches.

## Personal data

This repo is public, and anything pushed stays public even if it's deleted later.

- **Never commit anything real about a person,** including the owner: pay, grants, share prices tied to them, employer,
  paystubs, offer letters, account details, emails or folder paths. This covers code, tests, screenshots, commit
  messages, issues, pull requests and generated artifacts. Never commit personal documents, credentials or private lists.
- **Make numbers up from scratch.** Don't round or adjust real ones. Example: $180,000 salary, 10% bonus, $200,000 grant.
- **Copying from another project?** Assume its tests and defaults hold real data, and replace them before the first commit.
- **Look at every screenshot** before committing it. The check can't read images.
- **Never skip or weaken the check** (`--no-verify`, or editing the script to pass). If it seems wrong, ask the owner.

After cloning, turn the check on with `git config core.hooksPath .githooks`. It runs on every commit and reads extra
names and figures from `~/.config/comp-calculator/private-terms.txt`, which stays on the owner's computer. Issues and
pull request text aren't checked automatically, so read them before posting.

Check staged changes and commit messages with the hooks. Keep the private list off cloud machines and never expose
its contents. If absent, report that only general patterns were checked. If a check fails, stop and ask the owner.
