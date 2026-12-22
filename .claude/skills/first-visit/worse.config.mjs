// Builds a copy of the app with planted problems, to prove the first-visit test notices them. Never shipped: the real
// build doesn't read this file, and this one refuses to write to dist.
//   npx vite build --config .claude/skills/first-visit/worse.config.mjs --outDir FOLDER
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";

const root = resolve(import.meta.dirname, "../../..");
const PLANTED = [
  // It no longer says what it's for.
  ["homepage/Home.tsx", "See where your pay goes", "Welcome to your compensation hub"],
  ["homepage/Home.tsx", "Follow every dollar of a job you have or one you’re considering.", "Smarter insight into total rewards."],
  // Someone else's numbers aren't labeled as a sample.
  ["flow/words.ts", "`Sample: a ${dollars(salary)} job in", "`Overview: ${dollars(salary)},"],
  ["flow/MoneyFlow.tsx", "Made-up numbers for year 1, per month, at", "Year 1, per month, at"],
  ["flow/MoneyFlow.tsx", "a share. Enter a\n          salary and state to see yours.", "a share."],
  // Jargon in place of plain words.
  ["homepage/AddPay.tsx", "What else do you get?", "Configure components"],
  ["homepage/words.ts", 'bonus: { name: "Bonus"', 'bonus: { name: "Variable comp"'],
  ["homepage/words.ts", 'stock: { name: "Stock"', 'stock: { name: "RSU / LTI"'],
  ["homepage/words.ts", 'name: "Sign-on cash"', 'name: "Non-recurring"'],
  ["homepage/words.ts", 'name: "401(k)"', 'name: "Elective deferral"'],
  // The result is off the first screen.
  ["styles/home.css", ".home-side {\n  position: sticky;", ".home-result { margin-top: 56rem; }\n\n.home-side {\n  position: sticky;"],
];

const planted = () => {
  const left = new Set(PLANTED);
  return {
    name: "planted-problems",
    enforce: "pre",
    configResolved({ build }) {
      if (resolve(root, build.outDir) === resolve(root, "dist")) throw new Error("Pass --outDir with a folder outside the project.");
    },
    transform(code, id) {
      let changed = code;
      for (const plant of PLANTED) {
        const [file, from, to] = plant;
        if (!id.split("?")[0].endsWith(`/src/${file}`) || !changed.includes(from)) continue;
        changed = changed.replace(from, () => to);
        left.delete(plant);
      }
      return changed === code ? null : { code: changed, map: null };
    },
    buildEnd(error) {
      if (!error && left.size) throw new Error(`The app has changed, so update these: ${[...left].map(([f, from]) => `${f}: ${from}`).join("; ")}`);
    },
  };
};

export default { root, plugins: [planted(), react()], build: { emptyOutDir: true } };
