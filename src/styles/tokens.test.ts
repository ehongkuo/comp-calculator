import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const design = read("../../DESIGN.md");
const tokens = new Map(
  [...read("./tokens.css").matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name = "", value = ""]) => [
    name,
    value,
  ]),
);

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
  ["Controls", ["control"]],
  ["Cash", ["cash"]],
  ["Stock", ["stock"]],
  ["Savings", ["savings"]],
  ["Taxes", ["taxes"]],
])("%s colors match DESIGN.md", (name, names) => {
  expect(names.map((n) => tokens.get(`color-${n}`))).toEqual(colors(name));
});

test("type, spacing and corners match DESIGN.md", () => {
  expect(tokens.get("font")).toContain("Hanken Grotesk");
  expect(group("weight-").map(Number)).toEqual(numbers("Typeface"));
  expect(group("text-").map((v) => Number.parseFloat(v) * 16)).toEqual(numbers("Text sizes"));
  expect(group("space-").map((v) => Number.parseFloat(v))).toEqual(numbers("Spacing"));
  expect(group("radius-").map((v) => Number.parseFloat(v))).toEqual(numbers("Corners"));
});
