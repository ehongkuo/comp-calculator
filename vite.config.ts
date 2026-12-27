import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  // It only helps older Safari fetch scripts early. Without it, they load when they're asked for.
  build: { modulePreload: { polyfill: false } },
  // Unit tests sit beside the code they test. Browser tests are in tests/browser and run in Playwright.
  test: { include: ["src/**/*.test.{ts,tsx}"] },
});
