import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

// Twelve Data's free plan can't be shown to other people, so the public site must have no lookup and no key.

const KEY = "made-up-key-for-this-test";
/** Words from the lookup. Each is in its source, so this test can't pass by looking for something that's gone. */
const SIGNS = {
  "/local/": "src/lookup/ask.ts",
  "Or find it by company": "src/lookup/PriceLookup.tsx",
  "Update price": "src/lookup/UpdatePrice.tsx",
  "lookup-update": "src/lookup/lookup.css",
  "Twelve Data": "src/lookup/available.ts",
  "api.twelvedata.com": "dev/sharePrices.ts",
  TWELVE_DATA: "vite.config.ts",
};

test("the public build has no lookup and no key, even with a key set", { timeout: 60_000 }, () => {
  const out = mkdtempSync(join(tmpdir(), "comp-calculator-build-"));
  try {
    const { NODE_ENV: _, VITEST: __, ...env } = process.env;
    execFileSync(
      "npx",
      ["vite", "build", "--outDir", out, "--emptyOutDir", "--logLevel", "error"],
      {
        env: { ...env, TWELVE_DATA_KEY: KEY },
      },
    );
    const built = readdirSync(out, { recursive: true, withFileTypes: true })
      .filter((file) => file.isFile())
      .map((file) => readFileSync(join(file.parentPath, file.name), "utf8"))
      .join("\n");
    // It really is the app.
    expect(built).toContain("Share price today");
    expect(built).not.toContain(KEY);
    for (const [sign, source] of Object.entries(SIGNS)) {
      expect(readFileSync(source, "utf8"), source).toContain(sign);
      expect(built.toLowerCase().includes(sign.toLowerCase()), sign).toBe(false);
    }
  } finally {
    rmSync(out, { recursive: true });
  }
});
