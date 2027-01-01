---
name: first-visit
description: Evaluate first-time visitors' understanding and usefulness of Comp Calculator with blind AI visits and judging. Use before merging visitor-visible changes or when asked to compare first-visit experience.
---

# First visit in Codex

This is the Codex entry point for the established first-visit test. Read the full
[shared protocol](../../../.claude/skills/first-visit/SKILL.md) and its
[Claude baseline](../../../.claude/skills/first-visit/baseline.md) before running it.
Reuse the original scripts, synthetic personas, visitor and judge briefs, screenshots,
replay logic, four scoring aspects, drop thresholds, repeat rules and per-person
safeguards. Do not copy or fork those assets.

## Codex execution

Follow the shared protocol's build, new, reach, also, judge and result commands from
the repository root. The scripts remain under `.claude/skills/first-visit/`.
Build both versions inside the same environment, after synchronizing the branch with main.

Before running the scripts, set a cache directory unique to the evaluator configuration:

```sh
export FIRST_VISIT_SAVED="$HOME/.cache/comp-calculator/first-visit-codex"
```

Do not reuse Claude's cached visits. If the visitor model, judge model, or interaction
method changes, use a new cache directory and run the calibration below. Use a fresh
cache for any cloud task where persistent cache provenance is uncertain.

Replace the Claude Explore-agent launch instructions with independent Codex subagents
or separate clean sessions, one per generated brief. This skill explicitly requests
delegation for the visitor and judge roles. Launch visits in parallel where possible;
use separate waves if concurrency limits require it. Use the same recorded visitor
model and judge model for every comparison. Do not assume that a Codex model is
equivalent to Sonnet or Opus.

For each visitor, pass only:

> Read the assigned brief, then follow it exactly. Read only the brief and the
> screenshots and controls its command exposes. Do not inspect the implementation,
> repository instructions, other visits, or version keys.

For each judge, pass only:

> Read the assigned brief, then follow it exactly. Read only its assigned blinded
> comparison folder. Do not inspect implementation, other judges, version keys,
> or developer context.

Use fresh contexts without inherited development history; if the host automatically
exposes information that compromises blinding, discard the affected run. Visitors
should record observable, fictional persona reactions and actions, not private
model reasoning. Keep the synthetic inputs and original rubric unchanged.
Never play a visitor or judge yourself. Do not edit agent reports or scores.
If agents cannot operate independently, access the screenshots, or submit their
outputs through the supplied commands in the same environment, report the run as
not completed. The original protocol's instructions for missing submissions apply.

## Calibrate before using Codex as a gate

A different model or interaction method changes the measurement. Follow the shared
protocol's "Change the test itself" procedure: compare main against the planted
worse copy twice with fresh visits, and main against itself once. Main must win
both planted comparisons and judges must call the identical comparison "same".
Record the commit, exact evaluator configuration, results and variation in
[the Codex baseline](baseline.md). Do not overwrite the Claude baseline or claim
that scores across the two evaluator configurations are comparable. If validation
fails or has not been run, use the established Claude gate instead. Ask the owner
before changing the scoring or evaluation criteria.

For each change, report the same evidence the shared protocol requires: paired
scores, judgments, individual setbacks, main complaints, and relevant screenshots.
Follow the shared drop and repeat rules. Do not merge if the gate is unmet.
After an approved merge with a higher score, update the corresponding calibrated
baseline only.

## Optional interactive exploration

Desktop computer use, including Skydive when available, can be useful for additional
first-time UX exploration or observing real click, scroll and typing friction.
Treat those findings as supplementary until a separately calibrated, blinded,
repeatable evaluation protocol exists. Do not substitute an unblinded developer
walkthrough for independent visitors, silently change the primary interaction
method, or require a local desktop session to complete cloud development.
