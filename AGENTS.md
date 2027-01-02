# Working on Comp Calculator

Read [CLAUDE.md](CLAUDE.md) in full at the start of each task. Its project and personal-data rules also apply to Codex. Read [GOALS.md](GOALS.md) before proposing work and [DESIGN.md](DESIGN.md) before changing anything visitors see. The owner must approve changes to either document; never change them to make work pass.

## Work and verify

- Follow [README.md](README.md) for the architecture, development environment and release procedure. Use Node 24 or newer and enable the existing Git hooks with `git config core.hooksPath .githooks` after checkout. Install dependencies only as needed.
- Start from current main on a separate branch. Coordinate through GitHub pull requests rather than overwriting another agent's work. Production deploys automatically from main; never publish experimental branches to the live site.
- Every tax rule needs an official source, the covered tax year, and a hand-checked example in the tests. Show information, never advice, and keep the site's privacy promises.
- Use the [GitHub Actions testing workflow](CLAUDE.md#automated-tests). Preserve all existing checks, including the Monarch Money marks. If a mark would slip or a change to its definition is needed, ask the owner.
- For visitor-visible changes, follow the completion checklist in DESIGN.md.
- Before merging, update the branch from main and ensure GitHub checks pass again.

## Personal data

This is a public repository. Apply every personal-data rule in CLAUDE.md to code, test fixtures, screenshots, commits, issues, pull requests and agent-generated artifacts. Use invented data from scratch, never transformed real data. Never commit personal documents, credentials or private lists. Review screenshots and public text manually.

Run the existing privacy check on staged changes and commit messages before publishing, without bypassing or weakening it. The owner's private terms file stays outside the repository and may not be present in a cloud environment. Do not copy it into a cloud workspace or expose its contents. If it is absent, report that the check covered only its general patterns; do not claim the owner's private terms were checked. If the privacy check fails, stop and ask the owner instead of weakening it.
