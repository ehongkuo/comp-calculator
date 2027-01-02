import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { select } from "./pr-screenshots.mjs";

export function plan(files) {
  const instructions = files.length > 0 && files.every(file => file === "AGENTS.md" || file === "CLAUDE.md");
  return { instructions, pictures: select(files).length > 0 };
}

if (import.meta.main) {
  // Include both paths on rename. Never treat an empty or unknown change as instructions.
  const paths = execFileSync("git", ["diff", "--no-renames", "--name-only", "-z", "HEAD^1", "HEAD"], { encoding: "utf8" });
  const { instructions, pictures } = plan(paths.split("\0").filter(Boolean));
  appendFileSync(process.env.GITHUB_OUTPUT, `instructions=${instructions}\npictures=${pictures}\n`);
}
