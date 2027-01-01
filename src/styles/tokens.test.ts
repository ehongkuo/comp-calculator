import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const design = read("../../DESIGN.md");
const css = read("./tokens.css");
const tokensIn = (text: string) =>
  new Map(
    [...text.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name = "", value = ""]) => [name, value]),
  );
const [forLight = "", forDark = ""] = css.split("@media (prefers-color-scheme: dark)");
const [tokens, dark] = [tokensIn(forLight), tokensIn(forDark)];

const row = (name: string) => {
  const line = design.split("\n").find((l) => l.startsWith(`| ${name} |`));
  if (!line) throw new Error(`DESIGN.md has no "${name}" row`);
  return line;
};
const colors = (name: string) => row(name).match(/#[0-9a-f]{6}/g);
const numbers = (name: string) => row(name).match(/\d+/g)?.map(Number);
const group = (prefix: string) =>
  [...tokens].filter(([name]) => name.startsWith(prefix)).map(([, value]) => value);

test.each([
  ["Page, surface, lines", ["page", "surface", "line"]],
  ["Text, quieter text", ["text", "text-quiet"]],
  ["Links and selected answers", ["control"]],
  ["Main button, with white text", ["button"]],
  ["Selected tab", ["selected"]],
  ["Cash: bar, flow", ["cash", "cash-flow"]],
  ["Taxes: bar, flow", ["taxes", "taxes-flow"]],
  ["Stock: bar, flow", ["stock", "stock-flow"]],
  ["Savings: bar, flow", ["savings", "savings-flow"]],
  ["Take-home and tax amounts", ["cash-amount", "taxes-amount"]],
])("%s colors match DESIGN.md", (name, names) => {
  const used = [tokens, dark].flatMap((set) => names.map((n) => set.get(`color-${n}`)));
  expect(used).toEqual(colors(name));
});

test("every color has a light and a dark value", () => {
  const colorsIn = (set: typeof tokens) => [...set.keys()].filter((n) => n.startsWith("color-"));
  expect(colorsIn(dark).sort()).toEqual(colorsIn(tokens).sort());
});

test("type, spacing and corners match DESIGN.md", () => {
  const rem = (prefix: string) => group(prefix).map((v) => Number.parseFloat(v) * 16);
  expect(row("Typefaces")).toContain("Newsreader for headlines and amounts");
  expect(tokens.get("font-serif")).toContain("Newsreader");
  expect(row("Typefaces")).toContain("Libre Franklin for the rest");
  expect(tokens.get("font")).toContain("Libre Franklin");
  expect(group("weight-").map(Number)).toEqual(numbers("Weights"));
  expect(rem("text-")).toEqual(numbers("Text sizes"));
  expect(rem("amount-").sort()).toEqual(numbers("Amounts at the top")?.sort());
  expect(group("space-").map((v) => Number.parseFloat(v))).toEqual(numbers("Spacing"));
  expect(group("radius-").map((v) => Number.parseFloat(v))).toEqual(numbers("Corners"));
});
