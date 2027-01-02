import { appendFileSync, readFileSync } from "node:fs";

// Publish durations and counts only. The raw report can contain test inputs or error details.
const { suites, stats } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const files = new Map();
let retries = 0;
function collect(suite) {
  for (const spec of suite.specs ?? []) {
    for (const { results } of spec.tests) {
      retries += Math.max(0, results.length - 1);
      for (const result of results) {
        files.set(spec.file, (files.get(spec.file) ?? 0) + result.duration);
      }
    }
  }
  for (const child of suite.suites ?? []) collect(child);
}
for (const suite of suites) collect(suite);
const seconds = ms => (ms / 1000).toFixed(1);
const lines = [
  "### Browser timings",
  "",
  `${seconds(stats.duration)}s elapsed · ${stats.expected} expected · ${stats.skipped} skipped · ${stats.unexpected} unexpected · ${stats.flaky} flaky · ${retries} retries`,
  "",
  "Slowest files | Combined test seconds",
  "--- | ---:",
];
for (const [file, ms] of [...files].sort((a, b) => b[1] - a[1]).slice(0, 5)) {
  lines.push(`${file.replace(/[^a-zA-Z0-9./_-]/g, "")} | ${seconds(ms)}`);
}
appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
// The timing audit reads only this line from each shard log.
console.log(`Browser counts: ${stats.expected} expected, ${stats.skipped} skipped, ${retries} retries`);
