import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  outputDir: "../.cache/playwright",
  workers: 1,
  use: {
    channel: "chrome",
    baseURL: "http://127.0.0.1:5173",
    reducedMotion: "reduce",
  },
});
