import { defineConfig } from "@playwright/test";

const url = "http://127.0.0.1:4317";
const sourceUrl = "http://127.0.0.1:4318";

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
    // The unbuilt app, so saved-data.spec.ts can call the storage code directly until there are questions to fill in.
    {
      command: "npm run dev -- --host 127.0.0.1 --port 4318 --strictPort",
      url: sourceUrl,
      reuseExistingServer: false,
    },
  ],
});
