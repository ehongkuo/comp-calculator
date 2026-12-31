import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import { sharePriceServer } from "./dev/sharePrices.ts";

export default defineConfig(({ command, mode, isPreview }) => {
  // From .env.local, which git ignores. Without the VITE_ prefix, Vite never puts these in the page.
  const isDev = command === "serve" && !isPreview && !process.env.VITEST;
  const local = isDev ? loadEnv(mode, import.meta.dirname, "TWELVE_DATA_") : {};
  const key = local.TWELVE_DATA_KEY;
  return {
    plugins: [react(), sharePriceServer(key, local.TWELVE_DATA_URL)],
    // Whether the page can look up a share price. Never in the built site.
    define: { __HAS_PRICE_LOOKUP__: JSON.stringify(!!key) },
    // It only helps older Safari fetch scripts early. Without it, they load when they're asked for.
    build: { modulePreload: { polyfill: false } },
    // Unit tests sit beside the code they test. Browser tests are in tests/browser and run in Playwright.
    test: { include: ["{src,dev}/**/*.test.{ts,tsx}"] },
  };
});
