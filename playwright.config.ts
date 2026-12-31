import { defineConfig } from "@playwright/test";

const url = "http://127.0.0.1:4317";
const sourceUrl = "http://127.0.0.1:4318";
const pricesUrl = "http://127.0.0.1:4319";

// Tests the built site, so run `npm run build` first. `npm run check` does both.
export default defineConfig({
  testDir: "tests/browser",
  forbidOnly: true,
  use: { baseURL: url, browserName: "chromium", reducedMotion: "reduce" },
  projects: [
    { name: "phone", use: { viewport: { width: 375, height: 812 } } },
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: [
    {
      command: "npm run preview -- --host 127.0.0.1 --port 4317 --strictPort",
      url,
      reuseExistingServer: false,
    },
    // Stands in for Twelve Data, with made-up companies.
    {
      command: "node tests/browser/fakePrices.mjs 4319",
      url: `${pricesUrl}/asked`,
      reuseExistingServer: false,
    },
    // The unbuilt app, for tests that call the storage code directly or show jobs the page can't enter. Its share price
    // lookup is on. These settings win over .env.local, so tests never use the owner's key.
    {
      command: "npm run dev -- --host 127.0.0.1 --port 4318 --strictPort",
      url: sourceUrl,
      env: { TWELVE_DATA_KEY: "made-up-key", TWELVE_DATA_URL: pricesUrl },
      reuseExistingServer: false,
    },
  ],
});
