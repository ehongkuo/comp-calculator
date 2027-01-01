# Codex first-visit baseline

Status: **not yet calibrated**. The Codex skill uses the same evaluation protocol
as Claude, with a different agent launcher and isolated visit cache.

The existing [Claude baseline](../../../.claude/skills/first-visit/baseline.md)
remains the established measurement until Codex is calibrated. No Codex scores
have been measured.

Record the following when calibration is run:

- Main commit, visitor model, judge model and interaction method.
- Two fresh, blinded comparisons against the planted worse copy.
- One blinded comparison of main against itself.
- The paired scores, judge preferences, observed variation and evidence.
- Whether the existing calibration criteria passed. If not, keep using the
  established Claude gate and investigate without weakening its rules.

Do not mix results, cached visits, or baselines from different evaluator
configurations.
