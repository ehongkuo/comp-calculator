import { defineConfig } from "@playwright/test";

const url = "http://127.0.0.1:4317";
const sourceUrl = "http://127.0.0.1:4318";
const lookupUrl = "http://127.0.0.1:4320";

// Tests the built site, so run `npm run build` first. `npm run check` does both.
export default defineConfig({
  testDir: "tests/browser",
  forbidOnly: true,
  use: {
    baseURL: url,
    browserName: "chromium",
    reducedMotion: "reduce",
    screenshot: "only-on-failure",
  },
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
    // The unbuilt app, for tests that call the storage code directly or show jobs the page can't enter.
    {
      command: "npm run dev -- --host 127.0.0.1 --port 4318 --strictPort",
      url: sourceUrl,
      // Off here, even when there's a key in .env.local.
      env: { TWELVE_DATA_KEY: "" },
      reuseExistingServer: false,
    },
    // The same with a made-up key, which turns the share price lookup on. Its tests answer every lookup themselves.
    {
      command: "npm run dev -- --host 127.0.0.1 --port 4320 --strictPort",
      url: lookupUrl,
      env: { TWELVE_DATA_KEY: "made-up" },
      reuseExistingServer: false,
    },
  ],
});
