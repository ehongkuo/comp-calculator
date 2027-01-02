# PR check timings

## Baseline for [issue #141](https://github.com/ehongkuo/comp-calculator/issues/141)

Five successful App checks workflows before sharding. Times are approximate, from the first and last
log timestamps of each job. Elapsed spans the earliest start to the final finish, including preview
and comment jobs where present. Runner time sums the job durations, excluding queues, billing rounding
and the independent privacy workflow. Retention and screenshot selection changed during this sample.

| Run | Elapsed | Runner time | App checks job | Playwright | Passed / skipped | Artifact bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [#142](https://github.com/ehongkuo/comp-calculator/actions/runs/53257564099) | 6m26s | 6m40s | 6m06s | 4.4m | 555 / 31 | 80,480 |
| [#144](https://github.com/ehongkuo/comp-calculator/actions/runs/53260341989) | 7m35s | 7m58s | 7m35s | 4.1m | 559 / 31 | 80,480 |
| [#145](https://github.com/ehongkuo/comp-calculator/actions/runs/53264011875) | 6m17s | 6m36s | 5m52s | 4.7m | 559 / 31 | 658,417 |
| [#145 update](https://github.com/ehongkuo/comp-calculator/actions/runs/53264904155) | 7m06s | 6m55s | 6m10s | 4.3m | 559 / 31 | 658,402 |
| [#146](https://github.com/ehongkuo/comp-calculator/actions/runs/53266386021) | 7m00s | 7m28s | 6m33s | 4.8m | 561 / 31 | 870,967 |

Median elapsed was 7m00s, summed runner time 6m55s and the App checks job 6m10s. Browser retries
were disabled. In #146 unit tests took 57 seconds before Playwright started. Monarch ran twice.
Fixed waits include 400 ms in the opening experience tests and 300 ms around delayed responses.
Keep timing and layout assertions until measurements show which are worth changing.

## Changes and tradeoffs

- Cancel older App checks runs for the same PR. The separate privacy workflow still runs on every PR and push to main.
- Only changes confined to root AGENTS.md and CLAUDE.md skip the heavy jobs and preview.
  Both sides of renames count. Missing scope information cannot produce a passing gate.
- Run validation, unit tests, Monarch and four Playwright shards in parallel. Test-level sharding spreads
  large files across runners. Keep both viewport projects and two workers per runner. No test retries added.
- Build on each isolated runner. This spends more runner time on setup but avoids serializing browser startup
  behind a build artifact. Run Monarch once. Keep the same public check names and aggregate all shard results.
- Run selected base scenarios alongside the proposed version. Transfer only selected examples for one day.
  Failure captures stay separate for seven days. The final comparison remains available for 14 days.
  Missing base scenes remain advisory because a new interaction may be impossible on the base.
- The peak after scope is eight parallel jobs in this workflow, including the optional base capture.

## Measuring the result

Compare the next five successful code runs with the table above. Record instruction-only runs separately.
Use the same elapsed and summed durations, add up artifact sizes including intermediate images, and sum
the Browser job summary counts. Check the slowest files per shard for uneven work or new flakiness.
Check that the PR gallery still shows both viewports on a UI change. Targets are under four minutes for
code and under one minute for instructions. These are targets pending CI measurements.

### Collect the comparison

From this repository with Node 24 and an authenticated GitHub CLI, take the IDs from
`gh run list --workflow checks.yml --event pull_request --status success`. Pass the five
consecutive full runs after #148 and any instruction-only runs to
`node scripts/ci-timings.mjs RUN_ID ...`. Use first attempts only to avoid mixing reruns.
Record the table promptly, while intermediate images still exist. Keep the same IDs if
you need to revisit the sample. Include preview and screenshot jobs as in the baseline.

The report reads job timestamps, artifact metadata and per-shard counts from GitHub.
It does not run tests or print raw logs. Older runs lack the counts line, so use the
four Browser job summaries for any missing counts. Check missing or expired artifacts
against upload logs. Instruction-only rows are excluded from both medians. The full-run
classification reflects the workflow path, so confirm the sample represents code changes.
