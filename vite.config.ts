import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Addresses relative to the page, so one build works at the root and at /comp-calculator/ on GitHub Pages.
  base: "./",
  plugins: [react()],
  // Unit tests sit beside the code they test. Browser tests are in tests/browser and run in Playwright.
  test: { include: ["src/**/*.test.{ts,tsx}"] },
});
