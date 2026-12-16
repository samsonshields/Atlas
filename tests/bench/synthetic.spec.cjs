const { test, expect } = require("../../web/node_modules/@playwright/test");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { gzipSync } = require("node:zlib");

const api = "http://127.0.0.1:18008/api/v1/series";
const pin = "release_id=demo-v1&reporter=DEU&start=2010&end=2023";
const partners = ["CHN", "FRA", "NLD", "POL", "USA"];
const url = `${api}?${pin}&partners=${partners.join(",")}`;

async function sample() {
	const start = performance.now();
	const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
	const body = await response.text();
	const elapsed = performance.now() - start;
	const { release, rows, unit } = JSON.parse(body);
	if (
		!response.ok ||
		release.id !== "demo-v1" ||
		release.mode !== "synthetic" ||
		unit !== "USD" ||
		rows.length !== 70 ||
		!rows.every(
			(row, i) =>
				row.reporter === "DEU" &&
				row.partner === partners[Math.floor(i / 14)] &&
				row.year === 2010 + (i % 14),
		)
	) {
		throw new Error("Unexpected series result");
	}
	return elapsed;
}

test("synthetic API | 5 partners × 14 years", async () => {
	const cold = await sample();
	for (let i = 0; i < 20; i++) await sample();
	const times = [];
	let errors = 0;
	await Promise.all(
		Array.from({ length: 5 }, async () => {
			for (let i = 0; i < 40; i++) {
				try {
					times.push(await sample());
				} catch {
					errors++;
				}
			}
		}),
	);
	times.sort((a, b) => a - b);
	const percentile = (p) => times[Math.ceil(p * times.length) - 1];
	console.log(
		JSON.stringify({
			cold,
			p50: percentile(0.5),
			p95: percentile(0.95),
			errors,
			requests: times.length + errors,
		}),
	);
	expect(errors).toBe(0);
	expect(percentile(0.95)).toBeLessThan(250);
});

test("initial production JS | static import closure", () => {
	const dist = resolve(__dirname, "../../web/dist");
	const manifest = JSON.parse(
		readFileSync(resolve(dist, ".vite/manifest.json"), "utf8"),
	);
	const seen = new Set();
	function collect(key) {
		const { file, imports = [] } = manifest[key];
		if (seen.has(file)) return;
		seen.add(file);
		imports.forEach(collect);
	}
	collect("index.html");
	const files = [...seen].filter((f) => f.endsWith(".js"));
	expect(files.length).toBeGreaterThan(0);
	const bytes = files.reduce(
		(sum, file) => sum + gzipSync(readFileSync(resolve(dist, file))).length,
		0,
	);
	console.log(JSON.stringify({ files, gzipBytes: bytes }));
	expect(bytes).toBeLessThan(300 * 1024);
});

test("cold synthetic Explore | visible pinned summary", async ({ browser }) => {
	const runs = [];
	for (let run = 0; run < 3; run++) {
		const context = await browser.newContext({
			viewport: { width: 1440, height: 900 },
			reducedMotion: "reduce",
			serviceWorkers: "block",
		});
		try {
			const page = await context.newPage();
			const cdp = await context.newCDPSession(page);
			await cdp.send("Network.enable");
			await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
			await cdp.send("Network.emulateNetworkConditions", {
				offline: false,
				latency: 80,
				downloadThroughput: 10000000 / 8,
				uploadThroughput: 2000000 / 8,
			});
			await page.goto(
				"http://127.0.0.1:4188/explore?" +
					pin +
					"&partners=CHN&selected=CHN&year=2023",
				{ waitUntil: "commit" },
			);
			const visible = await page.waitForFunction(() => {
				const metrics = document.querySelector(".metrics");
				if (
					!metrics?.checkVisibility() ||
					metrics.getBoundingClientRect().top >= innerHeight
				)
					return false;
				if (
					!["12.4%", "+4.2 pp", "$148,800,000,000", "$1,200,000,000,000"].every(
						(s) => metrics.textContent.includes(s),
					)
				)
					return false;
				return performance.now();
			});
			runs.push(await visible.jsonValue());
			await expect(page.locator(".mode")).toContainText("Synthetic");
		} finally {
			await context.close();
		}
	}
	const median = [...runs].sort((a, b) => a - b)[1];
	console.log(JSON.stringify({ chrome: browser.version(), runs, median }));
	expect(median).toBeLessThanOrEqual(2500);
});
