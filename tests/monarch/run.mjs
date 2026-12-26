// Compares our app with Monarch, one mark at a time, and fails when it slips. Run `npm run build` first.
//   npm run check:monarch
//   node tests/monarch/run.mjs URL    a version that's already being served
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { measure } from "./measure.mjs";
import { MARKS, MISSED_TODAY } from "./principles.mjs";

const [given] = process.argv.slice(2);
const local = { host: "127.0.0.1", port: 4319, strictPort: true };
const server = given ? null : await preview({ logLevel: "error", preview: local });
const browser = await chromium.launch();
try {
  const found = await measure(
    await browser.newPage(),
    given ?? `http://${local.host}:${local.port}`,
  );
  console.log("| | Principle | Mark | Monarch | Ours |\n|---|---|---|---|---|");
  for (const m of MARKS)
    console.log(
      `| ${m.isMet(found) ? "Met" : "**Missed**"} | ${m.principle} | ${m.mark} | ${m.monarch} | ${m.ours(found)} |`,
    );
  const met = MARKS.filter((m) => m.isMet(found)).length;
  console.log(`\n${met} of ${MARKS.length} met.`);
  const slipped = MARKS.filter((m) => !m.isMet(found) && !MISSED_TODAY.includes(m.id));
  const fixed = MARKS.filter((m) => m.isMet(found) && MISSED_TODAY.includes(m.id));
  for (const m of slipped) console.log(`\n**Slipped:** ${m.mark}. The app met this before.`);
  for (const m of fixed)
    console.log(
      `\n**Now met:** take "${m.id}" out of MISSED_TODAY in principles.mjs, so it can't slip back.`,
    );
  process.exitCode = slipped.length || fixed.length ? 1 : 0;
} finally {
  await browser.close();
  await server?.close();
}
