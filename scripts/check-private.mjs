// Blocks personal data from being committed. It never prints what it matched, only where.
//   node scripts/check-private.mjs            staged changes (pre-commit)
//   node scripts/check-private.mjs --all      every tracked file
//   node scripts/check-private.mjs --message <file>   a commit message
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const git = (...args) => execFileSync("git", args, { maxBuffer: 1 << 28 });
const list = (...args) => git(...args).toString().split("\0").filter(Boolean);

// Names and figures to catch live outside the repo, one per line, so the list itself is never published.
const termsFile = process.env.PRIVATE_TERMS_FILE || join(homedir(), ".config/comp-calculator/private-terms.txt");
const plain = (text) => text.toLowerCase().replace(/(?<=\d)[,_](?=\d{3})/g, "");
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const terms = existsSync(termsFile)
  ? readFileSync(termsFile, "utf8").split("\n").map((t) => plain(t.trim())).filter((t) => t && !t.startsWith("#"))
      .map((t) => new RegExp(`(?<![a-z0-9.])${escape(t)}(?![a-z0-9]|\\.\\d)`))
  : [];

const patterns = [
  ["an email address", /[\w.+-]+@(?!(?:[\w-]+\.)*(?:example\.(?:com|org|net)|noreply\.github\.com)\b|noreply\.|anthropic\.com)[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/i],
  ["a Social Security number", /(?<![\d-])(?!000|666|9)\d{3}-\d{2}-\d{4}(?![\d-])/],
  ["a personal folder path", /(?:\/Users\/|\/home\/|C:\\Users\\)(?!runner\b|you\b|name\b)[\w.-]+/i],
];
const documents = /\.(pdf|docx?|xlsx?|csv|tsv|eml|msg|ofx|qfx|qbo|heic|zip)$/i;
const images = /\.(png|jpe?g|gif|webp|tiff?|bmp)$/i;
const problems = [];

function scan(name, text) {
  text.split("\n").forEach((line, i) => {
    for (const [what, pattern] of patterns) if (pattern.test(line)) problems.push(`${name}:${i + 1}  looks like ${what}`);
    const normal = plain(line);
    if (terms.some((t) => t.test(normal))) problems.push(`${name}:${i + 1}  matches your private list`);
  });
}

function scanFile(path) {
  scan("file name", path);
  if (documents.test(path)) return problems.push(`${path}  documents and exports aren't allowed, since they may hold real pay data`);
  if (images.test(path) && !path.startsWith("docs/images/")) return problems.push(`${path}  images belong in docs/images, after someone has looked at them`);
  const content = git("show", `:${path}`);
  if (!content.includes(0)) scan(path, content.toString());
}

const [mode, file] = process.argv.slice(2);
if (mode === "--message") scan("commit message", readFileSync(file, "utf8"));
else for (const path of mode === "--all" ? list("ls-files", "-z") : list("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z")) scanFile(path);

if (!terms.length && !process.env.CI) console.warn(`Note: no private list at ${termsFile}, so only general patterns were checked.`);
if (problems.length) {
  console.error(`Blocked: possible personal data.\n\n  ${[...new Set(problems)].join("\n  ")}\n\nReplace it with made-up data. Don't skip this check.`);
  process.exit(1);
}
