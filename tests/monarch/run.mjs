// Compares our app with Monarch, one mark at a time for each story, and fails when it slips. Run `npm run build` first.
//   npm run check:monarch
//   node tests/monarch/run.mjs URL    a version that's already being served
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { measure } from "./measure.mjs";
import { isMissedToday, MARKS } from "./principles.mjs";
import { STORIES } from "./stories.mjs";

const [given] = process.argv.slice(2);
const local = { host: "127.0.0.1", port: 4319, strictPort: true };
const server = given ? null : await preview({ logLevel: "error", preview: local });
const browser = await chromium.launch();
try {
  const url = given ?? `http://${local.host}:${local.port}`;
  /** Each in its own context, so no story sees another's saved pay. */
  const measureOne = async (story) =>
    measure(await (await browser.newContext()).newPage(), story, url);
  const found = await Promise.all(STORIES.map(measureOne));

  const row = (cells) => console.log(`| ${cells.join(" | ")} |`);
  row(["Principle", "Mark", "Monarch", ...STORIES.map((s) => s.id)]);
  row(Array(3 + STORIES.length).fill("---"));
  for (const m of MARKS)
    row([
      m.principle,
      m.mark,
      m.monarch,
      ...found.map((f) => `${m.isMet(f) ? "✅" : "❌"} ${m.ours(f)}`),
    ]);

  const met = MARKS.filter((m) => found.every((f) => m.isMet(f))).length;
  console.log(`\n${met} of ${MARKS.length} marks met for every story.\n`);
  for (const { id, who } of STORIES) console.log(`- **${id}:** ${who}`);

  const problems = MARKS.flatMap((m) =>
    STORIES.flatMap(({ id }, i) => {
      const [isMet, wasMissed] = [m.isMet(found[i]), isMissedToday(m.id, id)];
      if (isMet !== wasMissed) return [];
      return isMet
        ? [
            `**Now met:** take ${id} off "${m.id}" in MISSED_TODAY in principles.mjs, so it can't slip back.`,
          ]
        : [`**Slipped for ${id}:** ${m.mark}. The app met this before.`];
    }),
  );
  for (const p of problems) console.log(`\n${p}`);
  process.exitCode = problems.length ? 1 : 0;
} finally {
  await browser.close();
  await server?.close();
}
