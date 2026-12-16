const { defineConfig } = require("../../web/node_modules/@playwright/test");

module.exports = defineConfig({
	testDir: __dirname,
	testMatch: "synthetic.spec.cjs",
	outputDir: "../../.cache/bench",
	workers: 1,
	retries: 0,
	timeout: 120_000,
	reporter: "list",
	use: { channel: "chrome" },
	webServer: [
		{
			command:
				"../../.venv/bin/uvicorn atlas.main:app --app-dir ../../api --host 127.0.0.1 --port 18008",
			url: "http://127.0.0.1:18008/api/v1/health",
			reuseExistingServer: false,
		},
		{
			command:
				"node_modules/.bin/vite preview --host 127.0.0.1 --port 4188 --strictPort",
			cwd: "../../web",
			env: { ATLAS_API_PORT: "18008" },
			url: "http://127.0.0.1:4188",
			reuseExistingServer: false,
		},
	],
});
