import { defineConfig } from "@playwright/test";

const acceptance = process.env.ATLAS_ACCEPTANCE === "1";
const release = process.env.ATLAS_RELEASE_PORT;
const port = release ? Number(release) : acceptance ? 4173 : 5173;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "e2e",
  outputDir: "../.cache/playwright",
  workers: 1,
  use: {
    channel: "chrome",
    baseURL,
    reducedMotion: "reduce",
    screenshot: "only-on-failure",
  },
  ...(acceptance && {
    projects: [
      {
        name: "acceptance",
        testDir: "../tests/e2e",
        use: { launchOptions: { args: ["--disable-webgl"] } },
      },
      { name: "regression", testDir: "e2e" },
    ],
    webServer: release ? [] : [
      {
        command:
          "../.venv/bin/uvicorn atlas.main:app --app-dir ../api --host 127.0.0.1 --port 18006",
        url: "http://127.0.0.1:18006/api/v1/ready",
        reuseExistingServer: false,
      },
      {
        command:
          "node_modules/.bin/vite preview --host 127.0.0.1 --port 4173 --strictPort",
        env: { ATLAS_API_PORT: "18006" },
        url: baseURL,
        reuseExistingServer: false,
      },
    ],
  }),
});
