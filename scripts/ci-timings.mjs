// Read completed App checks runs with gh. No Actions jobs, artifacts or permissions added.
import { execFileSync } from "node:child_process";

const api = path => execFileSync("gh", ["api", "repos/{owner}/{repo}/actions/" + path], {
  encoding: "utf8", maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"],
});

const sum = values => values.reduce((a, b) => a + b, 0);

export function measure(jobs) {
  const ran = jobs.filter(j => j.conclusion !== "skipped");
  const shards = ran.filter(j => /^Browser [1-4]\/4$/.test(j.name));
  const unit = jobs.find(j => j.name === "Unit tests");
  const instructions = unit?.conclusion === "skipped";
  if (!unit || shards.length !== (instructions ? 0 : 4) ||
      !ran.some(j => j.name === "App checks") || ran.some(j => j.conclusion !== "success")) {
    throw new Error("Expected successful sharded or instruction-only App checks");
  }
  const starts = ran.map(j => Date.parse(j.started_at));
  const ends = ran.map(j => Date.parse(j.completed_at));
  const durations = ends.map((end, i) => end - starts[i]);
  if (durations.some(d => !Number.isFinite(d) || d < 0)) throw new Error("Invalid job timestamps");
  return {
    instructions, shards,
    elapsed: (Math.max(...ends) - Math.min(...starts)) / 1000,
    runner: sum(durations) / 1000,
  };
}

export function counts(logs) {
  const matches = logs.map(log => /Browser counts: (\d+) expected, (\d+) skipped, (\d+) retries/.exec(log));
  if (matches.some(m => !m)) return "unavailable";
  return [1, 2, 3].map(i => sum(matches.map(m => Number(m[i])))).join(" / ");
}

function report(id) {
  const get = suffix => JSON.parse(api("runs/" + id + suffix));
  const run = get("");
  if (run.path !== ".github/workflows/checks.yml" || run.event !== "pull_request" ||
      run.conclusion !== "success" || run.run_attempt !== 1) {
    throw new Error(`Run ${id} must be a first-attempt successful App checks PR run`);
  }
  const { jobs, total_count } = get("/jobs?per_page=100");
  if (jobs.length !== total_count) throw new Error("Incomplete job list");
  const result = measure(jobs);
  const { artifacts, total_count: total } = get("/artifacts?per_page=100");
  const bytes = artifacts.length !== total || artifacts.some(a => a.expired) ||
    (jobs.some(j => j.name === "Before screenshots" && j.conclusion === "success") &&
      !artifacts.some(a => a.name.startsWith("review-inputs-")))
    ? "unavailable" : sum(artifacts.map(a => a.size_in_bytes));
  let tests = "—";
  if (!result.instructions) {
    try {
      tests = counts(result.shards.map(j => api(`jobs/${j.id}/logs`)));
    } catch {
      tests = "unavailable";
    }
  }
  console.log(`[${id}](${run.html_url}) | ${result.instructions ? "instructions" : "full"} | ${result.elapsed} | ${result.runner} | ${bytes} | ${tests}`);
  return result;
}

if (import.meta.main) {
  const ids = process.argv.slice(2);
  if (!ids.length || ids.some(id => !/^[1-9]\d*$/.test(id)) || new Set(ids).size !== ids.length) {
    throw new Error("Pass distinct numeric App checks run IDs");
  }
  console.log("Run | Scope | Elapsed s | Runner s | Artifact bytes | Expected / skipped / retries");
  console.log("--- | --- | ---: | ---: | ---: | ---:");
  const full = ids.map(report).filter(r => !r.instructions);
  if (full.length !== 5) {
    console.log(`\n${full.length}/5 full runs. Select exactly five for a baseline comparison.`);
  } else {
    const median = key => full.map(r => r[key]).sort((a, b) => a - b)[2];
    console.log(`\nFull-run medians: ${median("elapsed")}s elapsed (baseline 420s), ${median("runner")}s runner time (baseline 415s).`);
  }
}
