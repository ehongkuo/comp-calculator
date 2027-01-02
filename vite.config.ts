import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import { priceLookup } from "./src/lookup/server.ts";

export default defineConfig(({ command, mode, isPreview }) => {
  // Private assets use the authenticated Worker. Only local development reads a key here.
  const lookupBuild = command === "build" && (mode === "private" || mode === "device");
  const outDir = lookupBuild ? `dist-${mode}` : "dist";
  const isLocal = command === "serve" && !isPreview && mode !== "test";
  const key = isLocal && loadEnv(mode, import.meta.dirname, "TWELVE_DATA_").TWELVE_DATA_KEY;
  return {
    plugins: [react(), ...(key ? [priceLookup(key)] : [])],
    // The lookup changes what's prepared for the browser, so with and without it can run side by side.
    ...(key && { cacheDir: "node_modules/.vite-lookup" }),
    define: { "import.meta.env.PRICE_LOOKUP": JSON.stringify(lookupBuild || !!key) },
    ...(lookupBuild && { envDir: false }),
    // It only helps older Safari fetch scripts early. Without it, they load when they're asked for.
    build: { outDir, modulePreload: { polyfill: false } },
    // Unit tests sit beside the code they test. Browser tests are in tests/browser and run in Playwright.
    test: { include: ["src/**/*.test.{ts,tsx}"] },
  };
});
